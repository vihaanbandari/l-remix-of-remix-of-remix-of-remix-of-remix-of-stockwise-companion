import { Activity, ChevronRight, RefreshCw } from "lucide-react";
import { fmtUsd } from "@/lib/portfolio";
import { useSignals } from "@/lib/signals";
import { useStore } from "@/lib/store";
import type { SignalLabel } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "./Change";
import { Term } from "./Term";
import { RISK_CLASS } from "./Scanner";

const BADGE: Record<SignalLabel, string> = {
  "STRONG BUY": "bg-gain text-background",
  BUY: "bg-gain-soft text-gain ring-1 ring-gain/40",
  HOLD: "bg-hold-soft text-hold ring-1 ring-hold/40",
  SELL: "bg-loss-soft text-loss ring-1 ring-loss/40",
  "STRONG SELL": "bg-loss text-background",
};
const KEY = { "STRONG BUY": "strong buy", BUY: "buy", HOLD: "hold", SELL: "sell", "STRONG SELL": "strong sell" } as const;

export function SignalBadge({ s }: { s: SignalLabel }) {
  return (
    <Term k={KEY[s]} className="no-underline">
      <span className={cn("inline-block shrink-0 rounded-md px-2 py-1 text-[11px] font-bold tracking-wide", BADGE[s])}>{s}</span>
    </Term>
  );
}

export function LiveSignals() {
  const { openChart, holdings } = useStore();
  const { tickers, signals, checking, recheck } = useSignals();
  const held = new Set(holdings.map((h) => h.ticker));
  const list = tickers.map((t) => signals[t]).filter((s) => !!s);

  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border p-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display font-semibold">
            <Activity className="h-4 w-4 text-primary-glow" /> <Term k="signal">Signals</Term>
          </h2>
          <p className="text-xs text-muted-foreground">Quick-trade plans with stop, target and risk. Rechecked on any 2%+ move.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => recheck()} disabled={checking.size > 0 || !tickers.length}>
          {checking.size > 0 ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh
        </Button>
      </div>
      {list.length === 0 ? (
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
          {tickers.length === 0 ? "Add a trade or a watchlist stock to see signals." : <><Spinner /> Checking your stocks…</>}
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((s) => (
            <li key={s.ticker}>
              <button onClick={() => openChart(s.ticker)} className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/50">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {s.ticker} {held.has(s.ticker) && <span className="ml-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-primary-glow">OWNED</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{s.action}</p>
                  {s.setup && (
                    <p className="tabular mt-0.5 truncate text-[11px] text-muted-foreground">
                      <span className="text-loss">Stop {fmtUsd(s.setup.stop)}</span> · <span className="text-gain">Target {fmtUsd(s.setup.target)}</span> · {s.setup.rr.toFixed(1)}:1 ·{" "}
                      <span className={RISK_CLASS[s.setup.risk]}>{s.setup.risk}</span>
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <SignalBadge s={s.signal} />
                  <p className="tabular mt-1 text-xs text-muted-foreground">{fmtUsd(s.price)}</p>
                </div>
                {checking.has(s.ticker) ? <Spinner /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
