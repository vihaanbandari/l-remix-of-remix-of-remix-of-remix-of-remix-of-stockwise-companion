import { createFileRoute } from "@tanstack/react-router";
import { BudgetBar } from "@/components/app/BudgetBar";
import { PortfolioSummary } from "@/components/app/PortfolioSummary";
import { AiChat } from "@/components/app/AiChat";
import { LiveSignals } from "@/components/app/LiveSignals";
import { Holdings } from "@/components/app/Holdings";
import { Scanner } from "@/components/app/Scanner";
import { TradeHistory } from "@/components/app/TradeHistory";
import { WatchlistPanel } from "@/components/app/WatchlistPanel";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · Ticker Desk" },
      { name: "description", content: "Live portfolio value, AI trade signals and an AI assistant for your Cash App stocks." },
      { property: "og:title", content: "Dashboard · Ticker Desk" },
      { property: "og:description", content: "Live portfolio value, AI trade signals and an AI assistant for your Cash App stocks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Your Cash App portfolio, live.</p>
      </div>
      <BudgetBar />
      <PortfolioSummary />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <AiChat />
        <LiveSignals />
      </div>
      <Scanner />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Holdings />
        <WatchlistPanel compact />
      </div>
      <TradeHistory />
    </div>
  );
}
