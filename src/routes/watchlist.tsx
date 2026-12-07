import { createFileRoute } from "@tanstack/react-router";
import { WatchlistPanel } from "@/components/app/WatchlistPanel";

export const Route = createFileRoute("/watchlist")({
  head: () => ({
    meta: [
      { title: "Watchlist · Ticker Desk" },
      { name: "description", content: "Track US stocks and SOL with live prices and market changes." },
      { property: "og:title", content: "Watchlist · Ticker Desk" },
      { property: "og:description", content: "Track US stocks and SOL with live prices and market changes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Watchlist</h1>
        <p className="text-sm text-muted-foreground">Add or remove US stocks and SOL you're watching.</p>
      </div>
      <WatchlistPanel />
    </div>
  ),
});
