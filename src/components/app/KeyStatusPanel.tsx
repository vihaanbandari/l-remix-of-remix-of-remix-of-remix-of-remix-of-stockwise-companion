import { useEffect, useState } from "react";
import { Activity, Clock3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isCooling, overrideStatuses, type KeyStatus, type Provider } from "@/lib/rate-limits";

const names: Record<Provider, string> = { finnhub: "Finnhub", massive: "Massive", groq: "Groq" };

function time(value: number | null) {
  return value === null ? "—" : new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function countdown(retryAt: number | null, now: number) {
  const seconds = Math.max(0, Math.ceil(((retryAt ?? now) - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function KeyStatusPanel() {
  const [keys, setKeys] = useState<KeyStatus[]>([]);
  const [now, setNow] = useState(0);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch("/api/proxy/status", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Status unavailable");
        const result = await response.json() as { keys: KeyStatus[] };
        if (active) {
          setKeys([...result.keys, ...overrideStatuses()]);
          setError(false);
          setNow(Date.now());
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const poll = window.setInterval(() => void load(), 5000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { active = false; controller.abort(); window.clearInterval(poll); window.clearInterval(tick); };
  }, [refresh]);

  return (
    <section className="space-y-3 border-y border-border py-5" aria-label="API key status">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><Activity className="h-4 w-4 text-primary-glow" />Key status</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Refresh key status" title="Refresh key status" onClick={() => setRefresh((value) => value + 1)}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
      {error && <p className="text-sm text-loss" role="status">Status unavailable. Retrying shortly.</p>}
      {loading && <p className="text-sm text-muted-foreground">Checking key status…</p>}
      <div className="divide-y divide-border">
        {keys.map((key) => {
          const cooling = isCooling(key, now);
          const state = !key.configured ? "Not set" : cooling ? "Rate limited" : key.retryAt !== null ? "Ready to retry" : key.lastSuccess !== null ? "Working" : "Not checked yet";
          return (
            <div key={`${key.provider}:${key.slot}`} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-key-status={`${key.provider}:${key.slot}`}>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-medium">{names[key.provider]}</span>
                  <span className="text-xs text-muted-foreground">{key.slot === "backup" ? "Backup" : key.slot === "override" ? "Settings override" : "Primary"}</span>
                </div>
                <p className={`text-sm ${cooling ? "text-hold" : key.lastSuccess !== null && key.retryAt === null ? "text-gain" : "text-muted-foreground"}`}>{state}</p>
              </div>
              <div className="space-y-1 text-xs sm:text-right">
                {cooling && <p className="flex items-center gap-1.5 font-medium text-hold sm:justify-end"><Clock3 className="h-3.5 w-3.5" />{key.estimated ? "Retry estimate" : "Retry in"} <span className="tabular font-mono">{countdown(key.retryAt, now)}</span></p>}
                {key.retryAt !== null && <p className="text-muted-foreground">{key.estimated ? "Estimated retry" : "Retry at"} {time(key.retryAt)}</p>}
                <p className="text-muted-foreground">Rate-limit hits: <span className="tabular text-foreground">{key.hits}</span> · Last hit: {time(key.lastHit)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Recent activity only; counts may reset when the service restarts. Estimated retries may still be rate limited.</p>
    </section>
  );
}