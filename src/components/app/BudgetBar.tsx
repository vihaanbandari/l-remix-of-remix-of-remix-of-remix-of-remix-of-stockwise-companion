import { useState } from "react";
import { Pencil, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { budgetLeft, fmtSigned, fmtUsd } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function BudgetBar() {
  const { budget, setBudget, holdings, savingTrade, ready, history } = useStore();
  const profit = history.reduce((a, e) => a + (e.realized ?? 0), 0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const b = budgetLeft(budget, holdings);
  const open = editing || !b;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(draft.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n) || !(n > 0)) return;
    try {
      await setBudget(n);
      setEditing(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save your budget."); }
  };

  return (
    <section className="rounded-2xl border border-primary/40 bg-(image:--gradient-card) p-4 shadow-(--shadow-elegant)">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:flex sm:flex-wrap">
        <div className="flex min-w-0 items-center gap-2">
          <Wallet className="size-5 shrink-0 text-primary" />
          <p className="truncate text-sm font-semibold">Trading budget</p>
        </div>
        {b && !editing && (
          <div className="tabular col-span-2 grid grid-cols-2 gap-4 sm:ml-auto sm:flex sm:gap-8">
            <Cell label="Trading capital" value={fmtUsd(b.budget)} />
            <Cell label="In stocks" value={fmtUsd(b.spent)} />
            <Cell label="Cash left" value={fmtUsd(b.left)} tone={b.left > 0 ? "text-gain" : "text-loss"} big />
            <Cell label="Total profit" value={fmtSigned(profit)} tone={profit >= 0 ? "text-gain" : "text-loss"} big />
          </div>
        )}
        {b && !editing && (
          <Button size="sm" variant="ghost" className="row-start-1 col-start-2 shrink-0" onClick={() => { setDraft(String(b.budget)); setEditing(true); }}>
            <Pencil className="size-4" /> Edit
          </Button>
        )}
        {open && (
          <form onSubmit={(e) => { void save(e); }} className="col-span-2 flex items-center gap-2 sm:ml-auto">
            <Input aria-label="Total budget" inputMode="decimal" placeholder="e.g. 300" value={draft} onChange={(e) => setDraft(e.target.value)} className="w-36" autoFocus={editing} />
            <Button type="submit" size="sm" disabled={!ready || savingTrade}>Save budget</Button>
            {editing && <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
          </form>
        )}
      </div>
      {!b && <p className="mt-2 text-xs text-muted-foreground">Set how much money you're trading with. Every buy you log comes out of it, and the AI sizes trades with what's left.</p>}
    </section>
  );
}

function Cell({ label, value, tone, big }: { label: string; value: string; tone?: string; big?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("truncate font-display font-semibold", big ? "text-xl" : "text-base", tone)}>{value}</p>
    </div>
  );
}
