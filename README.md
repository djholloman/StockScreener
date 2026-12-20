# Dashboard proxy

Lets you publish the dashboard without exposing your API keys.

## Deploy (Render, free tier example)
1. Push this repo to GitHub. In Render, create a **Web Service** with root directory `server`.
2. Build: `pip install -r requirements.txt`  Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Environment variables:
   - `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY` (required for quotes, history, fundamentals)
   - `ALLOWED_ORIGINS` = your site, e.g. `https://yourname.github.io`
   - `FRED_API_KEY` (optional, free at fred.stlouisfed.org): enables Treasury yields and VIX
   - `ANTHROPIC_API_KEY` (optional): enables AI news sentiment. `ANTHROPIC_MODEL` picks the model (default `claude-haiku-5-5`). `AI_DAILY_ITEM_LIMIT` caps articles scored per day (default 2000) so a public site cannot run up your bill.
4. Put the service URL in `config.js`: `apiBase: "https://your-service.onrender.com"`
5. Check `https://your-service.onrender.com/health`.

## Notes
- Responses are cached in memory (quotes 30s, history 15 min, fundamentals 6h) so many visitors share one upstream call.
- Free hosts sleep when idle, so the first request after a pause can take about 30 seconds.
- Twelve Data's free plan (8 calls/min) will limit how many different tickers visitors can load. Consider a paid plan for real traffic.
- Check your data providers' terms: free plans often restrict redistributing data to the public.

## Endpoints
`/finnhub/*` and `/twelvedata/*` (allow-listed), `/fred/series/observations`, `POST /sentiment`, `/health`.
Check `/health` to see which optional features (`fred`, `ai`) are enabled.
