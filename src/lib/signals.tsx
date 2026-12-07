import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { dailyBars, groqGenerate } from "./api";
import { formatQuantity, isSol, SOL_TICKER, unitFor } from "./assets";
import { computeSetup, setupSignal, type DailyBar, type TradeSetup } from "./indicators";
import { actionFor, aggregatePositions, computeMomentum, fmtPct, fmtUsd, isBigMove, scoreToSignal, technicalEvidence } from "./portfolio";
import { useQuotes, useStore } from "./store";
import type { Quote, Signal, SignalLabel } from "./types";

export const SIGNAL_LABELS: SignalLabel[] = ["STRONG BUY", "BUY", "HOLD", "SELL", "STRONG SELL"];
const BIG_MOVE_PCT = 2;
const MAX_AGE = 15 * 60_000;

type Ctx = {
  tickers: string[];
  quotes: Record<string, Quote | undefined>;
  signals: Record<string, Signal | undefined>;
  checking: Set<string>;
  setups: Record<string, TradeSetup | undefined>;
  recheck: (tickers?: string[]) => void;
};
const SignalsCtx = createContext<Ctx | null>(null);

const BARS_TTL = 6 * 3600_000;
const barsCache = new Map<string, { at: number; bars: DailyBar[] }>();
function cachedBars(t: string) {
  let hit = barsCache.get(t);
  if (!hit && typeof window !== "undefined") {
    try { const raw = localStorage.getItem(`bars:${t}`); if (raw) hit = JSON.parse(raw); } catch { /* ignore */ }
  }
  return hit && Date.now() - hit.at < BARS_TTL ? hit.bars : undefined;
}

export function setupEvidence(s: TradeSetup): string[] {
  return [
    `Trend ${s.trend.toLowerCase()}: price ${fmtUsd(s.entry)} vs 20-period avg ${fmtUsd(s.sma20)}${isNaN(s.sma50) ? "" : ` and 50-period ${fmtUsd(s.sma50)}`}.`,
    `RSI ${s.rsi.toFixed(0)}${s.rsi > 70 ? " (stretched)" : s.rsi < 30 ? " (oversold)" : ""}; ${fmtPct(s.ret5)} over 5 periods; volume ${s.rvol.toFixed(1)}× normal.`,
    `Stop ${fmtUsd(s.stop)} (-${s.riskPct.toFixed(1)}%), target ${fmtUsd(s.target)} (+${s.rewardPct.toFixed(1)}%) = ${s.rr.toFixed(1)}:1 reward/risk.`,
  ];
}

function technical(t: string, q: Quote, held: boolean, setup?: TradeSetup): Signal {
  const m = computeMomentum(q);
  if (setup) {
    const signal = setupSignal(setup, held, 1);
    return {
      ticker: t, price: q.c, signal,
      confidence: Math.round(Math.min(85, 40 + Math.abs(setup.score) / 2)),
      rationale: `${setup.trend === "UP" ? "Uptrend" : setup.trend === "DOWN" ? "Downtrend" : "Choppy"}, ${setup.rr.toFixed(1)}:1 reward/risk, ${setup.risk.toLowerCase()} volatility.`,
      action: held && q.c <= setup.stop ? `Stop hit — sell near ${fmtUsd(q.c)}` : actionFor(signal, held),
      evidence: setupEvidence(setup), checkedAt: Date.now(), source: "technical", setup,
    };
  }
  const signal = scoreToSignal(m.score);
  return {
    ticker: t,
    price: q.c,
    signal,
    confidence: Math.round(Math.min(90, 40 + Math.abs(m.score) / 2)),
    rationale: `${m.changePct >= 0 ? "Up" : "Down"} ${Math.abs(m.changePct).toFixed(2)}% ${isSol(t) ? "over 24h" : "today"}.`,
    action: actionFor(signal, held),
    evidence: technicalEvidence(q),
    checkedAt: Date.now(),
    source: "technical",
  };
}

/** Keeps one signal per stock and re-asks the AI when a stock moves 2%+ since its last check, or every 15 min. */
export function SignalsProvider({ children }: { children: ReactNode }) {
  const { keys, holdings, watchlist, ready, chartTicker } = useStore();
  // SOL is always live; the open chart is tracked too so Hot Movers/search picks get a signal.
  const tickers = useMemo(() => {
    const base = Array.from(new Set([SOL_TICKER, ...holdings.map((h) => h.ticker), ...watchlist])).slice(0, 12);
    return chartTicker && !base.includes(chartTicker) ? [...base, chartTicker] : base;
  }, [holdings, watchlist, chartTicker]);
  const { quotes } = useQuotes(tickers);
  const [signals, setSignals] = useState<Record<string, Signal | undefined>>({});
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [bars, setBars] = useState<Record<string, DailyBar[] | undefined>>({});
  const setups = useMemo(() => {
    const out: Record<string, TradeSetup | undefined> = {};
    for (const t of tickers) { const b = bars[t]; if (b) out[t] = computeSetup(b, quotes[t]) ?? undefined; }
    return out;
  }, [tickers, bars, quotes]);

  // Load daily history one stock at a time (free data plans allow ~5 calls a minute).
  const tickSig = tickers.join(",");
  useEffect(() => {
    if (!ready) return;
    let stop = false;
    void (async () => {
      for (const t of tickers) {
        if (stop) return;
        const hit = cachedBars(t);
        if (hit) { setBars((b) => (b[t] ? b : { ...b, [t]: hit })); continue; }
        try {
          const list = await dailyBars(t, keys.polygon);
          const entry = { at: Date.now(), bars: list };
          barsCache.set(t, entry);
          try { localStorage.setItem(`bars:${t}`, JSON.stringify(entry)); } catch { /* full */ }
          setBars((b) => ({ ...b, [t]: list }));
        } catch (e) {
          if (e instanceof Error && "status" in e && (e as { status?: number }).status === 429) {
            await new Promise((r) => setTimeout(r, 61_000));
          }
        }
      }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tickSig, keys.polygon]);
  const busy = useRef(false);
  const failedAt = useRef(0);
  const latest = useRef({ quotes, holdings, keys, signals, setups });
  latest.current = { quotes, holdings, keys, signals, setups };

  const analyze = useCallback(async (list: string[], reason?: string) => {
    const { quotes, holdings, keys, setups } = latest.current;
    const rows = list.filter((t) => quotes[t]).map((t) => ({ t, q: quotes[t]! }));
    if (!rows.length || busy.current) return;
    busy.current = true;
    setChecking(new Set(rows.map((r) => r.t)));
    const positions = aggregatePositions(holdings, quotes);
    const held = new Set(positions.map((p) => p.ticker));
    const fallback = Object.fromEntries(rows.map((r) => [r.t, technical(r.t, r.q, held.has(r.t), setups[r.t])]));
    try {
      const data = rows
        .map(({ t, q }) => {
          const m = computeMomentum(q);
          const p = positions.find((x) => x.ticker === t);
          const pos = p
            ? `USER OWNS ${formatQuantity(t, p.shares)} ${unitFor(t)}, avg cost ${fmtUsd(p.avgCost)}, P/L ${fmtUsd(p.pl)} (${fmtPct(p.plPct)})`
            : "user does not own it";
          const s = setups[t];
          const tech = s
            ? ` DAILY: trend ${s.trend}, 20d avg ${s.sma20.toFixed(2)}, 50d avg ${isNaN(s.sma50) ? "n/a" : s.sma50.toFixed(2)}, RSI14 ${s.rsi.toFixed(0)}, 5-day ${s.ret5.toFixed(1)}%, rel. volume ${s.rvol.toFixed(1)}x, ATR ${s.atrPct.toFixed(1)}% (${s.risk} risk), 20d high ${s.high20.toFixed(2)}, quick-trade score ${s.score}. PLAN: stop ${s.stop.toFixed(2)} (-${s.riskPct.toFixed(1)}%), target ${s.target.toFixed(2)} (+${s.rewardPct.toFixed(1)}%), reward/risk ${s.rr.toFixed(2)}.`
            : " (no daily history yet — judge from today only, lower confidence)";
          return `${t}${isSol(t) ? " (Solana, crypto trades 24/7; change/open/high/low are rolling 24h)" : ""}: price ${q.c}, change ${q.dp.toFixed(2)}%, open ${q.o}, high ${q.h}, low ${q.l}, previous/24h open ${q.pc}, gap ${m.gapPct.toFixed(2)}%, range position ${(m.rangePosition * 100).toFixed(0)}%, momentum ${m.score}.${tech} ${pos}.`;
        })
        .join("\n");
      const text = await groqGenerate(
        keys.groq,
        `You run a short-term stock and SOL trading desk (holding 1–10 days) aiming for the fastest high-reward moves while cutting losers quickly. Rules: favor uptrends with rising volume and RSI 50–70; avoid buying RSI > 78 or downtrends; never call BUY when reward/risk < 1.5; if the user owns it and price is at or below the stop, say sell; if it's near the target, suggest taking profit. SOL trades 24/7 and is highly volatile; its quote change is rolling 24h. Confidence is evidence strength, not win probability; never promise accuracy or profit. Mention the stop and target prices in the action when buying or holding. For each ticker return JSON {"signals":[{"ticker":string,"signal":one of ${SIGNAL_LABELS.map((l) => `"${l}"`).join(", ")},"confidence":integer 0-100,"action":short plain next step under 14 words written for whether the user owns it (e.g. "Hold your shares", "Sell about half", "Wait for a dip below $180"),"rationale":one plain sentence under 18 words naming the risk,"evidence":[exactly 3 short facts, each citing a real number from the data]}]}. No jargon. Use only the data given. Return only JSON.`,
        [{ role: "user", text: data }],
        true,
        keys.groqModel,
      );
      type Item = { ticker?: string; signal?: string; confidence?: number; action?: string; rationale?: string; evidence?: unknown };
      const raw = JSON.parse(text) as Item[] | { signals?: Item[] };
      const parsed = Array.isArray(raw) ? raw : Array.isArray(raw.signals) ? raw.signals : [];
      const next: Record<string, Signal> = {};
      for (const { t, q } of rows) {
        const f = fallback[t]!;
        const p = parsed.find((x) => x.ticker?.toUpperCase() === t);
        if (!p || !SIGNAL_LABELS.includes(p.signal as SignalLabel)) { next[t] = f; continue; }
        const ev = Array.isArray(p.evidence) ? p.evidence.filter((e): e is string => typeof e === "string").slice(0, 4) : [];
        next[t] = {
          ...f,
          price: q.c,
          signal: p.signal as SignalLabel,
          confidence: Math.max(0, Math.min(100, Math.round(Number(p.confidence) || f.confidence))),
          action: p.action?.trim() || actionFor(p.signal as SignalLabel, held.has(t)),
          rationale: p.rationale?.trim() || f.rationale,
          evidence: ev.length ? ev : f.evidence,
          source: "ai",
          setup: setups[t],
        };
      }
      setSignals((s) => ({ ...s, ...next }));
      if (reason) toast.info(reason);
    } catch (e) {
      failedAt.current = Date.now();
      if (!(e instanceof Error && e.message === "no-key")) toast.error(`${e instanceof Error ? e.message : "AI check failed."} Showing price-based signals.`);
      setSignals((s) => ({ ...s, ...fallback }));
    } finally {
      busy.current = false;
      setChecking(new Set());
    }
  }, []);

  // Decide which stocks need a fresh check whenever prices refresh.
  const priceSig = tickers.map((t) => `${t}:${quotes[t]?.c ?? ""}`).join(",");
  const setupSig = tickers.map((t) => (setups[t] ? "1" : "0")).join("");
  const heldSig = holdings.map((h) => h.ticker).sort().join(",");
  const lastHeld = useRef(heldSig);
  useEffect(() => {
    if (!ready) return;
    const now = Date.now();
    if (now - failedAt.current < 60_000) return;
    const heldChanged = lastHeld.current !== heldSig;
    lastHeld.current = heldSig;
    const moved: string[] = [];
    const due = tickers.filter((t) => {
      const q = quotes[t];
      if (!q) return false;
      const s = signals[t];
      if (!s) return true;
      if (isBigMove(s.price, q.c, isSol(t) ? 1 : BIG_MOVE_PCT)) { moved.push(t); return true; }
      if (setups[t] && !s.setup) return true;
      return heldChanged || now - s.checkedAt > (isSol(t) ? 5 * 60_000 : MAX_AGE);
    });
    if (due.length)
      void analyze(due, moved.length ? `Big move in ${moved.join(", ")} — signal rechecked.` : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, priceSig, heldSig, setupSig, analyze]);

  const recheck = useCallback((list?: string[]) => void analyze(list ?? tickers), [analyze, tickers]);
  const value = useMemo(() => ({ tickers, quotes, signals, checking, setups, recheck }), [tickers, quotes, signals, checking, setups, recheck]);
  return <SignalsCtx.Provider value={value}>{children}</SignalsCtx.Provider>;
}

export function useSignals() {
  const c = useContext(SignalsCtx);
  if (!c) throw new Error("useSignals must be inside SignalsProvider");
  return c;
}
