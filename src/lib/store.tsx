import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEFAULT_GROQ_MODEL, finnhubProfile, finnhubQuote, solanaQuote } from "./api";
import { isSol, normalizeAsset } from "./assets";
import type { ApiKeys, ChatMessage, Holding, Quote, TradeEvent } from "./types";
import { supabase } from "./supabaseClient";
import { budgetLeft, isTradingAccount, sellPosition, type TradingAccount } from "./portfolio";

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
/** Adds a history entry (newest first) with the cash left after the change. */
function withEvent(next: TradingAccount, prev: TradingAccount, e: Omit<TradeEvent, "id" | "at" | "cashAfter">): TradingAccount {
  const cashAfter = budgetLeft(next.budget, next.holdings)?.left ?? null;
  return { ...next, history: [{ ...e, id: newId(), at: Date.now(), cashAfter }, ...(prev.history ?? [])].slice(0, 500) };
}

function dbError(e: { message: string } | null) {
  if (e) toastOnce(`Couldn't sync with Supabase: ${e.message}`);
}

const LS = { keys: "cst.keys", budget: "cst.budget" };
const EMPTY_KEYS: ApiKeys = { finnhub: "", polygon: "", groq: "", groqModel: DEFAULT_GROQ_MODEL };
const DEFAULT_WATCH = ["AAPL", "MSFT", "NVDA", "TSLA"];

function read<T>(k: string, fallback: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

type Store = {
  ready: boolean;
  keys: ApiKeys;
  setKeys: (k: ApiKeys) => void;
  watchlist: string[];
  addWatch: (t: string) => void;
  removeWatch: (t: string) => void;
  holdings: Holding[];
  addHolding: (h: Omit<Holding, "id" | "addedAt">) => Promise<void>;
  removeHolding: (id: string) => Promise<void>;
  sellHolding: (ticker: string, shares: number, price: number) => Promise<number>;
  savingTrade: boolean;
  history: TradeEvent[];
  chat: ChatMessage[];
  setChat: (c: ChatMessage[]) => void;
  /** Total trading budget in dollars; null until the user sets one. */
  budget: number | null;
  setBudget: (b: number | null) => Promise<void>;
  chartTicker: string | null;
  openChart: (t: string | null) => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [keys, setKeysState] = useState<ApiKeys>(EMPTY_KEYS);
  const [watchlist, setWatch] = useState<string[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [chat, setChatState] = useState<ChatMessage[]>([]);
  const [chartTicker, openChart] = useState<string | null>(null);
  const [budget, setBudgetState] = useState<number | null>(null);
  const [savingTrade, setSavingTrade] = useState(false);
  const [history, setHistory] = useState<TradeEvent[]>([]);
  const writing = useRef(false);
  const financialReady = useRef(false);
  const account = useRef<TradingAccount>({ holdings: [], budget: null });

  useEffect(() => {
    setKeysState({ ...EMPTY_KEYS, ...read<Partial<ApiKeys>>(LS.keys, {}) });
    void (async () => {
      const [h, w, c, saved, legacyBudget] = await Promise.all([
        supabase.from("holdings").select("*").order("added_at"),
        supabase.from("watchlist").select("*").order("position"),
        supabase.from("chat_messages").select("role,text").order("id", { ascending: false }).limit(40),
        supabase.from("settings").select("value").eq("key", "trading_account").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "budget").maybeSingle(),
      ]);
      dbError(h.error); dbError(w.error); dbError(c.error);
      const next: TradingAccount = isTradingAccount(saved.data?.value) ? saved.data.value : {
        holdings: (h.data ?? []).map((r) => ({ id: r.id, ticker: r.ticker, shares: Number(r.shares), price: Number(r.price), addedAt: Number(r.added_at) })),
        budget: typeof legacyBudget.data?.value === "number" ? legacyBudget.data.value : read<number | null>(LS.budget, null),
      };
      account.current = next;
      financialReady.current = !saved.error && (isTradingAccount(saved.data?.value) || (!h.error && saved.data?.value == null));
      setHoldings(next.holdings);
      setBudgetState(next.budget);
      setHistory(next.history ?? []);
      setWatch(w.error ? DEFAULT_WATCH : (w.data ?? []).map((r) => r.ticker as string));
      setChatState(((c.data ?? []) as ChatMessage[]).reverse());
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(LS.keys, JSON.stringify(keys));
  }, [ready, keys]);

  const saveAccount = async (next: TradingAccount) => {
    if (!financialReady.current) throw new Error("Couldn't load your saved stocks and cash. Reload before making changes.");
    if (!ready || writing.current) throw new Error("Please wait for the current trade to finish saving.");
    writing.current = true;
    setSavingTrade(true);
    try {
      // One row commits holdings and cash together; never show a sale that hasn't been saved.
      const { error } = await supabase.from("settings").upsert({ key: "trading_account", value: next });
      if (error) throw new Error(`Couldn't save your trade. Your stocks and cash haven't changed. ${error.message}`);
      account.current = next;
      setHoldings(next.holdings);
      setBudgetState(next.budget);
      setHistory(next.history ?? []);
      try { localStorage.setItem(LS.budget, JSON.stringify(next.budget)); } catch { /* Database is authoritative. */ }
    } finally {
      writing.current = false;
      setSavingTrade(false);
    }
  };

  const setChat = (next: ChatMessage[]) => {
    if (next.length === 0) void supabase.from("chat_messages").delete().gte("id", 0).then(({ error }) => dbError(error));
    else {
      // Append only messages beyond the shared prefix. Database writes must stay
      // outside the state updater because Strict Mode can invoke updaters twice.
      let i = 0;
      while (i < chat.length && i < next.length && chat[i] === next[i]) i++;
      const added = next.slice(i).filter((m) => m.text);
      if (i === chat.length && added.length) void supabase.from("chat_messages").insert(added).then(({ error }) => dbError(error));
    }
    setChatState(next);
  };

  const value = useMemo<Store>(
    () => ({
      ready,
      keys,
      setKeys: setKeysState,
      watchlist,
      addWatch: (value) => {
        const t = normalizeAsset(value);
        if (watchlist.includes(t)) return;
        void supabase.from("watchlist").upsert({ ticker: t, position: watchlist.length }).then(({ error }) => dbError(error));
        setWatch((w) => (w.includes(t) ? w : [...w, t]));
      },
      removeWatch: (t) => {
        void supabase.from("watchlist").delete().eq("ticker", t).then(({ error }) => dbError(error));
        setWatch((w) => w.filter((x) => x !== t));
      },
      holdings,
      history,
      savingTrade,
      addHolding: async (h) => {
        if (!Number.isFinite(h.shares) || h.shares <= 0 || !Number.isFinite(h.price) || h.price <= 0) throw new Error("Quantity and price must be positive numbers.");
        const ticker = normalizeAsset(h.ticker);
        const row = { ...h, ticker, id: newId(), addedAt: Date.now() };
        const prev = account.current;
        await saveAccount(withEvent({ ...prev, holdings: [...prev.holdings, row] }, prev, { kind: "buy", ticker, shares: h.shares, price: h.price, total: h.shares * h.price }));
      },
      removeHolding: async (id) => {
        const prev = account.current;
        const lot = prev.holdings.find((h) => h.id === id);
        const next = { ...prev, holdings: prev.holdings.filter((h) => h.id !== id) };
        await saveAccount(lot ? withEvent(next, prev, { kind: "remove", ticker: lot.ticker, shares: lot.shares, price: lot.price, total: lot.shares * lot.price }) : next);
      },
      sellHolding: async (value, shares, price) => {
        const ticker = normalizeAsset(value);
        const prev = account.current;
        const sale = sellPosition(prev, ticker, shares, price);
        await saveAccount(withEvent({ ...prev, holdings: sale.holdings, budget: sale.budget }, prev, { kind: "sell", ticker, shares, price, total: sale.proceeds, realized: sale.realized, avgCost: sale.cost / shares }));
        return sale.proceeds;
      },
      chat,
      setChat,
      budget,
      setBudget: async (b) => {
        const prev = account.current;
        await saveAccount(withEvent({ ...prev, budget: b }, prev, { kind: "capital", ...(b === null ? {} : { total: b }) }));
      },
      chartTicker,
      openChart,
    }),
    [ready, keys, watchlist, holdings, chat, budget, chartTicker, savingTrade, history],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be inside StoreProvider");
  return s;
}

const shown = new Set<string>();
function toastOnce(msg: string) {
  if (shown.has(msg)) return;
  shown.add(msg);
  toast.error(msg);
  setTimeout(() => shown.delete(msg), 60_000);
}

/** Live Finnhub quotes for a set of tickers, refreshed every 30s. */
export function useQuotes(tickers: string[]) {
  const { keys, ready } = useStore();
  const unique = Array.from(new Set(tickers));
  const results = useQueries({
    queries: unique.map((t) => ({
      queryKey: ["quote", t, isSol(t) ? "coinbase-public" : keys.finnhub],
      queryFn: () => isSol(t) ? solanaQuote() : finnhubQuote(t, keys.finnhub),
      enabled: ready,
      refetchInterval: 30_000,
      retry: 1,
      staleTime: 15_000,
    })),
  });
  const quotes: Record<string, Quote | undefined> = {};
  let loading = false;
  unique.forEach((t, i) => {
    const r = results[i];
    if (!r) return;
    quotes[t] = r.data;
    if (r.isLoading) loading = true;
    if (r.error) toastOnce(r.error.message);
  });
  return { quotes, loading };
}

export function useProfile(ticker: string) {
  const { keys, ready } = useStore();
  return useQuery({
    queryKey: ["profile", ticker],
    queryFn: () => isSol(ticker) ? Promise.resolve({ name: "Solana" }) : finnhubProfile(ticker, keys.finnhub),
    enabled: ready,
    staleTime: Infinity,
    retry: 0,
  });
}

/** Keys are built in through project secrets, so there is nothing to warn about. */
export function useNotifyMissingKeys() {}
