let indicesChartInstance = null;
let stockPriceChartInstance = null;
let dailyReturnsChartInstance = null;
let dividendYieldChartInstance = null;
let fundCompareChartInstance = null;
let candleChart = null, candleSeries = null, candleVolSeries = null, candleSmaSeries = {};
let candleTicker = null, candleRange = '1Y', candleViewKey = '', candleBars = [];

// Active dynamic state
let watchlist = JSON.parse(localStorage.getItem('custom_watchlist_v4')) || [...DEFAULT_COMPANIES];
if (!Array.isArray(watchlist) || watchlist.length === 0) {
    watchlist = [...DEFAULT_COMPANIES];
}

let quotesStore = {};
let historyStore = {};
let dividendsStore = {};
let fundamentalsStore = {};
let fundamentalsSeries = {};
let fundCategory = 'valuation';
let fundMetricKey = null;
let fundTicker = null;
let newsStore = [...DEMO_NEWS];
let indicesFullStore = {
    dates: [...FALLBACK_INDICES_10Y.dates],
    DOW: [...FALLBACK_INDICES_10Y.DOW],
    Nasdaq: [...FALLBACK_INDICES_10Y.Nasdaq],
    SP500: [...FALLBACK_INDICES_10Y.SP500],
    isReal: false,
    sourceMode: 'simulated', // 'twelvedata' | 'finnhub' | 'hybrid' | 'simulated'
    liveQuotes: null,
    maxOutputsize: FALLBACK_INDICES_10Y.maxOutputsize
};
let selectedTicker = watchlist[0].symbol;
let indicesTimeframe = '1M';
let priceTimeframe = '1Y';
let returnsTimeframe = '1Y';
let dividendFilter = 'ALL';
let searchDebounceTimer = null;

// Initialize stores with baseline data for active watchlist
function seedInitialStores() {
    watchlist.forEach(item => {
        const sym = item.symbol;
        if (!quotesStore[sym]) {
            quotesStore[sym] = DEMO_QUOTES_MAP[sym]
                ? { ...DEMO_QUOTES_MAP[sym] }
                : {
                    name: item.name,
                    symbol: sym,
                    current_price: Number((45 + (hashSymbol(sym) % 320)).toFixed(2)),
                    change: 0,
                    percentage_change: 0,
                    day_high: 0,
                    day_low: 0,
                    day_open_price: 0,
                    previous_close_price: 0,
                    isLive: false
                };
        }
        if (!historyStore[sym]) {
            historyStore[sym] = buildPlaceholderSeriesForSymbol(sym, quotesStore[sym].current_price);
        }
        if (!dividendsStore[sym]) {
            dividendsStore[sym] = DEMO_DIVIDENDS_MAP[sym]
                ? { ...DEMO_DIVIDENDS_MAP[sym] }
                : {
                    symbol: sym,
                    paysDividend: false,
                    annualDividend: 0,
                    frequency: 'None',
                    exDivDate: '—',
                    payDate: '—',
                    payoutRatio: 0,
                    cagr5Y: null,
                    isLive: false
                };
        }
    });
}

function saveWatchlist() {
    localStorage.setItem('custom_watchlist_v4', JSON.stringify(watchlist));
}

function setBanner(html, type = '') {
    const banner = document.getElementById('statusBanner');
    banner.innerHTML = html;
    banner.className = 'status-banner' + (type ? ` ${type}` : '');
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Shared fetch helper. Classifies auth / rate-limit / network failures so the
 * UI can report them instead of always claiming a successful sync.
 * Twelve Data free tier is ~8 credits/min — callers should space those requests.
 */
/**
 * When window.APP_CONFIG.apiBase is set (see config.js), requests go to your
 * backend proxy, which holds the API keys server-side. Otherwise they go
 * straight to Finnhub / Twelve Data with the visitor's own keys.
 */
function routeUrl(url) {
    const base = ((window.APP_CONFIG || {}).apiBase || '').replace(/\/$/, '');
    if (!base) return url;
    const u = new URL(url);
    u.searchParams.delete('token');
    u.searchParams.delete('apikey');
    let path = null;
    if (u.hostname === 'finnhub.io') path = '/finnhub' + u.pathname.replace('/api/v1', '');
    else if (u.hostname === 'api.twelvedata.com') path = '/twelvedata' + u.pathname;
    return path ? `${base}${path}${u.search}` : url;
}

async function fetchJson(url, { label = 'request' } = {}) {
    try {
        const res = await fetch(routeUrl(url));
        let data = null;
        try {
            data = await res.json();
        } catch (_) {
            data = null;
        }

        const serverMsg = data && data.message ? String(data.message) : '';
        const planRestricted = /plan|upgrade|subscription|exclusively|available (only )?(on|for|with)/i.test(serverMsg);

        if (res.status === 401 || res.status === 403) {
            if (planRestricted) {
                return {
                    ok: false,
                    status: res.status,
                    data,
                    errorType: 'plan',
                    message: `Not included in your current plan (${label}). ${serverMsg}`
                };
            }
            return {
                ok: false,
                status: res.status,
                data,
                errorType: 'auth',
                message: `Invalid or unauthorized API key (${label}).${serverMsg ? ' Server said: ' + serverMsg : ''}`
            };
        }
        if (res.status === 429) {
            return {
                ok: false,
                status: 429,
                data,
                errorType: 'rate',
                message: `Rate limit hit (${label}). Free tiers reset every minute — wait and retry.`
            };
        }
        if (!res.ok) {
            return {
                ok: false,
                status: res.status,
                data,
                errorType: 'http',
                message: `HTTP ${res.status} for ${label}.`
            };
        }

        // Twelve Data (and some others) return 200 with { status: "error", message }
        if (data && data.status === 'error') {
            const msg = data.message || 'API error';
            const lower = String(msg).toLowerCase();
            let errorType = 'api';
            if (/plan|upgrade|subscription|exclusively/i.test(lower)) errorType = 'plan';
            else if (/api key|apikey|unauthorized|not valid|permission/i.test(lower)) errorType = 'auth';
            else if (/limit|credit|rate|quota/i.test(lower)) errorType = 'rate';
            return { ok: false, status: res.status, data, errorType, message: msg };
        }

        return { ok: true, status: res.status, data, errorType: null, message: null };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            data: null,
            errorType: 'network',
            message: err?.message || `Network error (${label})`
        };
    }
}

function createSyncStats() {
    return {
        quotesOk: 0,
        quotesFail: 0,
        newsOk: 0,
        historyOk: 0,
        historyFail: 0,
        dividendsOk: 0,
        indicesOk: false,
        authErrors: [],
        rateErrors: [],
        planErrors: [],
        otherErrors: []
    };
}

function recordFetchError(stats, result, context) {
    if (!result || result.ok || !stats) return;
    const msg = `${context}: ${result.message || result.errorType || 'failed'}`;
    if (result.errorType === 'auth') stats.authErrors.push(msg);
    else if (result.errorType === 'rate') stats.rateErrors.push(msg);
    else if (result.errorType === 'plan') stats.planErrors.push(msg);
    else stats.otherErrors.push(msg);
}

document.addEventListener('DOMContentLoaded', () => {
    const savedFinnhub = localStorage.getItem('finnhub_api_key');
    // Prefer the canonical key; fall back to the older inconsistent name and migrate it
    let savedTwelve = localStorage.getItem('twelvedata_api_key');
    if (!savedTwelve) {
        const legacy = localStorage.getItem('twelveDataKey');
        if (legacy) {
            savedTwelve = legacy;
            localStorage.setItem('twelvedata_api_key', legacy);
            localStorage.removeItem('twelveDataKey');
        }
    }
    if (savedFinnhub) document.getElementById('finnhubKey').value = savedFinnhub;
    if (savedTwelve) document.getElementById('twelveDataKey').value = savedTwelve;

    seedInitialStores();
    refreshAllUI();

    // Sync All Watchlist Stocks button
    document.getElementById('saveKeyBtn').addEventListener('click', async () => {
        const finnhubKey = document.getElementById('finnhubKey').value.trim();
        const twelveKey = document.getElementById('twelveDataKey').value.trim();

        if (!finnhubKey && !twelveKey) {
            setBanner('Please enter at least one API key (<strong>Finnhub</strong> and/or <strong>Twelve Data</strong>) before syncing.', 'warning');
            return;
        }

        if (finnhubKey && !(window.APP_CONFIG || {}).apiBase) localStorage.setItem('finnhub_api_key', finnhubKey);
        if (twelveKey && !(window.APP_CONFIG || {}).apiBase) localStorage.setItem('twelvedata_api_key', twelveKey);

        await syncEntireWatchlist(finnhubKey, twelveKey);
    });

    // Reset Watchlist button
    document.getElementById('demoBtn').addEventListener('click', () => {
        watchlist = [...DEFAULT_COMPANIES];
        saveWatchlist();
        quotesStore = {};
        historyStore = {};
        dividendsStore = {};
        fundamentalsStore = {};
        newsStore = [...DEMO_NEWS];
        indicesFullStore = {
            dates: [...FALLBACK_INDICES_10Y.dates],
            DOW: [...FALLBACK_INDICES_10Y.DOW],
            Nasdaq: [...FALLBACK_INDICES_10Y.Nasdaq],
            SP500: [...FALLBACK_INDICES_10Y.SP500],
            isReal: false,
            sourceMode: 'simulated',
            liveQuotes: null,
            maxOutputsize: FALLBACK_INDICES_10Y.maxOutputsize
        };
        selectedTicker = watchlist[0].symbol;
        indicesTimeframe = '1M';
        priceTimeframe = '1Y';
        returnsTimeframe = '1Y';
        document.getElementById('indicesRangeSelect').value = '1M';
        document.getElementById('priceRangeSelect').value = '1Y';
        document.getElementById('returnsRangeSelect').value = '1Y';

        seedInitialStores();
        document.getElementById('lastUpdated').textContent = 'Snapshot Demo Data';
        document.getElementById('lastUpdated').className = 'badge';
        updateHistorySourceBadges();
        updateIndicesSourceBadge();
        updateDividendSourceBadge();
        refreshAllUI();
        setBanner('Watchlist reset to the 5 default stocks (AAPL, NVDA, GOOGL, AMZN, META).');
    });

    // Inspect Ticker selector
    document.getElementById('tickerSelect').addEventListener('change', (e) => {
        selectedTicker = e.target.value;
        document.getElementById('calcTickerSelect').value = selectedTicker;
        renderWatchlistChips();
        renderQuotes();
        renderStockCharts(selectedTicker);
        renderSummaryTable();
        renderDividendCalculator();
    });

    // Major Market Indices timeframe dropdown (1D, 5D, 1M, YTD, 1Y, 5Y, 10Y)
    document.getElementById('indicesRangeSelect').addEventListener('change', async (e) => {
        indicesTimeframe = e.target.value;
        const finnhubKey = document.getElementById('finnhubKey').value.trim();
        const twelveKey = document.getElementById('twelveDataKey').value.trim();
        const neededSize = TIMEFRAME_META[indicesTimeframe]?.outputsize || 25;

        if ((twelveKey || finnhubKey) && (indicesFullStore.maxOutputsize || 0) < neededSize) {
            setBanner(`Fetching ${TIMEFRAME_META[indicesTimeframe].label} market index history for DIA, QQQ, and SPY...`);
            await syncMajorMarketIndices(finnhubKey, twelveKey, indicesTimeframe, neededSize);
        }
        renderIndicesChart();
    });

    // Independent Timeframe dropdowns for Price & Daily Returns (1D, 5D, 1M, YTD, 1Y, 5Y, 10Y)
    document.getElementById('priceRangeSelect').addEventListener('change', async (e) => {
        priceTimeframe = e.target.value;
        await ensureHistoryDepthForSelectedTicker(priceTimeframe);
        renderStockCharts(selectedTicker);
    });

    document.getElementById('returnsRangeSelect').addEventListener('change', async (e) => {
        returnsTimeframe = e.target.value;
        await ensureHistoryDepthForSelectedTicker(returnsTimeframe);
        renderStockCharts(selectedTicker);
        renderSummaryTable();
    });

    // Dividend Filter & Calculator listeners
    document.getElementById('dividendFilterSelect').addEventListener('change', (e) => {
        dividendFilter = e.target.value;
        renderDividendsTable();
    });

    document.getElementById('calcTickerSelect').addEventListener('change', () => {
        renderDividendCalculator();
    });

    document.getElementById('calcInvestAmount').addEventListener('input', () => {
        renderDividendCalculator();
    });

    // News filter
    document.getElementById('newsFilter').addEventListener('change', (e) => {
        renderNews(e.target.value);
    });

    // Dynamic Stock Search
    const searchInput = document.getElementById('stockSearchInput');
    const dropdown = document.getElementById('searchDropdown');

    searchInput.addEventListener('input', () => {
        const query = searchInput.value.trim();
        clearTimeout(searchDebounceTimer);
        if (!query) {
            dropdown.classList.add('hidden');
            return;
        }
        searchDebounceTimer = setTimeout(() => handleStockSearch(query), 260);
    });

    searchInput.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const raw = searchInput.value.trim().toUpperCase();
            if (raw) {
                dropdown.classList.add('hidden');
                await addStockAndSync(raw, raw);
                searchInput.value = '';
            }
        }
    });

    document.getElementById('addCustomTickerBtn').addEventListener('click', async () => {
        const raw = searchInput.value.trim().toUpperCase();
        if (!raw) return;
        dropdown.classList.add('hidden');
        await addStockAndSync(raw, raw);
        searchInput.value = '';
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-input-wrap')) {
            dropdown.classList.add('hidden');
        }
    });

    if (savedFinnhub || savedTwelve) {
        syncEntireWatchlist(savedFinnhub || '', savedTwelve || '');
    }
});

// Ensure Twelve Data has enough daily bars when switching to 5Y or 10Y
async function ensureHistoryDepthForSelectedTicker(tf) {
    const twelveKey = document.getElementById('twelveDataKey').value.trim();
    const neededSize = TIMEFRAME_META[tf]?.outputsize || 252;
    const currentRecord = historyStore[selectedTicker];

    if (twelveKey && currentRecord && currentRecord.isReal && (currentRecord.maxOutputsize || 0) < neededSize) {
        setBanner(`Fetching ${TIMEFRAME_META[tf].label} daily OHLCV history for <strong>${selectedTicker}</strong>...`);
        await fetchTwelveDataHistoryForSymbol(selectedTicker, twelveKey, neededSize);
    }
}

// Search stocks via Finnhub Symbol Search API (with local fallback dictionary)
async function handleStockSearch(query) {
    const dropdown = document.getElementById('searchDropdown');
    const finnhubKey = document.getElementById('finnhubKey').value.trim();
    const qUpper = query.toUpperCase();

    const localCatalog = [
        { symbol: 'MSFT', description: 'Microsoft Corporation' },
        { symbol: 'TSLA', description: 'Tesla, Inc.' },
        { symbol: 'PLTR', description: 'Palantir Technologies Inc.' },
        { symbol: 'NFLX', description: 'Netflix, Inc.' },
        { symbol: 'DIS', description: 'The Walt Disney Company' },
        { symbol: 'UBER', description: 'Uber Technologies, Inc.' },
        { symbol: 'AMD', description: 'Advanced Micro Devices, Inc.' },
        { symbol: 'AVGO', description: 'Broadcom Inc.' },
        { symbol: 'CRM', description: 'Salesforce, Inc.' },
        { symbol: 'ORCL', description: 'Oracle Corporation' },
        { symbol: 'INTC', description: 'Intel Corporation' },
        { symbol: 'QCOM', description: 'QUALCOMM Incorporated' },
        { symbol: 'JPM', description: 'JPMorgan Chase & Co.' },
        { symbol: 'V', description: 'Visa Inc.' },
        { symbol: 'MA', description: 'Mastercard Incorporated' },
        { symbol: 'JNJ', description: 'Johnson & Johnson' },
        { symbol: 'KO', description: 'The Coca-Cola Company' },
        { symbol: 'PG', description: 'Procter & Gamble Company' },
        { symbol: 'XOM', description: 'Exxon Mobil Corporation' },
        { symbol: 'SCHD', description: 'Schwab U.S. Dividend Equity ETF' },
        { symbol: 'SPY', description: 'SPDR S&P 500 ETF Trust' },
        { symbol: 'QQQ', description: 'Invesco QQQ Trust' }
    ];

    let results = localCatalog
        .filter(item => item.symbol.includes(qUpper) || item.description.toUpperCase().includes(qUpper))
        .map(item => ({ symbol: item.symbol, description: item.description }));

    if (finnhubKey) {
        try {
            const res = await fetch(routeUrl(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&token=${encodeURIComponent(finnhubKey)}`));
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.result)) {
                    const apiMatches = data.result
                        .filter(r => r.symbol && !r.symbol.includes('.'))
                        .slice(0, 8)
                        .map(r => ({
                            symbol: r.symbol.toUpperCase(),
                            description: r.description || r.displaySymbol || r.symbol
                        }));
                    if (apiMatches.length > 0) results = apiMatches;
                }
            }
        } catch (err) {
            console.warn('Finnhub search error:', err);
        }
    }

    if (results.length === 0) {
        results = [{ symbol: qUpper, description: `Add custom ticker "${qUpper}"` }];
    }

    dropdown.innerHTML = '';
    results.slice(0, 8).forEach(item => {
        const alreadyAdded = watchlist.some(w => w.symbol === item.symbol);
        const div = document.createElement('div');
        div.className = 'search-result-item';
        div.innerHTML = `
            <div class="search-result-main">
                <span class="search-result-sym">${item.symbol}</span>
                <span class="search-result-desc">${item.description}</span>
            </div>
            <span class="search-result-action">${alreadyAdded ? 'Inspect' : '+ Add & Sync'}</span>
        `;
        div.addEventListener('click', async () => {
            dropdown.classList.add('hidden');
            document.getElementById('stockSearchInput').value = '';
            await addStockAndSync(item.symbol, item.description);
        });
        dropdown.appendChild(div);
    });

    dropdown.classList.remove('hidden');
}

async function addStockAndSync(rawSymbol, companyName) {
    const symbol = rawSymbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    if (!symbol) return;

    const existing = watchlist.find(w => w.symbol === symbol);
    if (!existing) {
        const cleanName = companyName && companyName !== symbol
            ? companyName.split(' ').slice(0, 3).join(' ')
            : (DEMO_QUOTES_MAP[symbol]?.name || symbol);
        watchlist.unshift({ symbol, name: cleanName });
        saveWatchlist();
    }

    selectedTicker = symbol;
    seedInitialStores();
    refreshAllUI();

    const finnhubKey = document.getElementById('finnhubKey').value.trim();
    const twelveKey = document.getElementById('twelveDataKey').value.trim();

    if (finnhubKey || twelveKey) {
        setBanner(`Syncing live quote, news, OHLCV history, and dividend metrics for <strong>${symbol}</strong>...`);
        await syncSingleStock(symbol, finnhubKey, twelveKey);
        refreshAllUI();
        setBanner(`Synced <strong>${symbol}</strong> (${watchlist.length} stocks in watchlist).`, 'success');
    } else {
        setBanner(`Added <strong>${symbol}</strong> to your watchlist. Enter Finnhub / Twelve Data API keys to load live market data.`);
    }
}

function removeStockFromWatchlist(symbol) {
    if (watchlist.length <= 1) {
        setBanner('At least 1 stock must remain in your watchlist.', 'warning');
        return;
    }
    watchlist = watchlist.filter(w => w.symbol !== symbol);
    saveWatchlist();

    if (selectedTicker === symbol) {
        selectedTicker = watchlist[0].symbol;
    }
    refreshAllUI();
    setBanner(`Removed <strong>${symbol}</strong> from your watchlist.`);
}

async function syncEntireWatchlist(finnhubKey, twelveKey) {
    const stats = createSyncStats();
    const symbols = watchlist.map(w => w.symbol);
    const maxNeededBars = Math.max(
        TIMEFRAME_META[priceTimeframe]?.outputsize || 252,
        TIMEFRAME_META[returnsTimeframe]?.outputsize || 252
    );

    setBanner(`Syncing major market indices &amp; all <strong>${symbols.length}</strong> watchlist stocks… (Twelve Data calls are paced for free-tier limits)`);

    // Indices first so DIA/QQQ/SPY are not starved by later stock history calls
    const neededIdxBars = TIMEFRAME_META[indicesTimeframe]?.outputsize || 25;
    await syncMajorMarketIndices(finnhubKey, twelveKey, indicesTimeframe, neededIdxBars, stats);

    // Finnhub (60 calls/min free) can run in parallel; Twelve Data (8 credits/min free) is sequential
    for (let i = 0; i < symbols.length; i++) {
        const sym = symbols[i];
        setBanner(`Syncing <strong>${sym}</strong> (${i + 1}/${symbols.length})…`);
        await syncSingleStock(sym, finnhubKey, twelveKey, maxNeededBars, stats);
    }

    if (finnhubKey && stats.quotesOk > 0) {
        const badge = document.getElementById('lastUpdated');
        badge.textContent = `Live Quotes (${stats.quotesOk}/${symbols.length}) • ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        badge.className = 'badge live';
    }

    updateHistorySourceBadges();
    updateIndicesSourceBadge();
    updateDividendSourceBadge();
    refreshAllUI();

    const parts = [];
    if (finnhubKey) parts.push(`quotes ${stats.quotesOk}/${symbols.length}, news ${stats.newsOk}`);
    if (twelveKey) parts.push(`OHLCV ${stats.historyOk}/${symbols.length}, dividends ${stats.dividendsOk}`);
    if (stats.indicesOk) parts.push('indices live');

    const summary = parts.length ? parts.join(' · ') : 'no live endpoints succeeded';

    if (stats.authErrors.length) {
        setBanner(
            `<strong>API key problem:</strong> ${stats.authErrors[0]} Check Finnhub / Twelve Data keys and try again.`,
            'error'
        );
        return;
    }
    if (stats.rateErrors.length && stats.quotesOk === 0 && stats.historyOk === 0) {
        setBanner(
            `<strong>Rate limit:</strong> ${stats.rateErrors[0]} Free Twelve Data is ~8 credits/min — wait ~1 minute and sync again.`,
            'warning'
        );
        return;
    }
    if (stats.quotesOk === 0 && stats.historyOk === 0 && !stats.indicesOk) {
        setBanner(
            `Sync finished but no live data landed (${summary}). ${stats.otherErrors[0] || 'Verify keys and network.'}`,
            'warning'
        );
        return;
    }

    const planNote = stats.planErrors.length
        ? ` Twelve Data dividends aren't included in your plan, so dividend data comes from Finnhub instead.`
        : '';
    const rateNote = stats.rateErrors.length
        ? ` Some Twelve Data calls hit the free-tier limit — partial data loaded; wait a minute and re-sync for the rest.`
        : '';
    setBanner(`Synced: ${summary}.${planNote}${rateNote}`, stats.rateErrors.length ? 'warning' : 'success');
}

async function syncSingleStock(symbol, finnhubKey, twelveKey, outputsize = 252, stats = null) {
    const s = stats || createSyncStats();

    // Finnhub endpoints in parallel (generous free limit)
    if (finnhubKey) {
        await Promise.all([
            fetchFinnhubQuoteForSymbol(symbol, finnhubKey, s),
            fetchFinnhubNewsForSymbol(symbol, finnhubKey, s),
            fetchFinnhubDividendMetricForSymbol(symbol, finnhubKey, s)
        ]);
    }

    // Twelve Data sequential + paced (free tier ≈ 8 credits/min)
    if (twelveKey) {
        await fetchTwelveDataHistoryForSymbol(symbol, twelveKey, outputsize, s);
        await sleep(900);
        await fetchTwelveDataDividendsForSymbol(symbol, twelveKey, s);
        await sleep(900);
    }
}

async function fetchFinnhubQuoteForSymbol(symbol, apiKey, stats = null) {
    const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`;
    const result = await fetchJson(url, { label: `Finnhub quote ${symbol}` });
    if (!result.ok) {
        if (stats) {
            stats.quotesFail++;
            recordFetchError(stats, result, `Quote ${symbol}`);
        }
        console.warn(`Finnhub quote error for ${symbol}:`, result.message);
        return null;
    }
    const data = result.data;
    if (data && typeof data.c === 'number' && data.c > 0) {
        const meta = watchlist.find(w => w.symbol === symbol);
        const quoteObj = {
            name: meta ? meta.name : symbol,
            symbol,
            current_price: data.c,
            change: data.d ?? 0,
            percentage_change: data.dp ?? 0,
            day_high: data.h ?? data.c,
            day_low: data.l ?? data.c,
            day_open_price: data.o ?? data.c,
            previous_close_price: data.pc ?? data.c,
            isLive: true
        };
        if (meta) {
            quotesStore[symbol] = quoteObj;
        }
        if (stats) stats.quotesOk++;
        return quoteObj;
    }
    if (stats) stats.quotesFail++;
    return null;
}

async function fetchFinnhubNewsForSymbol(symbol, apiKey, stats = null) {
    const today = new Date().toISOString().split('T')[0];
    const past = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
    const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${past}&to=${today}&token=${encodeURIComponent(apiKey)}`;
    const result = await fetchJson(url, { label: `Finnhub news ${symbol}` });
    if (!result.ok) {
        recordFetchError(stats, result, `News ${symbol}`);
        console.warn(`Finnhub news error for ${symbol}:`, result.message);
        return;
    }
    const items = result.data;
    if (Array.isArray(items) && items.length > 0) {
        const mapped = items.slice(0, 3).map(n => ({
            company_ticker: symbol,
            title: n.headline,
            link: n.url,
            summary: n.summary || 'Click headline to read full article.',
            source: n.source || 'Finnhub',
            published_at_cdt: new Date(n.datetime * 1000).toLocaleString()
        }));
        newsStore = [
            ...mapped,
            ...newsStore.filter(existing => existing.company_ticker !== symbol)
        ];
        if (stats) stats.newsOk++;
    }
}

async function fetchFinnhubDividendMetricForSymbol(symbol, apiKey, stats = null) {
    const url = `https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${encodeURIComponent(apiKey)}`;
    const result = await fetchJson(url, { label: `Finnhub metrics ${symbol}` });
    if (!result.ok) {
        recordFetchError(stats, result, `Metrics ${symbol}`);
        console.warn(`Finnhub dividend metric error for ${symbol}:`, result.message);
        return;
    }
    const payload = result.data;
    const m = payload?.metric || {};
    if (Object.keys(m).length) { m.__fetchedAt = Date.now(); fundamentalsStore[symbol] = m; fundamentalsSeries[symbol] = (payload && payload.series && payload.series.annual) || null; }
    const annualDiv = Number(m.dividendPerShareAnnual || m.dividendsPerShareTTM || 0);
    const payout = m.payoutRatioAnnual != null ? Number(m.payoutRatioAnnual) : (m.payoutRatioTTM != null ? Number(m.payoutRatioTTM) : null);
    const cagr5Y = m.dividendGrowthRate5Y != null ? Number(m.dividendGrowthRate5Y) : null;

    const existing = dividendsStore[symbol] || DEMO_DIVIDENDS_MAP[symbol] || {
        symbol,
        paysDividend: false,
        annualDividend: 0,
        frequency: 'None',
        exDivDate: '—',
        payDate: '—',
        payoutRatio: 0,
        cagr5Y: null
    };

    if (annualDiv > 0) {
        dividendsStore[symbol] = {
            ...existing,
            symbol,
            paysDividend: true,
            annualDividend: Number(annualDiv.toFixed(2)),
            frequency: existing.frequency && existing.frequency !== 'None' ? existing.frequency : 'Quarterly',
            payoutRatio: payout !== null && !Number.isNaN(payout) ? Number(payout.toFixed(1)) : existing.payoutRatio,
            cagr5Y: cagr5Y !== null && !Number.isNaN(cagr5Y) ? Number(cagr5Y.toFixed(1)) : existing.cagr5Y,
            isLive: true
        };
        if (stats) stats.dividendsOk++;
    } else if (m.dividendYieldIndicatedAnnual === 0 || m.dividendsPerShareTTM === 0) {
        dividendsStore[symbol] = {
            ...existing,
            symbol,
            paysDividend: false,
            annualDividend: 0,
            frequency: 'None',
            exDivDate: '—',
            payDate: '—',
            payoutRatio: 0,
            cagr5Y: null,
            isLive: true
        };
        if (stats) stats.dividendsOk++;
    }
}

async function fetchTwelveDataDividendsForSymbol(symbol, apiKey, stats = null) {
    const url = `https://api.twelvedata.com/dividends?symbol=${encodeURIComponent(symbol)}&range=1y&apikey=${encodeURIComponent(apiKey)}`;
    const result = await fetchJson(url, { label: `Twelve Data dividends ${symbol}` });
    if (!result.ok) {
        recordFetchError(stats, result, `TD dividends ${symbol}`);
        console.warn(`Twelve Data dividends error for ${symbol}:`, result.message);
        return;
    }
    const divs = result.data?.dividends;
    if (Array.isArray(divs) && divs.length > 0) {
        const total1Y = divs.reduce((sum, d) => sum + Number(d.amount || 0), 0);
        const latest = divs[0];
        let freq = 'Quarterly';
        if (divs.length === 1) freq = 'Annual';
        else if (divs.length === 2) freq = 'Semi-Annual';
        else if (divs.length >= 10) freq = 'Monthly';

        const existing = dividendsStore[symbol] || {};
        dividendsStore[symbol] = {
            ...existing,
            symbol,
            paysDividend: total1Y > 0,
            annualDividend: Number(total1Y.toFixed(2)),
            frequency: freq,
            exDivDate: latest.ex_date || existing.exDivDate || '—',
            payDate: latest.payment_date || existing.payDate || '—',
            payoutRatio: existing.payoutRatio ?? null,
            cagr5Y: existing.cagr5Y ?? null,
            isLive: true
        };
        if (stats) stats.dividendsOk++;
    }
}

async function fetchTwelveDataHistoryForSymbol(symbol, apiKey, outputsize = 252, stats = null) {
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;
    const result = await fetchJson(url, { label: `Twelve Data history ${symbol}` });
    if (!result.ok) {
        if (stats) {
            stats.historyFail++;
            recordFetchError(stats, result, `TD history ${symbol}`);
        }
        console.warn(`Twelve Data history error for ${symbol}:`, result.message);
        return;
    }
    const data = result.data;
    if (!data || !Array.isArray(data.values)) {
        if (stats) stats.historyFail++;
        console.warn(`Twelve Data warning for ${symbol}: no values`);
        return;
    }

    const chrono = [...data.values].reverse();
    const dates = chrono.map(v => v.datetime.split(' ')[0]);
    const prices = chrono.map(v => Number(parseFloat(v.close).toFixed(2)));
    const ohlcv = chrono.map(v => ({
        date: v.datetime.split(' ')[0],
        open: Number(parseFloat(v.open).toFixed(2)),
        high: Number(parseFloat(v.high).toFixed(2)),
        low: Number(parseFloat(v.low).toFixed(2)),
        close: Number(parseFloat(v.close).toFixed(2)),
        volume: parseInt(v.volume || '0', 10)
    }));

    const dailyReturns = prices.map((close, idx) => {
        if (idx === 0) return 0;
        const prev = prices[idx - 1];
        return Number((((close - prev) / prev) * 100).toFixed(2));
    });

    historyStore[symbol] = {
        dates,
        prices,
        dailyReturns,
        ohlcv,
        stats: computeStatsFromReturns(symbol, dailyReturns),
        isReal: true,
        maxOutputsize: outputsize,
        sourceLabel: 'Twelve Data Real OHLCV'
    };
    if (stats) stats.historyOk++;
}

/* ==========================================================================
   MAJOR MARKET INDICES SYNC (FINNHUB + TWELVE DATA)
   ========================================================================== */

async function syncMajorMarketIndices(finnhubKey, twelveKey, timeframe = '1M', overrideSize = null, stats = null) {
    const outputsize = overrideSize || TIMEFRAME_META[timeframe]?.outputsize || 25;
    const proxies = [
        { key: 'DOW', symbol: 'DIA' },
        { key: 'Nasdaq', symbol: 'QQQ' },
        { key: 'SP500', symbol: 'SPY' }
    ];

    // 1. Live quotes from Finnhub (parallel — free tier allows 60/min)
    let liveIndexQuotes = null;
    if (finnhubKey) {
        const qResults = await Promise.all(
            proxies.map(p => fetchFinnhubQuoteForSymbol(p.symbol, finnhubKey, stats))
        );
        if (qResults.every(q => q && q.current_price > 0)) {
            liveIndexQuotes = {
                DOW: qResults[0],
                Nasdaq: qResults[1],
                SP500: qResults[2]
            };
        }
    }

    // 2. Historical daily bars from Twelve Data (sequential + paced for free tier ~8 credits/min)
    let twelveSeries = null;
    if (twelveKey) {
        const responses = [];
        for (let i = 0; i < proxies.length; i++) {
            const p = proxies[i];
            const url = `https://api.twelvedata.com/time_series?symbol=${p.symbol}&interval=1day&outputsize=${outputsize}&apikey=${encodeURIComponent(twelveKey)}`;
            const result = await fetchJson(url, { label: `Twelve Data index ${p.symbol}` });
            if (!result.ok) {
                recordFetchError(stats, result, `Index ${p.symbol}`);
                console.warn('Twelve Data indices notice:', result.message);
                responses.push(null);
            } else {
                responses.push(result.data);
            }
            if (i < proxies.length - 1) await sleep(900);
        }

        if (responses.every(r => r && Array.isArray(r.values) && r.values.length > 1)) {
            const minLen = Math.min(...responses.map(r => r.values.length));
            const aligned = responses.map(r => [...r.values].slice(0, minLen).reverse());
            const dates = aligned[0].map(v => v.datetime.split(' ')[0]);
            const closes = aligned.map(arr => arr.map(v => parseFloat(v.close)));

            if (liveIndexQuotes) {
                const todayStr = new Date().toISOString().split('T')[0];
                if (dates[dates.length - 1] === todayStr) {
                    closes[0][closes[0].length - 1] = liveIndexQuotes.DOW.current_price;
                    closes[1][closes[1].length - 1] = liveIndexQuotes.Nasdaq.current_price;
                    closes[2][closes[2].length - 1] = liveIndexQuotes.SP500.current_price;
                } else {
                    dates.push(todayStr);
                    closes[0].push(liveIndexQuotes.DOW.current_price);
                    closes[1].push(liveIndexQuotes.Nasdaq.current_price);
                    closes[2].push(liveIndexQuotes.SP500.current_price);
                }
            }

            twelveSeries = {
                dates,
                DOW: closes[0],
                Nasdaq: closes[1],
                SP500: closes[2]
            };
        }
    }

    // 3. Populate indicesFullStore
    if (twelveSeries) {
        indicesFullStore = {
            dates: twelveSeries.dates,
            DOW: twelveSeries.DOW,
            Nasdaq: twelveSeries.Nasdaq,
            SP500: twelveSeries.SP500,
            isReal: true,
            sourceMode: liveIndexQuotes ? 'hybrid' : 'twelvedata',
            liveQuotes: liveIndexQuotes,
            maxOutputsize: outputsize
        };
        if (stats) stats.indicesOk = true;
    } else if (liveIndexQuotes) {
        const base = FALLBACK_INDICES_10Y;
        const calibrate = (baseArr, q) => {
            const lastBase = baseArr[baseArr.length - 1] || 100;
            const prevBase = baseArr[baseArr.length - 2] || lastBase;
            const scale = q.previous_close_price / prevBase;
            const scaled = baseArr.map(v => Number((v * scale).toFixed(2)));
            scaled[scaled.length - 1] = q.current_price;
            return scaled;
        };

        indicesFullStore = {
            dates: [...base.dates],
            DOW: calibrate(base.DOW, liveIndexQuotes.DOW),
            Nasdaq: calibrate(base.Nasdaq, liveIndexQuotes.Nasdaq),
            SP500: calibrate(base.SP500, liveIndexQuotes.SP500),
            isReal: true,
            sourceMode: 'finnhub',
            liveQuotes: liveIndexQuotes,
            maxOutputsize: base.maxOutputsize
        };
        if (stats) stats.indicesOk = true;
    }

    updateIndicesSourceBadge();
}

function updateIndicesSourceBadge() {
    const badge = document.getElementById('indicesDataBadge');
    if (indicesFullStore.sourceMode === 'hybrid') {
        badge.textContent = 'Live DIA / QQQ / SPY (Twelve Data History + Finnhub Live)';
        badge.className = 'badge live';
    } else if (indicesFullStore.sourceMode === 'twelvedata') {
        badge.textContent = 'Live Market ETF Proxies (Twelve Data DIA, QQQ, SPY)';
        badge.className = 'badge live';
    } else if (indicesFullStore.sourceMode === 'finnhub') {
        badge.textContent = 'Live Finnhub Quotes (DIA, QQQ, SPY) • Add Twelve Data Key for Full Multi-Year Candles';
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Simulated Placeholder • Connect Finnhub or Twelve Data Key for Real DIA/QQQ/SPY';
        badge.className = 'badge warning';
    }
}

function updateHistorySourceBadges() {
    const anyReal = watchlist.some(w => historyStore[w.symbol]?.isReal);
    const badge = document.getElementById('historySourceBadge');
    if (anyReal) {
        badge.textContent = 'Real Daily OHLCV (Twelve Data)';
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Simulated Placeholder (Connect Twelve Data Key for Real OHLCV)';
        badge.className = 'badge warning';
    }
}

function updateDividendSourceBadge() {
    const anyLive = watchlist.some(w => dividendsStore[w.symbol]?.isLive);
    const badge = document.getElementById('dividendSourceBadge');
    if (anyLive) {
        badge.textContent = 'Live Dividend Metrics & Payout Data';
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Reference Snapshot • Connect Finnhub or Twelve Data for Live Dividends';
        badge.className = 'badge';
    }
}

function refreshAllUI() {
    renderWatchlistChips();
    syncDropdownOptions();
    renderQuotes();
    renderIndicesChart();
    renderStockCharts(selectedTicker);
    renderSummaryTable();
    renderDividendSection();
    renderFundamentals();
    renderCandlestickSection();
    renderNews(document.getElementById('newsFilter').value || 'ALL');
}

function renderWatchlistChips() {
    const container = document.getElementById('watchlistChips');
    const countLabel = document.getElementById('watchlistCount');
    countLabel.textContent = `${watchlist.length} stock${watchlist.length === 1 ? '' : 's'} in watchlist`;

    container.innerHTML = '';
    watchlist.forEach(item => {
        const chip = document.createElement('div');
        chip.className = `ticker-chip ${item.symbol === selectedTicker ? 'selected' : ''}`;
        chip.innerHTML = `
            <span>${item.symbol}</span>
            <button type="button" class="chip-remove" title="Remove ${item.symbol}" aria-label="Remove ${item.symbol}">×</button>
        `;
        chip.addEventListener('click', (e) => {
            if (e.target.classList.contains('chip-remove')) {
                removeStockFromWatchlist(item.symbol);
                return;
            }
            selectedTicker = item.symbol;
            document.getElementById('tickerSelect').value = selectedTicker;
            document.getElementById('calcTickerSelect').value = selectedTicker;
            renderWatchlistChips();
            renderQuotes();
            renderStockCharts(selectedTicker);
            renderSummaryTable();
            renderDividendCalculator();
        });
        container.appendChild(chip);
    });
}

function syncDropdownOptions() {
    const tickerSelect = document.getElementById('tickerSelect');
    const newsFilter = document.getElementById('newsFilter');
    const calcSelect = document.getElementById('calcTickerSelect');
    const prevNews = newsFilter.value || 'ALL';

    tickerSelect.innerHTML = '';
    calcSelect.innerHTML = '';
    watchlist.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.symbol;
        opt.textContent = `${item.symbol} (${item.name})`;
        tickerSelect.appendChild(opt);

        const cOpt = document.createElement('option');
        cOpt.value = item.symbol;
        cOpt.textContent = `${item.symbol} — ${item.name}`;
        calcSelect.appendChild(cOpt);
    });
    tickerSelect.value = selectedTicker;
    calcSelect.value = selectedTicker;

    newsFilter.innerHTML = '<option value="ALL">All Watchlist Tickers</option>';
    watchlist.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.symbol;
        opt.textContent = `${item.symbol} (${item.name})`;
        newsFilter.appendChild(opt);
    });
    newsFilter.value = (prevNews === 'ALL' || watchlist.some(w => w.symbol === prevNews)) ? prevNews : 'ALL';
}

function renderQuotes() {
    const grid = document.getElementById('quotesGrid');
    grid.innerHTML = '';

    watchlist.forEach(item => {
        const q = quotesStore[item.symbol];
        if (!q) return;
        const divInfo = dividendsStore[item.symbol];
        const yieldPct = (divInfo && divInfo.paysDividend && q.current_price > 0)
            ? ((divInfo.annualDividend / q.current_price) * 100).toFixed(2)
            : null;

        const isUp = q.change >= 0;
        const sign = isUp ? '+' : '';
        const card = document.createElement('div');
        card.className = `quote-card ${item.symbol === selectedTicker ? 'active-card' : ''}`;
        card.title = `Click to inspect ${q.symbol} price, returns & dividend metrics`;
        card.innerHTML = `
            <div class="quote-top">
                <div>
                    <div class="quote-symbol">
                        ${q.symbol}
                        ${q.isLive ? '<span class="live-dot" title="Live Quote"></span>' : ''}
                    </div>
                    <div class="quote-name">${q.name}</div>
                </div>
                <span class="quote-change ${isUp ? 'up' : 'down'}">
                    ${sign}${Number(q.percentage_change).toFixed(2)}%
                </span>
            </div>
            <div class="quote-price">$${Number(q.current_price).toFixed(2)}</div>
            <div class="quote-meta">
                <span>H: $${Number(q.day_high || q.current_price).toFixed(2)}</span>
                <span>L: $${Number(q.day_low || q.current_price).toFixed(2)}</span>
                <span>Prev: $${Number(q.previous_close_price || q.current_price).toFixed(2)}</span>
            </div>
            <div class="quote-div-pill">
                <span>${yieldPct ? `Div Yield: ${yieldPct}%` : 'No Dividend'}</span>
                <span>${yieldPct ? `$${divInfo.annualDividend.toFixed(2)}/yr` : '—'}</span>
            </div>
        `;
        card.addEventListener('click', () => {
            selectedTicker = q.symbol;
            document.getElementById('tickerSelect').value = selectedTicker;
            document.getElementById('calcTickerSelect').value = selectedTicker;
            renderWatchlistChips();
            renderQuotes();
            renderStockCharts(selectedTicker);
            renderSummaryTable();
            renderDividendCalculator();
        });
        grid.appendChild(card);
    });
}

function renderIndicesChart() {
    const tfLabel = TIMEFRAME_META[indicesTimeframe]?.label || indicesTimeframe;
    const sectionTitle = document.getElementById('indicesSectionTitle');
    if (sectionTitle) {
        sectionTitle.textContent = `2. Major Market Indices (${tfLabel} Trend)`;
    }

    let slicedIndices;
    if (indicesTimeframe === '1D' && indicesFullStore.liveQuotes) {
        // Use real Finnhub intraday Open -> Low -> High -> Current progression for 1D
        const lq = indicesFullStore.liveQuotes;
        const toPctSeries = (q) => {
            const base = q.previous_close_price || q.day_open_price || q.current_price;
            const pts = [base, q.day_open_price, q.day_low, q.day_high, q.current_price];
            return pts.map(p => Number((((p - base) / base) * 100).toFixed(2)));
        };
        slicedIndices = {
            dates: ['Prev Close', 'Open', 'Intraday Low', 'Intraday High', 'Latest'],
            DOW: toPctSeries(lq.DOW),
            Nasdaq: toPctSeries(lq.Nasdaq),
            SP500: toPctSeries(lq.SP500)
        };
    } else {
        slicedIndices = sliceIndicesByTimeframe(indicesFullStore, indicesTimeframe);
    }

    const ctx = document.getElementById('indicesChart').getContext('2d');
    if (indicesChartInstance) indicesChartInstance.destroy();

    indicesChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: slicedIndices.dates,
            datasets: [
                {
                    label: 'DOW (DIA %)',
                    data: slicedIndices.DOW,
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.08)',
                    borderWidth: 2,
                    pointRadius: slicedIndices.dates.length <= 10 ? 3 : 0,
                    tension: 0
                },
                {
                    label: 'Nasdaq (QQQ %)',
                    data: slicedIndices.Nasdaq,
                    borderColor: '#16a34a',
                    backgroundColor: 'rgba(22, 163, 74, 0.08)',
                    borderWidth: 2,
                    pointRadius: slicedIndices.dates.length <= 10 ? 3 : 0,
                    tension: 0
                },
                {
                    label: 'S&P 500 (SPY %)',
                    data: slicedIndices.SP500,
                    borderColor: '#d97706',
                    backgroundColor: 'rgba(217, 119, 6, 0.08)',
                    borderWidth: 2,
                    pointRadius: slicedIndices.dates.length <= 10 ? 3 : 0,
                    tension: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top' },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.dataset.label}: ${context.parsed.y >= 0 ? '+' : ''}${context.parsed.y}%`
                    }
                }
            },
            scales: {
                x: {
                    ticks: { maxTicksLimit: 10, color: CT.muted },
                    grid: { display: false }
                },
                y: {
                    ticks: {
                        color: CT.muted,
                        callback: (val) => `${val > 0 ? '+' : ''}${val}%`
                    },
                    grid: { color: CT.grid }
                }
            }
        }
    });
}

function renderStockCharts(ticker) {
    const fullHistory = historyStore[ticker] || buildPlaceholderSeriesForSymbol(ticker);
    const quoteObj = quotesStore[ticker] || null;

    const priceSeries = sliceSeriesByTimeframe(fullHistory, priceTimeframe, quoteObj);
    const returnsSeries = sliceSeriesByTimeframe(fullHistory, returnsTimeframe, quoteObj);

    const priceTfLabel = TIMEFRAME_META[priceTimeframe]?.label || priceTimeframe;
    const returnsTfLabel = TIMEFRAME_META[returnsTimeframe]?.label || returnsTimeframe;

    document.getElementById('priceChartTitle').textContent = `${ticker} — Daily Close Price (${priceTfLabel})`;
    document.getElementById('returnsChartTitle').textContent = `${ticker} — Daily Returns (%) (${returnsTfLabel})`;

    const priceCtx = document.getElementById('stockPriceChart').getContext('2d');
    if (stockPriceChartInstance) stockPriceChartInstance.destroy();

    stockPriceChartInstance = new Chart(priceCtx, {
        type: 'line',
        data: {
            labels: priceSeries.dates,
            datasets: [{
                label: `${ticker} Close ($)`,
                data: priceSeries.prices,
                borderColor: priceSeries.isReal ? '#16a34a' : '#2563eb',
                backgroundColor: priceSeries.isReal ? 'rgba(22, 163, 74, 0.08)' : 'rgba(37, 99, 235, 0.08)',
                borderWidth: 2,
                fill: true,
                pointRadius: priceSeries.dates.length <= 10 ? 3 : 0,
                tension: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => `Close: $${Number(ctx.parsed.y).toFixed(2)}`
                    }
                }
            },
            scales: {
                x: { ticks: { maxTicksLimit: 8, color: CT.muted }, grid: { display: false } },
                y: {
                    ticks: {
                        color: CT.muted,
                        callback: (val) => `$${val}`
                    },
                    grid: { color: CT.grid }
                }
            }
        }
    });

    const retCtx = document.getElementById('dailyReturnsChart').getContext('2d');
    if (dailyReturnsChartInstance) dailyReturnsChartInstance.destroy();

    const barColors = returnsSeries.dailyReturns.map(r => r >= 0 ? 'rgba(22, 163, 74, 0.78)' : 'rgba(220, 38, 38, 0.78)');

    dailyReturnsChartInstance = new Chart(retCtx, {
        type: 'bar',
        data: {
            labels: returnsSeries.dates,
            datasets: [{
                label: `${ticker} Daily Return (%)`,
                data: returnsSeries.dailyReturns,
                backgroundColor: barColors,
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => `Return: ${ctx.parsed.y >= 0 ? '+' : ''}${ctx.parsed.y}%`
                    }
                }
            },
            scales: {
                x: { ticks: { maxTicksLimit: 8, color: CT.muted }, grid: { display: false } },
                y: {
                    ticks: {
                        color: CT.muted,
                        callback: (val) => `${val}%`
                    },
                    grid: { color: CT.grid }
                }
            }
        }
    });
}

function renderSummaryTable() {
    const tbody = document.querySelector('#summaryTable tbody');
    const note = document.getElementById('statsSourceNote');
    const titleEl = document.getElementById('summaryTableTitle');
    const returnsTfLabel = TIMEFRAME_META[returnsTimeframe]?.label || returnsTimeframe;

    titleEl.textContent = `Daily Returns Summary Statistics (${returnsTfLabel})`;
    tbody.innerHTML = '';

    const anyReal = watchlist.some(w => historyStore[w.symbol]?.isReal);
    note.textContent = anyReal
        ? `Window: ${returnsTfLabel} • Includes Real Twelve Data Daily OHLCV Series`
        : `Window: ${returnsTfLabel} • Source: Simulated Placeholder Series`;

    watchlist.forEach(item => {
        const fullRec = historyStore[item.symbol] || buildPlaceholderSeriesForSymbol(item.symbol);
        const sliced = sliceSeriesByTimeframe(fullRec, returnsTimeframe, quotesStore[item.symbol]);
        const stat = sliced.stats;
        const tr = document.createElement('tr');
        if (item.symbol === selectedTicker) tr.className = 'highlight-row';

        tr.innerHTML = `
            <td><strong>${item.symbol}</strong> <span style="color:#64748b;font-size:0.8rem;">(${item.name})</span></td>
            <td><span class="badge ${fullRec.isReal ? 'live' : 'warning'}">${fullRec.isReal ? 'Real OHLCV' : 'Simulated'}</span></td>
            <td class="${stat.mean >= 0 ? 'text-green' : 'text-red'}">${(stat.mean * 100).toFixed(3)}%</td>
            <td>${(stat.std * 100).toFixed(3)}%</td>
            <td class="text-red">${(stat.min * 100).toFixed(2)}%</td>
            <td class="text-green">+${(stat.max * 100).toFixed(2)}%</td>
        `;
        tbody.appendChild(tr);
    });
}

/* ==========================================================================
   DIVIDENDS & YIELD OVERVIEW SECTION
   ========================================================================== */

function getComputedDividendRows() {
    return watchlist.map(item => {
        const sym = item.symbol;
        const quote = quotesStore[sym];
        const price = quote && quote.current_price > 0 ? quote.current_price : 0;
        const div = dividendsStore[sym] || {
            symbol: sym,
            paysDividend: false,
            annualDividend: 0,
            frequency: 'None',
            exDivDate: '—',
            payDate: '—',
            payoutRatio: 0,
            cagr5Y: null,
            isLive: false
        };
        const yieldPct = (div.paysDividend && price > 0)
            ? (div.annualDividend / price) * 100
            : 0;

        return {
            symbol: sym,
            name: item.name,
            price,
            paysDividend: div.paysDividend && div.annualDividend > 0,
            annualDividend: div.annualDividend || 0,
            yieldPct,
            frequency: div.frequency || 'None',
            exDivDate: div.exDivDate || '—',
            payDate: div.payDate || '—',
            payoutRatio: div.payoutRatio,
            cagr5Y: div.cagr5Y,
            isLive: Boolean(div.isLive)
        };
    });
}

function renderDividendSection() {
    renderDividendKpis();
    renderDividendYieldChart();
    renderDividendCalculator();
    renderDividendsTable();
}

function renderDividendKpis() {
    const rows = getComputedDividendRows();
    const payers = rows.filter(r => r.paysDividend);
    const avgYield = payers.length > 0
        ? payers.reduce((sum, r) => sum + r.yieldPct, 0) / payers.length
        : 0;

    const highestYieldStock = payers.length > 0
        ? [...payers].sort((a, b) => b.yieldPct - a.yieldPct)[0]
        : null;

    const highestPayoutStock = payers.length > 0
        ? [...payers].sort((a, b) => b.annualDividend - a.annualDividend)[0]
        : null;

    const grid = document.getElementById('dividendKpiGrid');
    grid.innerHTML = `
        <div class="div-kpi-card">
            <div class="div-kpi-label">Dividend Payers in Watchlist</div>
            <div class="div-kpi-value">${payers.length} / ${rows.length}</div>
            <div class="div-kpi-sub">${rows.length - payers.length} non-dividend growth stock(s)</div>
        </div>
        <div class="div-kpi-card">
            <div class="div-kpi-label">Avg Yield (Dividend Payers)</div>
            <div class="div-kpi-value">${avgYield.toFixed(2)}%</div>
            <div class="div-kpi-sub">Forward annualized dividend yield</div>
        </div>
        <div class="div-kpi-card">
            <div class="div-kpi-label">Highest Dividend Yield</div>
            <div class="div-kpi-value">${highestYieldStock ? `${highestYieldStock.symbol} (${highestYieldStock.yieldPct.toFixed(2)}%)` : 'None'}</div>
            <div class="div-kpi-sub">${highestYieldStock ? `$${highestYieldStock.annualDividend.toFixed(2)}/share annually` : 'Add a dividend stock to compare'}</div>
        </div>
        <div class="div-kpi-card">
            <div class="div-kpi-label">Largest Annual Per-Share Payout</div>
            <div class="div-kpi-value">${highestPayoutStock ? `${highestPayoutStock.symbol} ($${highestPayoutStock.annualDividend.toFixed(2)})` : 'None'}</div>
            <div class="div-kpi-sub">${highestPayoutStock ? `${highestPayoutStock.frequency} schedule` : 'No active dividend payers'}</div>
        </div>
    `;
}

function renderDividendYieldChart() {
    const rows = getComputedDividendRows();
    const ctx = document.getElementById('dividendYieldChart').getContext('2d');
    if (dividendYieldChartInstance) dividendYieldChartInstance.destroy();

    dividendYieldChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: rows.map(r => r.symbol),
            datasets: [{
                label: 'Forward Dividend Yield (%)',
                data: rows.map(r => Number(r.yieldPct.toFixed(2))),
                backgroundColor: rows.map(r => r.paysDividend ? 'rgba(37, 99, 235, 0.8)' : 'rgba(148, 163, 184, 0.45)'),
                borderRadius: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => {
                            const row = rows[ctx.dataIndex];
                            return row.paysDividend
                                ? `Yield: ${row.yieldPct.toFixed(2)}% ($${row.annualDividend.toFixed(2)}/yr)`
                                : 'Does not pay a dividend';
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: CT.text, font: { weight: '600' } } },
                y: {
                    beginAtZero: true,
                    grid: { color: CT.grid },
                    ticks: {
                        color: CT.muted,
                        callback: (val) => `${val}%`
                    }
                }
            }
        }
    });
}

function renderDividendCalculator() {
    const sym = document.getElementById('calcTickerSelect').value || selectedTicker;
    const investAmount = Math.max(0, parseFloat(document.getElementById('calcInvestAmount').value) || 0);
    const rows = getComputedDividendRows();
    const row = rows.find(r => r.symbol === sym) || rows[0];
    const box = document.getElementById('calcResultsBox');

    if (!row) {
        box.innerHTML = '';
        return;
    }

    const estShares = row.price > 0 ? investAmount / row.price : 0;
    const annualIncome = estShares * row.annualDividend;
    const quarterlyIncome = annualIncome / 4;

    box.innerHTML = `
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Shares (@ $${row.price.toFixed(2)})</span>
            <span class="calc-metric-val">${estShares.toFixed(2)}</span>
        </div>
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Annual Dividend</span>
            <span class="calc-metric-val text-green">$${annualIncome.toFixed(2)}</span>
        </div>
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Quarterly Payout</span>
            <span class="calc-metric-val">$${quarterlyIncome.toFixed(2)}</span>
        </div>
    `;
}

function renderDividendsTable() {
    const tbody = document.querySelector('#dividendsTable tbody');
    let rows = getComputedDividendRows();

    if (dividendFilter === 'PAYERS') {
        rows = rows.filter(r => r.paysDividend);
    } else if (dividendFilter === 'NON_PAYERS') {
        rows = rows.filter(r => !r.paysDividend);
    }

    tbody.innerHTML = '';
    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#64748b;">No stocks match the selected dividend filter.</td></tr>';
        return;
    }

    rows.forEach(r => {
        const tr = document.createElement('tr');
        if (r.symbol === selectedTicker) tr.className = 'highlight-row';

        tr.innerHTML = `
            <td><strong>${r.symbol}</strong> <span style="color:#64748b;font-size:0.8rem;">(${r.name})</span></td>
            <td><span class="status-pill ${r.paysDividend ? 'payer' : 'non-payer'}">${r.paysDividend ? 'Pays Dividend' : 'Non-Payer'}</span></td>
            <td>${r.paysDividend ? `$${r.annualDividend.toFixed(2)}` : '—'}</td>
            <td class="${r.paysDividend ? 'text-green' : ''}">${r.paysDividend ? `${r.yieldPct.toFixed(2)}%` : '0.00%'}</td>
            <td>${r.frequency}</td>
            <td>${r.exDivDate}</td>
            <td>${r.payDate}</td>
            <td>${r.paysDividend && r.payoutRatio != null ? `${Number(r.payoutRatio).toFixed(1)}%` : '—'}</td>
            <td>${r.paysDividend && r.cagr5Y != null ? `+${Number(r.cagr5Y).toFixed(1)}%` : '—'}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderNews(filterTicker = 'ALL') {
    const grid = document.getElementById('newsGrid');
    grid.innerHTML = '';

    const activeSymbols = new Set(watchlist.map(w => w.symbol));
    const filtered = filterTicker === 'ALL'
        ? newsStore.filter(n => activeSymbols.has(n.company_ticker))
        : newsStore.filter(n => n.company_ticker === filterTicker);

    renderSentimentSummary(filtered, filterTicker);

    if (filtered.length === 0) {
        grid.innerHTML = `<div class="card"><p style="color:#64748b;">No cached news articles for <strong>${filterTicker}</strong> yet. Enter your Finnhub API key and click <strong>Sync All Watchlist Stocks</strong> to fetch live articles.</p></div>`;
        return;
    }

    filtered.forEach(article => {
        const sent = analyzeArticleSentiment(article);
        const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const drivers = sent.reason
            ? esc(sent.reason)
            : sent.drivers.length
                ? sent.drivers.map(d => `${d.term} (${d.weight > 0 ? '+' : ''}${d.weight})`).join(', ')
                : 'no strong sentiment words found';
        const pos = Math.round((sent.score + 1) * 50);
        const card = document.createElement('article');
        card.className = 'news-card';
        card.innerHTML = `
            <div>
                <div class="news-header">
                    <span class="news-ticker">${article.company_ticker}</span>
                    <span class="news-source">${article.source}</span>
                </div>
                <h3 class="news-title">
                    <a href="${article.link}" target="_blank" rel="noopener noreferrer">${article.title}</a>
                </h3>
                <p class="news-summary">${article.summary}</p>
                <div class="sentiment-row" title="Key words: ${drivers.replace(/"/g, '&quot;')}">
                    <span class="sentiment-badge ${sent.tone}">${sent.label}${sent.ai ? ' · AI' : ''}</span>
                    <span class="sentiment-score">${sent.score > 0 ? '+' : ''}${sent.score.toFixed(2)}</span>
                    <div class="sentiment-meter" aria-hidden="true"><span class="sentiment-marker" style="left:${pos}%"></span></div>
                </div>
                <div class="sentiment-drivers">${sent.ai ? 'AI rationale' : 'Drivers'}: ${drivers}</div>
            </div>
            <div class="news-footer">
                Published: ${article.published_at_cdt}
            </div>
        `;
        grid.appendChild(card);
    });
}


/* ============================================================
   FUNDAMENTALS EXPLORER
   ============================================================ */
function fundNum(v) {
    return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}
function fundFirst(m, keys) {
    for (const k of keys) { const v = fundNum(m[k]); if (v !== null) return v; }
    return null;
}
// Free cash flow in $ millions. Uses a direct Finnhub figure if present, otherwise derives it
// from fields Finnhub reliably returns: marketCap / (price-to-FCF), or EV / (EV-to-FCF).
function derivedFCFTotal(sym) {
    const m = fundamentalsStore[sym];
    if (!m) return null;
    const direct = fundFirst(m, ['freeCashFlowTTM', 'freeCashFlowAnnual']);
    if (direct !== null) return direct;
    const mcap = fundNum(m.marketCapitalization), pf = fundFirst(m, ['pfcfShareTTM', 'pfcfShareAnnual']);
    if (mcap !== null && mcap > 0 && pf !== null && pf !== 0) return mcap / pf;
    const ev = fundNum(m.enterpriseValue), evf = fundFirst(m, ['currentEv/freeCashFlowTTM', 'currentEv/freeCashFlowAnnual']);
    if (ev !== null && ev > 0 && evf !== null && evf !== 0) return ev / evf;
    return null;
}
// Free cash flow per share: direct figure, else price / (price-to-FCF).
function derivedFCFPerShare(sym) {
    const m = fundamentalsStore[sym];
    if (!m) return null;
    const direct = fundFirst(m, ['freeCashFlowPerShareTTM', 'freeCashFlowPerShareAnnual']);
    if (direct !== null) return direct;
    const px = fundNum((quotesStore[sym] || {}).current_price), pf = fundFirst(m, ['pfcfShareTTM', 'pfcfShareAnnual']);
    if (px !== null && px > 0 && pf !== null && pf !== 0) return px / pf;
    const tot = derivedFCFTotal(sym), mcap = fundNum(m.marketCapitalization);
    if (tot !== null && mcap !== null && mcap > 0 && px !== null && px > 0) return tot / (mcap / px);
    return null;
}

function getFundValue(sym, metric) {
    const m = fundamentalsStore[sym];
    if (!m) return null;
    let v;
    if (metric.key === 'freeCashFlowTTM') {
        v = derivedFCFTotal(sym);
    } else if (metric.key === 'freeCashFlowPerShareTTM') {
        v = derivedFCFPerShare(sym);
    } else if (metric.key === 'fcfYield') {
        const pfcf = Number(m.pfcfShareTTM);
        v = pfcf > 0 ? 100 / pfcf : null;
    } else {
        v = m[metric.key];
    }
    if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return null;
    return Number(v);
}

function formatFund(v, fmt) {
    if (v === null) return '—';
    const sign = v < 0 ? '-' : '';
    const a = Math.abs(v);
    switch (fmt) {
        case 'x': return `${v.toFixed(2)}x`;
        case 'pct': return `${v.toFixed(1)}%`;
        case 'usd': return `${sign}$${a.toFixed(2)}`;
        case 'musd': return a >= 1e6 ? `${sign}$${(a / 1e6).toFixed(2)}T`
            : a >= 1e3 ? `${sign}$${(a / 1e3).toFixed(1)}B` : `${sign}$${a.toFixed(0)}M`;
        default: return v.toFixed(2);
    }
}

function renderFundamentals() {
    const cats = FUNDAMENTAL_CATEGORIES;
    const cat = cats[fundCategory];
    const tickerSel = document.getElementById('fundTickerSelect');
    const metricSel = document.getElementById('fundMetricSelect');
    if (!cat || !tickerSel) return;

    // Ticker dropdown
    if (!watchlist.some(w => w.symbol === fundTicker)) fundTicker = selectedTicker || watchlist[0].symbol;
    tickerSel.innerHTML = watchlist.map(w => `<option value="${w.symbol}">${w.symbol}</option>`).join('');
    tickerSel.value = fundTicker;
    tickerSel.onchange = () => { fundTicker = tickerSel.value; renderFundamentals(); };

    // Category tabs
    const tabs = document.getElementById('fundTabs');
    tabs.innerHTML = Object.entries(cats).map(([k, c]) =>
        `<button type="button" role="tab" class="fund-tab ${k === fundCategory ? 'active' : ''}" data-cat="${k}">${c.label}</button>`
    ).join('');
    tabs.querySelectorAll('.fund-tab').forEach(btn => btn.onclick = () => {
        fundCategory = btn.dataset.cat;
        fundMetricKey = null;
        renderFundamentals();
    });
    document.getElementById('fundCategoryNote').textContent = cat.note;

    // Badge
    const loaded = watchlist.filter(w => fundamentalsStore[w.symbol]).length;
    const badge = document.getElementById('fundamentalsBadge');
    badge.textContent = loaded
        ? `Finnhub Live • ${loaded}/${watchlist.length} stocks • as of ${new Date(Math.max(...watchlist.map(w => (fundamentalsStore[w.symbol] || {}).__fetchedAt || 0))).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'Connect a Finnhub key to load fundamentals';
    badge.className = loaded ? 'badge live' : 'badge warning';

    // KPI cards for the selected ticker
    const grid = document.getElementById('fundKpiGrid');
    if (!fundamentalsStore[fundTicker]) {
        grid.innerHTML = `<div class="fund-empty">No fundamentals loaded for <strong>${fundTicker}</strong> yet. Enter a Finnhub API key and click <strong>Sync All Watchlist Stocks</strong>.</div>`;
    } else {
        grid.innerHTML = cat.metrics.map(mt => {
            const v = getFundValue(fundTicker, mt);
            const hint = mt.hint === 'high' ? 'Higher is better' : mt.hint === 'low' ? 'Lower is better' : 'Context metric';
            return `<div class="fund-kpi" title="${mt.tip}">
                <div class="fund-label">${mt.label}</div>
                <div class="fund-value ${v === null ? 'na' : ''}">${formatFund(v, mt.fmt)}</div>
                <div class="fund-tip">${mt.tip}</div>
                <span class="fund-hint">${hint}</span>
            </div>`;
        }).join('');
    }

    // Field inspector: lists the cash-flow related fields Finnhub returned for this stock
    const dbg = document.getElementById('fundDebugPre');
    if (dbg) {
        const m = fundamentalsStore[fundTicker];
        dbg.textContent = m
            ? Object.keys(m).filter(k => /cash|fcf|free|ev\/|pfcf|pcf|marketCap|enterprise/i.test(k)).sort().map(k => `${k}: ${m[k]}`).join('\n') || '(no matching fields returned)'
            : 'No fundamentals loaded for this stock yet.';
    }

    // Metric dropdown for comparison
    if (!cat.metrics.some(m => m.key === fundMetricKey)) fundMetricKey = cat.metrics[0].key;
    metricSel.innerHTML = cat.metrics.map(m => `<option value="${m.key}">${m.label}</option>`).join('');
    metricSel.value = fundMetricKey;
    metricSel.onchange = () => { fundMetricKey = metricSel.value; renderFundCompare(); };

    renderFundCompare();
    renderFundTable();
}

function renderFundCompare() {
    const cat = FUNDAMENTAL_CATEGORIES[fundCategory];
    const mt = cat.metrics.find(m => m.key === fundMetricKey) || cat.metrics[0];
    const canvas = document.getElementById('fundCompareChart');
    if (!canvas) return;
    if (fundCompareChartInstance) fundCompareChartInstance.destroy();

    document.getElementById('fundCompareTitle').textContent = `Compare Across Watchlist: ${mt.label}`;
    document.getElementById('fundCompareSubtitle').textContent =
        `${mt.tip}. ${mt.hint === 'high' ? 'Higher is generally better.' : mt.hint === 'low' ? 'Lower is generally better.' : 'Interpret in context.'}`;

    const unitLabel = { x: 'Multiple (x)', pct: 'Percent (%)', usd: 'US dollars ($)', musd: '$ millions', num: 'Value' }[mt.fmt];
    const syms = watchlist.map(w => w.symbol);
    const vals = syms.map(sym => getFundValue(sym, mt));

    // Draws each bar's value above it (or "n/a" when the data is missing)
    const valueLabels = {
        id: 'fundValueLabels',
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const meta = chart.getDatasetMeta(0);
            ctx.save();
            ctx.font = '600 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = CT.ink;
            meta.data.forEach((bar, i) => {
                const v = vals[i];
                if (v === null) {
                    ctx.fillStyle = CT.faint;
                    ctx.fillText('n/a', bar.x, chart.scales.y.getPixelForValue(0) - 6);
                } else {
                    ctx.fillStyle = CT.ink;
                    const y = v >= 0 ? bar.y - 6 : bar.y + 14;
                    ctx.fillText(formatFund(v, mt.fmt), bar.x, y);
                }
            });
            ctx.restore();
        }
    };

    fundCompareChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: syms,
            datasets: [{
                label: mt.label,
                data: vals,
                backgroundColor: syms.map(sym => sym === fundTicker ? 'rgba(37, 99, 235, 0.9)' : 'rgba(37, 99, 235, 0.35)'),
                borderRadius: 5
            }]
        },
        plugins: [valueLabels],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 18 } },
            plugins: {
                legend: { display: false },
                title: { display: true, text: `${mt.label} by Stock`, color: CT.ink, font: { size: 14, weight: '700' } },
                tooltip: { callbacks: { label: c => `${mt.label}: ${formatFund(c.raw === undefined ? null : c.raw, mt.fmt)}` } }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: CT.text, font: { weight: '600' } } },
                y: {
                    grid: { color: CT.grid },
                    ticks: { color: CT.muted },
                    title: { display: true, text: unitLabel, color: CT.text, font: { weight: '600' } }
                }
            }
        }
    });
}

function renderFundTable() {
    const cat = FUNDAMENTAL_CATEGORIES[fundCategory];
    const table = document.getElementById('fundTable');
    const head = `<thead><tr><th>Ticker</th>${cat.metrics.map(m => `<th title="${m.tip}">${m.label}</th>`).join('')}</tr></thead>`;
    const body = watchlist.map(w => {
        const cells = cat.metrics.map(m => `<td>${formatFund(getFundValue(w.symbol, m), m.fmt)}</td>`).join('');
        return `<tr><td><strong>${w.symbol}</strong></td>${cells}</tr>`;
    }).join('');
    table.innerHTML = `${head}<tbody>${body}</tbody>`;
}


function renderSentimentSummary(articles, filterTicker) {
    const box = document.getElementById('sentimentSummary');
    if (!box) return;
    if (!articles.length) { box.innerHTML = ''; return; }
    const results = articles.map(a => analyzeArticleSentiment(a));
    const avg = results.reduce((t, r) => t + r.score, 0) / results.length;
    const count = tone => results.filter(r => r.tone === tone || (tone === 'pos' && r.tone === 'pos2') || (tone === 'neg' && r.tone === 'neg2')).length;
    const overall = avg >= 0.15 ? ['Positive', 'pos'] : avg <= -0.15 ? ['Negative', 'neg'] : ['Neutral', 'neu'];
    const scope = filterTicker === 'ALL' ? 'All watchlist news' : `${filterTicker} news`;
    box.innerHTML = `
        <div class="sentiment-overall">
            <span class="sentiment-scope">${scope} (${results.length} articles)</span>
            <span class="sentiment-badge ${overall[1]}">${overall[0]}</span>
            <span class="sentiment-score">avg ${avg > 0 ? '+' : ''}${avg.toFixed(2)}</span>
        </div>
        <div class="sentiment-counts">
            <span class="sentiment-badge pos">${count('pos')} positive</span>
            <span class="sentiment-badge neu">${count('neu')} neutral</span>
            <span class="sentiment-badge neg">${count('neg')} negative</span>
        </div>
        <div class="sentiment-note">Scores run from -1 (very negative) to +1 (very positive). Rule-based keyword analysis of each headline and summary; it reads wording, not context, so treat it as a quick signal.</div>`;
}


/* ============================================================
   INTERACTIVE CANDLESTICK CHART (TradingView Lightweight Charts)
   ============================================================ */
const CANDLE_RANGES = {
    '1M': { bars: 22, size: 252 }, '3M': { bars: 66, size: 252 }, '6M': { bars: 126, size: 252 },
    '1Y': { bars: 252, size: 252 }, '5Y': { bars: 1260, size: 1260 }, 'ALL': { bars: Infinity, size: 2520 }
};
const CANDLE_SMAS = [
    { period: 20, color: '#f59e0b', toggle: 'candleSma20Toggle' },
    { period: 50, color: '#2563eb', toggle: 'candleSma50Toggle' },
    { period: 200, color: '#7c3aed', toggle: 'candleSma200Toggle' }
];

function computeSMA(bars, period) {
    const out = [];
    let sum = 0;
    for (let i = 0; i < bars.length; i++) {
        sum += bars[i].close;
        if (i >= period) sum -= bars[i - period].close;
        if (i >= period - 1) out.push({ time: bars[i].time, value: Number((sum / period).toFixed(2)) });
    }
    return out;
}

function initCandlestickChart() {
    const el = document.getElementById('candleChart');
    if (candleChart || !el) return Boolean(candleChart);
    if (typeof LightweightCharts === 'undefined') {
        el.innerHTML = '<div class="candle-fallback">The candlestick library could not be loaded. Check your internet connection or ad blocker and reload the page.</div>';
        return false;
    }
    candleChart = LightweightCharts.createChart(el, {
        autoSize: true,
        layout: { background: { color: CT.surface }, textColor: CT.text },
        grid: { vertLines: { color: CT.grid }, horzLines: { color: CT.grid } },
        crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        rightPriceScale: { borderColor: CT.border },
        timeScale: { borderColor: CT.border, rightOffset: 4 }
    });
    candleSeries = candleChart.addCandlestickSeries({
        upColor: '#16a34a', downColor: '#dc2626',
        borderUpColor: '#16a34a', borderDownColor: '#dc2626',
        wickUpColor: '#16a34a', wickDownColor: '#dc2626'
    });
    candleVolSeries = candleChart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
    candleChart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    CANDLE_SMAS.forEach(m => {
        candleSmaSeries[m.period] = candleChart.addLineSeries({ color: m.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    });

    candleChart.subscribeCrosshairMove(param => {
        const hit = param && param.time ? param.seriesData.get(candleSeries) : null;
        if (hit) {
            const vol = param.seriesData.get(candleVolSeries);
            updateCandleLegend({ ...hit, time: param.time, volume: vol ? vol.value : null });
        } else if (candleBars.length) {
            updateCandleLegend(candleBars[candleBars.length - 1]);
        }
    });

    document.getElementById('candleTickerSelect').addEventListener('change', e => { candleTicker = e.target.value; renderCandlestickSection(); });
    document.getElementById('candleRangeSelect').addEventListener('change', async e => {
        candleRange = e.target.value;
        await ensureCandleHistoryDepth();
        renderCandlestickSection();
    });
    ['candleVolToggle', ...CANDLE_SMAS.map(m => m.toggle)].forEach(id =>
        document.getElementById(id).addEventListener('change', applyCandleToggles));
    document.getElementById('candleResetBtn').addEventListener('click', () => { candleViewKey = ''; renderCandlestickSection(); });
    return true;
}

async function ensureCandleHistoryDepth() {
    const twelveKey = document.getElementById('twelveDataKey').value.trim();
    const rec = historyStore[candleTicker];
    const need = CANDLE_RANGES[candleRange].size;
    if (twelveKey && rec && rec.isReal && (rec.maxOutputsize || 0) < need) {
        setBanner(`Fetching more daily history for <strong>${candleTicker}</strong>…`);
        await fetchTwelveDataHistoryForSymbol(candleTicker, twelveKey, need);
        setBanner(`Loaded extended history for <strong>${candleTicker}</strong>.`, 'success');
    }
}

function applyCandleToggles() {
    if (!candleChart) return;
    const showVol = document.getElementById('candleVolToggle').checked && candleBars.some(b => b.volume > 0);
    candleVolSeries.applyOptions({ visible: showVol });
    candleSeries.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: showVol ? 0.22 : 0.06 } });
    CANDLE_SMAS.forEach(m => candleSmaSeries[m.period].applyOptions({ visible: document.getElementById(m.toggle).checked }));
}

function updateCandleLegend(bar) {
    const lg = document.getElementById('candleLegend');
    if (!bar) { lg.innerHTML = ''; return; }
    const chg = bar.close - bar.open;
    const pct = bar.open ? (chg / bar.open) * 100 : 0;
    const cls = chg >= 0 ? 'up' : 'down';
    const t = typeof bar.time === 'object' ? `${bar.time.year}-${String(bar.time.month).padStart(2, '0')}-${String(bar.time.day).padStart(2, '0')}` : bar.time;
    const f = v => Number(v).toFixed(2);
    lg.innerHTML = `<span class="lg-sym">${candleTicker}</span><span class="lg-item">${t}</span>
        <span class="lg-item">O <b>${f(bar.open)}</b></span><span class="lg-item">H <b>${f(bar.high)}</b></span>
        <span class="lg-item">L <b>${f(bar.low)}</b></span><span class="lg-item">C <b>${f(bar.close)}</b></span>
        <span class="${cls}">${chg >= 0 ? '+' : ''}${f(chg)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)</span>
        ${bar.volume ? `<span class="lg-item">Vol <b>${Number(bar.volume).toLocaleString()}</b></span>` : ''}`;
}

function renderCandlestickSection() {
    if (!initCandlestickChart()) return;
    const sel = document.getElementById('candleTickerSelect');
    if (!watchlist.some(w => w.symbol === candleTicker)) candleTicker = selectedTicker || watchlist[0].symbol;
    sel.innerHTML = watchlist.map(w => `<option value="${w.symbol}">${w.symbol}</option>`).join('');
    sel.value = candleTicker;

    const rec = historyStore[candleTicker] || buildPlaceholderSeriesForSymbol(candleTicker);
    const seen = new Set();
    candleBars = (rec.ohlcv || [])
        .filter(r => r.date && [r.open, r.high, r.low, r.close].every(Number.isFinite) && !seen.has(r.date) && seen.add(r.date))
        .map(r => ({ time: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume || 0 }))
        .sort((a, b) => (a.time < b.time ? -1 : 1));

    candleSeries.setData(candleBars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    candleVolSeries.setData(candleBars.map(b => ({ time: b.time, value: b.volume, color: b.close >= b.open ? 'rgba(22,163,74,0.4)' : 'rgba(220,38,38,0.4)' })));
    CANDLE_SMAS.forEach(m => candleSmaSeries[m.period].setData(computeSMA(candleBars, m.period)));
    applyCandleToggles();

    // Only reset zoom when the stock, range, or amount of data changes (keeps the user's pan/zoom otherwise)
    const key = `${candleTicker}|${candleRange}|${candleBars.length}`;
    if (key !== candleViewKey) {
        candleViewKey = key;
        const n = candleBars.length;
        const want = CANDLE_RANGES[candleRange].bars;
        if (!Number.isFinite(want) || want >= n) candleChart.timeScale().fitContent();
        else candleChart.timeScale().setVisibleLogicalRange({ from: n - want, to: n + 3 });
    }

    const badge = document.getElementById('candleSourceBadge');
    badge.textContent = rec.isReal ? `${rec.sourceLabel} • ${candleBars.length} daily bars` : 'Simulated Placeholder • Connect Twelve Data Key for Real OHLC';
    badge.className = rec.isReal ? 'badge live' : 'badge warning';

    updateCandleLegend(candleBars[candleBars.length - 1]);
    renderCandleStats();
}

function renderCandleStats() {
    const box = document.getElementById('candleStats');
    const want = CANDLE_RANGES[candleRange].bars;
    const win = Number.isFinite(want) ? candleBars.slice(-want) : candleBars;
    if (!win.length) { box.innerHTML = ''; return; }
    const first = win[0], last = win[win.length - 1];
    const hi = Math.max(...win.map(b => b.high)), lo = Math.min(...win.map(b => b.low));
    const chg = ((last.close - first.open) / first.open) * 100;
    const up = win.filter(b => b.close >= b.open).length;
    const avgRange = win.reduce((t, b) => t + (b.high - b.low) / b.close * 100, 0) / win.length;
    const stat = (label, value, cls = '') => `<div class="candle-stat"><div class="cs-label">${label}</div><div class="cs-value ${cls}">${value}</div></div>`;
    box.innerHTML = [
        stat('Last Close', `$${last.close.toFixed(2)}`),
        stat('Period Change', `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`, chg >= 0 ? 'up' : 'down'),
        stat('Period High', `$${hi.toFixed(2)}`),
        stat('Period Low', `$${lo.toFixed(2)}`),
        stat('Green / Red Days', `${up} / ${win.length - up}`),
        stat('Avg Daily Range', `${avgRange.toFixed(2)}%`)
    ].join('');
}
