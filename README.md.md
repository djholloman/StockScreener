# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** featuring independent timeframe dropdown menus (**1 Day**, **5 Days**, **1 Month**, **Year to Date**, **1 Year**, **5 Years**, and **10 Years**) for **Daily Close Price** and **Daily Returns**, plus a dedicated **Dividends & Yield Overview** section.

## Features
- **Watchlist Quotes & Daily Changes**: Live quotes (via Finnhub) or snapshot demo data across your customizable watchlist.
- **Major Market Indices (30-Day Trend)**: Tracks DOW (DIA), Nasdaq (QQQ), and S&P 500 (SPY) performance.
- **Daily Close Price & Daily Returns**: Separate timeframe selectors (`1D`, `5D`, `1M`, `YTD`, `1Y`, `5Y`, `10Y`) with unsmoothed Chart.js line/bar visuals (`tension: 0`) and dynamic summary statistics.
- **Dividends & Yield Overview**:
  - **KPI Summary Cards**: Watchlist average dividend yield, highest-yielding payer, payer count vs. non-payers, and next upcoming ex-dividend date.
  - **Yield Comparison Chart & Income Estimator**: Bar chart comparing dividend yields across your watchlist alongside an interactive calculator to project annual and quarterly payouts.
  - **Dividend Schedule & Metrics Table**: Displays Annual Dividend ($), Dividend Yield (%), Payout Frequency, Ex-Dividend Date, Pay Date, Payout Ratio (%), and 5-Year Dividend Growth CAGR, with live refresh via Finnhub (`/stock/metric`) or Twelve Data (`/dividends`) when API keys are connected.
- **Latest Company News**: Filterable company news feed.

## Deploy to GitHub Pages
1. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to your repository root.
2. Enable GitHub Pages under **Settings** → **Pages**.
