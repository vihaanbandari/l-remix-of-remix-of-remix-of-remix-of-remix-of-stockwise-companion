# L Remix of Remix of Remix of Remix of Remix of Stockwise Companion

Build a comprehensive, AI-native Cash App Stock Trading Companion web application using Vite, React, TypeScript, Tailwind CSS, and Lucide icons. The app must run entirely in the browser and persist all user data securely in localStorage.

### 1. APPLICATION ENVIRONMENT & CONFIGURATION
- Pre-load and store the following API keys in localStorage on application initialization so the user doesn't have to enter them manually, but provide a 'Settings' view where they can modify or rotate them:
  * Finnhub API Key: dc6rcnhr01qiu768edm0dc6rcnhr01qiu768edmg (Used for all live prices, portfolio values, and watchlist data)
  * Polygon.io API Key: dc6rcnhr01qiu768edm0dc6rcnhr01qiu768edmg (Used STRICTLY and ONLY for rendering charts and chart stats)
  * Google Gemini API Key: AQ.Ab8RN6JVH_OZRYbyB6U3X9mh9CLA-dgYzjOnSLfOdyJeqm3IOw (Used for AI Chat and Live Signals)
- Design a single-page architecture with a persistent global state provider and elegant navigation sidebar supporting three main views: [Dashboard], [Watchlist], and [Settings].

### 2. VISUAL DESIGN & THEME (NO PURPLE)
- Theme: Deep slate and dark charcoal backgrounds (#0f172a, #1e293b) paired with clean, polished deep teal accents (#0d9488, #14b8a6).
- Use strict, professional typography with highly scannable layouts. 
- Implement responsive design optimized specifically for both mobile phone layouts (simulating a clean fintech mobile app experience) and desktop monitors.
- Use explicit visual indicators for market movements: positive returns/gains must use clean emerald greens; negative returns/losses must use sharp coral/crimson reds.

### 3. DUAL-API MARKET DATA HYBRID ARCHITECTURE
- **Finnhub API Data Layer (Core App Metrics)**:
  * Use Finnhub's real-time quote endpoints to fetch current stock prices, daily price changes, and percentage shifts for the Watchlist, Portfolio tracking, and Live Signal triggers. Limit scope strictly to US STOCKS.
- **Polygon.io API Data Layer (EXCLUSIVELY FOR CHARTS)**:
  * Do NOT use Polygon for standard textual dashboard prices.
  * Use Polygon's historical aggregate bars endpoint (/v2/aggs/ticker/...) exclusively to fetch data arrays to render the interactive stock price charts.
  * Use Polygon's ticker data to render the chart-specific statistics block immediately below the chart canvas (the day's High, Low, Open, and trading Volume).
- Implement strict loading spinners and global toast notifications to catch API errors, missing keys, or free-tier rate limits on both data providers.

### 4. CORE PORTFOLIO & TRACKING ENGINES
- **Watchlist Engine**: Allow users to add or remove stock tickers. Displays a real-time list driven by Finnhub showing ticker symbols, company names, current prices, and daily changes.
- **Holdings & Cash App Tracker**: A ledger where users log their actual trades completed on Cash App. Fields must include: Ticker, Number of Shares, and Purchase Price Paid.
- **Portfolio Analytics**: Automatically calculate real-time metrics using active Finnhub price updates at the top of the Dashboard: Total Portfolio Value, Total Cost Basis, and Total Profit/Loss represented as both a Dollar ($) value and Percentage (%) gain/loss.

### 5. AI COMMAND CENTER (INTEGRATED DASHBOARD CHAT BOX)
- Embed a prominent, interactive **AI Chat Box directly onto the main Dashboard view**.
- This chat box connects straight to the Google Gemini API, allowing the user to converse freely with the assistant.
- Provide Quick Action prompt chips inside the chat UI such as: "What should I trade today?", "Analyze my current Cash App portfolio performance", or "Is [Ticker] a buy right now?".
- Give the AI engine system context about the user's active holdings, watchlist, and portfolio totals so that when they ask "what to trade", the Gemini model can read their current portfolio state and provide hyper-tailored, strategic recommendations.

### 6. ONGOING LIVE TRADE SIGNALS LEDGER
- Feature a dedicated **"Live Trade Signals" section directly on the main dashboard grid**.
- This component loops through the user's active holdings and watchlisted stocks, cross-references recent technical momentum indicators calculated client-side based on Finnhub data, and feeds them to Gemini.
- Display these as high-visibility signal cards containing:
  1. The Stock Ticker & Current Price.
  2. A sharp, color-coded directional badge: [STRONG BUY], [BUY], [HOLD], [SELL], or [STRONG SELL].
  3. A confidence score percentage (0% - 100%).
  4. A punchy, one-sentence textual rationale explaining the current ongoing signal state.

### 7. CHARTING & DETAILS VIEW
- Clicking on any stock opens a modern interactive price chart.
- The chart data array must be populated **entirely and exclusively from the Polygon.io aggregate endpoint**.
- Implement time-horizon toggle buttons: 1 Day, 1 Week, 1 Month, and 3 Months.
- Include the Polygon-fetched key statistics grid directly underneath the chart canvas showing the day's High, Low, Open price, and trading Volume.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e4d31f6b-528b-44c7-b214-3f24b3a5e792).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
