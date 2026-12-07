import type { Quote, SignalLabel } from "./types";

export type DailyBar = { t: number; o: number; h: number; l: number; c: number; v: number };

export const sma = (xs: number[], n: number) => (xs.length >= n ? xs.slice(-n).reduce((a, b) => a + b, 0) / n : NaN);

/** Wilder RSI over the last `n` changes. 0–100; >70 overbought, <30 oversold. */
export function rsi(closes: number[], n = 14): number {
  if (closes.length <= n) return NaN;
  let gain = 0, loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= n; loss /= n;
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Average True Range: the typical daily swing in dollars. */
export function atr(bars: DailyBar[], n = 14): number {
  if (bars.length <= n) return NaN;
  const tr = bars.slice(1).map((b, i) => Math.max(b.h - b.l, Math.abs(b.h - bars[i]!.c), Math.abs(b.l - bars[i]!.c)));
  return sma(tr, n);
}

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export type TradeSetup = {
  entry: number;
  stop: number;
  target: number;
  rr: number; // reward ÷ risk
  riskPct: number; // % lost if stop hits
  rewardPct: number; // % gained if target hits
  atrPct: number; // typical daily swing as % of price
  risk: RiskLevel;
  rsi: number;
  sma20: number;
  sma50: number;
  ret5: number; // % change over last 5 sessions
  rvol: number; // last volume vs 20-day average
  high20: number;
  trend: "UP" | "DOWN" | "SIDEWAYS";
  score: number; // -100..100 quick-trade score
};

/** Merges today's live quote into daily bars so indicators use the current price. */
export function withLive(bars: DailyBar[], q?: Quote): DailyBar[] {
  if (!q || q.c <= 0 || !bars.length) return bars;
  const last = bars[bars.length - 1]!;
  const today = new Date().toDateString();
  if (new Date(last.t).toDateString() === today) return [...bars.slice(0, -1), { ...last, c: q.c, h: Math.max(last.h, q.h), l: Math.min(last.l, q.l || last.l) }];
  if (Math.abs(last.c - q.pc) / q.pc < 0.001 || last.c === q.pc) return [...bars, { t: Date.now(), o: q.o, h: q.h, l: q.l, c: q.c, v: 0 }];
  return bars;
}

/** Quick-trade setup (1–10 day horizon) from daily bars: trend, momentum, volatility, stop, target and score. */
export function computeSetup(rawBars: DailyBar[], q?: Quote): TradeSetup | null {
  const bars = withLive(rawBars, q);
  if (bars.length < 25) return null;
  const closes = bars.map((b) => b.c);
  const entry = closes[closes.length - 1]!;
  const a = atr(bars);
  const r = rsi(closes);
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50);
  const prior = bars.slice(-21, -1);
  const high20 = Math.max(...prior.map((b) => b.h));
  const low10 = Math.min(...bars.slice(-10).map((b) => b.l));
  const ret5 = closes.length > 5 ? (entry / closes[closes.length - 6]! - 1) * 100 : 0;
  const vols = bars.map((b) => b.v).filter((v) => v > 0);
  const lastVol = vols[vols.length - 1] ?? 0;
  const avgVol = sma(vols.slice(0, -1), Math.min(20, vols.length - 1));
  const rvol = avgVol > 0 ? lastVol / avgVol : 1;

  // Stop under the recent swing low, kept between 1 and 2.5 daily swings away.
  const stop = Math.max(0.01, Math.min(entry - a, Math.max(low10 - 0.2 * a, entry - 2.5 * a)));
  // Target: the 20-day high if it's meaningfully above, otherwise a 3-swing breakout move.
  const target = high20 > entry + 1.5 * a ? high20 : entry + 3 * a;
  const rr = (target - entry) / (entry - stop);
  const atrPct = (a / entry) * 100;

  const up = entry > s20 && (isNaN(s50) || s20 > s50);
  const down = entry < s20 && (isNaN(s50) || s20 < s50);
  let score = 0;
  score += up ? 25 : down ? -25 : 0;
  if (r >= 50 && r <= 70) score += 15;
  else if (r > 78) score -= 15; // stretched — late to the party
  else if (r < 30) score += up ? 10 : -5; // oversold: bounce only counts in an uptrend
  else if (r < 45) score -= 10;
  score += Math.max(-20, Math.min(20, ret5 * 2));
  if (rvol >= 1.5) score += ret5 >= 0 ? 15 : -15; // big volume confirms the direction
  if (entry >= high20) score += 10; // fresh 20-day breakout
  if (rr < 1.5 && score > 0) score -= 15; // not enough upside for the risk
  score = Math.round(Math.max(-100, Math.min(100, score)));

  return {
    entry, stop, target, rr,
    riskPct: ((entry - stop) / entry) * 100,
    rewardPct: ((target - entry) / entry) * 100,
    atrPct,
    risk: atrPct < 2 ? "LOW" : atrPct < 4 ? "MEDIUM" : "HIGH",
    rsi: r, sma20: s20, sma50: s50, ret5, rvol, high20,
    trend: up ? "UP" : down ? "DOWN" : "SIDEWAYS",
    score,
  };
}

/** Signal from a setup. Buys need at least 1.5:1 reward-to-risk; an owned stock at or under its stop is a sell. */
export function setupSignal(s: TradeSetup, held: boolean, avgCost?: number): SignalLabel {
  if (held && avgCost && s.entry <= s.stop) return "STRONG SELL";
  let sig: SignalLabel = s.score >= 50 ? "STRONG BUY" : s.score >= 20 ? "BUY" : s.score > -20 ? "HOLD" : s.score > -50 ? "SELL" : "STRONG SELL";
  if ((sig === "BUY" || sig === "STRONG BUY") && s.rr < 1.5) sig = "HOLD";
  return sig;
}

/** Shares to buy so hitting the stop loses at most `riskPctOfAccount`% of the account, capped at `maxPctOfAccount`% of it in one stock. */
export function positionSize(account: number, s: Pick<TradeSetup, "entry" | "stop">, riskPctOfAccount = 2, maxPctOfAccount = 25) {
  const perShare = s.entry - s.stop;
  if (account <= 0 || perShare <= 0) return { shares: 0, cost: 0, riskUsd: 0 };
  const byRisk = (account * riskPctOfAccount) / 100 / perShare;
  const byCap = (account * maxPctOfAccount) / 100 / s.entry;
  const shares = Math.floor(Math.min(byRisk, byCap) * 100) / 100;
  return { shares, cost: shares * s.entry, riskUsd: shares * perShare };
}

/** Aggressive all-in sizing: put all available cash into one trade, rounded down to the asset's supported precision. */
export function allInSize(cash: number, s: Pick<TradeSetup, "entry" | "stop" | "target">, precision = 2) {
  if (cash <= 0 || s.entry <= 0) return { shares: 0, cost: 0, riskUsd: 0, rewardUsd: 0 };
  const factor = 10 ** precision;
  const shares = Math.floor((cash / s.entry) * factor) / factor;
  return { shares, cost: shares * s.entry, riskUsd: shares * Math.max(0, s.entry - s.stop), rewardUsd: shares * Math.max(0, s.target - s.entry) };
}

export type BacktestResult = {
  evaluated: number;
  buys: number;
  completed: number;
  wins: number;
  losses: number;
  winRate: number | null;
};

/**
 * Replays closed candles without looking ahead. Each historical BUY must hit its target
 * before its stop within `horizon` candles; if both occur in one candle, count a loss.
 * This measures these deterministic rules, not the AI and not future performance.
 */
export function backtestSignals(bars: DailyBar[], horizon = 12): BacktestResult {
  const result: BacktestResult = { evaluated: 0, buys: 0, completed: 0, wins: 0, losses: 0, winRate: null };
  for (let i = 50; i < bars.length - 1; i++) {
    const setup = computeSetup(bars.slice(0, i + 1));
    if (!setup) continue;
    result.evaluated++;
    const signal = setupSignal(setup, false);
    if (signal !== "BUY" && signal !== "STRONG BUY") continue;
    result.buys++;
    for (const future of bars.slice(i + 1, i + 1 + horizon)) {
      const stopped = future.l <= setup.stop;
      const target = future.h >= setup.target;
      if (!stopped && !target) continue;
      result.completed++;
      if (stopped) result.losses++;
      else result.wins++;
      break;
    }
  }
  result.winRate = result.completed > 0 ? (result.wins / result.completed) * 100 : null;
  return result;
}

export type Mover = { ticker: string; price: number; changePct: number; volume: number; dollarVol: number; rangePct: number; closePos: number; score: number; risk: RiskLevel };

/** Ranks the whole market's last session for quick-trade candidates at any price from $0.50 up: moving up on a strong close with real volume. */
export function rankMovers(today: (DailyBar & { T: string })[], prevClose: Record<string, number>, limit = 12): Mover[] {
  const out: Mover[] = [];
  for (const b of today) {
    const pc = prevClose[b.T];
    if (!pc || !/^[A-Z]{1,5}$/.test(b.T) || b.c < 0.5 || b.v < 1_000_000) continue;
    const dollarVol = b.c * b.v;
    if (dollarVol < 2_000_000) continue;
    const changePct = (b.c / pc - 1) * 100;
    if (changePct < 3) continue;
    const rangePct = ((b.h - b.l) / b.c) * 100;
    const closePos = b.h > b.l ? (b.c - b.l) / (b.h - b.l) : 0.5;
    const score = Math.round(Math.min(40, changePct * 2) + closePos * 30 + Math.max(0, Math.min(30, Math.log10(dollarVol / 2e6) * 10)));
    out.push({ ticker: b.T, price: b.c, changePct, volume: b.v, dollarVol, rangePct, closePos, score, risk: rangePct < 4 ? "LOW" : rangePct < 8 ? "MEDIUM" : "HIGH" });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit);
}
