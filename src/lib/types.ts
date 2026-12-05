import type { TradeSetup } from "./indicators";
export type ApiKeys = { finnhub: string; polygon: string; groq: string; groqModel: string };
export type Holding = { id: string; ticker: string; shares: number; price: number; addedAt: number };
export type Quote = { c: number; d: number; dp: number; h: number; l: number; o: number; pc: number };
export type SignalLabel = "STRONG BUY" | "BUY" | "HOLD" | "SELL" | "STRONG SELL";
export type Signal = {
  ticker: string;
  price: number;
  signal: SignalLabel;
  confidence: number;
  rationale: string;
  action: string; // plain-English next step, e.g. "Hold — keep your shares"
  evidence: string[];
  checkedAt: number;
  source: "ai" | "technical";
  setup?: TradeSetup | undefined;
};
/** One entry in the trade history. `cashAfter` is cash left right after it saved. */
export type TradeEvent = {
  id: string;
  kind: "buy" | "sell" | "remove" | "capital";
  at: number;
  ticker?: string;
  shares?: number;
  price?: number;
  total?: number;
  realized?: number;
  avgCost?: number;
  cashAfter: number | null;
};
export type ChatMessage = { role: "user" | "model"; text: string };
