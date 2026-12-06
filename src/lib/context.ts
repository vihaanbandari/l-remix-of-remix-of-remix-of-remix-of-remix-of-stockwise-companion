import { aggregatePositions, budgetLeft, computeMomentum, computeTotals, dayChange, fmtPct, fmtSigned, fmtUsd } from "./portfolio";
import type { Holding, Quote, Signal, TradeEvent } from "./types";
import type { Mover } from "./indicators";

const plan = (s?: Signal) =>
  s?.setup
    ? ` | PLAN stop ${fmtUsd(s.setup.stop)} (-${s.setup.riskPct.toFixed(1)}%), target ${fmtUsd(s.setup.target)} (+${s.setup.rewardPct.toFixed(1)}%), reward/risk ${s.setup.rr.toFixed(1)}:1, ${s.setup.risk} risk, RSI ${s.setup.rsi.toFixed(0)}, trend ${s.setup.trend}, 5-day ${fmtPct(s.setup.ret5)}`
    : "";

/** Everything the AI needs to know about the user's trades, progress and current signals. */
export function buildPortfolioContext(
  holdings: Holding[],
  watchlist: string[],
  quotes: Record<string, Quote | undefined>,
  signals: Record<string, Signal | undefined> = {},
  movers: Mover[] = [],
  budget: number | null = null,
  history: TradeEvent[] = [],
  openTicker: string | null = null,
) {
  const b = budgetLeft(budget, holdings);
  const cash = b
    ? `trading capital including realized gains/losses ${fmtUsd(b.budget)}, remaining buys' cost basis ${fmtUsd(b.spent)}, CASH LEFT TO TRADE ${fmtUsd(b.left)}${b.left <= 0 ? " (fully invested — a new buy means selling something first)" : ""}`
    : "not set (ask the user to set their budget at the top of the dashboard)";
  const t = computeTotals(holdings, quotes);
  const day = dayChange(holdings, quotes);
  const positions = aggregatePositions(holdings, quotes);
  const pos = positions.length
    ? positions
        .map((p) => {
          const q = quotes[p.ticker];
          const s = signals[p.ticker];
          return `- ${p.ticker}: ${p.shares} shares, avg cost ${fmtUsd(p.avgCost)}, now ${p.priced ? fmtUsd(p.price) : "price unknown"}, value ${fmtUsd(p.value)}, P/L ${fmtSigned(p.pl)} (${fmtPct(p.plPct)})${q ? `, today ${fmtPct(q.dp)} (${fmtSigned(p.dayPl)})` : ""}${s ? `, current signal ${s.signal}: ${s.action}` : ""}${plan(s)}`;
        })
        .join("\n")
    : "- none yet";
  const trades = holdings.length
    ? [...holdings]
        .sort((a, b) => a.addedAt - b.addedAt)
        .map((h) => `- ${new Date(h.addedAt).toLocaleDateString()}: bought ${h.shares} ${h.ticker} at ${fmtUsd(h.price)} (${fmtUsd(h.shares * h.price)})`)
        .join("\n")
    : "- none logged";
  const missingPrices = positions.filter((p) => !p.priced).map((p) => p.ticker);
  const portfolio = missingPrices.length
    ? `invested ${fmtUsd(t.cost)}; current value, total P/L and today's change are UNKNOWN because live prices are missing for ${missingPrices.join(", ")}. Never describe the portfolio as flat or break-even while prices are missing.`
    : `value ${fmtUsd(t.value)}, invested ${fmtUsd(t.cost)}, total P/L ${fmtSigned(t.pl)} (${fmtPct(t.plPct)}), today ${fmtSigned(day.d)} (${fmtPct(day.dp)}).`;
  const wl = watchlist.filter((s) => !positions.some((p) => p.ticker === s));
  const watch = wl.length
    ? wl
        .map((s) => {
          const q = quotes[s];
          const sig = signals[s];
          if (!q) return `- ${s}: price unknown`;
          return `- ${s}: ${fmtUsd(q.c)} (${fmtPct(q.dp)} today, momentum ${computeMomentum(q).score})${sig ? `, signal ${sig.signal}` : ""}${plan(sig)}`;
        })
        .join("\n")
    : "- none";
  const sells = history.filter((e) => e.kind === "sell");
  const profit = sells.reduce((a, e) => a + (e.realized ?? 0), 0);
  const hist = history.length
    ? history.slice(0, 40).map((e) => `- ${new Date(e.at).toLocaleString()}: ${e.kind}${e.ticker ? ` ${e.ticker}` : ""}${e.shares !== undefined ? ` ${+e.shares.toFixed(4)} sh` : ""}${e.price !== undefined ? ` @ ${fmtUsd(e.price)}` : ""}${e.total !== undefined ? `, total ${fmtUsd(e.total)}` : ""}${e.avgCost !== undefined ? `, paid ${fmtUsd(e.avgCost)}/sh` : ""}${e.realized !== undefined ? `, profit ${fmtSigned(e.realized)}` : ""}${e.cashAfter !== null ? `, cash after ${fmtUsd(e.cashAfter)}` : ""}`).join("\n")
    : "- none yet";
  const detail = Object.values(signals).filter((s): s is Signal => !!s).map((s) => `- ${s.ticker} ${fmtUsd(s.price)}: ${s.signal} (${s.confidence}% confidence, ${s.source}) — ${s.rationale}${s.evidence.length ? ` Evidence: ${s.evidence.join("; ")}` : ""}${plan(s)}`).join("\n") || "- none yet";
  return `TODAY: ${new Date().toLocaleString()}
BUDGET: ${cash}
PORTFOLIO: ${portfolio}
POSITIONS:
${pos}
REMAINING BUYS (oldest first; sold shares already removed):
${trades}
WATCHLIST (not owned):
${watch}
MARKET SCAN — top quick-trade movers last session (not owned unless listed above):
${movers.length ? movers.map((m) => `- ${m.ticker}: ${fmtUsd(m.price)}, +${m.changePct.toFixed(1)}%, closed at ${Math.round(m.closePos * 100)}% of day range, ${m.risk} risk, scan score ${m.score}`).join("\n") : "- not loaded"}
TRACKED REALIZED PROFIT: ${fmtSigned(profit)} from ${sells.length} sale(s)
TRADE HISTORY (newest first, buys, sales, removed buys, capital changes):
${hist}
ALL SIGNALS ON SCREEN (with reasoning):
${detail}
CHART OPEN RIGHT NOW: ${openTicker ?? "none"} — if the user says "this stock" or "it", they likely mean this one.`;
}
