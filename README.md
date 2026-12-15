# Market & Tech Stock Dashboard (GitHub Pages Ready)

Static web application for **GitHub Pages** featuring top-bar **Theme (`Light` / `Dark`)** and **Text Size (`Standard`, `Large`, `Extra Large`)** accessibility dropdowns, API-driven **Major Market Indices** (`DIA`, `QQQ`, `SPY`) across **1D, 5D, 1M, YTD, 1Y, 5Y, and 10Y**, independent timeframe dropdowns for **Daily Close Price** and **Daily Returns**, a **5-stock default watchlist** (`AAPL`, `NVDA`, `GOOGL`, `AMZN`, `META`), and a dedicated **Dividends & Yield Overview** section.

## What's New
- **Top-Bar Theme Dropdown (`themeSelect`)**: Switch between **Light Mode** and **Dark Mode**, dynamically updating CSS variables, cards, tables, dropdowns, and Chart.js axes/legends/gridlines.
- **Top-Bar Text Size Dropdown (`fontSizeSelect`)**: Adjust typography scale across **Standard (100%)**, **Large (115%)**, and **Extra Large (130%)** for low-vision readability, resizing Chart.js fonts and badges proportionally.
- **API-Driven Major Market Indices**: Uses Twelve Data (with automatic Finnhub fallback for `DIA`, `QQQ`, and `SPY` ETF proxies) to populate and update Major Market Indices across `1D`, `5D`, `1M`, `YTD`, `1Y`, `5Y`, and `10Y` without relying on placeholder index curves.

## Deploy to GitHub Pages
1. Extract `StockScreener-v9.zip`.
2. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to your repository root (or `docs/` folder).
3. Enable GitHub Pages under **Settings** → **Pages**.
