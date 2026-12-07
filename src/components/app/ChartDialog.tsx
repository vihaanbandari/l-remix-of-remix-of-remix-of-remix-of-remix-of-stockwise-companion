import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { polygonBars, polygonDayStats, solanaBars, solanaDayStats, type Range } from "@/lib/api";
import { formatQuantity, isSol, unitFor } from "@/lib/assets";
import { fmtPct, fmtUsd, fmtVol } from "@/lib/portfolio";
import { useStore } from "@/lib/store";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSignals } from "@/lib/signals";
import { aggregatePositions, budgetLeft, fmtSigned } from "@/lib/portfolio";
import { allInSize, type TradeSetup } from "@/lib/indicators";
import { RISK_CLASS } from "./Scanner";
import { SignalBadge } from "./LiveSignals";
import { Term } from "./Term";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "./Change";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useEffect } from "react";

const RANGES: { id: Range; label: string }[] = [
  { id: "1D", label: "1 Day" },
  { id: "1W", label: "1 Week" },
  { id: "1M", label: "1 Month" },
  { id: "3M", label: "3 Months" },
];

export function ChartDialog() {
  const { chartTicker, openChart } = useStore();
  return (
    <Sheet open={!!chartTicker} onOpenChange={(o) => !o && openChart(null)}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto border-border bg-card p-0 sm:max-w-lg">
        {chartTicker && <ChartBody ticker={chartTicker} />}
      </SheetContent>
    </Sheet>
  );
}

function ChartBody({ ticker }: { ticker: string }) {
  const { keys, holdings } = useStore();
  const { signals, quotes, checking, recheck } = useSignals();
  const sol = isSol(ticker);
  const sig = signals[ticker];
  const pos = aggregatePositions(holdings.filter((h) => h.ticker === ticker), quotes)[0];
  const [range, setRange] = useState<Range>("1M");
  const bars = useQuery({
    queryKey: ["bars", ticker, range, sol ? "coinbase-public" : keys.polygon],
    queryFn: () => sol ? solanaBars(range) : polygonBars(ticker, range, keys.polygon),
    retry: 0,
    staleTime: 60_000,
  });
  const stats = useQuery({
    queryKey: ["daystats", ticker, sol ? "coinbase-public" : keys.polygon],
    queryFn: () => sol ? solanaDayStats() : polygonDayStats(ticker, keys.polygon),
    retry: 0,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (bars.error) toast.error(bars.error.message);
  }, [bars.error]);
  useEffect(() => {
    if (stats.error && stats.error.message !== bars.error?.message) toast.error(stats.error.message);
  }, [stats.error, bars.error]);

  const data = (bars.data ?? []).map((b) => ({ t: b.t, c: b.c }));
  const first = data[0]?.c ?? 0;
  const last = data[data.length - 1]?.c ?? 0;
  const chg = first ? ((last - first) / first) * 100 : 0;
  const up = chg >= 0;
  const color = up ? "var(--gain)" : "var(--loss)";
  const fmtT = (t: number) =>
    range === "1D"
      ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });

  return (
    <>
      <SheetHeader className="border-b border-border p-5 text-left">
        <SheetTitle className="flex items-baseline gap-3 font-display">
          <span className="text-2xl">{ticker}</span>
          {data.length > 0 && (
            <span className="tabular text-base font-medium">
              {fmtUsd(last)} <span className={up ? "text-gain" : "text-loss"}>{fmtPct(chg)}</span>
            </span>
          )}
        </SheetTitle>
        <SheetDescription>{sol ? "SOL/USD signals and a quick-trade plan. Rolling 24h stats." : "What to do with this stock right now, and why."}</SheetDescription>
      </SheetHeader>
      <div className="space-y-5 p-5">
      <section aria-label="Signal" className="rounded-xl border border-primary/30 bg-background/60 p-4 shadow-(--shadow-elegant)">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary-glow" /> <Term k="signal">Signal</Term>
          </p>
          <Button variant="ghost" size="sm" onClick={() => recheck([ticker])} disabled={checking.size > 0}>
            {checking.has(ticker) ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />} Recheck
          </Button>
        </div>
        {sig ? (
          <>
            <div className="mt-2 flex items-center gap-3">
              <SignalBadge s={sig.signal} />
              <span className="tabular text-xs text-muted-foreground"><Term k="confidence">{sig.confidence}% confidence</Term></span>
            </div>
            <p className="mt-3 font-display text-xl font-semibold leading-snug">{sig.action}</p>
            <p className="mt-1 text-sm text-muted-foreground">{sig.rationale}</p>
            {sig.setup && <TradePlan setup={sig.setup} ticker={ticker} />}
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Evidence</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {sig.evidence.map((e) => (
                <li key={e} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-glow" />{e}</li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-muted-foreground">
              {sig.source === "ai" ? "AI-checked" : "Price-based (add a Groq key for AI)"} at {new Date(sig.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · rechecks on a 2%+ move · not financial advice
            </p>
          </>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> Checking this asset…</p>
        )}
      </section>
      {pos && (
        <section aria-label="Your position" className="grid grid-cols-3 gap-2">
          <Mini label={sol ? "You own" : <Term k="shares">You own</Term>} value={`${formatQuantity(ticker, pos.shares)} ${unitFor(ticker)}`} />
          <Mini label={<Term k="avg cost">Avg cost</Term>} value={fmtUsd(pos.avgCost)} />
          <Mini label={<Term k="profit / loss">Profit / loss</Term>} value={<span className={pos.pl >= 0 ? "text-gain" : "text-loss"}>{fmtSigned(pos.pl)}</span>} />
        </section>
      )}
      <div className="flex gap-1 rounded-lg bg-secondary p-1">
        {RANGES.map((r) => (
          <button
            key={r.id}
            onClick={() => setRange(r.id)}
            className={cn(
              "flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors",
              range === r.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>
      <div className="h-56 w-full">
        {bars.isLoading ? (
          <div className="flex h-full items-center justify-center"><Spinner className="h-6 w-6" /></div>
        ) : data.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {bars.error ? "Chart unavailable." : "No chart data for this period."}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="t" tickFormatter={fmtT} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} minTickGap={40} />
              <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => `$${v.toFixed(0)}`} />
              <Tooltip
                contentStyle={{ background: "var(--background)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                labelFormatter={(t: number) => new Date(t).toLocaleString()}
                formatter={(v: number) => [fmtUsd(v), "Close"]}
              />
              <Area type="monotone" dataKey="c" stroke={color} strokeWidth={2} fill="url(#fill)" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            [sol ? "24h high" : "day high", stats.data ? fmtUsd(stats.data.h) : "—"],
            [sol ? "24h low" : "day low", stats.data ? fmtUsd(stats.data.l) : "—"],
            [sol ? "24h open" : "open", stats.data ? fmtUsd(stats.data.o) : "—"],
            [sol ? "SOL volume" : "volume", stats.data ? fmtVol(stats.data.v) : "—"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg border border-border bg-background/50 p-3">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{sol ? k : <Term k={k as "day high" | "day low" | "open" | "volume"} className="capitalize" />}</p>
            <p className="tabular mt-1 font-semibold">{stats.isLoading ? <Spinner /> : v}</p>
          </div>
        ))}
      </div>
      </div>
    </>
  );
}

function Mini({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-background/50 p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="tabular mt-1 truncate text-sm font-semibold">{value}</p>
    </div>
  );
}

function TradePlan({ setup: s, ticker }: { setup: TradeSetup; ticker: string }) {
  const { holdings, budget } = useStore();
  const cash = budgetLeft(budget, holdings)?.left ?? 0;
  const size = allInSize(cash, s, isSol(ticker) ? 6 : 2);
  return (
    <div className="mt-4 rounded-xl border border-border bg-background/40 p-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Trade plan</p>
      <div className="tabular mt-2 grid grid-cols-4 gap-2 text-sm">
        <div><p className="text-[11px] text-muted-foreground">Entry</p><p className="font-semibold">{fmtUsd(s.entry)}</p></div>
        <div><p className="text-[11px] text-muted-foreground"><Term k="stop">Stop</Term></p><p className="font-semibold text-loss">{fmtUsd(s.stop)}</p><p className="text-[11px] text-loss">-{s.riskPct.toFixed(1)}%</p></div>
        <div><p className="text-[11px] text-muted-foreground"><Term k="target">Target</Term></p><p className="font-semibold text-gain">{fmtUsd(s.target)}</p><p className="text-[11px] text-gain">+{s.rewardPct.toFixed(1)}%</p></div>
        <div><p className="text-[11px] text-muted-foreground"><Term k="reward/risk">Reward/risk</Term></p><p className={cn("font-semibold", s.rr >= 2 ? "text-gain" : s.rr >= 1.5 ? "text-hold" : "text-loss")}>{s.rr.toFixed(1)}:1</p></div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        <Term k="risk level">Risk</Term>: <span className={cn("font-semibold", RISK_CLASS[s.risk])}>{s.risk}</span> (moves ~{s.atrPct.toFixed(1)}% a day) · <Term k="rsi">RSI</Term> {s.rsi.toFixed(0)} · trend {s.trend.toLowerCase()}
      </p>
      {size.shares > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          <Term k="position size">All in</Term>: your {fmtUsd(cash)} left buys about {formatQuantity(ticker, size.shares)} {unitFor(ticker)}. Target makes {fmtUsd(size.rewardUsd)}; stop loses {fmtUsd(size.riskUsd)}.
        </p>
      )}
    </div>
  );
}
