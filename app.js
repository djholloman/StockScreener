const state = {
    finnhubKey: localStorage.getItem("finnhub_api_key") || "",
    twelveDataKey: localStorage.getItem("twelvedata_api_key") || "",
    theme: localStorage.getItem("ui_theme") || "light",
    fontSize: localStorage.getItem("ui_font_size") || "normal",
    watchlist: [],
    selectedTicker: "AAPL",
    newsFilter: "ALL",
    dividendFilter: "ALL",
    calcTicker: "AAPL",
    calcAmount: 10000,
    indicesRange: "1M",
    priceRange: "1Y",
    returnsRange: "1Y",
    quotes: {},
    // Stores live API index series keyed by `${symbol}_${range}`
    liveIndicesSeries: {},
    indicesSourceType: "none", // "twelvedata" | "finnhub" | "none"
    historical: {},
    dividends: {},
    news: [],
    isLiveQuotes: false,
    isLiveHistory: false,
    isLiveDividends: false,
    isLiveNews: false,
    charts: {}
};

function loadSavedWatchlist() {
    try {
        const raw = localStorage.getItem("custom_watchlist_v1");
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.map(s => String(s).toUpperCase().trim()).filter(Boolean);
            }
        }
    } catch (e) {
        console.warn("Could not parse saved watchlist:", e);
    }
    return [...DEFAULT_WATCHLIST];
}

function saveWatchlist() {
    try {
        localStorage.setItem("custom_watchlist_v1", JSON.stringify(state.watchlist));
    } catch (e) {
        console.warn("Could not save watchlist:", e);
    }
}

function getCompanyName(symbol) {
    const upper = symbol.toUpperCase();
    if (state.quotes[upper]?.name) return state.quotes[upper].name;
    if (DEMO_QUOTES[upper]?.name) return DEMO_QUOTES[upper].name;
    const found = SYMBOL_CATALOG.find(item => item.symbol === upper);
    return found ? found.name : `${upper} Corp.`;
}

function ensureStockSeeded(symbol) {
    const upper = symbol.toUpperCase();
    if (!state.quotes[upper]) {
        const seedBase = getStockSeed(upper);
        const demoPrice = DEMO_QUOTES[upper]?.price || Number((45 + (seedBase % 260) + seededRandom(seedBase) * 20).toFixed(2));
        const demoPct = DEMO_QUOTES[upper]?.changePercent ?? Number((((seededRandom(seedBase + 5) - 0.47) * 4.2)).toFixed(2));
        const demoChange = DEMO_QUOTES[upper]?.change ?? Number(((demoPrice * demoPct) / 100).toFixed(2));
        const prevClose = Number((demoPrice - demoChange).toFixed(2));

        state.quotes[upper] = {
            name: getCompanyName(upper),
            price: demoPrice,
            change: demoChange,
            changePercent: demoPct,
            high: Number((demoPrice * 1.015).toFixed(2)),
            low: Number((demoPrice * 0.985).toFixed(2)),
            prevClose,
            isLive: false
        };
    }

    if (!state.historical[upper]) {
        state.historical[upper] = {};
        const anchor = state.quotes[upper]?.price || null;
        SUPPORTED_RANGES.forEach(r => {
            state.historical[upper][r] = generatePlaceholderSeries(upper, r, anchor);
        });
    }

    if (!state.dividends[upper]) {
        state.dividends[upper] = getDividendProfile(upper, state.quotes[upper]?.price);
    }

    if (!state.news.some(n => n.symbol === upper)) {
        const nowSec = Math.floor(Date.now() / 1000);
        state.news.unshift({
            symbol: upper,
            source: "Market Wire",
            headline: `${getCompanyName(upper)} (${upper}) Active in Watchlist — Sync API Key for Live Headlines`,
            summary: `Click "Sync All Watchlist Stocks" with your Finnhub API key to retrieve recent company news articles for ${upper}.`,
            url: `https://finnhub.io/quote/${upper}`,
            datetime: nowSec - 1800
        });
    }
}

function getChartThemePalette() {
    const isDark = state.theme === "dark";
    const scale = state.fontSize === "xlarge" ? 1.25 : (state.fontSize === "large" ? 1.12 : 1.0);
    return {
        textColor: isDark ? "#cbd5e1" : "#475569",
        tickColor: isDark ? "#94a3b8" : "#64748b",
        gridColor: isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.08)",
        zeroLineColor: isDark ? "rgba(203, 213, 225, 0.35)" : "rgba(15, 23, 42, 0.3)",
        tooltipBg: isDark ? "#0f172a" : "#0f172a",
        tickFontSize: Math.round(11 * scale),
        legendFontSize: Math.round(12 * scale)
    };
}

function applyDisplayPreferences() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-font-size", state.fontSize);

    const themeSelect = document.getElementById("themeSelect");
    const fontSizeSelect = document.getElementById("fontSizeSelect");
    if (themeSelect && themeSelect.value !== state.theme) {
        themeSelect.value = state.theme;
    }
    if (fontSizeSelect && fontSizeSelect.value !== state.fontSize) {
        fontSizeSelect.value = state.fontSize;
    }

    // Re-render charts so Chart.js axes, legends, and font sizes match theme & text size
    if (Object.keys(state.charts).length > 0) {
        renderIndicesChart();
        renderStockPriceChart();
        renderDailyReturnsChart();
        renderDividendYieldChart();
    }
}

function init() {
    state.watchlist = loadSavedWatchlist();
    state.selectedTicker = state.watchlist[0] || "AAPL";
    state.calcTicker = state.watchlist[0] || "AAPL";

    document.getElementById("finnhubKey").value = state.finnhubKey;
    document.getElementById("twelveDataKey").value = state.twelveDataKey;
    document.getElementById("indicesRangeSelect").value = state.indicesRange;
    document.getElementById("priceRangeSelect").value = state.priceRange;
    document.getElementById("returnsRangeSelect").value = state.returnsRange;
    document.getElementById("dividendFilterSelect").value = state.dividendFilter;
    document.getElementById("calcInvestAmount").value = state.calcAmount;

    state.quotes = JSON.parse(JSON.stringify(DEMO_QUOTES));
    state.historical = generateAllDemoHistorical(state.watchlist, state.quotes);
    state.news = [...DEMO_NEWS];

    state.watchlist.forEach(sym => ensureStockSeeded(sym));
    refreshAllDividendProfiles();

    applyDisplayPreferences();
    bindEvents();
    renderAll();

    if (state.finnhubKey || state.twelveDataKey) {
        syncAllData();
    }
}

function refreshAllDividendProfiles() {
    const allSymbols = new Set([...state.watchlist, ...Object.keys(state.dividends)]);
    allSymbols.forEach(sym => {
        const price = state.quotes[sym]?.price;
        const existing = state.dividends[sym];
        if (existing && existing.isLiveApi) {
            const annualDiv = Number(existing.annualDividend) || 0;
            existing.dividendYield = price > 0 ? (annualDiv / price) * 100 : 0;
        } else {
            state.dividends[sym] = getDividendProfile(sym, price);
        }
    });
}

function bindEvents() {
    document.getElementById("themeSelect").addEventListener("change", (e) => {
        state.theme = e.target.value === "dark" ? "dark" : "light";
        localStorage.setItem("ui_theme", state.theme);
        applyDisplayPreferences();
    });

    document.getElementById("fontSizeSelect").addEventListener("change", (e) => {
        const val = e.target.value;
        state.fontSize = ["normal", "large", "xlarge"].includes(val) ? val : "normal";
        localStorage.setItem("ui_font_size", state.fontSize);
        applyDisplayPreferences();
    });

    document.getElementById("saveKeyBtn").addEventListener("click", () => {
        state.finnhubKey = document.getElementById("finnhubKey").value.trim();
        state.twelveDataKey = document.getElementById("twelveDataKey").value.trim();
        localStorage.setItem("finnhub_api_key", state.finnhubKey);
        localStorage.setItem("twelvedata_api_key", state.twelveDataKey);
        syncAllData();
    });

    document.getElementById("demoBtn").addEventListener("click", () => {
        state.watchlist = [...DEFAULT_WATCHLIST];
        saveWatchlist();
        state.selectedTicker = state.watchlist[0];
        state.calcTicker = state.watchlist[0];
        state.newsFilter = "ALL";
        state.dividendFilter = "ALL";
        state.indicesRange = "1M";
        state.priceRange = "1Y";
        state.returnsRange = "1Y";
        state.liveIndicesSeries = {};
        state.indicesSourceType = "none";

        document.getElementById("indicesRangeSelect").value = "1M";
        document.getElementById("priceRangeSelect").value = "1Y";
        document.getElementById("returnsRangeSelect").value = "1Y";
        document.getElementById("dividendFilterSelect").value = "ALL";

        state.isLiveQuotes = false;
        state.isLiveHistory = false;
        state.isLiveDividends = false;
        state.isLiveNews = false;
        state.quotes = JSON.parse(JSON.stringify(DEMO_QUOTES));
        state.historical = generateAllDemoHistorical(state.watchlist, state.quotes);
        state.dividends = {};
        state.news = [...DEMO_NEWS];
        state.watchlist.forEach(sym => ensureStockSeeded(sym));
        refreshAllDividendProfiles();

        setBanner("Reset to default 5-stock watchlist (AAPL, NVDA, GOOGL, AMZN, META). Connect an API key and click Sync to fetch live Major Market Indices.", "");
        document.getElementById("lastUpdated").textContent = "Snapshot Demo Data";
        document.getElementById("lastUpdated").className = "badge";
        renderAll();
    });

    document.getElementById("tickerSelect").addEventListener("change", (e) => {
        state.selectedTicker = e.target.value;
        renderWatchlistChips();
        renderQuoteCards();
        renderStockPriceChart();
        renderDailyReturnsChart();
        renderSummaryTable();
    });

    document.getElementById("indicesRangeSelect").addEventListener("change", async (e) => {
        state.indicesRange = e.target.value;
        renderIndicesChart();
        if (state.twelveDataKey || state.finnhubKey) {
            await fetchIndicesFromApi(state.indicesRange);
            renderIndicesChart();
        }
    });

    document.getElementById("priceRangeSelect").addEventListener("change", async (e) => {
        state.priceRange = e.target.value;
        renderStockPriceChart();
        if (state.twelveDataKey) {
            await fetchTwelveDataSeries(state.selectedTicker, state.priceRange);
            renderStockPriceChart();
            renderSummaryTable();
        }
    });

    document.getElementById("returnsRangeSelect").addEventListener("change", async (e) => {
        state.returnsRange = e.target.value;
        renderDailyReturnsChart();
        renderSummaryTable();
        if (state.twelveDataKey) {
            await fetchTwelveDataSeries(state.selectedTicker, state.returnsRange);
            renderDailyReturnsChart();
            renderSummaryTable();
        }
    });

    document.getElementById("newsFilter").addEventListener("change", (e) => {
        state.newsFilter = e.target.value;
        renderNews();
    });

    document.getElementById("dividendFilterSelect").addEventListener("change", (e) => {
        state.dividendFilter = e.target.value;
        renderDividendsSection();
    });

    document.getElementById("calcTickerSelect").addEventListener("change", (e) => {
        state.calcTicker = e.target.value;
        renderDividendCalculator();
    });

    document.getElementById("calcInvestAmount").addEventListener("input", (e) => {
        const val = parseFloat(e.target.value);
        state.calcAmount = Number.isFinite(val) && val >= 0 ? val : 0;
        renderDividendCalculator();
    });

    const searchInput = document.getElementById("stockSearchInput");
    const dropdown = document.getElementById("searchDropdown");

    searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim();
        renderSearchDropdown(q);
    });

    searchInput.addEventListener("focus", () => {
        renderSearchDropdown(searchInput.value.trim());
    });

    searchInput.addEventListener("keydown", async (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            const raw = searchInput.value.trim().toUpperCase();
            if (raw) {
                await addTickerToWatchlist(raw);
                searchInput.value = "";
                dropdown.classList.add("hidden");
            }
        } else if (e.key === "Escape") {
            dropdown.classList.add("hidden");
        }
    });

    document.getElementById("addCustomTickerBtn").addEventListener("click", async () => {
        const raw = searchInput.value.trim().toUpperCase();
        if (!raw) {
            searchInput.focus();
            return;
        }
        await addTickerToWatchlist(raw);
        searchInput.value = "";
        dropdown.classList.add("hidden");
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".search-input-wrap") && !e.target.closest("#addCustomTickerBtn")) {
            dropdown.classList.add("hidden");
        }
    });
}

async function renderSearchDropdown(query) {
    const dropdown = document.getElementById("searchDropdown");
    const cleaned = query.trim().toUpperCase();

    let matches = SYMBOL_CATALOG.filter(item =>
        item.symbol.includes(cleaned) ||
        item.name.toUpperCase().includes(cleaned) ||
        item.sector.toUpperCase().includes(cleaned)
    );

    if (cleaned.length >= 1 && state.finnhubKey) {
        try {
            const res = await fetch(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(cleaned)}&token=${encodeURIComponent(state.finnhubKey)}`);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data.result)) {
                    const apiMatches = data.result
                        .filter(r => r.symbol && !r.symbol.includes(".") && (r.type === "Common Stock" || r.type === "EQS" || !r.type))
                        .slice(0, 8)
                        .map(r => ({
                            symbol: r.symbol.toUpperCase(),
                            name: r.description || r.symbol.toUpperCase(),
                            exchange: r.displaySymbol || "US",
                            sector: r.type || "Equity"
                        }));
                    const seen = new Set(matches.map(m => m.symbol));
                    apiMatches.forEach(m => {
                        if (!seen.has(m.symbol)) {
                            seen.add(m.symbol);
                            matches.push(m);
                        }
                    });
                }
            }
        } catch (err) {
            // Fall back silently to local catalog
        }
    }

    matches = matches.slice(0, 8);
    if (matches.length === 0 && !cleaned) {
        dropdown.classList.add("hidden");
        return;
    }

    let html = "";
    if (matches.length > 0) {
        html += matches.map(item => {
            const alreadyIn = state.watchlist.includes(item.symbol);
            return `
                <div class="search-result-item" data-symbol="${item.symbol}">
                    <div class="search-result-main">
                        <span class="search-result-sym">${item.symbol} <span class="muted-sub">• ${item.exchange}</span></span>
                        <span class="search-result-desc">${item.name} (${item.sector})</span>
                    </div>
                    <span class="search-result-action">${alreadyIn ? "Select Stock" : "+ Add Ticker"}</span>
                </div>
            `;
        }).join("");
    }

    if (cleaned && /^[A-Z.\-]{1,10}$/.test(cleaned) && !matches.some(m => m.symbol === cleaned)) {
        html += `
            <div class="search-result-item" data-symbol="${cleaned}">
                <div class="search-result-main">
                    <span class="search-result-sym">Add custom ticker "${cleaned}"</span>
                    <span class="search-result-desc">Fetch quote, news, OHLCV & dividends for ${cleaned}</span>
                </div>
                <span class="search-result-action">+ Add ${cleaned}</span>
            </div>
        `;
    }

    if (!html) {
        dropdown.classList.add("hidden");
        return;
    }

    dropdown.innerHTML = html;
    dropdown.classList.remove("hidden");

    dropdown.querySelectorAll(".search-result-item").forEach(el => {
        el.addEventListener("click", async () => {
            const sym = el.getAttribute("data-symbol");
            dropdown.classList.add("hidden");
            document.getElementById("stockSearchInput").value = "";
            await addTickerToWatchlist(sym);
        });
    });
}

async function addTickerToWatchlist(rawSymbol) {
    const symbol = rawSymbol.toUpperCase().trim();
    if (!symbol || !/^[A-Z.\-]{1,12}$/.test(symbol)) {
        setBanner("Please enter a valid stock ticker symbol (e.g., MSFT, TSLA, JNJ).", "warning");
        return;
    }

    if (state.watchlist.includes(symbol)) {
        state.selectedTicker = symbol;
        state.calcTicker = symbol;
        renderAll();
        setBanner(`${symbol} is already in your watchlist — selected for inspection.`, "success");
        return;
    }

    state.watchlist.push(symbol);
    saveWatchlist();
    state.selectedTicker = symbol;
    state.calcTicker = symbol;
    ensureStockSeeded(symbol);
    renderAll();

    const tasks = [];
    if (state.finnhubKey) {
        tasks.push(fetchFinnhubQuote(symbol));
        tasks.push(fetchFinnhubNews(symbol));
        tasks.push(fetchFinnhubDividendMetric(symbol));
    }
    if (state.twelveDataKey) {
        const neededRanges = new Set([state.priceRange, state.returnsRange, "1Y"]);
        neededRanges.forEach(r => tasks.push(fetchTwelveDataSeries(symbol, r)));
        tasks.push(fetchTwelveDataDividends(symbol));
    }

    if (tasks.length > 0) {
        setBanner(`Added ${symbol} and syncing live data from API...`, "");
        await Promise.allSettled(tasks);
        refreshAllDividendProfiles();
        renderAll();
        setBanner(`Added ${symbol} and synced live data from connected APIs.`, "success");
    } else {
        refreshAllDividendProfiles();
        renderAll();
        setBanner(`Added ${symbol} to watchlist. Add API keys above and click "Sync All Watchlist Stocks" for live data.`, "");
    }
}

function removeTickerFromWatchlist(symbol) {
    if (state.watchlist.length <= 1) {
        setBanner("Keep at least one stock in your watchlist.", "warning");
        return;
    }
    state.watchlist = state.watchlist.filter(s => s !== symbol);
    saveWatchlist();

    if (state.selectedTicker === symbol) {
        state.selectedTicker = state.watchlist[0];
    }
    if (state.calcTicker === symbol) {
        state.calcTicker = state.watchlist[0];
    }
    if (state.newsFilter === symbol) {
        state.newsFilter = "ALL";
    }
    renderAll();
}

function setBanner(msg, type = "") {
    const banner = document.getElementById("statusBanner");
    banner.innerHTML = msg;
    banner.className = `status-banner ${type}`.trim();
}

async function syncAllData() {
    const fhKey = state.finnhubKey;
    const tdKey = state.twelveDataKey;

    if (!fhKey && !tdKey) {
        setBanner("Please enter at least a Finnhub or Twelve Data API key first.", "warning");
        return;
    }

    setBanner(`Syncing Major Market Indices (DIA, QQQ, SPY) and ${state.watchlist.length} watchlist stocks...`, "");
    const tasks = [];

    // Always sync Major Market Indices for the active indices timeframe first
    tasks.push(fetchIndicesFromApi(state.indicesRange));

    if (fhKey) {
        state.watchlist.forEach(sym => {
            tasks.push(fetchFinnhubQuote(sym));
            tasks.push(fetchFinnhubNews(sym));
            tasks.push(fetchFinnhubDividendMetric(sym));
        });
    }

    if (tdKey) {
        const rangesToSync = new Set([state.priceRange, state.returnsRange, "1Y"]);
        state.watchlist.forEach(sym => {
            rangesToSync.forEach(r => tasks.push(fetchTwelveDataSeries(sym, r)));
            tasks.push(fetchTwelveDataDividends(sym));
        });
    }

    await Promise.allSettled(tasks);
    refreshAllDividendProfiles();

    const nowStr = new Date().toLocaleTimeString();
    const badge = document.getElementById("lastUpdated");
    const statusParts = [];
    if (state.indicesSourceType !== "none") {
        statusParts.push(`Indices (${state.indicesSourceType === "twelvedata" ? "Twelve Data" : "Finnhub"})`);
    }
    if (state.isLiveQuotes) statusParts.push("Finnhub Quotes");
    if (state.isLiveNews) statusParts.push("News");
    if (state.isLiveHistory) statusParts.push("Twelve Data OHLCV");
    if (state.isLiveDividends) statusParts.push("Live Dividends");

    if (statusParts.length > 0) {
        badge.textContent = `Synced ${nowStr} • ${statusParts.join(" + ")}`;
        badge.className = "badge live";
        setBanner(`Synced at ${nowStr}: ${statusParts.join(" • ")} across ${state.watchlist.length} watchlist stocks.`, "success");
    } else {
        badge.textContent = `Sync Attempted ${nowStr}`;
        badge.className = "badge warning";
        setBanner("API requests completed with no new live records returned (check key permissions or rate limits).", "warning");
    }

    renderAll();
}

async function fetchIndicesFromApi(range = "1M") {
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1M"];
    const indexKeys = Object.keys(DEMO_INDICES);

    // Prefer Twelve Data time_series for full historical & intraday index ETF series (DIA, QQQ, SPY)
    if (state.twelveDataKey) {
        let anyTwelveSuccess = false;
        await Promise.allSettled(indexKeys.map(async (idxKey) => {
            const meta = DEMO_INDICES[idxKey];
            const sym = meta.proxySymbol;
            try {
                const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(cfg.interval)}&outputsize=${cfg.outputsize}&apikey=${encodeURIComponent(state.twelveDataKey)}`;
                const res = await fetch(url);
                if (!res.ok) return;
                const data = await res.json();
                if (data.status === "error" || !Array.isArray(data.values) || data.values.length === 0) return;

                const ordered = [...data.values].reverse();
                const filtered = filterValuesByRange(ordered, range);
                if (filtered.length > 0) {
                    const labels = filtered.map(v => String(v.datetime || "").slice(0, 16));
                    const closes = filtered.map(v => parseFloat(v.close)).filter(n => Number.isFinite(n));
                    if (closes.length > 0) {
                        const first = closes[0];
                        const pctSeries = closes.map(c => Number((((c - first) / first) * 100).toFixed(2)));
                        state.liveIndicesSeries[`${idxKey}_${range}`] = {
                            labels,
                            closes,
                            pctSeries,
                            source: "Twelve Data"
                        };
                        anyTwelveSuccess = true;
                    }
                }
            } catch (e) {
                // Ignore individual index fetch failure
            }
        }));

        if (anyTwelveSuccess) {
            state.indicesSourceType = "twelvedata";
            return;
        }
    }

    // Fallback to Finnhub live quote / candles for DIA, QQQ, SPY
    if (state.finnhubKey) {
        let anyFinnhubSuccess = false;
        const nowSec = Math.floor(Date.now() / 1000);
        const fromSec = nowSec - (cfg.lookbackDays * 86400);
        const resolution = (range === "1D" || range === "5D") ? "60" : "D";

        await Promise.allSettled(indexKeys.map(async (idxKey) => {
            const meta = DEMO_INDICES[idxKey];
            const sym = meta.proxySymbol;
            try {
                const candleUrl = `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(sym)}&resolution=${resolution}&from=${fromSec}&to=${nowSec}&token=${encodeURIComponent(state.finnhubKey)}`;
                const cRes = await fetch(candleUrl);
                if (cRes.ok) {
                    const cData = await cRes.json();
                    if (cData.s === "ok" && Array.isArray(cData.c) && cData.c.length > 0) {
                        const labels = cData.t.map(ts => {
                            const dt = new Date(ts * 1000);
                            return resolution === "60"
                                ? `${dt.getMonth() + 1}/${dt.getDate()} ${dt.getHours()}:00`
                                : dt.toISOString().slice(0, 10);
                        });
                        const first = cData.c[0];
                        const pctSeries = cData.c.map(c => Number((((c - first) / first) * 100).toFixed(2)));
                        state.liveIndicesSeries[`${idxKey}_${range}`] = {
                            labels,
                            closes: cData.c,
                            pctSeries,
                            source: "Finnhub"
                        };
                        anyFinnhubSuccess = true;
                        return;
                    }
                }

                // If candle endpoint is restricted on free tier, use /quote dp & pc as live anchor point
                const qUrl = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}&token=${encodeURIComponent(state.finnhubKey)}`;
                const qRes = await fetch(qUrl);
                if (qRes.ok) {
                    const qData = await qRes.json();
                    if (qData && typeof qData.c === "number" && qData.c > 0) {
                        const dp = typeof qData.dp === "number" ? Number(qData.dp.toFixed(2)) : 0;
                        state.liveIndicesSeries[`${idxKey}_${range}`] = {
                            labels: ["Prev Close", "Live"],
                            closes: [qData.pc || qData.c, qData.c],
                            pctSeries: [0, dp],
                            latestPrice: qData.c,
                            source: "Finnhub Quote"
                        };
                        anyFinnhubSuccess = true;
                    }
                }
            } catch (e) {
                // Ignore error
            }
        }));

        if (anyFinnhubSuccess) {
            state.indicesSourceType = "finnhub";
        }
    }
}

async function fetchFinnhubQuote(symbol) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(state.finnhubKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && typeof data.c === "number" && data.c > 0) {
            state.quotes[symbol] = {
                ...(state.quotes[symbol] || {}),
                name: getCompanyName(symbol),
                price: data.c,
                change: data.d ?? 0,
                changePercent: data.dp ?? 0,
                high: data.h ?? data.c,
                low: data.l ?? data.c,
                prevClose: data.pc ?? data.c,
                isLive: true
            };
            state.isLiveQuotes = true;
        }
    } catch (err) {
        console.warn(`Finnhub quote error for ${symbol}:`, err);
    }
}

async function fetchFinnhubNews(symbol) {
    try {
        const to = new Date().toISOString().slice(0, 10);
        const fromDate = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
        const res = await fetch(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${fromDate}&to=${to}&token=${encodeURIComponent(state.finnhubKey)}`);
        if (!res.ok) return;
        const articles = await res.json();
        if (Array.isArray(articles) && articles.length > 0) {
            const formatted = articles.slice(0, 3).map(a => ({
                symbol,
                source: a.source || "Finnhub",
                headline: a.headline,
                summary: a.summary || "Click to read full article.",
                url: a.url,
                datetime: a.datetime || Math.floor(Date.now() / 1000)
            }));
            state.news = [
                ...formatted,
                ...state.news.filter(n => n.symbol !== symbol)
            ];
            state.isLiveNews = true;
        }
    } catch (err) {
        console.warn(`Finnhub news error for ${symbol}:`, err);
    }
}

async function fetchFinnhubDividendMetric(symbol) {
    try {
        const res = await fetch(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(symbol)}&metric=all&token=${encodeURIComponent(state.finnhubKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        const m = data?.metric;
        if (!m) return;

        const annualDiv = Number(m.dividendPerShareAnnual ?? m.dividendsPerShareTTM ?? 0);
        const payout = Number(m.payoutRatioTTM ?? m.payoutRatioAnnual ?? 0);
        const cagr5Y = Number(m.dividendGrowthRate5Y ?? 0);
        const currentPrice = state.quotes[symbol]?.price || DEMO_QUOTES[symbol]?.price || 100;
        const computedYield = annualDiv > 0
            ? (annualDiv / currentPrice) * 100
            : Number(m.currentDividendYieldTTM ?? m.dividendYieldIndicatedAnnual ?? 0);

        const prev = state.dividends[symbol] || getDividendProfile(symbol, currentPrice);
        state.dividends[symbol] = {
            ...prev,
            annualDividend: annualDiv > 0 ? annualDiv : prev.annualDividend,
            dividendYield: computedYield > 0 ? computedYield : prev.dividendYield,
            frequency: annualDiv > 0 ? (prev.frequency && prev.frequency !== "None" ? prev.frequency : "Quarterly") : "None",
            payoutRatio: payout > 0 ? payout : prev.payoutRatio,
            fiveYearCagr: cagr5Y !== 0 ? cagr5Y : prev.fiveYearCagr,
            isPayer: annualDiv > 0 || computedYield > 0 || prev.isPayer,
            isLiveApi: true,
            source: "Finnhub"
        };
        state.isLiveDividends = true;
    } catch (err) {
        console.warn(`Finnhub dividend metric error for ${symbol}:`, err);
    }
}

async function fetchTwelveDataDividends(symbol) {
    try {
        const res = await fetch(`https://api.twelvedata.com/dividends?symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(state.twelveDataKey)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "error" || !Array.isArray(data.dividends) || data.dividends.length === 0) return;

        const sorted = [...data.dividends].sort((a, b) => new Date(b.ex_date || 0) - new Date(a.ex_date || 0));
        const latest = sorted[0];
        const recentFour = sorted.slice(0, 4);
        const sumRecent = recentFour.reduce((acc, item) => acc + (parseFloat(item.amount) || 0), 0);
        const latestAmt = parseFloat(latest.amount) || 0;
        const annualDividend = sumRecent > 0 ? sumRecent : latestAmt * 4;
        const currentPrice = state.quotes[symbol]?.price || DEMO_QUOTES[symbol]?.price || 100;
        const dividendYield = currentPrice > 0 ? (annualDividend / currentPrice) * 100 : 0;

        const prev = state.dividends[symbol] || getDividendProfile(symbol, currentPrice);
        state.dividends[symbol] = {
            ...prev,
            annualDividend,
            dividendYield,
            frequency: recentFour.length >= 2 ? "Quarterly" : prev.frequency,
            exDividendDate: latest.ex_date || prev.exDividendDate,
            payDate: latest.payment_date || prev.payDate,
            isPayer: annualDividend > 0,
            isLiveApi: true,
            source: "Twelve Data"
        };
        state.isLiveDividends = true;
    } catch (err) {
        console.warn(`Twelve Data dividend error for ${symbol}:`, err);
    }
}

function filterValuesByRange(valuesAsc, range) {
    if (!Array.isArray(valuesAsc) || valuesAsc.length === 0) return [];
    const now = new Date();

    if (range === "1D") {
        return valuesAsc.slice(-24);
    }
    if (range === "5D") {
        return valuesAsc.slice(-40);
    }
    if (range === "1M") {
        const cutoff = new Date(now);
        cutoff.setDate(now.getDate() - 31);
        const filtered = valuesAsc.filter(v => new Date(v.datetime) >= cutoff);
        return filtered.length >= 5 ? filtered : valuesAsc.slice(-22);
    }
    if (range === "YTD") {
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const filtered = valuesAsc.filter(v => new Date(v.datetime) >= startOfYear);
        return filtered.length >= 5 ? filtered : valuesAsc;
    }
    if (range === "1Y") {
        const cutoff = new Date(now);
        cutoff.setFullYear(now.getFullYear() - 1);
        const filtered = valuesAsc.filter(v => new Date(v.datetime) >= cutoff);
        return filtered.length >= 10 ? filtered : valuesAsc.slice(-252);
    }
    if (range === "5Y") {
        const cutoff = new Date(now);
        cutoff.setFullYear(now.getFullYear() - 5);
        const filtered = valuesAsc.filter(v => new Date(v.datetime) >= cutoff);
        return filtered.length >= 10 ? filtered : valuesAsc;
    }
    if (range === "10Y") {
        const cutoff = new Date(now);
        cutoff.setFullYear(now.getFullYear() - 10);
        const filtered = valuesAsc.filter(v => new Date(v.datetime) >= cutoff);
        return filtered.length >= 10 ? filtered : valuesAsc;
    }
    return valuesAsc;
}

async function fetchTwelveDataSeries(symbol, range = "1Y") {
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1Y"];
    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(cfg.interval)}&outputsize=${cfg.outputsize}&apikey=${encodeURIComponent(state.twelveDataKey)}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "error" || !Array.isArray(data.values) || data.values.length === 0) return;

        const ascending = [...data.values].reverse();
        const filtered = filterValuesByRange(ascending, range);
        if (filtered.length < 2) return;

        const labels = [];
        const prices = [];
        const dailyReturns = [null];

        filtered.forEach((v, idx) => {
            const closeVal = parseFloat(v.close);
            if (!Number.isFinite(closeVal)) return;
            const dtStr = String(v.datetime || "");
            labels.push((range === "1D" || range === "5D") ? dtStr.slice(5, 16) : dtStr.slice(0, 10));
            prices.push(Number(closeVal.toFixed(2)));
            if (prices.length > 1) {
                const prev = prices[prices.length - 2];
                const pct = prev !== 0 ? ((prices[prices.length - 1] - prev) / prev) * 100 : 0;
                dailyReturns.push(Number(pct.toFixed(2)));
            }
        });

        if (!state.historical[symbol]) state.historical[symbol] = {};
        state.historical[symbol][range] = {
            labels,
            prices,
            dailyReturns,
            isReal: true,
            sourceLabel: "Twelve Data Live"
        };
        state.isLiveHistory = true;
    } catch (err) {
        console.warn(`Twelve Data series error for ${symbol} (${range}):`, err);
    }
}

function renderAll() {
    renderWatchlistControls();
    renderQuoteCards();
    renderIndicesChart();
    renderStockPriceChart();
    renderDailyReturnsChart();
    renderSummaryTable();
    renderDividendsSection();
    renderNews();
}

function renderWatchlistControls() {
    document.getElementById("watchlistCount").textContent = `${state.watchlist.length} ${state.watchlist.length === 1 ? "stock" : "stocks"} in watchlist`;
    renderWatchlistChips();

    const tickerSelect = document.getElementById("tickerSelect");
    tickerSelect.innerHTML = state.watchlist.map(sym =>
        `<option value="${sym}" ${sym === state.selectedTicker ? "selected" : ""}>${sym} — ${getCompanyName(sym)}</option>`
    ).join("");

    const newsFilter = document.getElementById("newsFilter");
    const currentNewsFilter = state.newsFilter === "ALL" || state.watchlist.includes(state.newsFilter) ? state.newsFilter : "ALL";
    state.newsFilter = currentNewsFilter;
    newsFilter.innerHTML = `<option value="ALL" ${currentNewsFilter === "ALL" ? "selected" : ""}>All Watchlist Stocks</option>` +
        state.watchlist.map(sym => `<option value="${sym}" ${sym === currentNewsFilter ? "selected" : ""}>${sym}</option>`).join("");

    const calcSelect = document.getElementById("calcTickerSelect");
    if (!state.watchlist.includes(state.calcTicker)) {
        state.calcTicker = state.watchlist[0];
    }
    calcSelect.innerHTML = state.watchlist.map(sym => {
        const div = state.dividends[sym] || getDividendProfile(sym, state.quotes[sym]?.price);
        return `<option value="${sym}" ${sym === state.calcTicker ? "selected" : ""}>${sym} (${div.dividendYield.toFixed(2)}% yield)</option>`;
    }).join("");
}

function renderWatchlistChips() {
    const container = document.getElementById("watchlistChips");
    container.innerHTML = state.watchlist.map(sym => {
        const isSelected = sym === state.selectedTicker;
        return `
            <div class="ticker-chip ${isSelected ? "selected" : ""}" data-sym="${sym}">
                <span>${sym}</span>
                <button type="button" class="chip-remove" data-remove="${sym}" title="Remove ${sym}">×</button>
            </div>
        `;
    }).join("");

    container.querySelectorAll(".ticker-chip").forEach(chip => {
        chip.addEventListener("click", (e) => {
            if (e.target.closest(".chip-remove")) return;
            const sym = chip.getAttribute("data-sym");
            state.selectedTicker = sym;
            document.getElementById("tickerSelect").value = sym;
            renderWatchlistChips();
            renderQuoteCards();
            renderStockPriceChart();
            renderDailyReturnsChart();
            renderSummaryTable();
        });
    });

    container.querySelectorAll(".chip-remove").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const sym = btn.getAttribute("data-remove");
            removeTickerFromWatchlist(sym);
        });
    });
}

function renderQuoteCards() {
    const grid = document.getElementById("quotesGrid");
    grid.innerHTML = state.watchlist.map(sym => {
        const q = state.quotes[sym] || { name: getCompanyName(sym), price: 0, change: 0, changePercent: 0, high: 0, low: 0, isLive: false };
        const div = state.dividends[sym] || getDividendProfile(sym, q.price);
        const isUp = (q.change ?? 0) >= 0;
        const isSelected = sym === state.selectedTicker;
        return `
            <div class="quote-card ${isSelected ? "active-card" : ""}" data-symbol="${sym}">
                <div class="quote-top">
                    <div>
                        <div class="quote-symbol">
                            ${sym}
                            ${q.isLive ? '<span class="live-dot" title="Live Finnhub Quote"></span>' : ""}
                        </div>
                        <div class="quote-name">${q.name}</div>
                    </div>
                    <span class="quote-change ${isUp ? "up" : "down"}">
                        ${isUp ? "+" : ""}${Number(q.changePercent).toFixed(2)}%
                    </span>
                </div>
                <div class="quote-price">$${Number(q.price).toFixed(2)}</div>
                <div class="quote-meta">
                    <span>${isUp ? "+" : ""}${Number(q.change).toFixed(2)}</span>
                    <span>H: $${Number(q.high).toFixed(2)} • L: $${Number(q.low).toFixed(2)}</span>
                </div>
                <div class="quote-div-pill">
                    <span>Div Yield: ${div.dividendYield.toFixed(2)}%</span>
                    <span>${div.annualDividend > 0 ? `$${div.annualDividend.toFixed(2)}/yr` : "No Div"}</span>
                </div>
            </div>
        `;
    }).join("");

    grid.querySelectorAll(".quote-card").forEach(card => {
        card.addEventListener("click", () => {
            const sym = card.getAttribute("data-symbol");
            state.selectedTicker = sym;
            document.getElementById("tickerSelect").value = sym;
            renderWatchlistChips();
            renderQuoteCards();
            renderStockPriceChart();
            renderDailyReturnsChart();
            renderSummaryTable();
        });
    });
}

function renderIndicesChart() {
    const cfg = RANGE_CONFIG[state.indicesRange] || RANGE_CONFIG["1M"];
    document.getElementById("indicesSectionTitle").textContent = `2. Major Market Indices (${cfg.label} Trend)`;

    const badge = document.getElementById("indicesDataBadge");
    const indexKeys = Object.keys(DEMO_INDICES);
    const availableSeries = indexKeys
        .map(k => ({ key: k, meta: DEMO_INDICES[k], series: state.liveIndicesSeries[`${k}_${state.indicesRange}`] }))
        .filter(item => item.series && Array.isArray(item.series.pctSeries) && item.series.pctSeries.length > 0);

    const palette = getChartThemePalette();
    const ctx = document.getElementById("indicesChart").getContext("2d");
    if (state.charts.indices) state.charts.indices.destroy();

    if (availableSeries.length === 0) {
        badge.textContent = `API Sync Pending • Enter Twelve Data or Finnhub Key & Sync for ${cfg.shortLabel}`;
        badge.className = "badge warning";

        state.charts.indices = new Chart(ctx, {
            type: "line",
            data: {
                labels: ["No API Index Data"],
                datasets: []
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: palette.textColor, font: { size: palette.legendFontSize } } },
                    title: {
                        display: true,
                        text: `No placeholder data used. Enter a Twelve Data or Finnhub API key and click "Sync All Watchlist Stocks" to load DIA, QQQ, and SPY (${cfg.label}).`,
                        color: palette.textColor,
                        font: { size: Math.round(13 * (state.fontSize === "xlarge" ? 1.2 : 1)) }
                    }
                },
                scales: {
                    x: { ticks: { color: palette.tickColor, font: { size: palette.tickFontSize } }, grid: { color: palette.gridColor } },
                    y: { ticks: { color: palette.tickColor, font: { size: palette.tickFontSize } }, grid: { color: palette.gridColor } }
                }
            }
        });
        return;
    }

    const sourceNames = [...new Set(availableSeries.map(s => s.series.source))].join(" + ");
    badge.textContent = `Live API (${sourceNames}) • ${cfg.shortLabel} % Return`;
    badge.className = "badge live";

    const masterLabels = availableSeries[0].series.labels;
    const datasets = availableSeries.map(({ meta, series }) => ({
        label: `${meta.label} (${cfg.shortLabel} %)`,
        data: series.pctSeries,
        borderColor: meta.color,
        backgroundColor: meta.color,
        borderWidth: 2,
        pointRadius: series.pctSeries.length <= 5 ? 4 : 0,
        tension: 0
    }));

    state.charts.indices = new Chart(ctx, {
        type: "line",
        data: { labels: masterLabels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: { position: "top", labels: { color: palette.textColor, font: { size: palette.legendFontSize } } },
                tooltip: {
                    backgroundColor: palette.tooltipBg,
                    callbacks: {
                        label: (c) => `${c.dataset.label}: ${c.parsed.y >= 0 ? "+" : ""}${c.parsed.y}%`
                    }
                }
            },
            scales: {
                x: {
                    ticks: { color: palette.tickColor, maxTicksLimit: 10, font: { size: palette.tickFontSize } },
                    grid: { color: palette.gridColor }
                },
                y: {
                    ticks: {
                        color: palette.tickColor,
                        font: { size: palette.tickFontSize },
                        callback: (v) => `${v}%`
                    },
                    grid: { color: palette.gridColor }
                }
            }
        }
    });
}

function getSeriesFor(symbol, range) {
    ensureStockSeeded(symbol);
    if (state.historical[symbol]?.[range]) {
        return state.historical[symbol][range];
    }
    const anchor = state.quotes[symbol]?.price || null;
    const generated = generatePlaceholderSeries(symbol, range, anchor);
    if (!state.historical[symbol]) state.historical[symbol] = {};
    state.historical[symbol][range] = generated;
    return generated;
}

function renderStockPriceChart() {
    const sym = state.selectedTicker;
    const range = state.priceRange;
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1Y"];
    const series = getSeriesFor(sym, range);
    const palette = getChartThemePalette();
    const isDark = state.theme === "dark";

    document.getElementById("priceChartTitle").textContent = `${sym} — Daily Close Price (${cfg.label})`;

    const histBadge = document.getElementById("historySourceBadge");
    if (series.isReal) {
        histBadge.textContent = `Live OHLCV (${series.sourceLabel} • ${cfg.shortLabel})`;
        histBadge.className = "badge live";
    } else {
        histBadge.textContent = `Simulated Placeholder (${cfg.shortLabel} • Connect Twelve Data Key for Real OHLCV)`;
        histBadge.className = "badge warning";
    }

    const ctx = document.getElementById("stockPriceChart").getContext("2d");
    if (state.charts.price) state.charts.price.destroy();

    const lineColor = isDark ? "#60a5fa" : "#2563eb";
    const fillColor = isDark ? "rgba(96, 165, 250, 0.14)" : "rgba(37, 99, 235, 0.08)";

    state.charts.price = new Chart(ctx, {
        type: "line",
        data: {
            labels: series.labels,
            datasets: [{
                label: `${sym} Close ($)`,
                data: series.prices,
                borderColor: lineColor,
                backgroundColor: fillColor,
                borderWidth: 2,
                fill: true,
                pointRadius: series.prices.length > 60 ? 0 : 2,
                tension: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: palette.tooltipBg,
                    callbacks: { label: (c) => `$${Number(c.parsed.y).toFixed(2)}` }
                }
            },
            scales: {
                x: {
                    ticks: { color: palette.tickColor, maxTicksLimit: 9, font: { size: palette.tickFontSize } },
                    grid: { color: palette.gridColor }
                },
                y: {
                    ticks: {
                        color: palette.tickColor,
                        font: { size: palette.tickFontSize },
                        callback: (v) => `$${v}`
                    },
                    grid: { color: palette.gridColor }
                }
            }
        }
    });
}

function renderDailyReturnsChart() {
    const sym = state.selectedTicker;
    const range = state.returnsRange;
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1Y"];
    const series = getSeriesFor(sym, range);
    const palette = getChartThemePalette();
    const isDark = state.theme === "dark";

    document.getElementById("returnsChartTitle").textContent = `${sym} — Daily Returns (%) (${cfg.label})`;

    const returnsData = series.dailyReturns.map(v => v ?? 0);
    const posColor = isDark ? "#4ade80" : "#16a34a";
    const negColor = isDark ? "#f87171" : "#dc2626";
    const colors = returnsData.map(v => v >= 0 ? posColor : negColor);

    const ctx = document.getElementById("dailyReturnsChart").getContext("2d");
    if (state.charts.returns) state.charts.returns.destroy();

    state.charts.returns = new Chart(ctx, {
        type: "bar",
        data: {
            labels: series.labels,
            datasets: [{
                label: "Daily Return (%)",
                data: returnsData,
                backgroundColor: colors,
                borderRadius: 2,
                tension: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: palette.tooltipBg,
                    callbacks: { label: (c) => `${c.parsed.y >= 0 ? "+" : ""}${Number(c.parsed.y).toFixed(2)}%` }
                }
            },
            scales: {
                x: {
                    ticks: { color: palette.tickColor, maxTicksLimit: 9, font: { size: palette.tickFontSize } },
                    grid: { color: palette.gridColor }
                },
                y: {
                    ticks: {
                        color: palette.tickColor,
                        font: { size: palette.tickFontSize },
                        callback: (v) => `${v}%`
                    },
                    grid: { color: palette.gridColor }
                }
            }
        }
    });
}

function computeStats(returnsArray) {
    const valid = returnsArray.filter(v => typeof v === "number" && !Number.isNaN(v));
    if (valid.length === 0) return { mean: 0, std: 0, min: 0, max: 0 };
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
    const variance = valid.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / valid.length;
    const std = Math.sqrt(variance);
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    return { mean, std, min, max };
}

function renderSummaryTable() {
    const range = state.returnsRange;
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1Y"];
    document.getElementById("summaryTableTitle").textContent = `Daily Returns Summary Statistics (${cfg.label})`;

    const tbody = document.querySelector("#summaryTable tbody");
    let anyReal = false;

    const rowsHtml = state.watchlist.map(sym => {
        const series = getSeriesFor(sym, range);
        if (series.isReal) anyReal = true;
        const s = computeStats(series.dailyReturns);
        const isSelected = sym === state.selectedTicker;
        return `
            <tr class="${isSelected ? "highlight-row" : ""}">
                <td><strong>${sym}</strong></td>
                <td><span class="badge ${series.isReal ? "live" : "warning"}">${series.sourceLabel}</span></td>
                <td class="${s.mean >= 0 ? "text-green" : "text-red"}">${s.mean >= 0 ? "+" : ""}${s.mean.toFixed(3)}%</td>
                <td>${s.std.toFixed(3)}%</td>
                <td class="text-red">${s.min.toFixed(2)}%</td>
                <td class="text-green">+${s.max.toFixed(2)}%</td>
            </tr>
        `;
    }).join("");

    tbody.innerHTML = rowsHtml;
    document.getElementById("statsSourceNote").textContent = anyReal
        ? `Showing ${cfg.label} statistics (live Twelve Data where synced)`
        : `Source: Simulated Placeholder Series (${cfg.label})`;
}

function renderDividendsSection() {
    refreshAllDividendProfiles();

    const badge = document.getElementById("dividendSourceBadge");
    if (state.isLiveDividends) {
        badge.textContent = "Live API Dividend Data Synced";
        badge.className = "badge live";
    } else {
        badge.textContent = "Reference Snapshot • Connect Finnhub or Twelve Data for Live Dividends";
        badge.className = "badge";
    }

    const profiles = state.watchlist.map(sym => ({
        symbol: sym,
        ...(state.dividends[sym] || getDividendProfile(sym, state.quotes[sym]?.price))
    }));

    const payers = profiles.filter(p => p.isPayer);
    const avgYield = profiles.length > 0
        ? profiles.reduce((acc, p) => acc + p.dividendYield, 0) / profiles.length
        : 0;
    const highestPayer = [...profiles].sort((a, b) => b.dividendYield - a.dividendYield)[0];

    const kpiGrid = document.getElementById("dividendKpiGrid");
    kpiGrid.innerHTML = `
        <div class="div-kpi-card">
            <div class="div-kpi-label">Avg Watchlist Yield</div>
            <div class="div-kpi-value">${avgYield.toFixed(2)}%</div>
            <div class="div-kpi-sub">Across ${profiles.length} watchlist stocks</div>
        </div>
        <div class="div-kpi-card">
            <div class="div-kpi-label">Dividend Payers</div>
            <div class="div-kpi-value">${payers.length} / ${profiles.length}</div>
            <div class="div-kpi-sub">${profiles.length - payers.length} non-dividend stocks</div>
        </div>
        <div class="div-kpi-card">
            <div class="div-kpi-label">Highest Yielding Stock</div>
            <div class="div-kpi-value">${highestPayer ? `${highestPayer.symbol} (${highestPayer.dividendYield.toFixed(2)}%)` : "—"}</div>
            <div class="div-kpi-sub">${highestPayer && highestPayer.annualDividend > 0 ? `$${highestPayer.annualDividend.toFixed(2)}/sh annual payout` : "No active payer"}</div>
        </div>
    `;

    renderDividendYieldChart(profiles);
    renderDividendCalculator();

    const filteredProfiles = profiles.filter(p => {
        if (state.dividendFilter === "PAYERS") return p.isPayer;
        if (state.dividendFilter === "NON_PAYERS") return !p.isPayer;
        return true;
    });

    const tbody = document.querySelector("#dividendsTable tbody");
    tbody.innerHTML = filteredProfiles.map(p => {
        const isSelected = p.symbol === state.calcTicker;
        return `
            <tr class="${isSelected ? "highlight-row" : ""}">
                <td><strong>${p.symbol}</strong> <span class="muted-sub">• ${getCompanyName(p.symbol)}</span></td>
                <td><span class="status-pill ${p.isPayer ? "payer" : "non-payer"}">${p.isPayer ? "Dividend Payer" : "No Dividend"}</span></td>
                <td>$${p.annualDividend.toFixed(2)}</td>
                <td class="${p.dividendYield > 0 ? "text-green" : ""}">${p.dividendYield.toFixed(2)}%</td>
                <td>${p.frequency}</td>
                <td>${p.exDividendDate || "—"}</td>
                <td>${p.payDate || "—"}</td>
                <td>${p.payoutRatio > 0 ? `${Number(p.payoutRatio).toFixed(1)}%` : "—"}</td>
                <td>${p.fiveYearCagr !== 0 ? `${p.fiveYearCagr > 0 ? "+" : ""}${Number(p.fiveYearCagr).toFixed(1)}%` : "—"}</td>
            </tr>
        `;
    }).join("");
}

function renderDividendYieldChart(profiles) {
    const palette = getChartThemePalette();
    const isDark = state.theme === "dark";
    const ctx = document.getElementById("dividendYieldChart").getContext("2d");
    if (state.charts.dividendYield) state.charts.dividendYield.destroy();

    const barColor = isDark ? "#38bdf8" : "#0284c7";

    state.charts.dividendYield = new Chart(ctx, {
        type: "bar",
        data: {
            labels: profiles.map(p => p.symbol),
            datasets: [{
                label: "Dividend Yield (%)",
                data: profiles.map(p => Number(p.dividendYield.toFixed(2))),
                backgroundColor: barColor,
                borderRadius: 4,
                tension: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: palette.tooltipBg,
                    callbacks: { label: (c) => `Yield: ${Number(c.parsed.y).toFixed(2)}%` }
                }
            },
            scales: {
                x: {
                    ticks: { color: palette.tickColor, font: { size: palette.tickFontSize } },
                    grid: { color: palette.gridColor }
                },
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: palette.tickColor,
                        font: { size: palette.tickFontSize },
                        callback: (v) => `${v}%`
                    },
                    grid: { color: palette.gridColor }
                }
            }
        }
    });
}

function renderDividendCalculator() {
    const sym = state.calcTicker;
    const price = state.quotes[sym]?.price || DEMO_QUOTES[sym]?.price || 100;
    const div = state.dividends[sym] || getDividendProfile(sym, price);
    const amount = state.calcAmount;

    const estShares = price > 0 ? amount / price : 0;
    const estAnnualIncome = estShares * div.annualDividend;
    const estQuarterlyIncome = estAnnualIncome / 4;

    document.getElementById("calcResultsBox").innerHTML = `
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Shares (@ $${Number(price).toFixed(2)})</span>
            <span class="calc-metric-val">${estShares.toFixed(2)}</span>
        </div>
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Quarterly Income</span>
            <span class="calc-metric-val">$${estQuarterlyIncome.toFixed(2)}</span>
        </div>
        <div class="calc-metric-item">
            <span class="calc-metric-label">Est. Annual Income</span>
            <span class="calc-metric-val">$${estAnnualIncome.toFixed(2)}</span>
        </div>
    `;
}

function renderNews() {
    const grid = document.getElementById("newsGrid");
    const allowedSet = new Set(state.watchlist);
    const filtered = state.news.filter(n => {
        if (!allowedSet.has(n.symbol)) return false;
        if (state.newsFilter === "ALL") return true;
        return n.symbol === state.newsFilter;
    });

    if (filtered.length === 0) {
        grid.innerHTML = `<div class="card"><p class="hint">No news items available for the current filter. Click "Sync All Watchlist Stocks" with a Finnhub key to load live headlines.</p></div>`;
        return;
    }

    grid.innerHTML = filtered.slice(0, 9).map(item => {
        const dateStr = item.datetime ? new Date(item.datetime * 1000).toLocaleString() : "Recent";
        return `
            <article class="news-card">
                <div>
                    <div class="news-header">
                        <span class="news-ticker">${item.symbol}</span>
                        <span class="news-source">${item.source}</span>
                    </div>
                    <h3 class="news-title"><a href="${item.url}" target="_blank" rel="noopener noreferrer">${item.headline}</a></h3>
                    <p class="news-summary">${item.summary}</p>
                </div>
                <div class="news-footer">${dateStr}</div>
            </article>
        `;
    }).join("");
}

document.addEventListener("DOMContentLoaded", init);
