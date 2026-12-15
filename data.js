const DEFAULT_WATCHLIST = ["AAPL", "NVDA", "GOOGL", "AMZN", "META"];
const SUPPORTED_RANGES = ["1D", "5D", "1M", "YTD", "1Y", "5Y", "10Y"];

const RANGE_CONFIG = {
    "1D":  { label: "1 Day",          shortLabel: "1D",  points: 24,  interval: "1h",  outputsize: 30,   lookbackDays: 2,    annualizationFactor: 252 },
    "5D":  { label: "5 Days",         shortLabel: "5D",  points: 40,  interval: "1h",  outputsize: 120,  lookbackDays: 8,    annualizationFactor: 252 },
    "1M":  { label: "1 Month",        shortLabel: "1M",  points: 22,  interval: "1day", outputsize: 35,  lookbackDays: 38,   annualizationFactor: 252 },
    "YTD": { label: "Year to Date",   shortLabel: "YTD", points: 45,  interval: "1day", outputsize: 270, lookbackDays: 280,  annualizationFactor: 252 },
    "1Y":  { label: "1 Year",         shortLabel: "1Y",  points: 52,  interval: "1day", outputsize: 270, lookbackDays: 380,  annualizationFactor: 252 },
    "5Y":  { label: "5 Years",        shortLabel: "5Y",  points: 60,  interval: "1week", outputsize: 280, lookbackDays: 1900, annualizationFactor: 52 },
    "10Y": { label: "10 Years",       shortLabel: "10Y", points: 60,  interval: "1week", outputsize: 550, lookbackDays: 3750, annualizationFactor: 52 }
};

const SYMBOL_CATALOG = [
    { symbol: "AAPL", name: "Apple Inc.", exchange: "NASDAQ", sector: "Technology" },
    { symbol: "NVDA", name: "NVIDIA Corp.", exchange: "NASDAQ", sector: "Semiconductors" },
    { symbol: "GOOGL", name: "Alphabet Inc.", exchange: "NASDAQ", sector: "Internet & Media" },
    { symbol: "AMZN", name: "Amazon.com Inc.", exchange: "NASDAQ", sector: "E-Commerce & Cloud" },
    { symbol: "META", name: "Meta Platforms Inc.", exchange: "NASDAQ", sector: "Social & AI" },
    { symbol: "MSFT", name: "Microsoft Corp.", exchange: "NASDAQ", sector: "Enterprise Software & Cloud" },
    { symbol: "TSLA", name: "Tesla Inc.", exchange: "NASDAQ", sector: "EV & Clean Energy" },
    { symbol: "AMD", name: "Advanced Micro Devices", exchange: "NASDAQ", sector: "Semiconductors" },
    { symbol: "AVGO", name: "Broadcom Inc.", exchange: "NASDAQ", sector: "Semiconductors & Software" },
    { symbol: "NFLX", name: "Netflix Inc.", exchange: "NASDAQ", sector: "Streaming Media" },
    { symbol: "CRM", name: "Salesforce Inc.", exchange: "NYSE", sector: "Cloud CRM" },
    { symbol: "ORCL", name: "Oracle Corp.", exchange: "NYSE", sector: "Enterprise Cloud" },
    { symbol: "PLTR", name: "Palantir Technologies", exchange: "NASDAQ", sector: "Data & AI Software" },
    { symbol: "COIN", name: "Coinbase Global Inc.", exchange: "NASDAQ", sector: "Crypto Exchange" },
    { symbol: "JPM", name: "JPMorgan Chase & Co.", exchange: "NYSE", sector: "Banking" },
    { symbol: "BAC", name: "Bank of America Corp.", exchange: "NYSE", sector: "Banking" },
    { symbol: "V", name: "Visa Inc.", exchange: "NYSE", sector: "Payments" },
    { symbol: "MA", name: "Mastercard Inc.", exchange: "NYSE", sector: "Payments" },
    { symbol: "JNJ", name: "Johnson & Johnson", exchange: "NYSE", sector: "Healthcare" },
    { symbol: "UNH", name: "UnitedHealth Group", exchange: "NYSE", sector: "Healthcare" },
    { symbol: "LLY", name: "Eli Lilly and Co.", exchange: "NYSE", sector: "Pharmaceuticals" },
    { symbol: "XOM", name: "Exxon Mobil Corp.", exchange: "NYSE", sector: "Energy" },
    { symbol: "COST", name: "Costco Wholesale Corp.", exchange: "NASDAQ", sector: "Retail" },
    { symbol: "WMT", name: "Walmart Inc.", exchange: "NYSE", sector: "Retail" },
    { symbol: "DIS", name: "The Walt Disney Co.", exchange: "NYSE", sector: "Entertainment" },
    { symbol: "KO", name: "The Coca-Cola Co.", exchange: "NYSE", sector: "Beverages" },
    { symbol: "PG", name: "Procter & Gamble Co.", exchange: "NYSE", sector: "Consumer Staples" },
    { symbol: "HD", name: "The Home Depot Inc.", exchange: "NYSE", sector: "Home Improvement" }
];

const DEMO_QUOTES = {
    AAPL:  { name: "Apple Inc.", price: 228.45, change: 2.84, changePercent: 1.26, high: 229.90, low: 225.80, prevClose: 225.61 },
    NVDA:  { name: "NVIDIA Corp.", price: 138.20, change: 4.15, changePercent: 3.10, high: 139.50, low: 134.10, prevClose: 134.05 },
    GOOGL: { name: "Alphabet Inc.", price: 174.60, change: -0.92, changePercent: -0.52, high: 176.30, low: 173.85, prevClose: 175.52 },
    AMZN:  { name: "Amazon.com Inc.", price: 189.35, change: 1.78, changePercent: 0.95, high: 190.40, low: 187.20, prevClose: 187.57 },
    META:  { name: "Meta Platforms Inc.", price: 584.10, change: 6.45, changePercent: 1.12, high: 587.00, low: 577.90, prevClose: 577.65 }
};

// Reference metadata for Major Market Indices (populated from live API when key is provided)
const DEMO_INDICES = {
    DIA: { label: "Dow 30 (DIA)", proxySymbol: "DIA", color: "#2563eb", base: 428.50, drift: 0.0004, vol: 0.0065 },
    QQQ: { label: "Nasdaq 100 (QQQ)", proxySymbol: "QQQ", color: "#16a34a", base: 496.20, drift: 0.0008, vol: 0.0105 },
    SPY: { label: "S&P 500 (SPY)", proxySymbol: "SPY", color: "#9333ea", base: 582.40, drift: 0.0006, vol: 0.0078 }
};

const DEMO_DIVIDENDS = {
    AAPL:  { annualDividend: 1.00, frequency: "Quarterly", exDividendDate: "2025-02-10", payDate: "2025-02-13", payoutRatio: 14.8, fiveYearCagr: 5.4, source: "Snapshot" },
    NVDA:  { annualDividend: 0.04, frequency: "Quarterly", exDividendDate: "2024-12-06", payDate: "2024-12-27", payoutRatio: 1.4, fiveYearCagr: 4.1, source: "Snapshot" },
    GOOGL: { annualDividend: 0.80, frequency: "Quarterly", exDividendDate: "2025-03-10", payDate: "2025-03-17", payoutRatio: 9.6, fiveYearCagr: 0.0, source: "Snapshot" },
    AMZN:  { annualDividend: 0.00, frequency: "None", exDividendDate: "—", payDate: "—", payoutRatio: 0.0, fiveYearCagr: 0.0, source: "Snapshot" },
    META:  { annualDividend: 2.10, frequency: "Quarterly", exDividendDate: "2025-03-24", payDate: "2025-03-26", payoutRatio: 8.9, fiveYearCagr: 0.0, source: "Snapshot" },
    MSFT:  { annualDividend: 3.32, frequency: "Quarterly", exDividendDate: "2025-02-20", payDate: "2025-03-13", payoutRatio: 25.1, fiveYearCagr: 10.2, source: "Snapshot" },
    JNJ:   { annualDividend: 4.96, frequency: "Quarterly", exDividendDate: "2025-02-18", payDate: "2025-03-04", payoutRatio: 46.5, fiveYearCagr: 5.7, source: "Snapshot" },
    KO:    { annualDividend: 1.94, frequency: "Quarterly", exDividendDate: "2024-12-16", payDate: "2025-04-01", payoutRatio: 67.8, fiveYearCagr: 4.3, source: "Snapshot" },
    PG:    { annualDividend: 4.02, frequency: "Quarterly", exDividendDate: "2025-01-24", payDate: "2025-02-18", payoutRatio: 59.4, fiveYearCagr: 6.1, source: "Snapshot" },
    JPM:   { annualDividend: 5.00, frequency: "Quarterly", exDividendDate: "2025-04-04", payDate: "2025-04-25", payoutRatio: 26.4, fiveYearCagr: 6.8, source: "Snapshot" },
    V:     { annualDividend: 2.36, frequency: "Quarterly", exDividendDate: "2025-02-11", payDate: "2025-03-03", payoutRatio: 22.8, fiveYearCagr: 14.6, source: "Snapshot" },
    HD:    { annualDividend: 9.00, frequency: "Quarterly", exDividendDate: "2025-03-06", payDate: "2025-03-20", payoutRatio: 58.2, fiveYearCagr: 10.5, source: "Snapshot" },
    XOM:   { annualDividend: 3.96, frequency: "Quarterly", exDividendDate: "2025-02-12", payDate: "2025-03-10", payoutRatio: 44.1, fiveYearCagr: 2.6, source: "Snapshot" }
};

function getDividendProfile(symbol, currentPrice) {
    const upper = symbol.toUpperCase();
    const base = DEMO_DIVIDENDS[upper] || {
        annualDividend: 0.00,
        frequency: "None",
        exDividendDate: "—",
        payDate: "—",
        payoutRatio: 0.0,
        fiveYearCagr: 0.0,
        source: "Snapshot"
    };
    const annualDividend = Number(base.annualDividend) || 0;
    const price = Number(currentPrice) > 0 ? Number(currentPrice) : 100;
    const dividendYield = annualDividend > 0 ? (annualDividend / price) * 100 : 0;
    return {
        ...base,
        annualDividend,
        dividendYield,
        isPayer: annualDividend > 0
    };
}

function seededRandom(seed) {
    let x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
}

function getStockSeed(symbol) {
    let hash = 0;
    for (let i = 0; i < symbol.length; i++) {
        hash = ((hash << 5) - hash) + symbol.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash) + 17;
}

function generatePlaceholderSeries(symbol, range = "1Y", anchorPrice = null) {
    const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1Y"];
    const count = cfg.points;
    const seedBase = getStockSeed(symbol) + count * 13 + range.charCodeAt(0) * 7;

    let basePrice = anchorPrice && anchorPrice > 0 ? anchorPrice : (DEMO_QUOTES[symbol]?.price || 150);
    let drift = 0.0005;
    let vol = 0.014;

    if (symbol === "NVDA" || symbol === "TSLA" || symbol === "COIN" || symbol === "PLTR") {
        vol = 0.024;
        drift = 0.0010;
    } else if (symbol === "KO" || symbol === "PG" || symbol === "JNJ" || symbol === "WMT") {
        vol = 0.0085;
        drift = 0.0003;
    }

    if (range === "1D" || range === "5D") {
        vol *= 0.45;
        drift *= 0.25;
    } else if (range === "5Y" || range === "10Y") {
        vol *= 1.85;
        drift *= 1.35;
    }

    const rawReturns = [];
    for (let i = 0; i < count; i++) {
        const r = seededRandom(seedBase + i * 31);
        const shock = (r - 0.485) * 2 * vol + drift;
        rawReturns.push(shock);
    }

    const prices = new Array(count);
    prices[count - 1] = Number(basePrice.toFixed(2));
    for (let i = count - 2; i >= 0; i--) {
        const prev = prices[i + 1] / (1 + rawReturns[i + 1]);
        prices[i] = Number(Math.max(1, prev).toFixed(2));
    }

    const labels = [];
    const dailyReturns = [null];
    const now = new Date();

    for (let i = 0; i < count; i++) {
        const d = new Date(now);
        if (range === "1D") {
            const hoursBack = (count - 1 - i);
            d.setHours(now.getHours() - hoursBack);
            labels.push(d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
        } else if (range === "5D") {
            const hoursBack = (count - 1 - i) * 3;
            d.setHours(now.getHours() - hoursBack);
            labels.push(`${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:00`);
        } else if (range === "1M" || range === "YTD") {
            const daysBack = Math.round(((count - 1 - i) / Math.max(1, count - 1)) * cfg.lookbackDays);
            d.setDate(now.getDate() - daysBack);
            labels.push(d.toISOString().slice(5, 10));
        } else if (range === "1Y") {
            const daysBack = Math.round(((count - 1 - i) / Math.max(1, count - 1)) * 365);
            d.setDate(now.getDate() - daysBack);
            labels.push(d.toISOString().slice(0, 10));
        } else {
            const totalDays = range === "5Y" ? 1825 : 3650;
            const daysBack = Math.round(((count - 1 - i) / Math.max(1, count - 1)) * totalDays);
            d.setDate(now.getDate() - daysBack);
            labels.push(d.toISOString().slice(0, 7));
        }

        if (i > 0) {
            const pct = ((prices[i] - prices[i - 1]) / prices[i - 1]) * 100;
            dailyReturns.push(Number(pct.toFixed(2)));
        }
    }

    return {
        labels,
        prices,
        dailyReturns,
        isReal: false,
        sourceLabel: "Simulated Placeholder"
    };
}

function generateAllDemoHistorical(watchlist, quotesMap = DEMO_QUOTES) {
    const result = {};
    watchlist.forEach(sym => {
        result[sym] = {};
        const anchor = quotesMap[sym]?.price || DEMO_QUOTES[sym]?.price || null;
        SUPPORTED_RANGES.forEach(r => {
            result[sym][r] = generatePlaceholderSeries(sym, r, anchor);
        });
    });
    return result;
}

const DEMO_NEWS = [
    {
        symbol: "NVDA",
        source: "Reuters",
        headline: "NVIDIA Expands Next-Gen Data Center Rack Architecture for Enterprise AI Clusters",
        summary: "Cloud providers continue ramping deployments of liquid-cooled AI server racks as inference and training demand scale across hyperscalers.",
        url: "https://www.reuters.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 2
    },
    {
        symbol: "AAPL",
        source: "Bloomberg",
        headline: "Apple Services Revenue Hits Fresh Record Alongside On-Device Intelligence Rollout",
        summary: "Recurring subscriptions, App Store billing, and device ecosystem upgrades anchored quarterly performance across major regions.",
        url: "https://www.bloomberg.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 5
    },
    {
        symbol: "MSFT",
        source: "CNBC",
        headline: "Microsoft Azure Commercial Bookings Grow on Enterprise Cloud Migrations",
        summary: "Organizations are consolidating infrastructure and productivity suites while piloting AI copilots across core workflows.",
        url: "https://www.cnbc.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 8
    },
    {
        symbol: "GOOGL",
        source: "Yahoo Finance",
        headline: "Alphabet Highlights Cloud Operating Margin Gains and Search AI Overviews",
        summary: "Search monetization and Google Cloud enterprise adoption remain central pillars as capital expenditures target data centers.",
        url: "https://finance.yahoo.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 11
    },
    {
        symbol: "AMZN",
        source: "MarketWatch",
        headline: "Amazon AWS and Regional Fulfillment Speed Drive Margin Expansion",
        summary: "Automation inside fulfillment centers and rising AWS AI workload demand continue to support operating profitability.",
        url: "https://www.marketwatch.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 14
    },
    {
        symbol: "META",
        source: "The Verge",
        headline: "Meta Reports Higher Ad Impressions and AI Ranking Efficiency Across Reels and Feed",
        summary: "Advertiser return on ad spend improved through automated campaign tools while Reality Labs and AI infrastructure investments continue.",
        url: "https://www.theverge.com",
        datetime: Math.floor(Date.now() / 1000) - 3600 * 18
    }
];
