import { useState } from "react";
import { ArrowUpRight, ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { useSignals } from "@/lib/signals";
import { formatQuantity, isSol, normalizeAsset, unitFor, validAssetTicker } from "@/lib/assets";
import { aggregatePositions, fmtPct, fmtSigned, fmtUsd } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignalBadge } from "./LiveSignals";
import { Term } from "./Term";
import { SellDialog } from "./SellDialog";

export function Holdings() {
  const { holdings, addHolding, removeHolding, openChart, savingTrade, ready } = useStore();
  const { quotes, signals } = useSignals();
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [price, setPrice] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [selling, setSelling] = useState<{ ticker: string; shares: number; marketPrice: number | null } | null>(null);
  const positions = aggregatePositions(holdings, quotes);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = normalizeAsset(ticker);
    const s = Number(shares);
    const p = Number(price.replace(/[$,]/g, ""));
    if (!validAssetTicker(t)) { toast.error("Enter a US stock ticker or SOL, e.g. AAPL or SOL."); return; }
    if (!Number.isFinite(s) || !Number.isFinite(p) || !(s > 0) || !(p > 0)) { toast.error("Quantity and price paid must be greater than 0."); return; }
    try {
      await addHolding({ ticker: t, shares: s, price: p });
      setTicker(""); setShares(""); setPrice("");
      toast.success(`Logged ${formatQuantity(t, s)} ${t} @ ${fmtUsd(p)}`);
      openChart(t);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save your buy."); }
  };

  return (
    <section id="log-buy" className="rounded-2xl border border-border bg-card">
      <div className="border-b border-border p-4">
        <h2 className="font-display font-semibold">My stocks & SOL</h2>
        <p className="text-xs text-muted-foreground">Log each stock or SOL buy. Multiple buys of the same asset are combined.</p>
      </div>
      <form onSubmit={(e) => { void submit(e); }} className="grid grid-cols-3 gap-2 border-b border-border p-4 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Input aria-label="Ticker" placeholder="AAPL or SOL" value={ticker} onChange={(e) => setTicker(e.target.value)} />
        <Input aria-label="Quantity bought" placeholder="Shares / SOL" inputMode="decimal" value={shares} onChange={(e) => setShares(e.target.value)} />
        <Input aria-label="Purchase price paid" placeholder="Price per unit" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        <Button type="submit" disabled={!ready || savingTrade} className="col-span-3 sm:col-span-1"><Plus className="h-4 w-4" /> Log buy</Button>
      </form>
      {positions.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No trades yet. Log your first stock or SOL buy above.</p>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 px-4 pt-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            <span><Term k="avg cost">Asset · avg cost</Term></span>
            <span className="text-right"><Term k="profit / loss">Value · P/L</Term></span>
            <span className="w-24" />
          </div>
          <ul className="divide-y divide-border">
            {positions.map((p) => {
              const lots = holdings.filter((h) => h.ticker === p.ticker).sort((a, b) => a.addedAt - b.addedAt);
              const s = signals[p.ticker];
              return (
                <li key={p.ticker}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3">
                    <Button variant="ghost" onClick={() => openChart(p.ticker)} className="h-auto min-w-0 flex-col items-start gap-0 whitespace-normal p-0 text-left">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">{p.ticker} {isSol(p.ticker) && <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-primary-glow">CRYPTO</span>} {s && <SignalBadge s={s.signal} />}</span>
                      <span className="tabular max-w-full truncate text-xs text-muted-foreground">
                        {formatQuantity(p.ticker, p.shares)} {unitFor(p.ticker)} @ {fmtUsd(p.avgCost)} · now {p.priced ? fmtUsd(p.price) : "…"}
                      </span>
                    </Button>
                    <div className="text-right">
                      <p className="tabular font-medium">{fmtUsd(p.value)}</p>
                      <p className={`tabular text-xs ${p.pl >= 0 ? "text-gain" : "text-loss"}`}>{fmtSigned(p.pl)} ({fmtPct(p.plPct)})</p>
                    </div>
                    <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" aria-label={`Sell ${p.ticker}`} disabled={savingTrade} onClick={() => setSelling({ ticker: p.ticker, shares: p.shares, marketPrice: p.priced ? p.price : null })}>
                      <ArrowUpRight className="size-3.5" /> Sell
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Show ${p.ticker} buys`} onClick={() => setOpen(open === p.ticker ? null : p.ticker)}>
                      <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open === p.ticker ? "rotate-180" : ""}`} />
                    </Button>
                    </div>
                  </div>
                  {open === p.ticker && (
                    <ul className="space-y-1 bg-background/40 px-4 py-2">
                      {lots.map((h) => (
                        <li key={h.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="tabular">{new Date(h.addedAt).toLocaleDateString()} · {formatQuantity(h.ticker, h.shares)} {unitFor(h.ticker)} @ {fmtUsd(h.price)}</span>
                          <Button variant="ghost" size="sm" disabled={savingTrade} aria-label={`Remove ${h.ticker} trade`} onClick={() => { void removeHolding(h.id).catch((e: unknown) => toast.error(e instanceof Error ? e.message : "Couldn't remove this buy.")); }}>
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
      {selling && <SellDialog {...selling} onClose={() => setSelling(null)} />}
    </section>
  );
}
