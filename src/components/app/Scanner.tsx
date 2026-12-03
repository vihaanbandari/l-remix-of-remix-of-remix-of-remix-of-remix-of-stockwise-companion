import { Flame, Plus, Check } from "lucide-react";
import { useMovers } from "@/lib/movers";
import { fmtUsd, fmtVol } from "@/lib/portfolio";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "./Change";
import { Term } from "./Term";

export const RISK_CLASS = { LOW: "text-gain", MEDIUM: "text-hold", HIGH: "text-loss" } as const;

export function Scanner() {
  const { data, isLoading, error } = useMovers();
  const { watchlist, addWatch, openChart } = useStore();
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="border-b border-border p-4">
        <h2 className="flex items-center gap-2 font-display font-semibold"><Flame className="h-4 w-4 text-primary-glow" /> Hot movers</h2>
        <p className="text-xs text-muted-foreground">
          Whole US market scanned for liquid stocks up 3%+ that closed strong{data?.date ? ` · session ${data.date}` : ""}. Add one to get a full trade plan.
        </p>
      </div>
      {isLoading ? (
        <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Spinner /> Scanning the market…</p>
      ) : error ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Couldn't scan right now ({error.message})</p>
      ) : !data?.movers.length ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No strong movers found in the last session.</p>
      ) : (
        <ul className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0">
          {data.movers.map((m) => {
            const on = watchlist.includes(m.ticker);
            return (
              <li key={m.ticker} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-border px-4 py-3 sm:border-b">
                <button onClick={() => openChart(m.ticker)} className="min-w-0 text-left">
                  <p className="font-semibold">{m.ticker} <span className="tabular ml-1 text-xs font-medium text-gain">+{m.changePct.toFixed(1)}%</span></p>
                  <p className="tabular truncate text-xs text-muted-foreground">{fmtUsd(m.price)} · vol {fmtVol(m.volume)} · closed at {Math.round(m.closePos * 100)}% of range</p>
                </button>
                <div className="text-right">
                  <p className="tabular text-sm font-semibold">{m.score}</p>
                  <p className={cn("text-[10px] font-bold", RISK_CLASS[m.risk])}><Term k="risk level" className="no-underline">{m.risk} RISK</Term></p>
                </div>
                <Button variant="ghost" size="icon" aria-label={on ? `${m.ticker} on watchlist` : `Watch ${m.ticker}`} disabled={on} onClick={() => addWatch(m.ticker)}>
                  {on ? <Check className="h-4 w-4 text-gain" /> : <Plus className="h-4 w-4" />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
