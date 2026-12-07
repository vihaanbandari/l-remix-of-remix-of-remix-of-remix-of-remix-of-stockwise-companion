import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useProfile, useQuotes, useStore } from "@/lib/store";
import { fmtUsd } from "@/lib/portfolio";
import { normalizeAsset, validAssetTicker } from "@/lib/assets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Change, Spinner } from "./Change";
import type { Quote } from "@/lib/types";

export function WatchlistPanel({ compact = false }: { compact?: boolean }) {
  const { watchlist, addWatch, removeWatch } = useStore();
  const { quotes } = useQuotes(watchlist);
  const [t, setT] = useState("");
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const v = normalizeAsset(t);
    if (!validAssetTicker(v)) { toast.error("Enter a US stock ticker or SOL, e.g. NVDA or SOL."); return; }
    if (watchlist.includes(v)) { toast.info(`${v} is already on your watchlist.`); return; }
    addWatch(v);
    setT("");
  };
  return (
    <section className="rounded-xl border border-border bg-card">
      <div className="border-b border-border p-4">
        <h2 className="font-semibold">Watchlist</h2>
        <p className="text-xs text-muted-foreground">Live stock and SOL prices · tap an asset for its chart</p>
      </div>
      {!compact && (
        <form onSubmit={add} className="flex gap-2 border-b border-border p-4">
          <Input aria-label="Add ticker" placeholder="Add AMZN or SOL" value={t} onChange={(e) => setT(e.target.value)} />
          <Button type="submit"><Plus className="h-4 w-4" /> Add</Button>
        </form>
      )}
      {watchlist.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Your watchlist is empty.</p>
      ) : (
        <ul className="divide-y divide-border">
          {watchlist.map((s) => (
            <Row key={s} ticker={s} quote={quotes[s]} onRemove={compact ? undefined : () => removeWatch(s)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ ticker, quote, onRemove }: { ticker: string; quote: Quote | undefined; onRemove?: (() => void) | undefined }) {
  const { openChart } = useStore();
  const profile = useProfile(ticker);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3">
      <button onClick={() => openChart(ticker)} className="min-w-0 text-left">
        <p className="font-semibold">{ticker}</p>
        <p className="truncate text-xs text-muted-foreground">{profile.data?.name ?? "—"}</p>
      </button>
      <button onClick={() => openChart(ticker)} className="text-right">
        {quote ? (
          <>
            <p className="tabular font-medium">{fmtUsd(quote.c)}</p>
            <Change d={quote.d} dp={quote.dp} className="text-xs" />
          </>
        ) : (
          <Spinner />
        )}
      </button>
      {onRemove ? (
        <Button variant="ghost" size="icon" aria-label={`Remove ${ticker}`} onClick={onRemove}>
          <X className="h-4 w-4 text-muted-foreground" />
        </Button>
      ) : (
        <span />
      )}
    </li>
  );
}
