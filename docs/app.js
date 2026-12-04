/* НБЛ · статистика лиги. Чистый JS, без зависимостей. Данные: data.json (собирается build.py). */
'use strict';

let D = null;              // данные
let MY = null;             // моя команда
const sortState = {};      // состояние сортировки таблиц по id
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const tooltip = $('#tooltip');

// ------------------------------------------------------------ utils
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = v => v == null || isNaN(v) ? '-' : (Math.round(v * 10) / 10).toFixed(1);
const f0 = v => v == null || isNaN(v) ? '-' : Math.round(v).toString();
const f2 = v => v == null || isNaN(v) ? '-' : v.toFixed(2);
const pc = v => v == null || isNaN(v) ? '-' : (v * 100).toFixed(1);
const pc0 = v => v == null || isNaN(v) ? '-' : (v * 100).toFixed(0);
const sgn = v => v == null || isNaN(v) ? '-' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toFixed(1);
const sgn0 = v => v == null || isNaN(v) ? '-' : (v > 0 ? '+' : '') + Math.round(v);
const mmss = m => m == null ? '-' : `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;
const dateRu = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
const teamLink = (t, cls = '') => `<a class="${cls}" href="#/team/${encodeURIComponent(t)}">${esc(t)}</a>${t === MY ? '<span class="badge my">моя</span>' : ''}`;
const gameLink = (g, text) => `<a href="#/game/${g}">${text}</a>`;
const isMy = t => t === MY;
const teamsArr = () => Object.values(D.teams);
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => a.length ? sum(a) / a.length : 0;
const tabOf = (q, def) => new URLSearchParams(q || '').get('tab') || def;
function tabBar(base, tabs, cur) { return `<div class="tabs">${tabs.map(([k, l]) => `<a class="${k === cur ? 'active' : ''}" href="${base}?tab=${k}">${l}</a>`).join('')}</div>`; }
const kv = (label, value, sub) => `<div class="kv"><span class="k">${label}</span><span class="v">${value}</span>${sub ? `<span class="s">${sub}</span>` : ''}</div>`;

function rankOf(values, v, dir) { // 1 = лучший
  const s = values.filter(x => x != null).sort((a, b) => dir === 'lo' ? a - b : b - a);
  return s.indexOf(v) + 1;
}
function heat(values, v, dir) { // 0..1 - насколько хорош показатель среди values
  const s = values.filter(x => x != null && !isNaN(x));
  if (s.length < 2 || v == null) return 0;
  const lo = Math.min(...s), hi = Math.max(...s); if (hi === lo) return 0;
  const t = (v - lo) / (hi - lo);
  return dir === 'lo' ? 1 - t : t;
}

/* Универсальная сортируемая таблица.
   cols: {key, label, title, fmt, dir:'hi'|'lo'|null (для подсветки), heat, l (выравнивание влево), get (функция), rank (показывать ранг)} */
function table(id, rows, cols, opts = {}) {
  const st = sortState[id] || (sortState[id] = { key: opts.sort || cols[0].key, asc: opts.asc ?? false });
  const get = (r, c) => c.get ? c.get(r) : r[c.key];
  const sorted = [...rows].sort((a, b) => {
    const c = cols.find(x => x.key === st.key) || cols[0];
    let va = get(a, c), vb = get(b, c);
    if (typeof va === 'string' || typeof vb === 'string') { va = String(va ?? ''); vb = String(vb ?? ''); return st.asc ? va.localeCompare(vb, 'ru') : vb.localeCompare(va, 'ru'); }
    if (va == null) return 1; if (vb == null) return -1;
    return st.asc ? va - vb : vb - va;
  });
  const colVals = {}; cols.forEach(c => { if (c.heat || c.rank) colVals[c.key] = rows.map(r => get(r, c)); });
  let h = `<div class="table-wrap"><table class="data ${opts.cls || ''}" data-id="${id}"><thead><tr>`;
  cols.forEach(c => { h += `<th class="${c.l ? 'l' : ''} ${c.key === st.key ? 'sorted ' + (st.asc ? 'asc' : '') : ''}" data-key="${c.key}" title="${esc(c.title || '')}">${c.label}</th>`; });
  h += '</tr></thead><tbody>';
  sorted.forEach(r => {
    h += `<tr class="${opts.rowClass ? opts.rowClass(r) : ''}">`;
    cols.forEach(c => {
      const v = get(r, c);
      let cls = c.l ? 'l' : '', style = '';
      if (c.heat && c.dir) { cls += ' heat'; style = `--h:${heat(colVals[c.key], v, c.dir).toFixed(2)}`; }
      if (c.sign && typeof v === 'number') cls += v > 0 ? ' pos' : v < 0 ? ' neg' : '';
      let txt = c.fmt ? c.fmt(v, r) : esc(v);
      if (c.rank && c.dir && v != null) txt += `<span class="rank">${rankOf(colVals[c.key], v, c.dir)}</span>`;
      h += `<td class="${cls}" style="${style}">${txt}</td>`;
    });
    h += '</tr>';
  });
  if (opts.total) {
    h += '<tr class="total">';
    cols.forEach(c => { const v = opts.total[c.key]; h += `<td class="${c.l ? 'l' : ''}">${v == null ? '' : (c.fmt ? c.fmt(v, opts.total) : esc(v))}</td>`; });
    h += '</tr>';
  }
  h += '</tbody></table></div>';
  return h;
}
// клики по заголовкам
document.addEventListener('click', e => {
  const th = e.target.closest('th[data-key]'); if (!th) return;
  const id = th.closest('table').dataset.id; const st = sortState[id];
  if (st.key === th.dataset.key) st.asc = !st.asc; else { st.key = th.dataset.key; st.asc = false; }
  route();
});

// ------------------------------------------------------------ tooltip
function showTip(e, html) { tooltip.innerHTML = html; tooltip.style.display = 'block'; moveTip(e); }
function moveTip(e) { const x = Math.min(e.clientX + 14, window.innerWidth - tooltip.offsetWidth - 8); tooltip.style.left = x + 'px'; tooltip.style.top = (e.clientY + 14) + 'px'; }
function hideTip() { tooltip.style.display = 'none'; }
document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) showTip(e, t.dataset.tip); });
document.addEventListener('mousemove', e => { if (tooltip.style.display === 'block') moveTip(e); });
document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) hideTip(); });

// ------------------------------------------------------------ charts (SVG)
/* Диаграмма рассеяния: атака (x) vs защита (y, инвертирована - лучше выше) */
function scatterChart(teams) {
  const W = 640, H = 420, m = { l: 44, r: 20, t: 16, b: 40 };
  const xs = teams.map(t => t.adv.ortg), ys = teams.map(t => t.adv.drtg);
  const pad = 3;
  const x0 = Math.floor(Math.min(...xs) - pad), x1 = Math.ceil(Math.max(...xs) + pad);
  const y0 = Math.floor(Math.min(...ys) - pad), y1 = Math.ceil(Math.max(...ys) + pad);
  const X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = v => m.t + (v - y0) / (y1 - y0) * (H - m.t - m.b); // меньше пропущено - выше
  const lx = D.league.ortg, ly = D.league.drtg;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  s += '<g class="grid">';
  for (let v = Math.ceil(x0 / 5) * 5; v <= x1; v += 5) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${H - m.b}"/><text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle">${v}</text>`;
  for (let v = Math.ceil(y0 / 5) * 5; v <= y1; v += 5) s += `<line y1="${Y(v)}" y2="${Y(v)}" x1="${m.l}" x2="${W - m.r}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  s += '</g>';
  s += `<line x1="${X(lx)}" x2="${X(lx)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--text-muted)" stroke-dasharray="4 4"/>`;
  s += `<line y1="${Y(ly)}" y2="${Y(ly)}" x1="${m.l}" x2="${W - m.r}" stroke="var(--text-muted)" stroke-dasharray="4 4"/>`;
  s += `<text x="${W / 2}" y="${H - 6}" text-anchor="middle">Очки за 100 владений (атака) →</text>`;
  s += `<text transform="translate(12 ${H / 2}) rotate(-90)" text-anchor="middle">Пропущено за 100 владений (защита, лучше выше) →</text>`;
  s += `<text x="${X(lx) + 4}" y="${m.t + 10}" class="tiny">среднее лиги</text>`;
  teams.forEach(t => {
    const cx = X(t.adv.ortg), cy = Y(t.adv.drtg);
    const col = t.group === 'А' ? 'var(--series-1)' : 'var(--series-2)';
    const tip = `<b>${esc(t.name)}</b><br>${t.adv.w}-${t.adv.l}, Net ${sgn(t.adv.net)}<br>атака ${f1(t.adv.ortg)} · защита ${f1(t.adv.drtg)}`;
    s += `<a href="#/team/${encodeURIComponent(t.name)}"><circle class="dot ${isMy(t.name) ? 'my' : ''}" cx="${cx}" cy="${cy}" r="${isMy(t.name) ? 8 : 6}" fill="${col}" data-tip="${esc(tip)}"/></a>`;
    s += `<text class="lbl" x="${cx + 9}" y="${cy + 4}">${esc(t.name)}</text>`;
  });
  s += '</svg>';
  s += `<div class="legend"><span><i style="background:var(--series-1)"></i>Группа А</span><span><i style="background:var(--series-2)"></i>Группа Б</span><span><i style="border:2px solid var(--my-border);background:transparent"></i>моя команда</span></div>`;
  return s;
}

/* Столбики разницы по играм */
function marginChart(team) {
  const games = team.games.map(g => D.games[g]);
  const W = 520, H = 180, m = { l: 30, r: 10, t: 10, b: 28 };
  const vals = games.map(g => g.box[team.name].totals.pts - g.box[g.box[team.name].opp].totals.pts);
  const mx = Math.max(10, ...vals.map(Math.abs)) + 2;
  const Y = v => m.t + (mx - v) / (2 * mx) * (H - m.t - m.b);
  const bw = (W - m.l - m.r) / Math.max(games.length, 7);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  s += `<g class="grid"><line x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--text-secondary)"/>`;
  [mx, -mx].forEach(v => { s += `<text x="${m.l - 4}" y="${Y(v) + 4}" text-anchor="end">${sgn0(v)}</text>`; });
  s += `<text x="${m.l - 4}" y="${Y(0) + 4}" text-anchor="end">0</text></g>`;
  games.forEach((g, i) => {
    const v = vals[i], x = m.l + i * bw + 4, w = bw - 8;
    const opp = g.box[team.name].opp;
    const tip = `<b>${v > 0 ? 'Победа' : 'Поражение'} ${sgn0(v)}</b><br>${esc(team.name)} ${g.box[team.name].totals.pts}:${g.box[opp].totals.pts} ${esc(opp)}<br>${dateRu(g.date)}, тур ${g.day}`;
    s += `<a href="#/game/${g.game}"><rect class="bar" x="${x}" width="${w}" y="${Math.min(Y(0), Y(v))}" height="${Math.abs(Y(v) - Y(0))}" fill="${v >= 0 ? 'var(--pos)' : 'var(--neg)'}" data-tip="${esc(tip)}"/></a>`;
    s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="tiny">${esc(opp.length > 10 ? opp.slice(0, 9) + '…' : opp)}</text>`;
  });
  s += '</svg>';
  return s;
}

/* Ход счёта */
function flowChart(g) {
  if (!g.flow || !g.flow.length) return '';
  const W = 640, H = 240, m = { l: 34, r: 14, t: 10, b: 26 };
  const nq = Math.max(4, ...g.flow.map(f => f[0]));
  const qlen = 600, total = 4 * qlen + (nq - 4) * 300;
  const T = f => (f[0] <= 4 ? (f[0] - 1) * qlen : 4 * qlen + (f[0] - 5) * 300) + f[1];
  const pts = [[0, 0, 0], ...g.flow.map(f => [T(f), f[2], f[3]])];
  const mx = Math.max(g.hs, g.as_) + 2;
  const X = t => m.l + t / total * (W - m.l - m.r), Y = v => m.t + (1 - v / mx) * (H - m.t - m.b);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  s += '<g class="grid">';
  for (let q = 1; q < nq; q++) { const t = q <= 4 ? q * qlen : 4 * qlen + (q - 4) * 300; s += `<line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${H - m.b}"/>`; }
  for (let q = 1; q <= nq; q++) { const t = q <= 4 ? (q - .5) * qlen : 4 * qlen + (q - 4.5) * 300; s += `<text x="${X(t)}" y="${H - 8}" text-anchor="middle">${q <= 4 ? q + ' четв.' : 'ОТ' + (q - 4)}</text>`; }
  for (let v = 0; v <= mx; v += 10) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 5}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  s += '</g>';
  const path = k => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[k]).toFixed(1)}`).join('');
  s += `<path d="${path(1)}" fill="none" stroke="var(--series-1)" stroke-width="2"/>`;
  s += `<path d="${path(2)}" fill="none" stroke="var(--series-2)" stroke-width="2"/>`;
  const last = pts[pts.length - 1];
  s += `<text class="lbl" x="${X(last[0]) - 4}" y="${Y(last[1]) - 6}" text-anchor="end" fill="var(--series-1)">${esc(g.home)} ${last[1]}</text>`;
  s += `<text class="lbl" x="${X(last[0]) - 4}" y="${Y(last[2]) + 14}" text-anchor="end">${esc(g.away)} ${last[2]}</text>`;
  // hover-слой
  pts.forEach((p, i) => {
    const x0 = i ? (X(pts[i - 1][0]) + X(p[0])) / 2 : X(0), x1 = i < pts.length - 1 ? (X(p[0]) + X(pts[i + 1][0])) / 2 : X(total);
    const tip = `<b>${p[1]} : ${p[2]}</b><br>${esc(g.home)} - ${esc(g.away)}<br>${sgn0(p[1] - p[2])} · ${Math.floor(p[0] / 60)}:${String(p[0] % 60).padStart(2, '0')} игрового времени`;
    s += `<rect x="${x0}" width="${Math.max(x1 - x0, 1)}" y="${m.t}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(tip)}"/>`;
  });
  s += '</svg>';
  s += `<div class="legend"><span><i style="background:var(--series-1)"></i>${esc(g.home)}</span><span><i style="background:var(--series-2)"></i>${esc(g.away)}</span></div>`;
  return s;
}

// ------------------------------------------------------------ колонки
const TEAM_ADV_COLS = [
  { key: 'name', label: 'Команда', l: true, fmt: (v, r) => teamLink(v) + `<span class="badge">${r.group}</span>` },
  { key: 'wl', label: 'В-П', get: r => r.adv.w - r.adv.l, fmt: (v, r) => `<span class="w-l">${r.adv.w}-${r.adv.l}</span>` },
  { key: 'pts', label: 'Очки', title: 'Набрано за игру', get: r => r.adv.pts, fmt: f1, dir: 'hi', heat: true },
  { key: 'opp', label: 'Проп.', title: 'Пропущено за игру', get: r => r.adv.opp, fmt: f1, dir: 'lo', heat: true },
  { key: 'diff', label: '±', title: 'Разница за игру', get: r => r.adv.diff, fmt: sgn, sign: true },
  { key: 'pace', label: 'Темп', title: 'Владений за игру', get: r => r.adv.pace, fmt: f1 },
  { key: 'ortg', label: 'ORtg', title: 'Очков за 100 владений', get: r => r.adv.ortg, fmt: f1, dir: 'hi', heat: true, rank: true },
  { key: 'drtg', label: 'DRtg', title: 'Пропущено за 100 владений', get: r => r.adv.drtg, fmt: f1, dir: 'lo', heat: true, rank: true },
  { key: 'net', label: 'Net', title: 'ORtg - DRtg', get: r => r.adv.net, fmt: sgn, sign: true, rank: true, dir: 'hi' },
  { key: 'sos', label: 'Календарь', title: 'Средний Net соперников (чем выше - тем тяжелее был календарь)', get: r => r.adv.sos, fmt: sgn, sign: true },
  { key: 'pyth', label: 'Ожид. %', title: 'Ожидаемый процент побед по разнице очков', get: r => r.adv.pyth, fmt: pc0 },
];
const FOUR_FACTORS = [
  { key: 'efg', label: 'eFG% атака', title: 'Эффективный процент с игры: (попадания + 0.5·трёхочковые) / броски', get: r => r.adv.efg, fmt: pc, dir: 'hi', heat: true, rank: true },
  { key: 'tov_pct', label: 'Потери %', title: 'Потери на владение', get: r => r.adv.tov_pct, fmt: pc, dir: 'lo', heat: true, rank: true },
  { key: 'oreb_pct', label: 'Подб. атака %', title: 'Доля своих промахов, подобранных в нападении', get: r => r.adv.oreb_pct, fmt: pc, dir: 'hi', heat: true, rank: true },
  { key: 'ftr', label: 'Штрафн./бр.', title: 'Штрафные попытки на бросок с игры', get: r => r.adv.ftr, fmt: f2, dir: 'hi', heat: true, rank: true },
  { key: 'o_efg', label: 'eFG% защита', title: 'Эффективный процент соперников', get: r => r.adv.o_efg, fmt: pc, dir: 'lo', heat: true, rank: true },
  { key: 'o_tov_pct', label: 'Потери соп. %', title: 'Потери соперников на владение', get: r => r.adv.o_tov_pct, fmt: pc, dir: 'hi', heat: true, rank: true },
  { key: 'dreb_pct', label: 'Подб. защита %', title: 'Доля промахов соперника, подобранных в защите', get: r => r.adv.dreb_pct, fmt: pc, dir: 'hi', heat: true, rank: true },
  { key: 'o_ftr', label: 'Штрафн. соп.', title: 'Штрафные попытки соперников на их бросок', get: r => r.adv.o_ftr, fmt: f2, dir: 'lo', heat: true, rank: true },
];
const SHOOTING_COLS = [
  { key: 'name', label: 'Команда', l: true, fmt: v => teamLink(v) },
  { key: 'fg', label: 'FG%', get: r => r.adv.fg, fmt: pc, dir: 'hi', heat: true },
  { key: 'p2', label: '2 очк.%', get: r => r.adv.p2, fmt: pc, dir: 'hi', heat: true },
  { key: 'p3', label: '3 очк.%', get: r => r.adv.p3, fmt: pc, dir: 'hi', heat: true },
  { key: 'p3rate', label: 'Доля 3-очк.', title: 'Доля трёхочковых попыток среди всех бросков', get: r => r.adv.p3rate, fmt: pc, heat: false },
  { key: 'ft_pct', label: 'Штраф.%', get: r => r.adv.ft_pct, fmt: pc, dir: 'hi', heat: true },
  { key: 'ts', label: 'TS%', title: 'True shooting: очки / (2·(броски + 0.44·штрафные))', get: r => r.adv.ts, fmt: pc, dir: 'hi', heat: true },
  { key: 'ast', label: 'Пер.', get: r => r.adv.ast, fmt: f1, dir: 'hi', heat: true },
  { key: 'ast_fgm', label: 'Пер./попад.', title: 'Доля попаданий с передачи', get: r => r.adv.ast_fgm, fmt: pc0, dir: 'hi', heat: true },
  { key: 'reb', label: 'Подб.', get: r => r.adv.reb, fmt: f1, dir: 'hi', heat: true },
  { key: 'stl', label: 'Перехв.', get: r => r.adv.stl, fmt: f1, dir: 'hi', heat: true },
  { key: 'blk', label: 'Блоки', get: r => r.adv.blk, fmt: f1, dir: 'hi', heat: true },
  { key: 'tov', label: 'Потери', get: r => r.adv.tov, fmt: f1, dir: 'lo', heat: true },
  { key: 'pf', label: 'Фолы', get: r => r.adv.pf, fmt: f1, dir: 'lo', heat: true },
];
function playerCols(withTeam = true, perGame = true) {
  const g = perGame;
  const c = [
    { key: 'name', label: 'Игрок', l: true, fmt: (v, r) => `${r.num != null ? `<b>#${r.num}</b> ` : ''}${r.num != null && r.team ? playerLink(r) : esc(v)}${r.pos ? `<span class="badge">${esc(r.pos)}</span>` : ''}` },
  ];
  if (withTeam) c.push({ key: 'team', label: 'Команда', l: true, fmt: v => teamLink(v) });
  c.push(
    { key: 'g', label: 'И', title: 'Игр (в старте)', fmt: (v, r) => `${v}${r.starts ? `<span class="dim">/${r.starts}</span>` : ''}` },
    { key: 'mpg', label: 'Мин', title: 'Минут за игру', get: r => g ? r.mpg : r.min, fmt: mmss },
    { key: 'ppg', label: 'Очки', get: r => g ? r.ppg : r.pts, fmt: g ? f1 : f0, dir: 'hi', heat: true },
    { key: 'rpg', label: 'Подб.', title: 'Подборы (защита+нападение)', get: r => g ? r.rpg : r.reb, fmt: g ? f1 : f0, dir: 'hi', heat: true },
    { key: 'apg', label: 'Пер.', get: r => g ? r.apg : r.ast, fmt: g ? f1 : f0, dir: 'hi', heat: true },
    { key: 'spg', label: 'Перехв.', get: r => g ? r.spg : r.stl, fmt: g ? f1 : f0, dir: 'hi', heat: true },
    { key: 'bpg', label: 'Блоки', get: r => g ? r.bpg : r.blk, fmt: g ? f1 : f0, dir: 'hi', heat: true },
    { key: 'tpg', label: 'Потери', get: r => g ? r.tpg : r.tov, fmt: g ? f1 : f0, dir: 'lo', heat: true },
    { key: 'fg', label: 'FG', title: 'Броски с игры: попадания/попытки и %', get: r => r.fg, fmt: (v, r) => `${r.fgm}/${r.fga} <span class="dim">${pc0(v)}</span>` },
    { key: 'p3', label: '3 очк.', get: r => r.a3 ? r.m3 / r.a3 : null, fmt: (v, r) => `${r.m3}/${r.a3} <span class="dim">${pc0(v)}</span>` },
    { key: 'ft', label: 'Штраф.', get: r => r.af ? r.mf / r.af : null, fmt: (v, r) => `${r.mf}/${r.af} <span class="dim">${pc0(v)}</span>` },
    { key: 'efg', label: 'eFG%', title: 'Эффективный процент с игры', get: r => r.efg, fmt: pc, dir: 'hi', heat: true },
    { key: 'ts', label: 'TS%', title: 'True shooting', get: r => r.ts, fmt: pc, dir: 'hi', heat: true },
    { key: 'usg', label: 'USG%', title: 'Доля владений команды, которые игрок завершает броском, штрафными или потерей, пока он на площадке', get: r => r.usg, fmt: pc },
    { key: 'pts_share', label: '% очков', title: 'Доля очков команды', get: r => r.pts_share, fmt: pc0 },
    { key: 'eff_pg', label: 'EFF', title: 'Эффективность за игру: очки+подборы+передачи+перехваты+блоки - потери - промахи', get: r => r.eff_pg, fmt: f1, dir: 'hi', heat: true },
    { key: 'kpi', label: 'КПИ', title: 'Средний КПИ лиги за игру', get: r => r.kpi, fmt: f2, dir: 'hi', heat: true },
    { key: 'pm', label: '+/-', title: 'Суммарный плюс-минус', get: r => r.pm, fmt: sgn0, sign: true },
  );
  return c;
}

// ------------------------------------------------------------ страницы
function pageOverview() {
  const teams = teamsArr().sort((a, b) => b.adv.net - a.adv.net);
  let h = `<div class="page-title"><h1>Обзор</h1><span class="muted">после ${D.meta.day} тура · ${dateRu(D.meta.date)} · ${D.meta.games} игр</span></div>`;
  h += '<div class="grid two">';
  for (const [g, v] of Object.entries(D.groups)) {
    const rows = v.table.map(r => ({ ...r, adv: D.teams[r.team]?.adv }));
    h += `<div class="card"><h2>Группа ${g}</h2>` + table('std' + g, rows, [
      { key: 'place', label: '#', fmt: f0 },
      { key: 'team', label: 'Команда', l: true, fmt: v => teamLink(v) },
      { key: 'g', label: 'И' }, { key: 'w', label: 'В' }, { key: 'l', label: 'П' },
      { key: 'd', label: '±', get: r => r.gf - r.ga, fmt: sgn0, sign: true },
      { key: 'pts', label: 'Очки' },
      { key: 'net', label: 'Net', title: 'Разница за 100 владений', get: r => r.adv?.net, fmt: sgn, sign: true },
    ], { sort: 'place', asc: true, rowClass: r => isMy(r.team) ? 'my' : '', cls: 'compact' }) + '</div>';
  }
  h += '</div>';
  h += '<div class="grid two">';
  h += `<div class="card"><h2>Рейтинг силы</h2><p class="tiny">Net - разница очков на 100 владений, точнее побед и поражений. Маленькая цифра - место в лиге.</p>` +
    table('power', teams, TEAM_ADV_COLS.filter(c => ['name', 'wl', 'ortg', 'drtg', 'net', 'sos'].includes(c.key)), { sort: 'net', rowClass: r => isMy(r.name) ? 'my' : '', cls: 'compact' }) + '</div>';
  h += `<div class="card"><h2>Атака и защита</h2><p class="tiny">Правый верхний угол - сильные с обеих сторон. Пунктир - среднее по лиге.</p>${scatterChart(teams)}</div>`;
  h += '</div>';
  const players = teamsArr().flatMap(t => t.players).filter(p => p.g >= Math.max(2, Math.ceil(D.meta.day / 2)));
  const top = (key, fmt, n = 5, filter = () => true) => [...players].filter(filter).sort((a, b) => (b[key] ?? -1e9) - (a[key] ?? -1e9)).slice(0, n)
    .map(p => `<tr class="${isMy(p.team) ? 'my' : ''}"><td class="l">${playerLink(p)}<span class="tiny"> · ${teamLink(p.team)}</span></td><td>${fmt(p[key])}</td></tr>`).join('');
  const box = (title, key, fmt, filter) => `<div class="card"><h3>${title}</h3><table class="data compact plain"><tbody>${top(key, fmt, 5, filter)}</tbody></table></div>`;
  h += '<h2 class="section">Лидеры <span class="muted">не меньше половины туров</span></h2><div class="grid three">';
  h += box('Очки', 'ppg', f1) + box('Подборы', 'rpg', f1) + box('Передачи', 'apg', f1) +
    box('Эффективность (EFF)', 'eff_pg', f1) + box('TS%, от 25 бросков', 'ts', pc, p => p.fga >= 25) + box('Плюс-минус', 'pm', sgn0);
  h += '</div>';
  const lastDay = Math.max(...Object.values(D.games).map(g => g.day));
  h += `<h2 class="section">Последний тур <a class="muted" href="#/games?day=${lastDay}">все игры</a></h2>` + gamesList(Object.values(D.games).filter(g => g.day === lastDay));
  return h;
}

function gamesList(games) {
  if (!games.length) return '<div class="empty">Нет игр</div>';
  return '<div class="games-list">' + games.sort((a, b) => a.game - b.game).map(g => `
    <a class="game-card ${isMy(g.home) || isMy(g.away) ? 'my' : ''}" href="#/game/${g.game}">
      <span class="t ${g.hs > g.as_ ? 'win' : ''}">${esc(g.home)}</span><span class="s">${g.hs}</span>
      <span class="t ${g.as_ > g.hs ? 'win' : ''}">${esc(g.away)}</span><span class="s">${g.as_}</span>
      <span class="meta">№${g.game} · ${dateRu(g.date)} ${g.time || ''} · группа ${g.group || ''}</span>
    </a>`).join('') + '</div>';
}

function pageTeams(q) {
  const teams = teamsArr();
  const rc = { rowClass: r => isMy(r.name) ? 'my' : '' };
  const tab = tabOf(q, 'adv');
  let h = `<div class="page-title"><h1>Команды</h1><span class="muted">маленькая цифра - место в лиге из ${teams.length}</span></div>`;
  h += tabBar('#/teams', [['adv', 'Рейтинги'], ['ff', 'Четыре фактора'], ['sh', 'Бросок и игра'], ['st', 'Стабильность']], tab);
  if (tab === 'adv') h += `<div class="card">${table('teams_adv', teams, TEAM_ADV_COLS, { sort: 'net', ...rc })}</div>`;
  else if (tab === 'ff') h += `<div class="card"><p class="tiny">Что решает игру: бросок (eFG%), потери, подборы в нападении, штрафные. Слева - своя атака, справа - что позволяем соперникам.</p>` +
    table('teams_ff', teams, [TEAM_ADV_COLS[0], ...FOUR_FACTORS], { sort: 'efg', ...rc }) + '</div>';
  else if (tab === 'sh') h += `<div class="card">${table('teams_sh', teams, SHOOTING_COLS, { sort: 'ts', ...rc })}</div>`;
  else h += `<div class="card">${table('teams_st', teams, [
    TEAM_ADV_COLS[0],
    { key: 'srs', label: 'SRS', title: 'Разница очков с поправкой на силу соперников', get: r => r.adv.srs, fmt: sgn, sign: true, dir: 'hi', rank: true },
    { key: 'sd', label: 'Разброс ±', title: 'Стандартное отклонение разницы по играм: чем меньше, тем стабильнее', get: r => r.adv.sd, fmt: f1, dir: 'lo', heat: true },
    { key: 'close', label: 'Клатч В-П', title: 'Игры с разницей до 5 очков', get: r => r.adv.close_w - r.adv.close_l, fmt: (v, r) => `${r.adv.close_w}-${r.adv.close_l}` },
    { key: 'margins', label: 'По играм', get: r => r.adv.margins.join(','), fmt: (v, r) => r.adv.margins.map(m => `<span style="color:${m > 0 ? 'var(--pos)' : 'var(--neg)'}">${sgn0(m)}</span>`).join(' ') },
    { key: 'ages', label: 'Возраст', title: 'Средний возраст состава', get: r => mean(r.roster.map(x => x.age).filter(Boolean)), fmt: f1 },
    { key: 'height', label: 'Рост', get: r => mean(r.roster.map(x => x.height).filter(Boolean)), fmt: f0 },
    { key: 'rot', label: 'Ротация', title: 'Игроков с 10+ мин за игру', get: r => r.players.filter(p => p.mpg >= 10).length, fmt: f0 },
  ], { sort: 'srs', ...rc })}</div>`;
  return h;
}

function ffBars(team) {
  const teams = teamsArr();
  const rows = FOUR_FACTORS.map(c => {
    const vals = teams.map(t => c.get(t)); const v = c.get(team); const lg = mean(vals);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    let pos = (v - lo) / (hi - lo || 1) * 100, lpos = (lg - lo) / (hi - lo || 1) * 100;
    if (c.dir === 'lo') { pos = 100 - pos; lpos = 100 - lpos; }
    return `<div class="ff-row"><span title="${esc(c.title)}">${c.label}</span><div class="ff-bar"><i style="left:0;width:${pos.toFixed(0)}%"></i><b style="left:${lpos.toFixed(0)}%" title="среднее лиги ${c.fmt(lg)}"></b></div><span class="ff-val">${c.fmt(v)}</span><span class="ff-rank">${rankOf(vals, v, c.dir)} из ${teams.length}</span></div>`;
  });
  return rows.join('') + '<p class="tiny">Полоса - положение между худшим и лучшим в лиге, метка - среднее лиги. Чем длиннее полоса, тем лучше (для потерь и защиты шкала перевёрнута).</p>';
}

function pageTeam(name, q) {
  const t = D.teams[name]; if (!t) return '<div class="empty">Команда не найдена</div>';
  const a = t.adv, teams = teamsArr(), L = D.league;
  const rk = (key, dir) => rankOf(teams.map(x => x.adv[key]), a[key], dir);
  const tile = (label, value, sub) => `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub || ''}</div></div>`;
  const std = Object.values(D.groups).flatMap(g => g.table).find(r => r.team === name);
  const tab = tabOf(q, 'overview');
  const base = '#/team/' + encodeURIComponent(name);
  let h = `<div class="page-title"><h1>${esc(name)}${isMy(name) ? '<span class="badge my">моя команда</span>' : ''}</h1><span class="muted">группа ${t.group}${std ? ` · ${std.place} место · ${std.w}-${std.l}` : ''}</span></div>`;
  h += tabBar(base, [['overview', 'Обзор'], ['opp', 'Соперники'], ['roster', 'Состав'], ['shots', 'Броски'], ['proto', 'Протоколы']], tab);
  if (tab === 'overview') {
    h += '<div class="tiles">' +
      tile('Net', sgn(a.net), `${rk('net', 'hi')} место в лиге`) +
      tile('Атака', f1(a.ortg), `${rk('ortg', 'hi')} место · лига ${f1(L.ortg)}`) +
      tile('Защита', f1(a.drtg), `${rk('drtg', 'lo')} место · лига ${f1(L.drtg)}`) +
      tile('Очки', `${f1(a.pts)} : ${f1(a.opp)}`, 'за игру, свои и чужие') +
      tile('Темп', f1(a.pace), `владений · лига ${f1(L.pace)}`) + '</div>';
    h += '<div class="grid two">';
    h += `<div class="card"><h2>Результаты</h2>${marginChart(t)}<div class="table-wrap"><table class="data compact plain"><thead><tr><th class="l">Тур</th><th class="l">Соперник</th><th>Счёт</th><th>±</th><th>Атака</th><th>Защита</th></tr></thead><tbody>` +
      t.games.map(gno => { const g = D.games[gno], b = g.box[name], o = g.box[b.opp]; const d = b.totals.pts - o.totals.pts;
        return `<tr><td class="l">${g.day}<span class="dim"> · ${dateRu(g.date)}</span></td><td class="l">${teamLink(b.opp)}</td><td>${gameLink(g.game, `<b>${b.totals.pts}:${o.totals.pts}</b>`)}</td><td class="${d > 0 ? 'pos' : 'neg'}">${sgn0(d)}</td><td>${f1(b.adv.ortg)}</td><td>${f1(b.adv.drtg)}</td></tr>`; }).join('') +
      '</tbody></table></div></div>';
    h += `<div class="card"><h2>Четыре фактора</h2>${ffBars(t)}</div>`;
    h += '</div>';
    h += `<div class="card"><h2>Профиль</h2><div class="kv-grid">` + teamProfileKV(t) + '</div></div>';
  } else if (tab === 'opp') {
    h += t.remaining.length ? `<div class="grid three">` + t.remaining.map(o => { const T = D.teams[o], oa = T.adv;
      return `<div class="card"><h3>${teamLink(o)} <span class="muted">${oa.w}-${oa.l} · Net ${sgn(oa.net)}</span></h3>
        <div class="tiny" style="margin-bottom:.5rem">атака ${f1(oa.ortg)} (${rankOf(teams.map(x => x.adv.ortg), oa.ortg, 'hi')}) · защита ${f1(oa.drtg)} (${rankOf(teams.map(x => x.adv.drtg), oa.drtg, 'lo')}) · темп ${f1(oa.pace)}</div>
        ${scoutNotes(T, 5)}<p style="margin:.6rem 0 0"><a class="btn" href="#/compare/${encodeURIComponent(name)}/${encodeURIComponent(o)}">Сравнить</a></p></div>`; }).join('') + '</div>' : '<div class="empty">Все игры первого этапа сыграны</div>';
    const played = t.games.map(gno => D.games[gno]);
    h += `<h2 class="section">Сыгранные</h2><div class="grid three">` + played.map(g => { const b = g.box[name], o = D.teams[b.opp], d = b.totals.pts - g.box[b.opp].totals.pts;
      return `<div class="card"><h3>${teamLink(b.opp)} <span class="${d > 0 ? 'pos' : 'neg'}">${gameLink(g.game, `${b.totals.pts}:${g.box[b.opp].totals.pts}`)}</span></h3><div class="tiny">тур ${g.day} · ${o.adv.w}-${o.adv.l} · Net ${sgn(o.adv.net)}</div></div>`; }).join('') + '</div>';
  } else if (tab === 'roster') {
    h += teamRotation(t);
    const pl = t.players.filter(p => p.g > 0);
    h += `<div class="card"><h2>Средние за игру</h2>${table('team_pl_' + name, pl, playerCols(false, true), { sort: 'eff_pg' })}</div>`;
    h += `<details class="card"><summary>Суммарно за сезон</summary>${table('team_tot_' + name, pl, playerCols(false, false), { sort: 'ppg', total: { name: 'Команда', g: a.g, mpg: sum(pl.map(p => p.min)), ppg: t.totals.pts, rpg: t.totals.reb, apg: t.totals.ast, spg: t.totals.stl, bpg: t.totals.blk, tpg: t.totals.tov, fgm: t.totals.fgm, fga: t.totals.fga, fg: t.totals.fgm / t.totals.fga, m3: t.totals.m3, a3: t.totals.a3, p3: t.totals.m3 / (t.totals.a3 || 1), mf: t.totals.mf, af: t.totals.af, ft: t.totals.mf / (t.totals.af || 1), efg: a.efg, ts: a.ts } })}</details>`;
    h += `<details class="card"><summary>Заявка</summary>${table('roster_' + name, t.roster, [
      { key: 'num', label: '№' }, { key: 'fio', label: 'ФИО', l: true }, { key: 'pos', label: 'Амплуа', l: true },
      { key: 'age', label: 'Возраст' }, { key: 'height', label: 'Рост' }, { key: 'weight', label: 'Вес' },
    ], { sort: 'num', asc: true, cls: 'compact' })}</details>`;
  } else if (tab === 'shots') {
    h += teamShotsSection(t);
  } else {
    h += teamProtoSection(t);
    const lu = lineupsFor(name);
    if (lu.length) {
      h += `<div class="card"><h2>Пятёрки</h2><p class="tiny">${lu.n} игр с протоколами. Составы, набравшие с соперником не меньше 6 очков.</p>` +
        table('lu_' + name, lu.filter(x => x.pf + x.pa >= 6), [
          { key: 'players', label: 'Пятёрка', l: true, fmt: v => `<div class="lineup-players">${esc(v.join(', '))}</div>` },
          { key: 'games', label: 'Игр' },
          { key: 'pf', label: 'Набр.' }, { key: 'pa', label: 'Проп.' },
          { key: 'diff', label: '±', fmt: sgn0, sign: true },
          { key: 'eff', label: '± на 10', title: 'Разница на каждые 10 набранных и пропущенных очков', get: r => (r.pf - r.pa) / (r.pf + r.pa) * 10, fmt: sgn },
        ], { sort: 'diff' }) + '</div>';
    }
  }
  return h;
}

function scoutNotes(T, cap = 99) {
  const teams = teamsArr(), a = T.adv, n = teams.length;
  const notes = [];
  const r = (k, dir) => rankOf(teams.map(x => x.adv[k]), a[k], dir);
  if (r('efg', 'hi') <= 4) notes.push(`хорошо бросают (eFG ${pc(a.efg)}, ${r('efg', 'hi')} место)`);
  if (r('efg', 'hi') >= n - 3) notes.push(`плохо бросают (eFG ${pc(a.efg)}, ${r('efg', 'hi')} место)`);
  if (r('p3', 'hi') <= 3) notes.push(`опасны из-за дуги (${pc(a.p3)} при доле ${pc0(a.p3rate)}%)`);
  if (a.p3rate >= 0.42 && r('p3', 'hi') >= n - 5) notes.push(`много и плохо бросают трёхочковые (${pc0(a.p3rate)}% попыток, ${pc(a.p3)}) - можно отдавать дальний бросок`);
  if (r('tov_pct', 'lo') >= n - 3) notes.push(`много теряют (${f1(a.tov)} за игру) - прессинг и перехваты работают`);
  if (r('tov_pct', 'lo') <= 3) notes.push(`берегут мяч (${f1(a.tov)} потерь)`);
  if (r('oreb_pct', 'hi') <= 3) notes.push(`сильны на чужом щите (${pc0(a.oreb_pct)}% подборов в нападении) - закрывать подбор`);
  if (r('dreb_pct', 'hi') >= n - 3) notes.push(`плохо держат свой щит (${pc0(a.dreb_pct)}%) - идти на подбор в нападении`);
  if (r('o_efg', 'lo') <= 3) notes.push(`жёсткая защита (соперники ${pc(a.o_efg)} eFG)`);
  if (r('o_efg', 'lo') >= n - 3) notes.push(`слабая защита (соперники ${pc(a.o_efg)} eFG)`);
  if (r('ftr', 'hi') <= 3) notes.push(`часто идут в контакт и зарабатывают штрафные (${f1(a.fta)} за игру, попадают ${pc0(a.ft_pct)}%)`);
  if (a.ft_pct < 0.45) notes.push(`плохо бьют штрафные (${pc0(a.ft_pct)}%) - в концовке фолить не страшно`);
  if (r('stl', 'hi') <= 3) notes.push(`много перехватов (${f1(a.stl)}) - аккуратно с передачами`);
  scoutZones(T).forEach(x => notes.push(x));
  const top = [...T.players].filter(p => p.g >= 2).sort((a, b) => b.eff_pg - a.eff_pg).slice(0, 3);
  const scorer = [...T.players].sort((a, b) => b.ppg - a.ppg)[0];
  let h = notes.length ? '<ul class="notes">' + notes.slice(0, cap).map(x => `<li>${x}</li>`).join('') + '</ul>' : '';
  h += `<div class="tiny">Ключевые: ${top.map(p => `${playerLink(p, T.name)} (${f1(p.ppg)}+${f1(p.rpg)}+${f1(p.apg)})`).join('; ')}.` +
    (scorer ? ` Главный скорер - ${esc(scorer.name)}, ${pc0(scorer.pts_share)}% очков команды.` : '') + '</div>';
  return h;
}

function lineupsFor(name) {
  const map = {}; let n = 0;
  Object.values(D.games).forEach(g => {
    const lu = g.lineups && g.lineups[name]; if (!lu) return; n++;
    lu.forEach(l => { const k = [...l.players].sort().join('|'); const e = map[k] || (map[k] = { players: [...l.players].sort(), pf: 0, pa: 0, games: 0, diff: 0 }); e.pf += l.pf; e.pa += l.pa; e.diff += l.diff; e.games++; });
  });
  const arr = Object.values(map); arr.n = n; return arr;
}

function pagePlayers(q) {
  const params = new URLSearchParams(q || '');
  const team = params.get('team') || '', minG = +(params.get('g') || Math.max(1, Math.ceil(D.meta.day / 2))), minM = +(params.get('m') || 0), mode = params.get('mode') || 'pg';
  let players = teamsArr().flatMap(t => t.players).filter(p => p.g >= minG && p.mpg >= minM);
  if (team) players = players.filter(p => p.team === team);
  let h = `<div class="page-title"><h1>Игроки</h1><span class="muted">${players.length} игроков</span></div>`;
  h += `<div class="filters">
    <label>Команда <select id="f-team"><option value="">все</option>${teamsArr().map(t => t.name).sort((a, b) => a.localeCompare(b, 'ru')).map(t => `<option ${t === team ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label>Мин. игр <input id="f-g" type="number" min="1" max="${D.meta.day}" value="${minG}" style="width:4rem"></label>
    <label>Мин. минут за игру <input id="f-m" type="number" min="0" max="40" value="${minM}" style="width:4rem"></label>
    <label>Показывать <select id="f-mode"><option value="pg" ${mode === 'pg' ? 'selected' : ''}>средние за игру</option><option value="tot" ${mode === 'tot' ? 'selected' : ''}>суммарно</option></select></label>
  </div>`;
  h += `<div class="card">${table('players_' + mode, players, playerCols(true, mode === 'pg'), { sort: 'eff_pg', rowClass: r => isMy(r.team) ? 'my' : '' })}</div>`;
  h += `<p class="tiny">USG% - доля владений команды, которые игрок завершает сам (бросок, штрафные или потеря), с поправкой на время на площадке. EFF - простая эффективность: очки + подборы + передачи + перехваты + блоки - потери - промахи с игры - промахи штрафных. TS% учитывает трёхочковые и штрафные. Подсветка в столбцах - положение среди отобранных игроков.</p>`;
  setTimeout(() => {
    const upd = () => { const p = new URLSearchParams(); const tv = $('#f-team').value; if (tv) p.set('team', tv); p.set('g', $('#f-g').value); p.set('m', $('#f-m').value); p.set('mode', $('#f-mode').value); location.hash = '#/players?' + p.toString(); };
    ['#f-team', '#f-g', '#f-m', '#f-mode'].forEach(s => $(s).addEventListener('change', upd));
  });
  return h;
}

function pageGames(q) {
  const params = new URLSearchParams(q || '');
  const day = params.get('day') || 'all', grp = params.get('g') || '';
  const days = [...new Set(Object.values(D.games).map(g => g.day))].sort((a, b) => a - b);
  let games = Object.values(D.games);
  if (day !== 'all') games = games.filter(g => g.day === +day);
  if (grp) games = games.filter(g => g.group === grp);
  let h = `<div class="page-title"><h1>Игры</h1><span class="muted">${games.length} игр</span></div>`;
  h += `<div class="tabs btns"><button class="${day === 'all' ? 'active' : ''}" data-day="all">Все туры</button>${days.map(d => `<button class="${day == d ? 'active' : ''}" data-day="${d}">Тур ${d}</button>`).join('')}
    <span class="sep"></span><button class="${grp === '' ? 'active' : ''}" data-g="">Обе группы</button>${Object.keys(D.groups).map(g => `<button class="${grp === g ? 'active' : ''}" data-g="${g}">Группа ${g}</button>`).join('')}</div>`;
  h += gamesList(games);
  setTimeout(() => {
    document.querySelectorAll('.tabs.btns button').forEach(b => b.addEventListener('click', () => {
      const p = new URLSearchParams(); const nd = b.dataset.day ?? day, ng = b.dataset.g ?? grp; p.set('day', nd); if (ng) p.set('g', ng); location.hash = '#/games?' + p.toString();
    }));
  });
  return h;
}

function boxTable(g, team) {
  const b = g.box[team]; if (!b) return '';
  const rows = b.players.filter(p => p.min > 0 || p.pts > 0).map(p => ({ ...p, fga: p.a2 + p.a3, fgm: p.m2 + p.m3 }));
  const tot = b.totals;
  return `<div class="card"><h3>${teamLink(team)} <span class="muted">${tot.pts}</span></h3>` + table('box_' + g.game + '_' + team, rows, [
    { key: 'name', label: 'Игрок', l: true, fmt: (v, r) => `${r.num != null ? `<b>#${r.num}</b> ` : ''}${r.num != null ? playerLink(r, team) : esc(v)}${r.start ? ' <span class="dim" title="стартовая пятёрка">*</span>' : ''}` },
    { key: 'min', label: 'Мин', fmt: mmss },
    { key: 'pts', label: 'Очки', dir: 'hi', heat: true },
    { key: 'fg', label: 'FG', get: r => r.fga ? r.fgm / r.fga : null, fmt: (v, r) => `${r.fgm}/${r.fga}` },
    { key: 'p3', label: '3 очк.', get: r => r.a3 ? r.m3 / r.a3 : null, fmt: (v, r) => `${r.m3}/${r.a3}` },
    { key: 'ft', label: 'Штраф.', get: r => r.af ? r.mf / r.af : null, fmt: (v, r) => `${r.mf}/${r.af}` },
    { key: 'reb', label: 'Подб.', title: 'Всего (защита/нападение)', fmt: (v, r) => `${v} <span class="dim">${r.dreb}/${r.oreb}</span>`, dir: 'hi', heat: true },
    { key: 'ast', label: 'Пер.', dir: 'hi', heat: true }, { key: 'stl', label: 'Перехв.' }, { key: 'blk', label: 'Бл.' },
    { key: 'tov', label: 'Пот.', dir: 'lo', heat: true }, { key: 'pf', label: 'Фолы' }, { key: 'fd', label: 'Фолы соп.', title: 'Фолы, заработанные на соперниках' },
    { key: 'kpi', label: 'КПИ', fmt: f2, dir: 'hi', heat: true },
    { key: 'pm', label: '+/-', fmt: sgn0, sign: true },
  ], { sort: 'pts', cls: 'compact', total: { ...tot, name: 'Команда', min: sum(rows.map(p => p.min)), fg: tot.fgm / (tot.fga || 1), p3: tot.m3 / (tot.a3 || 1), ft: tot.mf / (tot.af || 1), pm: null, kpi: null } }) + '</div>';
}

function pageGame(no, q) {
  const g = D.games[no]; if (!g) return '<div class="empty">Игра не найдена</div>';
  const hb = g.box[g.home], ab = g.box[g.away];
  const tab = tabOf(q, 'overview');
  let h = `<div class="page-title"><h1>Игра №${g.game}</h1><span class="muted">тур ${g.day} · ${dateRu(g.date)} ${g.time || ''} · ${esc(g.venue || '')} · группа ${g.group || ''}</span></div>`;
  h += `<div class="scorehead"><div class="team">${teamLink(g.home)}</div><div class="score">${g.hs} : ${g.as_}</div><div class="team r">${teamLink(g.away)}</div></div>`;
  if (g.quarters) {
    h += `<div class="qline"><table class="data compact plain"><thead><tr><th class="l"></th>${g.quarters.map(q => `<th>${q.q === 'доп' ? 'ОТ' : q.q}</th>`).join('')}<th>Итог</th><th title="Очки запасных">Зап.</th></tr></thead><tbody>
      <tr><td class="l">${esc(g.home)}</td>${g.quarters.map(q => `<td class="${q.h > q.a ? 'pos' : q.h < q.a ? 'neg' : ''}">${q.h}</td>`).join('')}<td><b>${g.hs}</b></td><td>${g.bench_pts?.h ?? ''}</td></tr>
      <tr><td class="l">${esc(g.away)}</td>${g.quarters.map(q => `<td class="${q.a > q.h ? 'pos' : q.a < q.h ? 'neg' : ''}">${q.a}</td>`).join('')}<td><b>${g.as_}</b></td><td>${g.bench_pts?.a ?? ''}</td></tr>
    </tbody></table></div>`;
  }
  if (!(hb && ab)) return h;
  h += tabBar('#/game/' + g.game, [['overview', 'Обзор'], ['box', 'Игроки'], ['shots', 'Броски'], ['lineups', 'Пятёрки']], tab);
  if (tab === 'overview') {
    const cmp = [
      ['Владений (темп)', f1(hb.adv.pace), f1(ab.adv.pace)],
      ['Очков за 100 владений', f1(hb.adv.ortg), f1(ab.adv.ortg)],
      ['eFG%', pc(hb.adv.efg), pc(ab.adv.efg)],
      ['2 очк.', `${hb.totals.m2}/${hb.totals.a2} (${pc0(hb.adv.p2)}%)`, `${ab.totals.m2}/${ab.totals.a2} (${pc0(ab.adv.p2)}%)`],
      ['3 очк.', `${hb.totals.m3}/${hb.totals.a3} (${pc0(hb.adv.p3)}%)`, `${ab.totals.m3}/${ab.totals.a3} (${pc0(ab.adv.p3)}%)`],
      ['Штрафные', `${hb.totals.mf}/${hb.totals.af} (${pc0(hb.adv.ft_pct)}%)`, `${ab.totals.mf}/${ab.totals.af} (${pc0(ab.adv.ft_pct)}%)`],
      ['Подборы (защ./нап.)', `${hb.totals.reb} (${hb.totals.dreb}/${hb.totals.oreb})`, `${ab.totals.reb} (${ab.totals.dreb}/${ab.totals.oreb})`],
      ['Передачи', hb.totals.ast, ab.totals.ast],
      ['Перехваты', hb.totals.stl, ab.totals.stl],
      ['Блок-шоты', hb.totals.blk, ab.totals.blk],
      ['Потери', hb.totals.tov, ab.totals.tov],
      ['Фолы', hb.totals.pf, ab.totals.pf],
    ];
    if (g.pbp && g.pbp[g.home]) { const A = g.pbp[g.home], B = g.pbp[g.away];
      cmp.push(['Очки после потерь', A.pot, B.pot], ['Очки второго шанса', A.scp, B.scp], ['Очки из краски', hb.paint_pts ?? '-', ab.paint_pts ?? '-'],
        ['Попаданий с передачи', `${A.ast_fgm} из ${A.ast_fgm + A.un_fgm}`, `${B.ast_fgm} из ${B.ast_fgm + B.un_fgm}`], ['Время лидерства', pc0(A.lead_share) + '%', pc0(B.lead_share) + '%'], ['Макс. преимущество', A.biggest_lead, B.biggest_lead]);
      if (A.clutch_game) cmp.push(['Клатч (посл. 5 мин, ≤5)', `${A.clutch_pts} очк., ${A.clutch_fgm}/${A.clutch_fga}`, `${B.clutch_pts} очк., ${B.clutch_fgm}/${B.clutch_fga}`]); }
    h += '<div class="grid two">';
    h += `<div class="card"><h2>Сравнение</h2><div class="table-wrap"><table class="data compact plain"><thead><tr><th>${esc(g.home)}</th><th class="l" style="text-align:center"></th><th class="l">${esc(g.away)}</th></tr></thead><tbody>` +
      cmp.map(([k, a, b]) => `<tr><td>${a}</td><td class="l mid">${k}</td><td class="l">${b}</td></tr>`).join('') + '</tbody></table></div></div>';
    h += `<div class="card"><h2>Ход игры</h2>${g.flow && g.flow.length ? flowChart(g) : '<div class="empty">Протокол этой игры не найден</div>'}` +
      (g.pbp && g.pbp[g.home] ? `<h3 style="margin-top:1rem">Разница по четвертям · ${esc(g.home)}</h3>${quarterChart(g.pbp[g.home].margin_q)}` : '') + '</div>';
    h += '</div>';
  } else if (tab === 'box') {
    h += boxTable(g, g.home) + boxTable(g, g.away);
  } else if (tab === 'shots') {
    h += gameShots(g);
  } else if (g.lineups && Object.keys(g.lineups).length) {
    h += '<div class="grid two">' + [g.home, g.away].map(t => {
      const lu = g.lineups[t] || [];
      return `<div class="card"><h3>${esc(t)}</h3>` + table('glu_' + g.game + '_' + t, lu, [
        { key: 'players', label: 'Пятёрка', l: true, fmt: v => `<div class="lineup-players">${esc(v.join(', '))}</div>` },
        { key: 'pf', label: 'Набр.' }, { key: 'pa', label: 'Проп.' }, { key: 'diff', label: '±', fmt: sgn0, sign: true },
      ], { sort: 'diff', cls: 'compact' }) + '</div>';
    }).join('') + '</div>';
  } else h += '<div class="empty">Протокол этой игры не найден</div>';
  return h;
}

function pageNominations(q) {
  const keys = Object.keys(D.nominations); if (!keys.length) return '<div class="empty">Нет данных</div>';
  const cur = new URLSearchParams(q || '').get('n') || keys[0];
  const n = D.nominations[cur];
  let h = `<div class="page-title"><h1>Номинации</h1><span class="muted">официальные рейтинги лиги · ${dateRu(D.meta.date)}</span></div>`;
  h += `<div class="tabs">${keys.map(k => `<a class="${k === cur ? 'active' : ''}" href="#/nominations?n=${encodeURIComponent(k)}">${esc(k)}</a>`).join('')}</div>`;
  if (cur === 'MVP') {
    h += `<div class="card"><h2>${esc(n.title)}</h2>${table('nom_mvp', n.season, [
      { key: 'player', label: 'Игрок', l: true }, { key: 'team', label: 'Команда', l: true, fmt: v => teamLink(v) }, { key: 'g', label: 'И' },
      { key: 'pts', label: 'Очки', fmt: f1, dir: 'hi', heat: true }, { key: 'fg', label: '% с игры', l: false }, { key: 'reb', label: 'Подб.', fmt: f1, dir: 'hi', heat: true },
      { key: 'ast', label: 'Пер.', fmt: f1, dir: 'hi', heat: true }, { key: 'stl', label: 'Перехв.', fmt: f1, dir: 'hi', heat: true }, { key: 'blk', label: 'Бл.', fmt: f1, dir: 'hi', heat: true }, { key: 'min', label: 'Мин' },
    ], { sort: 'pts', rowClass: r => isMy(r.team) ? 'my' : '' })}</div>`;
  } else {
    h += '<div class="grid two">';
    h += `<div class="card"><h2>${esc(n.title)} · сезон</h2>${table('nom_s_' + cur, n.season, [
      { key: 'rank', label: '#' }, { key: 'player', label: 'Игрок', l: true, fmt: (v, r) => `${esc(v)}${r.num != null ? ` <span class="dim">#${r.num}</span>` : ''}` }, { key: 'team', label: 'Команда', l: true, fmt: v => teamLink(v) },
      { key: 'games', label: 'Игр' }, { key: 'avg_min', label: 'Мин (ср.)' }, { key: 'total', label: 'Всего' }, { key: 'value', label: 'За игру / %', get: r => parseFloat(String(r.value).replace(',', '.')) || r.value, fmt: (v, r) => esc(r.value) },
    ], { sort: 'rank', asc: true, cls: 'compact', rowClass: r => isMy(r.team) ? 'my' : '' })}</div>`;
    h += `<div class="card"><h2>Лучшие последнего тура</h2>${n.day.length ? table('nom_d_' + cur, n.day, [
      { key: 'rank', label: '#' }, { key: 'player', label: 'Игрок', l: true }, { key: 'team', label: 'Команда', l: true, fmt: v => teamLink(v) }, { key: 'min', label: 'Мин' }, { key: 'value', label: 'Значение', get: r => parseFloat(String(r.value).replace(',', '.')) || r.value, fmt: (v, r) => esc(r.value) },
    ], { sort: 'rank', asc: true, cls: 'compact', rowClass: r => isMy(r.team) ? 'my' : '' }) : '<div class="empty">нет данных</div>'}</div>`;
    h += '</div>';
  }
  return h;
}

function pageMy(q) {
  if (!MY || !D.teams[MY]) return `<div class="page-title"><h1>Моя команда</h1></div><div class="notice">Выберите команду в правом верхнем углу - она будет подсвечиваться во всех таблицах, а эта страница покажет её разбор.</div>`;
  return pageTeam(MY, q);
}

// ------------------------------------------------------------ router
function route() {
  if (!D) return;
  const hash = location.hash || '#/';
  const [path, q] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  let h = '';
  try {
    if (!parts.length) h = pageOverview();
    else if (parts[0] === 'teams') h = pageTeams(q);
    else if (parts[0] === 'team') h = pageTeam(decodeURIComponent(parts[1] || ''), q);
    else if (parts[0] === 'players') h = pagePlayers(q);
    else if (parts[0] === 'games') h = pageGames(q);
    else if (parts[0] === 'game') h = pageGame(parts[1], q);
    else if (parts[0] === 'nominations') h = pageNominations(q);
    else if (parts[0] === 'my') h = pageMy(q);
    else if (parts[0] === 'player') h = pagePlayer(decodeURIComponent(parts[1] || ''), parts[2]);
    else if (parts[0] === 'compare') h = pageCompare(decodeURIComponent(parts[1] || ''), decodeURIComponent(parts[2] || ''));
    else h = '<div class="empty">Страница не найдена</div>';
  } catch (e) { console.error(e); h = `<div class="empty">Ошибка отображения: ${esc(e.message)}</div>`; }
  app.innerHTML = h;
  document.querySelectorAll('nav.main a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#/' + (parts[0] || '') || (parts[0] === 'team' && a.id === 'nav-my' && parts[1] && decodeURIComponent(parts[1]) === MY)));
  if (!hash.includes('?') || /[?&]tab=/.test(hash)) window.scrollTo(0, 0);
}

// ------------------------------------------------------------ init
async function init() {
  const res = await fetch('data.json?v=' + Date.now());
  D = await res.json();
  MY = localStorage.getItem('myTeam') || D.meta.my_team || null;
  if (MY && !D.teams[MY]) MY = null;
  $('#brand-sub').textContent = `${D.meta.division || ''} · после ${D.meta.day} тура`;
  const sel = $('#my-team');
  sel.innerHTML = '<option value="">- не выбрана -</option>' + teamsArr().map(t => t.name).sort((a, b) => a.localeCompare(b, 'ru')).map(t => `<option ${t === MY ? 'selected' : ''}>${esc(t)}</option>`).join('');
  sel.addEventListener('change', () => { MY = sel.value || null; if (MY) localStorage.setItem('myTeam', MY); else localStorage.removeItem('myTeam'); route(); });
  $('#theme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', next); localStorage.setItem('theme', next);
  });
  $('#footer').innerHTML = `Данные: официальные выгрузки НБЛ (${D.meta.folders.map(esc).join(', ')}). Собрано ${esc(D.meta.built.replace('T', ' '))}. Владения ≈ броски - подборы в нападении + потери + 0.44·штрафные.`;
  window.addEventListener('hashchange', route);
  route();
}
init().catch(e => { app.innerHTML = `<div class="empty">Не удалось загрузить data.json: ${esc(e.message)}</div>`; });
