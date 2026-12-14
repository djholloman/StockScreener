# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** that syncs **all selected watchlist stocks** with live quotes, company news, and real 1-year daily OHLCV history (`tension: 0`, `pointRadius: 1`).

## What's New in v5
- **Full-Watchlist Live Sync (`Sync All Watchlist Stocks`)**: Syncs **every single stock** in your active watchlist—not just the first 5—for both Finnhub live quotes/news and Twelve Data 1-year daily OHLCV candles (`interval=1day&outputsize=252`), automatically handling Twelve Data's free-tier rate limit with live progress updates.
- **Persistent Watchlist & OHLCV Cache**: Saves your custom watchlist and real 1-year OHLCV series in `localStorage` (with a 6-hour freshness window) and automatically syncs missing stocks on page load when API keys are saved.
- **Unsmoothed Chart Rendering (`tension: 0`, `pointRadius: 1`)**: Renders real daily closes point-to-point without artificial cubic spline smoothing.

## How to Deploy to GitHub Pages
1. Extract this `.zip` archive.
2. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to the root of your GitHub repository.
3. Enable GitHub Pages under **Settings** → **Pages** (deploy from branch `main`, `/ (root)`).
