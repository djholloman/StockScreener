let watchlist = [...DEFAULT_COMPANIES];
let quotesStore = { ...DEMO_QUOTES_MAP };
let seriesCache = {};
let allNews = [...DEMO_NEWS];
let searchTimer = null;

let indicesChartInstance = null;
let stockPriceChartInstance = null;
let dailyReturnsChartInstance = null;

const CHART_COLORS = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1', '#14b8a6'
];

function formatShortDate(isoDate, includeYear = true) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mon = months[parseInt(m, 10) - 1] || m;
    return includeYear ? `${mon} '${y.slice(2)}` : `${mon} ${parseInt(d, 10)}`;
}

function getApiKey() {
    return document.getElementById('finnhubKey').value.trim() || localStorage.getItem('finnhub_api_key') || '';
}

function ensureSeries(symbol) {
    const q = quotesStore[symbol];
    const currentPrice = q ? Number(q.current_price) : null;
    if (!seriesCache[symbol] || (currentPrice && seriesCache[symbol].lastPrice !== currentPrice)) {
        const built = buildSeriesForSymbol(symbol, currentPrice);
        seriesCache[symbol] = { ...built, lastPrice: currentPrice };
    }
    return seriesCache[symbol];
}

document.addEventListener('DOMContentLoaded', () => {
    const savedKey = localStorage.getItem('finnhub_api_key');
    if (savedKey) {
        document.getElementById('finnhubKey').value = savedKey;
    }

    watchlist.forEach(c => ensureSeries(c.symbol));
    renderIndicesChart();
    refreshAllUI('ALL');

    // API Key Connect button
    document.getElementById('saveKeyBtn').addEventListener('click', async () => {
        const key = document.getElementById('finnhubKey').value.trim();
        if (!key) {
            alert('Please paste your Finnhub API key first.');
            return;
        }
        localStorage.setItem('finnhub_api_key', key);
        await syncWatchlistWithFinnhub(key);
    });

    // Reset Watchlist button
    document.getElementById('demoBtn').addEventListener('click', () => {
        watchlist = [...DEFAULT_COMPANIES];
        quotesStore = { ...DEMO_QUOTES_MAP };
        seriesCache = {};
        allNews = [...DEMO_NEWS];
        watchlist.forEach(c => ensureSeries(c.symbol));
        document.getElementById('lastUpdated').textContent = 'Snapshot Data';
        updateBanner('Reset to default watchlist with sample snapshot data.', false);
        refreshAllUI('ALL');
    });

    // Search Input (Finnhub /search autocomplete)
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

    // Hide dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-input-wrap')) {
            dropdown.classList.add('hidden');
        }
    });

    // Ticker Inspector dropdown
    document.getElementById('tickerSelect').addEventListener('change', (e) => {
        const val = e.target.value;
        renderStockPriceChart(val);
        renderDailyReturnsChart(val === 'ALL' ? (watchlist[0]?.symbol || 'AAPL') : val);
        renderWatchlistChips(val);
    });

    // News filter dropdown
    document.getElementById('newsFilter').addEventListener('change', () => {
        renderFilteredNews();
    });
});

function updateBanner(msg, isLive) {
    const banner = document.getElementById('statusBanner');
    banner.textContent = msg;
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

// Finnhub Symbol Search (/api/v1/search)
async function performSymbolSearch(query) {
    const dropdown = document.getElementById('searchDropdown');
    const apiKey = getApiKey();
    const upperQ = query.toUpperCase();

    // Instant local matches from watchlist & known tickers
    const localMatches = Object.values(quotesStore)
        .filter(q => q.symbol.includes(upperQ) || q.name.toUpperCase().includes(upperQ))
        .slice(0, 5)
        .map(q => ({
            symbol: q.symbol,
            description: q.name,
            type: 'Watchlist / Cached'
        }));

    if (!apiKey) {
        dropdown.innerHTML = '';
        if (localMatches.length > 0) {
            renderDropdownItems(localMatches);
        } else {
            dropdown.innerHTML = `<div class="dropdown-status">Enter a Finnhub API key in the top bar to search all global stocks via Finnhub, or press <strong>+ Add / Select Ticker</strong> to add <strong>${upperQ}</strong> directly.</div>`;
        }
        dropdown.classList.remove('hidden');
        return;
    }

    dropdown.innerHTML = `<div class="dropdown-status">Searching Finnhub for "${query}"...</div>`;
    dropdown.classList.remove('hidden');

    try {
        const res = await fetch(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&token=${encodeURIComponent(apiKey)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const results = (data.result || [])
            .filter(item => item.symbol && !item.symbol.includes(':'))
            .slice(0, 8)
            .map(item => ({
                symbol: item.symbol,
                description: item.description || item.symbol,
                type: item.type || 'Equity'
            }));

        if (results.length === 0) {
            dropdown.innerHTML = `<div class="dropdown-status">No Finnhub matches found. You can still click <strong>+ Add / Select Ticker</strong> to add <strong>${upperQ}</strong>.</div>`;
        } else {
            renderDropdownItems(results);
        }
    } catch (err) {
        dropdown.innerHTML = `<div class="dropdown-status">Search lookup error (${err.message}). Press <strong>+ Add / Select Ticker</strong> to add <strong>${upperQ}</strong> directly.</div>`;
    }
}

function renderDropdownItems(items) {
    const dropdown = document.getElementById('searchDropdown');
    dropdown.innerHTML = items.map(item => `
        <div class="dropdown-item" data-symbol="${item.symbol}" data-name="${escapeHtml(item.description)}">
            <div>
                <span class="dropdown-symbol">${item.symbol}</span>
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
    // Extract symbol if user typed "AAPL - Apple"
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

    const apiKey = getApiKey();
    if (apiKey) {
        updateBanner(`Fetching live Finnhub quote & news for ${symbol}...`, true);
        await Promise.all([
            fetchQuoteForSymbol(symbol, apiKey, displayName),
            fetchNewsForSymbol(symbol, apiKey)
        ]);
        updateBanner(`Added & selected ${symbol} with live Finnhub data.`, true);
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
            previous_close_price: prevClose
        };
    }

    ensureSeries(symbol);
    refreshAllUI(symbol);
}

function removeTickerFromWatchlist(symbol) {
    if (watchlist.length <= 1) {
        alert('Keep at least one stock in your watchlist.');
        return;
    }
    watchlist = watchlist.filter(c => c.symbol !== symbol);
    const currentSelect = document.getElementById('tickerSelect').value;
    const nextSelected = currentSelect === symbol ? 'ALL' : currentSelect;
    refreshAllUI(nextSelected);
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
                previous_close_price: data.pc ?? data.c
            };
            document.getElementById('lastUpdated').textContent = `Live • ${new Date().toLocaleTimeString()}`;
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

async function syncWatchlistWithFinnhub(apiKey) {
    updateBanner(`Syncing ${watchlist.length} watchlist stocks with Finnhub...`, true);
    await Promise.all(
        watchlist.map(comp => Promise.all([
            fetchQuoteForSymbol(comp.symbol, apiKey, comp.name),
            fetchNewsForSymbol(comp.symbol, apiKey)
        ]))
    );
    watchlist.forEach(comp => ensureSeries(comp.symbol));
    updateBanner('Connected to Finnhub API! Watchlist quotes and news updated.', true);
    refreshAllUI(document.getElementById('tickerSelect').value || 'ALL');
}

function refreshAllUI(selectedTicker = 'ALL') {
    watchlist.forEach(c => ensureSeries(c.symbol));
    document.getElementById('watchlistCount').textContent = `${watchlist.length} ${watchlist.length === 1 ? 'stock' : 'stocks'} in watchlist`;
    syncDropdowns(selectedTicker);
    renderWatchlistChips(selectedTicker);
    renderQuotes();
    renderStockPriceChart(selectedTicker);
    renderDailyReturnsChart(selectedTicker === 'ALL' ? (watchlist[0]?.symbol || 'AAPL') : selectedTicker);
    renderSummaryTable();
    renderFilteredNews();
}

function syncDropdowns(selectedTicker = 'ALL') {
    const tickerSelect = document.getElementById('tickerSelect');
    const prevNewsFilter = document.getElementById('newsFilter').value || 'ALL';
    const newsFilter = document.getElementById('newsFilter');

    tickerSelect.innerHTML = `
        <option value="ALL">All Watchlist Tickers (1-Yr Normalized %)</option>
        ${watchlist.map(c => `<option value="${c.symbol}">${c.symbol} - ${escapeHtml(c.name)}</option>`).join('')}
    `;
    tickerSelect.value = (selectedTicker === 'ALL' || watchlist.some(c => c.symbol === selectedTicker))
        ? selectedTicker
        : 'ALL';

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
        return `
            <span class="chip ${isSelected ? 'selected' : ''}" data-symbol="${c.symbol}">
                <span class="chip-label">${c.symbol}</span>
                <button type="button" class="chip-remove" title="Remove ${c.symbol}" aria-label="Remove ${c.symbol}">×</button>
            </span>
        `;
    }).join('');

    container.querySelectorAll('.chip').forEach(chip => {
        const sym = chip.getAttribute('data-symbol');
        chip.querySelector('.chip-label').addEventListener('click', () => {
            document.getElementById('tickerSelect').value = sym;
            renderStockPriceChart(sym);
            renderDailyReturnsChart(sym);
            renderWatchlistChips(sym);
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
            previous_close_price: 100
        };
        const isPos = Number(q.change) >= 0;
        const sign = isPos ? '+' : '';
        return `
            <div class="quote-card" data-symbol="${comp.symbol}" title="Click to inspect ${comp.symbol} charts">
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
        card.addEventListener('click', () => {
            const sym = card.getAttribute('data-symbol');
            document.getElementById('tickerSelect').value = sym;
            renderStockPriceChart(sym);
            renderDailyReturnsChart(sym);
            renderWatchlistChips(sym);
            document.getElementById('historicalSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

function renderIndicesChart() {
    const ctx = document.getElementById('indicesChart').getContext('2d');
    if (indicesChartInstance) indicesChartInstance.destroy();

    indicesChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: INDICES_30D.dates,
            datasets: [
                {
                    label: 'DOW (^DJI) % Change',
                    data: INDICES_30D.DOW,
                    borderColor: '#3b82f6',
                    tension: 0.3,
                    borderWidth: 2,
                    pointRadius: 2
                },
                {
                    label: 'Nasdaq (^IXIC) % Change',
                    data: INDICES_30D.Nasdaq,
                    borderColor: '#10b981',
                    tension: 0.3,
                    borderWidth: 2,
                    pointRadius: 2
                },
                {
                    label: 'S&P 500 (^GSPC) % Change',
                    data: INDICES_30D.SP500,
                    borderColor: '#f59e0b',
                    tension: 0.3,
                    borderWidth: 2,
                    pointRadius: 2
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
    if (stockPriceChartInstance) stockPriceChartInstance.destroy();

    let datasets = [];
    if (selectedTicker === 'ALL') {
        titleEl.textContent = '1-Year Cumulative Return (%) — Active Watchlist';
        datasets = watchlist.map((comp, idx) => {
            const raw = ensureSeries(comp.symbol).prices;
            const base = raw[0] || 1;
            const normalized = raw.map(p => Number((((p - base) / base) * 100).toFixed(2)));
            return {
                label: comp.symbol,
                data: normalized,
                borderColor: CHART_COLORS[idx % CHART_COLORS.length],
                borderWidth: 1.75,
                pointRadius: 0,
                pointHoverRadius: 4,
                tension: 0.2
            };
        });
    } else {
        titleEl.textContent = `1-Year Historical Close Price — ${selectedTicker} ($ USD)`;
        const raw = ensureSeries(selectedTicker).prices;
        datasets = [{
            label: `${selectedTicker} Close Price`,
            data: raw,
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59, 130, 246, 0.14)',
            fill: true,
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.2
        }];
    }

    stockPriceChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: ONE_YEAR_DATES,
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
                            return selectedTicker === 'ALL'
                                ? `${ctx.dataset.label}: ${val >= 0 ? '+' : ''}${val.toFixed(1)}%`
                                : `${ctx.dataset.label}: $${val.toFixed(2)}`;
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
                            return formatShortDate(this.getLabelForValue(val), true);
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
    document.getElementById('returnsChartTitle').textContent = `1-Year Daily Returns (%) — ${ticker}`;
    if (dailyReturnsChartInstance) dailyReturnsChartInstance.destroy();

    const rets = ensureSeries(ticker).dailyReturns;
    dailyReturnsChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ONE_YEAR_DATES,
            datasets: [{
                label: `${ticker} Daily Return`,
                data: rets,
                backgroundColor: rets.map(v => v >= 0 ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.85)'),
                barPercentage: 0.9,
                categoryPercentage: 0.9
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
                            return formatShortDate(this.getLabelForValue(val), true);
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
    tbody.innerHTML = watchlist.map(comp => {
        const row = ensureSeries(comp.symbol).stats;
        const meanSign = row.mean >= 0 ? '+' : '';
        const maxSign = row.max >= 0 ? '+' : '';
        return `
            <tr>
                <td><strong>${row.ticker}</strong></td>
                <td class="${row.mean >= 0 ? 'positive' : 'negative'}">${meanSign}${(row.mean * 100).toFixed(4)}%</td>
                <td>${(row.std * 100).toFixed(2)}%</td>
                <td class="negative">${(row.min * 100).toFixed(2)}%</td>
                <td class="${row.max >= 0 ? 'positive' : 'negative'}">${maxSign}${(row.max * 100).toFixed(2)}%</td>
            </tr>
        `;
    }).join('');
}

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
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
