import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEFAULT_GROQ_MODEL, finnhubProfile, finnhubQuote } from "./api";
import type { ApiKeys, ChatMessage, Holding, Quote } from "./types";
import { supabase } from "./supabaseClient";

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
  addHolding: (h: Omit<Holding, "id" | "addedAt">) => void;
  removeHolding: (id: string) => void;
  chat: ChatMessage[];
  setChat: (c: ChatMessage[]) => void;
  /** Total trading budget in dollars; null until the user sets one. */
  budget: number | null;
  setBudget: (b: number | null) => void;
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

  useEffect(() => {
    setKeysState({ ...EMPTY_KEYS, ...read<Partial<ApiKeys>>(LS.keys, {}) });
    void (async () => {
      setBudgetState(read<number | null>(LS.budget, null));
      void supabase.from("settings").select("value").eq("key", "budget").maybeSingle().then(({ data, error }) => {
        // The settings table is optional; without it the budget stays in this browser only.
        if (!error && data && typeof data.value === "number") setBudgetState(data.value);
      });
      const [h, w, c] = await Promise.all([
        supabase.from("holdings").select("*").order("added_at"),
        supabase.from("watchlist").select("*").order("position"),
        supabase.from("chat_messages").select("role,text").order("id", { ascending: false }).limit(40),
      ]);
      dbError(h.error); dbError(w.error); dbError(c.error);
      setHoldings((h.data ?? []).map((r) => ({ id: r.id, ticker: r.ticker, shares: Number(r.shares), price: Number(r.price), addedAt: Number(r.added_at) })));
      setWatch(w.error ? DEFAULT_WATCH : (w.data ?? []).map((r) => r.ticker as string));
      setChatState(((c.data ?? []) as ChatMessage[]).reverse());
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(LS.keys, JSON.stringify(keys));
  }, [ready, keys]);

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
      addWatch: (t) => {
        if (watchlist.includes(t)) return;
        void supabase.from("watchlist").upsert({ ticker: t, position: watchlist.length }).then(({ error }) => dbError(error));
        setWatch((w) => (w.includes(t) ? w : [...w, t]));
      },
      removeWatch: (t) => {
        void supabase.from("watchlist").delete().eq("ticker", t).then(({ error }) => dbError(error));
        setWatch((w) => w.filter((x) => x !== t));
      },
      holdings,
      addHolding: (h) => {
        const row = { ...h, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, addedAt: Date.now() };
        void supabase.from("holdings").insert({ id: row.id, ticker: row.ticker, shares: row.shares, price: row.price, added_at: row.addedAt }).then(({ error }) => dbError(error));
        setHoldings((hs) => [...hs, row]);
      },
      removeHolding: (id) => {
        void supabase.from("holdings").delete().eq("id", id).then(({ error }) => dbError(error));
        setHoldings((hs) => hs.filter((h) => h.id !== id));
      },
      chat,
      setChat,
      budget,
      setBudget: (b) => {
        localStorage.setItem(LS.budget, JSON.stringify(b));
        void supabase.from("settings").upsert({ key: "budget", value: b });
        setBudgetState(b);
      },
      chartTicker,
      openChart,
    }),
    [ready, keys, watchlist, holdings, chat, budget, chartTicker],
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
      queryKey: ["quote", t, keys.finnhub],
      queryFn: () => finnhubQuote(t, keys.finnhub),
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
    queryFn: () => finnhubProfile(ticker, keys.finnhub),
    enabled: ready,
    staleTime: Infinity,
    retry: 0,
  });
}

/** Keys are built in through project secrets, so there is nothing to warn about. */
export function useNotifyMissingKeys() {}
