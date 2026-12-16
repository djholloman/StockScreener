# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** featuring independent timeframe dropdown menus (**1 Day**, **5 Days**, **1 Month**, **Year to Date**, **1 Year**, **5 Years**, and **10 Years**) for **Major Market Indices**, **Daily Close Price**, and **Daily Returns**, a **5-stock default watchlist** (`AAPL`, `NVDA`, `GOOGL`, `AMZN`, `META`), and a dedicated **Dividends & Yield Overview** section.

## What's New
- **Major Market Indices Timeframe Dropdown (`indicesRangeSelect`)**: Switch between **1 Day (1D)**, **5 Days (5D)**, **1 Month (1M)**, **Year to Date (YTD)**, **1 Year (1Y)**, **5 Years (5Y)**, and **10 Years (10Y)** for DOW (`DIA`), Nasdaq (`QQQ`), and S&P 500 (`SPY`). Automatically fetches deeper daily history from Twelve Data when `5Y` or `10Y` is selected.
- **Streamlined 5-Stock Default Watchlist**: Starts with **AAPL**, **NVDA**, **GOOGL**, **AMZN**, and **META** (with full search/add support for any ticker).
- **Independent Timeframe Dropdowns on Price & Returns**: Analyze Daily Close Price and Daily Returns across `1D`, `5D`, `1M`, `YTD`, `1Y`, `5Y`, and `10Y` with unsmoothed Chart.js plots (`tension: 0`).
- **Dividends & Yield Overview**: KPI summary cards, dividend yield comparison bar chart, interactive Dividend Income Estimator, and dividend schedule/payout table.

## Deploy to GitHub Pages
1. Extract `StockScreener-v8.zip`.
2. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to your repository root (or `docs/` folder).
3. Enable GitHub Pages under **Settings** → **Pages**.
