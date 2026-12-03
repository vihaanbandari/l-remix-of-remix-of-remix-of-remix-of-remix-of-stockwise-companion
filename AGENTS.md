<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Architecture
- Holdings and trading capital are saved together in the external Supabase `settings` row `trading_account`; legacy holdings/budget rows are read only until the first financial save, while watchlist and chat retain their tables. Why: one snapshot prevents partially saved sales from crediting cash without removing shares or vice versa.
- Private API keys are never hardcoded in source; the Supabase URL and publishable anon key are intentionally hardcoded because they are public client credentials. Why: private keys would be exposed, while the anon key is designed for browser use and is constrained by RLS policies.
- Market/AI calls go straight from the browser in `src/lib/api.ts`. Why: browser-only requirement.
- Portfolio math and signal thresholds live in `src/lib/portfolio.ts`, tested in `src/test/portfolio.test.ts`.
- API keys live in project secrets (FINNHUB_API_KEY, MASSIVE_API_KEY, MASSIVE_BACKUP_API_KEY, GROQ_API_KEY); the browser calls `/api/proxy/<finnhub|massive|groq>/...` (src/routes/api/proxy.$.ts), which adds them. Keys typed in /settings override and do not use the built-in backup. Why: user wanted built-in keys without them shipping in the bundle.
- Quick-trade math (RSI, ATR, moving averages, stop/target, reward/risk, position sizing, market scan ranking) lives in `src/lib/indicators.ts`, tested in `src/test/indicators.test.ts`. Why: signals must rest on deterministic numbers; the AI only explains and refines them.
- Trade sizing is all-in: the chart's trade plan and the AI size buys with the budget's cash left (`allInSize`, `budgetLeft`). Why: the user runs a small account and wants maximum upside over risk caps.
- Financial writes require the external settings table and update the UI only after saving; localStorage budget is a legacy-read fallback only. Why: unsaved financial changes must not look successful.
- FIFO sale math lives in `src/lib/portfolio.ts`; capital changes by proceeds minus consumed cost basis and cash is capital minus remaining basis. Why: each sale increases available cash by actual proceeds, without double-counting released purchase cost.
- The market scan accepts any price from $0.50 and $2M+ dollar volume. Why: user wants any price range as long as the upside is huge.
- Daily bars and the market scan are cached in localStorage (6h / 3h) and bars load one ticker at a time. Why: the free Massive plan allows ~5 calls a minute.
- Market proxy execution lives in a dynamically imported server-only module; Massive falls back to its backup only after a primary 429 or during its cooldown. Why: keep secrets out of the browser and avoid repeatedly requesting a rate-limited key.
- Per-slot cooldowns use provider Retry-After when supplied, otherwise a labeled 60-second retry estimate; Settings polls credential-free recent server-instance activity and tracks browser overrides separately. Why: expose useful timing without promising a quota reset or storing credentials in status records.
