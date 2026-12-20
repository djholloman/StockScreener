/* ============================================================
   extras2.js: dark mode, multiple watchlists, RSI/MACD/Bollinger,
   price alerts, peers & multi-year statements, rates & VIX,
   AI news sentiment. Loaded after extras.js.
   ============================================================ */
(function () {
    'use strict';

    const cfg = window.APP_CONFIG || {};
    const base = (cfg.apiBase || '').replace(/\/$/, '');
    const proxyMode = Boolean(base);
    const $ = id => document.getElementById(id);
    const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    const fmtNum = (v, d = 2) => isNum(v) ? Number(v).toFixed(d) : '—';
    const fmtUsd = v => isNum(v) ? '$' + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
    const fmtPct = (v, d = 1) => isNum(v) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(d)}%` : '—';
    const cls = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
    const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const cleanSym = s => String(s || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 10);
    const median = a => { const s = a.filter(isNum).map(Number).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const kpi = (label, value, c = '') => `<div class="candle-stat"><div class="cs-label">${label}</div><div class="cs-value ${c}">${value}</div></div>`;
    const charts = {};
    let built = false;

    function finnhubGet(path, params) {
        const key = $('finnhubKey').value.trim();
        if (!key) return Promise.resolve({ ok: false, errorType: 'auth', message: 'A Finnhub key (or a configured proxy) is required.' });
        return fetchJson(`https://finnhub.io/api/v1/${path}?${new URLSearchParams({ ...params, token: key })}`, { label: `Finnhub ${path}` });
    }
    function addSection(id, title, html) {
        const s = document.createElement('section');
        s.className = 'dashboard-section'; s.id = id;
        s.innerHTML = `<div class="section-header"><div class="title-with-badge"><h2>${title}</h2></div></div>${html}`;
        document.querySelector('main').appendChild(s);
        return s;
    }
    function refreshSelect(id) {
        const sel = $(id); if (!sel) return;
        const cur = sel.value;
        sel.innerHTML = watchlist.map(w => `<option value="${w.symbol}">${w.symbol}</option>`).join('');
        sel.value = watchlist.some(w => w.symbol === cur) ? cur : (selectedTicker || watchlist[0].symbol);
    }
    function toast(title, body) {
        let stack = $('toastStack');
        if (!stack) { stack = document.createElement('div'); stack.id = 'toastStack'; stack.className = 'toast-stack'; document.body.appendChild(stack); }
        const t = document.createElement('div'); t.className = 'toast';
        t.innerHTML = `<strong>${esc(title)}</strong>${esc(body)}`;
        stack.appendChild(t); setTimeout(() => t.remove(), 14000);
    }

    /* ================= DARK MODE ================= */
    const sysDark = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    let dark = (localStorage.getItem('theme') || (sysDark() ? 'dark' : 'light')) === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    setChartTheme(dark);   // before the first render, so charts start in the right colors

    function restyleLightweight() {
        [typeof candleChart !== 'undefined' ? candleChart : null, ind.rsi, ind.macd].filter(Boolean).forEach(ch => ch.applyOptions({
            layout: { background: { color: CT.surface }, textColor: CT.text },
            grid: { vertLines: { color: CT.grid }, horzLines: { color: CT.grid } },
            rightPriceScale: { borderColor: CT.border }, timeScale: { borderColor: CT.border }
        }));
    }
    function toggleTheme() {
        dark = !dark;
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        localStorage.setItem('theme', dark ? 'dark' : 'light');
        setChartTheme(dark);
        $('themeBtn').textContent = dark ? 'Light Mode' : 'Dark Mode';
        restyleLightweight();
        refreshAllUI();
    }

    /* ================= MULTIPLE WATCHLISTS ================= */
    const sharedParam = new URLSearchParams(location.search).get('w');
    let wl = null;
    try { wl = JSON.parse(localStorage.getItem('watchlists_v1') || 'null'); } catch (_) { wl = null; }
    if (!wl || !wl.lists || !wl.lists[wl.active]) wl = { active: 'Main', lists: { Main: watchlist.map(w => ({ symbol: w.symbol, name: w.name })) } };
    const persistWl = () => localStorage.setItem('watchlists_v1', JSON.stringify(wl));
    function mirrorActiveList() {
        if (sharedParam && wl.active !== 'Shared') { wl.lists.Shared = []; wl.active = 'Shared'; }   // never overwrite "Main" from a shared link
        wl.lists[wl.active] = watchlist.map(w => ({ symbol: w.symbol, name: w.name }));
        persistWl(); renderWlSelect();
    }
    const _saveWatchlist = saveWatchlist;
    saveWatchlist = function () { _saveWatchlist.apply(this, arguments); mirrorActiveList(); };

    function renderWlSelect() {
        const sel = $('wlSelect'); if (!sel) return;
        sel.innerHTML = Object.keys(wl.lists).map(n => `<option value="${esc(n)}">${esc(n)} (${wl.lists[n].length})</option>`).join('');
        sel.value = wl.active;
    }
    async function switchList(name) {
        if (!wl.lists[name] || !wl.lists[name].length) return;
        wl.active = name; persistWl();
        watchlist = wl.lists[name].map(x => ({ ...x }));
        saveWatchlist(); selectedTicker = watchlist[0].symbol;
        seedInitialStores(); refreshAllUI();
        const fh = $('finnhubKey').value.trim(), td = $('twelveDataKey').value.trim();
        if (fh || td) await syncEntireWatchlist(fh, td);
    }
    function newList() {
        const name = (window.prompt('Name for the new watchlist:') || '').trim().slice(0, 30);
        if (!name) return;
        if (wl.lists[name]) { toast('Watchlist exists', `"${name}" already exists.`); return; }
        const sym = cleanSym(window.prompt('First ticker for this list (e.g. MSFT):'));
        if (!sym) return;
        wl.lists[name] = [{ symbol: sym, name: sym }];
        switchList(name);
    }
    function renameList() {
        const old = wl.active, name = (window.prompt('New name:', old) || '').trim().slice(0, 30);
        if (!name || name === old || wl.lists[name]) return;
        wl.lists[name] = wl.lists[old]; delete wl.lists[old]; wl.active = name; persistWl(); renderWlSelect();
    }
    function deleteList() {
        if (Object.keys(wl.lists).length < 2) { toast('Cannot delete', 'You need at least one watchlist.'); return; }
        if (!window.confirm(`Delete the watchlist "${wl.active}"?`)) return;
        delete wl.lists[wl.active];
        switchList(Object.keys(wl.lists)[0]);
    }

    /* ================= INDICATORS: BOLLINGER, RSI, MACD ================= */
    const ind = { ready: false, bb: [], rsi: null, macd: null, rsiS: null, mLine: null, mSig: null, mHist: null, syncing: false };

    function emaArr(v, p) {
        const out = new Array(v.length).fill(null); if (v.length < p) return out;
        let prev = v.slice(0, p).reduce((a, b) => a + b, 0) / p; out[p - 1] = prev;
        const k = 2 / (p + 1);
        for (let i = p; i < v.length; i++) { prev = v[i] * k + prev * (1 - k); out[i] = prev; }
        return out;
    }
    function rsiArr(c, p = 14) {
        const out = new Array(c.length).fill(null); if (c.length <= p) return out;
        let g = 0, l = 0;
        for (let i = 1; i <= p; i++) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
        let ag = g / p, al = l / p;
        out[p] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
        for (let i = p + 1; i < c.length; i++) {
            const d = c[i] - c[i - 1];
            ag = (ag * (p - 1) + Math.max(d, 0)) / p; al = (al * (p - 1) + Math.max(-d, 0)) / p;
            out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
        }
        return out;
    }
    function bollinger(c, p = 20, m = 2) {
        const up = new Array(c.length).fill(null), mid = [...up], lo = [...up];
        for (let i = p - 1; i < c.length; i++) {
            const w = c.slice(i - p + 1, i + 1), mean = w.reduce((a, b) => a + b, 0) / p;
            const sd = Math.sqrt(w.reduce((a, b) => a + (b - mean) ** 2, 0) / p);
            mid[i] = mean; up[i] = mean + m * sd; lo[i] = mean - m * sd;
        }
        return [up, mid, lo];
    }
    function macdArr(c) {
        const e12 = emaArr(c, 12), e26 = emaArr(c, 26);
        const line = c.map((_, i) => e26[i] === null ? null : e12[i] - e26[i]);
        const first = line.findIndex(v => v !== null);
        const sig = new Array(c.length).fill(null);
        if (first >= 0) emaArr(line.slice(first), 9).forEach((v, i) => { sig[first + i] = v; });
        return { line, sig, hist: line.map((v, i) => v !== null && sig[i] !== null ? v - sig[i] : null) };
    }
    const toSeries = (t, arr) => arr.map((v, i) => v === null ? null : { time: t[i], value: Number(v.toFixed(4)) }).filter(Boolean);
    const allCharts = () => [candleChart, ind.rsi, ind.macd].filter(Boolean);

    function linkRanges(ch) {
        if (ch.__linked) return; ch.__linked = true;
        ch.timeScale().subscribeVisibleLogicalRangeChange(r => {
            if (!r || ind.syncing) return;
            ind.syncing = true;
            allCharts().forEach(o => { if (o !== ch) o.timeScale().setVisibleLogicalRange(r); });
            ind.syncing = false;
        });
    }
    function subOptions() {
        return {
            autoSize: true, layout: { background: { color: CT.surface }, textColor: CT.text },
            grid: { vertLines: { color: CT.grid }, horzLines: { color: CT.grid } },
            rightPriceScale: { borderColor: CT.border, minimumWidth: 72 }, timeScale: { borderColor: CT.border, rightOffset: 4 },
            crosshair: { mode: LightweightCharts.CrosshairMode.Normal }
        };
    }
    function ensureSub(kind) {
        if (kind === 'rsi' && !ind.rsi) {
            ind.rsi = LightweightCharts.createChart($('rsiChart'), subOptions());
            ind.rsiS = ind.rsi.addLineSeries({ color: '#0891b2', lineWidth: 2, priceLineVisible: false, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });
            [[70, '#dc2626'], [30, '#16a34a']].forEach(([price, color]) => ind.rsiS.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' }));
            linkRanges(ind.rsi);
        }
        if (kind === 'macd' && !ind.macd) {
            ind.macd = LightweightCharts.createChart($('macdChart'), subOptions());
            ind.mHist = ind.macd.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
            ind.mLine = ind.macd.addLineSeries({ color: '#2563eb', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
            ind.mSig = ind.macd.addLineSeries({ color: '#f59e0b', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
            linkRanges(ind.macd);
        }
        linkRanges(candleChart);
    }
    function ensureIndicators() {
        if (ind.ready) return true;
        if (typeof candleChart === 'undefined' || !candleChart || typeof LightweightCharts === 'undefined') return false;
        const tog = (id, label, color) => `<label class="candle-toggle"><span class="swatch" style="background:${color}"></span><input type="checkbox" id="${id}"> ${label}</label>`;
        $('candleResetBtn').insertAdjacentHTML('beforebegin', tog('indBB', 'Bollinger', '#64748b') + tog('indRSI', 'RSI (14)', '#0891b2') + tog('indMACD', 'MACD', '#db2777'));
        document.querySelector('.candle-wrap').insertAdjacentHTML('afterend', `
            <div class="candle-wrap ind-panel" id="rsiPanel" style="display:none"><div class="ind-label" id="rsiLabel">RSI (14)</div><div class="ind-chart" id="rsiChart"></div></div>
            <div class="candle-wrap ind-panel" id="macdPanel" style="display:none"><div class="ind-label" id="macdLabel">MACD (12, 26, 9)</div><div class="ind-chart" id="macdChart"></div></div>`);
        candleChart.applyOptions({ rightPriceScale: { minimumWidth: 72 } });
        ind.bb = [['rgba(100,116,139,0.9)', 1], ['rgba(148,163,184,0.9)', 2], ['rgba(100,116,139,0.9)', 1]].map(([color, style]) =>
            candleChart.addLineSeries({ color, lineWidth: 1, lineStyle: style === 2 ? 0 : 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false }));
        ['indBB', 'indRSI', 'indMACD'].forEach(id => $(id).addEventListener('change', () => { updateIndicators(); setTimeout(syncFromMain, 50); }));
        ind.ready = true; return true;
    }
    function syncFromMain() {
        const r = candleChart.timeScale().getVisibleLogicalRange(); if (!r) return;
        ind.syncing = true; [ind.rsi, ind.macd].filter(Boolean).forEach(o => o.timeScale().setVisibleLogicalRange(r)); ind.syncing = false;
    }
    function updateIndicators() {
        if (!ensureIndicators()) return;
        const bars = candleBars, t = bars.map(b => b.time), cl = bars.map(b => b.close);
        const showBB = $('indBB').checked, showRSI = $('indRSI').checked, showMACD = $('indMACD').checked;
        const bb = bollinger(cl);
        ind.bb.forEach((s, i) => { s.setData(toSeries(t, bb[i])); s.applyOptions({ visible: showBB }); });
        $('rsiPanel').style.display = showRSI ? 'block' : 'none';
        $('macdPanel').style.display = showMACD ? 'block' : 'none';
        if (showRSI) {
            ensureSub('rsi');
            const r = rsiArr(cl); ind.rsiS.setData(toSeries(t, r));
            const last = r[r.length - 1];
            $('rsiLabel').textContent = `RSI (14): ${isNum(last) ? last.toFixed(1) : '—'}${last >= 70 ? ' • overbought zone' : last <= 30 ? ' • oversold zone' : ''}`;
        }
        if (showMACD) {
            ensureSub('macd');
            const m = macdArr(cl);
            ind.mLine.setData(toSeries(t, m.line)); ind.mSig.setData(toSeries(t, m.sig));
            ind.mHist.setData(m.hist.map((v, i) => v === null ? null : { time: t[i], value: Number(v.toFixed(4)), color: v >= 0 ? 'rgba(22,163,74,0.55)' : 'rgba(220,38,38,0.55)' }).filter(Boolean));
            const lh = m.hist[m.hist.length - 1];
            $('macdLabel').textContent = `MACD (12, 26, 9): histogram ${isNum(lh) ? lh.toFixed(3) : '—'}${isNum(lh) ? (lh >= 0 ? ' • bullish momentum' : ' • bearish momentum') : ''}`;
        }
    }
    const _renderCandles = renderCandlestickSection;
    renderCandlestickSection = function () { _renderCandles.apply(this, arguments); try { updateIndicators(); } catch (e) { console.warn('indicator error:', e); } };

    /* ================= PRICE ALERTS ================= */
    let alerts = [];
    try { alerts = JSON.parse(localStorage.getItem('alerts_v1') || '[]'); } catch (_) { alerts = []; }
    const saveAlerts = () => localStorage.setItem('alerts_v1', JSON.stringify(alerts));
    const ALERT_TYPES = { above: 'Price rises above ($)', below: 'Price falls below ($)', dayUp: 'Day change at least +%', dayDown: 'Day change at most −%' };
    let alertTimer = null;

    function buildAlerts() {
        addSection('alertSection', '15. Price Alerts', `
            <div class="ex-toolbar">
                <label class="ex-field">Stock<select id="alertTicker" class="range-select"></select></label>
                <label class="ex-field">Condition<select id="alertType" class="range-select">${Object.entries(ALERT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
                <label class="ex-field">Value<input id="alertValue" type="number" step="any" min="0" style="width:100px"></label>
                <button id="alertAdd" class="btn primary" type="button">Add Alert</button>
                <label class="ex-field">Auto-check<select id="alertEvery" class="range-select"><option value="0">Off</option><option value="1">Every 1 min</option><option value="5">Every 5 min</option><option value="15">Every 15 min</option></select></label>
                <button id="alertNotify" class="btn secondary" type="button">Enable Desktop Notifications</button>
            </div>
            <p class="table-note" id="alertNote">Alerts are checked against live Finnhub quotes for stocks on the active watchlist, only while this page is open. A closed browser tab cannot send alerts; that needs a server-side job.</p>
            <div class="ex-table-wrap"><table id="alertTable"></table></div>`);
        $('alertAdd').onclick = () => {
            const v = Number($('alertValue').value);
            if (!(v > 0)) { $('alertNote').textContent = 'Enter a positive value.'; return; }
            alerts.push({ id: Date.now() + Math.random(), symbol: $('alertTicker').value, type: $('alertType').value, value: v, triggeredAt: null });
            saveAlerts(); $('alertValue').value = ''; checkAlerts(); renderAlerts();
        };
        $('alertTable').addEventListener('click', e => {
            const rm = e.target.closest('[data-rm]'), rs = e.target.closest('[data-rs]');
            if (rm) alerts = alerts.filter(a => String(a.id) !== rm.dataset.rm);
            if (rs) { const a = alerts.find(x => String(x.id) === rs.dataset.rs); if (a) a.triggeredAt = null; }
            saveAlerts(); renderAlerts();
        });
        $('alertNotify').onclick = async () => {
            if (typeof Notification === 'undefined' || !Notification) { $('alertNote').textContent = 'This browser does not support desktop notifications.'; return; }
            const p = await Notification.requestPermission();
            $('alertNote').textContent = p === 'granted' ? 'Desktop notifications enabled.' : 'Notifications were not allowed; alerts will still appear on the page.';
        };
        $('alertEvery').value = localStorage.getItem('alert_every') || '0';
        $('alertEvery').onchange = () => { localStorage.setItem('alert_every', $('alertEvery').value); startAlertTimer(); };
        startAlertTimer();
    }
    function startAlertTimer() {
        clearInterval(alertTimer);
        const mins = Number(localStorage.getItem('alert_every') || 0);
        if (mins > 0) alertTimer = setInterval(pollAlerts, mins * 60000);
    }
    async function pollAlerts() {
        const key = $('finnhubKey').value.trim(); if (!key) return;
        const syms = [...new Set(alerts.filter(a => !a.triggeredAt).map(a => a.symbol))].filter(s => watchlist.some(w => w.symbol === s));
        for (const s of syms) await fetchFinnhubQuoteForSymbol(s, key);
        checkAlerts(); renderAlerts(); renderQuotes();
    }
    function describe(a) {
        return a.type === 'above' ? `${a.symbol} rose above ${fmtUsd(a.value)}` : a.type === 'below' ? `${a.symbol} fell below ${fmtUsd(a.value)}`
            : a.type === 'dayUp' ? `${a.symbol} is up at least ${a.value}% today` : `${a.symbol} is down at least ${a.value}% today`;
    }
    function checkAlerts() {
        const fired = [];
        alerts.forEach(a => {
            if (a.triggeredAt) return;
            const q = quotesStore[a.symbol]; if (!q || !q.isLive) return;
            const px = q.current_price, dp = q.percentage_change;
            const hit = a.type === 'above' ? px >= a.value : a.type === 'below' ? px <= a.value : a.type === 'dayUp' ? dp >= a.value : dp <= -a.value;
            if (hit) { a.triggeredAt = Date.now(); a.triggerPrice = px; fired.push(a); }
        });
        if (!fired.length) return;
        saveAlerts();
        fired.forEach(a => {
            const msg = `${describe(a)} (now ${fmtUsd(a.triggerPrice)}).`;
            toast('Price alert', msg);
            if (typeof Notification !== 'undefined' && Notification && Notification.permission === 'granted') { try { new Notification('Price alert', { body: msg }); } catch (_) { /* ignore */ } }
        });
    }
    function renderAlerts() {
        const t = $('alertTable'); if (!t) return;
        t.innerHTML = alerts.length ? `<thead><tr><th>Stock</th><th>Condition</th><th>Current</th><th>Status</th><th></th></tr></thead><tbody>${alerts.map(a => {
            const q = quotesStore[a.symbol], onList = watchlist.some(w => w.symbol === a.symbol);
            const cur = q ? (a.type.startsWith('day') ? fmtPct(q.percentage_change, 2) : fmtUsd(q.current_price)) : '—';
            const status = a.triggeredAt ? `<span class="sentiment-badge neg">Triggered ${new Date(a.triggeredAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>`
                : !onList ? '<span class="sentiment-badge neu">Not on active watchlist</span>' : q && q.isLive ? '<span class="sentiment-badge pos">Watching</span>' : '<span class="sentiment-badge neu">Waiting for live quote</span>';
            return `<tr class="${a.triggeredAt ? 'alert-hit' : ''}"><td><strong>${a.symbol}</strong></td><td>${ALERT_TYPES[a.type]}: <strong>${a.value}</strong></td><td>${cur}</td><td>${status}</td>
                <td>${a.triggeredAt ? `<button class="btn secondary" data-rs="${a.id}" type="button">Re-arm</button> ` : ''}<button class="chip-remove" data-rm="${a.id}" aria-label="Remove alert">×</button></td></tr>`;
        }).join('')}</tbody>` : '<tbody><tr><td style="padding:16px;color:var(--text-secondary)">No alerts yet.</td></tr></tbody>';
    }

    /* ================= PEERS, SECTOR CONTEXT & MULTI-YEAR STATEMENTS ================= */
    const PEER_COLS = [
        { key: 'peTTM', label: 'P/E', fmt: 'x', hint: 'low' }, { key: 'psTTM', label: 'P/S', fmt: 'x', hint: 'low' }, { key: 'pbQuarterly', label: 'P/B', fmt: 'x', hint: 'low' },
        { key: 'netProfitMarginTTM', label: 'Net Margin', fmt: 'pct', hint: 'high' }, { key: 'roeTTM', label: 'ROE', fmt: 'pct', hint: 'high' },
        { key: 'revenueGrowthTTMYoy', label: 'Rev. Growth', fmt: 'pct', hint: 'high' }, { key: 'totalDebt/totalEquityQuarterly', label: 'Debt / Equity', fmt: 'x', hint: 'low' },
        { key: 'dividendYieldIndicatedAnnual', label: 'Div. Yield', fmt: 'pct', hint: null }, { key: 'marketCapitalization', label: 'Market Cap', fmt: 'musd', hint: null }
    ];
    const SERIES_LABELS = { netMargin: 'Net Margin %', grossMargin: 'Gross Margin %', operatingMargin: 'Operating Margin %', roe: 'Return on Equity %', roa: 'Return on Assets %',
        currentRatio: 'Current Ratio', salesPerShare: 'Sales per Share ($)', eps: 'EPS ($)', ebitPerShare: 'EBIT per Share ($)', totalDebtToEquity: 'Debt / Equity', longtermDebtTotalEquity: 'LT Debt / Equity' };
    const STMT_DEFS = [
        { label: 'Revenue', names: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet', 'RevenuesNetOfInterestExpense'], yoy: true },
        { label: 'Operating Income', names: ['OperatingIncomeLoss'] },
        { label: 'Net Income', names: ['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'], yoy: true },
        { label: 'Diluted EPS', names: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'], eps: true },
        { label: 'Operating Cash Flow', names: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'] },
        { label: 'Capital Expenditures', names: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsForCapitalImprovements'], abs: true },
        { label: 'Free Cash Flow (OCF − Capex)', derived: 'fcf' },
        { label: 'Total Assets', names: ['Assets'] }, { label: 'Total Liabilities', names: ['Liabilities'] },
        { label: "Shareholders' Equity", names: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'] }
    ];
    let peerData = null;

    function buildPeers() {
        addSection('peerSection', '14. Peers, Sector Context & Financial Statements', `
            <div class="ex-toolbar"><label class="ex-field">Stock<select id="peerTicker" class="range-select"></select></label>
                <button id="peerLoad" class="btn primary" type="button">Load Peers &amp; Statements</button><span class="table-note" id="peerStatus">Uses about 9 Finnhub calls per load. Requires a Finnhub key (or proxy).</span></div>
            <div class="candle-stats" id="peerKpis"></div>
            <h3 class="ex-h3">Peer Comparison</h3>
            <p class="table-note">Green or red text on the selected stock's row shows whether it is better or worse than the peer median (lower is better for P/E, P/S, P/B, and debt; higher is better for margins, ROE, and growth).</p>
            <div class="ex-table-wrap"><table id="peerTable"></table></div>
            <h3 class="ex-h3">Multi-Year Trend</h3>
            <div class="ex-toolbar"><label class="ex-field">Metric<select id="trendMetric" class="range-select"></select></label></div>
            <div class="chart-container" style="height:260px"><canvas id="trendChart"></canvas></div>
            <h3 class="ex-h3">Annual Financial Statements <button id="stmtCsv" class="btn secondary" type="button" style="margin-left:8px">Export CSV</button></h3>
            <p class="table-note" id="stmtNote">Pulled from the company's 10-K filings (as reported). Values are in US dollars.</p>
            <div class="ex-table-wrap"><table id="stmtTable"></table></div>`);
        $('peerLoad').onclick = loadPeers;
        $('trendMetric').onchange = renderTrend;
        $('stmtCsv').onclick = () => { if (!peerData || !peerData.stmt) return; downloadRows(`${peerData.sym}-statements.csv`, peerData.stmt.csv); };
    }
    function downloadRows(name, rows) {
        const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    async function loadPeers() {
        const sym = $('peerTicker').value; if (!sym) return;
        $('peerStatus').textContent = `Loading ${sym} and its peers…`;
        const [prof, peers, fin] = await Promise.all([
            finnhubGet('stock/profile2', { symbol: sym }), finnhubGet('stock/peers', { symbol: sym }), finnhubGet('stock/financials-reported', { symbol: sym, freq: 'annual' })]);
        if (!prof.ok && !peers.ok && !fin.ok) { $('peerStatus').textContent = `Could not load: ${prof.message}`; return; }
        const list = (peers.ok && Array.isArray(peers.data) ? peers.data : []).filter(s => s && s !== sym).slice(0, 5);
        const syms = [sym, ...list];
        const mets = await Promise.all(syms.map(s => finnhubGet('stock/metric', { symbol: s, metric: 'all' })));
        peerData = {
            sym, profile: prof.ok ? prof.data : {}, rows: syms.map((s, i) => ({ sym: s, m: mets[i].ok ? (mets[i].data.metric || {}) : null })),
            series: mets[0].ok && mets[0].data.series ? mets[0].data.series.annual || null : null, stmt: fin.ok ? buildStatements(fin.data) : null
        };
        $('peerStatus').textContent = `Loaded ${sym} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.${fin.ok ? '' : ' Financial statements were unavailable for this stock.'}`;
        renderPeers();
    }
    const metricVal = (m, k) => (m && isNum(m[k])) ? Number(m[k]) : null;
    function renderPeers() {
        if (!peerData) return;
        const d = peerData, self = d.rows[0], others = d.rows.slice(1);
        const meds = {}; PEER_COLS.forEach(c => { meds[c.key] = median(others.map(r => metricVal(r.m, c.key))); });
        let better = 0, counted = 0;
        PEER_COLS.filter(c => c.hint).forEach(c => { const v = metricVal(self.m, c.key), md = meds[c.key]; if (v === null || md === null) return; counted++; if (c.hint === 'high' ? v > md : v < md) better++; });
        const p = d.profile || {};
        $('peerKpis').innerHTML = [kpi('Company', esc(p.name || d.sym)), kpi('Industry', esc(p.finnhubIndustry || '—')), kpi('Market Cap', formatFund(isNum(p.marketCapitalization) ? Number(p.marketCapitalization) : null, 'musd')),
            kpi('Peers Compared', String(others.length)), kpi('Better Than Peer Median', counted ? `${better} of ${counted} metrics` : '—', counted ? (better >= counted / 2 ? 'up' : 'down') : '')].join('');
        const cell = (r, c, isSelf) => {
            const v = metricVal(r.m, c.key); let k = '';
            if (isSelf && v !== null && meds[c.key] !== null && c.hint) k = (c.hint === 'high' ? v > meds[c.key] : v < meds[c.key]) ? 'up' : 'down';
            return `<td class="${k}">${formatFund(v, c.fmt)}</td>`;
        };
        $('peerTable').innerHTML = `<thead><tr><th>Ticker</th>${PEER_COLS.map(c => `<th>${c.label}</th>`).join('')}</tr></thead><tbody>
            <tr style="font-weight:700"><td>${esc(self.sym)}</td>${PEER_COLS.map(c => cell(self, c, true)).join('')}</tr>
            ${others.map(r => `<tr><td>${esc(r.sym)}</td>${PEER_COLS.map(c => cell(r, c, false)).join('')}</tr>`).join('')}
            <tr style="border-top:2px solid var(--border-color);font-weight:700"><td>Peer median</td>${PEER_COLS.map(c => `<td>${formatFund(meds[c.key], c.fmt)}</td>`).join('')}</tr></tbody>`;
        // trend dropdown
        const keys = d.series ? Object.keys(d.series).filter(k => Array.isArray(d.series[k]) && d.series[k].length >= 2) : [];
        const sel = $('trendMetric'), cur = sel.value;
        sel.innerHTML = keys.map(k => `<option value="${esc(k)}">${esc(SERIES_LABELS[k] || k)}</option>`).join('') || '<option value="">No multi-year series returned</option>';
        sel.value = keys.includes(cur) ? cur : (keys.find(k => SERIES_LABELS[k]) || keys[0] || '');
        renderTrend();
        // statements
        const st = d.stmt;
        $('stmtTable').innerHTML = st ? st.html : '<tbody><tr><td style="padding:16px;color:var(--text-secondary)">No annual statements were returned for this stock.</td></tr></tbody>';
    }
    function renderTrend() {
        if (charts.trend) { charts.trend.destroy(); charts.trend = null; }
        const k = $('trendMetric').value; if (!peerData || !peerData.series || !k || !peerData.series[k]) return;
        const pts = peerData.series[k].slice().sort((a, b) => (a.period < b.period ? -1 : 1)).slice(-10);
        charts.trend = new Chart($('trendChart').getContext('2d'), {
            type: 'bar', data: { labels: pts.map(p => String(p.period).slice(0, 4)), datasets: [{ label: SERIES_LABELS[k] || k, data: pts.map(p => p.v), backgroundColor: 'rgba(37,99,235,0.75)', borderRadius: 4 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: `${peerData.sym}: ${SERIES_LABELS[k] || k}` } } }
        });
    }
    function buildStatements(data) {
        const filings = (data.data || []).filter(f => /10-K/i.test(f.form || '')).sort((a, b) => b.year - a.year).slice(0, 5).reverse();
        if (!filings.length) return null;
        const find = (rep, names) => {
            const items = [...(rep.ic || []), ...(rep.bs || []), ...(rep.cf || [])];
            for (const n of names) { const it = items.find(x => String(x.concept || '').replace(/^[^_]*_/, '') === n && isNum(x.value)); if (it) return Number(it.value); }
            return null;
        };
        const money = v => v === null ? '—' : Math.abs(v) >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${Math.round(v / 1e6).toLocaleString()}M`;
        const rows = STMT_DEFS.map(def => {
            const vals = filings.map(f => {
                const rep = f.report || {};
                if (def.derived === 'fcf') { const o = find(rep, STMT_DEFS[4].names), c = find(rep, STMT_DEFS[5].names); return o === null || c === null ? null : o - Math.abs(c); }
                const v = find(rep, def.names); return v !== null && def.abs ? Math.abs(v) : v;
            });
            return { def, vals };
        });
        const yoyRow = vals => vals.map((v, i) => i && isNum(v) && isNum(vals[i - 1]) && vals[i - 1] !== 0 ? (v - vals[i - 1]) / Math.abs(vals[i - 1]) * 100 : null);
        let html = `<thead><tr><th>Fiscal year</th>${filings.map(f => `<th>FY${f.year}</th>`).join('')}</tr></thead><tbody>`;
        const csv = [['Metric', ...filings.map(f => `FY${f.year}`)]];
        rows.forEach(({ def, vals }) => {
            const fmt = v => v === null ? '—' : def.eps ? `$${v.toFixed(2)}` : money(v);
            html += `<tr><td><strong>${def.label}</strong></td>${vals.map(v => `<td>${fmt(v)}</td>`).join('')}</tr>`;
            csv.push([def.label, ...vals.map(v => v ?? '')]);
            if (def.yoy) html += `<tr><td style="padding-left:20px;color:var(--text-secondary)">YoY growth</td>${yoyRow(vals).map(g => `<td class="${cls(g)}" style="font-size:0.8rem">${fmtPct(g)}</td>`).join('')}</tr>`;
        });
        return { html: html + '</tbody>', csv };
    }

    /* ================= RATES & VOLATILITY (FRED via proxy) ================= */
    const CURVE = [['DGS3MO', '3M'], ['DGS2', '2Y'], ['DGS5', '5Y'], ['DGS10', '10Y'], ['DGS30', '30Y']];
    function buildRates() {
        addSection('ratesSection', '16. Rates &amp; Volatility: Treasury Yields &amp; VIX', `
            <div class="ex-toolbar"><button id="ratesLoad" class="btn primary" type="button">Refresh</button><span class="table-note" id="ratesStatus"></span></div>
            <div class="candle-stats" id="ratesKpis"></div>
            <div class="ex-two"><div class="chart-container" style="height:280px"><canvas id="curveChart"></canvas></div><div class="chart-container" style="height:280px"><canvas id="vixChart"></canvas></div></div>
            <p class="table-note">Source: Federal Reserve Economic Data (FRED), daily. An inverted curve (2-year yield above the 10-year) has historically preceded slowdowns, but it is a weak timing signal on its own.</p>`);
        $('ratesLoad').onclick = loadRates;
        if (!proxyMode) $('ratesStatus').textContent = 'This section needs the backend proxy: FRED does not allow direct browser requests. Set apiBase in config.js and add FRED_API_KEY on the server (free key from fred.stlouisfed.org).';
    }
    async function fredSeries(id) {
        const r = await fetchJson(`${base}/fred/series/observations?series_id=${id}&limit=300`, { label: `FRED ${id}` });
        if (!r.ok || !r.data) return { err: r.message || 'unavailable' };
        return { obs: (r.data.observations || []).filter(o => isNum(o.value)).map(o => ({ d: o.date, v: Number(o.value) })) };   // newest first
    }
    const atOrBefore = (obs, date) => (obs.find(o => o.d <= date) || {}).v ?? null;
    const shiftDate = (d, days) => new Date(new Date(d).getTime() - days * 864e5).toISOString().slice(0, 10);
    async function loadRates() {
        if (!proxyMode) return;
        $('ratesStatus').textContent = 'Loading…';
        const ids = [...CURVE.map(c => c[0]), 'T10Y2Y', 'VIXCLS'];
        const res = await Promise.all(ids.map(fredSeries)), by = {}; ids.forEach((id, i) => by[id] = res[i]);
        const failed = ids.filter(id => by[id].err);
        if (failed.length === ids.length) { $('ratesStatus').textContent = `Could not load rates: ${by[ids[0]].err}`; return; }
        const ok = id => by[id].obs && by[id].obs.length;
        const latest = id => ok(id) ? by[id].obs[0] : null;
        const t10 = latest('DGS10'), sp = latest('T10Y2Y'), vix = latest('VIXCLS');
        const regime = !vix ? '—' : vix.v < 15 ? 'Calm' : vix.v < 20 ? 'Normal' : vix.v < 30 ? 'Elevated' : 'High fear';
        $('ratesKpis').innerHTML = [kpi('10-Year Yield', t10 ? `${t10.v.toFixed(2)}%` : '—'), kpi('2s10s Spread', sp ? `${sp.v >= 0 ? '+' : ''}${sp.v.toFixed(2)} pts` : '—', sp ? (sp.v < 0 ? 'down' : 'up') : ''),
            kpi('Curve Shape', sp ? (sp.v < 0 ? 'Inverted' : 'Normal') : '—', sp ? (sp.v < 0 ? 'down' : '') : ''), kpi('VIX', vix ? vix.v.toFixed(2) : '—'), kpi('VIX Regime', regime, vix && vix.v >= 20 ? 'down' : '')].join('');
        // yield curve: today vs 1 month ago vs 1 year ago
        if (charts.curve) charts.curve.destroy(); charts.curve = null;
        const anchor = (latest('DGS10') || latest('DGS2') || {}).d;
        if (anchor) {
            const pick = days => CURVE.map(([id]) => ok(id) ? atOrBefore(by[id].obs, shiftDate(anchor, days)) : null);
            charts.curve = new Chart($('curveChart').getContext('2d'), { type: 'line',
                data: { labels: CURVE.map(c => c[1]), datasets: [
                    { label: `Today (${anchor})`, data: pick(0), borderColor: '#2563eb', backgroundColor: '#2563eb', tension: 0.25, borderWidth: 3 },
                    { label: '1 month ago', data: pick(30), borderColor: '#f59e0b', backgroundColor: '#f59e0b', tension: 0.25, borderDash: [5, 4] },
                    { label: '1 year ago', data: pick(365), borderColor: '#94a3b8', backgroundColor: '#94a3b8', tension: 0.25, borderDash: [2, 3] }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: 'US Treasury Yield Curve (%)' } } } });
        }
        if (charts.vix) charts.vix.destroy(); charts.vix = null;
        if (ok('VIXCLS')) {
            const pts = by.VIXCLS.obs.slice(0, 252).reverse();
            charts.vix = new Chart($('vixChart').getContext('2d'), { type: 'line',
                data: { labels: pts.map(p => p.d), datasets: [{ label: 'VIX', data: pts.map(p => p.v), borderColor: '#dc2626', backgroundColor: 'rgba(220,38,38,0.12)', fill: true, pointRadius: 0, tension: 0.15 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: 'VIX, last year' } }, scales: { x: { ticks: { maxTicksLimit: 6 } } } } });
        }
        $('ratesStatus').textContent = failed.length ? `Loaded with gaps (${failed.join(', ')} unavailable).` : `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Daily data, so it lags by a day.`;
    }

    /* ================= AI NEWS SENTIMENT (via proxy) ================= */
    const aiCache = (() => { try { return JSON.parse(localStorage.getItem('ai_sent_v1') || '{}'); } catch (_) { return {}; } })();
    let aiEnabled = localStorage.getItem('ai_sent_on') === '1', aiAvailable = false, aiBusy = false, aiFailedAt = 0, lastNewsFilter = 'ALL';
    const artKey = a => String(a.link || a.title || '');
    const toneOf = s => s >= 0.5 ? ['Very Positive', 'pos2'] : s >= 0.15 ? ['Positive', 'pos'] : s <= -0.5 ? ['Very Negative', 'neg2'] : s <= -0.15 ? ['Negative', 'neg'] : ['Neutral', 'neu'];

    const _analyze = analyzeArticleSentiment;
    analyzeArticleSentiment = function (article) {
        if (aiEnabled && aiAvailable) {
            const r = aiCache[artKey(article)];
            if (r) { const [label, tone] = toneOf(r.score); return { score: r.score, label, tone, drivers: [], reason: r.reason, ai: true }; }
        }
        return _analyze(article);
    };
    const _renderNews = renderNews;
    renderNews = function (f) { lastNewsFilter = f || 'ALL'; _renderNews.apply(this, arguments); if (aiEnabled && aiAvailable) queueAI(); };

    async function queueAI() {
        if (aiBusy || Date.now() - aiFailedAt < 60000) return;
        const active = new Set(watchlist.map(w => w.symbol));
        const todo = newsStore.filter(n => active.has(n.company_ticker) && !aiCache[artKey(n)]).slice(0, 30);
        if (!todo.length) { setAiStatus(`AI sentiment active for ${Object.keys(aiCache).length} article(s).`); return; }
        aiBusy = true; setAiStatus(`Scoring ${todo.length} article(s) with AI…`);
        try {
            const res = await fetch(`${base}/sentiment`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: todo.map((n, i) => ({ id: String(i), ticker: n.company_ticker, title: String(n.title || '').slice(0, 300), summary: /^click headline/i.test(n.summary || '') ? '' : String(n.summary || '').slice(0, 600) })) }) });
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || `HTTP ${res.status}`);
            const { results } = await res.json();
            todo.forEach((n, i) => { const r = results && results[String(i)]; if (r && isNum(r.score)) aiCache[artKey(n)] = { score: Math.max(-1, Math.min(1, Number(r.score))), reason: String(r.reason || '').slice(0, 140) }; });
            const keys = Object.keys(aiCache); if (keys.length > 600) keys.slice(0, keys.length - 600).forEach(k => delete aiCache[k]);
            localStorage.setItem('ai_sent_v1', JSON.stringify(aiCache));
            setAiStatus('AI sentiment active.');
            _renderNews(lastNewsFilter);
        } catch (e) { aiFailedAt = Date.now(); setAiStatus(`AI sentiment unavailable (${e.message}). Showing keyword scores.`); }
        aiBusy = false;
    }
    const setAiStatus = t => { const el = $('aiSentStatus'); if (el) el.textContent = t; };
    async function initAI() {
        if (!proxyMode) return;
        try {
            const h = await (await fetch(`${base}/health`)).json();
            aiAvailable = Boolean(h.ai);
        } catch (_) { aiAvailable = false; }
        if (!aiAvailable) return;
        const grid = $('sentimentSummary');
        grid.insertAdjacentHTML('beforebegin', `<div class="ex-toolbar" id="aiSentBar"><label class="candle-toggle"><input type="checkbox" id="aiSentToggle" ${aiEnabled ? 'checked' : ''}> Use AI sentiment (Claude, scored on the server)</label><span class="table-note" id="aiSentStatus"></span></div>`);
        $('aiSentToggle').onchange = e => { aiEnabled = e.target.checked; localStorage.setItem('ai_sent_on', aiEnabled ? '1' : '0'); setAiStatus(aiEnabled ? '' : 'Using keyword scoring.'); _renderNews(lastNewsFilter); if (aiEnabled) queueAI(); };
        if (aiEnabled) { _renderNews(lastNewsFilter); queueAI(); }
    }

    /* ================= HEADER TOOLS, NAV, BOOTSTRAP ================= */
    function buildHeaderTools() {
        const bar = document.createElement('div');
        bar.className = 'container header-tools';
        bar.innerHTML = `<label for="wlSelect" style="color:#cbd5e1;font-size:0.85rem;font-weight:600">Watchlist:</label><select id="wlSelect" aria-label="Active watchlist"></select>
            <button id="wlNew" class="btn secondary" type="button">New</button><button id="wlRename" class="btn secondary" type="button">Rename</button><button id="wlDelete" class="btn secondary" type="button">Delete</button>
            <button id="themeBtn" class="btn secondary" type="button" style="margin-left:auto">${dark ? 'Light Mode' : 'Dark Mode'}</button>`;
        $('statusBanner').before(bar);
        $('wlSelect').onchange = e => switchList(e.target.value);
        $('wlNew').onclick = newList; $('wlRename').onclick = renameList; $('wlDelete').onclick = deleteList;
        $('themeBtn').onclick = toggleTheme;
        renderWlSelect();
    }
    function rebuildNav() {
        const old = document.querySelector('.section-nav'); if (old) old.remove();
        const labels = ['Watchlist', 'Quotes', 'Indices', 'Price & Returns', 'Dividends', 'Fundamentals', 'Candles', 'News', 'Portfolio', 'Screener', 'Earnings', 'Risk', 'DCF', 'Sectors', 'Peers & Statements', 'Alerts', 'Rates & VIX'];
        const secs = [...document.querySelectorAll('main > section.dashboard-section')];
        const nav = document.createElement('nav'); nav.className = 'section-nav'; nav.setAttribute('aria-label', 'Dashboard sections');
        nav.innerHTML = secs.map((s, i) => { if (!s.id) s.id = `sec-${i}`; return `<a href="#${s.id}">${labels[i] || 'Section ' + (i + 1)}</a>`; }).join('');
        document.querySelector('main').before(nav);
    }
    function renderExtras2() {
        if (!built) return;
        ['peerTicker', 'alertTicker'].forEach(refreshSelect);
        try { checkAlerts(); renderAlerts(); } catch (e) { console.warn('alerts error:', e); }
        renderWlSelect();
    }
    const _refresh2 = refreshAllUI;
    refreshAllUI = function () { _refresh2.apply(this, arguments); renderExtras2(); };

    document.addEventListener('DOMContentLoaded', () => {
        if (built) return;
        buildHeaderTools(); buildPeers(); buildAlerts(); buildRates(); rebuildNav();
        built = true;
        mirrorActiveList();
        renderExtras2();
        if (dark) restyleLightweight();
        initAI();
        if (proxyMode) setTimeout(loadRates, 1500);
    });
})();
