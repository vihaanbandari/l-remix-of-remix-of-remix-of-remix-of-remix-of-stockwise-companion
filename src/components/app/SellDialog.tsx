import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { formatQuantity, isSol, unitFor } from "@/lib/assets";
import { fmtUsd } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function SellDialog({ ticker, shares, marketPrice, onClose }: { ticker: string; shares: number; marketPrice: number | null; onClose: () => void }) {
  const { sellHolding, savingTrade } = useStore();
  const [quantity, setQuantity] = useState(String(shares));
  const [price, setPrice] = useState(marketPrice === null ? "" : String(marketPrice));
  const [error, setError] = useState("");
  const count = Number(quantity);
  const salePrice = Number(price.replace(/[$,\s]/g, ""));
  const valid = Number.isFinite(count) && count > 0 && count <= shares && Number.isFinite(salePrice) && salePrice > 0 && Number.isFinite(count * salePrice);
  const unit = unitFor(ticker);
  const crypto = isSol(ticker);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || savingTrade) return;
    setError("");
    try {
      const proceeds = await sellHolding(ticker, count, salePrice);
      toast.success(`Sold ${formatQuantity(ticker, count)} ${ticker} · ${fmtUsd(proceeds)} added to cash`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your sale. Please try again.");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !savingTrade) onClose(); }}>
      <DialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-sm" onEscapeKeyDown={(e) => { if (savingTrade) e.preventDefault(); }} onPointerDownOutside={(e) => { if (savingTrade) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Sell {ticker}</DialogTitle>
          <DialogDescription>{formatQuantity(ticker, shares)} {unit} owned{marketPrice !== null ? ` · market ${fmtUsd(marketPrice)}` : " · market price unavailable"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { void confirm(e); }} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sale-shares">{crypto ? "SOL sold" : "Shares sold"}</Label>
            <Input id="sale-shares" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} disabled={savingTrade} />
            {quantity && (!Number.isFinite(count) || count <= 0 || count > shares) && <p className="text-xs text-loss">Enter more than 0 and no more than {formatQuantity(ticker, shares)} {unit}.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sale-price">Sale price per {crypto ? "SOL" : "share"}</Label>
            <Input id="sale-price" inputMode="decimal" placeholder="Actual sale price" value={price} onChange={(e) => setPrice(e.target.value)} disabled={savingTrade} />
          </div>
          <div className="flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-sm text-muted-foreground">Cash added</span>
            <span className="tabular text-xl font-semibold text-gain">{valid ? fmtUsd(count * salePrice) : "—"}</span>
          </div>
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={savingTrade} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!valid || savingTrade}><ArrowUpRight className="size-4" />{savingTrade ? "Saving…" : "Confirm sale"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
