import { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { useSignals } from "@/lib/signals";
import { aggregatePositions, fmtPct, fmtSigned, fmtUsd } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignalBadge } from "./LiveSignals";
import { Term } from "./Term";

export function Holdings() {
  const { holdings, addHolding, removeHolding, openChart } = useStore();
  const { quotes, signals } = useSignals();
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [price, setPrice] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const positions = aggregatePositions(holdings, quotes);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = ticker.trim().toUpperCase();
    const s = Number(shares);
    const p = Number(price.replace(/[$,]/g, ""));
    if (!/^[A-Z.]{1,6}$/.test(t)) { toast.error("Enter a valid US ticker, e.g. AAPL."); return; }
    if (!(s > 0) || !(p > 0)) { toast.error("Shares and price paid must be greater than 0."); return; }
    addHolding({ ticker: t, shares: s, price: p });
    setTicker(""); setShares(""); setPrice("");
    toast.success(`Logged ${s} ${t} @ ${fmtUsd(p)}`);
    openChart(t);
  };

  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="border-b border-border p-4">
        <h2 className="font-display font-semibold">My stocks</h2>
        <p className="text-xs text-muted-foreground">Log each buy you make on Cash App. Buys of the same stock are combined.</p>
      </div>
      <form onSubmit={submit} className="grid grid-cols-3 gap-2 border-b border-border p-4 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Input aria-label="Ticker" placeholder="Ticker (AAPL)" value={ticker} onChange={(e) => setTicker(e.target.value)} />
        <Input aria-label="Number of shares" placeholder="Shares" inputMode="decimal" value={shares} onChange={(e) => setShares(e.target.value)} />
        <Input aria-label="Purchase price paid" placeholder="Price per share" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        <Button type="submit" className="col-span-3 sm:col-span-1"><Plus className="h-4 w-4" /> Log buy</Button>
      </form>
      {positions.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No trades yet. Log your first buy above.</p>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 px-4 pt-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            <span><Term k="avg cost">Stock · avg cost</Term></span>
            <span className="text-right"><Term k="profit / loss">Value · P/L</Term></span>
            <span className="w-8" />
          </div>
          <ul className="divide-y divide-border">
            {positions.map((p) => {
              const lots = holdings.filter((h) => h.ticker === p.ticker);
              const s = signals[p.ticker];
              return (
                <li key={p.ticker}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3">
                    <button onClick={() => openChart(p.ticker)} className="min-w-0 text-left">
                      <p className="flex items-center gap-2 font-semibold">{p.ticker} {s && <SignalBadge s={s.signal} />}</p>
                      <p className="tabular truncate text-xs text-muted-foreground">
                        {+p.shares.toFixed(4)} sh @ {fmtUsd(p.avgCost)} · now {p.priced ? fmtUsd(p.price) : "…"}
                      </p>
                    </button>
                    <div className="text-right">
                      <p className="tabular font-medium">{fmtUsd(p.value)}</p>
                      <p className={`tabular text-xs ${p.pl >= 0 ? "text-gain" : "text-loss"}`}>{fmtSigned(p.pl)} ({fmtPct(p.plPct)})</p>
                    </div>
                    <Button variant="ghost" size="icon" aria-label={`Show ${p.ticker} buys`} onClick={() => setOpen(open === p.ticker ? null : p.ticker)}>
                      <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open === p.ticker ? "rotate-180" : ""}`} />
                    </Button>
                  </div>
                  {open === p.ticker && (
                    <ul className="space-y-1 bg-background/40 px-4 py-2">
                      {lots.map((h) => (
                        <li key={h.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="tabular">{new Date(h.addedAt).toLocaleDateString()} · {h.shares} sh @ {fmtUsd(h.price)}</span>
                          <Button variant="ghost" size="sm" aria-label={`Remove ${h.ticker} trade`} onClick={() => removeHolding(h.id)}>
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
