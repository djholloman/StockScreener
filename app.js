let indicesChartInstance = null;
let stockPriceChartInstance = null;
let dailyReturnsChartInstance = null;
let currentNews = [...DEMO_NEWS];

const CHART_COLORS = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1', '#14b8a6'
];

// Initialize Dashboard
document.addEventListener('DOMContentLoaded', () => {
    const savedKey = localStorage.getItem('finnhub_api_key');
    if (savedKey) {
        document.getElementById('finnhubKey').value = savedKey;
    }

    renderQuotes(DEMO_QUOTES);
    renderIndicesChart();
    renderStockPriceChart('ALL');
    renderDailyReturnsChart('AAPL');
    renderSummaryTable();
    renderNews(currentNews);

    // Event Listeners
    document.getElementById('saveKeyBtn').addEventListener('click', () => {
        const key = document.getElementById('finnhubKey').value.trim();
        if (!key) {
            alert('Please enter a valid Finnhub API key, or click "Use Demo Data".');
            return;
        }
        localStorage.setItem('finnhub_api_key', key);
        fetchLiveFinnhubData(key);
    });

    document.getElementById('demoBtn').addEventListener('click', () => {
        renderQuotes(DEMO_QUOTES);
        currentNews = [...DEMO_NEWS];
        renderNews(currentNews);
        document.getElementById('lastUpdated').textContent = 'Snapshot Data';
        updateBanner('Showing sample data from notebook.', false);
    });

    document.getElementById('tickerSelect').addEventListener('change', (e) => {
        const val = e.target.value;
        renderStockPriceChart(val);
        renderDailyReturnsChart(val === 'ALL' ? 'AAPL' : val);
    });

    document.getElementById('newsFilter').addEventListener('change', (e) => {
        const val = e.target.value;
        const filtered = val === 'ALL'
            ? currentNews
            : currentNews.filter(n => n.company_ticker === val);
        renderNews(filtered);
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

// Fetch Live Quotes & News directly from Finnhub REST API (Browser-compatible)
async function fetchLiveFinnhubData(apiKey) {
    updateBanner('Fetching live quotes and news from Finnhub...', true);
    try {
        // 1. Fetch quotes for all 11 tickers
        const quotePromises = COMPANIES.map(async (comp) => {
            const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${comp.symbol}&token=${apiKey}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!data || data.c === 0) return null;
            return {
                name: comp.name,
                symbol: comp.symbol,
                current_price: data.c,
                change: data.d,
                percentage_change: data.dp,
                day_high: data.h,
                day_low: data.l,
                day_open_price: data.o,
                previous_close_price: data.pc
            };
        });

        const liveQuotes = (await Promise.all(quotePromises)).filter(Boolean);
        if (liveQuotes.length > 0) {
            renderQuotes(liveQuotes);
            document.getElementById('lastUpdated').textContent = `Live • ${new Date().toLocaleTimeString()}`;
        }

        // 2. Fetch company news for the last 7 days
        const toDate = new Date().toISOString().split('T')[0];
        const fromDate = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
        
        const newsPromises = COMPANIES.map(async (comp) => {
            const res = await fetch(`https://finnhub.io/api/v1/company-news?symbol=${comp.symbol}&from=${fromDate}&to=${toDate}&token=${apiKey}`);
            if (!res.ok) return [];
            const articles = await res.json();
            return (articles || []).slice(0, 3).map(art => ({
                company_ticker: comp.symbol,
                title: art.headline || 'No title available',
                link: art.url,
                summary: art.summary || 'No summary available',
                source: art.source || 'Finnhub',
                published_at_cdt: new Date(art.datetime * 1000).toLocaleString('en-US', { timeZone: 'America/Chicago' }) + ' CDT'
            }));
        });

        const liveNewsNested = await Promise.all(newsPromises);
        const liveNews = liveNewsNested.flat();
        if (liveNews.length > 0) {
            currentNews = liveNews;
            const filterVal = document.getElementById('newsFilter').value;
            renderNews(filterVal === 'ALL' ? currentNews : currentNews.filter(n => n.company_ticker === filterVal));
        }

        updateBanner('Connected to Finnhub Live API! Showing real-time quotes and news.', true);
    } catch (err) {
        console.error(err);
        updateBanner(`Error fetching live data (${err.message}). Check your API key or rate limits. Showing cached data.`, false);
    }
}

// Render Section 1: Quote Cards
function renderQuotes(quotes) {
    const grid = document.getElementById('quotesGrid');
    grid.innerHTML = quotes.map(q => {
        const isPos = q.change >= 0;
        const sign = isPos ? '+' : '';
        return `
            <div class="quote-card">
                <div class="quote-top">
                    <span class="ticker-symbol">${q.symbol}</span>
                    <span class="company-name">${q.name}</span>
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
}

// Render Section 2: Market Indices Chart
function renderIndicesChart() {
    const ctx = document.getElementById('indicesChart').getContext('2d');
    if (indicesChartInstance) indicesChartInstance.destroy();

    indicesChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: HISTORICAL_DATA.indices.dates,
            datasets: [
                {
                    label: 'DOW (^DJI) % Change',
                    data: HISTORICAL_DATA.indices.DOW,
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    tension: 0.3,
                    borderWidth: 2
                },
                {
                    label: 'Nasdaq (^IXIC) % Change',
                    data: HISTORICAL_DATA.indices.Nasdaq,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    tension: 0.3,
                    borderWidth: 2
                },
                {
                    label: 'S&P 500 (^GSPC) % Change',
                    data: HISTORICAL_DATA.indices.SP500,
                    borderColor: '#f59e0b',
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    tension: 0.3,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: '#f8fafc' } },
                tooltip: { mode: 'index', intersect: false }
            },
            scales: {
                x: { ticks: { color: '#94a3b8' }, grid: { color: '#334155' } },
                y: {
                    ticks: { color: '#94a3b8', callback: val => val + '%' },
                    grid: { color: '#334155' }
                }
            }
        }
    });
}

// Render Section 3A: Stock Price Chart (All Normalized vs Individual Ticker)
function renderStockPriceChart(selectedTicker) {
    const ctx = document.getElementById('stockPriceChart').getContext('2d');
    const titleEl = document.getElementById('priceChartTitle');
    if (stockPriceChartInstance) stockPriceChartInstance.destroy();

    let datasets = [];
    if (selectedTicker === 'ALL') {
        titleEl.textContent = 'Combined Stock Performance — Cumulative % Return (2023 – 2026)';
        datasets = COMPANIES.map((comp, idx) => {
            const raw = HISTORICAL_DATA.prices[comp.symbol];
            const base = raw[0];
            const normalized = raw.map(p => Number((((p - base) / base) * 100).toFixed(1)));
            return {
                label: comp.symbol,
                data: normalized,
                borderColor: CHART_COLORS[idx % CHART_COLORS.length],
                borderWidth: 1.8,
                pointRadius: 0,
                tension: 0.25
            };
        });
    } else {
        titleEl.textContent = `Historical Stock Price for ${selectedTicker} ($ USD)`;
        datasets = [{
            label: `${selectedTicker} Close Price ($)`,
            data: HISTORICAL_DATA.prices[selectedTicker],
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59, 130, 246, 0.15)',
            fill: true,
            borderWidth: 2.2,
            pointRadius: 1.5,
            tension: 0.25
        }];
    }

    stockPriceChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: HISTORICAL_DATA.dates,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: '#f8fafc', boxWidth: 12 } },
                tooltip: { mode: 'index', intersect: false }
            },
            scales: {
                x: { ticks: { color: '#94a3b8', maxTicksLimit: 10 }, grid: { color: '#334155' } },
                y: {
                    ticks: {
                        color: '#94a3b8',
                        callback: val => selectedTicker === 'ALL' ? val + '%' : '$' + val
                    },
                    grid: { color: '#334155' }
                }
            }
        }
    });
}

// Render Section 3B: Daily Returns Chart
function renderDailyReturnsChart(ticker) {
    const ctx = document.getElementById('dailyReturnsChart').getContext('2d');
    document.getElementById('returnsChartTitle').textContent = `Periodic Returns (%) for ${ticker}`;
    if (dailyReturnsChartInstance) dailyReturnsChartInstance.destroy();

    const rets = HISTORICAL_DATA.dailyReturns[ticker];
    dailyReturnsChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: HISTORICAL_DATA.dates,
            datasets: [{
                label: `${ticker} Return (%)`,
                data: rets,
                backgroundColor: rets.map(v => v >= 0 ? 'rgba(16, 185, 129, 0.75)' : 'rgba(239, 68, 68, 0.75)')
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { ticks: { color: '#94a3b8', maxTicksLimit: 10 }, grid: { display: false } },
                y: {
                    ticks: { color: '#94a3b8', callback: val => val + '%' },
                    grid: { color: '#334155' }
                }
            }
        }
    });
}

// Render Summary Table
function renderSummaryTable() {
    const tbody = document.querySelector('#summaryTable tbody');
    tbody.innerHTML = SUMMARY_STATS.map(row => `
        <tr>
            <td><strong>${row.ticker}</strong></td>
            <td class="positive">+${(row.mean * 100).toFixed(4)}%</td>
            <td>${(row.std * 100).toFixed(2)}%</td>
            <td class="negative">${(row.min * 100).toFixed(2)}%</td>
            <td class="positive">+${(row.max * 100).toFixed(2)}%</td>
        </tr>
    `).join('');
}

// Render Section 4: News Cards
function renderNews(articles) {
    const grid = document.getElementById('newsGrid');
    if (!articles || articles.length === 0) {
        grid.innerHTML = '<p style="color: var(--text-secondary);">No news articles found for this filter.</p>';
        return;
    }

    grid.innerHTML = articles.map(art => `
        <article class="news-card">
            <div>
                <div class="news-tag-row">
                    <span class="news-ticker">${art.company_ticker}</span>
                    <span class="news-source">${art.source}</span>
                </div>
                <a href="${art.link}" target="_blank" rel="noopener noreferrer" class="news-title">
                    ${art.title}
                </a>
                <p class="news-summary">${art.summary}</p>
            </div>
            <div class="news-footer">
                Published: ${art.published_at_cdt}
            </div>
        </article>
    `).join('');
}
