import { createFileRoute } from "@tanstack/react-router";

async function forward(request: Request, splat: string) {
  const { marketProxy } = await import("@/lib/market-proxy.server");
  return marketProxy.forward(request, splat);
}

export const Route = createFileRoute("/api/proxy/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => forward(request, params._splat ?? ""),
      POST: ({ request, params }) => forward(request, params._splat ?? ""),
    },
  },
});
