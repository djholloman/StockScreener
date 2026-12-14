# Market & Tech Stock Dashboard (GitHub Pages Ready)
# [BETA ACCESS](https://djholloman.github.io/StockScreener/)

This project converts your Python/Colab financial analysis notebook into a static, client-side web application (`HTML`, `CSS`, `JavaScript`) ready for hosting on **GitHub Pages**.

## Included Files
- `index.html` — Main responsive dashboard layout.
- `style.css` — Clean dark-mode financial dashboard styling.
- `data.js` — Pre-loaded quotes, summary statistics, historical series, and news articles extracted from your notebook so the site works immediately without requiring backend servers.
- `app.js` — Interactive Chart.js visualizations, ticker filters, and direct browser-side Finnhub API integration.

## How to Deploy to GitHub Pages
1. Extract this `.zip` archive.
2. Create a new repository on GitHub (e.g., `stock-dashboard`).
3. Upload `index.html`, `style.css`, `data.js`, `app.js`, and `README.md` to the root of your repository.
4. Go to your repository's **Settings** → **Pages**.
5. Under **Build and deployment**, select **Deploy from a branch**, choose `main` (or `master`) and `/ (root)`, then click **Save**.
6. Your site will be live at `https://<your-username>.github.io/<repo-name>/` within a minute.

## Using Live Finnhub Data
Because GitHub Pages hosts static sites (and doesn't hide server-side environment variables like Colab Secrets), your API key is **not** hardcoded in the files. 
- By default, the page loads the snapshot data from your notebook.
- To fetch live quotes and news in your browser, paste your Finnhub API key into the top bar and click **Load Live Data** (stored locally in your browser's `localStorage`).
