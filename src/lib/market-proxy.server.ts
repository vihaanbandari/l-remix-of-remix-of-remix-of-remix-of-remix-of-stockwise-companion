import { isCooling, newKeyStatus, noteRateLimit, noteSuccess, type KeyStatus, type Provider } from "./rate-limits";

const bases: Record<Provider, string> = {
  finnhub: "https://finnhub.io/api/v1/",
  massive: "https://api.massive.com/",
  groq: "https://api.groq.com/openai/v1/",
};

export function createMarketProxy(fetcher: typeof fetch = fetch, now = () => Date.now()) {
  const statuses = [
    newKeyStatus("finnhub", "primary"),
    newKeyStatus("massive", "primary"),
    newKeyStatus("massive", "backup"),
    newKeyStatus("groq", "primary"),
  ];

  function configuredStatuses() {
    for (const status of statuses) status.configured = Boolean(readKey(status));
    return statuses;
  }

  // Called only inside request handlers; never export, log, or serialize a key.
  function readKey(status: KeyStatus) {
    if (status.provider === "massive") return process.env[status.slot === "backup" ? "MASSIVE_BACKUP_API_KEY" : "MASSIVE_API_KEY"] ?? "";
    return process.env[status.provider === "finnhub" ? "FINNHUB_API_KEY" : "GROQ_API_KEY"] ?? "";
  }

  function statusHeaders() {
    return { "Cache-Control": "no-store", "X-Key-Status": JSON.stringify(configuredStatuses()) };
  }

  function coolingResponse(candidates: KeyStatus[]) {
    const waits = candidates.filter((s) => s.configured && isCooling(s, now())).map((s) => s.retryAt ?? now());
    const wait = waits.length ? Math.max(1, Math.ceil((Math.min(...waits) - now()) / 1000)) : 60;
    return Response.json({ error: "Rate limit reached. Retry after the cooldown." }, {
      status: 429, headers: { ...statusHeaders(), "Retry-After": String(wait) },
    });
  }

  async function forward(request: Request, splat: string): Promise<Response> {
    if (splat === "status" && request.method === "GET") {
      return Response.json({ keys: configuredStatuses(), observedAt: now() }, { headers: { "Cache-Control": "no-store" } });
    }
    const [name, ...rest] = splat.split("/");
    if (name !== "finnhub" && name !== "massive" && name !== "groq") return new Response("Not found", { status: 404 });
    if (!rest.length || rest.some((p) => p === ".." || p === "")) return new Response("Not found", { status: 404 });
    const base = new URL(bases[name]);
    const target = new URL(rest.join("/"), base);
    if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname)) return new Response("Not found", { status: 404 });
    const incoming = new URL(request.url);
    incoming.searchParams.forEach((value, key) => {
      if (key !== "token" && key !== "apiKey") target.searchParams.set(key, value);
    });
    const candidates = configuredStatuses().filter((s) => s.provider === name && s.configured);
    if (!candidates.length) return Response.json({ error: "Service key is not configured." }, { status: 503, headers: statusHeaders() });
    const body = request.method === "POST" ? await request.text() : null;
    for (const status of candidates) {
      if (isCooling(status, now())) continue;
      const url = new URL(target);
      const headers = new Headers({ "Content-Type": "application/json" });
      const key = readKey(status);
      if (name === "groq") headers.set("Authorization", `Bearer ${key}`);
      else url.searchParams.set(name === "finnhub" ? "token" : "apiKey", key);
      let response: Response;
      try {
        response = await fetcher(url, { method: request.method, headers, body, redirect: "manual" });
      } catch {
        return Response.json({ error: "Service is temporarily unavailable." }, { status: 502, headers: statusHeaders() });
      }
      if (response.status === 429) {
        noteRateLimit(status, response.headers, now());
        await response.body?.cancel();
        continue;
      }
      if (response.ok) {
        noteSuccess(status, now());
        return new Response(response.body, { status: response.status, headers: {
          ...statusHeaders(), "Content-Type": response.headers.get("Content-Type") ?? "application/json",
          "X-Key-Used": `${status.provider}:${status.slot}`,
        } });
      }
      // Do not relay provider errors that could echo credentials or authenticated URLs.
      await response.body?.cancel();
      return Response.json({ error: response.status === 401 || response.status === 403 ? "Service rejected the API key." : "Service request failed." }, {
        status: response.status >= 400 ? response.status : 502, headers: statusHeaders(),
      });
    }
    return coolingResponse(candidates);
  }
  return { forward };
}

// Best-effort recent activity for this server instance; no credentials in state.
export const marketProxy = createMarketProxy();