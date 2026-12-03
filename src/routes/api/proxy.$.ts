import { createFileRoute } from "@tanstack/react-router";

// Forwards market/AI calls with the keys saved as project secrets, so they never ship in the browser code.
const TARGETS: Record<string, { base: string; auth: (u: URL, h: Headers) => void }> = {
  finnhub: { base: "https://finnhub.io/api/v1/", auth: (u) => u.searchParams.set("token", process.env["FINNHUB_API_KEY"] ?? "") },
  massive: { base: "https://api.massive.com/", auth: (u) => u.searchParams.set("apiKey", process.env["MASSIVE_API_KEY"] ?? "") },
  groq: { base: "https://api.groq.com/openai/v1/", auth: (_u, h) => h.set("Authorization", `Bearer ${process.env["GROQ_API_KEY"] ?? ""}`) },
};

async function forward(request: Request, splat: string) {
  const [name, ...rest] = splat.split("/");
  const t = name ? TARGETS[name] : undefined;
  if (!t || rest.some((p) => p === ".." || p === "")) return new Response("Not found", { status: 404 });
  const url = new URL(rest.join("/"), t.base);
  new URL(request.url).searchParams.forEach((v, k) => url.searchParams.set(k, v));
  const headers = new Headers({ "Content-Type": "application/json" });
  t.auth(url, headers);
  const r = await fetch(url, { method: request.method, headers, body: request.method === "POST" ? await request.text() : null });
  return new Response(r.body, { status: r.status, headers: { "Content-Type": r.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/proxy/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => forward(request, params._splat ?? ""),
      POST: ({ request, params }) => forward(request, params._splat ?? ""),
    },
  },
});
