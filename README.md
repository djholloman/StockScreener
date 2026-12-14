# Market & Tech Stock Dashboard (GitHub Pages Ready)

# [EARLY ACCESS](https://djholloman.github.io/StockScreener/)

Static web application for **GitHub Pages** featuring independent timeframe dropdown menus (**1 Day**, **5 Days**, **1 Month**, **Year to Date**, **1 Year**, **5 Years**, and **10 Years**) for both **Daily Close Price** and **Daily Returns**.

## What's New in v6
- **Dedicated Timeframe Dropdowns on Both Sections**: Separate selectors (`priceRangeSelect` and `returnsRangeSelect`) let you analyze **Daily Close Price** and **Daily Returns** across **1 Day**, **5 Days**, **1 Month**, **Year to Date (YTD)**, **1 Year**, **5 Years**, or **10 Years** independently or together.
- **Dynamic OHLCV Depth & Summary Recalculation**: Switching to `5Y` or `10Y` automatically requests deeper daily OHLCV history when a Twelve Data API key is connected, and updates the Daily Returns Summary Statistics table to match the selected Daily Returns window.
- **Full Watchlist Sync & Unsmoothed Charts (`tension: 0`)**: Syncs all selected watchlist stocks and renders point-to-point daily closes without cubic smoothing.
