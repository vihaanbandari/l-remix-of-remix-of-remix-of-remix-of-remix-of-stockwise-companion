import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Trash2, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { fmtSigned, fmtUsd } from "@/lib/portfolio";
import { formatQuantity, isSol, unitFor } from "@/lib/assets";
import type { TradeEvent } from "@/lib/types";
import { Button } from "@/components/ui/button";

type Filter = "all" | "buy" | "sell";
const LABEL = { buy: "Bought", sell: "Sold", remove: "Removed buy", capital: "Set trading capital" } as const;
const ICON = { buy: ArrowDownLeft, sell: ArrowUpRight, remove: Trash2, capital: Wallet } as const;

function Row({ e }: { e: TradeEvent }) {
  const Icon = ICON[e.kind];
  const shares = e.shares !== undefined && e.ticker ? formatQuantity(e.ticker, e.shares) : null;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3">
      <span className={`mt-0.5 rounded-full p-1.5 ${e.kind === "sell" ? "bg-gain/15 text-gain" : e.kind === "buy" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="font-medium">{LABEL[e.kind]}{e.ticker ? ` ${e.ticker}` : ""}</p>
        <p className="tabular text-xs text-muted-foreground">
          {shares !== null && e.price !== undefined && e.ticker ? `${shares} ${unitFor(e.ticker)} @ ${fmtUsd(e.price)} · ` : ""}
          {e.kind === "sell" && e.avgCost !== undefined ? `paid ${fmtUsd(e.avgCost)}/${e.ticker && isSol(e.ticker) ? "SOL" : "sh"} · ` : ""}
          {new Date(e.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </p>
        {e.cashAfter !== null && <p className="tabular text-xs text-muted-foreground">Cash left after: {fmtUsd(e.cashAfter)}</p>}
      </div>
      <div className="text-right">
        {e.total !== undefined && <p className="tabular font-medium">{e.kind === "sell" ? "+" : e.kind === "buy" ? "−" : ""}{fmtUsd(e.total)}</p>}
        {e.realized !== undefined && <p className={`tabular text-xs ${e.realized >= 0 ? "text-gain" : "text-loss"}`}>{fmtSigned(e.realized)} profit</p>}
      </div>
    </li>
  );
}

export function TradeHistory() {
  const { history } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const shown = history.filter((e) => filter === "all" || e.kind === filter);
  const sells = history.filter((e) => e.kind === "sell");
  const realized = sells.reduce((a, e) => a + (e.realized ?? 0), 0);
  const wins = sells.filter((e) => (e.realized ?? 0) > 0).length;
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-border p-4">
        <div className="min-w-0">
          <h2 className="font-display font-semibold">History</h2>
          <p className="text-xs text-muted-foreground">Every buy, sale and cash change, newest first.</p>
        </div>
        <div className="flex gap-1">
          {(["all", "buy", "sell"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "buy" ? "Buys" : "Sales"}
            </Button>
          ))}
        </div>
      </div>
      {sells.length > 0 && (
        <div className="grid grid-cols-3 gap-2 border-b border-border p-4 text-center">
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Total profit</p><p className={`tabular font-semibold ${realized >= 0 ? "text-gain" : "text-loss"}`}>{fmtSigned(realized)}</p></div>
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Sales</p><p className="tabular font-semibold">{sells.length}</p></div>
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Winners</p><p className="tabular font-semibold">{Math.round((wins / sells.length) * 100)}%</p></div>
        </div>
      )}
      {shown.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Nothing here yet. New buys and sales will show up here.</p>
      ) : (
        <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">{shown.map((e) => <Row key={e.id} e={e} />)}</ul>
      )}
    </section>
  );
}
