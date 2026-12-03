import { Fragment, type ReactNode } from "react";

const TICKER_BOLD = /^\$?[A-Z]{1,5}$/;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\$[A-Z]{1,5}\b)/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    const k = `${key}-${i++}`;
    if (tok.startsWith("**")) {
      const inner = tok.slice(2, -2);
      out.push(
        TICKER_BOLD.test(inner) ? <Ticker key={k}>{inner.replace("$", "")}</Ticker> : (
          <strong key={k} className="font-semibold text-foreground">{inner}</strong>
        ),
      );
    } else if (tok.startsWith("`")) {
      out.push(<code key={k} className="rounded bg-background/60 px-1 py-0.5 font-mono text-[0.85em] text-primary-glow">{tok.slice(1, -1)}</code>);
    } else {
      out.push(<Ticker key={k}>{tok.slice(1)}</Ticker>);
    }
    last = idx + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Ticker({ children }: { children: ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex items-center rounded-md border border-primary/40 bg-primary/15 px-1.5 py-px font-mono text-[0.8em] font-semibold tracking-wide text-primary-glow">
      ${children}
    </span>
  );
}

/** Lightweight markdown renderer for AI replies: headings, bullets, numbered lists, bold, code, $TICKER pills. */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const k = `l${blocks.length}`;
    blocks.push(
      list.ordered ? (
        <ol key={k} className="space-y-1.5 pl-1">
          {list.items.map((it, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-px font-mono text-xs font-semibold text-primary-glow">{i + 1}.</span>
              <span className="min-w-0">{inline(it, `${k}-${i}`)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ul key={k} className="space-y-1.5 pl-1">
          {list.items.map((it, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400 shadow-[0_0_6px_rgba(20,184,166,0.8)]" />
              <span className="min-w-0">{inline(it, `${k}-${i}`)}</span>
            </li>
          ))}
        </ul>
      ),
    );
    list = null;
  };
  lines.forEach((raw, n) => {
    const line = raw.trimEnd();
    const h = /^#{1,6}\s+(.*)$/.exec(line.trim());
    const b = /^\s*[-*•]\s+(.*)$/.exec(line);
    const o = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) {
      flush();
      blocks.push(
        <div key={`h${n}`} className="mt-3 flex items-center gap-2 first:mt-0">
          <span className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-primary-glow">
            {inline(h[1]!.replace(/\*\*/g, ""), `h${n}`)}
          </span>
          <span className="h-px flex-1 bg-linear-to-r from-primary/40 to-transparent" />
        </div>,
      );
    } else if (b || o) {
      const ordered = !!o && !b;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((b ?? o)![1]!);
    } else if (!line.trim()) {
      flush();
    } else if (/^-{3,}$/.test(line.trim())) {
      flush();
      blocks.push(<hr key={`r${n}`} className="border-border" />);
    } else {
      flush();
      blocks.push(<p key={`p${n}`}>{inline(line, `p${n}`)}</p>);
    }
  });
  flush();
  return <div className="space-y-2">{blocks.map((x, i) => <Fragment key={i}>{x}</Fragment>)}</div>;
}
