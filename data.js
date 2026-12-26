const DEFAULT_COMPANIES = [
    { symbol: 'AAPL', name: 'Apple' },
    { symbol: 'NVDA', name: 'NVIDIA' },
    { symbol: 'GOOGL', name: 'Google' },
    { symbol: 'AMZN', name: 'Amazon' },
    { symbol: 'META', name: 'Meta' }
];

const TIMEFRAME_META = {
    '1D':  { label: '1 Day',          shortLabel: '1D',  outputsize: 5 },
    '5D':  { label: '5 Days',         shortLabel: '5D',  outputsize: 10 },
    '1M':  { label: '1 Month',        shortLabel: '1M',  outputsize: 25 },
    'YTD': { label: 'Year to Date',   shortLabel: 'YTD', outputsize: 260 },
    '1Y':  { label: '1 Year',         shortLabel: '1Y',  outputsize: 252 },
    '5Y':  { label: '5 Years',        shortLabel: '5Y',  outputsize: 1260 },
    '10Y': { label: '10 Years',       shortLabel: '10Y', outputsize: 2520 }
};

const DEMO_QUOTES_MAP = {
    AAPL:  { name: 'Apple',     symbol: 'AAPL',  current_price: 338.65, change: -2.78, percentage_change: -0.8142, day_high: 342.35, day_low: 338.15, day_open_price: 341.42, previous_close_price: 341.43, isLive: false },
    NVDA:  { name: 'NVIDIA',    symbol: 'NVDA',  current_price: 127.53, change: 1.96,  percentage_change: 1.5609,  day_high: 128.92, day_low: 123.88, day_open_price: 125.35, previous_close_price: 125.57, isLive: false },
    GOOGL: { name: 'Google',    symbol: 'GOOGL', current_price: 268.85, change: -3.13, percentage_change: -1.1508, day_high: 269.72, day_low: 262.07, day_open_price: 266.22, previous_close_price: 271.98, isLive: false },
    AMZN:  { name: 'Amazon',    symbol: 'AMZN',  current_price: 252.39, change: 2.50,  percentage_change: 1.0004,  day_high: 255.90, day_low: 250.60, day_open_price: 251.09, previous_close_price: 249.89, isLive: false },
    META:  { name: 'Meta',      symbol: 'META',  current_price: 687.34, change: 38.00, percentage_change: 5.8521,  day_high: 688.00, day_low: 660.53, day_open_price: 668.05, previous_close_price: 649.34, isLive: false },
    MSFT:  { name: 'Microsoft', symbol: 'MSFT',  current_price: 439.91, change: -1.69, percentage_change: -0.3827, day_high: 443.25, day_low: 435.70, day_open_price: 436.99, previous_close_price: 441.60, isLive: false },
    PLTR:  { name: 'Palantir',  symbol: 'PLTR',  current_price: 179.83, change: -1.04, percentage_change: -0.5750, day_high: 181.00, day_low: 173.11, day_open_price: 178.29, previous_close_price: 180.87, isLive: false },
    TSLA:  { name: 'Tesla',     symbol: 'TSLA',  current_price: 349.17, change: 1.30,  percentage_change: 0.3737,  day_high: 352.95, day_low: 343.60, day_open_price: 345.82, previous_close_price: 347.87, isLive: false },
    NFLX:  { name: 'Netflix',   symbol: 'NFLX',  current_price: 61.89,  change: 1.90,  percentage_change: 3.1672,  day_high: 62.71,  day_low: 58.81,  day_open_price: 59.35,  previous_close_price: 59.99,  isLive: false },
    DIS:   { name: 'Disney',    symbol: 'DIS',   current_price: 131.70, change: -0.71, percentage_change: -0.5362, day_high: 133.74, day_low: 131.55, day_open_price: 132.51, previous_close_price: 132.41, isLive: false },
    UBER:  { name: 'Uber',      symbol: 'UBER',  current_price: 60.37,  change: -0.18, percentage_change: -0.2973, day_high: 61.21,  day_low: 59.79,  day_open_price: 59.92,  previous_close_price: 60.55,  isLive: false }
};

const DEMO_DIVIDENDS_MAP = {
    AAPL:  { symbol: 'AAPL',  paysDividend: true,  annualDividend: 1.04, frequency: 'Quarterly',   exDivDate: '2026-11-09', payDate: '2026-11-12', payoutRatio: 14.8, cagr5Y: 4.5,  isLive: false },
    MSFT:  { symbol: 'MSFT',  paysDividend: true,  annualDividend: 3.32, frequency: 'Quarterly',   exDivDate: '2026-11-19', payDate: '2026-12-10', payoutRatio: 24.6, cagr5Y: 10.2, isLive: false },
    NVDA:  { symbol: 'NVDA',  paysDividend: true,  annualDividend: 1.00, frequency: 'Quarterly',   exDivDate: '2026-12-04', payDate: '2026-12-26', payoutRatio: 1.2,  cagr5Y: 14.9, isLive: false },
    GOOGL: { symbol: 'GOOGL', paysDividend: true,  annualDividend: 0.84, frequency: 'Quarterly',   exDivDate: '2026-12-07', payDate: '2026-12-14', payoutRatio: 9.4,  cagr5Y: null, isLive: false },
    META:  { symbol: 'META',  paysDividend: true,  annualDividend: 2.10, frequency: 'Quarterly',   exDivDate: '2026-12-15', payDate: '2026-12-29', payoutRatio: 8.7,  cagr5Y: null, isLive: false },
    DIS:   { symbol: 'DIS',   paysDividend: true,  annualDividend: 1.00, frequency: 'Semi-Annual', exDivDate: '2026-12-16', payDate: '2027-01-15', payoutRatio: 19.5, cagr5Y: null, isLive: false },
    AMZN:  { symbol: 'AMZN',  paysDividend: false, annualDividend: 0,    frequency: 'None',        exDivDate: '—',          payDate: '—',          payoutRatio: 0,    cagr5Y: null, isLive: false },
    PLTR:  { symbol: 'PLTR',  paysDividend: false, annualDividend: 0,    frequency: 'None',        exDivDate: '—',          payDate: '—',          payoutRatio: 0,    cagr5Y: null, isLive: false },
    TSLA:  { symbol: 'TSLA',  paysDividend: false, annualDividend: 0,    frequency: 'None',        exDivDate: '—',          payDate: '—',          payoutRatio: 0,    cagr5Y: null, isLive: false },
    NFLX:  { symbol: 'NFLX',  paysDividend: false, annualDividend: 0,    frequency: 'None',        exDivDate: '—',          payDate: '—',          payoutRatio: 0,    cagr5Y: null, isLive: false },
    UBER:  { symbol: 'UBER',  paysDividend: false, annualDividend: 0,    frequency: 'None',        exDivDate: '—',          payDate: '—',          payoutRatio: 0,    cagr5Y: null, isLive: false },
    KO:    { symbol: 'KO',    paysDividend: true,  annualDividend: 2.04, frequency: 'Quarterly',   exDivDate: '2026-12-01', payDate: '2026-12-15', payoutRatio: 68.4, cagr5Y: 4.9,  isLive: false },
    JNJ:   { symbol: 'JNJ',   paysDividend: true,  annualDividend: 5.20, frequency: 'Quarterly',   exDivDate: '2026-11-24', payDate: '2026-12-08', payoutRatio: 46.2, cagr5Y: 5.6,  isLive: false },
    SCHD:  { symbol: 'SCHD',  paysDividend: true,  annualDividend: 1.05, frequency: 'Quarterly',   exDivDate: '2026-12-11', payDate: '2026-12-16', payoutRatio: null, cagr5Y: 11.4, isLive: false }
};

const SUMMARY_STATS_MAP = {
    AAPL:  { ticker: 'AAPL',  mean: 0.000997, std: 0.016085, min: -0.092456, max: 0.153289 },
    AMZN:  { ticker: 'AMZN',  mean: 0.001242, std: 0.020105, min: -0.089791, max: 0.119770 },
    DIS:   { ticker: 'DIS',   mean: 0.000226, std: 0.017342, min: -0.095132, max: 0.118943 },
    GOOGL: { ticker: 'GOOGL', mean: 0.001576, std: 0.018830, min: -0.095094, max: 0.102244 },
    META:  { ticker: 'META',  mean: 0.002070, std: 0.024154, min: -0.113348, max: 0.232824 },
    MSFT:  { ticker: 'MSFT',  mean: 0.000639, std: 0.015193, min: -0.099931, max: 0.101337 },
    NFLX:  { ticker: 'NFLX',  mean: 0.001656, std: 0.021676, min: -0.100681, max: 0.160548 },
    NVDA:  { ticker: 'NVDA',  mean: 0.003518, std: 0.031083, min: -0.169682, max: 0.243696 },
    PLTR:  { ticker: 'PLTR',  mean: 0.004681, std: 0.041650, min: -0.151130, max: 0.308014 },
    TSLA:  { ticker: 'TSLA',  mean: 0.002166, std: 0.036946, min: -0.154262, max: 0.226900 },
    UBER:  { ticker: 'UBER',  mean: 0.001523, std: 0.023908, min: -0.096037, max: 0.147268 }
};

const DEMO_NEWS = [
    {
        company_ticker: "AAPL",
        title: "Apple vs. Intel: Here's What Revenue Trends Tell Investors About These Tech Giants",
        link: "https://www.fool.com/coverage/charts/2026/12/13/apple-vs-intel-here-s-what-revenue-trends-tell-investors-about-these-tech-giants/",
        summary: "Apple substantially out-earned Intel on total revenue over the last eight quarters, but Intel's own sales have been climbing.",
        source: "fool.com",
        published_at_cdt: "2026-12-13 20:06:30 CDT"
    },
    {
        company_ticker: "NVDA",
        title: "Nvidia Is “More Important to the Market Now Than Apple.” That’s a Big Problem as Investigations Ramp Up",
        link: "https://www.tikr.com/blog/nvidia-is-more-important-to-the-market-now-than-apple-thats-a-big-problem-as-investigations-ramp-up",
        summary: "Nvidia earned $183.3 billion of GAAP net income in the first three quarters of its current fiscal year, more than Apple earned in all of fiscal 2026.",
        source: "tikr.com",
        published_at_cdt: "2026-12-13 19:50:54 CDT"
    },
    {
        company_ticker: "MSFT",
        title: "Dow, S&P 500, Nasdaq Futures Climb Overnight After Weekly Loss, Markets Await Key Inflation Data",
        link: "https://stocktwits.com/news-articles/markets/equity/dow-s-and-p-500-nasdaq-futures-climb-overnight-after-weekly-loss-markets-await-key-inflation-data-vktx-pfg-ccmp-arm-flut-stocks-in-focus/cN5v0SAR9C4",
        summary: "U.S. benchmark indexes ended last week lower amid market pressures including a tech selloff and a hike in benchmark interest rates.",
        source: "stocktwits.com",
        published_at_cdt: "2026-12-13 21:24:56 CDT"
    },
    {
        company_ticker: "NVDA",
        title: "Nvidia Stock Watchlist for AI Infrastructure Beyond the Sell Off",
        link: "https://finance.yahoo.com/markets/stocks/articles/nvidia-stock-watchlist-ai-infrastructure-031032592.html",
        summary: "AI heavyweights have been on a rollercoaster lately, with Asian markets echoing Wall Street’s sharp swings and Nvidia under intense scrutiny after its steep drop since October.",
        source: "finance.yahoo.com",
        published_at_cdt: "2026-12-13 21:10:32 CDT"
    },
    {
        company_ticker: "GOOGL",
        title: "Oracle, Micron earnings put AI spending and memory chip demand in focus",
        link: "https://finance.yahoo.com/markets/article/oracle-micron-earnings-put-ai-spending-and-chip-demand-in-focus-025739272.html",
        summary: "Investors are looking to Oracle and Micron earnings this week for another litmus test of the AI trade.",
        source: "finance.yahoo.com",
        published_at_cdt: "2026-12-13 20:57:39 CDT"
    },
    {
        company_ticker: "AMZN",
        title: "Shopify (SHOP) Gets Investors Excited For 2 Reasons",
        link: "https://finance.yahoo.com/markets/stocks/articles/shopify-shop-gets-investors-excited-030221191.html",
        summary: "Shopify climbed by 13.8 percent week-on-week after it was named one of JPMorgan’s top picks for 2027, supported by Meta’s ongoing global rollout of its AI agent Muse.",
        source: "finance.yahoo.com",
        published_at_cdt: "2026-12-13 21:02:21 CDT"
    },
    {
        company_ticker: "META",
        title: "An Open-Model Ban Would “Crater the Stock Market,” Says Chamath Palihapitiya. Nvidia and Meta Have the Most to Lose",
        link: "https://www.tikr.com/blog/an-open-model-ban-would-crater-the-stock-market-says-chamath-palihapitiya-nvidia-and-meta-have-the-most-to-lose",
        summary: "A House bill introduced on Dec. 9, the TRACE Act, would make platforms like Hugging Face register anyone who downloads powerful AI models built by foreign adversaries.",
        source: "tikr.com",
        published_at_cdt: "2026-12-13 18:21:19 CDT"
    },
    {
        company_ticker: "PLTR",
        title: "Will Palantir Be Paying a Dividend in 5 Years?",
        link: "https://www.fool.com/investing/2026/12/13/will-palantir-be-paying-a-dividend-in-5-years/",
        summary: "The AI software company is piling up billions in cash, yet it ended its stock buyback program in January.",
        source: "fool.com",
        published_at_cdt: "2026-12-13 18:12:02 CDT"
    },
    {
        company_ticker: "TSLA",
        title: "Did Jensen Huang's Bombshell Testimony in Front of Congress Lead SpaceX and Tesla to Call Off Their Merger?",
        link: "https://www.fool.com/investing/2026/12/13/did-jensen-huang-s-bombshell-testimony-in-front-of-congress-lead-spacex-and-tesla-to-call-off-their-merger/",
        summary: "SpaceX and Tesla's decision to abandon merger talks caught investors off guard.",
        source: "fool.com",
        published_at_cdt: "2026-12-13 20:20:02 CDT"
    },
    {
        company_ticker: "NFLX",
        title: "Netflix subscribers are getting a huge sports surprise",
        link: "https://www.thestreet.com/investing/stocks/netflix-streaming-2030-2034-mens-world-cup-subscribers-surprise",
        summary: "Netflix is set to stream key matches in the U.S. in 2030 and 2034, and Fox isn’t happy.",
        source: "thestreet.com",
        published_at_cdt: "2026-12-13 16:47:00 CDT"
    },
    {
        company_ticker: "DIS",
        title: "Disney Is Up 21% in a Year. Morgan Stanley Sees More Upside",
        link: "https://www.tikr.com/blog/disney-is-up-18-in-a-year-morgan-stanley-sees-more-upside",
        summary: "Morgan Stanley raised its Disney price target to $153 from $138 on Dec. 11, about 16% above that day’s close.",
        source: "tikr.com",
        published_at_cdt: "2026-12-12 11:36:29 CDT"
    },
    {
        company_ticker: "UBER",
        title: "Is Wells Fargo Wrong to Give Up on Uber? Wall Street Still Sees $97",
        link: "https://www.tikr.com/blog/is-wells-fargo-wrong-to-give-up-on-uber-wall-street-still-sees-97",
        summary: "Wells Fargo downgraded Uber to Equal Weight and cut its price target to $64 from $87. That makes four downgrades of the stock in four days.",
        source: "tikr.com",
        published_at_cdt: "2026-12-13 16:51:44 CDT"
    }
];

function hashSymbol(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h) % 2147483646 + 1;
}

function getFallbackDates10Y() {
    const dates = [];
    const end = new Date('2026-12-14T12:00:00');
    const start = new Date('2016-12-14T12:00:00');
    let curr = new Date(start);
    while (curr <= end) {
        const day = curr.getDay();
        if (day !== 0 && day !== 6) {
            dates.push(curr.toISOString().split('T')[0]);
        }
        curr.setDate(curr.getDate() + 1);
    }
    return dates;
}

const FALLBACK_DATES_10Y = getFallbackDates10Y();

function computeStatsFromReturns(symbol, dailyReturnsPct) {
    const validRets = (dailyReturnsPct || []).slice(1).map(r => r / 100);
    if (validRets.length === 0) {
        return { ticker: symbol, mean: 0, std: 0, min: 0, max: 0 };
    }
    const mean = validRets.reduce((a, b) => a + b, 0) / validRets.length;
    const variance = validRets.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / validRets.length;
    const std = Math.sqrt(variance);
    const min = Math.min(...validRets);
    const max = Math.max(...validRets);
    return { ticker: symbol, mean, std, min, max };
}

function buildPlaceholderSeriesForSymbol(symbol, endPriceOverride = null) {
    const knownQuote = DEMO_QUOTES_MAP[symbol];
    const endPrice = endPriceOverride || (knownQuote ? knownQuote.current_price : (45 + (hashSymbol(symbol) % 320)));
    const knownStat = SUMMARY_STATS_MAP[symbol];
    const mean = knownStat ? knownStat.mean : (0.0004 + ((hashSymbol(symbol + 'm') % 30) / 10000));
    const std = knownStat ? knownStat.std : (0.015 + ((hashSymbol(symbol + 's') % 25) / 1000));

    let seed = hashSymbol(symbol);
    function rand() {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    }
    function randNormal() {
        let u = 0, v = 0;
        while (u === 0) u = rand();
        while (v === 0) v = rand();
        return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }

    const n = FALLBACK_DATES_10Y.length;
    const series = new Array(n);
    const rets = new Array(n);
    series[n - 1] = Number(endPrice);
    rets[0] = 0;

    for (let i = n - 2; i >= 0; i--) {
        const r = mean + randNormal() * std;
        series[i] = Math.max(2, series[i + 1] / (1 + r));
    }
    for (let i = 1; i < n; i++) {
        rets[i] = ((series[i] - series[i - 1]) / series[i - 1]) * 100;
    }

    const cleanPrices = series.map(p => Number(p.toFixed(2)));
    const cleanRets = rets.map(r => Number(r.toFixed(2)));
    const ohlcv = FALLBACK_DATES_10Y.map((date, idx) => {
        const c = cleanPrices[idx];
        const o = idx > 0 ? cleanPrices[idx - 1] : c;
        const h = Number((Math.max(o, c) * 1.008).toFixed(2));
        const l = Number((Math.min(o, c) * 0.992).toFixed(2));
        return { date, open: o, high: h, low: l, close: c, volume: 0 };
    });

    return {
        dates: [...FALLBACK_DATES_10Y],
        prices: cleanPrices,
        dailyReturns: cleanRets,
        ohlcv,
        stats: computeStatsFromReturns(symbol, cleanRets),
        isReal: false,
        sourceLabel: 'Simulated Placeholder'
    };
}

function sliceSeriesByTimeframe(fullSeries, timeframe = '1Y', quoteObj = null) {
    const dates = fullSeries.dates || [];
    const prices = fullSeries.prices || [];
    const ohlcv = fullSeries.ohlcv || [];

    if (!dates.length || !prices.length) {
        return {
            dates: [],
            prices: [],
            dailyReturns: [],
            ohlcv: [],
            stats: computeStatsFromReturns(fullSeries.stats?.ticker || '', []),
            isReal: Boolean(fullSeries.isReal),
            sourceLabel: fullSeries.sourceLabel || 'Simulated Placeholder',
            timeframe
        };
    }

    let startIdx = 0;
    if (timeframe === '1D') {
        startIdx = Math.max(0, dates.length - 2);
    } else if (timeframe === '5D') {
        startIdx = Math.max(0, dates.length - 5);
    } else if (timeframe === '1M') {
        startIdx = Math.max(0, dates.length - 22);
    } else if (timeframe === 'YTD') {
        const lastDate = dates[dates.length - 1] || '';
        const currentYear = lastDate.slice(0, 4) || String(new Date().getFullYear());
        const ytdIdx = dates.findIndex(d => d.startsWith(`${currentYear}-`));
        startIdx = ytdIdx >= 0 ? ytdIdx : Math.max(0, dates.length - 250);
    } else if (timeframe === '1Y') {
        startIdx = Math.max(0, dates.length - 252);
    } else if (timeframe === '5Y') {
        startIdx = Math.max(0, dates.length - 1260);
    } else if (timeframe === '10Y') {
        startIdx = 0;
    }

    const slicedDates = dates.slice(startIdx);
    const slicedPrices = prices.slice(startIdx);
    const slicedOhlcv = ohlcv.slice(startIdx);

    const slicedReturns = slicedPrices.map((close, idx) => {
        if (idx === 0) return 0;
        const prev = slicedPrices[idx - 1];
        return prev > 0 ? Number((((close - prev) / prev) * 100).toFixed(2)) : 0;
    });

    if (timeframe === '1D' && slicedReturns.length >= 2 && quoteObj && typeof quoteObj.percentage_change === 'number') {
        slicedReturns[slicedReturns.length - 1] = Number(Number(quoteObj.percentage_change).toFixed(2));
    }

    const tickerSym = fullSeries.stats?.ticker || quoteObj?.symbol || '';
    return {
        dates: slicedDates,
        prices: slicedPrices,
        dailyReturns: slicedReturns,
        ohlcv: slicedOhlcv,
        stats: computeStatsFromReturns(tickerSym, slicedReturns),
        isReal: Boolean(fullSeries.isReal),
        sourceLabel: fullSeries.sourceLabel || 'Simulated Placeholder',
        timeframe
    };
}

// Multi-horizon 10Y placeholder dataset for DOW (DIA), Nasdaq (QQQ), and S&P 500 (SPY)
function getFallbackIndices10Y() {
    const dates = [...FALLBACK_DATES_10Y];
    const n = dates.length;
    const dowCloses = new Array(n);
    const qqqCloses = new Array(n);
    const spyCloses = new Array(n);

    dowCloses[0] = 198.0;
    qqqCloses[0] = 119.0;
    spyCloses[0] = 225.0;

    for (let i = 1; i < n; i++) {
        const dowRet = 0.00033 + 0.0065 * Math.sin(i * 0.19) + 0.0045 * Math.cos(i * 0.047);
        const qqqRet = 0.00062 + 0.0095 * Math.cos(i * 0.17) + 0.0062 * Math.sin(i * 0.041);
        const spyRet = 0.00046 + 0.0075 * Math.sin(i * 0.18 + 0.5) + 0.0050 * Math.cos(i * 0.043);

        dowCloses[i] = Number((dowCloses[i - 1] * (1 + dowRet)).toFixed(2));
        qqqCloses[i] = Number((qqqCloses[i - 1] * (1 + qqqRet)).toFixed(2));
        spyCloses[i] = Number((spyCloses[i - 1] * (1 + spyRet)).toFixed(2));
    }

    return {
        dates,
        DOW: dowCloses,
        Nasdaq: qqqCloses,
        SP500: spyCloses,
        isReal: false,
        maxOutputsize: n
    };
}

const FALLBACK_INDICES_10Y = getFallbackIndices10Y();

function sliceIndicesByTimeframe(fullIndices, timeframe = '1M') {
    const dates = fullIndices.dates || [];
    const dow = fullIndices.DOW || [];
    const nasdaq = fullIndices.Nasdaq || [];
    const sp500 = fullIndices.SP500 || [];

    if (!dates.length) {
        return { dates: [], DOW: [], Nasdaq: [], SP500: [], isReal: Boolean(fullIndices.isReal), timeframe };
    }

    let startIdx = 0;
    if (timeframe === '1D') {
        startIdx = Math.max(0, dates.length - 2);
    } else if (timeframe === '5D') {
        startIdx = Math.max(0, dates.length - 5);
    } else if (timeframe === '1M') {
        startIdx = Math.max(0, dates.length - 22);
    } else if (timeframe === 'YTD') {
        const lastDate = dates[dates.length - 1] || '';
        const currentYear = lastDate.slice(0, 4) || String(new Date().getFullYear());
        const ytdIdx = dates.findIndex(d => d.startsWith(`${currentYear}-`));
        startIdx = ytdIdx >= 0 ? ytdIdx : Math.max(0, dates.length - 250);
    } else if (timeframe === '1Y') {
        startIdx = Math.max(0, dates.length - 252);
    } else if (timeframe === '5Y') {
        startIdx = Math.max(0, dates.length - 1260);
    } else if (timeframe === '10Y') {
        startIdx = 0;
    }

    const sDates = dates.slice(startIdx);
    const sDow = dow.slice(startIdx);
    const sNasdaq = nasdaq.slice(startIdx);
    const sSp500 = sp500.slice(startIdx);

    const normalize = arr => {
        const base = arr[0] || 1;
        return arr.map(v => Number((((v - base) / base) * 100).toFixed(2)));
    };

    return {
        dates: sDates,
        DOW: normalize(sDow),
        Nasdaq: normalize(sNasdaq),
        SP500: normalize(sSp500),
        isReal: Boolean(fullIndices.isReal),
        timeframe
    };
}


/* ============================================================
   FUNDAMENTALS CATALOG (Finnhub /stock/metric field names)
   fmt: 'x' multiple, 'pct' percent, 'num' plain, 'usd' $ per share,
        'musd' $ millions. hint: which direction is generally favorable.
   ============================================================ */
const FUNDAMENTAL_CATEGORIES = {
    valuation: {
        label: 'Valuation',
        note: 'What you pay for each dollar of earnings, sales, book value, and cash flow. Lower is cheaper, but cheap can mean slow growth or higher risk.',
        metrics: [
            { key: 'peTTM', label: 'P/E (TTM)', fmt: 'x', hint: 'low', tip: 'Price / trailing 12-month earnings' },
            { key: 'forwardPE', label: 'Forward P/E', fmt: 'x', hint: 'low', tip: 'Price / expected next-year earnings' },
            { key: 'psTTM', label: 'P/S (TTM)', fmt: 'x', hint: 'low', tip: 'Price / trailing sales per share' },
            { key: 'pbQuarterly', label: 'P/B', fmt: 'x', hint: 'low', tip: 'Price / book value per share' },
            { key: 'pfcfShareTTM', label: 'P/FCF (TTM)', fmt: 'x', hint: 'low', tip: 'Price / free cash flow per share' },
            { key: 'epsTTM', label: 'EPS (TTM)', fmt: 'usd', hint: 'high', tip: 'Earnings per share, trailing 12 months' },
            { key: 'marketCapitalization', label: 'Market Cap', fmt: 'musd', hint: null, tip: 'Total market value of equity' },
            { key: 'enterpriseValue', label: 'Enterprise Value', fmt: 'musd', hint: null, tip: 'Market cap + debt - cash' }
        ]
    },
    profitability: {
        label: 'Profitability',
        note: 'How much profit the business keeps from sales and from the capital invested in it. Higher is generally better; compare within an industry.',
        metrics: [
            { key: 'grossMarginTTM', label: 'Gross Margin', fmt: 'pct', hint: 'high', tip: 'Gross profit / revenue' },
            { key: 'operatingMarginTTM', label: 'Operating Margin', fmt: 'pct', hint: 'high', tip: 'Operating income / revenue' },
            { key: 'netProfitMarginTTM', label: 'Net Margin', fmt: 'pct', hint: 'high', tip: 'Net income / revenue' },
            { key: 'roeTTM', label: 'Return on Equity', fmt: 'pct', hint: 'high', tip: 'Net income / shareholder equity' },
            { key: 'roaTTM', label: 'Return on Assets', fmt: 'pct', hint: 'high', tip: 'Net income / total assets' },
            { key: 'roiTTM', label: 'Return on Investment', fmt: 'pct', hint: 'high', tip: 'Return on invested capital' }
        ]
    },
    health: {
        label: 'Financial Health',
        note: 'Ability to pay bills and service debt. Higher liquidity and coverage ratios are safer; lower leverage ratios are safer.',
        metrics: [
            { key: 'currentRatioQuarterly', label: 'Current Ratio', fmt: 'x', hint: 'high', tip: 'Current assets / current liabilities' },
            { key: 'quickRatioQuarterly', label: 'Quick Ratio', fmt: 'x', hint: 'high', tip: 'Liquid assets / current liabilities' },
            { key: 'totalDebt/totalEquityQuarterly', label: 'Debt / Equity', fmt: 'x', hint: 'low', tip: 'Total debt / shareholder equity (Finnhub reports as a ratio or percent depending on the stock)' },
            { key: 'longTermDebt/equityQuarterly', label: 'LT Debt / Equity', fmt: 'x', hint: 'low', tip: 'Long-term debt / equity' },
            { key: 'netInterestCoverageTTM', label: 'Interest Coverage', fmt: 'x', hint: 'high', tip: 'Operating income / interest expense' },
            { key: 'beta', label: 'Beta', fmt: 'num', hint: null, tip: 'Volatility vs. the market (1.0 = market)' }
        ]
    },
    cashflow: {
        label: 'Cash Flow',
        note: 'Cash the business actually generates. Free cash flow funds dividends, buybacks, and growth without new borrowing.',
        metrics: [
            { key: 'freeCashFlowTTM', label: 'Free Cash Flow (TTM)', fmt: 'musd', hint: 'high', tip: 'Operating cash flow - capital spending. Calculated from market cap / (price-to-FCF) if not given directly', derived: true },
            { key: 'freeCashFlowPerShareTTM', label: 'FCF / Share', fmt: 'usd', hint: 'high', tip: 'Free cash flow per share. Calculated as price / (price-to-FCF) if not given directly', derived: true },
            { key: 'cashFlowPerShareTTM', label: 'Cash Flow / Share', fmt: 'usd', hint: 'high', tip: 'Operating cash flow per share' },
            { key: 'fcfYield', label: 'FCF Yield', fmt: 'pct', hint: 'high', tip: 'Calculated: 1 / (P/FCF). Free cash flow relative to price', derived: true },
            { key: 'cashPerSharePerShareAnnual', label: 'Cash / Share', fmt: 'usd', hint: 'high', tip: 'Cash and equivalents per share' },
            { key: 'dividendYieldIndicatedAnnual', label: 'Dividend Yield', fmt: 'pct2', hint: null, tip: 'Indicated annual dividend / price' }
        ]
    },
    growth: {
        label: 'Growth',
        note: 'How fast sales and earnings are expanding. Consistent multi-year growth matters more than a single strong quarter.',
        metrics: [
            { key: 'revenueGrowthTTMYoy', label: 'Revenue Growth (TTM YoY)', fmt: 'pct', hint: 'high', tip: 'Trailing 12-month revenue vs. a year earlier' },
            { key: 'revenueGrowth3Y', label: 'Revenue CAGR (3Y)', fmt: 'pct', hint: 'high', tip: '3-year compound annual growth' },
            { key: 'revenueGrowth5Y', label: 'Revenue CAGR (5Y)', fmt: 'pct', hint: 'high', tip: '5-year compound annual growth' },
            { key: 'epsGrowthTTMYoy', label: 'EPS Growth (TTM YoY)', fmt: 'pct', hint: 'high', tip: 'Trailing 12-month EPS vs. a year earlier' },
            { key: 'epsGrowth3Y', label: 'EPS CAGR (3Y)', fmt: 'pct', hint: 'high', tip: '3-year compound annual EPS growth' },
            { key: 'epsGrowth5Y', label: 'EPS CAGR (5Y)', fmt: 'pct', hint: 'high', tip: '5-year compound annual EPS growth' }
        ]
    }
};


/* ============================================================
   NEWS SENTIMENT (rule-based, runs entirely in the browser)
   Finance-tuned lexicon with phrase matching, negation, and
   intensifiers. Weights run roughly -3 (very negative) to +3.
   ============================================================ */
const SENTIMENT_PHRASES = {
    'beats estimates': 2.5, 'beat estimates': 2.5, 'beats expectations': 2.5, 'tops estimates': 2.5,
    'raises guidance': 2.5, 'raised guidance': 2.5, 'raises forecast': 2.2, 'price target raised': 2.2,
    'raises price target': 2.2, 'record high': 2.5, 'all-time high': 2.5, 'record revenue': 2.5,
    'record earnings': 2.5, 'strong demand': 2.0, 'market share gains': 2.0, 'stock buyback': 1.5,
    'share repurchase': 1.5, 'dividend increase': 1.8, 'raises dividend': 1.8, 'upgraded to buy': 2.5,
    'misses estimates': -2.5, 'missed estimates': -2.5, 'misses expectations': -2.5, 'falls short': -2.0,
    'cuts guidance': -2.5, 'lowers guidance': -2.5, 'lowered guidance': -2.5, 'cuts forecast': -2.2,
    'price target cut': -2.2, 'cuts price target': -2.2, 'lowers price target': -2.2, 'sell-off': -2.2,
    'selloff': -2.2, 'big problem': -2.2, 'weak demand': -2.0, 'job cuts': -2.0, 'cuts jobs': -2.0,
    'dividend cut': -2.5, 'cuts dividend': -2.5, 'downgraded to sell': -2.5, 'class action': -2.2,
    'under investigation': -2.2, 'investigations ramp up': -2.2, 'supply chain issues': -1.5, 'going concern': -3.0
};

const SENTIMENT_WORDS = {
    // positive
    surge: 2.5, surges: 2.5, surged: 2.5, soar: 2.5, soars: 2.5, soared: 2.5, rally: 2.0, rallies: 2.0, rallied: 2.0,
    jump: 2.0, jumps: 2.0, jumped: 2.0, gain: 1.5, gains: 1.5, gained: 1.5, rise: 1.2, rises: 1.2, rose: 1.2,
    climb: 1.3, climbs: 1.3, climbed: 1.3, boom: 2.2, booming: 2.2, strong: 1.8, stronger: 1.8, strength: 1.5,
    robust: 1.8, solid: 1.4, growth: 1.3, growing: 1.3, grows: 1.3, grew: 1.3, expand: 1.2, expands: 1.2,
    expansion: 1.2, profit: 1.3, profits: 1.3, profitable: 1.6, outperform: 2.2, outperforms: 2.2,
    outperformed: 2.2, outperforming: 2.2, upgrade: 2.0, upgrades: 2.0, upgraded: 2.0, bullish: 2.3,
    optimistic: 1.8, optimism: 1.8, beat: 1.8, beats: 1.8, exceed: 1.8, exceeds: 1.8, exceeded: 1.8,
    record: 1.5, breakthrough: 2.2, innovative: 1.5, innovation: 1.3, win: 1.6, wins: 1.6, won: 1.6,
    winner: 1.8, leading: 1.2, leader: 1.3, dominant: 1.5, dominate: 1.5, demand: 0.8, opportunity: 1.3,
    opportunities: 1.3, momentum: 1.4, upside: 1.6, recover: 1.5, recovery: 1.5, rebound: 1.8, rebounds: 1.8,
    improve: 1.4, improves: 1.4, improved: 1.4, improvement: 1.4, resilient: 1.6, attractive: 1.4,
    undervalued: 1.6, buy: 1.2, overweight: 1.3, accelerate: 1.5, accelerating: 1.5, boost: 1.7, boosts: 1.7,
    boosted: 1.7, launch: 0.8, launches: 0.8, partnership: 1.0, deal: 0.6, approval: 1.4, approved: 1.4,
    // negative
    plunge: -2.8, plunges: -2.8, plunged: -2.8, plummet: -2.8, plummets: -2.8, tumble: -2.3, tumbles: -2.3,
    tumbled: -2.3, crash: -3.0, crashes: -3.0, crashed: -3.0, slump: -2.2, slumps: -2.2, slumped: -2.2,
    drop: -1.6, drops: -1.6, dropped: -1.6, fall: -1.4, falls: -1.4, fell: -1.4, decline: -1.6, declines: -1.6,
    declined: -1.6, declining: -1.6, slide: -1.5, slides: -1.5, slid: -1.5, sink: -1.8, sinks: -1.8, sank: -1.8,
    lose: -1.4, loses: -1.4, lost: -1.4, loss: -1.8, losses: -1.8, weak: -1.8, weaker: -1.8, weakness: -1.6,
    slow: -1.2, slowing: -1.4, slowdown: -1.8, struggle: -1.8, struggles: -1.8, struggling: -1.8,
    miss: -1.8, misses: -1.8, missed: -1.8, downgrade: -2.2, downgrades: -2.2, downgraded: -2.2,
    bearish: -2.3, pessimistic: -1.8, concern: -1.3, concerns: -1.3, worry: -1.4, worries: -1.4, worried: -1.4,
    fear: -1.6, fears: -1.6, risk: -1.0, risks: -1.0, risky: -1.4, threat: -1.6, threatens: -1.6,
    warning: -1.7, warns: -1.7, warned: -1.7, lawsuit: -2.0, sued: -2.0, sues: -2.0, probe: -1.8,
    investigation: -1.5, investigations: -1.5, fraud: -3.0, scandal: -2.8, recall: -2.0, fine: -1.2,
    fined: -1.8, penalty: -1.6, ban: -1.6, banned: -1.6, tariff: -1.3, tariffs: -1.3, sanctions: -1.6,
    layoffs: -2.0, layoff: -2.0, bankruptcy: -3.0, bankrupt: -3.0, default: -2.2, debt: -0.6,
    overvalued: -1.6, bubble: -1.8, volatile: -1.0, volatility: -0.9, uncertainty: -1.3, uncertain: -1.3,
    headwind: -1.5, headwinds: -1.5, disappoint: -2.0, disappoints: -2.0, disappointing: -2.0,
    disappointed: -2.0, trouble: -1.8, crisis: -2.4, shortage: -1.5, delay: -1.3, delays: -1.3, delayed: -1.3,
    cut: -1.2, cuts: -1.2, sell: -1.0, underweight: -1.3, underperform: -2.0, underperforms: -2.0,
    problem: -1.5, problems: -1.5, outage: -1.6, breach: -2.2, hack: -2.0
};

const SENTIMENT_NEGATORS = new Set(['not', 'no', 'never', 'without', "isn't", "wasn't", "aren't", "doesn't", "didn't", "won't", "can't", 'neither', 'nor', 'fails', 'failed', 'unlikely']);
const SENTIMENT_CONTRASTS = new Set(['but', 'despite', 'however', 'although', 'though', 'while', 'yet']);
const SENTIMENT_BOOSTERS = { very: 1.4, extremely: 1.6, sharply: 1.5, significantly: 1.4, substantially: 1.4, massive: 1.5, huge: 1.4, major: 1.3, big: 1.2, strongly: 1.4, dramatically: 1.5 };
const SENTIMENT_DAMPENERS = { slightly: 0.6, modestly: 0.7, marginally: 0.6, somewhat: 0.7, little: 0.6, small: 0.8, mild: 0.7 };

function scoreTextSentiment(text) {
    if (!text) return { raw: 0, hits: [] };
    let lower = ' ' + String(text).toLowerCase().replace(/[“”]/g, '"').replace(/[’]/g, "'") + ' ';
    let raw = 0;
    const hits = [];

    // 1. multi-word phrases first, then remove them so words aren't double counted
    Object.keys(SENTIMENT_PHRASES).forEach(phrase => {
        if (lower.includes(' ' + phrase + ' ') || lower.includes(' ' + phrase + ',') || lower.includes(' ' + phrase + '.')) {
            raw += SENTIMENT_PHRASES[phrase];
            hits.push({ term: phrase, weight: SENTIMENT_PHRASES[phrase] });
            lower = lower.split(phrase).join(' ');
        }
    });

    // 2. single words with negation / intensity handling
    const tokens = lower.match(/[a-z][a-z'-]*/g) || [];
    tokens.forEach((tok, i) => {
        let w = SENTIMENT_WORDS[tok];
        if (w === undefined) return;
        for (let k = 1; k <= 3 && i - k >= 0; k++) {
            const prev = tokens[i - k];
            if (SENTIMENT_CONTRASTS.has(prev)) break;   // negation doesn't carry across "but/despite"
            if (SENTIMENT_NEGATORS.has(prev)) { w *= -0.75; break; }
        }
        const prev1 = tokens[i - 1];
        if (SENTIMENT_BOOSTERS[prev1]) w *= SENTIMENT_BOOSTERS[prev1];
        else if (SENTIMENT_DAMPENERS[prev1]) w *= SENTIMENT_DAMPENERS[prev1];
        raw += w;
        hits.push({ term: tok, weight: Number(w.toFixed(2)) });
    });
    return { raw, hits };
}

// Headline counts double; the summary adds supporting context.
function analyzeArticleSentiment(article) {
    const title = scoreTextSentiment(article.title);
    const hasRealSummary = article.summary && !/^click headline/i.test(article.summary);
    const summary = hasRealSummary ? scoreTextSentiment(article.summary) : { raw: 0, hits: [] };
    const raw = title.raw * 2 + summary.raw;
    const score = raw / Math.sqrt(raw * raw + 15);          // squashes to -1 .. +1
    let label, tone;
    if (score >= 0.5) { label = 'Very Positive'; tone = 'pos2'; }
    else if (score >= 0.15) { label = 'Positive'; tone = 'pos'; }
    else if (score <= -0.5) { label = 'Very Negative'; tone = 'neg2'; }
    else if (score <= -0.15) { label = 'Negative'; tone = 'neg'; }
    else { label = 'Neutral'; tone = 'neu'; }
    const top = [...title.hits, ...summary.hits]
        .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 4);
    return { score: Number(score.toFixed(2)), label, tone, drivers: top };
}


/* ============================================================
   CHART THEME (light / dark). Charts read colors from CT so they
   can be restyled when the user switches theme.
   ============================================================ */
const CT = { text: '#475569', muted: '#64748b', grid: '#f1f5f9', ink: '#0f172a', border: '#e2e8f0', surface: '#ffffff', faint: '#94a3b8' };
function setChartTheme(dark) {
    Object.assign(CT, dark
        ? { text: '#cbd5e1', muted: '#94a3b8', grid: '#1f2b45', ink: '#f1f5f9', border: '#334155', surface: '#111a2e', faint: '#64748b' }
        : { text: '#475569', muted: '#64748b', grid: '#f1f5f9', ink: '#0f172a', border: '#e2e8f0', surface: '#ffffff', faint: '#94a3b8' });
    if (typeof Chart !== 'undefined' && Chart.defaults) { Chart.defaults.color = CT.text; Chart.defaults.borderColor = CT.grid; }
}
