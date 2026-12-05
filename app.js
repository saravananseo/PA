(() => {
'use strict';

/* ================================================================
   Constants
   ================================================================ */
const SEED = window.SEED;
const STORE_KEY = 'cashflow-pwa:v1';
const CATS = {
  income: ['Salary', 'Interest', 'Dividend', 'Hedging', 'Others'],
  expense: ['Food', 'Cloths', 'Medical', 'Travel', 'Education', 'Rent', 'Others'],
};
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MON_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const PALETTE = ['#7ee8a8','#d6ffe3','#3fb27f','#e7f58a','#8fd3ff','#ffb86b','#b59cff','#6ee7d1','#ff8c82','#94a3a0','#ffd166','#5eead4'];
const CAT_ICON = { Salary: '💼', Interest: '🏦', Dividend: '📈', Hedging: '🛡️', Others: '🧾',
  Food: '🍲', Cloths: '👕', Medical: '💊', Travel: '✈️', Education: '🎓', Rent: '🏠' };
const catIcon = c => CAT_ICON[c] || '•';
const INCOME_COLOR = '#7ee8a8';
const EXPENSE_COLOR = '#ff8c82';
const DAY = 86400000;

/* ================================================================
   Utilities
   ================================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const todayDate = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = arr => arr.reduce((a, b) => a + b, 0);
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

const inr = (n, dec = 0) => {
  const v = Number(n) || 0;
  return (v < 0 ? '−' : '') + '₹' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
};
const compact = n => {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(a >= 1e8 ? 0 : 1) + 'Cr';
  if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(a >= 1e6 ? 0 : 1) + 'L';
  if (a >= 1e3) return s + '₹' + (a / 1e3).toFixed(0) + 'k';
  return s + '₹' + Math.round(a);
};
const short = n => { const a = Math.abs(n), s = n < 0 ? '−' : ''; if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + ' Cr'; if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(2) + ' L'; return inr(n); };
const pct = (x, dec = 1) => (isFinite(x) ? (x * 100).toFixed(dec) + '%' : '—');
const fmtDate = s => { const d = parseISO(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const decimalsFor = n => (Number(n) % 1 ? 2 : 0);
const niceMax = v => {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

/* ================================================================
   Loan maths (mirrors the workbook: DATEDIF months + 5-day rule)
   ================================================================ */
function edate(d0, months) {
  const t = d0.getMonth() + months;
  const y = d0.getFullYear() + Math.floor(t / 12);
  const mo = ((t % 12) + 12) % 12;
  const last = new Date(y, mo + 1, 0).getDate();
  return new Date(y, mo, Math.min(d0.getDate(), last));
}
function monthsCharged(a, b) {
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  const anchor = edate(a, m);
  const days = Math.round((b - anchor) / DAY);
  return Math.max(0, m + (days >= 5 ? 1 : 0));
}
function loanInfo(L) {
  const closed = !!L.release;
  const end = closed ? parseISO(L.release) : todayDate();
  const months = monthsCharged(parseISO(L.given), end);
  return { closed, months, interest: L.capital * L.rate * months };
}
function loanSummary() {
  const s = { openCount: 0, openCapital: 0, monthlyInterest: 0, accruedOpen: 0, closedCount: 0, realised: 0 };
  for (const L of state.loans) {
    const I = loanInfo(L);
    if (I.closed) { s.closedCount++; s.realised += I.interest; }
    else { s.openCount++; s.openCapital += L.capital; s.monthlyInterest += L.capital * L.rate; s.accruedOpen += I.interest; }
  }
  return s;
}

/* ---- fixed deposits: interest is paid monthly on the anniversary of the given date ---- */
function fdEvents(F) {
  const a = parseISO(F.given);
  const end = F.release ? parseISO(F.release) : todayDate();
  const ev = [];
  for (let k = 1; k < 1200; k++) {
    const d = edate(a, k);
    if (d > end) break;
    ev.push(d);
  }
  return ev;
}
function fdInfo(F, year) {
  const ev = fdEvents(F);
  const perMonth = F.capital * F.rate;
  const inYear = ev.filter(d => d.getFullYear() === year);
  return { closed: !!F.release, months: ev.length, perMonth, interest: perMonth * ev.length, inYear, interestYear: perMonth * inYear.length };
}
function fdTotals(year) {
  const t = { openCount: 0, principal: 0, monthlyOpen: 0, interestYear: 0, interestAll: 0 };
  for (const F of state.fds) {
    const I = fdInfo(F, year);
    if (!I.closed) { t.openCount++; t.principal += F.capital; t.monthlyOpen += I.perMonth; }
    t.interestYear += I.interestYear;
    t.interestAll += I.interest;
  }
  return t;
}

/* ================================================================
   State & persistence
   ================================================================ */
function seedState() {
  const assets = {};
  SEED.months.forEach((mk, i) => {
    const row = {};
    SEED.assetNames.forEach(n => { const v = SEED.assets[n][i]; if (v != null) row[n] = v; });
    if (Object.keys(row).length) assets[mk] = row;
  });
  return {
    version: 1,
    tx: SEED.tx.map(t => ({ ...t })),
    assetNames: [...SEED.assetNames],
    assets,
    loans: SEED.loans.map((l, i) => ({
      id: 'S' + (i + 1), ref: l.loanNo || '', given: l.given, capital: l.capital, rate: l.rate, release: l.release || null,
    })),
    fds: SEED.fds.map(f => ({ ...f })),
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.tx) && Array.isArray(s.loans) && s.assets && Array.isArray(s.assetNames)) {
        if (!Array.isArray(s.fds)) s.fds = SEED.fds.map(f => ({ ...f })); // migrate saves made before FDs existed
        return s;
      }
    }
  } catch (e) { /* fall through to seed */ }
  return seedState();
}
let state = loadState();
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Could not save: browser storage is full or blocked'); }
}

/* ================================================================
   UI state
   ================================================================ */
const ui = {
  view: 'dashboard',
  year: SEED.meta.year,
  period: 'ytd',            // 'ytd' | 'year' | '1'..'12'
  ledgerMonth: 'all',
  ledgerType: 'all',
  ledgerQuery: '',
  ledgerLimit: 150,
  loanFilter: 'all',
};

function allYears() {
  const s = new Set([SEED.meta.year, new Date().getFullYear()]);
  state.tx.forEach(t => s.add(+t.date.slice(0, 4)));
  Object.keys(state.assets).forEach(k => s.add(+k.slice(0, 4)));
  return [...s].sort((a, b) => a - b);
}
function monthsForPeriod() {
  const now = new Date();
  let last = 12;
  if (ui.year === now.getFullYear()) last = now.getMonth() + 1;
  else if (ui.year > now.getFullYear()) last = 0;
  if (ui.period === 'ytd') return range(1, last);
  if (ui.period === 'year') return range(1, 12);
  return [Number(ui.period)];
}
function periodLabel() {
  if (ui.period === 'ytd') return `Year to date, ${ui.year}`;
  if (ui.period === 'year') return `Full year ${ui.year}`;
  return `${MON_LONG[Number(ui.period) - 1]} ${ui.year}`;
}

/* ================================================================
   Aggregations
   ================================================================ */
function monthlyTotals(year, type) {
  const out = Array(12).fill(0);
  for (const t of state.tx) {
    if (t.type === type && +t.date.slice(0, 4) === year) out[+t.date.slice(5, 7) - 1] += t.amount;
  }
  return out;
}
function categoryTotals(year, months, type) {
  const map = {};
  for (const t of state.tx) {
    if (t.type !== type || +t.date.slice(0, 4) !== year) continue;
    if (!months.includes(+t.date.slice(5, 7))) continue;
    map[t.cat] = (map[t.cat] || 0) + t.amount;
  }
  return Object.entries(map).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
}
const assetKeys = () => Object.keys(state.assets).sort();
const rowTotal = row => sum(Object.values(row));

/* ================================================================
   SVG charts (no external libraries, so they work offline)
   ================================================================ */
function svgBars(labels, series, { hl = null, h = 230 } = {}) {
  const W = 440, H = h, pl = 46, pr = 8, pt = 10, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, y = pt + ph - (ph * i) / 4;
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  const gw = pw / labels.length;
  const bw = Math.max(3, Math.min(16, gw * 0.3));
  const n = series.length;
  labels.forEach((lab, i) => {
    const cx = pl + gw * i + gw / 2;
    const dim = hl && !hl.includes(i);
    series.forEach((s, si) => {
      const v = s.values[i] || 0;
      if (v <= 0) return;
      const bh = (ph * v) / max;
      const x = cx + (si - (n - 1) / 2) * (bw + 2) - bw / 2;
      out += `<rect x="${x.toFixed(1)}" y="${(pt + ph - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${s.color}" opacity="${dim ? 0.28 : 1}"><title>${lab} · ${esc(s.name)}: ${inr(v)}</title></rect>`;
    });
    out += `<text class="axis" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${lab}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${out}</svg>`;
}

function svgLine(labels, values, { h = 200 } = {}) {
  const pts = values.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '<p class="muted">Record at least two months of balances to see a trend.</p>';
  const W = 440, H = h, pl = 50, pr = 14, pt = 14, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const vals = pts.map(p => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const padV = (hi - lo) * 0.12 || hi * 0.05;
  lo = Math.max(0, lo - padV);
  hi = hi + padV;
  const x = i => pl + (pw * i) / (labels.length - 1);
  const y = v => pt + ph - (ph * (v - lo)) / (hi - lo);
  let out = '';
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4, yy = y(v);
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${yy}" y2="${yy}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${yy + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  const path = pts.map((p, j) => `${j ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1][0], first = pts[0][0];
  const area = `${path} L${x(last).toFixed(1)},${pt + ph} L${x(first).toFixed(1)},${pt + ph} Z`;
  out += `<path d="${area}" fill="url(#lineFill)"/><path d="${path}" class="line"/>`;
  pts.forEach(p => {
    out += `<circle class="dotc" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="4"><title>${esc(labels[p[0]])}: ${inr(p[1])}</title></circle>`;
  });
  labels.forEach((l, i) => {
    out += `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart"><defs><linearGradient id="lineFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--accent)" stop-opacity=".28"/><stop offset="1" style="stop-color:var(--accent)" stop-opacity="0"/></linearGradient></defs>${out}</svg>`;
}

function svgDonut(items) {
  const total = sum(items.map(i => i.value));
  if (!total) return '<p class="muted">No data for this view.</p>';
  const r = 70, C = 2 * Math.PI * r;
  let off = 0, circles = '';
  items.forEach(it => {
    const len = (C * it.value) / total;
    circles += `<circle r="${r}" cx="90" cy="90" fill="none" stroke="${it.color}" stroke-width="24" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 90 90)"><title>${esc(it.label)}: ${inr(it.value)}</title></circle>`;
    off += len;
  });
  return `<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Breakdown chart">${circles}<text class="donut-c1" x="90" y="88" text-anchor="middle">${compact(total)}</text><text class="donut-c2" x="90" y="106" text-anchor="middle">total</text></svg>`;
}

function legendHTML(items, total) {
  return `<ul class="legend">${items.map(it => `
    <li><span class="sw" style="background:${it.color}"></span><span class="lbl">${esc(it.label)}</span>
    <span class="val">${total ? pct(it.value / total, 0) : ''}</span><b>${inr(it.value)}</b></li>`).join('')}</ul>`;
}

function hbarsHTML(items, color) {
  const max = Math.max(1, ...items.map(i => i.value));
  if (!items.length) return '<p class="muted">No income recorded in this view.</p>';
  return items.map(i => `
    <div class="hbar">
      <div class="hbar-top"><span>${esc(i.label)}</span><b>${inr(i.value)}</b></div>
      <div class="hbar-track"><div style="width:${((i.value / max) * 100).toFixed(1)}%;background:${color}"></div></div>
    </div>`).join('');
}

const kpi = (label, value, sub, cls = '') =>
  `<div class="kpi"><span>${esc(label)}</span><strong class="${cls}">${value}</strong><small>${esc(sub)}</small></div>`;

/* ================================================================
   Views
   ================================================================ */
function viewDashboard() {
  const y = ui.year, months = monthsForPeriod();
  const inc = monthlyTotals(y, 'income'), exp = monthlyTotals(y, 'expense');
  const pInc = sum(months.map(m => inc[m - 1]));
  const pExp = sum(months.map(m => exp[m - 1]));
  const net = pInc - pExp;
  const rate = pInc ? net / pInc : 0;

  const keys = assetKeys();
  const lastKey = keys[keys.length - 1];
  const nw = lastKey ? rowTotal(state.assets[lastKey]) : 0;
  const nwStart = keys.length ? rowTotal(state.assets[keys[0]]) : 0;
  const nwChange = keys.length > 1 ? nw - nwStart : null;

  const incCats = categoryTotals(y, months, 'income');
  const expCats = categoryTotals(y, months, 'expense');
  const active = months.filter(m => inc[m - 1] || exp[m - 1]);
  const avgExp = active.length ? pExp / active.length : 0;
  const best = months.filter(m => inc[m - 1]).map(m => ({ m, net: inc[m - 1] - exp[m - 1] })).sort((a, b) => b.net - a.net)[0];
  const ls = loanSummary();
  const fd = fdTotals(y);

  const recent = state.tx.filter(t => +t.date.slice(0, 4) === y)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const insights = [];
  if (pInc) insights.push(`Saved <b class="${net >= 0 ? 'pos' : 'neg'}">${inr(net)}</b> (${pct(rate)} of income) in ${esc(periodLabel().toLowerCase())}.`);
  if (active.length) insights.push(`Average monthly spend across ${active.length} active month${active.length > 1 ? 's' : ''}: <b>${inr(avgExp)}</b>.`);
  if (expCats.length && pExp) insights.push(`Biggest expense is <b>${esc(expCats[0].label)}</b>, ${pct(expCats[0].value / pExp, 0)} of spending.`);
  if (best) insights.push(`Best savings month: <b>${MON_LONG[best.m - 1]}</b> with ${inr(best.net)} saved.`);
  if (nwChange != null) insights.push(`Net worth is ${nwChange >= 0 ? 'up' : 'down'} <b>${inr(Math.abs(nwChange))}</b> since ${fmtDate(keys[0] + '-01')}.`);
  if (ls.openCount) insights.push(`Open gold loans earn about <b>${inr(ls.monthlyInterest)}</b> a month in interest.`);
  if (fd.openCount) insights.push(`Open fixed deposits pay about <b>${inr(fd.monthlyOpen)}</b> a month.`);

  const nwPrev = keys.length > 1 ? rowTotal(state.assets[keys[keys.length - 2]]) : null;
  const nwDelta = nwPrev != null ? nw - nwPrev : null;
  const periodChips = [['ytd', 'Year to date'], ['year', 'Full year'],
    ...range(1, 12).map(m => [String(m), MON[m - 1]])]
    .map(([v, l]) => `<button class="chip" data-set="period" data-value="${v}" aria-pressed="${ui.period === v}">${l}</button>`).join('');

  return `
    <div class="hscroll" role="group" aria-label="Period">${periodChips}</div>

    <section class="hero">
      <div class="hero-top">
        <span class="hero-label">Net worth</span>
        ${nwDelta != null ? `<span class="hero-pill" title="Change from the previous month">${nwDelta >= 0 ? '▲' : '▼'} ${short(Math.abs(nwDelta))} vs ${MON[+keys[keys.length - 2].slice(5, 7) - 1]}</span>` : ''}
      </div>
      <div class="hero-amt">${lastKey ? inr(nw) : '—'}</div>
      <div class="hero-sub">${lastKey ? `As of ${MON_LONG[+lastKey.slice(5, 7) - 1]} · ${Object.keys(state.assets[lastKey]).length} assets` : 'Record balances to see net worth'}</div>
      <div class="hero-stats">
        <div title="${inr(pInc)}"><span>Income</span><b>${short(pInc)}</b></div>
        <div title="${inr(pExp)}"><span>Expenses</span><b>${short(pExp)}</b></div>
        <div title="${inr(net)}"><span>Saved · ${pct(rate, 0)}</span><b>${short(net)}</b></div>
      </div>
    </section>
    <p class="note" style="margin-top:-4px">Income, expenses and savings for ${esc(periodLabel().toLowerCase())}.</p>

    <section class="card">
      <div class="card-head"><h2>Income vs expenses</h2><span class="muted">${y}</span></div>
      ${svgBars(MON, [
        { name: 'Income', values: inc, color: INCOME_COLOR },
        { name: 'Expenses', values: exp, color: EXPENSE_COLOR },
      ], { hl: months.map(m => m - 1) })}
      <div class="legend-inline">
        <span><i style="background:${INCOME_COLOR}"></i>Income</span>
        <span><i style="background:${EXPENSE_COLOR}"></i>Expenses</span>
      </div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>Where the money goes</h2>
        ${pExp ? `<div class="donut-wrap">${svgDonut(expCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] })))}
          ${legendHTML(expCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] })), pExp)}</div>`
          : '<p class="muted">No expenses in this view.</p>'}
      </div>
      <div class="card">
        <h2>Income sources</h2>
        ${hbarsHTML(incCats, INCOME_COLOR)}
      </div>
    </section>

    <section class="card" style="margin-top:14px">
      <div class="card-head"><h2>Net worth</h2><span class="muted">${keys.length ? keys.length + ' snapshot' + (keys.length > 1 ? 's' : '') : ''}</span></div>
      ${svgLine(keys.map(k => MON[+k.slice(5, 7) - 1]), keys.map(k => rowTotal(state.assets[k])))}
    </section>

    <section class="card">
      <div class="card-head"><h2>Fixed deposits</h2><button class="link" data-nav="fds">View all</button></div>
      <div class="stats" style="margin-bottom:0">
        ${kpi('Open principal', inr(fd.principal), `${fd.openCount} open deposit${fd.openCount === 1 ? '' : 's'}`)}
        ${kpi('Interest / month', inr(fd.monthlyOpen), 'From open deposits', 'pos')}
        ${kpi(`Interest in ${y}`, inr(fd.interestYear), periodLabel(), 'pos')}
        ${kpi('Interest to date', inr(fd.interestAll), 'All deposits', 'pos')}
      </div>
    </section>

    <section class="card">
      <h2>Insights</h2>
      ${insights.length ? `<ul class="insights">${insights.map(i => `<li>${i}</li>`).join('')}</ul>` : '<p class="muted">Add a few transactions to see insights.</p>'}
    </section>

    <section class="card">
      <div class="card-head"><h2>Recent activity</h2><button class="link" data-nav="ledger">See all</button></div>
      ${recent.length ? `<div class="day">${recent.map(t => txRowHTML(t, true)).join('')}</div>` : '<p class="muted">No transactions yet.</p>'}
    </section>`;
}

function viewLedger() {
  return `
    <div class="toolbar">
      <select data-bind="ledgerMonth" aria-label="Month">
        <option value="all">All months</option>
        ${range(1, 12).map(m => `<option value="${m}" ${ui.ledgerMonth === String(m) ? 'selected' : ''}>${MON_LONG[m - 1]}</option>`).join('')}
      </select>
      <select data-bind="ledgerType" aria-label="Type">
        <option value="all" ${ui.ledgerType === 'all' ? 'selected' : ''}>All entries</option>
        <option value="income" ${ui.ledgerType === 'income' ? 'selected' : ''}>Income only</option>
        <option value="expense" ${ui.ledgerType === 'expense' ? 'selected' : ''}>Expenses only</option>
      </select>
      <input type="search" data-input="ledgerQuery" placeholder="Search category or note" value="${esc(ui.ledgerQuery)}" aria-label="Search">
    </div>
    <div class="summary" id="ledgerSummary"></div>
    <div id="ledgerList"></div>
    <p class="note">Tap any entry to edit it. Use the + button to add one.</p>`;
}

function filteredTx() {
  const q = ui.ledgerQuery.trim().toLowerCase();
  return state.tx
    .filter(t => {
      if (+t.date.slice(0, 4) !== ui.year) return false;
      if (ui.ledgerMonth !== 'all' && +t.date.slice(5, 7) !== Number(ui.ledgerMonth)) return false;
      if (ui.ledgerType !== 'all' && t.type !== ui.ledgerType) return false;
      if (q && !`${t.cat} ${t.note} ${t.amount}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : -1));
}

function renderLedgerList() {
  const list = filteredTx();
  const shown = list.slice(0, ui.ledgerLimit);
  let inc = 0, exp = 0;
  list.forEach(t => (t.type === 'income' ? (inc += t.amount) : (exp += t.amount)));
  const summary = $('#ledgerSummary');
  if (summary) summary.innerHTML = `
    <span>${list.length} entr${list.length === 1 ? 'y' : 'ies'}</span>
    <span>In <b class="pos">${inr(inc)}</b></span>
    <span>Out <b class="neg">${inr(exp)}</b></span>
    <span>Net <b class="${inc - exp >= 0 ? 'pos' : 'neg'}">${inr(inc - exp)}</b></span>`;

  let html = '', cur = null;
  for (const t of shown) {
    if (t.date !== cur) {
      if (cur !== null) html += '</div>';
      cur = t.date;
      html += `<div class="day"><div class="day-head">${fmtDate(t.date)}</div>`;
    }
    html += txRowHTML(t);
  }
  if (cur !== null) html += '</div>';
  if (list.length > shown.length) html += `<button class="more" data-act="more">Show more (${list.length - shown.length} left)</button>`;
  if (!list.length) html = '<div class="empty">No entries match these filters.</div>';
  const el = $('#ledgerList');
  if (el) el.innerHTML = html;
}

function txRowHTML(t, showDate = false) {
  return `
    <button class="row" data-tx="${esc(t.id)}">
      <span class="badge ${t.type}" aria-hidden="true">${catIcon(t.cat)}</span>
      <span class="row-main"><b>${esc(t.cat)}</b>${t.note ? `<small>${esc(t.note)}</small>` : (showDate ? `<small>${fmtDate(t.date)}</small>` : '')}</span>
      <span class="amt ${t.type}">${t.type === 'income' ? '+' : '−'}${inr(t.amount, decimalsFor(t.amount))}</span>
    </button>`;
}

function viewAssets() {
  const keys = assetKeys();
  if (!keys.length) {
    return `<div class="card empty">No balances recorded yet.</div>
      <button class="primary" data-act="recordAssets">Record balances</button>`;
  }
  const latest = keys[keys.length - 1], prev = keys[keys.length - 2];
  const row = state.assets[latest], prow = prev ? state.assets[prev] : null;
  const total = rowTotal(row);
  const prevTotal = prow ? rowTotal(prow) : null;
  const items = Object.keys(row)
    .map(n => ({ label: n, value: row[n], prev: prow ? prow[n] : undefined }))
    .sort((a, b) => b.value - a.value);
  const colored = items.map((it, i) => ({ ...it, color: PALETTE[i % PALETTE.length] }));
  const tableRows = colored.map(it => {
    const ch = it.prev != null ? it.value - it.prev : null;
    const chp = it.prev ? ch / it.prev : null;
    return `<tr>
      <td><span class="sw" style="display:inline-block;background:${it.color};margin-right:8px;vertical-align:middle"></span>${esc(it.label)}</td>
      <td>${inr(it.value)}</td>
      <td>${pct(it.value / total, 1)}</td>
      <td class="${ch == null ? 'muted' : ch >= 0 ? 'pos' : 'neg'}">${ch == null ? '—' : (ch >= 0 ? '+' : '−') + inr(Math.abs(ch))}</td>
    </tr>`;
  }).join('');
  const labels = keys.map(k => MON[+k.slice(5, 7) - 1]);
  const values = keys.map(k => rowTotal(state.assets[k]));

  return `
    <section class="kpis" style="grid-template-columns:1fr">
      ${kpi('Net worth', inr(total), `As of ${MON_LONG[+latest.slice(5, 7) - 1]} ${latest.slice(0, 4)}${prevTotal != null ? ` · ${total - prevTotal >= 0 ? '+' : '−'}${inr(Math.abs(total - prevTotal))} vs previous month` : ''}`)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Net worth trend</h2></div>
      ${svgLine(labels, values)}
    </section>

    <section class="grid2">
      <div class="card">
        <h2>Composition</h2>
        <div class="donut-wrap">${svgDonut(colored)}${legendHTML(colored, total)}</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Holdings</h2><button class="ghost" data-act="recordAssets">Record balances</button></div>
        <div class="scroll">
          <table class="tbl">
            <thead><tr><th>Asset</th><th>Value</th><th>Share</th><th>vs prev</th></tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </div>
    </section>
    <p class="note">Values are month-end balances from your workbook and anything you record here. Gold Loan counts the capital you have lent out.</p>`;
}

function viewLoans() {
  const s = loanSummary();
  const filter = ui.loanFilter;
  const list = state.loans
    .map(L => ({ L, I: loanInfo(L) }))
    .filter(x => filter === 'all' || (filter === 'open' ? !x.I.closed : x.I.closed))
    .sort((a, b) => (a.I.closed - b.I.closed) || b.L.given.localeCompare(a.L.given));
  const chips = [['all', 'All'], ['open', 'Open'], ['closed', 'Closed']]
    .map(([v, l]) => `<button class="chip" data-set="loanFilter" data-value="${v}" aria-pressed="${filter === v}">${l}</button>`).join('');

  return `
    <section class="stats">
      ${kpi('Open loans', String(s.openCount), `${inr(s.openCapital)} lent out`)}
      ${kpi('Interest / month', inr(s.monthlyInterest), 'From open loans', 'pos')}
      ${kpi('Accrued on open', inr(s.accruedOpen), 'Up to today', 'pos')}
      ${kpi('Realised interest', inr(s.realised), `${s.closedCount} closed loan${s.closedCount === 1 ? '' : 's'}`, 'pos')}
    </section>
    <div class="toolrow">
      <div class="chips">${chips}</div>
      <button class="primary" data-act="newLoan">+ Add loan</button>
    </div>
    <div class="day">
      ${list.length ? list.map(({ L, I }) => `
        <button class="row" data-loan="${esc(L.id)}">
          <span class="row-main">
            <b>${esc(L.ref || 'Loan')}</b>
            <small>${fmtDate(L.given)} · ${inr(L.capital)} · ${Number((L.rate * 100).toFixed(2))}%/mo</small>
          </span>
          <span class="row-end">
            <b class="${I.closed ? '' : 'pos'}">${inr(I.interest)}</b>
            <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed' : 'Open'} · ${I.months} mo</span>
          </span>
        </button>`).join('') : '<div class="empty">No loans in this view.</div>'}
    </div>
    <p class="note">Interest is capital × monthly rate × months. A part month counts once it passes 5 days, as in your workbook. Open loans accrue up to today.</p>`;
}

function fdStrip(F, year) {
  const I = fdInfo(F, year);
  const rel = F.release ? parseISO(F.release) : null;
  const now = todayDate();
  const given = parseISO(F.given);
  let html = '';
  for (let m = 0; m < 12; m++) {
    const monthEnd = new Date(year, m + 1, 0);
    const notStarted = monthEnd < given;
    const future = new Date(year, m, 1) > now;
    const isRel = rel && rel.getFullYear() === year && rel.getMonth() === m;
    const hasEv = I.inYear.some(d => d.getMonth() === m);
    const cls = notStarted || future ? 'idle' : isRel ? 'star' : hasEv ? 'tick' : 'idle';
    html += `<span class="mc" title="${MON_LONG[m]}"><i class="${cls}"></i><em>${MON[m][0]}</em></span>`;
  }
  return html;
}

function fdCardHTML(F) {
  const y = ui.year;
  const I = fdInfo(F, y);
  const rate = Number((F.rate * 100).toFixed(2));
  return `
    <button class="fd" data-fd="${esc(F.id)}">
      <div class="fd-top">
        <div class="row-main"><b>Deposit from ${fmtDate(F.given)}</b><small>${inr(F.capital)} · ${rate}% a month</small></div>
        <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed ' + fmtDate(F.release) : 'Open'}</span>
      </div>
      <div class="fd-strip">${fdStrip(F, y)}</div>
      <div class="fd-bot"><span>Interest in ${y}</span><b class="pos">${inr(I.interestYear)}</b></div>
    </button>`;
}

function viewFDs() {
  const y = ui.year;
  const t = fdTotals(y);
  const rows = state.fds
    .map(F => ({ F, I: fdInfo(F, y) }))
    .sort((a, b) => (a.I.closed - b.I.closed) || b.F.given.localeCompare(a.F.given));
  const byMonth = Array(12).fill(0);
  rows.forEach(r => r.I.inYear.forEach(d => { byMonth[d.getMonth()] += r.I.perMonth; }));

  return `
    <section class="stats">
      ${kpi('Open principal', inr(t.principal), `${t.openCount} open deposit${t.openCount === 1 ? '' : 's'}`)}
      ${kpi('Interest / month', inr(t.monthlyOpen), 'From open deposits', 'pos')}
      ${kpi(`Interest in ${y}`, inr(t.interestYear), 'Credited this year', 'pos')}
      ${kpi('Interest to date', inr(t.interestAll), `${state.fds.length} deposits in total`, 'pos')}
    </section>
    <section class="card">
      <div class="card-head"><h2>Interest credited · ${y}</h2></div>
      ${t.interestYear ? svgBars(MON, [{ name: 'Interest', values: byMonth, color: INCOME_COLOR }], { h: 180 })
        : '<p class="muted">No interest credited in this year.</p>'}
    </section>
    <div class="toolrow">
      <span class="muted" style="font-size:13px">Tap a deposit to edit or close it</span>
      <button class="primary" data-act="newFD">+ Add FD</button>
    </div>
    ${rows.length ? rows.map(r => fdCardHTML(r.F)).join('') : '<div class="card empty">No fixed deposits yet.</div>'}
    <p class="note">Each deposit pays its monthly interest on the anniversary of the given date. Filled dots are months credited, the star marks the month it closed, and hollow dots are not yet due. Closing dates for the two August 2026 deposits are assumed to be the same day as the given date.</p>`;
}

function openFDDialog(F) {
  const isNew = !F;
  const d = F || { given: todayISO(), capital: '', rate: 0.015, release: '' };
  const I = F ? fdInfo(F, ui.year) : null;
  const body = `
    <div class="fields">
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Given on<input name="given" type="date" required value="${esc(d.given)}"></label>
        <label>Capital (₹)<input name="capital" type="number" inputmode="decimal" min="1" step="1" required value="${esc(d.capital)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Interest per month (%)<input name="rate" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(Number((d.rate * 100).toFixed(2)))}"></label>
        <label>Closed on (blank if open)<input name="release" type="date" value="${esc(d.release || '')}"></label>
      </div>
      ${I ? `<p class="note" style="margin:0">${I.months} monthly payout${I.months === 1 ? '' : 's'} so far · interest ${inr(I.interest)}</p>` : ''}
    </div>
    <div class="sheet-actions" style="flex-wrap:wrap">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      ${F && !F.release ? '<button type="button" class="ghost" data-sheet-act="close">Mark closed today</button>' : ''}
      ${F && F.release ? '<button type="button" class="ghost" data-sheet-act="reopen">Reopen deposit</button>' : ''}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add deposit' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'New fixed deposit' : 'Fixed deposit', body, {
    submit: f => saveFD(f, F ? F.id : null),
    actions: {
      del: () => deleteFD(F.id),
      close: f => { f.elements.release.value = todayISO(); if (saveFD(f, F.id)) closeSheet(); },
      reopen: f => { f.elements.release.value = ''; if (saveFD(f, F.id)) closeSheet(); },
    },
  });
}
function saveFD(form, id) {
  const capital = Number(form.elements.capital.value);
  const rate = Number(form.elements.rate.value) / 100;
  const given = form.elements.given.value;
  const release = form.elements.release.value || null;
  if (!given) { toast('Pick the date it was given'); return false; }
  if (!(capital > 0)) { toast('Capital must be more than zero'); return false; }
  if (!(rate >= 0)) { toast('Enter a valid rate'); return false; }
  if (release && release < given) { toast('Closing date is before the given date'); return false; }
  const rec = { id: id || 'F' + newId(), given, capital, rate: Math.round(rate * 1e6) / 1e6, release };
  if (id) {
    const i = state.fds.findIndex(x => x.id === id);
    if (i >= 0) state.fds[i] = rec; else state.fds.push(rec);
  } else state.fds.push(rec);
  persist();
  toast(id ? 'Deposit updated' : 'Deposit added');
  render();
  return true;
}
function deleteFD(id) {
  if (!confirm('Delete this fixed deposit record?')) return;
  state.fds = state.fds.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Deposit deleted');
  render();
}

function viewSettings() {
  const dates = state.tx.map(t => t.date).sort();
  const bytes = new Blob([localStorage.getItem(STORE_KEY) || '']).size;
  return `
    <section class="card">
      <h2>Your data</h2>
      <ul class="kv">
        <li><span>Transactions</span><span>${state.tx.length}</span></li>
        <li><span>Date range</span><span>${dates.length ? `${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}` : '—'}</span></li>
        <li><span>Gold loans</span><span>${state.loans.length}</span></li>
        <li><span>Fixed deposits</span><span>${state.fds.length}</span></li>
        <li><span>Balance snapshots</span><span>${Object.keys(state.assets).length}</span></li>
        <li><span>Stored on this device</span><span>${(bytes / 1024).toFixed(0)} KB</span></li>
      </ul>
      <p class="note" style="margin:0">Everything lives in this browser. Clearing site data will erase it, so export a backup now and then.</p>
    </section>

    <section class="card">
      <h2>Backup</h2>
      <div class="btns">
        <button class="primary" data-act="exportBackup">Export backup (JSON)</button>
        <button class="ghost" data-act="exportCsv">Export transactions (CSV)</button>
        <button class="ghost" data-act="importPick">Restore from backup</button>
      </div>
    </section>

    <section class="card">
      <h2>Reset</h2>
      <p class="muted" style="margin:0 0 12px">Replace everything with the original data from Cash-Flow.xlsx and fd.xlsx. Your additions will be lost.</p>
      <button class="danger" data-act="reset">Restore original workbook data</button>
    </section>

    <section class="card">
      <h2>Install on your phone or computer</h2>
      <p class="muted" style="margin:0">Open this page in Chrome, Edge or Safari, then choose <b>Install app</b> or <b>Add to Home Screen</b>. It then opens full-screen and works offline.</p>
    </section>`;
}

const VIEWS = { dashboard: viewDashboard, ledger: viewLedger, assets: viewAssets, loans: viewLoans, fds: viewFDs, settings: viewSettings };
const TITLES = {
  dashboard: ['Cash Flow', 'Your money at a glance'],
  ledger: ['Ledger', 'Every income and expense'],
  assets: ['Assets', 'Net worth and holdings'],
  loans: ['Gold loans', 'Money you have lent out'],
  fds: ['Fixed deposits', 'Monthly interest from your FDs'],
  settings: ['Settings', 'Data and backup'],
};

/* ================================================================
   Rendering
   ================================================================ */
function renderHeader() {
  $('#pageTitle').textContent = TITLES[ui.view][0];
  $('#pageSub').textContent = TITLES[ui.view][1];
  $('#yearSel').innerHTML = allYears().map(y => `<option value="${y}" ${y === ui.year ? 'selected' : ''}>${y}</option>`).join('');
}
function updateTabs() {
  document.querySelectorAll('.tabbar [data-nav]').forEach(b => {
    if (b.dataset.nav === ui.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
function render() {
  renderHeader();
  $('#view').innerHTML = VIEWS[ui.view]();
  if (ui.view === 'ledger') renderLedgerList();
  updateTabs();
}
function navTo(view) {
  ui.view = view;
  render();
  window.scrollTo(0, 0);
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ================================================================
   Dialog (sheet)
   ================================================================ */
const dlg = $('#dlg');
function openSheet(title, body, { submit, actions = {}, onChange } = {}) {
  dlg.innerHTML = `
    <form class="sheet" id="sheetForm" autocomplete="off">
      <div class="sheet-head"><h3>${esc(title)}</h3><button type="button" class="icon" data-close aria-label="Close">×</button></div>
      <div class="sheet-body">${body}</div>
    </form>`;
  const form = $('#sheetForm', dlg);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (submit && submit(form) !== false) closeSheet();
  });
  form.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) return closeSheet();
    const a = e.target.closest('[data-sheet-act]');
    if (a && actions[a.dataset.sheetAct]) actions[a.dataset.sheetAct](form);
  });
  if (onChange) form.addEventListener('change', e => onChange(form, e));
  dlg.showModal();
  return form;
}
const closeSheet = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });

/* ---- transactions ---- */
function fillCats(form, type, selected) {
  const sel = form.querySelector('#txCat');
  if (!sel) return;
  sel.innerHTML = CATS[type].map(c => `<option ${c === selected ? 'selected' : ''}>${c}</option>`).join('');
}
function openTxDialog(t) {
  const isNew = !t;
  const d = t || { type: 'expense', date: todayISO(), cat: 'Food', amount: '', note: '' };
  const body = `
    <div class="seg" role="radiogroup" aria-label="Type">
      <label><input type="radio" name="type" value="expense" ${d.type === 'expense' ? 'checked' : ''}><span>Expense</span></label>
      <label><input type="radio" name="type" value="income" ${d.type === 'income' ? 'checked' : ''}><span>Income</span></label>
    </div>
    <div class="fields">
      <label>Date<input name="date" type="date" required value="${esc(d.date)}"></label>
      <label>Category<select name="cat" id="txCat" required></select></label>
      <label>Amount (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(d.amount)}"></label>
      <label>Note<input name="note" type="text" maxlength="140" placeholder="Optional" value="${esc(d.note)}"></label>
    </div>
    <div class="sheet-actions">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add' : 'Save'}</button>
    </div>`;
  const form = openSheet(isNew ? 'New transaction' : 'Edit transaction', body, {
    submit: f => saveTx(f, isNew ? null : t.id),
    actions: { del: () => deleteTx(t.id) },
    onChange: (f, e) => { if (e.target.name === 'type') fillCats(f, f.elements.type.value, null); },
  });
  fillCats(form, d.type, d.cat);
}
function saveTx(form, id) {
  const type = form.elements.type.value;
  const date = form.elements.date.value;
  const amount = Number(form.elements.amount.value);
  if (!date) { toast('Pick a date'); return false; }
  if (!(amount > 0)) { toast('Enter an amount above zero'); return false; }
  const rec = {
    id: id || newId(),
    type,
    date,
    cat: form.elements.cat.value,
    amount: Math.round(amount * 100) / 100,
    note: String(form.elements.note.value || '').trim(),
  };
  if (id) {
    const i = state.tx.findIndex(x => x.id === id);
    if (i >= 0) state.tx[i] = rec; else state.tx.push(rec);
  } else state.tx.push(rec);
  persist();
  toast(id ? 'Transaction updated' : 'Transaction added');
  render();
  return true;
}
function deleteTx(id) {
  if (!confirm('Delete this transaction?')) return;
  state.tx = state.tx.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Transaction deleted');
  render();
}

/* ---- gold loans ---- */
function openLoanDialog(L) {
  const isNew = !L;
  const d = L || { ref: '', given: todayISO(), capital: '', rate: 0.015, release: '' };
  const I = L ? loanInfo(L) : null;
  const body = `
    <div class="fields">
      <label>Loan reference<input name="ref" type="text" maxlength="60" placeholder="e.g. 1092 or borrower name" value="${esc(d.ref)}"></label>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Given on<input name="given" type="date" required value="${esc(d.given)}"></label>
        <label>Capital (₹)<input name="capital" type="number" inputmode="decimal" min="1" step="1" required value="${esc(d.capital)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Rate per month (%)<input name="rate" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(Number((d.rate * 100).toFixed(2)))}"></label>
        <label>Released on (blank if open)<input name="release" type="date" value="${esc(d.release || '')}"></label>
      </div>
      ${I ? `<p class="note" style="margin:0">${I.months} month${I.months === 1 ? '' : 's'} so far · interest ${inr(I.interest)}</p>` : ''}
    </div>
    <div class="sheet-actions" style="flex-wrap:wrap">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      ${L && !L.release ? '<button type="button" class="ghost" data-sheet-act="close">Mark released today</button>' : ''}
      ${L && L.release ? '<button type="button" class="ghost" data-sheet-act="reopen">Reopen loan</button>' : ''}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add loan' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'New gold loan' : 'Gold loan', body, {
    submit: f => saveLoan(f, L ? L.id : null),
    actions: {
      del: () => deleteLoan(L.id),
      close: f => { f.elements.release.value = todayISO(); if (saveLoan(f, L.id)) closeSheet(); },
      reopen: f => { f.elements.release.value = ''; if (saveLoan(f, L.id)) closeSheet(); },
    },
  });
}
function saveLoan(form, id) {
  const capital = Number(form.elements.capital.value);
  const rate = Number(form.elements.rate.value) / 100;
  const given = form.elements.given.value;
  const release = form.elements.release.value || null;
  if (!given) { toast('Pick the date it was given'); return false; }
  if (!(capital > 0)) { toast('Capital must be more than zero'); return false; }
  if (!(rate >= 0)) { toast('Enter a valid rate'); return false; }
  if (release && release < given) { toast('Release date is before the given date'); return false; }
  const rec = {
    id: id || newId(),
    ref: String(form.elements.ref.value || '').trim(),
    given,
    capital,
    rate: Math.round(rate * 1e6) / 1e6,
    release,
  };
  if (id) {
    const i = state.loans.findIndex(x => x.id === id);
    if (i >= 0) state.loans[i] = rec; else state.loans.push(rec);
  } else state.loans.push(rec);
  persist();
  toast(id ? 'Loan updated' : 'Loan added');
  render();
  return true;
}
function deleteLoan(id) {
  if (!confirm('Delete this loan record?')) return;
  state.loans = state.loans.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Loan deleted');
  render();
}

/* ---- asset balances ---- */
function assetInputsHTML(mk) {
  const exact = state.assets[mk];
  const prevKey = assetKeys().filter(k => k < mk).pop();
  const row = exact || (prevKey ? state.assets[prevKey] : {});
  const hint = !exact && prevKey
    ? `<p class="note" style="margin:0">Pre-filled from ${MON_LONG[+prevKey.slice(5, 7) - 1]} ${prevKey.slice(0, 4)}. Update the figures and save.</p>`
    : '';
  return `${hint}<div class="assets-grid">${state.assetNames.map(n => `
    <label>${esc(n)}
      <input type="number" inputmode="decimal" step="0.01" data-asset="${esc(n)}" value="${row[n] != null ? row[n] : ''}" placeholder="—">
    </label>`).join('')}</div>`;
}
function openAssetDialog() {
  const now = todayISO().slice(0, 7);
  const keys = assetKeys();
  const initial = keys.includes(now) ? now : (keys[keys.length - 1] || now);
  const body = `
    <label>Month<input type="month" name="month" required value="${initial}"></label>
    <div id="assetInputs">${assetInputsHTML(initial)}</div>
    <label>Add another asset (optional)
      <div class="inline" style="margin-top:6px">
        <input name="newName" type="text" maxlength="40" placeholder="e.g. Fixed deposit">
        <input name="newVal" type="number" inputmode="decimal" step="0.01" placeholder="₹ value">
      </div>
    </label>
    <div class="sheet-actions"><span class="grow"></span><button type="submit" class="primary">Save balances</button></div>`;
  openSheet('Record balances', body, {
    submit: f => saveAssets(f),
    onChange: (f, e) => {
      if (e.target.name === 'month' && e.target.value) {
        f.querySelector('#assetInputs').innerHTML = assetInputsHTML(e.target.value);
      }
    },
  });
}
function saveAssets(form) {
  const mk = form.elements.month.value;
  if (!mk) { toast('Pick a month'); return false; }
  const row = {};
  form.querySelectorAll('input[data-asset]').forEach(inp => {
    const v = inp.value.trim();
    if (v !== '' && isFinite(Number(v))) row[inp.dataset.asset] = Number(v);
  });
  const nn = form.elements.newName.value.trim();
  const nv = form.elements.newVal.value.trim();
  if (nn && nv !== '' && isFinite(Number(nv))) {
    if (!state.assetNames.includes(nn)) state.assetNames.push(nn);
    row[nn] = Number(nv);
  }
  if (Object.keys(row).length) state.assets[mk] = row;
  else delete state.assets[mk];
  persist();
  toast('Balances saved');
  render();
  return true;
}

/* ---- backup / restore / reset ---- */
function download(filename, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportBackup() {
  download(`cashflow-backup-${todayISO()}.json`, 'application/json', JSON.stringify(state, null, 2));
}
function exportCsv() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'type', 'category', 'amount', 'note'].join(',')].concat(
    [...state.tx].sort((a, b) => a.date.localeCompare(b.date))
      .map(t => [t.date, t.type, t.cat, t.amount, t.note].map(q).join(','))
  );
  download(`cashflow-transactions-${todayISO()}.csv`, 'text/csv', rows.join('\n'));
}
function importFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let s;
    try { s = JSON.parse(reader.result); } catch (e) { s = null; }
    if (s && !Array.isArray(s.fds)) s.fds = [];
    if (!s || !Array.isArray(s.tx) || !Array.isArray(s.loans) || !s.assets || !Array.isArray(s.assetNames)) {
      toast('That file is not a Cash Flow backup');
      return;
    }
    if (!confirm(`Replace current data with this backup (${s.tx.length} transactions, ${s.loans.length} loans)?`)) return;
    state = s;
    persist();
    toast('Backup restored');
    render();
  };
  reader.readAsText(file);
}
function resetData() {
  if (!confirm('Restore the original workbook data? Anything you added will be lost.')) return;
  state = seedState();
  persist();
  toast('Original data restored');
  render();
}

/* ================================================================
   Event wiring (delegated)
   ================================================================ */
const ACTIONS = {
  newTx: () => openTxDialog(null),
  more: () => { ui.ledgerLimit += 150; renderLedgerList(); },
  newLoan: () => openLoanDialog(null),
  newFD: () => openFDDialog(null),
  recordAssets: () => openAssetDialog(),
  exportBackup,
  exportCsv,
  importPick: () => $('#importFile').click(),
  reset: resetData,
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-nav],[data-tx],[data-loan],[data-fd],[data-act],[data-set]');
  if (!el) return;
  if (el.dataset.nav) return navTo(el.dataset.nav);
  if (el.dataset.tx) {
    const t = state.tx.find(x => x.id === el.dataset.tx);
    if (t) openTxDialog(t);
    return;
  }
  if (el.dataset.fd) {
    const F = state.fds.find(x => x.id === el.dataset.fd);
    if (F) openFDDialog(F);
    return;
  }
  if (el.dataset.loan) {
    const L = state.loans.find(x => x.id === el.dataset.loan);
    if (L) openLoanDialog(L);
    return;
  }
  if (el.dataset.set) {
    ui[el.dataset.set] = el.dataset.value;
    return render();
  }
  if (el.dataset.act && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act]();
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.input === 'ledgerQuery') {
    ui.ledgerQuery = el.value;
    ui.ledgerLimit = 150;
    renderLedgerList();
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'importFile') { importFile(el.files[0]); el.value = ''; return; }
  if (el.dataset.bind) {
    ui[el.dataset.bind] = el.dataset.num ? Number(el.value) : el.value;
    if (el.dataset.bind === 'ledgerMonth' || el.dataset.bind === 'ledgerType') ui.ledgerLimit = 150;
    render();
  }
});

/* ================================================================
   Boot
   ================================================================ */
render();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
