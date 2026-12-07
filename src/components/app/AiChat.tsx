import { useEffect, useRef, useState } from "react";
import { Activity, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { groqStream } from "@/lib/api";
import { buildPortfolioContext } from "@/lib/context";
import { useStore } from "@/lib/store";
import { useSignals } from "@/lib/signals";
import { useMovers } from "@/lib/movers";
import { useSolanaDesk } from "@/lib/solana";
import { Button } from "@/components/ui/button";
import { Markdown } from "./Markdown";

const RULES = `How to answer:
- Answer the exact question in the first sentence. Lead with the verdict (e.g. "Hold.", "Yes, you're up $42.").
- Then at most 3 short bullets of reasons, using real numbers from the user's data below.
- Plain words a beginner understands; if you must use a trading term, explain it in a few words.
- No headings, no emojis, no long intros. Under 120 words unless the user asks for more.
- You can see everything in the app: budget, cash, total profit, trade history, positions, watchlist, every signal with its reasoning, the market scan and which chart is open. You can see all of the user's trades, positions, profit/loss and signals below; use them, never ask the user for them.
- If data is missing (e.g. no price), say so in one line.
- This is an aggressive small-account desk: the user wants maximum upside and puts ALL available cash into one top play. Trades are held days, not years. Rank ideas by size of upside and speed; any stock price is fine.
- For SOL, use the dedicated SOLANA DESK data: compare 1H, 6H and 1D setups, quote change is rolling 24h, and quantities are SOL rather than shares. Historical hit rate is not a forecast; never promise 90% accuracy or guaranteed profit.
- For any buy, give entry, stop and target, the risk level, and exactly how many shares the CASH LEFT TO TRADE buys (all in), plus the dollar gain at target and dollar loss at stop. Always say how much cash is left after the buy.
- If cash left is $0 or less, say so and suggest which holding to sell first to free up money.
- To find new opportunities, use the MARKET SCAN list; say they need a full check (add to watchlist) before buying, and mention in one short line that HIGH risk names can drop fast.
- If a held stock is at or below its stop, tell the user to sell. If near target, suggest taking profit.
- Finish with "Not financial advice." only when you recommend buying or selling.`;

export function AiChat() {
  const { keys, holdings, watchlist, chat, setChat, budget, history, chartTicker } = useStore();
  const { quotes, signals } = useSignals();
  const movers = useMovers();
  const solana = useSolanaDesk();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const firstTicker = holdings[0]?.ticker ?? watchlist[0] ?? "AAPL";
  const chips = ["How am I doing overall?", "What's the best SOL setup right now?", `Should I hold or sell ${firstTicker}?`, "Which of my stocks is doing worst?", "Find me the best quick trade right now", "Explain my signals simply"];

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [chat, busy, streaming]);

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || busy) return;
    const next = [...chat, { role: "user" as const, text: msg }];
    setChat(next);
    setInput("");
    setBusy(true);
    try {
      const system = `You are a friendly, direct trading helper for a short-term trader who tracks US stocks and SOL (fractional quantities, no options) and is growing a small account and wants quick, maximum-profit trades.

${RULES}

${buildPortfolioContext(holdings, watchlist, quotes, signals, movers.data?.movers, budget, history, chartTicker, { setups: solana.setups, backtest: solana.backtest })}`;
      const reply = await groqStream(keys.groq, system, next.slice(-12), keys.groqModel, (_c, full) => setStreaming(full));
      setChat([...next, { role: "model", text: reply }]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI request failed.");
      setChat(chat);
      setInput(msg);
    } finally {
      setStreaming(null);
      setBusy(false);
    }
  };

  return (
    <section className="flex h-[560px] min-w-0 flex-col rounded-2xl border border-primary/30 bg-card shadow-(--shadow-elegant)">
      <div className="flex items-center justify-between border-b border-border p-4">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary-glow" />
          <div className="min-w-0"><h2 className="font-display font-semibold">Ask the AI</h2><p className="text-xs text-muted-foreground">It sees every trade you logged and how each one is doing.</p></div>
        </div>
        {chat.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setChat([])}>
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {chat.length === 0 && (
          <p className="text-sm text-muted-foreground">Ask anything in plain words — "Am I making money?", "Should I sell TSLA?". You get a straight answer first.</p>
        )}
        {chat.map((m, i) =>
          m.role === "user" ? (
            <div
              key={i}
              className="ml-auto max-w-[88%] whitespace-pre-wrap rounded-xl bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground animate-in fade-in-50 slide-in-from-bottom-2 duration-300"
            >
              {m.text}
            </div>
          ) : (
            <div
              key={i}
              className="max-w-[92%] rounded-xl border border-primary/20 bg-secondary/80 px-4 py-3 text-sm leading-relaxed text-foreground/90 animate-in fade-in-50 slide-in-from-bottom-2 duration-300"
            >
              <Markdown text={m.text} />
            </div>
          ),
        )}
        {busy && streaming && (
          <div className="max-w-[92%] rounded-xl border border-primary/30 bg-secondary/80 px-4 py-3 text-sm leading-relaxed text-foreground/90 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
            <Markdown text={streaming} />
            <span className="inline-block w-1.5 h-4 ml-1 bg-primary-glow rounded-sm animate-pulse" />
          </div>
        )}
        {busy && !streaming && (
          <div className="flex w-fit items-center gap-2.5 rounded-xl border border-primary/30 bg-secondary/60 px-3.5 py-2.5 text-sm text-primary-glow animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
            <span className="relative flex h-5 w-5 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" />
              <Activity className="relative h-4 w-4 animate-pulse" />
            </span>
            <span className="animate-pulse">Thinking…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="flex gap-2 overflow-x-auto px-4 pb-2">
        {chips.map((c) => (
          <button
            key={c}
            onClick={() => send(c)}
            disabled={busy}
            className="shrink-0 rounded-full border border-primary/40 bg-accent px-3 py-1.5 text-xs font-medium text-primary-glow transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
          >
            {c}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="flex gap-2 border-t border-border p-3"
      >
        <input
          aria-label="Message the AI"
          suppressHydrationWarning
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about a trade…"
          className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-hidden focus:ring-2 focus:ring-ring"
        />
        <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </section>
  );
}
