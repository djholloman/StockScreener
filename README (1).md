# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** featuring independent timeframe dropdown menus (**1 Day**, **5 Days**, **1 Month**, **Year to Date**, **1 Year**, **5 Years**, and **10 Years**) for **Major Market Indices**, **Daily Close Price**, and **Daily Returns**, a **5-stock default watchlist** (`AAPL`, `NVDA`, `GOOGL`, `AMZN`, `META`), and a dedicated **Dividends & Yield Overview** section.

## Files

| File | Role |
|------|------|
| `index.html` | Page structure and UI sections |
| `style.css` | Layout and theme |
| `data.js` | Demo/placeholder data, constants, and pure helpers |
| `app.js` | App logic, API sync, charts, and rendering |
| `extras2.js` | Dark mode, watchlists, indicators, alerts, peers & statements, rates, AI sentiment |
| `extras.js` | Portfolio, screener, earnings, risk, DCF, sectors, nav, sharing |
| `config.js` | Deployment settings (`apiBase` for proxy mode) |
| `server/` | Optional FastAPI proxy that keeps keys server-side and caches responses |
| `README.md` | This file |

## What's Included
- **Major Market Indices Timeframe Dropdown**: Switch between **1D**, **5D**, **1M**, **YTD**, **1Y**, **5Y**, and **10Y** for DOW (`DIA`), Nasdaq (`QQQ`), and S&P 500 (`SPY`). Uses Finnhub live quotes and/or Twelve Data history (hybrid when both keys are present).
- **5-Stock Default Watchlist**: Starts with **AAPL**, **NVDA**, **GOOGL**, **AMZN**, and **META** (search/add any ticker).
- **Independent Timeframe Dropdowns on Price & Returns**: Daily Close Price and Daily Returns across the same timeframes with Chart.js.
- **Dividends & Yield Overview**: KPI cards, yield comparison chart, Dividend Income Estimator, and payout schedule table.
- **Fundamentals Explorer**: Tabs for Valuation, Profitability, Financial Health, Cash Flow, and Growth. Per-stock metric cards, a watchlist comparison chart, and a comparison table. Uses Finnhub's `/stock/metric` data (Finnhub key required).
- **Interactive Candlestick Chart**: Zoomable, pannable OHLC candles (TradingView Lightweight Charts) with a hover legend, volume bars, SMA 20/50/200 overlays, range selector, and period statistics. Real candles need a Twelve Data key; otherwise it shows simulated placeholder candles.
- **Company News**: Per-ticker and watchlist news via Finnhub.

## New in 3.1
- **Portfolio Tracker** (cost basis, gain/loss, allocation, CSV import/export), **Screener & Composite Score**, **Earnings / Analyst / Insider data**, **Risk Analytics** (volatility, drawdown, Sharpe, beta, correlation matrix), **DCF model** with sensitivity table, **Sector Heatmap**, sticky section navigation, shareable watchlist links (`?w=AAPL,NVDA`), and a CSV export.
- **Backend proxy (`/server`)** so you can share the site without exposing API keys. See `server/README.md`.

## New in 3.2
- **Chart:** RSI, MACD, and Bollinger Bands on the candlestick chart (synced zoom).
- **Peers, sector context & multi-year statements:** peer comparison with peer medians, multi-year ratio trends, and 5 years of 10-K income, cash flow, and balance sheet data.
- **Price alerts** (in-page toast + optional desktop notifications), **multiple watchlists**, and **dark mode**.
- **Rates & VIX:** Treasury yield curve and VIX from FRED (proxy required).
- **AI news sentiment:** optional model-based scoring through the proxy (keyword scoring remains the default).

## Get Free API Keys

1. **Finnhub** (quotes, search, news, metrics) — https://finnhub.io/register  
   Free tier: ~**60 calls/min**. Enough for parallel quote + news + metric requests.
2. **Twelve Data** (daily OHLCV history, multi-year index candles, dividends) — https://twelvedata.com/pricing  
   Free (Basic) tier: ~**8 credits/min**, **800/day**. History and dividend endpoints typically cost 1 credit each.

Paste keys in the header fields and click **Sync All Watchlist Stocks**. Keys are saved in the browser (`localStorage`: `finnhub_api_key`, `twelvedata_api_key`).

### Free-tier behavior
- Sync paces Twelve Data requests (~0.9s between calls) so a full 5-stock + indices sync fits the free limit more reliably.
- The status banner reports real outcomes: quotes/news/OHLCV counts, auth failures, and rate-limit hits (instead of always saying "success").
- If you hit Twelve Data's limit mid-sync, wait about a minute and click Sync again for the remaining symbols.

You can use **either key alone**:
- Finnhub only → live quotes, news, dividend metrics, index day quotes
- Twelve Data only → OHLCV history, index multi-year history, dividend schedule

## Deploy to GitHub Pages
1. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to your repository root (or `docs/` folder).
2. Enable GitHub Pages under **Settings** → **Pages**.

## Local Preview
Open `index.html` in a browser, or serve the folder with any static server (e.g. `npx serve .`).
