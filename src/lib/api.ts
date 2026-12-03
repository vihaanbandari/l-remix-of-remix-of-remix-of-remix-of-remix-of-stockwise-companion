import type { ChatMessage, Quote } from "./types";
import { trackedFetch } from "./rate-limits";

export class ApiError extends Error {
  constructor(public provider: string, message: string, public status?: number) {
    super(message);
  }
}

function describe(provider: string, status: number) {
  if (status === 429) return `${provider} rate limit reached (free tier). Wait a minute and try again.`;
  if (status === 401 || status === 403) return `${provider} rejected the API key. Check it in Settings.`;
  return `${provider} request failed (${status}).`;
}

// A key typed in Settings wins; otherwise requests go through the app's proxy, which adds the saved project keys.
const finnhubUrl = (path: string, key: string) =>
  key.trim() ? `https://finnhub.io/api/v1/${path}&token=${key}` : `/api/proxy/finnhub/${path}`;
const massiveUrl = (path: string, key: string) =>
  key.trim() ? `https://api.massive.com/${path}&apiKey=${key}` : `/api/proxy/massive/${path}`;
const groqUrl = (key: string) => (key.trim() ? "https://api.groq.com/openai/v1/chat/completions" : "/api/proxy/groq/chat/completions");
const groqHeaders = (key: string): Record<string, string> =>
  key.trim() ? { "Content-Type": "application/json", Authorization: `Bearer ${key}` } : { "Content-Type": "application/json" };

/* ---------- Finnhub: prices, profiles ---------- */
export async function finnhubQuote(ticker: string, key: string): Promise<Quote> {
  const r = await trackedFetch("finnhub", Boolean(key.trim()), finnhubUrl(`quote?symbol=${encodeURIComponent(ticker)}`, key));
  if (!r.ok) throw new ApiError("Finnhub", describe("Finnhub", r.status), r.status);
  const q = (await r.json()) as Quote;
  if (!q || (q.c === 0 && q.pc === 0)) throw new ApiError("Finnhub", `No US quote found for ${ticker}.`);
  return q;
}

export async function finnhubProfile(ticker: string, key: string): Promise<{ name: string }> {
  const r = await trackedFetch("finnhub", Boolean(key.trim()), finnhubUrl(`stock/profile2?symbol=${encodeURIComponent(ticker)}`, key));
  if (!r.ok) throw new ApiError("Finnhub", describe("Finnhub", r.status), r.status);
  const p = (await r.json()) as { name?: string };
  return { name: p.name ?? ticker };
}

/* ---------- Massive (formerly Polygon.io): charts only ---------- */
export type Range = "1D" | "1W" | "1M" | "3M";
export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function polygonBars(ticker: string, range: Range, key: string): Promise<Bar[]> {
  const to = new Date();
  const from = new Date();
  const cfg = {
    "1D": { mult: 5, span: "minute", days: 5 },
    "1W": { mult: 1, span: "hour", days: 7 },
    "1M": { mult: 1, span: "day", days: 31 },
    "3M": { mult: 1, span: "day", days: 92 },
  }[range];
  from.setDate(from.getDate() - cfg.days);
  const url = massiveUrl(`v2/aggs/ticker/${encodeURIComponent(ticker)}/range/${cfg.mult}/${cfg.span}/${ymd(from)}/${ymd(to)}?adjusted=true&sort=asc&limit=50000`, key);
  const r = await trackedFetch("massive", Boolean(key.trim()), url);
  if (!r.ok) throw new ApiError("Polygon", describe("Polygon", r.status), r.status);
  const j = (await r.json()) as { results?: Bar[] };
  let bars = j.results ?? [];
  if (range === "1D" && bars.length) {
    // keep only the most recent trading day
    const last = new Date(bars[bars.length - 1]!.t).toDateString();
    bars = bars.filter((b) => new Date(b.t).toDateString() === last);
  }
  return bars;
}

export async function polygonDayStats(ticker: string, key: string): Promise<Bar | null> {
  const r = await trackedFetch("massive", Boolean(key.trim()), massiveUrl(`v2/aggs/ticker/${encodeURIComponent(ticker)}/prev?adjusted=true`, key));
  if (!r.ok) throw new ApiError("Polygon", describe("Polygon", r.status), r.status);
  const j = (await r.json()) as { results?: Bar[] };
  return j.results?.[0] ?? null;
}

/** ~6 months of daily bars for indicators (RSI, ATR, moving averages). */
export async function dailyBars(ticker: string, key: string): Promise<Bar[]> {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 180);
  const r = await trackedFetch("massive", Boolean(key.trim()), massiveUrl(`v2/aggs/ticker/${encodeURIComponent(ticker)}/range/1/day/${ymd(from)}/${ymd(to)}?adjusted=true&sort=asc&limit=500`, key));
  if (!r.ok) throw new ApiError("Polygon", describe("Polygon", r.status), r.status);
  return ((await r.json()) as { results?: Bar[] }).results ?? [];
}

/** Every US stock's bar for one session (YYYY-MM-DD). Empty on weekends/holidays. */
export async function groupedDaily(date: string, key: string): Promise<(Bar & { T: string })[]> {
  const r = await trackedFetch("massive", Boolean(key.trim()), massiveUrl(`v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true`, key));
  if (!r.ok) throw new ApiError("Polygon", describe("Polygon", r.status), r.status);
  return ((await r.json()) as { results?: (Bar & { T: string })[] }).results ?? [];
}

/* ---------- Groq: AI (OpenAI-compatible) ---------- */
export const GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] as const;
export const DEFAULT_GROQ_MODEL = GROQ_MODELS[0];

export async function groqGenerate(
  key: string,
  system: string,
  messages: ChatMessage[],
  json = false,
  model: string = DEFAULT_GROQ_MODEL,
): Promise<string> {
  const r = await trackedFetch("groq", Boolean(key.trim()), groqUrl(key), {
    method: "POST",
    headers: groqHeaders(key),
    body: JSON.stringify({
      model: model || DEFAULT_GROQ_MODEL,
      temperature: json ? 0.4 : 0.7,
      ...(json ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: system },
        ...messages.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
      ],
    }),
  });
  if (!r.ok) {
    let detail = "";
    try {
      detail = ((await r.json()) as { error?: { message?: string } }).error?.message ?? "";
    } catch {
      /* body was not JSON */
    }
    throw new ApiError("Groq", detail ? `Groq error (${r.status}): ${detail}` : describe("Groq", r.status), r.status);
  }
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  const text = j.choices?.[0]?.message?.content ?? "";
  if (!text) throw new ApiError("Groq", "Groq returned an empty response.");
  return text;
}

/** Streams a Groq chat completion over SSE, calling onToken for each text chunk. Returns the full text. */
export async function groqStream(
  key: string,
  system: string,
  messages: ChatMessage[],
  model: string = DEFAULT_GROQ_MODEL,
  onToken?: (chunk: string, full: string) => void,
): Promise<string> {
  const r = await trackedFetch("groq", Boolean(key.trim()), groqUrl(key), {
    method: "POST",
    headers: groqHeaders(key),
    body: JSON.stringify({
      model: model || DEFAULT_GROQ_MODEL,
      temperature: 0.7,
      stream: true,
      messages: [
        { role: "system", content: system },
        ...messages.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
      ],
    }),
  });
  if (!r.ok || !r.body) {
    let detail = "";
    try {
      detail = ((await r.json()) as { error?: { message?: string } }).error?.message ?? "";
    } catch {
      /* body was not JSON */
    }
    throw new ApiError("Groq", detail ? `Groq error (${r.status}): ${detail}` : describe("Groq", r.status), r.status);
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const data = t.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const j = JSON.parse(data) as { choices?: { delta?: { content?: string } }[]; error?: { message?: string } };
        if (j.error?.message) throw new ApiError("Groq", `Groq error: ${j.error.message}`);
        const chunk = j.choices?.[0]?.delta?.content ?? "";
        if (chunk) {
          full += chunk;
          onToken?.(chunk, full);
        }
      } catch (e) {
        if (e instanceof ApiError) throw e;
      }
    }
  }
  if (!full) throw new ApiError("Groq", "Groq returned an empty response.");
  return full;
}
