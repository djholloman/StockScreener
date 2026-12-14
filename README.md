# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** with dynamic Finnhub stock search, custom watchlists, 1-year readable charts, and company news.

## What's New in v3
- **Dynamic Stock Search & Watchlist Builder**: Search any ticker or company name via Finnhub's `/api/v1/search` endpoint as you type, click a result or press **+ Add / Select Ticker**, click any watchlist chip or quote card to inspect its charts, or click `×` to remove symbols.
- **Live Finnhub Quotes & News**: Paste your Finnhub API key and click **Connect API** to fetch `/api/v1/quote` and `/api/v1/company-news` for every stock in your watchlist.
- **1-Year Readable Charts**: Preserves the 1-year window (`Dec 2025 – Dec 2026`), fixed chart heights (`330px` / `250px`), and non-overlapping date/value axes.

## How to Deploy to GitHub Pages
1. Extract this `.zip` archive.
2. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to the root of your GitHub repository.
3. Enable GitHub Pages under **Settings** → **Pages** (deploy from branch `main`, `/ (root)`).
