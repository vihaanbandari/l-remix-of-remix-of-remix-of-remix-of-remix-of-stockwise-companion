import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "@/lib/store";
import type { ApiKeys } from "@/lib/types";
import { GROQ_MODELS } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyStatusPanel } from "@/components/app/KeyStatusPanel";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Ticker Desk" },
      { name: "description", content: "Manage market and AI keys, backup access, rate-limit activity and retry countdowns." },
      { property: "og:title", content: "Settings · Ticker Desk" },
      { property: "og:description", content: "Manage market and AI keys, backup access, rate-limit activity and retry countdowns." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Settings,
});

const FIELDS: { id: Exclude<keyof ApiKeys, "groqModel">; label: string; hint: string }[] = [
  { id: "finnhub", label: "Finnhub API key", hint: "Live prices, portfolio values and watchlist." },
  { id: "polygon", label: "Massive (formerly Polygon.io) API key", hint: "Charts and chart statistics only." },
  { id: "groq", label: "Groq API key", hint: "AI chat and live trade signals." },
];

function Settings() {
  const { keys, setKeys, ready } = useStore();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<ApiKeys>(keys);
  const [show, setShow] = useState(false);
  useEffect(() => {
    setDraft(keys);
  }, [keys, ready]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Your keys are already built in. Only fill these in to override them.</p>
      </div>
      <KeyStatusPanel />
      <form
        className="space-y-5 rounded-xl border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          setKeys({ finnhub: draft.finnhub.trim(), polygon: draft.polygon.trim(), groq: draft.groq.trim(), groqModel: draft.groqModel });
          void qc.invalidateQueries();
          toast.success("API keys saved.");
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary-glow" />
            <h2 className="font-semibold">API keys</h2>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShow((s) => !s)}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {show ? "Hide" : "Show"}
          </Button>
        </div>
        {FIELDS.map((f) => (
          <div key={f.id} className="space-y-1.5">
            <Label htmlFor={f.id}>{f.label}</Label>
            <Input
              id={f.id}
              type={show ? "text" : "password"}
              autoComplete="off"
              value={draft[f.id]}
              onChange={(e) => setDraft({ ...draft, [f.id]: e.target.value })}
              placeholder="Paste key"
            />
            <p className="text-xs text-muted-foreground">{f.hint}</p>
          </div>
        ))}
        <div className="space-y-1.5">
          <Label htmlFor="groqModel">Groq AI model</Label>
          <select
            id="groqModel"
            value={draft.groqModel}
            onChange={(e) => setDraft({ ...draft, groqModel: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
          >
            {GROQ_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">120B is smarter; 20B is faster.</p>
        </div>
        <Button type="submit" className="w-full sm:w-auto">Save keys</Button>
      </form>
    </div>
  );
}
