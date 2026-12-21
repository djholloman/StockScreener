# Dashboard proxy

# [EARLY ACCESS](https://djholloman.github.io/StockScreener/)

Lets you publish the dashboard without exposing your API keys.

## Deploy (Render, free tier example)
1. Push this repo to GitHub. In Render, create a **Web Service** with root directory `server`.
2. Build: `pip install -r requirements.txt`  Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Environment variables:
   - `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY`
   - `ALLOWED_ORIGINS` = your site, e.g. `https://yourname.github.io`
4. Put the service URL in `config.js`: `apiBase: "https://your-service.onrender.com"`
5. Check `https://your-service.onrender.com/health`.

## Notes
- Responses are cached in memory (quotes 30s, history 15 min, fundamentals 6h) so many visitors share one upstream call.
- Free hosts sleep when idle, so the first request after a pause can take about 30 seconds.
- Twelve Data's free plan (8 calls/min) will limit how many different tickers visitors can load. Consider a paid plan for real traffic.
- Check your data providers' terms: free plans often restrict redistributing data to the public.
