"""
Caching proxy for the Stock Dashboard.

Keeps your Finnhub / Twelve Data keys on the server, caches responses so many
visitors share the same upstream calls, and rate-limits abusive clients.

Run locally:
    pip install -r requirements.txt
    export FINNHUB_API_KEY=... TWELVEDATA_API_KEY=...
    export ALLOWED_ORIGINS="https://<you>.github.io,http://localhost:5500"
    uvicorn main:app --reload --port 8000
"""
import os
import time
import asyncio
from collections import defaultdict, deque

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

FINNHUB_KEY = os.getenv("FINNHUB_API_KEY", "")
TWELVE_KEY = os.getenv("TWELVEDATA_API_KEY", "")
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5500").split(",") if o.strip()]
CLIENT_LIMIT_PER_MIN = int(os.getenv("CLIENT_LIMIT_PER_MIN", "90"))
TWELVE_LIMIT_PER_MIN = int(os.getenv("TWELVE_LIMIT_PER_MIN", "8"))   # free tier = 8/min

# Only these upstream endpoints can be reached through the proxy, with cache lifetimes (seconds).
FINNHUB_TTL = {
    "quote": 30, "search": 3600, "company-news": 900, "stock/metric": 6 * 3600,
    "stock/earnings": 6 * 3600, "stock/recommendation": 6 * 3600,
    "calendar/earnings": 6 * 3600, "stock/insider-transactions": 3600,
}
TWELVE_TTL = {"time_series": 900, "dividends": 6 * 3600}

app = FastAPI(title="Stock Dashboard Proxy")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET"], allow_headers=["*"])

_cache: dict[str, tuple[float, int, dict]] = {}
_client_hits: dict[str, deque] = defaultdict(deque)
_twelve_calls: deque = deque()
_lock = asyncio.Lock()


def _check_client(request: Request) -> None:
    ip = (request.headers.get("x-forwarded-for") or request.client.host or "?").split(",")[0].strip()
    now, q = time.time(), _client_hits[ip]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= CLIENT_LIMIT_PER_MIN:
        raise HTTPException(429, "Too many requests. Please slow down.")
    q.append(now)


def _prune_cache() -> None:
    if len(_cache) > 2000:
        for k, _ in sorted(_cache.items(), key=lambda kv: kv[1][0])[:500]:
            _cache.pop(k, None)


async def _fetch(base: str, path: str, params: dict, key_name: str, key: str, ttl: int) -> JSONResponse:
    if not key:
        raise HTTPException(503, "The server is missing an API key for this provider.")
    ck = f"{base}|{path}|{sorted(params.items())}"
    hit = _cache.get(ck)
    if hit and time.time() - hit[0] < ttl:
        return JSONResponse(hit[2], status_code=hit[1], headers={"X-Cache": "HIT", "Cache-Control": f"public, max-age={ttl}"})
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.get(f"{base}/{path}", params={**params, key_name: key})
    try:
        body = r.json()
    except ValueError:
        raise HTTPException(502, "Upstream returned a non-JSON response.")
    ok = r.status_code == 200 and not (isinstance(body, dict) and body.get("status") == "error")
    if ok:
        _prune_cache()
        _cache[ck] = (time.time(), r.status_code, body)
    # Never leak the key back, even inside echoed URLs or error text.
    text = str(body)
    if key and key in text:
        body = {"status": "error", "message": "Upstream error."}
    return JSONResponse(body, status_code=r.status_code, headers={"X-Cache": "MISS"})


@app.get("/health")
async def health():
    return {"ok": True, "finnhub": bool(FINNHUB_KEY), "twelvedata": bool(TWELVE_KEY), "cached": len(_cache)}


@app.get("/finnhub/{path:path}")
async def finnhub(path: str, request: Request):
    if path not in FINNHUB_TTL:
        raise HTTPException(404, "Endpoint not allowed.")
    _check_client(request)
    params = {k: v for k, v in request.query_params.items() if k not in ("token", "apikey")}
    return await _fetch("https://finnhub.io/api/v1", path, params, "token", FINNHUB_KEY, FINNHUB_TTL[path])


@app.get("/twelvedata/{path:path}")
async def twelvedata(path: str, request: Request):
    if path not in TWELVE_TTL:
        raise HTTPException(404, "Endpoint not allowed.")
    _check_client(request)
    params = {k: v for k, v in request.query_params.items() if k not in ("token", "apikey")}
    ck = f"https://api.twelvedata.com|{path}|{sorted(params.items())}"
    hit = _cache.get(ck)
    if not (hit and time.time() - hit[0] < TWELVE_TTL[path]):
        async with _lock:  # only uncached calls count against the provider limit
            now = time.time()
            while _twelve_calls and now - _twelve_calls[0] > 60:
                _twelve_calls.popleft()
            if len(_twelve_calls) >= TWELVE_LIMIT_PER_MIN:
                return JSONResponse({"status": "error", "message": "Rate limit: provider credits exhausted, retry in a minute."}, status_code=429)
            _twelve_calls.append(now)
    return await _fetch("https://api.twelvedata.com", path, params, "apikey", TWELVE_KEY, TWELVE_TTL[path])
