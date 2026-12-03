import { useQuery } from "@tanstack/react-query";
import { groupedDaily } from "./api";
import { rankMovers, type Mover } from "./indicators";
import { useStore } from "./store";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Finds the last two sessions with data and ranks the whole US market for quick-trade candidates. */
async function loadMovers(key: string): Promise<{ date: string; movers: Mover[] }> {
  const cacheKey = "movers:v1";
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const hit = JSON.parse(raw) as { at: number; date: string; movers: Mover[] };
      if (Date.now() - hit.at < 3 * 3600_000) return hit;
    }
  } catch { /* ignore */ }
  const sessions: { date: string; rows: Awaited<ReturnType<typeof groupedDaily>> }[] = [];
  const d = new Date();
  for (let i = 0; i < 8 && sessions.length < 2; i++) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const date = ymd(d);
    const rows = await groupedDaily(date, key);
    if (rows.length) sessions.push({ date, rows });
  }
  if (sessions.length < 2) return { date: "", movers: [] };
  const prev = Object.fromEntries(sessions[1]!.rows.map((r) => [r.T, r.c]));
  const out = { at: Date.now(), date: sessions[0]!.date, movers: rankMovers(sessions[0]!.rows, prev) };
  try { localStorage.setItem(cacheKey, JSON.stringify(out)); } catch { /* full */ }
  return out;
}

export function useMovers() {
  const { keys } = useStore();
  return useQuery({ queryKey: ["movers", keys.polygon], queryFn: () => loadMovers(keys.polygon), staleTime: 30 * 60_000, retry: 1, retryDelay: 61_000 });
}
