import { useStore } from "@/lib/store";
import { useSignals } from "@/lib/signals";
import { computeTotals, dayChange, fmtPct, fmtSigned, fmtUsd } from "@/lib/portfolio";
import type { GlossaryKey } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import { Term } from "./Term";

export function PortfolioSummary() {
  const { holdings } = useStore();
  const { quotes } = useSignals();
  const t = computeTotals(holdings, quotes);
  const day = dayChange(holdings, quotes);
  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat k="value" label="Worth now" value={fmtUsd(t.value)} highlight />
      <Stat k="cost basis" label="Money put in" value={fmtUsd(t.cost)} />
      <Stat k="profit / loss" label="Total profit / loss" value={fmtSigned(t.pl)} sub={fmtPct(t.plPct)} tone={t.pl} />
      <Stat k="today" label="Today / SOL 24h" value={fmtSigned(day.d)} sub={fmtPct(day.dp)} tone={day.d} />
    </section>
  );
}

function Stat({ k, label, value, sub, tone, highlight }: { k: GlossaryKey; label: string; value: string; sub?: string; tone?: number; highlight?: boolean }) {
  const color = tone === undefined ? "" : tone >= 0 ? "text-gain" : "text-loss";
  return (
    <div className={cn("rounded-2xl border border-border bg-card p-4", highlight && "bg-(image:--gradient-card) ring-1 ring-primary/40 shadow-(--shadow-elegant)")}>
      <p className="text-xs font-medium text-muted-foreground"><Term k={k}>{label}</Term></p>
      <p className={cn("tabular mt-2 truncate font-display text-2xl font-semibold tracking-tight", color)}>{value}</p>
      {sub && <p className={cn("tabular mt-0.5 text-xs font-medium", color)}>{sub}</p>}
    </div>
  );
}
