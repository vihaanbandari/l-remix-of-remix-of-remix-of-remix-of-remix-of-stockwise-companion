export type Provider = "finnhub" | "massive" | "groq";
export type KeySlot = "primary" | "backup" | "override";
export type KeyStatus = {
  provider: Provider;
  slot: KeySlot;
  configured: boolean;
  hits: number;
  lastHit: number | null;
  retryAt: number | null;
  estimated: boolean;
  lastSuccess: number | null;
};

// No credentials or credential-derived identifiers belong in status records.
export function newKeyStatus(provider: Provider, slot: KeySlot, configured = false): KeyStatus {
  return { provider, slot, configured, hits: 0, lastHit: null, retryAt: null, estimated: false, lastSuccess: null };
}

export function retryWindow(headers: Headers, now = Date.now()) {
  const retry = headers.get("Retry-After");
  if (retry !== null) {
    const seconds = Number(retry);
    if (retry.trim() && Number.isFinite(seconds) && seconds >= 0) {
      return { retryAt: now + Math.max(1, seconds) * 1000, estimated: false };
    }
    const date = Date.parse(retry);
    if (Number.isFinite(date) && date > now) return { retryAt: date, estimated: false };
  }
  // A retry estimate, NOT a guarantee that a daily/quota limit has reset.
  return { retryAt: now + 60_000, estimated: true };
}

export function noteRateLimit(status: KeyStatus, headers: Headers, now = Date.now()): void {
  Object.assign(status, retryWindow(headers, now), { lastHit: now, hits: status.hits + 1 });
}

export function isCooling(status: KeyStatus, now = Date.now()) {
  return status.retryAt !== null && status.retryAt > now;
}

export function noteSuccess(status: KeyStatus, now = Date.now()): void {
  status.lastSuccess = now;
  status.retryAt = null;
  status.estimated = false;
}

const overrides: Partial<Record<Provider, KeyStatus>> = {};
export function overrideStatuses(): KeyStatus[] {
  return Object.values(overrides);
}

// Direct browser overrides have separate cooldowns from the built-in keys.
export async function trackedFetch(provider: Provider, override: boolean, url: string, init?: RequestInit): Promise<Response> {
  if (!override) return fetch(url, init);
  const status = overrides[provider] ?? newKeyStatus(provider, "override", true);
  overrides[provider] = status;
  if (isCooling(status)) {
    return Response.json({ error: "Rate limit cooldown is active." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil(((status.retryAt ?? Date.now()) - Date.now()) / 1000)) },
    });
  }
  const response = await fetch(url, init);
  if (response.status === 429) noteRateLimit(status, response.headers);
  else if (response.ok) noteSuccess(status);
  return response;
}