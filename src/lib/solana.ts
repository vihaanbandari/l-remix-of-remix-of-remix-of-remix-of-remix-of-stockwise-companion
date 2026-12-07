import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { solanaCandles } from "./api";
import { SOL_TICKER } from "./assets";
import { backtestSignals, computeSetup, setupSignal, type BacktestResult, type TradeSetup } from "./indicators";
import { useSignals } from "./signals";
import { useStore } from "./store";
import type { SignalLabel } from "./types";

export type SolanaFrame = "1H" | "6H" | "1D";
export type SolanaFrameSetup = { id: SolanaFrame; label: string; setup: TradeSetup | null; signal: SignalLabel | null };
export type SolanaAIContext = { setups: Record<SolanaFrame, TradeSetup | null>; backtest: BacktestResult | null };

/** Shared live SOL desk data; React Query deduplicates requests made by the panel and AI chat. */
export function useSolanaDesk() {
  const { quotes, signals } = useSignals();
  const { holdings } = useStore();
  const hourly = useQuery({ queryKey: ["solana", "candles", 3600], queryFn: () => solanaCandles(3600, 288), refetchInterval: 60_000, staleTime: 45_000, retry: 1 });
  const sixHour = useQuery({ queryKey: ["solana", "candles", 21600], queryFn: () => solanaCandles(21600, 300), refetchInterval: 60_000, staleTime: 45_000, retry: 1 });
  const daily = useQuery({ queryKey: ["solana", "candles", 86400], queryFn: () => solanaCandles(86400, 180), refetchInterval: 5 * 60_000, staleTime: 4 * 60_000, retry: 1 });

  const setups = useMemo<Record<SolanaFrame, TradeSetup | null>>(() => ({
    "1H": hourly.data?.length ? computeSetup(hourly.data) : null,
    "6H": sixHour.data?.length ? computeSetup(sixHour.data) : null,
    "1D": daily.data?.length ? computeSetup(daily.data) : null,
  }), [hourly.data, sixHour.data, daily.data]);

  const backtest = useMemo(() => (hourly.data && hourly.data.length > 51 ? backtestSignals(hourly.data, 12) : null), [hourly.data]);
  const held = holdings.some((h) => h.ticker === SOL_TICKER);
  const frames: SolanaFrameSetup[] = [
    { id: "1H", label: "Fast · 12h target window", setup: setups["1H"], signal: setups["1H"] ? setupSignal(setups["1H"], held) : null },
    { id: "6H", label: "Swing · multi-day setup", setup: setups["6H"], signal: setups["6H"] ? setupSignal(setups["6H"], held) : null },
    { id: "1D", label: "Trend · bigger picture", setup: setups["1D"], signal: setups["1D"] ? setupSignal(setups["1D"], held) : null },
  ];
  const best = frames
    .filter((f): f is SolanaFrameSetup & { setup: TradeSetup; signal: SignalLabel } => !!f.setup && !!f.signal)
    .sort((a, b) => b.setup.score - a.setup.score)[0] ?? null;

  return {
    quote: quotes[SOL_TICKER],
    signal: signals[SOL_TICKER],
    setups,
    frames,
    best,
    backtest,
    held,
    loading: hourly.isLoading || sixHour.isLoading || daily.isLoading,
    error: hourly.error ?? sixHour.error ?? daily.error,
  };
}
