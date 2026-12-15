let watchlist = [...DEFAULT_COMPANIES];
let quotesStore = { ...DEMO_QUOTES_MAP };
let dividendsStore = { ...DEMO_DIVIDENDS_MAP };
let seriesCache = {};
let indicesSeries = { ...FALLBACK_INDICES_30D };
let allNews = [...DEMO_NEWS];
let searchTimer = null;
let isSyncing = false;

let priceTimeframe = '1Y';
let returnsTimeframe = '1Y';
let dividendFilter = 'ALL';

let indicesChartInstance = null;
let stockPriceChartInstance = null;
let dailyReturnsChartInstance = null;
let dividendYieldChartInstance = null;

const CHART_COLORS = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1', '#14b8a6'
];

const SERIES_STORAGE_KEY = 'stock_dashboard_real_series_v3';
const QUOTES_STORAGE_KEY = 'stock_dashboard_live_quotes_v3';
const DIVIDENDS_STORAGE_KEY = 'stock_dashboard_dividends_v3';
const WATCHLIST_STORAGE_KEY = 'stock_dashboard_watchlist_v3';

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatShortDate(isoDate, includeYear = true) {
    if (!isoDate || isoDate === '—') return isoDate || '';
    const parts = isoDate.split('-');
    if (parts.length < 3) return isoDate;
    const [y, m, d] = parts;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mon = months[parseInt(m, 10) - 1] || m;
    return includeYear ? `${mon} ${parseInt(d, 10)}, '${y.slice(2)}` : `${mon} ${parseInt(d, 10)}`;
}

function getFinnhubKey() {
    return document.getElementById('finnhubKey').value.trim() || localStorage.getItem('finnhub_api_key') || '';
}

function getTwelveDataKey() {
    return document.getElementById('twelveDataKey').value.trim() || localStorage.getItem('twelvedata_api_key') || '';
}

function getRequiredOutputsize() {
    const pSize = TIMEFRAME_META[priceTimeframe]?.outputsize || 252;
    const rSize = TIMEFRAME_META[returnsTimeframe]?.outputsize || 252;
    return Math.max(252, pSize, rSize);
}

function persistCacheToStorage() {
    try {
        const realOnly = {};
        for (const [sym, val] of Object.entries(seriesCache)) {
            if (val && val.isReal) {
                realOnly[sym] = val;
            }
        }
        localStorage.setItem(SERIES_STORAGE_KEY, JSON.stringify({
            savedAt: Date.now(),
            series: realOnly
        }));
        localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(quotesStore));
        localStorage.setItem(DIVIDENDS_STORAGE_KEY, JSON.stringify(dividendsStore));
        localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch (e) {
        console.warn('Could not persist cache to localStorage:', e);
    }
}

function loadCacheFromStorage() {
    try {
        const savedWatchlist = JSON.parse(localStorage.getItem(WATCHLIST_STORAGE_KEY) || 'null');
        if (Array.isArray(savedWatchlist) && savedWatchlist.length > 0) {
            watchlist = savedWatchlist;
        }

        const savedQuotes = JSON.parse(localStorage.getItem(QUOTES_STORAGE_KEY) || 'null');
        if (savedQuotes && typeof savedQuotes === 'object') {
            quotesStore = { ...DEMO_QUOTES_MAP, ...savedQuotes };
        }

        const savedDividends = JSON.parse(localStorage.getItem(DIVIDENDS_STORAGE_KEY) || 'null');
        if (savedDividends && typeof savedDividends === 'object') {
            dividendsStore = { ...DEMO_DIVIDENDS_MAP, ...savedDividends };
        }

        const savedSeriesPayload = JSON.parse(localStorage.getItem(SERIES_STORAGE_KEY) || 'null');
        if (savedSeriesPayload && savedSeriesPayload.series) {
            const ageHours = (Date.now() - (savedSeriesPayload.savedAt || 0)) / 3600000;
            if (ageHours < 6) {
                Object.assign(seriesCache, savedSeriesPayload.series);
            }
        }
    } catch (e) {
        console.warn('Error loading cache:', e);
    }
}

function ensureSeries(symbol) {
    if (seriesCache[symbol] && seriesCache[symbol].isReal) {
        return seriesCache[symbol];
    }
    const q = quotesStore[symbol];
    const currentPrice = q ? Number(q.current_price) : null;
    if (!seriesCache[symbol] || (currentPrice && seriesCache[symbol].lastPrice !== currentPrice)) {
        const built = buildPlaceholderSeriesForSymbol(symbol, currentPrice);
        seriesCache[symbol] = { ...built, lastPrice: currentPrice, maxOutputsize: FALLBACK_DATES_10Y.length };
    }
    return seriesCache[symbol];
}

function ensureDividendProfile(symbol) {
    if (dividendsStore[symbol]) {
        return dividendsStore[symbol];
    }
    const profile = {
        symbol,
        paysDividend: false,
        annualDividend: 0,
        frequency: 'None',
        exDivDate: '—',
        payDate: '—',
        payoutRatio: 0,
        cagr5Y: null,
        isLive: false
    };
    dividendsStore[symbol] = profile;
    return profile;
}

function getComputedDividendRow(comp) {
    const sym = comp.symbol;
    const div = ensureDividendProfile(sym);
    const q = quotesStore[sym];
    const price = q && Number(q.current_price) > 0 ? Number(q.current_price) : 0;
    const annualDiv = Number(div.annualDividend || 0);
    const pays = Boolean(div.paysDividend && annualDiv > 0);
    const yieldPct = (pays && price > 0) ? (annualDiv / price) * 100 : 0;

    return {
        symbol: sym,
        name: q?.name || comp.name || sym,
        price,
        paysDividend: pays,
        annualDividend: annualDiv,
        yieldPct,
        frequency: pays ? (div.frequency || 'Quarterly') : 'None',
        exDivDate: pays ? (div.exDivDate || '—') : '—',
        payDate: pays ? (div.payDate || '—') : '—',
        payoutRatio: div.payoutRatio,
        cagr5Y: div.cagr5Y,
        isLive: Boolean(div.isLive)
    };
}

function getSlicedSeries(symbol, timeframe) {
    const full = ensureSeries(symbol);
    return sliceSeriesByTimeframe(full, timeframe, quotesStore[symbol] || null);
}

document.addEventListener('DOMContentLoaded', async () => {
    const savedFh = localStorage.getItem('finnhub_api_key');
    const savedTd = localStorage.getItem('twelvedata_api_key');
    if (savedFh) document.getElementById('finnhubKey').value = savedFh;
    if (savedTd) document.getElementById('twelveDataKey').value = savedTd;

    loadCacheFromStorage();
    watchlist.forEach(c => {
        ensureSeries(c.symbol);
        ensureDividendProfile(c.symbol);
    });
    renderIndicesChart();
    refreshAllUI('ALL');

    if (savedFh || savedTd) {
        await syncAllDataSources(savedFh || '', savedTd || '', false);
    }

    // Sync All Watchlist Stocks button
    document.getElementById('saveKeyBtn').addEventListener('click', async () => {
        const fhKey = document.getElementById('finnhubKey').value.trim();
        const tdKey = document.getElementById('twelveDataKey').value.trim();

        if (!fhKey && !tdKey) {
            alert('Enter at least one API key: a Finnhub API key (for search/quotes/news/metrics) and/or a Twelve Data API key (for daily OHLCV & dividend history).');
            return;
        }
        if (fhKey) localStorage.setItem('finnhub_api_key', fhKey);
        if (tdKey) localStorage.setItem('twelvedata_api_key', tdKey);

        await syncAllDataSources(fhKey, tdKey, true);
    });

    // Reset Watchlist button
    document.getElementById('demoBtn').addEventListener('click', async () => {
        if (isSyncing) return;
        watchlist = [...DEFAULT_COMPANIES];
        localStorage.removeItem(WATCHLIST_STORAGE_KEY);
        const fhKey = getFinnhubKey();
        const tdKey = getTwelveDataKey();

        if (fhKey || tdKey) {
            await syncAllDataSources(fhKey, tdKey, false);
        } else {
            quotesStore = { ...DEMO_QUOTES_MAP };
            dividendsStore = { ...DEMO_DIVIDENDS_MAP };
            seriesCache = {};
            indicesSeries = { ...FALLBACK_INDICES_30D };
            allNews = [...DEMO_NEWS];
            watchlist.forEach(c => {
                ensureSeries(c.symbol);
                ensureDividendProfile(c.symbol);
            });
            document.getElementById('lastUpdated').textContent = 'Snapshot Demo Data';
            updateBanner('Reset to default watchlist with snapshot demo data.', false);
            renderIndicesChart();
            refreshAllUI('ALL');
        }
    });

    // Search Input
    const searchInput = document.getElementById('stockSearchInput');
    const dropdown = document.getElementById('searchDropdown');

    searchInput.addEventListener('input', () => {
        const query = searchInput.value.trim();
        clearTimeout(searchTimer);

        if (!query) {
            dropdown.classList.add('hidden');
            dropdown.innerHTML = '';
            return;
        }

        searchTimer = setTimeout(async () => {
            await performSymbolSearch(query);
        }, 250);
    });

    searchInput.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            await addStockFromInput();
        } else if (e.key === 'Escape') {
            dropdown.classList.add('hidden');
        }
    });

    document.getElementById('addCustomTickerBtn').addEventListener('click', async () => {
        await addStockFromInput();
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-input-wrap')) {
            dropdown.classList.add('hidden');
        }
    });

    // Ticker Inspector dropdown
    document.getElementById('tickerSelect').addEventListener('change', async (e) => {
        const val = e.target.value;
        const tdKey = getTwelveDataKey();
        const neededSize = getRequiredOutputsize();
        if (val !== 'ALL' && tdKey && (!seriesCache[val]?.isReal || (seriesCache[val]?.maxOutputsize || 0) < neededSize)) {
            updateBanner(`Fetching daily OHLCV history (${TIMEFRAME_META[priceTimeframe]?.label || '1 Year'}) for ${val}...`, true);
            await fetchTwelveDataTimeSeries(val, tdKey, null, neededSize);
            persistCacheToStorage();
            updateBanner(`Loaded daily OHLCV history for ${val}.`, true);
        }
        renderStockPriceChart(val);
        renderDailyReturnsChart(val === 'ALL' ? (watchlist[0]?.symbol || 'AAPL') : val);
        renderWatchlistChips(val);
        renderSummaryTable();
    });

    // Timeframe dropdowns
    document.getElementById('priceRangeSelect').addEventListener('change', async (e) => {
        priceTimeframe = e.target.value;
        await handleTimeframeChange('price');
    });

    document.getElementById('returnsRangeSelect').addEventListener('change', async (e) => {
        returnsTimeframe = e.target.value;
        await handleTimeframeChange('returns');
    });

    // Dividends controls
    document.getElementById('dividendFilterSelect').addEventListener('change', (e) => {
        dividendFilter = e.target.value;
        renderDividendsSection();
    });

    document.getElementById('calcTickerSelect').addEventListener('change', () => {
        renderDividendCalculator();
    });

    document.getElementById('calcInvestAmount').addEventListener('input', () => {
        renderDividendCalculator();
    });

    // News filter dropdown
    document.getElementById('newsFilter').addEventListener('change', () => {
        renderFilteredNews();
    });
});

async function handleTimeframeChange(sourceSection) {
    const selectedTicker = document.getElementById('tickerSelect').value || 'ALL';
    const tdKey = getTwelveDataKey();
    const neededSize = getRequiredOutputsize();

    if (tdKey && neededSize > 260 && selectedTicker !== 'ALL') {
        const cached = seriesCache[selectedTicker];
        if (!cached?.isReal || (cached.maxOutputsize || 0) < neededSize) {
            const tfLabel = sourceSection === 'price'
                ? TIMEFRAME_META[priceTimeframe]?.label
                : TIMEFRAME_META[returnsTimeframe]?.label;
            updateBanner(`Fetching ${tfLabel} daily OHLCV history for ${selectedTicker} from Twelve Data...`, true);
            await fetchTwelveDataTimeSeries(selectedTicker, tdKey, null, neededSize);
            persistCacheToStorage();
            updateBanner(`Updated ${selectedTicker} to ${tfLabel} daily history.`, true);
        }
    }

    renderStockPriceChart(selectedTicker);
    renderDailyReturnsChart(selectedTicker === 'ALL' ? (watchlist[0]?.symbol || 'AAPL') : selectedTicker);
    renderSummaryTable();
}

function updateBanner(msg, isLive) {
    const banner = document.getElementById('statusBanner');
    banner.innerHTML = msg;
    if (isLive) {
        banner.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
        banner.style.borderColor = 'rgba(16, 185, 129, 0.3)';
        banner.style.color = '#6ee7b7';
    } else {
        banner.style.backgroundColor = 'rgba(59, 130, 246, 0.15)';
        banner.style.borderColor = 'rgba(59, 130, 246, 0.3)';
        banner.style.color = '#93c5fd';
    }
}

async function performSymbolSearch(query) {
    const dropdown = document.getElementById('searchDropdown');
    const fhKey = getFinnhubKey();
    const tdKey = getTwelveDataKey();
    const upperQ = query.toUpperCase();

    const localMatches = Object.values(quotesStore)
        .filter(q => q.symbol.includes(upperQ) || q.name.toUpperCase().includes(upperQ))
        .slice(0, 5)
        .map(q => ({
            symbol: q.symbol,
            description: q.name,
            type: 'Watchlist / Cached'
        }));

    if (!fhKey && !tdKey) {
        dropdown.innerHTML = '';
        if (localMatches.length > 0) {
            renderDropdownItems(localMatches);
        } else {
            dropdown.innerHTML = `<div class="dropdown-status">Enter a Finnhub or Twelve Data API key above for live symbol search, or click <strong>+ Add & Sync Ticker</strong> to add <strong>${escapeHtml(upperQ)}</strong> directly.</div>`;
        }
        dropdown.classList.remove('hidden');
        return;
    }

    dropdown.innerHTML = `<div class="dropdown-status">Searching symbols for "${escapeHtml(query)}"...</div>`;
    dropdown.classList.remove('hidden');

    try {
        let results = [];
        if (fhKey) {
            const res = await fetch(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&token=${encodeURIComponent(fhKey)}`);
            if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`);
            const data = await res.json();
            results = (data.result || [])
                .filter(item => item.symbol && !item.symbol.includes(':'))
                .slice(0, 8)
                .map(item => ({
                    symbol: item.symbol,
                    description: item.description || item.symbol,
                    type: item.type || 'Equity'
                }));
        } else if (tdKey) {
            const res = await fetch(`https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(query)}&outputsize=8&apikey=${encodeURIComponent(tdKey)}`);
            if (!res.ok) throw new Error(`Twelve Data HTTP ${res.status}`);
            const data = await res.json();
            results = (data.data || [])
                .filter(item => item.country === 'United States' || item.exchange === 'NASDAQ' || item.exchange === 'NYSE')
                .slice(0, 8)
                .map(item => ({
                    symbol: item.symbol,
                    description: item.instrument_name || item.symbol,
                    type: item.instrument_type || 'Stock'
                }));
        }

        if (results.length === 0) {
            dropdown.innerHTML = `<div class="dropdown-status">No matches found. Click <strong>+ Add & Sync Ticker</strong> to add <strong>${escapeHtml(upperQ)}</strong> directly.</div>`;
        } else {
            renderDropdownItems(results);
        }
    } catch (err) {
        dropdown.innerHTML = `<div class="dropdown-status">Search error (${escapeHtml(err.message)}). Click <strong>+ Add & Sync Ticker</strong> to add <strong>${escapeHtml(upperQ)}</strong> directly.</div>`;
    }
}

function renderDropdownItems(items) {
    const dropdown = document.getElementById('searchDropdown');
    dropdown.innerHTML = items.map(item => `
        <div class="dropdown-item" data-symbol="${escapeHtml(item.symbol)}" data-name="${escapeHtml(item.description)}">
            <div>
                <span class="dropdown-symbol">${escapeHtml(item.symbol)}</span>
                <span class="dropdown-desc">${escapeHtml(item.description)}</span>
            </div>
            <span class="dropdown-type">${escapeHtml(item.type)}</span>
        </div>
    `).join('');

    dropdown.querySelectorAll('.dropdown-item').forEach(el => {
        el.addEventListener('click', async () => {
            const sym = el.getAttribute('data-symbol');
            const desc = el.getAttribute('data-name');
            document.getElementById('stockSearchInput').value = sym;
            dropdown.classList.add('hidden');
            await addOrSelectTicker(sym, desc);
        });
    });
}

async function addStockFromInput() {
    const input = document.getElementById('stockSearchInput');
    const raw = input.value.trim().toUpperCase();
    if (!raw) {
        input.focus();
        return;
    }
    const symbol = raw.split(/\s+-\s+|\s+/)[0].replace(/[^A-Z0-9.-]/g, '');
    if (!symbol) return;

    document.getElementById('searchDropdown').classList.add('hidden');
    await addOrSelectTicker(symbol, symbol);
    input.value = '';
}

async function addOrSelectTicker(symbol, displayName) {
    const existing = watchlist.find(c => c.symbol === symbol);
    if (!existing) {
        watchlist.unshift({ symbol, name: displayName || symbol });
    }

    const fhKey = getFinnhubKey();
    const tdKey = getTwelveDataKey();
    const neededSize = getRequiredOutputsize();

    if (fhKey || tdKey) {
        updateBanner(`Syncing live quote, news, OHLCV history, and dividend metrics for ${symbol}...`, true);
        const tasks = [];
        if (fhKey) {
            tasks.push(fetchQuoteForSymbol(symbol, fhKey, displayName));
            tasks.push(fetchNewsForSymbol(symbol, fhKey));
            tasks.push(fetchFinnhubDividendMetrics(symbol, fhKey));
        }
        if (tdKey) {
            tasks.push(fetchTwelveDataTimeSeries(symbol, tdKey, displayName, neededSize));
            if (!fhKey) {
                tasks.push(fetchTwelveDataDividends(symbol, tdKey));
            }
        }
        await Promise.all(tasks);
        persistCacheToStorage();
        const realCount = watchlist.filter(c => seriesCache[c.symbol]?.isReal).length;
        updateBanner(`Synced ${symbol} (${realCount}/${watchlist.length} watchlist stocks using real daily OHLCV data).`, true);
    } else if (!quotesStore[symbol]) {
        const seedPrice = Number((50 + (hashSymbol(symbol) % 300) + 0.42).toFixed(2));
        const seedChange = Number((((hashSymbol(symbol + 'c') % 800) - 380) / 100).toFixed(2));
        const prevClose = Number((seedPrice - seedChange).toFixed(2));
        const pct = Number(((seedChange / prevClose) * 100).toFixed(2));
        quotesStore[symbol] = {
            name: displayName || symbol,
            symbol,
            current_price: seedPrice,
            change: seedChange,
            percentage_change: pct,
            day_high: Number((seedPrice * 1.018).toFixed(2)),
            day_low: Number((seedPrice * 0.982).toFixed(2)),
            day_open_price: Number((prevClose * 1.004).toFixed(2)),
            previous_close_price: prevClose,
            isLive: false
        };
    }

    ensureSeries(symbol);
    ensureDividendProfile(symbol);
    persistCacheToStorage();
    refreshAllUI(symbol);
}

function removeTickerFromWatchlist(symbol) {
    if (watchlist.length <= 1) {
        alert('Keep at least one stock in your watchlist.');
        return;
    }
    watchlist = watchlist.filter(c => c.symbol !== symbol);
    persistCacheToStorage();
    const currentSelect = document.getElementById('tickerSelect').value;
    const nextSelected = currentSelect === symbol ? 'ALL' : currentSelect;
    refreshAllUI(nextSelected);
}

async function fetchFinnhubDividendMetrics(symbol, apiKey) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        const m = data.metric || {};
        const annualDiv = Number(m.dividendPerShareAnnual || m.dividendsPerShareTTM || 0);
        const existing = ensureDividendProfile(symbol);

        if (annualDiv > 0) {
            dividendsStore[symbol] = {
                ...existing,
                symbol,
                paysDividend: true,
                annualDividend: Number(annualDiv.toFixed(4)),
                frequency: existing.frequency && existing.frequency !== 'None' ? existing.frequency : 'Quarterly',
                payoutRatio: typeof m.payoutRatioAnnual === 'number' ? Number(m.payoutRatioAnnual.toFixed(1)) : existing.payoutRatio,
                cagr5Y: typeof m.dividendGrowthRate5Y === 'number' ? Number(m.dividendGrowthRate5Y.toFixed(1)) : existing.cagr5Y,
                isLive: true
            };
        } else if (Object.keys(m).length > 0) {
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
        console.warn(`Finnhub dividend metrics fetch failed for ${symbol}:`, err);
    }
}

async function fetchTwelveDataDividends(symbol, apiKey) {
    try {
        const res = await fetch(`https://api.twelvedata.com/dividends?symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        const divs = Array.isArray(data.dividends) ? data.dividends : [];
        const existing = ensureDividendProfile(symbol);

        if (divs.length > 0) {
            const latest = divs[0];
            const oneYearAgo = new Date(Date.now() - 370 * 86400000).toISOString().split('T')[0];
            const trailing = divs.filter(d => d.ex_date >= oneYearAgo);
            const annualSum = trailing.length > 0
                ? trailing.reduce((acc, d) => acc + parseFloat(d.amount || 0), 0)
                : parseFloat(latest.amount || 0) * 4;

            let freq = 'Quarterly';
            if (trailing.length >= 11) freq = 'Monthly';
            else if (trailing.length === 2) freq = 'Semi-Annual';
            else if (trailing.length === 1) freq = 'Annual';

            dividendsStore[symbol] = {
                ...existing,
                symbol,
                paysDividend: annualSum > 0,
                annualDividend: Number(annualSum.toFixed(4)),
                frequency: freq,
                exDivDate: latest.ex_date || existing.exDivDate,
                payDate: latest.payment_date || existing.payDate,
                isLive: true
            };
        }
    } catch (err) {
        console.warn(`Twelve Data dividends fetch failed for ${symbol}:`, err);
    }
}

async function fetchTwelveDataTimeSeries(symbol, apiKey, fallbackName = null, outputsize = 252) {
    try {
        const safeSize = Math.min(5000, Math.max(252, outputsize));
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${safeSize}&apikey=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 2) {
            return {
                ok: false,
                rateLimited: (data.code === 429 || String(data.message || '').toLowerCase().includes('credits')),
                message: data.message || 'No values'
            };
        }

        const chronological = [...data.values].reverse();
        const dates = chronological.map(bar => bar.datetime.split(' ')[0]);
        const prices = chronological.map(bar => Number(parseFloat(bar.close).toFixed(2)));
        const ohlcv = chronological.map(bar => ({
            date: bar.datetime.split(' ')[0],
            open: parseFloat(bar.open),
            high: parseFloat(bar.high),
            low: parseFloat(bar.low),
            close: parseFloat(bar.close),
            volume: parseInt(bar.volume || '0', 10)
        }));

        const dailyReturns = prices.map((close, idx) => {
            if (idx === 0) return 0;
            const prev = prices[idx - 1];
            return prev > 0 ? Number((((close - prev) / prev) * 100).toFixed(2)) : 0;
        });

        const latestBar = ohlcv[ohlcv.length - 1];
        const prevBar = ohlcv[ohlcv.length - 2];

        if (!quotesStore[symbol] || !quotesStore[symbol].isLive) {
            const change = Number((latestBar.close - prevBar.close).toFixed(2));
            const pct = prevBar.close > 0 ? Number(((change / prevBar.close) * 100).toFixed(2)) : 0;
            quotesStore[symbol] = {
                name: (fallbackName && fallbackName !== symbol) ? fallbackName : (quotesStore[symbol]?.name || symbol),
                symbol,
                current_price: latestBar.close,
                change,
                percentage_change: pct,
                day_high: latestBar.high,
                day_low: latestBar.low,
                day_open_price: latestBar.open,
                previous_close_price: prevBar.close,
                isLive: true
            };
            document.getElementById('lastUpdated').textContent = `Twelve Data EOD • ${latestBar.date}`;
        }

        seriesCache[symbol] = {
            dates,
            prices,
            dailyReturns,
            ohlcv,
            stats: computeStatsFromReturns(symbol, dailyReturns),
            isReal: true,
            sourceLabel: 'Twelve Data OHLCV',
            lastPrice: latestBar.close,
            maxOutputsize: prices.length
        };

        return { ok: true, rateLimited: false };
    } catch (err) {
        console.warn(`Twelve Data fetch failed for ${symbol}:`, err);
        return { ok: false, rateLimited: false, message: err.message };
    }
}

async function fetchTwelveDataIndices(apiKey) {
    const proxies = [
        { key: 'DOW', symbol: 'DIA' },
        { key: 'Nasdaq', symbol: 'QQQ' },
        { key: 'SP500', symbol: 'SPY' }
    ];
    try {
        const responses = [];
        for (const p of proxies) {
            const res = await fetch(`https://api.twelvedata.com/time_series?symbol=${p.symbol}&interval=1day&outputsize=22&apikey=${encodeURIComponent(apiKey)}`);
            const data = await res.json();
            if (data.code === 429 || String(data.message || '').toLowerCase().includes('credits')) {
                await sleep(61000);
                const retryRes = await fetch(`https://api.twelvedata.com/time_series?symbol=${p.symbol}&interval=1day&outputsize=22&apikey=${encodeURIComponent(apiKey)}`);
                const retryData = await retryRes.json();
                if (Array.isArray(retryData.values) && retryData.values.length >= 2) {
                    const bars = [...retryData.values].reverse();
                    const base = parseFloat(bars[0].close);
                    responses.push({
                        key: p.key,
                        dates: bars.map(b => b.datetime.split(' ')[0]),
                        pctSeries: bars.map(b => Number((((parseFloat(b.close) - base) / base) * 100).toFixed(2)))
                    });
                }
            } else if (Array.isArray(data.values) && data.values.length >= 2) {
                const bars = [...data.values].reverse();
                const base = parseFloat(bars[0].close);
                responses.push({
                    key: p.key,
                    dates: bars.map(b => b.datetime.split(' ')[0]),
                    pctSeries: bars.map(b => Number((((parseFloat(b.close) - base) / base) * 100).toFixed(2)))
                });
            }
        }

        if (responses.length === 3) {
            indicesSeries = {
                dates: responses[0].dates,
                DOW: responses.find(v => v.key === 'DOW').pctSeries,
                Nasdaq: responses.find(v => v.key === 'Nasdaq').pctSeries,
                SP500: responses.find(v => v.key === 'SP500').pctSeries,
                isReal: true
            };
            renderIndicesChart();
        }
    } catch (err) {
        console.warn('Indices fetch failed:', err);
    }
}

async function fetchQuoteForSymbol(symbol, apiKey, fallbackName) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data && typeof data.c === 'number' && data.c > 0) {
            const existingName = quotesStore[symbol]?.name;
            quotesStore[symbol] = {
                name: (fallbackName && fallbackName !== symbol) ? fallbackName : (existingName || symbol),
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
            document.getElementById('lastUpdated').textContent = `Live Sync • ${new Date().toLocaleTimeString()}`;
        }
    } catch (err) {
        console.warn(`Quote fetch failed for ${symbol}:`, err);
    }
}

async function fetchNewsForSymbol(symbol, apiKey) {
    try {
        const toDate = new Date().toISOString().split('T')[0];
        const fromDate = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
        const res = await fetch(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${fromDate}&to=${toDate}&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return;
        const articles = await res.json();
        const formatted = (articles || []).slice(0, 3).map(art => ({
            company_ticker: symbol,
            title: art.headline || 'No headline available',
            link: art.url || '#',
            summary: art.summary || 'No summary available.',
            source: art.source || 'Finnhub',
            published_at_cdt: art.datetime
                ? new Date(art.datetime * 1000).toLocaleString('en-US', { timeZone: 'America/Chicago' }) + ' CDT'
                : 'Recent'
        }));
        if (formatted.length > 0) {
            allNews = [
                ...formatted,
                ...allNews.filter(n => n.company_ticker !== symbol)
            ];
        }
    } catch (err) {
        console.warn(`News fetch failed for ${symbol}:`, err);
    }
}

async function syncAllDataSources(fhKey, tdKey, forceRefresh = false) {
    if (isSyncing) return;
    isSyncing = true;
    const syncBtn = document.getElementById('saveKeyBtn');
    syncBtn.disabled = true;
    syncBtn.textContent = 'Syncing All...';

    try {
        if (fhKey) {
            updateBanner(`Syncing live quotes, news, and dividend metrics for all ${watchlist.length} watchlist stocks via Finnhub...`, true);
            await Promise.all(
                watchlist.map(comp => Promise.all([
                    fetchQuoteForSymbol(comp.symbol, fhKey, comp.name),
                    fetchNewsForSymbol(comp.symbol, fhKey),
                    fetchFinnhubDividendMetrics(comp.symbol, fhKey)
                ]))
            );
            refreshAllUI(document.getElementById('tickerSelect').value || 'ALL');
        }

        if (tdKey) {
            const neededSize = getRequiredOutputsize();
            const targets = forceRefresh
                ? [...watchlist]
                : watchlist.filter(comp => !seriesCache[comp.symbol]?.isReal || (seriesCache[comp.symbol]?.maxOutputsize || 0) < neededSize);

            let completed = watchlist.length - targets.length;

            for (let i = 0; i < targets.length; i++) {
                const comp = targets[i];
                updateBanner(
                    `Syncing daily OHLCV candles (${completed}/${watchlist.length} done) — fetching <strong>${comp.symbol}</strong>...`,
                    true
                );

                let result = await fetchTwelveDataTimeSeries(comp.symbol, tdKey, comp.name, neededSize);

                if (!result.ok && result.rateLimited) {
                    for (let sec = 60; sec > 0; sec--) {
                        updateBanner(
                            `Twelve Data free tier rate limit (8 req/min) reached after ${completed}/${watchlist.length} stocks — resuming <strong>${comp.symbol}</strong> in ${sec}s...`,
                            true
                        );
                        await sleep(1000);
                    }
                    result = await fetchTwelveDataTimeSeries(comp.symbol, tdKey, comp.name, neededSize);
                }

                if (result.ok) {
                    completed++;
                    persistCacheToStorage();
                    refreshAllUI(document.getElementById('tickerSelect').value || 'ALL');
                }
            }

            if (!indicesSeries.isReal || forceRefresh) {
                updateBanner(`Syncing 30-day market index ETFs (DIA, QQQ, SPY)...`, true);
                await fetchTwelveDataIndices(tdKey);
            }
        }

        watchlist.forEach(comp => {
            ensureSeries(comp.symbol);
            ensureDividendProfile(comp.symbol);
        });
        persistCacheToStorage();

        const realHistoryCount = watchlist.filter(c => seriesCache[c.symbol]?.isReal).length;
        const liveQuoteCount = watchlist.filter(c => quotesStore[c.symbol]?.isLive).length;

        updateBanner(
            `All watchlist stocks synced! Live quotes: <strong>${liveQuoteCount}/${watchlist.length}</strong> • Real OHLCV series: <strong>${realHistoryCount}/${watchlist.length}</strong>.`,
            true
        );
        refreshAllUI(document.getElementById('tickerSelect').value || 'ALL');
    } finally {
        isSyncing = false;
        syncBtn.disabled = false;
        syncBtn.textContent = 'Sync All Watchlist Stocks';
    }
}

function refreshAllUI(selectedTicker = 'ALL') {
    watchlist.forEach(c => {
        ensureSeries(c.symbol);
        ensureDividendProfile(c.symbol);
    });
    document.getElementById('watchlistCount').textContent = `${watchlist.length} ${watchlist.length === 1 ? 'stock' : 'stocks'} in watchlist`;
    document.getElementById('priceRangeSelect').value = priceTimeframe;
    document.getElementById('returnsRangeSelect').value = returnsTimeframe;
    syncDropdowns(selectedTicker);
    renderWatchlistChips(selectedTicker);
    renderQuotes();
    renderStockPriceChart(selectedTicker);
    renderDailyReturnsChart(selectedTicker === 'ALL' ? (watchlist[0]?.symbol || 'AAPL') : selectedTicker);
    renderSummaryTable();
    renderDividendsSection();
    renderFilteredNews();
}

function syncDropdowns(selectedTicker = 'ALL') {
    const tickerSelect = document.getElementById('tickerSelect');
    const prevNewsFilter = document.getElementById('newsFilter').value || 'ALL';
    const newsFilter = document.getElementById('newsFilter');
    const calcTickerSelect = document.getElementById('calcTickerSelect');
    const prevCalcTicker = calcTickerSelect.value;

    tickerSelect.innerHTML = `
        <option value="ALL">All Watchlist Tickers (Normalized %)</option>
        ${watchlist.map(c => {
            const tag = seriesCache[c.symbol]?.isReal ? ' [Real OHLCV]' : ' [Placeholder]';
            return `<option value="${c.symbol}">${c.symbol} - ${escapeHtml(c.name)}${tag}</option>`;
        }).join('')}
    `;
    tickerSelect.value = (selectedTicker === 'ALL' || watchlist.some(c => c.symbol === selectedTicker))
        ? selectedTicker
        : 'ALL';

    calcTickerSelect.innerHTML = watchlist.map(c => {
        const row = getComputedDividendRow(c);
        const yieldTag = row.paysDividend ? ` (${row.yieldPct.toFixed(2)}% yield)` : ' (No dividend)';
        return `<option value="${c.symbol}">${c.symbol} - ${escapeHtml(c.name)}${yieldTag}</option>`;
    }).join('');
    if (prevCalcTicker && watchlist.some(c => c.symbol === prevCalcTicker)) {
        calcTickerSelect.value = prevCalcTicker;
    } else {
        const firstPayer = watchlist.find(c => getComputedDividendRow(c).paysDividend);
        calcTickerSelect.value = firstPayer ? firstPayer.symbol : (watchlist[0]?.symbol || 'AAPL');
    }

    newsFilter.innerHTML = `
        <option value="ALL">All Watchlist Companies</option>
        ${watchlist.map(c => `<option value="${c.symbol}">${c.symbol}</option>`).join('')}
    `;
    newsFilter.value = (prevNewsFilter === 'ALL' || watchlist.some(c => c.symbol === prevNewsFilter))
        ? prevNewsFilter
        : 'ALL';
}

function renderWatchlistChips(selectedTicker) {
    const container = document.getElementById('watchlistChips');
    container.innerHTML = watchlist.map(c => {
        const isSelected = selectedTicker === c.symbol;
        const isReal = seriesCache[c.symbol]?.isReal;
        return `
            <span class="chip ${isSelected ? 'selected' : ''} ${isReal ? 'real-data' : ''}" data-symbol="${c.symbol}" title="${isReal ? 'Real Twelve Data OHLCV loaded' : 'Placeholder series (sync Twelve Data key for real OHLCV)'}">
                <span class="chip-label">${c.symbol}${isReal ? ' ✓' : ''}</span>
                <button type="button" class="chip-remove" title="Remove ${c.symbol}" aria-label="Remove ${c.symbol}">×</button>
            </span>
        `;
    }).join('');

    container.querySelectorAll('.chip').forEach(chip => {
        const sym = chip.getAttribute('data-symbol');
        chip.querySelector('.chip-label').addEventListener('click', async () => {
            const tdKey = getTwelveDataKey();
            const neededSize = getRequiredOutputsize();
            if (tdKey && (!seriesCache[sym]?.isReal || (seriesCache[sym]?.maxOutputsize || 0) < neededSize)) {
                updateBanner(`Fetching daily OHLCV history for ${sym}...`, true);
                await fetchTwelveDataTimeSeries(sym, tdKey, null, neededSize);
                persistCacheToStorage();
                updateBanner(`Loaded daily OHLCV history for ${sym}.`, true);
            }
            document.getElementById('tickerSelect').value = sym;
            renderStockPriceChart(sym);
            renderDailyReturnsChart(sym);
            renderWatchlistChips(sym);
            renderSummaryTable();
        });
        chip.querySelector('.chip-remove').addEventListener('click', (e) => {
            e.stopPropagation();
            removeTickerFromWatchlist(sym);
        });
    });
}

function renderQuotes() {
    const grid = document.getElementById('quotesGrid');
    grid.innerHTML = watchlist.map(comp => {
        const q = quotesStore[comp.symbol] || {
            symbol: comp.symbol,
            name: comp.name,
            current_price: 100,
            change: 0,
            percentage_change: 0,
            day_high: 100,
            day_low: 100,
            previous_close_price: 100,
            isLive: false
        };
        const isPos = Number(q.change) >= 0;
        const sign = isPos ? '+' : '';
        return `
            <div class="quote-card ${q.isLive ? 'live-card' : ''}" data-symbol="${comp.symbol}" title="Click to inspect ${comp.symbol} charts">
                <div class="quote-top">
                    <span class="ticker-symbol">${q.symbol}</span>
                    <span class="company-name">${escapeHtml(q.name || comp.name)}</span>
                </div>
                <div class="quote-price">$${Number(q.current_price).toFixed(2)}</div>
                <div class="quote-change ${isPos ? 'positive' : 'negative'}">
                    ${sign}${Number(q.change).toFixed(2)} (${sign}${Number(q.percentage_change).toFixed(2)}%)
                </div>
                <div class="quote-meta">
                    <span>H: $${Number(q.day_high).toFixed(2)}</span>
                    <span>L: $${Number(q.day_low).toFixed(2)}</span>
                    <span>Prev: $${Number(q.previous_close_price).toFixed(2)}</span>
                </div>
            </div>
        `;
    }).join('');

    grid.querySelectorAll('.quote-card').forEach(card => {
        card.addEventListener('click', async () => {
            const sym = card.getAttribute('data-symbol');
            const tdKey = getTwelveDataKey();
            const neededSize = getRequiredOutputsize();
            if (tdKey && (!seriesCache[sym]?.isReal || (seriesCache[sym]?.maxOutputsize || 0) < neededSize)) {
                updateBanner(`Fetching daily OHLCV history for ${sym}...`, true);
                await fetchTwelveDataTimeSeries(sym, tdKey, null, neededSize);
                persistCacheToStorage();
                updateBanner(`Loaded daily OHLCV history for ${sym}.`, true);
            }
            document.getElementById('tickerSelect').value = sym;
            renderStockPriceChart(sym);
            renderDailyReturnsChart(sym);
            renderWatchlistChips(sym);
            renderSummaryTable();
            document.getElementById('historicalSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

function renderIndicesChart() {
    const ctx = document.getElementById('indicesChart').getContext('2d');
    const badge = document.getElementById('indicesDataBadge');
    if (indicesChartInstance) indicesChartInstance.destroy();

    if (indicesSeries.isReal) {
        badge.textContent = 'Real Twelve Data 30-Day ETF Proxies (DIA • QQQ • SPY) • Unsmoothed (tension: 0)';
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Simulated Placeholder • Connect Twelve Data Key for Real DIA/QQQ/SPY History';
        badge.className = 'badge warning';
    }

    indicesChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: indicesSeries.dates,
            datasets: [
                {
                    label: indicesSeries.isReal ? 'DOW Proxy (DIA) %' : 'DOW (^DJI) % [Placeholder]',
                    data: indicesSeries.DOW,
                    borderColor: '#3b82f6',
                    tension: 0,
                    borderWidth: 1.8,
                    pointRadius: 1,
                    pointHoverRadius: 4
                },
                {
                    label: indicesSeries.isReal ? 'Nasdaq Proxy (QQQ) %' : 'Nasdaq (^IXIC) % [Placeholder]',
                    data: indicesSeries.Nasdaq,
                    borderColor: '#10b981',
                    tension: 0,
                    borderWidth: 1.8,
                    pointRadius: 1,
                    pointHoverRadius: 4
                },
                {
                    label: indicesSeries.isReal ? 'S&P 500 Proxy (SPY) %' : 'S&P 500 (^GSPC) % [Placeholder]',
                    data: indicesSeries.SP500,
                    borderColor: '#f59e0b',
                    tension: 0,
                    borderWidth: 1.8,
                    pointRadius: 1,
                    pointHoverRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { labels: { color: '#f8fafc', boxWidth: 12, font: { size: 11 } } },
                tooltip: {
                    callbacks: {
                        label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y >= 0 ? '+' : ''}${ctx.parsed.y.toFixed(2)}%`
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 0,
                        autoSkip: true,
                        maxTicksLimit: 8,
                        callback: function(val) {
                            return formatShortDate(this.getLabelForValue(val), false);
                        }
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.5)' }
                },
                y: {
                    ticks: {
                        color: '#94a3b8',
                        maxTicksLimit: 6,
                        callback: val => (val > 0 ? '+' : '') + val.toFixed(1) + '%'
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.5)' }
                }
            }
        }
    });
}

function renderStockPriceChart(selectedTicker) {
    const ctx = document.getElementById('stockPriceChart').getContext('2d');
    const titleEl = document.getElementById('priceChartTitle');
    const badgeEl = document.getElementById('historySourceBadge');
    const tfMeta = TIMEFRAME_META[priceTimeframe] || TIMEFRAME_META['1Y'];
    if (stockPriceChartInstance) stockPriceChartInstance.destroy();

    let datasets = [];
    let chartLabels = [];

    if (selectedTicker === 'ALL') {
        const slicedList = watchlist.map(c => ({ comp: c, s: getSlicedSeries(c.symbol, priceTimeframe) }));
        const realCount = slicedList.filter(item => item.s.isReal).length;

        if (realCount === watchlist.length) {
            badgeEl.textContent = `Real Twelve Data Daily OHLCV (${tfMeta.label} • ${realCount}/${watchlist.length} stocks) • tension: 0`;
            badgeEl.className = 'badge live';
        } else if (realCount > 0) {
            badgeEl.textContent = `${tfMeta.label}: ${realCount}/${watchlist.length} Real OHLCV • ${watchlist.length - realCount} Placeholder`;
            badgeEl.className = 'badge warning';
        } else {
            badgeEl.textContent = `Simulated Placeholder (${tfMeta.label}) • Connect Twelve Data Key for Real OHLCV`;
            badgeEl.className = 'badge warning';
        }

        const firstReal = slicedList.map(item => item.s).find(s => s.isReal);
        chartLabels = firstReal ? firstReal.dates : slicedList[0].s.dates;
        titleEl.textContent = `Daily Close Cumulative Return (${tfMeta.label}) — Watchlist`;

        datasets = slicedList.map(({ comp, s }, idx) => {
            const raw = s.prices;
            const base = raw[0] || 1;
            const normalized = raw.map(p => Number((((p - base) / base) * 100).toFixed(2)));
            return {
                label: s.isReal ? comp.symbol : `${comp.symbol} (Sim)`,
                data: normalized,
                borderColor: CHART_COLORS[idx % CHART_COLORS.length],
                borderWidth: 1.6,
                pointRadius: raw.length <= 15 ? 3 : 1,
                pointHoverRadius: 5,
                tension: 0
            };
        });
    } else {
        const s = getSlicedSeries(selectedTicker, priceTimeframe);
        chartLabels = s.dates;
        if (s.isReal) {
            badgeEl.textContent = `Real Twelve Data Daily Close (${tfMeta.label} • ${s.prices.length} pts) • tension: 0`;
            badgeEl.className = 'badge live';
            titleEl.textContent = `Daily Close Price (${tfMeta.label}) — ${selectedTicker}`;
        } else {
            badgeEl.textContent = `Simulated Placeholder (${tfMeta.label}) for ${selectedTicker}`;
            badgeEl.className = 'badge warning';
            titleEl.textContent = `Daily Close Price (${tfMeta.label}) — ${selectedTicker} [Placeholder]`;
        }

        datasets = [{
            label: s.isReal ? `${selectedTicker} Daily Close` : `${selectedTicker} Close (Placeholder)`,
            data: s.prices,
            borderColor: s.isReal ? '#10b981' : '#f59e0b',
            backgroundColor: s.isReal ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
            fill: true,
            borderWidth: 1.8,
            pointRadius: s.prices.length <= 15 ? 3.5 : 1,
            pointHoverRadius: 5,
            tension: 0
        }];
    }

    const includeYearLabel = ['YTD', '1Y', '5Y', '10Y'].includes(priceTimeframe);

    stockPriceChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartLabels,
            datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#f8fafc',
                        boxWidth: 10,
                        padding: 10,
                        font: { size: 11 }
                    }
                },
                tooltip: {
                    callbacks: {
                        title: items => `Date: ${items[0].label}`,
                        label: ctx => {
                            const val = ctx.parsed.y;
                            if (selectedTicker === 'ALL') {
                                return `${ctx.dataset.label}: ${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
                            }
                            const s = getSlicedSeries(selectedTicker, priceTimeframe);
                            const bar = s.ohlcv ? s.ohlcv[ctx.dataIndex] : null;
                            if (bar) {
                                return `${selectedTicker} Close: $${bar.close.toFixed(2)} (O: $${bar.open.toFixed(2)} H: $${bar.high.toFixed(2)} L: $${bar.low.toFixed(2)})`;
                            }
                            return `${ctx.dataset.label}: $${val.toFixed(2)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 0,
                        autoSkip: true,
                        maxTicksLimit: 7,
                        font: { size: 11 },
                        callback: function(val) {
                            return formatShortDate(this.getLabelForValue(val), includeYearLabel);
                        }
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.45)' }
                },
                y: {
                    grace: '8%',
                    ticks: {
                        color: '#94a3b8',
                        maxTicksLimit: 6,
                        font: { size: 11 },
                        callback: val => selectedTicker === 'ALL'
                            ? `${val > 0 ? '+' : ''}${Math.round(val)}%`
                            : `$${val.toFixed(0)}`
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.45)' }
                }
            }
        }
    });
}

function renderDailyReturnsChart(ticker) {
    const ctx = document.getElementById('dailyReturnsChart').getContext('2d');
    const s = getSlicedSeries(ticker, returnsTimeframe);
    const tfMeta = TIMEFRAME_META[returnsTimeframe] || TIMEFRAME_META['1Y'];

    document.getElementById('returnsChartTitle').textContent = s.isReal
        ? `Daily Returns (${tfMeta.label}) — ${ticker}`
        : `Daily Returns (${tfMeta.label}) — ${ticker} [Placeholder]`;

    if (dailyReturnsChartInstance) dailyReturnsChartInstance.destroy();

    const rets = s.dailyReturns;
    const includeYearLabel = ['YTD', '1Y', '5Y', '10Y'].includes(returnsTimeframe);

    dailyReturnsChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: s.dates,
            datasets: [{
                label: `${ticker} Daily Return`,
                data: rets,
                backgroundColor: rets.map(v => v >= 0 ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.85)'),
                barPercentage: rets.length <= 10 ? 0.55 : 0.9,
                categoryPercentage: rets.length <= 10 ? 0.7 : 0.9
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
                        title: items => `Date: ${items[0].label}`,
                        label: ctx => `${ticker} Daily Return: ${ctx.parsed.y >= 0 ? '+' : ''}${ctx.parsed.y.toFixed(2)}%`
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 0,
                        autoSkip: true,
                        maxTicksLimit: 7,
                        font: { size: 11 },
                        callback: function(val) {
                            return formatShortDate(this.getLabelForValue(val), includeYearLabel);
                        }
                    },
                    grid: { display: false }
                },
                y: {
                    grace: '10%',
                    ticks: {
                        color: '#94a3b8',
                        maxTicksLimit: 6,
                        font: { size: 11 },
                        callback: val => `${val > 0 ? '+' : ''}${val.toFixed(1)}%`
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.45)' }
                }
            }
        }
    });
}

function renderSummaryTable() {
    const tbody = document.querySelector('#summaryTable tbody');
    const tfMeta = TIMEFRAME_META[returnsTimeframe] || TIMEFRAME_META['1Y'];
    document.getElementById('summaryTableTitle').textContent = `Daily Returns Summary Statistics (${tfMeta.label} Window)`;

    const slicedRows = watchlist.map(comp => ({
        comp,
        s: getSlicedSeries(comp.symbol, returnsTimeframe)
    }));

    const realCount = slicedRows.filter(item => item.s.isReal).length;
    document.getElementById('statsSourceNote').textContent = realCount > 0
        ? `${tfMeta.label} window • ${realCount} of ${watchlist.length} tickers computed from real daily closes`
        : `${tfMeta.label} window • Showing simulated placeholder stats`;

    tbody.innerHTML = slicedRows.map(({ comp, s }) => {
        const row = s.stats;
        const meanSign = row.mean >= 0 ? '+' : '';
        const maxSign = row.max >= 0 ? '+' : '';
        return `
            <tr>
                <td><strong>${comp.symbol}</strong></td>
                <td><span class="source-pill ${s.isReal ? 'real' : 'sim'}">${s.sourceLabel}</span></td>
                <td class="${row.mean >= 0 ? 'positive' : 'negative'}">${meanSign}${(row.mean * 100).toFixed(4)}%</td>
                <td>${(row.std * 100).toFixed(2)}%</td>
                <td class="negative">${(row.min * 100).toFixed(2)}%</td>
                <td class="${row.max >= 0 ? 'positive' : 'negative'}">${maxSign}${(row.max * 100).toFixed(2)}%</td>
            </tr>
        `;
    }).join('');
}

/* ======================== DIVIDENDS SECTION ======================== */

function renderDividendsSection() {
    const allRows = watchlist.map(comp => getComputedDividendRow(comp));
    const payers = allRows.filter(r => r.paysDividend);
    const liveCount = allRows.filter(r => r.isLive).length;

    const badge = document.getElementById('dividendSourceBadge');
    if (liveCount > 0) {
        badge.textContent = `Live Dividend Metrics (${liveCount}/${watchlist.length} synced)`;
        badge.className = 'badge live';
    } else {
        badge.textContent = 'Reference Snapshot • Connect Finnhub or Twelve Data for Live Dividends';
        badge.className = 'badge';
    }

    // 1. Render KPI Cards
    const avgYieldPayers = payers.length > 0
        ? payers.reduce((acc, r) => acc + r.yieldPct, 0) / payers.length
        : 0;
    const topPayer = [...payers].sort((a, b) => b.yieldPct - a.yieldPct)[0] || null;
    const upcomingEx = [...payers]
        .filter(r => r.exDivDate && r.exDivDate !== '—')
        .sort((a, b) => a.exDivDate.localeCompare(b.exDivDate))[0] || null;

    document.getElementById('dividendKpiGrid').innerHTML = `
        <div class="div-kpi-card">
            <span class="div-kpi-label">Dividend Payers</span>
            <span class="div-kpi-value">${payers.length} <span style="font-size: 0.9rem; font-weight: 500; color: var(--text-secondary);">/ ${allRows.length} stocks</span></span>
            <span class="div-kpi-sub">${allRows.length - payers.length} non-dividend growth holdings</span>
        </div>
        <div class="div-kpi-card">
            <span class="div-kpi-label">Avg Payer Yield</span>
            <span class="div-kpi-value accent-green">${avgYieldPayers.toFixed(2)}%</span>
            <span class="div-kpi-sub">Across ${payers.length} dividend-paying stocks</span>
        </div>
        <div class="div-kpi-card">
            <span class="div-kpi-label">Highest Yielding Stock</span>
            <span class="div-kpi-value">${topPayer ? `${topPayer.symbol} (${topPayer.yieldPct.toFixed(2)}%)` : '—'}</span>
            <span class="div-kpi-sub">${topPayer ? `$${topPayer.annualDividend.toFixed(2)}/share annualized` : 'No dividend payers in watchlist'}</span>
        </div>
        <div class="div-kpi-card">
            <span class="div-kpi-label">Latest / Upcoming Ex-Div</span>
            <span class="div-kpi-value">${upcomingEx ? upcomingEx.symbol : '—'}</span>
            <span class="div-kpi-sub">${upcomingEx ? `Ex-Date: ${formatShortDate(upcomingEx.exDivDate, true)}` : 'Connect API key for schedule'}</span>
        </div>
    `;

    // 2. Render Yield Comparison Bar Chart
    renderDividendYieldChart(allRows);

    // 3. Render Interactive Income Estimator
    renderDividendCalculator();

    // 4. Render Dividend Table
    const filteredRows = allRows.filter(r => {
        if (dividendFilter === 'PAYERS') return r.paysDividend;
        if (dividendFilter === 'NON_PAYERS') return !r.paysDividend;
        return true;
    });

    const tbody = document.querySelector('#dividendsTable tbody');
    if (filteredRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="color: var(--text-secondary); text-align: center;">No stocks match the selected dividend filter.</td></tr>`;
        return;
    }

    tbody.innerHTML = filteredRows.map(r => {
        const statusHtml = r.paysDividend
            ? `<span class="source-pill real">Payer</span>`
            : `<span class="source-pill none">Non-Payer</span>`;
        const annualStr = r.paysDividend ? `$${r.annualDividend.toFixed(2)}` : '—';
        const yieldHtml = r.paysDividend
            ? `<span class="positive" style="padding: 2px 6px; border-radius: 4px; font-weight: 600;">${r.yieldPct.toFixed(2)}%</span>`
            : `<span style="color: var(--text-secondary);">0.00%</span>`;
        const payoutStr = (r.paysDividend && typeof r.payoutRatio === 'number' && r.payoutRatio > 0)
            ? `${r.payoutRatio.toFixed(1)}%`
            : '—';
        const cagrStr = (r.paysDividend && typeof r.cagr5Y === 'number')
            ? `+${r.cagr5Y.toFixed(1)}%`
            : '—';

        return `
            <tr>
                <td><strong>${r.symbol}</strong> <span style="color: var(--text-secondary); font-size: 0.78rem;">(${escapeHtml(r.name)})</span></td>
                <td>${statusHtml}</td>
                <td>${annualStr}</td>
                <td>${yieldHtml}</td>
                <td>${escapeHtml(r.frequency)}</td>
                <td>${escapeHtml(r.exDivDate)}</td>
                <td>${escapeHtml(r.payDate)}</td>
                <td>${payoutStr}</td>
                <td class="${typeof r.cagr5Y === 'number' && r.cagr5Y > 0 ? 'positive' : ''}">${cagrStr}</td>
            </tr>
        `;
    }).join('');
}

function renderDividendYieldChart(allRows) {
    const ctx = document.getElementById('dividendYieldChart').getContext('2d');
    if (dividendYieldChartInstance) dividendYieldChartInstance.destroy();

    const sorted = [...allRows].sort((a, b) => b.yieldPct - a.yieldPct);

    dividendYieldChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: sorted.map(r => r.symbol),
            datasets: [{
                label: 'Forward Dividend Yield (%)',
                data: sorted.map(r => Number(r.yieldPct.toFixed(2))),
                backgroundColor: sorted.map(r => r.paysDividend ? 'rgba(16, 185, 129, 0.85)' : 'rgba(100, 116, 139, 0.45)'),
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => {
                            const row = sorted[ctx.dataIndex];
                            if (!row || !row.paysDividend) return `${row?.symbol || ''}: No Dividend (0.00%)`;
                            return `${row.symbol}: ${row.yieldPct.toFixed(2)}% yield ($${row.annualDividend.toFixed(2)}/yr @ $${row.price.toFixed(2)})`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    ticks: { color: '#94a3b8', font: { size: 11 } },
                    grid: { display: false }
                },
                y: {
                    beginAtZero: true,
                    grace: '12%',
                    ticks: {
                        color: '#94a3b8',
                        font: { size: 11 },
                        callback: val => `${Number(val).toFixed(2)}%`
                    },
                    grid: { color: 'rgba(51, 65, 85, 0.45)' }
                }
            }
        }
    });
}

function renderDividendCalculator() {
    const sym = document.getElementById('calcTickerSelect').value || watchlist[0]?.symbol || 'AAPL';
    const investAmount = Math.max(0, parseFloat(document.getElementById('calcInvestAmount').value) || 0);
    const comp = watchlist.find(c => c.symbol === sym) || { symbol: sym, name: sym };
    const row = getComputedDividendRow(comp);

    const estShares = row.price > 0 ? investAmount / row.price : 0;
    const annualIncome = estShares * row.annualDividend;
    const quarterlyIncome = annualIncome / 4;

    document.getElementById('calcResultsBox').innerHTML = `
        <div class="calc-metric">
            <span class="calc-metric-label">Annual Income</span>
            <span class="calc-metric-val">$${annualIncome.toFixed(2)}</span>
        </div>
        <div class="calc-metric">
            <span class="calc-metric-label">Quarterly Payout</span>
            <span class="calc-metric-val">$${quarterlyIncome.toFixed(2)}</span>
        </div>
        <div class="calc-metric">
            <span class="calc-metric-label">Est. Shares</span>
            <span class="calc-metric-val neutral">${estShares.toFixed(2)}</span>
        </div>
        <div class="calc-note">
            ${row.paysDividend
                ? `Based on <strong>${row.symbol}</strong> at <strong>$${row.price.toFixed(2)}</strong>/share paying <strong>$${row.annualDividend.toFixed(2)}</strong> annually (<strong>${row.yieldPct.toFixed(2)}%</strong> forward yield).`
                : `<strong>${row.symbol}</strong> does not currently pay a cash dividend.`}
        </div>
    `;
}

/* ======================== NEWS SECTION ======================== */

function renderFilteredNews() {
    const filterVal = document.getElementById('newsFilter').value;
    const activeSymbols = new Set(watchlist.map(c => c.symbol));
    const scopedNews = allNews.filter(n => activeSymbols.has(n.company_ticker));
    const filtered = filterVal === 'ALL'
        ? scopedNews
        : scopedNews.filter(n => n.company_ticker === filterVal);

    const grid = document.getElementById('newsGrid');
    if (!filtered || filtered.length === 0) {
        grid.innerHTML = `<p style="color: var(--text-secondary);">No news items in cache for ${filterVal === 'ALL' ? 'your active watchlist' : filterVal}. Connect a Finnhub API key above to pull fresh company news.</p>`;
        return;
    }

    grid.innerHTML = filtered.map(art => `
        <article class="news-card">
            <div>
                <div class="news-tag-row">
                    <span class="news-ticker">${escapeHtml(art.company_ticker)}</span>
                    <span class="news-source">${escapeHtml(art.source)}</span>
                </div>
                <a href="${encodeURI(art.link)}" target="_blank" rel="noopener noreferrer" class="news-title">
                    ${escapeHtml(art.title)}
                </a>
                <p class="news-summary">${escapeHtml(art.summary)}</p>
            </div>
            <div class="news-footer">
                Published: ${escapeHtml(art.published_at_cdt)}
            </div>
        </article>
    `).join('');
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"');
}
