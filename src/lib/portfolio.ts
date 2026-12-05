import type { Holding, Quote, SignalLabel, TradeEvent } from "./types";

export type PortfolioTotals = {
  value: number;
  cost: number;
  pl: number;
  plPct: number;
};

/** Totals use live price when known, otherwise fall back to the purchase price. */
export function computeTotals(holdings: Holding[], quotes: Record<string, Quote | undefined>): PortfolioTotals {
  let value = 0;
  let cost = 0;
  for (const h of holdings) {
    const q = quotes[h.ticker];
    const price = q && q.c > 0 ? q.c : h.price;
    value += price * h.shares;
    cost += h.price * h.shares;
  }
  const pl = value - cost;
  return { value, cost, pl, plPct: cost > 0 ? (pl / cost) * 100 : 0 };
}

export type Momentum = {
  changePct: number;
  rangePosition: number; // 0 = at day low, 1 = at day high
  gapPct: number; // open vs previous close
  score: number; // -100..100
};

export function computeMomentum(q: Quote): Momentum {
  const range = q.h - q.l;
  const rangePosition = range > 0 ? (q.c - q.l) / range : 0.5;
  const gapPct = q.pc > 0 ? ((q.o - q.pc) / q.pc) * 100 : 0;
  const changePct = q.dp ?? 0;
  const raw = changePct * 12 + (rangePosition - 0.5) * 60 + gapPct * 5;
  const score = Math.max(-100, Math.min(100, Math.round(raw)));
  return { changePct, rangePosition, gapPct, score };
}

export function scoreToSignal(score: number): SignalLabel {
  if (score >= 50) return "STRONG BUY";
  if (score >= 15) return "BUY";
  if (score > -15) return "HOLD";
  if (score > -50) return "SELL";
  return "STRONG SELL";
}

export const fmtUsd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtPct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(2)}%`;
export const fmtSigned = (n: number) => `${n >= 0 ? "+" : "-"}${fmtUsd(Math.abs(n))}`;
export const fmtVol = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : `${n}`;

/** Live price when the quote is valid, otherwise the fallback (usually what was paid). */
export function livePrice(q: Quote | undefined, fallback: number): number {
  return q && q.c > 0 ? q.c : fallback;
}

export type Position = {
  ticker: string;
  shares: number;
  avgCost: number; // weighted average price paid per share
  cost: number;
  price: number;
  value: number;
  pl: number;
  plPct: number;
  dayPl: number; // today's $ move on this position
  lots: number;
  priced: boolean;
};

/** Combines every logged buy of the same ticker into one position with a weighted average cost. */
export function aggregatePositions(holdings: Holding[], quotes: Record<string, Quote | undefined>): Position[] {
  const by = new Map<string, Holding[]>();
  for (const h of holdings) by.set(h.ticker, [...(by.get(h.ticker) ?? []), h]);
  return Array.from(by, ([ticker, lots]) => {
    const shares = lots.reduce((s, l) => s + l.shares, 0);
    const cost = lots.reduce((s, l) => s + l.shares * l.price, 0);
    const avgCost = shares > 0 ? cost / shares : 0;
    const q = quotes[ticker];
    const priced = !!q && q.c > 0;
    const price = livePrice(q, avgCost);
    const value = price * shares;
    const pl = value - cost;
    const dayPl = priced && q ? q.d * shares : 0;
    return { ticker, shares, avgCost, cost, price, value, pl, plPct: cost > 0 ? (pl / cost) * 100 : 0, dayPl, lots: lots.length, priced };
  }).sort((a, b) => b.value - a.value);
}

/** Today's dollar and percent move across the whole portfolio. Percent is measured against yesterday's close value. */
export function dayChange(holdings: Holding[], quotes: Record<string, Quote | undefined>) {
  let d = 0;
  let prev = 0;
  for (const h of holdings) {
    const q = quotes[h.ticker];
    if (!q || q.c <= 0) continue;
    d += q.d * h.shares;
    prev += q.pc * h.shares;
  }
  return { d, dp: prev > 0 ? (d / prev) * 100 : 0 };
}

/** True when price moved at least `thresholdPct` percent since the last AI check. */
export function isBigMove(lastCheckedPrice: number | undefined, price: number, thresholdPct = 2): boolean {
  if (!lastCheckedPrice || lastCheckedPrice <= 0) return true;
  return (Math.abs(price - lastCheckedPrice) / lastCheckedPrice) * 100 >= thresholdPct;
}

/** Plain next step for a signal, worded for whether the user already owns the stock. */
export function actionFor(signal: SignalLabel, held: boolean): string {
  const owned: Record<SignalLabel, string> = {
    "STRONG BUY": "Hold and consider adding more",
    BUY: "Hold — a small add is reasonable",
    HOLD: "Hold — no need to act",
    SELL: "Consider trimming part of your position",
    "STRONG SELL": "Consider selling to protect your gains",
  };
  const notOwned: Record<SignalLabel, string> = {
    "STRONG BUY": "Good moment for a starter buy",
    BUY: "Consider a small starter buy",
    HOLD: "Wait — no clear entry yet",
    SELL: "Don't buy yet",
    "STRONG SELL": "Avoid for now",
  };
  return (held ? owned : notOwned)[signal];
}

/** Evidence bullets from today's numbers, used when AI is unavailable. */
export function technicalEvidence(q: Quote): string[] {
  const m = computeMomentum(q);
  return [
    `${m.changePct >= 0 ? "Up" : "Down"} ${Math.abs(m.changePct).toFixed(2)}% today (${fmtUsd(q.pc)} → ${fmtUsd(q.c)}).`,
    `Trading at ${Math.round(m.rangePosition * 100)}% of today's range (${fmtUsd(q.l)}–${fmtUsd(q.h)}).`,
    `Opened ${m.gapPct >= 0 ? "up" : "down"} ${Math.abs(m.gapPct).toFixed(2)}% vs yesterday's close; momentum score ${m.score}.`,
  ];
}

/** Cash left is trading capital (including realized gains/losses) less remaining cost basis. */
export function budgetLeft(budget: number | null, holdings: { shares: number; price: number }[]) {
  if (budget === null || !Number.isFinite(budget)) return null;
  const spent = holdings.reduce((a, h) => a + h.shares * h.price, 0);
  return { budget, spent, left: budget - spent };
}

export type TradingAccount = { holdings: Holding[]; budget: number | null; history?: TradeEvent[] };

/** Consume oldest buys first; add only realized P/L to capital so released basis isn't counted twice. */
export function sellPosition(account: TradingAccount, ticker: string, shares: number, price: number) {
  const lots = account.holdings.filter((h) => h.ticker === ticker).sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id));
  const owned = lots.reduce((sum, h) => sum + h.shares, 0);
  if (!Number.isFinite(shares) || shares <= 0 || shares > owned) throw new Error(`Enter shares greater than 0 and no more than ${owned}.`);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(shares * price)) throw new Error("Enter a sale price greater than 0.");
  let remaining = shares;
  let cost = 0;
  const consumed = new Map<string, number>();
  for (const h of lots) {
    const sold = Math.min(remaining, h.shares);
    cost += sold * h.price;
    consumed.set(h.id, sold);
    remaining = Number(Math.max(0, remaining - sold).toPrecision(15));
    if (remaining === 0) break;
  }
  const holdings = account.holdings.flatMap((h) => {
    const sold = consumed.get(h.id) ?? 0;
    return sold >= h.shares ? [] : [{ ...h, shares: Number((h.shares - sold).toPrecision(15)) }];
  });
  const proceeds = shares * price;
  const realized = proceeds - cost;
  const capital = account.budget ?? account.holdings.reduce((sum, h) => sum + h.shares * h.price, 0);
  return { holdings, budget: capital + realized, proceeds, realized, cost };
}

/** Only accept complete, valid financial snapshots from storage. */
export function isTradingAccount(value: unknown): value is TradingAccount {
  if (!value || typeof value !== "object" || !("budget" in value) || !("holdings" in value)) return false;
  return (value.budget === null || (typeof value.budget === "number" && Number.isFinite(value.budget))) &&
    (!("history" in value) || value.history === undefined || Array.isArray(value.history)) &&
    Array.isArray(value.holdings) && value.holdings.every((h: unknown) => {
      if (!h || typeof h !== "object") return false;
      return "id" in h && typeof h.id === "string" && "ticker" in h && typeof h.ticker === "string" &&
        "shares" in h && typeof h.shares === "number" && Number.isFinite(h.shares) && h.shares > 0 &&
        "price" in h && typeof h.price === "number" && Number.isFinite(h.price) && h.price >= 0 &&
        "addedAt" in h && typeof h.addedAt === "number" && Number.isFinite(h.addedAt);
    });
}
