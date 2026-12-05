// stats.js — "How this was built" panel content (contract 08).
//
// Fetches evidence/stats.json (no cache) and renders it into the #stats
// overlay that hud.js creates: headline, model details, big numbers, an
// inline SVG bar chart of decode tok/s per contract, and a per-contract
// table. The file is owned by the orchestrator — this module only reads it.
// If it is missing or malformed the panel shows "No build stats yet" and
// never throws.

const SVG_NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#5ee8e0';

const CSS = `
/* #stats itself is the centred panel box (position, size, chrome and the
   vertical scroll live in hud.js); this inner div only pads the content. */
#stats .stats-inner { position: relative; padding: 26px 30px 34px; }
#stats .stats-close {
  position: absolute; top: 12px; right: 14px; cursor: pointer;
  font: 600 14px system-ui, sans-serif; color: #eaf2ff;
  background: rgba(22, 32, 56, 0.88); border: 1px solid rgba(94, 232, 224, 0.5);
  border-radius: 8px; padding: 6px 16px;
}
#stats .stats-close:hover { border-color: ${ACCENT}; box-shadow: 0 0 10px rgba(94, 232, 224, 0.35); }
#stats h2 {
  margin: 0 0 4px; font-size: 30px; letter-spacing: 3px; color: #fff;
  text-shadow: 0 0 20px ${ACCENT};
}
#stats .stats-sub { margin: 0 0 18px; color: #9fb0d0; font-size: 13px; }
#stats .stats-meta {
  display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px;
  margin: 0 0 20px; font: 13px system-ui, sans-serif; color: #dfe6f5;
}
#stats .stats-meta dt { color: #8fa2c6; font-weight: 600; white-space: nowrap; }
#stats .stats-meta dd { margin: 0; }
#stats .stats-big {
  display: flex; flex-wrap: wrap; gap: 14px; margin: 0 0 22px;
}
#stats .bignum {
  flex: 1 1 150px; padding: 12px 16px; border-radius: 10px;
  background: rgba(16, 22, 44, 0.8); border: 1px solid rgba(94, 232, 224, 0.25);
}
#stats .bignum .value {
  font: 700 26px ui-monospace, monospace; color: ${ACCENT};
  text-shadow: 0 0 12px rgba(94, 232, 224, 0.4);
}
#stats .bignum .label { margin-top: 2px; font: 600 11px system-ui, sans-serif; color: #9fb0d0; }
#stats .stats-chart { margin: 0 0 18px; overflow-x: auto; }
#stats .stats-chart svg { display: block; }
/* The table scrolls horizontally inside its wrapper on narrow screens
   (contract 10) so the panel never widens the page. */
#stats .stats-table-wrap { overflow-x: auto; }
#stats table { width: 100%; }
#stats th { color: #cfe0ff; background: rgba(16, 22, 44, 0.9); }
#stats td.num { text-align: right; font-family: ui-monospace, monospace; }
#stats .stats-empty {
  padding: 60px 0; text-align: center;
  font: 600 20px system-ui, sans-serif; color: #9fb0d0;
}
`;

function fmt(n) { return Number(n).toLocaleString('en-US'); }
function minutes(seconds) { return (Number(seconds) / 60).toFixed(1); }

function node(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}

// Small inline bar chart: one bar per contract, height proportional to its
// decode tok/s, with the contract id under the bar and the value on top.
function barChart(parent, contracts) {
  const chartH = 110, topPad = 22, bottomPad = 20;
  const barW = 58, gap = 16;
  const w = contracts.length * (barW + gap) + gap;
  const h = topPad + chartH + bottomPad;
  const max = Math.max(1, ...contracts.map((c) => c.tok_s || 0));

  const svg = svgEl('svg', {
    width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img',
    'aria-label': 'Decode tokens per second per contract',
  }, parent);
  svgEl('line', {
    x1: 0, y1: topPad + chartH, x2: w, y2: topPad + chartH,
    stroke: '#3a4664', 'stroke-width': 1,
  }, svg);

  contracts.forEach((c, i) => {
    const v = Number(c.tok_s) || 0;
    const bh = Math.max(2, (v / max) * chartH);
    const x = gap + i * (barW + gap);
    const y = topPad + chartH - bh;
    svgEl('rect', { x, y, width: barW, height: bh, rx: 3, fill: ACCENT, opacity: 0.85 }, svg);
    const val = svgEl('text', {
      x: x + barW / 2, y: y - 6, 'text-anchor': 'middle',
      fill: '#cfe0ff', 'font-size': 11, 'font-family': 'ui-monospace, monospace',
    }, svg);
    val.textContent = v.toFixed(1);
    const lab = svgEl('text', {
      x: x + barW / 2, y: topPad + chartH + 14, 'text-anchor': 'middle',
      fill: '#9fb0d0', 'font-size': 11,
    }, svg);
    lab.textContent = `${c.id} ${c.name}`;
  });
}

function renderStats(container, data) {
  node('h2', null, container, 'Built by a local model');
  node('p', 'stats-sub', container,
    'Every line of this game was written by a contract-driven coding agent on local GPUs.');

  const meta = node('dl', 'stats-meta', container);
  const fields = [
    ['Model', data.model],
    ['Quant', data.quant],
    ['Engine', data.engine],
    ['Hardware', data.hardware],
    ['Power', data.power],
    ['Agent', data.agent],
    ['Contracts', data.contracts.length],
  ];
  for (const [k, v] of fields) {
    node('dt', null, meta, k);
    node('dd', null, meta, v == null ? '—' : String(v));
  }

  const big = node('div', 'stats-big', container);
  const nums = [
    [fmt(data.total_tokens), 'total tokens generated'],
    [`${Number(data.mean_tok_s).toFixed(1)} tok/s`, 'mean decode speed'],
    [`${Number(data.peak_tok_s).toFixed(1)} tok/s`, 'peak decode speed'],
    [`${minutes(data.wall_seconds)} min`, 'wall time'],
  ];
  for (const [value, label] of nums) {
    const box = node('div', 'bignum', big);
    node('div', 'value', box, value);
    node('div', 'label', box, label);
  }

  const chartWrap = node('div', 'stats-chart', container);
  barChart(chartWrap, data.contracts);

  const tableWrap = node('div', 'stats-table-wrap', container);
  const table = node('table', null, tableWrap);
  table.id = 'stats-table';
  const thead = node('thead', null, table);
  const headRow = node('tr', null, thead);
  for (const h of ['Contract', 'Name', 'Tokens', 'Decode tok/s', 'Peak tok/s', 'Minutes']) {
    node('th', null, headRow, h);
  }
  const tbody = node('tbody', null, table);
  for (const c of data.contracts) {
    const row = node('tr', null, tbody);
    node('td', null, row, String(c.id));
    node('td', null, row, String(c.name));
    node('td', 'num', row, fmt(c.tokens));
    node('td', 'num', row, Number(c.tok_s).toFixed(1));
    node('td', 'num', row, Number(c.peak_tok_s).toFixed(1));
    node('td', 'num', row, minutes(c.seconds));
  }
}

// Loads evidence/stats.json and fills the #stats overlay. Safe to call once
// at boot; onClose wires the close button (hud.js handles Escape and B).
export async function initStats(statsEl, onClose) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  statsEl.textContent = '';   // drop hud.js's placeholder table

  const inner = node('div', 'stats-inner', statsEl);
  const closeBtn = node('button', 'stats-close', inner, 'Close');
  closeBtn.addEventListener('click', () => { if (onClose) onClose(); });

  let data = null;
  try {
    const res = await fetch('./evidence/stats.json', { cache: 'no-store' });
    if (res.ok) {
      const parsed = await res.json();
      if (parsed && Array.isArray(parsed.contracts)) data = parsed;
    }
  } catch {
    data = null;   // missing/unreadable file: show the empty state instead
  }

  if (data) {
    renderStats(inner, data);
  } else {
    node('div', 'stats-empty', inner, 'No build stats yet');
  }
}