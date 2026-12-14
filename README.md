# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** combining **Finnhub** (symbol search, real-time quotes, company news) with **Twelve Data** (real 1-year daily OHLCV candles) and unsmoothed **Chart.js** visualizations (`tension: 0`, `pointRadius: 1`).

## What's New in v4
- **Real 1-Year Daily OHLCV Integration (`Twelve Data /time_series`)**: Enter a free Twelve Data API key (`interval=1day&outputsize=252`) to pull actual daily Open, High, Low, Close, and Volume history for your watchlist stocks—and real 30-day ETF index proxies (`DIA`, `QQQ`, `SPY`).
- **Unsmoothed Chart Rendering (`tension: 0`, `pointRadius: 1`)**: Disabled cubic spline curve smoothing across all line charts so real daily price gaps, earnings jumps, and sharp market moves render accurately.
- **Explicit Data Provenance Labels**: Clearly flags whether each ticker's historical series and return statistics are computed from **Real Twelve Data OHLCV** or **Simulated Placeholder** data when no key is entered.

## How to Deploy to GitHub Pages
1. Extract this `.zip` archive.
2. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to the root of your GitHub repository.
3. Enable GitHub Pages under **Settings** → **Pages** (deploy from branch `main`, `/ (root)`).
