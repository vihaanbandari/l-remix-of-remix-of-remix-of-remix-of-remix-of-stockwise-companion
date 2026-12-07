import { ArrowUpRight, Coins, Gauge, History, Zap } from "lucide-react";
import { formatQuantity, SOL_TICKER } from "@/lib/assets";
import { allInSize } from "@/lib/indicators";
import { budgetLeft, fmtPct, fmtUsd } from "@/lib/portfolio";
import { useSolanaDesk } from "@/lib/solana";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Change, Spinner } from "./Change";
import { SignalBadge } from "./LiveSignals";
import { RISK_CLASS } from "./Scanner";
import { Term } from "./Term";

export function SolanaDesk() {
  const { openChart, holdings, budget } = useStore();
  const sol = useSolanaDesk();
  const q = sol.quote;
  const cash = budgetLeft(budget, holdings)?.left ?? 0;
  const size = sol.best ? allInSize(cash, sol.best.setup, 6) : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-primary/40 bg-card shadow-(--shadow-elegant)">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-(image:--gradient-card) p-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Coins className="size-5 text-primary-glow" /> Solana desk</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">SOL/USD · public Coinbase data · no extra API key · markets run 24/7</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-gain-soft px-2.5 py-1 text-[10px] font-bold text-gain ring-1 ring-gain/30"><span className="size-1.5 animate-pulse rounded-full bg-gain" /> LIVE</span>
          <Button size="sm" variant="outline" onClick={() => openChart(SOL_TICKER)}>Full chart <ArrowUpRight className="size-3.5" /></Button>
        </div>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="rounded-xl border border-border bg-background/40 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">SOL price · rolling 24h</p>
          <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className="tabular font-display text-3xl font-semibold">{q ? fmtUsd(q.c) : <Spinner className="size-6" />}</span>
            {q && <Change d={q.d} dp={q.dp} />}
          </div>
          {q && <p className="tabular mt-2 text-xs text-muted-foreground">24h range {fmtUsd(q.l)}–{fmtUsd(q.h)}</p>}
          <div className="mt-3 flex items-center gap-2">
            {sol.signal ? <SignalBadge s={sol.signal.signal} /> : <span className="text-xs text-muted-foreground">Building signal…</span>}
            {sol.signal && <span className="text-xs text-muted-foreground">{sol.signal.confidence}% strength, not win probability</span>}
          </div>
          {sol.signal && <p className="mt-2 text-sm">{sol.signal.action}</p>}
        </div>

        <div className="rounded-xl border border-primary/25 bg-background/40 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Zap className="size-3.5 text-primary-glow" /> Strongest active setup</p>
          {sol.best ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2"><span className="font-display text-xl font-semibold">{sol.best.id}</span><SignalBadge s={sol.best.signal} /><span className={cn("text-xs font-semibold", RISK_CLASS[sol.best.setup.risk])}>{sol.best.setup.risk} RISK</span></div>
              <div className="tabular mt-3 grid grid-cols-3 gap-2 text-sm">
                <div><p className="text-[11px] text-muted-foreground">Entry</p><p className="font-semibold">{fmtUsd(sol.best.setup.entry)}</p></div>
                <div><p className="text-[11px] text-muted-foreground"><Term k="stop">Stop</Term></p><p className="font-semibold text-loss">{fmtUsd(sol.best.setup.stop)}</p></div>
                <div><p className="text-[11px] text-muted-foreground"><Term k="target">Target</Term></p><p className="font-semibold text-gain">{fmtUsd(sol.best.setup.target)}</p></div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Reward/risk {sol.best.setup.rr.toFixed(1)}:1 · RSI {sol.best.setup.rsi.toFixed(0)} · typical move {sol.best.setup.atrPct.toFixed(1)}%</p>
              {size && size.shares > 0 && <p className="mt-2 text-xs text-primary-glow">All in: {fmtUsd(cash)} buys {formatQuantity(SOL_TICKER, size.shares)} SOL · target +{fmtUsd(size.rewardUsd)} · stop −{fmtUsd(size.riskUsd)}</p>}
              {cash <= 0 && <p className="mt-2 text-xs text-loss">No cash left for this setup. Sell something first to free up money.</p>}
            </>
          ) : <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> Loading SOL trade setups…</p>}
        </div>
      </div>

      <div className="grid border-y border-border md:grid-cols-3">
        {sol.frames.map((frame) => (
          <article key={frame.id} className="border-border p-4 not-last:border-b md:not-last:border-r md:not-last:border-b-0">
            <div className="flex items-center justify-between gap-2"><div><p className="font-display font-semibold">{frame.id}</p><p className="text-[11px] text-muted-foreground">{frame.label}</p></div>{frame.signal && <SignalBadge s={frame.signal} />}</div>
            {frame.setup ? (
              <div className="tabular mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <span className="text-muted-foreground">Setup score <b className="ml-1 text-foreground">{frame.setup.score}</b></span>
                <span className="text-muted-foreground">Reward/risk <b className="ml-1 text-foreground">{frame.setup.rr.toFixed(1)}:1</b></span>
                <span className="text-muted-foreground">Stop <b className="ml-1 text-loss">{fmtUsd(frame.setup.stop)}</b></span>
                <span className="text-muted-foreground">Target <b className="ml-1 text-gain">{fmtUsd(frame.setup.target)}</b></span>
                <span className="col-span-2 text-muted-foreground">RSI {frame.setup.rsi.toFixed(0)} · trend {frame.setup.trend.toLowerCase()} · 5-period move {fmtPct(frame.setup.ret5)}</span>
              </div>
            ) : <p className="mt-3 text-xs text-muted-foreground">Waiting for enough candles…</p>}
          </article>
        ))}
      </div>

      <div className="grid gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <div className="flex items-center gap-2"><History className="size-4 text-primary-glow" /><p className="text-xs font-semibold uppercase tracking-wider">Measured 1H history</p></div>
        {sol.backtest ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            <b className="text-foreground">{sol.backtest.evaluated} past setups checked</b> · {sol.backtest.buys} buy signals · {sol.backtest.completed} reached target or stop · {sol.backtest.winRate === null ? "no completed trades yet" : `${sol.backtest.winRate.toFixed(1)}% hit target first`} ({sol.backtest.wins} wins / {sol.backtest.losses} losses).
          </p>
        ) : <p className="flex items-center gap-2 text-xs text-muted-foreground"><Gauge className="size-3.5" /> Gathering closed candles for the historical check…</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground sm:col-span-2">Past results describe this rule set only and exclude fees, slippage and taxes. They do not guarantee a 90% win rate or future profit. All-in trades can lose the whole amount at risk.</p>
      </div>
      {sol.error && <p className="border-t border-border p-3 text-center text-xs text-loss">{sol.error.message}</p>}
    </section>
  );
}
