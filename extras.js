/* ============================================================
   extras.js: portfolio, screener, earnings & analysts, risk,
   DCF, sector heatmap, navigation, sharing, proxy mode.
   Loaded after app.js; reuses its stores and helpers.
   ============================================================ */
(function () {
    'use strict';

    const IMPORTER_VERSION = '3.1.2';
    const cfg = window.APP_CONFIG || {};
    const proxyMode = Boolean(cfg.apiBase);
    const $ = id => document.getElementById(id);
    const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    const fmtNum = (v, d = 2) => isNum(v) ? Number(v).toFixed(d) : '—';
    const fmtUsd = v => isNum(v) ? '$' + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
    const fmtPct = (v, d = 2) => isNum(v) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(d)}%` : '—';
    const cls = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
    const cleanSym = s => String(s || '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 10);
    const mean = a => a.reduce((t, x) => t + x, 0) / a.length;
    const std = a => { const m = mean(a); return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1)); };
    const kpi = (label, value, c = '') => `<div class="candle-stat"><div class="cs-label">${label}</div><div class="cs-value ${c}">${value}</div></div>`;
    let built = false;
    const charts = {};

    function downloadCSV(filename, rows) {
        const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    function finnhubGet(path, params) {
        const key = $('finnhubKey').value.trim();
        if (!key) return Promise.resolve({ ok: false, errorType: 'auth', message: 'A Finnhub key is required for this data.' });
        const qs = new URLSearchParams({ ...params, token: key });
        return fetchJson(`https://finnhub.io/api/v1/${path}?${qs}`, { label: `Finnhub ${path}` });
    }

    function addSection(id, title, html) {
        const s = document.createElement('section');
        s.className = 'dashboard-section';
        s.id = id;
        s.innerHTML = `<div class="section-header"><div class="title-with-badge"><h2>${title}</h2></div></div>${html}`;
        document.querySelector('main').appendChild(s);
        return s;
    }
    const symbolOptions = () => watchlist.map(w => `<option value="${w.symbol}">${w.symbol}</option>`).join('');
    function refreshSelect(id) {
        const sel = $(id); if (!sel) return;
        const cur = sel.value;
        sel.innerHTML = symbolOptions();
        sel.value = watchlist.some(w => w.symbol === cur) ? cur : (selectedTicker || watchlist[0].symbol);
    }
    const priceOf = sym => (quotesStore[sym] || {}).current_price;

    /* ---------------- 8. PORTFOLIO ---------------- */
    let holdings = [];
    try { holdings = JSON.parse(localStorage.getItem('portfolio_v1') || '[]'); } catch (_) { holdings = []; }
    const saveHoldings = () => localStorage.setItem('portfolio_v1', JSON.stringify(holdings));

    function buildPortfolio() {
        addSection('pfSection', '8. Portfolio Tracker', `
            <div class="ex-toolbar">
                <input id="pfTicker" placeholder="Ticker" maxlength="10" style="width:90px">
                <input id="pfShares" type="number" min="0" step="any" placeholder="Shares" style="width:100px">
                <input id="pfCost" type="number" min="0" step="any" placeholder="Cost / share ($)" style="width:130px">
                <button id="pfAdd" class="btn primary" type="button">Add Lot</button>
                <button id="pfExport" class="btn secondary" type="button">Export CSV</button>
                <button id="pfImportBtn" class="btn secondary" type="button">Import CSV</button>
                <input type="file" id="pfImport" accept=".csv,text/csv,.txt" tabindex="-1" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">
                <button id="pfPasteBtn" class="btn secondary" type="button">Paste CSV</button>
                <label class="candle-toggle"><input type="checkbox" id="pfReplace" checked> Replace existing holdings on import</label>
            </div>
            <div class="pf-status" id="pfStatus">Ready to import. Importer v${IMPORTER_VERSION}</div>
            <div id="pfPasteBox" style="display:none;margin-bottom:12px">
                <textarea id="pfPaste" rows="6" style="width:100%;padding:8px;border:1px solid var(--border-color);border-radius:8px;font-family:monospace;font-size:0.8rem" placeholder="Open your Schwab positions CSV in a text editor, copy everything, and paste it here."></textarea>
                <button id="pfPasteGo" class="btn primary" type="button" style="margin-top:6px">Import Pasted Text</button>
            </div>
            <div class="candle-stats" id="pfKpis"></div>
            <div class="ex-two">
                <div class="chart-container" style="height:300px"><canvas id="pfChart"></canvas></div>
                <div class="ex-table-wrap"><table id="pfTable"></table></div>
            </div>
            <p class="table-note" id="pfNote">Holdings are saved only in this browser. Adding a lot for a ticker you already hold averages the cost. Import works with Schwab, Fidelity-style position exports, or a simple ticker,shares,cost file.</p>`);

        $('pfAdd').onclick = async () => {
            const sym = cleanSym($('pfTicker').value), sh = Number($('pfShares').value), cost = Number($('pfCost').value);
            if (!sym || !(sh > 0) || !(cost >= 0)) { $('pfNote').textContent = 'Enter a ticker, a positive share count, and a cost per share.'; return; }
            addLot(sym, sh, cost);
            ['pfTicker', 'pfShares', 'pfCost'].forEach(i => $(i).value = '');
            await ensureOnWatchlist(sym);
            renderPortfolio();
        };
        $('pfExport').onclick = () => downloadCSV('portfolio.csv', [['ticker', 'shares', 'cost'], ...holdings.map(h => [h.symbol, h.shares, h.cost])]);
        const status = (msg, kind) => { const el = $('pfStatus'); el.textContent = msg; el.className = 'pf-status ' + (kind || ''); $('pfNote').textContent = ''; };
        const readText = f => f.text ? f.text() : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(f); });
        const doImport = text => {
            const result = parseHoldingsCSV(text);
            if (!result.lots.length) { status('No holdings imported. ' + result.notes.join(' '), 'err'); return; }
            if ($('pfReplace').checked) holdings = [];
            result.lots.forEach(l => addLot(l.symbol, l.shares, l.cost, l.filePx));
            status(`Imported ${result.lots.length} position(s)${$('pfReplace').checked ? ', replacing your previous holdings' : ''}. Prices marked * come from your file; add a ticker to your watchlist for live quotes. ` + result.notes.join(' '), 'ok');
            renderPortfolio();
        };
        $('pfImportBtn').onclick = () => $('pfImport').click();
        $('pfImport').onchange = async e => {
            const f = e.target.files && e.target.files[0];
            if (!f) { status('No file was selected.', 'err'); return; }
            status(`Reading ${f.name}…`);
            try { const text = await readText(f); e.target.value = ''; doImport(text); }
            catch (err) { console.error('Portfolio import failed:', err); status(`Import failed: ${err && err.message ? err.message : err}`, 'err'); }
        };
        $('pfPasteBtn').onclick = () => { const b = $('pfPasteBox'); b.style.display = b.style.display === 'none' ? 'block' : 'none'; };
        $('pfPasteGo').onclick = () => {
            try { doImport($('pfPaste').value); } catch (err) { console.error(err); status(`Import failed: ${err && err.message ? err.message : err}`, 'err'); }
        };
        $('pfTable').addEventListener('click', e => {
            const b = e.target.closest('[data-rm]'); if (!b) return;
            holdings = holdings.filter(h => h.symbol !== b.dataset.rm); saveHoldings(); renderPortfolio();
        });
    }
    // Minimal RFC-4180 CSV parser (handles quoted fields containing commas)
    function parseCSV(text) {
        const rows = []; let row = [], cell = '', q = false;
        text = text.replace(/^\uFEFF/, '');
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
            else if (c === '"') q = true;
            else if (c === ',') { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
            else cell += c;
        }
        if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
        return rows.filter(r => r.some(x => x.trim() !== ''));
    }
    function parseMoney(v) {
        if (v === null || v === undefined) return NaN;
        let t = String(v).trim(); if (!t || /^(--|n\/a|na|-)$/i.test(t)) return NaN;
        const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
        const n = Number(t.replace(/[$,%()\s-]/g, ''));
        return Number.isFinite(n) ? (neg ? -n : n) : NaN;
    }
    // Reads Schwab / Fidelity-style position exports (title lines above the header are skipped)
    // and our own ticker,shares,cost files.
    function parseHoldingsCSV(text) {
        const rows = parseCSV(text), notes = [], lots = [];
        const aliases = r => r.map(x => { const t = x.trim().toLowerCase(), m = t.match(/^(.*?)\s*\((.*)\)\s*$/); return m ? [t, m[1].trim(), m[2].trim()] : [t]; });
        const has = (cellAliases, names) => cellAliases.some(a => names.includes(a));
        const SYM = ['symbol', 'ticker'], QTY = ['quantity', 'shares', 'qty'];
        const hi = rows.findIndex(r => { const al = aliases(r); return al.some(c => has(c, SYM)) && al.some(c => has(c, QTY)); });
        if (hi < 0) return { lots, notes: ['Could not find a header row with Symbol and Quantity columns. Make sure you exported the Positions (holdings) file, not transaction history.'] };
        const al = aliases(rows[hi]);
        const col = names => al.findIndex(c => has(c, names));
        const iSym = col(SYM), iQty = col(QTY);
        const iPrice = col(['price', 'last price']), iType = col(['security type', 'asset type']);
        let iCost = col(['cost/share', 'cost per share', 'average cost basis', 'avg cost', 'average cost', 'cost']), costIsTotal = false;
        if (iCost < 0) { iCost = col(['cost basis', 'cost basis total', 'total cost basis']); costIsTotal = true; }
        const noCost = [], skipped = [];
        rows.slice(hi + 1).forEach(r => {
            const raw = (r[iSym] || '').trim(); if (!raw) return;
            if (/^(cash|account total|positions total|total|pending|--)/i.test(raw) || /total$/i.test(raw) || /\s/.test(raw) || /cash/i.test(r[iType] || '')) { if (!/total/i.test(raw)) skipped.push(raw); return; }
            const sym = cleanSym(raw.replace('/', '.')), qty = parseMoney(r[iQty]);
            if (!sym || !(qty > 0)) { skipped.push(raw); return; }
            let cost = iCost >= 0 ? parseMoney(r[iCost]) : NaN;
            if (Number.isFinite(cost) && costIsTotal) cost = cost / qty;
            if (!Number.isFinite(cost) || cost < 0) { const px = iPrice >= 0 ? parseMoney(r[iPrice]) : NaN; cost = Number.isFinite(px) ? px : 0; noCost.push(sym); }
            const fpx = iPrice >= 0 ? parseMoney(r[iPrice]) : NaN;
            lots.push({ symbol: sym, shares: qty, cost: Number(cost.toFixed(4)), filePx: Number.isFinite(fpx) && fpx > 0 ? fpx : null });
        });
        if (noCost.length) notes.push(`No cost basis in the file for ${noCost.join(', ')}; used the current price, so gain/loss shows 0% for those until you edit them.`);
        if (skipped.length) notes.push(`Skipped ${skipped.length} row(s) (cash, options, or unsupported): ${skipped.slice(0, 6).join(', ')}${skipped.length > 6 ? '…' : ''}.`);
        return { lots, notes };
    }
    function addLot(sym, shares, cost, filePx) {
        const h = holdings.find(x => x.symbol === sym);
        if (h) { h.cost = Number(((h.shares * h.cost + shares * cost) / (h.shares + shares)).toFixed(4)); h.shares += shares; }
        else holdings.push({ symbol: sym, shares, cost });
        if (filePx) holdings.find(x => x.symbol === sym).filePx = filePx;
        saveHoldings();
    }
    async function ensureOnWatchlist(sym) {
        if (watchlist.some(w => w.symbol === sym)) return;
        watchlist.push({ symbol: sym, name: sym });
        saveWatchlist(); seedInitialStores(); refreshAllUI();
        const fh = $('finnhubKey').value.trim(), td = $('twelveDataKey').value.trim();
        if (fh || td) { try { await syncSingleStock(sym, fh, td); } catch (_) { /* keep going */ } refreshAllUI(); }
    }
    function renderPortfolio() {
        if (!$('pfTable')) return;
        const rows = holdings.map(h => {
            const qt = quotesStore[h.symbol] || {}; const live = Number(qt.current_price);
            // only trust a quote that is genuinely live; otherwise prefer the price from the imported file
            const liveOk = Number.isFinite(live) && live > 0 && (qt.isLive || !(Number(h.filePx) > 0));
            const px = liveOk ? live : Number(h.filePx); const has = Number.isFinite(px) && px > 0;
            const value = has ? px * h.shares : null, cost = h.shares * h.cost;
            const q = quotesStore[h.symbol] || {};
            return { ...h, fromFile: has && !liveOk, px: has ? px : null, value, costTotal: cost, gain: has ? value - cost : null,
                gainPct: has && cost > 0 ? (value - cost) / cost * 100 : null, day: liveOk && isNum(q.change) ? q.change * h.shares : null };
        });
        const priced = rows.filter(r => r.value !== null);
        const totalVal = priced.reduce((t, r) => t + r.value, 0), totalCost = priced.reduce((t, r) => t + r.costTotal, 0);
        const totalGain = totalVal - totalCost, day = priced.reduce((t, r) => t + (r.day || 0), 0);
        $('pfKpis').innerHTML = rows.length ? [
            kpi('Market Value', fmtUsd(totalVal)), kpi('Cost Basis', fmtUsd(totalCost)),
            kpi('Total Gain / Loss', `${fmtUsd(totalGain)} (${fmtPct(totalCost > 0 ? totalGain / totalCost * 100 : null)})`, cls(totalGain)),
            kpi("Today's Change", fmtUsd(day), cls(day)), kpi('Positions', String(rows.length))
        ].join('') : '';
        $('pfTable').innerHTML = rows.length
            ? `<thead><tr><th>Ticker</th><th>Shares</th><th>Cost</th><th>Price</th><th>Value</th><th>Gain / Loss</th><th>Weight</th><th></th></tr></thead><tbody>${rows.map(r =>
                `<tr><td><strong>${r.symbol}</strong></td><td>${r.shares}</td><td>${fmtUsd(r.cost)}</td><td>${fmtUsd(r.px)}${r.fromFile ? '*' : ''}</td><td>${fmtUsd(r.value)}</td>
                <td class="${cls(r.gain)}">${r.gain === null ? '—' : `${fmtUsd(r.gain)} (${fmtPct(r.gainPct)})`}</td>
                <td>${r.value !== null && totalVal > 0 ? (r.value / totalVal * 100).toFixed(1) + '%' : '—'}</td>
                <td><button class="chip-remove" data-rm="${r.symbol}" title="Remove ${r.symbol}" aria-label="Remove ${r.symbol}">×</button></td></tr>`).join('')}</tbody>`
            : '<tbody><tr><td style="padding:20px;color:#64748b">No holdings yet. Add your first lot above.</td></tr></tbody>';
        if (charts.pf) charts.pf.destroy();
        charts.pf = null;
        if (priced.length) {
            const pal = priced.map((_, i) => `hsl(${(i * 47) % 360} 62% ${i % 2 ? 58 : 45}%)`);
            charts.pf = new Chart($('pfChart').getContext('2d'), {
                type: 'doughnut',
                data: { labels: priced.map(r => r.symbol), datasets: [{ data: priced.map(r => Number(r.value.toFixed(2))), backgroundColor: priced.map((_, i) => pal[i % pal.length]) }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: 'Allocation by Position' }, legend: { position: 'right' } } }
            });
        }
    }

    /* ---------------- 9. SCREENER + COMPOSITE SCORE ---------------- */
    const SCREEN_FILTERS = [
        { id: 'scrMaxPE', label: 'Max P/E', key: 'peTTM', op: 'max' },
        { id: 'scrMinROE', label: 'Min ROE %', key: 'roeTTM', op: 'min' },
        { id: 'scrMinMargin', label: 'Min Net Margin %', key: 'netProfitMarginTTM', op: 'min' },
        { id: 'scrMaxDE', label: 'Max Debt/Equity', key: 'totalDebt/totalEquityQuarterly', op: 'max' },
        { id: 'scrMinGrowth', label: 'Min Revenue Growth %', key: 'revenueGrowthTTMYoy', op: 'min' },
        { id: 'scrMinFCFY', label: 'Min FCF Yield %', key: 'fcfYield', op: 'min' }
    ];
    let screenRows = [];

    function buildScreener() {
        addSection('screenSection', '9. Screener & Composite Score', `
            <div class="ex-toolbar">${SCREEN_FILTERS.map(f => `<label class="ex-field">${f.label}<input id="${f.id}" type="number" step="any" placeholder="any"></label>`).join('')}
                <button id="scrReset" class="btn secondary" type="button">Clear</button>
                <button id="scrExport" class="btn secondary" type="button">Export CSV</button></div>
            <p class="table-note">Scores (0-100) rank each stock against the other stocks in <em>your watchlist</em> on every metric in a category, then average them. Add more tickers for a more meaningful ranking. A blank filter is ignored; a stock missing a filtered metric fails that filter.</p>
            <div class="ex-table-wrap"><table id="scrTable"></table></div>`);
        SCREEN_FILTERS.forEach(f => $(f.id).addEventListener('input', renderScreener));
        $('scrReset').onclick = () => { SCREEN_FILTERS.forEach(f => $(f.id).value = ''); renderScreener(); };
        $('scrExport').onclick = () => downloadCSV('screener.csv', [['ticker', 'score', 'valuation', 'profitability', 'health', 'cashflow', 'growth', 'passes'], ...screenRows.map(r => [r.sym, r.overall?.toFixed(0), ...['valuation', 'profitability', 'health', 'cashflow', 'growth'].map(c => r.cat[c]?.toFixed(0)), r.pass ? 'yes' : 'no'])]);
    }
    function pctRank(values, i, higherBetter) {
        const v = values[i]; if (v === null) return null;
        const others = values.filter((x, j) => j !== i && x !== null);
        if (!others.length) return 50;
        const beaten = others.reduce((t, x) => t + (v === x ? 0.5 : (higherBetter ? v > x : v < x) ? 1 : 0), 0);
        return beaten / others.length * 100;
    }
    function renderScreener() {
        if (!$('scrTable')) return;
        const syms = watchlist.map(w => w.symbol).filter(s => fundamentalsStore[s]);
        if (!syms.length) { $('scrTable').innerHTML = '<tbody><tr><td style="padding:20px;color:#64748b">Fundamentals not loaded yet. Sync with a Finnhub key to enable the screener.</td></tr></tbody>'; screenRows = []; return; }
        const catScores = {};
        Object.entries(FUNDAMENTAL_CATEGORIES).forEach(([ck, cat]) => {
            const per = syms.map(() => []);
            cat.metrics.filter(m => m.hint).forEach(m => {
                const vals = syms.map(s => { const v = getFundValue(s, m); return v === null ? null : v; });
                syms.forEach((_, i) => { const r = pctRank(vals, i, m.hint === 'high'); if (r !== null) per[i].push(r); });
            });
            catScores[ck] = per.map(a => a.length ? mean(a) : null);
        });
        screenRows = syms.map((sym, i) => {
            const cat = {}; Object.keys(catScores).forEach(k => cat[k] = catScores[k][i]);
            const avail = Object.values(cat).filter(v => v !== null);
            const pass = SCREEN_FILTERS.every(f => {
                const raw = $(f.id).value; if (raw === '') return true;
                const m = { key: f.key }; const v = getFundValue(sym, m); if (v === null) return false;
                return f.op === 'max' ? v <= Number(raw) : v >= Number(raw);
            });
            return { sym, cat, overall: avail.length ? mean(avail) : null, pass };
        }).sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
        const heat = v => v === null ? '<td>—</td>' : `<td style="background:rgba(37,99,235,${(v / 100 * 0.45).toFixed(2)})">${v.toFixed(0)}</td>`;
        $('scrTable').innerHTML = `<thead><tr><th>Ticker</th><th>Overall</th><th>Valuation</th><th>Profitability</th><th>Fin. Health</th><th>Cash Flow</th><th>Growth</th><th>Filters</th></tr></thead><tbody>${screenRows.map(r =>
            `<tr class="${r.pass ? '' : 'ex-dim'}"><td><strong>${r.sym}</strong></td>${heat(r.overall)}${['valuation', 'profitability', 'health', 'cashflow', 'growth'].map(c => heat(r.cat[c])).join('')}<td>${r.pass ? '<span class="sentiment-badge pos">Pass</span>' : '<span class="sentiment-badge neg">Fail</span>'}</td></tr>`).join('')}</tbody>`;
    }

    /* ---------------- 10. EARNINGS, ANALYSTS, INSIDERS ---------------- */
    const eaCache = {};
    const TX = { P: 'Purchase', S: 'Sale', A: 'Award', M: 'Option exercise', G: 'Gift', F: 'Tax withholding', D: 'Disposition', C: 'Conversion' };

    function buildEarnings() {
        addSection('eaSection', '10. Earnings, Analysts & Insiders', `
            <div class="ex-toolbar"><label class="ex-field">Stock<select id="eaTicker" class="range-select"></select></label>
                <button id="eaLoad" class="btn primary" type="button">Load Data</button><span class="table-note" id="eaStatus">Requires a Finnhub key (or a configured proxy).</span></div>
            <div class="candle-stats" id="eaKpis"></div>
            <div class="ex-two"><div class="chart-container" style="height:260px"><canvas id="eaChart"></canvas></div><div class="chart-container" style="height:260px"><canvas id="eaRecChart"></canvas></div></div>
            <h3 class="ex-h3">Recent Insider Transactions</h3>
            <div class="ex-table-wrap"><table id="eaInsiders"></table></div>`);
        $('eaLoad').onclick = loadEarnings;
        $('eaTicker').onchange = () => renderEarnings();
    }
    async function loadEarnings() {
        const sym = $('eaTicker').value; if (!sym) return;
        $('eaStatus').textContent = `Loading ${sym}…`;
        const today = new Date(), to = new Date(today.getTime() + 120 * 864e5), iso = d => d.toISOString().slice(0, 10);
        const [earn, rec, cal, ins] = await Promise.all([
            finnhubGet('stock/earnings', { symbol: sym, limit: 8 }),
            finnhubGet('stock/recommendation', { symbol: sym }),
            finnhubGet('calendar/earnings', { symbol: sym, from: iso(today), to: iso(to) }),
            finnhubGet('stock/insider-transactions', { symbol: sym })
        ]);
        const bad = [earn, rec, cal, ins].find(r => !r.ok);
        if (earn.ok === false && rec.ok === false && cal.ok === false && ins.ok === false) {
            $('eaStatus').textContent = `Could not load data: ${bad.message}`; return;
        }
        eaCache[sym] = {
            earn: earn.ok && Array.isArray(earn.data) ? earn.data.slice().reverse() : [],
            rec: rec.ok && Array.isArray(rec.data) ? rec.data[0] : null,
            next: cal.ok ? (cal.data?.earningsCalendar || [])[0] : null,
            ins: ins.ok ? (ins.data?.data || []).slice(0, 25) : [], at: Date.now()
        };
        $('eaStatus').textContent = `Loaded ${sym} at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.${bad ? ' Some endpoints were unavailable.' : ''}`;
        renderEarnings();
    }
    function renderEarnings() {
        const sym = $('eaTicker')?.value, d = eaCache[sym];
        ['ea', 'eaRec'].forEach(k => { if (charts[k]) { charts[k].destroy(); charts[k] = null; } });
        if (!d) { $('eaKpis').innerHTML = ''; $('eaInsiders').innerHTML = ''; return; }
        let consensus = '—', total = 0;
        if (d.rec) {
            const r = d.rec; total = r.strongBuy + r.buy + r.hold + r.sell + r.strongSell;
            const sc = total ? (5 * r.strongBuy + 4 * r.buy + 3 * r.hold + 2 * r.sell + r.strongSell) / total : null;
            consensus = sc === null ? '—' : `${sc >= 4.2 ? 'Strong Buy' : sc >= 3.4 ? 'Buy' : sc >= 2.6 ? 'Hold' : sc >= 1.8 ? 'Sell' : 'Strong Sell'} (${sc.toFixed(2)}/5)`;
        }
        const last = d.earn[d.earn.length - 1];
        const buys = d.ins.filter(t => t.transactionCode === 'P').reduce((t, x) => t + Math.abs(x.change || 0), 0);
        const sells = d.ins.filter(t => t.transactionCode === 'S').reduce((t, x) => t + Math.abs(x.change || 0), 0);
        $('eaKpis').innerHTML = [
            kpi('Next Earnings', d.next ? d.next.date : 'Not scheduled'), kpi('Analyst Consensus', consensus), kpi('Analysts Covering', total || '—'),
            kpi('Last EPS Surprise', last && isNum(last.surprisePercent) ? fmtPct(last.surprisePercent) : '—', last ? cls(last.surprisePercent) : ''),
            kpi('Insider Buys vs Sells (shares)', `${buys.toLocaleString()} / ${sells.toLocaleString()}`)
        ].join('');
        if (d.earn.length) {
            charts.ea = new Chart($('eaChart').getContext('2d'), {
                type: 'bar',
                data: { labels: d.earn.map(e => `${e.year} Q${e.quarter}`), datasets: [
                    { label: 'EPS Estimate', data: d.earn.map(e => e.estimate), backgroundColor: 'rgba(148,163,184,0.7)', borderRadius: 4 },
                    { label: 'EPS Actual', data: d.earn.map(e => e.actual), backgroundColor: d.earn.map(e => e.actual >= e.estimate ? 'rgba(22,163,74,0.85)' : 'rgba(220,38,38,0.85)'), borderRadius: 4 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: 'EPS: Actual vs Estimate' } } }
            });
        }
        if (d.rec) {
            const r = d.rec;
            charts.eaRec = new Chart($('eaRecChart').getContext('2d'), {
                type: 'bar',
                data: { labels: ['Strong Buy', 'Buy', 'Hold', 'Sell', 'Strong Sell'], datasets: [{ data: [r.strongBuy, r.buy, r.hold, r.sell, r.strongSell], backgroundColor: ['#15803d', '#4ade80', '#fbbf24', '#f87171', '#b91c1c'], borderRadius: 4 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: `Analyst Ratings (${r.period})` } } }
            });
        }
        $('eaInsiders').innerHTML = d.ins.length ? `<thead><tr><th>Date</th><th>Insider</th><th>Type</th><th>Shares Changed</th><th>Price</th></tr></thead><tbody>${d.ins.slice(0, 12).map(t =>
            `<tr><td>${t.transactionDate || t.filingDate || '—'}</td><td>${String(t.name || '—').replace(/</g, '&lt;')}</td><td>${TX[t.transactionCode] || t.transactionCode || '—'}</td><td class="${cls(t.change)}">${isNum(t.change) ? Number(t.change).toLocaleString() : '—'}</td><td>${fmtUsd(t.transactionPrice)}</td></tr>`).join('')}</tbody>`
            : '<tbody><tr><td style="padding:16px;color:#64748b">No insider transactions returned.</td></tr></tbody>';
    }

    /* ---------------- 11. RISK ANALYTICS ---------------- */
    function returnsMap(sym, n) {
        const rec = historyStore[sym]; if (!rec || !rec.ohlcv) return null;
        const bars = rec.ohlcv.slice(-(n + 1)), m = new Map();
        for (let i = 1; i < bars.length; i++) if (bars[i - 1].close > 0) m.set(bars[i].date, bars[i].close / bars[i - 1].close - 1);
        return { map: m, closes: bars.map(b => b.close), real: rec.isReal };
    }
    function indexReturns(n) {
        const d = indicesFullStore.dates || [], p = indicesFullStore.SP500 || [], m = new Map();
        for (let i = Math.max(1, d.length - n - 1); i < d.length; i++) if (p[i - 1] > 0) m.set(d[i], p[i] / p[i - 1] - 1);
        return { map: m, real: indicesFullStore.isReal };
    }
    function buildRisk() {
        addSection('riskSection', '11. Risk Analytics & Correlation', `
            <div class="ex-toolbar"><label class="ex-field">Window<select id="riskWin" class="range-select"><option value="63">3 Months</option><option value="126">6 Months</option><option value="252" selected>1 Year</option></select></label>
                <label class="ex-field">Risk-free rate %<input id="riskRf" type="number" step="0.1" value="4.0" style="width:80px"></label></div>
            <p class="table-note" id="riskNote"></p>
            <div class="ex-table-wrap"><table id="riskTable"></table></div>
            <h3 class="ex-h3">Correlation of Daily Returns</h3>
            <p class="table-note">Values near +1 mean two stocks move together (less diversification); near 0 or negative means they diversify each other.</p>
            <div class="ex-table-wrap"><table id="corrTable" class="corr"></table></div>
            <div class="candle-stats" id="corrKpi"></div>`);
        $('riskWin').onchange = renderRisk; $('riskRf').oninput = renderRisk;
    }
    function renderRisk() {
        if (!$('riskTable')) return;
        const n = Number($('riskWin').value), rf = Number($('riskRf').value) || 0;
        const idx = indexReturns(n), data = {};
        let anySim = !idx.real;
        watchlist.forEach(w => { const r = returnsMap(w.symbol, n); if (r && r.map.size > 5) { data[w.symbol] = r; if (!r.real) anySim = true; } });
        const syms = Object.keys(data);
        $('riskNote').textContent = anySim ? 'Some series are simulated placeholders (no Twelve Data key), so these figures are illustrative, not real.' : 'Computed from daily closes. Past volatility does not predict future risk.';
        const rows = syms.map(sym => {
            const rets = [...data[sym].map.values()], cl = data[sym].closes;
            const vol = std(rets) * Math.sqrt(252) * 100, annRet = mean(rets) * 252 * 100;
            let peak = cl[0], mdd = 0; cl.forEach(c => { peak = Math.max(peak, c); mdd = Math.min(mdd, c / peak - 1); });
            const pairs = [...data[sym].map].filter(([d]) => idx.map.has(d));
            let beta = null;
            if (pairs.length > 20) {
                const a = pairs.map(p => p[1]), b = pairs.map(p => idx.map.get(p[0])), ma = mean(a), mb = mean(b);
                const cov = a.reduce((t, x, i) => t + (x - ma) * (b[i] - mb), 0) / (a.length - 1), vb = b.reduce((t, y) => t + (y - mb) ** 2, 0) / (b.length - 1);
                beta = vb > 0 ? cov / vb : null;
            }
            return { sym, vol, annRet, sharpe: vol > 0 ? (annRet - rf) / vol : null, mdd: mdd * 100, beta };
        });
        $('riskTable').innerHTML = rows.length ? `<thead><tr><th>Ticker</th><th>Annualized Volatility</th><th>Annualized Return</th><th>Sharpe Ratio</th><th>Max Drawdown</th><th>Beta vs S&amp;P 500</th></tr></thead><tbody>${rows.map(r =>
            `<tr><td><strong>${r.sym}</strong></td><td>${fmtNum(r.vol, 1)}%</td><td class="${cls(r.annRet)}">${fmtPct(r.annRet, 1)}</td><td>${fmtNum(r.sharpe)}</td><td class="down">${fmtNum(r.mdd, 1)}%</td><td>${fmtNum(r.beta)}</td></tr>`).join('')}</tbody>`
            : '<tbody><tr><td style="padding:16px;color:#64748b">Not enough price history yet.</td></tr></tbody>';
        // correlation matrix
        const corr = (a, b) => {
            const ds = [...data[a].map.keys()].filter(d => data[b].map.has(d)); if (ds.length < 20) return null;
            const x = ds.map(d => data[a].map.get(d)), y = ds.map(d => data[b].map.get(d)), mx = mean(x), my = mean(y);
            const c = x.reduce((t, v, i) => t + (v - mx) * (y[i] - my), 0); const sx = Math.sqrt(x.reduce((t, v) => t + (v - mx) ** 2, 0)), sy = Math.sqrt(y.reduce((t, v) => t + (v - my) ** 2, 0));
            return sx && sy ? c / (sx * sy) : null;
        };
        const pairVals = [];
        $('corrTable').innerHTML = syms.length > 1 ? `<thead><tr><th></th>${syms.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>${syms.map(a => `<tr><th>${a}</th>${syms.map(b => {
            if (a === b) return '<td class="corr-self">1.00</td>';
            const c = corr(a, b); if (c === null) return '<td>—</td>'; if (a < b) pairVals.push(c);
            const al = Math.min(0.85, Math.abs(c)).toFixed(2);
            return `<td style="background:${c >= 0 ? `rgba(37,99,235,${al})` : `rgba(220,38,38,${al})`};color:${Math.abs(c) > 0.55 ? '#fff' : 'inherit'}">${c.toFixed(2)}</td>`;
        }).join('')}</tr>`).join('')}</tbody>` : '<tbody><tr><td style="padding:16px;color:#64748b">Add at least two stocks.</td></tr></tbody>';
        const avg = pairVals.length ? mean(pairVals) : null;
        $('corrKpi').innerHTML = avg === null ? '' : kpi('Avg Pairwise Correlation', avg.toFixed(2)) + kpi('Diversification', avg > 0.7 ? 'Low' : avg > 0.4 ? 'Moderate' : 'Good', avg > 0.7 ? 'down' : avg <= 0.4 ? 'up' : '');
    }

    /* ---------------- 12. DCF VALUATION ---------------- */
    function runDCF(fcf, g1, g2, gt, r) {
        if (!(r > gt)) return null;
        let f = fcf, pv = 0;
        const rows = [];
        for (let y = 1; y <= 10; y++) { f *= 1 + (y <= 5 ? g1 : g2) / 100; const d = f / Math.pow(1 + r / 100, y); pv += d; rows.push({ y, f, d }); }
        const tv = f * (1 + gt / 100) / ((r - gt) / 100), pvTv = tv / Math.pow(1 + r / 100, 10);
        return { iv: pv + pvTv, pvFcf: pv, pvTv, rows };
    }
    function buildDCF() {
        addSection('dcfSection', '12. DCF Valuation Model', `
            <div class="ex-toolbar">
                <label class="ex-field">Stock<select id="dcfTicker" class="range-select"></select></label>
                <label class="ex-field">FCF / share ($)<input id="dcfFcf" type="number" step="any"></label>
                <label class="ex-field">Growth yrs 1-5 %<input id="dcfG1" type="number" step="0.5" value="10"></label>
                <label class="ex-field">Growth yrs 6-10 %<input id="dcfG2" type="number" step="0.5" value="6"></label>
                <label class="ex-field">Terminal growth %<input id="dcfGt" type="number" step="0.25" value="2.5"></label>
                <label class="ex-field">Discount rate %<input id="dcfR" type="number" step="0.5" value="9"></label>
                <button id="dcfFill" class="btn secondary" type="button">Use Live FCF</button></div>
            <div class="candle-stats" id="dcfKpis"></div>
            <h3 class="ex-h3">Sensitivity: Fair Value by Discount Rate &amp; Terminal Growth</h3>
            <div class="ex-table-wrap"><table id="dcfSens"></table></div>
            <p class="table-note">A two-stage discounted cash flow. Results are highly sensitive to the growth and discount assumptions, so treat the output as a range to question, not a price target. Not investment advice.</p>`);
        ['dcfFcf', 'dcfG1', 'dcfG2', 'dcfGt', 'dcfR'].forEach(i => $(i).addEventListener('input', renderDCF));
        $('dcfTicker').onchange = () => { fillDcfFcf(); renderDCF(); };
        $('dcfFill').onclick = () => { fillDcfFcf(true); renderDCF(); };
    }
    function fillDcfFcf(force) {
        const m = fundamentalsStore[$('dcfTicker').value], v = m && m.freeCashFlowPerShareTTM;
        if (isNum(v) && (force || $('dcfFcf').value === '' || $('dcfFcf').dataset.auto === '1')) { $('dcfFcf').value = Number(v).toFixed(2); $('dcfFcf').dataset.auto = '1'; }
    }
    function renderDCF() {
        if (!$('dcfKpis')) return;
        const sym = $('dcfTicker').value, v = id => Number($(id).value), px = Number(priceOf(sym));
        const out = runDCF(v('dcfFcf'), v('dcfG1'), v('dcfG2'), v('dcfGt'), v('dcfR'));
        if (!out || !(v('dcfFcf') > 0)) { $('dcfKpis').innerHTML = kpi('Status', v('dcfFcf') > 0 ? 'Discount rate must exceed terminal growth' : 'Enter a positive FCF per share'); $('dcfSens').innerHTML = ''; return; }
        const mos = px > 0 ? (out.iv - px) / out.iv * 100 : null;
        $('dcfKpis').innerHTML = [kpi('Intrinsic Value / Share', fmtUsd(out.iv)), kpi('Current Price', fmtUsd(px)),
            kpi('Margin of Safety', fmtPct(mos, 1), cls(mos)), kpi('Share of Value from Terminal', `${(out.pvTv / out.iv * 100).toFixed(0)}%`)].join('');
        const rs = [-2, -1, 0, 1, 2].map(d => v('dcfR') + d), gs = [-1, 0, 1].map(d => v('dcfGt') + d);
        $('dcfSens').innerHTML = `<thead><tr><th>Discount \\ Terminal g</th>${gs.map(g => `<th>${g.toFixed(2)}%</th>`).join('')}</tr></thead><tbody>${rs.map(r => `<tr><th>${r.toFixed(1)}%</th>${gs.map(g => {
            const o = runDCF(v('dcfFcf'), v('dcfG1'), v('dcfG2'), g, r); if (!o) return '<td>—</td>';
            return `<td class="${px > 0 ? (o.iv >= px ? 'up' : 'down') : ''}">${fmtUsd(o.iv)}</td>`;
        }).join('')}</tr>`).join('')}</tbody>`;
    }

    /* ---------------- 13. SECTORS & MARKET ---------------- */
    const SECTORS = [['XLK', 'Technology'], ['XLF', 'Financials'], ['XLV', 'Health Care'], ['XLY', 'Cons. Discretionary'], ['XLP', 'Cons. Staples'], ['XLE', 'Energy'],
        ['XLI', 'Industrials'], ['XLB', 'Materials'], ['XLU', 'Utilities'], ['XLRE', 'Real Estate'], ['XLC', 'Communication']];
    const MARKETS = [['SPY', 'S&P 500'], ['QQQ', 'Nasdaq 100'], ['DIA', 'Dow Jones'], ['IWM', 'Russell 2000']];
    let sectorAt = 0;
    function buildSectors() {
        addSection('sectorSection', '13. Sector Heatmap & Market Snapshot', `
            <div class="ex-toolbar"><button id="secLoad" class="btn primary" type="button">Refresh</button><span class="table-note" id="secStatus">Today's move in the 11 S&amp;P 500 sector ETFs and major index ETFs (Finnhub quotes).</span></div>
            <h3 class="ex-h3">Major Indexes</h3><div class="heat-grid" id="mktGrid"></div>
            <h3 class="ex-h3">Sectors</h3><div class="heat-grid" id="secGrid"></div>`);
        $('secLoad').onclick = loadSectors;
    }
    async function loadSectors() {
        if (Date.now() - sectorAt < 20000) return;
        if (!$('finnhubKey').value.trim()) { $('secStatus').textContent = 'A Finnhub key (or configured proxy) is required.'; return; }
        sectorAt = Date.now(); $('secStatus').textContent = 'Loading…';
        const all = [...MARKETS, ...SECTORS];
        const res = await Promise.all(all.map(([s]) => finnhubGet('quote', { symbol: s })));
        const val = {}; all.forEach(([s], i) => { if (res[i].ok && isNum(res[i].data?.dp) && res[i].data.c) val[s] = { dp: res[i].data.dp, c: res[i].data.c }; });
        const tile = ([s, n]) => { const q = val[s]; const a = q ? Math.min(0.8, Math.abs(q.dp) / 3.5 + 0.12) : 0;
            const bg = !q ? 'var(--bg-color)' : q.dp >= 0 ? `rgba(22,163,74,${a})` : `rgba(220,38,38,${a})`;
            return `<div class="heat-tile" style="background:${bg};color:${q && a > 0.5 ? '#fff' : 'var(--text-primary)'}"><div class="ht-name">${n}</div><div class="ht-sym">${s}</div><div class="ht-val">${q ? fmtPct(q.dp) : '—'}</div></div>`; };
        $('mktGrid').innerHTML = MARKETS.map(tile).join('');
        $('secGrid').innerHTML = SECTORS.slice().sort((a, b) => (val[b[0]]?.dp ?? -99) - (val[a[0]]?.dp ?? -99)).map(tile).join('');
        $('secStatus').textContent = Object.keys(val).length ? `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Data may be delayed.` : 'No quotes returned. Check your key and try again.';
    }

    /* ---------------- NAV, SHARING, BOOTSTRAP ---------------- */
    function buildNav() {
        const labels = ['Watchlist', 'Quotes', 'Indices', 'Price & Returns', 'Dividends', 'Fundamentals', 'Candles', 'News', 'Portfolio', 'Screener', 'Earnings', 'Risk', 'DCF', 'Sectors'];
        const secs = [...document.querySelectorAll('main > section.dashboard-section')];
        const nav = document.createElement('nav');
        nav.className = 'section-nav'; nav.setAttribute('aria-label', 'Dashboard sections');
        nav.innerHTML = secs.map((s, i) => { if (!s.id) s.id = `sec-${i}`; return `<a href="#${s.id}">${labels[i] || 'Section ' + (i + 1)}</a>`; }).join('');
        document.querySelector('main').before(nav);
    }
    function sharedUrl() { return `${location.origin}${location.pathname}?w=${watchlist.map(w => w.symbol).join(',')}`; }
    function applySharedWatchlist() {
        const w = new URLSearchParams(location.search).get('w'); if (!w) return;
        const syms = [...new Set(w.split(',').map(cleanSym).filter(Boolean))].slice(0, 15); if (!syms.length) return;
        watchlist = syms.map(s => ({ symbol: s, name: (DEFAULT_COMPANIES.find(c => c.symbol === s) || {}).name || s }));
        saveWatchlist(); selectedTicker = syms[0]; seedInitialStores(); refreshAllUI();
    }
    function addHeaderTools() {
        const box = document.querySelector('.api-controls');
        const share = document.createElement('button'); share.className = 'btn secondary'; share.type = 'button'; share.textContent = 'Share Watchlist';
        share.onclick = async () => { const u = sharedUrl(); try { await navigator.clipboard.writeText(u); setBanner('Link copied. Anyone who opens it gets this watchlist.', 'success'); } catch (_) { window.prompt('Copy this link:', u); } };
        box.appendChild(share);
        const exp = document.createElement('button'); exp.className = 'btn secondary'; exp.type = 'button'; exp.textContent = 'Export Watchlist CSV';
        exp.onclick = () => downloadCSV('watchlist.csv', [['ticker', 'price', 'day_change_pct', 'pe_ttm', 'roe_ttm', 'net_margin', 'rev_growth_yoy'], ...watchlist.map(w => {
            const g = k => { const v = getFundValue(w.symbol, { key: k }); return v === null ? '' : v; };
            const q = quotesStore[w.symbol] || {}; return [w.symbol, q.current_price ?? '', q.percentage_change ?? '', g('peTTM'), g('roeTTM'), g('netProfitMarginTTM'), g('revenueGrowthTTMYoy')]; })]);
        box.appendChild(exp);
        if (proxyMode) {
            ['finnhubKey', 'twelveDataKey'].forEach(id => { $(id).value = 'server-managed'; $(id).style.display = 'none'; });
            $('saveKeyBtn').textContent = 'Refresh Data';
            const sub = document.querySelector('.subtitle'); if (sub) sub.textContent = 'Live market data served securely through the dashboard backend. No API key needed.';
            setBanner('Live data is provided by the server. Click <strong>Refresh Data</strong> to update.');
        }
    }

    function renderExtras() {
        if (!built) return;
        ['eaTicker', 'dcfTicker'].forEach(refreshSelect);
        [renderPortfolio, renderScreener, renderEarnings, renderRisk, () => { fillDcfFcf(); renderDCF(); }].forEach(fn => { try { fn(); } catch (e) { console.warn('extras render error:', e); } });
    }

    // Wrap app.js entry points so the new sections stay in sync
    const _refresh = refreshAllUI;
    refreshAllUI = function () { _refresh.apply(this, arguments); renderExtras(); };
    const _sync = syncEntireWatchlist;
    syncEntireWatchlist = async function () { await _sync.apply(this, arguments); loadSectors(); renderExtras(); };

    document.addEventListener('DOMContentLoaded', () => {
        if (built) return;
        buildPortfolio(); buildScreener(); buildEarnings(); buildRisk(); buildDCF(); buildSectors();
        buildNav(); addHeaderTools(); built = true;
        applySharedWatchlist();
        renderExtras();
        if (proxyMode) syncEntireWatchlist('server-managed', 'server-managed');
    });
})();
