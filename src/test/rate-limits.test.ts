import { afterEach, describe, expect, it, vi } from "vitest";
import { createMarketProxy } from "@/lib/market-proxy.server";
import { isCooling, newKeyStatus, noteRateLimit, retryWindow, trackedFetch } from "@/lib/rate-limits";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function setup(responses: Response[]) {
  // Synthetic test fixtures, never actual API credentials.
  vi.stubEnv("MASSIVE_API_KEY", "test-primary");
  vi.stubEnv("MASSIVE_BACKUP_API_KEY", "test-backup");
  let now = 1_000_000;
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
    const response = responses.shift();
    if (!response) throw new Error("Unexpected upstream request");
    return response;
  });
  const proxy = createMarketProxy(fetcher, () => now);
  const request = () => proxy.forward(new Request("http://localhost/api/proxy/massive/v2/aggs/ticker/AAPL/prev"), "massive/v2/aggs/ticker/AAPL/prev");
  const status = async () => {
    const response = await proxy.forward(new Request("http://localhost/api/proxy/status"), "status");
    return (await response.json()) as { keys: ReturnType<typeof newKeyStatus>[] };
  };
  return { request, status, fetcher, advance: (ms: number) => { now += ms; } };
}

describe("backup and cooldown rules", () => {
  it("uses Massive backup after the primary hits 429 and preserves the successful data", async () => {
    const test = setup([new Response(null, { status: 429, headers: { "Retry-After": "90" } }), Response.json({ results: [{ c: 200 }] })]);
    const response = await test.request();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [{ c: 200 }] });
    expect(response.headers.get("X-Key-Used")).toBe("massive:backup");
    expect(test.fetcher).toHaveBeenCalledTimes(2);
    const { keys } = await test.status();
    expect(keys.find((key) => key.provider === "massive" && key.slot === "primary")).toMatchObject({ hits: 1, retryAt: 1_090_000, estimated: false });
  });

  it("does not call the primary again while it cools down", async () => {
    const test = setup([new Response(null, { status: 429 }), Response.json({ ok: true }), Response.json({ ok: true })]);
    await test.request();
    const second = await test.request();
    expect(second.headers.get("X-Key-Used")).toBe("massive:backup");
    expect(test.fetcher).toHaveBeenCalledTimes(3);
  });

  it("returns to the primary after its retry time", async () => {
    const test = setup([new Response(null, { status: 429 }), Response.json({ ok: true }), Response.json({ ok: true })]);
    await test.request();
    test.advance(60_000);
    const second = await test.request();
    expect(second.headers.get("X-Key-Used")).toBe("massive:primary");
    const { keys } = await test.status();
    expect(keys.find((key) => key.provider === "massive" && key.slot === "primary")).toMatchObject({ hits: 1, retryAt: null, lastSuccess: 1_060_000 });
  });

  it("stops upstream calls when both keys are cooling, with the earliest retry", async () => {
    const test = setup([new Response(null, { status: 429, headers: { "Retry-After": "120" } }), new Response(null, { status: 429, headers: { "Retry-After": "30" } })]);
    expect((await test.request()).status).toBe(429);
    const second = await test.request();
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBe("30");
    expect(test.fetcher).toHaveBeenCalledTimes(2);
    expect((await test.status()).keys.filter((key) => key.provider === "massive").map((key) => key.hits)).toEqual([1, 1]);
  });

  it("does not switch keys for authentication errors", async () => {
    const test = setup([new Response(null, { status: 401 })]);
    expect((await test.request()).status).toBe(401);
    expect(test.fetcher).toHaveBeenCalledTimes(1);
  });

  it("works without a configured backup", async () => {
    const test = setup([new Response(null, { status: 429 })]);
    vi.stubEnv("MASSIVE_BACKUP_API_KEY", "");
    expect((await test.request()).status).toBe(429);
    expect(test.fetcher).toHaveBeenCalledTimes(1);
    expect((await test.status()).keys.find((key) => key.slot === "backup")?.configured).toBe(false);
  });

  it("leaves the backup unused when primary succeeds", async () => {
    const test = setup([Response.json({ ok: true })]);
    expect((await test.request()).headers.get("X-Key-Used")).toBe("massive:primary");
    expect(test.fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports rate limits for Finnhub and Groq independently", async () => {
    vi.stubEnv("FINNHUB_API_KEY", "test-finnhub");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "20" } }));
    const proxy = createMarketProxy(fetcher, () => 1000);
    for (const provider of ["finnhub", "groq"]) {
      const path = `${provider}/quote`;
      expect((await proxy.forward(new Request(`http://localhost/api/proxy/${path}`), path)).status).toBe(429);
    }
    const response = await proxy.forward(new Request("http://localhost/api/proxy/status"), "status");
    const { keys } = await response.json() as { keys: ReturnType<typeof newKeyStatus>[] };
    expect(keys.filter((key) => key.provider !== "massive").map((key) => ({ hits: key.hits, retryAt: key.retryAt }))).toEqual([{ hits: 1, retryAt: 21_000 }, { hits: 1, retryAt: 21_000 }]);
  });
});

describe("retry timing", () => {
  it("honors an exact provider Retry-After date", () => {
    expect(retryWindow(new Headers({ "Retry-After": "Thu, 03 Dec 2026 02:05:00 GMT" }), Date.parse("2026-12-03T02:04:00Z"))).toEqual({ retryAt: Date.parse("2026-12-03T02:05:00Z"), estimated: false });
  });

  it("labels the 60-second fallback as an estimate and counts repeated hits", () => {
    const status = newKeyStatus("massive", "primary", true);
    noteRateLimit(status, new Headers(), 1000);
    expect(status).toMatchObject({ hits: 1, lastHit: 1000, retryAt: 61_000, estimated: true });
    expect(isCooling(status, 60_999)).toBe(true);
    expect(isCooling(status, 61_000)).toBe(false);
    noteRateLimit(status, new Headers(), 61_000);
    expect(status).toMatchObject({ hits: 2, retryAt: 121_000 });
  });

  it("tracks and respects browser override cooldowns", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 429, headers: { "Retry-After": "10" } }));
    vi.stubGlobal("fetch", fetcher);
    expect((await trackedFetch("groq", true, "https://example.invalid/test")).status).toBe(429);
    expect((await trackedFetch("groq", true, "https://example.invalid/test")).status).toBe(429);
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    await trackedFetch("groq", true, "https://example.invalid/test");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});