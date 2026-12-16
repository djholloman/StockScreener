let indicesChartInstance = null;
let stockPriceChartInstance = null;
let dailyReturnsChartInstance = null;
let dividendYieldChartInstance = null;

// Active dynamic state
let watchlist = JSON.parse(localStorage.getItem('custom_watchlist_v4')) || [...DEFAULT_COMPANIES];
if (!Array.isArray(watchlist) || watchlist.length === 0) {
    watchlist = [...DEFAULT_COMPANIES];
}

let quotesStore = {};
let historyStore = {};
let dividendsStore = {};
let newsStore = [...DEMO_NEWS];
let indicesFullStore = {
    dates: [...FALLBACK_INDICES_10Y.dates],
    DOW: [...FALLBACK_INDICES_10Y.DOW],
    Nasdaq: [...FALLBACK_INDICES_10Y.Nasdaq],
    SP500: [...FALLBACK_INDICES_10Y.SP500],
    isReal: false,
    sourceMode: 'simulated', // 'hybrid' | 'twelvedata' | 'finnhub' | 'simulated'
    liveQuotes: null,
    rateLimitNotice: '',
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

document.addEventListener('DOMContentLoaded', () => {
    const savedFinnhub = localStorage.getItem('finnhub_api_key');
    const savedTwelve = localStorage.getItem('twelvedata_api_key');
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

        if (finnhubKey) localStorage.setItem('finnhub_api_key', finnhubKey);
        if (twelveKey) localStorage.setItem('twelvedata_api_key', twelveKey);

        await syncEntireWatchlist(finnhubKey, twelveKey);
    });

    // Reset Watchlist button
    document.getElementById('demoBtn').addEventListener('click', () => {
        watchlist = [...DEFAULT_COMPANIES];
        saveWatchlist();
        quotesStore = {};
        historyStore = {};
        dividendsStore = {};
        newsStore = [...DEMO_NEWS];
        indicesFullStore = {
            dates: [...FALLBACK_INDICES_10Y.dates],
            DOW: [...FALLBACK_INDICES_10Y.DOW],
            Nasdaq: [...FALLBACK_INDICES_10Y.Nasdaq],
            SP500: [...FALLBACK_INDICES_10Y.SP500],
            isReal: false,
            sourceMode: 'simulated',
            liveQuotes: null,
            rateLimitNotice: '',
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

        if ((twelveKey || finnhubKey) && (indicesFullStore.sourceMode === 'simulated' || (indicesFullStore.maxOutputsize || 0) < neededSize)) {
            setBanner(`Fetching ${TIMEFRAME_META[indicesTimeframe].label} market index data for DIA, QQQ, and SPY...`);
            await syncMajorMarketIndices(finnhubKey, twelveKey, indicesTimeframe, neededSize);
        }
        renderIndicesSection();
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
            const res = await fetch(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&token=${encodeURIComponent(finnhubKey)}`);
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
    setBanner(`Syncing Major Market Indices (DIA, QQQ, SPY) and all <strong>${watchlist.length}</strong> watchlist stocks...`);

    const symbols = watchlist.map(w => w.symbol);
    const maxNeededBars = Math.max(
        TIMEFRAME_META[priceTimeframe]?.outputsize || 252,
        TIMEFRAME_META[returnsTimeframe]?.outputsize || 252
    );

    // Priority 1: Sync Major Market Indices FIRST so Twelve Data's 8 req/min free tier is never starved
    const neededIdxBars = TIMEFRAME_META[indicesTimeframe]?.outputsize || 25;
    await syncMajorMarketIndices(finnhubKey, twelveKey, indicesTimeframe, neededIdxBars);
    renderIndicesSection();

    // Priority 2: Sync Watchlist Stocks
    await Promise.all(symbols.map(sym => syncSingleStock(sym, finnhubKey, twelveKey, maxNeededBars)));

    if (finnhubKey) {
        const badge = document.getElementById('lastUpdated');
        badge.textContent = `Live Quotes (${symbols.length} Stocks) • ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        badge.className = 'badge live';
    }

    updateHistorySourceBadges();
    updateIndicesSourceBadge();
    updateDividendSourceBadge();
    refreshAllUI();

    const activeSources = [
        finnhubKey ? 'Finnhub (Quotes, Index Quotes, News & Dividend Metrics)' : null,
        twelveKey ? 'Twelve Data (Daily OHLCV, Index History & Dividend History)' : null
    ].filter(Boolean).join(' + ');

    setBanner(`Synced indices and all <strong>${symbols.length}</strong> watchlist stocks via ${activeSources}.`, 'success');
}

async function syncSingleStock(symbol, finnhubKey, twelveKey, outputsize = 252) {
    const tasks = [];

    if (finnhubKey) {
        tasks.push(fetchFinnhubQuoteForSymbol(symbol, finnhubKey));
        tasks.push(fetchFinnhubNewsForSymbol(symbol, finnhubKey));
        tasks.push(fetchFinnhubDividendMetricForSymbol(symbol, finnhubKey));
    }

    if (twelveKey) {
        tasks.push(fetchTwelveDataHistoryForSymbol(symbol, twelveKey, outputsize));
        tasks.push(fetchTwelveDataDividendsForSymbol(symbol, twelveKey));
    }

    await Promise.all(tasks);
}

async function fetchFinnhubQuoteForSymbol(symbol, apiKey) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return null;
        const data = await res.json();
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
            return quoteObj;
        }
    } catch (err) {
        console.warn(`Finnhub quote error for ${symbol}:`, err);
    }
    return null;
}

async function fetchFinnhubNewsForSymbol(symbol, apiKey) {
    try {
        const today = new Date().toISOString().split('T')[0];
        const past = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
        const res = await fetch(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${past}&to=${today}&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const items = await res.json();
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
        }
    } catch (err) {
        console.warn(`Finnhub news error for ${symbol}:`, err);
    }
}

async function fetchFinnhubDividendMetricForSymbol(symbol, apiKey) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const payload = await res.json();
        const m = payload?.metric || {};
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
        }
    } catch (err) {
        console.warn(`Finnhub dividend metric error for ${symbol}:`, err);
    }
}

async function fetchTwelveDataDividendsForSymbol(symbol, apiKey) {
    try {
        const res = await fetch(`https://api.twelvedata.com/dividends?symbol=${encodeURIComponent(symbol)}&range=1y&apikey=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        const divs = data?.dividends;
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
        }
    } catch (err) {
        console.warn(`Twelve Data dividends error for ${symbol}:`, err);
    }
}

async function fetchTwelveDataHistoryForSymbol(symbol, apiKey, outputsize = 252) {
    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        if (!data || data.status === 'error' || !Array.isArray(data.values)) {
            console.warn(`Twelve Data warning for ${symbol}:`, data?.message || 'No values');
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
    } catch (err) {
        console.warn(`Twelve Data history error for ${symbol}:`, err);
    }
}

/* ==========================================================================
   MAJOR MARKET INDICES SYNC (FINNHUB + TWELVE DATA)
   ========================================================================== */

async function syncMajorMarketIndices(finnhubKey, twelveKey, timeframe = '1M', overrideSize = null) {
    const outputsize = overrideSize || TIMEFRAME_META[timeframe]?.outputsize || 25;
    const proxies = [
        { key: 'DOW', symbol: 'DIA', label: 'DOW (DIA)' },
        { key: 'Nasdaq', symbol: 'QQQ', label: 'Nasdaq (QQQ)' },
        { key: 'SP500', symbol: 'SPY', label: 'S&P 500 (SPY)' }
    ];

    // 1. Fetch live quotes from Finnhub if Finnhub key is provided
    let liveIndexQuotes = indicesFullStore.liveQuotes || null;
    if (finnhubKey) {
        const qResults = await Promise.all(
            proxies.map(p => fetchFinnhubQuoteForSymbol(p.symbol, finnhubKey))
        );
        if (qResults.every(q => q && q.current_price > 0)) {
            liveIndexQuotes = {
                DOW: qResults[0],
                Nasdaq: qResults[1],
                SP500: qResults[2]
            };
        }
    }

    // 2. Fetch historical daily bars from Twelve Data if Twelve Data key is provided
    let twelveSeries = null;
    let rateLimitNotice = '';
    if (twelveKey) {
        try {
            const responses = await Promise.all(
                proxies.map(p =>
                    fetch(`https://api.twelvedata.com/time_series?symbol=${p.symbol}&interval=1day&outputsize=${outputsize}&apikey=${encodeURIComponent(twelveKey)}`)
                        .then(r => r.json())
                        .catch(() => null)
                )
            );

            if (responses.every(r => r && Array.isArray(r.values) && r.values.length > 1)) {
                const minLen = Math.min(...responses.map(r => r.values.length));
                const aligned = responses.map(r => [...r.values].slice(0, minLen).reverse());
                const dates = aligned[0].map(v => v.datetime.split(' ')[0]);
                const closes = aligned.map(arr => arr.map(v => parseFloat(v.close)));

                // Update latest bar with live Finnhub price if available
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
            } else {
                const errObj = responses.find(r => r && r.message);
                if (errObj?.message) {
                    rateLimitNotice = errObj.message.includes('API credits')
                        ? 'Twelve Data 1-min credit limit reached'
                        : errObj.message;
                    console.warn('Twelve Data indices notice:', errObj.message);
                }
            }
        } catch (err) {
            console.warn('Twelve Data indices error:', err);
        }
    }

    // 3. Populate indicesFullStore with real data (never fall back to uncalibrated fake numbers if live quotes exist)
    if (twelveSeries) {
        indicesFullStore = {
            dates: twelveSeries.dates,
            DOW: twelveSeries.DOW,
            Nasdaq: twelveSeries.Nasdaq,
            SP500: twelveSeries.SP500,
            isReal: true,
            sourceMode: liveIndexQuotes ? 'hybrid' : 'twelvedata',
            liveQuotes: liveIndexQuotes,
            rateLimitNotice: '',
            maxOutputsize: outputsize
        };
    } else if (liveIndexQuotes) {
        // Real Finnhub Intraday/Session Series: Prev Close -> Open -> Low -> High -> Latest
        const lq = liveIndexQuotes;
        indicesFullStore = {
            dates: ['Prev Close', 'Open', 'Session Low', 'Session High', 'Latest'],
            DOW: [lq.DOW.previous_close_price, lq.DOW.day_open_price, lq.DOW.day_low, lq.DOW.day_high, lq.DOW.current_price],
            Nasdaq: [lq.Nasdaq.previous_close_price, lq.Nasdaq.day_open_price, lq.Nasdaq.day_low, lq.Nasdaq.day_high, lq.Nasdaq.current_price],
            SP500: [lq.SP500.previous_close_price, lq.SP500.day_open_price, lq.SP500.day_low, lq.SP500.day_high, lq.SP500.current_price],
            isReal: true,
            sourceMode: 'finnhub',
            liveQuotes: liveIndexQuotes,
            rateLimitNotice,
            maxOutputsize: 5
        };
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
        const extra = indicesFullStore.rateLimitNotice ? ` (${indicesFullStore.rateLimitNotice})` : '';
        badge.textContent = `Live Finnhub Session Data (DIA, QQQ, SPY)${extra}`;
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Simulated Placeholder • Connect Finnhub or Twelve Data Key for Live DIA/QQQ/SPY';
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
    renderIndicesSection();
    renderStockCharts(selectedTicker);
    renderSummaryTable();
    renderDividendSection();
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

function renderIndicesSection() {
    renderIndicesSummaryStrip();
    renderIndicesChart();
}

function renderIndicesSummaryStrip() {
    const strip = document.getElementById('indicesSummaryStrip');
    if (!strip) return;

    const lq = indicesFullStore.liveQuotes;
    const latestDow = lq ? lq.DOW.current_price : indicesFullStore.DOW[indicesFullStore.DOW.length - 1];
    const latestQqq = lq ? lq.Nasdaq.current_price : indicesFullStore.Nasdaq[indicesFullStore.Nasdaq.length - 1];
    const latestSpy = lq ? lq.SP500.current_price : indicesFullStore.SP500[indicesFullStore.SP500.length - 1];

    const getPct = (key, arr) => {
        if (lq && lq[key]) return Number(lq[key].percentage_change || 0);
        const last = arr[arr.length - 1] || 1;
        const prev = arr[arr.length - 2] || last;
        return ((last - prev) / prev) * 100;
    };

    const items = [
        { title: 'DOW Jones ETF', symbol: 'DIA', price: latestDow, pct: getPct('DOW', indicesFullStore.DOW), isLive: Boolean(lq || indicesFullStore.isReal) },
        { title: 'Nasdaq-100 ETF', symbol: 'QQQ', price: latestQqq, pct: getPct('Nasdaq', indicesFullStore.Nasdaq), isLive: Boolean(lq || indicesFullStore.isReal) },
        { title: 'S&P 500 ETF', symbol: 'SPY', price: latestSpy, pct: getPct('SP500', indicesFullStore.SP500), isLive: Boolean(lq || indicesFullStore.isReal) }
    ];

    strip.innerHTML = items.map(item => {
        const isUp = item.pct >= 0;
        return `
            <div class="index-pill-card">
                <div class="index-pill-left">
                    <span class="index-pill-name">${item.title} (${item.symbol}) ${item.isLive ? '<span class="live-dot"></span>' : ''}</span>
                    <span class="index-pill-sub">${item.isLive ? 'Live Market Quote' : 'Placeholder Snapshot'}</span>
                </div>
                <div class="index-pill-right">
                    <span class="index-pill-price">$${Number(item.price).toFixed(2)}</span>
                    <span class="quote-change ${isUp ? 'up' : 'down'}">${isUp ? '+' : ''}${item.pct.toFixed(2)}%</span>
                </div>
            </div>
        `;
    }).join('');
}

function renderIndicesChart() {
    const tfLabel = TIMEFRAME_META[indicesTimeframe]?.label || indicesTimeframe;
    const sectionTitle = document.getElementById('indicesSectionTitle');
    if (sectionTitle) {
        const modeSuffix = indicesFullStore.sourceMode === 'finnhub' ? 'Current Session' : `${tfLabel} Trend`;
        sectionTitle.textContent = `2. Major Market Indices (${modeSuffix})`;
    }

    let slicedIndices;
    if (indicesFullStore.sourceMode === 'finnhub' || (indicesTimeframe === '1D' && indicesFullStore.liveQuotes)) {
        const lq = indicesFullStore.liveQuotes;
        const toPctSeries = (q) => {
            const base = q.previous_close_price || q.day_open_price || q.current_price;
            const pts = [base, q.day_open_price, q.day_low, q.day_high, q.current_price];
            return pts.map(p => Number((((p - base) / base) * 100).toFixed(2)));
        };
        slicedIndices = {
            dates: ['Prev Close', 'Open', 'Session Low', 'Session High', 'Latest'],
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
                    ticks: { maxTicksLimit: 10, color: '#64748b' },
                    grid: { display: false }
                },
                y: {
                    ticks: {
                        color: '#64748b',
                        callback: (val) => `${val > 0 ? '+' : ''}${val}%`
                    },
                    grid: { color: '#f1f5f9' }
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
                x: { ticks: { maxTicksLimit: 8, color: '#64748b' }, grid: { display: false } },
                y: {
                    ticks: {
                        color: '#64748b',
                        callback: (val) => `$${val}`
                    },
                    grid: { color: '#f1f5f9' }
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
                x: { ticks: { maxTicksLimit: 8, color: '#64748b' }, grid: { display: false } },
                y: {
                    ticks: {
                        color: '#64748b',
                        callback: (val) => `${val}%`
                    },
                    grid: { color: '#f1f5f9' }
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
                x: { grid: { display: false }, ticks: { color: '#475569', font: { weight: '600' } } },
                y: {
                    beginAtZero: true,
                    grid: { color: '#f1f5f9' },
                    ticks: {
                        color: '#64748b',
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

    if (filtered.length === 0) {
        grid.innerHTML = `<div class="card"><p style="color:#64748b;">No cached news articles for <strong>${filterTicker}</strong> yet. Enter your Finnhub API key and click <strong>Sync All Watchlist Stocks</strong> to fetch live articles.</p></div>`;
        return;
    }

    filtered.forEach(article => {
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
            </div>
            <div class="news-footer">
                Published: ${article.published_at_cdt}
            </div>
        `;
        grid.appendChild(card);
    });
}
