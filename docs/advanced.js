/* Продвинутые разделы: карты бросков, страница игрока, сравнение команд, скаутинг. Подключается после app.js. */
'use strict';

const ZONES = ['rim', 'paint', 'mid', 'corner3', 'arc3'];
const ZONE_RU = { rim: 'У кольца', paint: 'Краска', mid: 'Средняя', corner3: 'Угловая трёшка', arc3: 'Трёшка с дуги' };
const ZONE_PTS = { rim: 2, paint: 2, mid: 2, corner3: 3, arc3: 3 };
const playerLink = (p, team) => `<a href="#/player/${encodeURIComponent(team || p.team)}/${p.num}">${esc(p.name)}</a>`;
const normName = s => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase().replace(/Ё/g, 'Е');

function zoneSum(list) { const z = {}; ZONES.forEach(k => z[k] = [0, 0]); list.forEach(zz => { if (zz) ZONES.forEach(k => { z[k][0] += zz[k][0]; z[k][1] += zz[k][1]; }); }); return z; }
function zoneOf(x, y) {
  const d = Math.hypot(x - 17, y - 150) / 20.5;
  if (y <= 30 || y >= 270) return x < 150 ? 'corner3' : 'arc3';
  if (d >= 6.6) return 'arc3';
  if (d <= 1.6) return 'rim';
  if (x <= 112 && y >= 98 && y <= 202) return 'paint';
  return 'mid';
}
function zonesFromShots(shots) { const z = {}; ZONES.forEach(k => z[k] = [0, 0]); (shots || []).forEach(([m, x, y]) => { const k = zoneOf(x, y); z[k][0] += m; z[k][1]++; }); return z; }

/* Половина площадки, кольцо слева. shots: [[made, x, y], ...] в координатах картинки 542×300. */
function shotChart(shots, opts = {}) {
  const w = 271, h = 300, s = opts.scale || 1.6;
  const dots = (shots || []).map(([m, x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${m ? 5 : 4.5}" fill="${m ? 'var(--series-1)' : 'none'}" stroke="${m ? 'var(--surface-1)' : 'var(--neg)'}" stroke-width="${m ? 1.2 : 2}" opacity=".9"><title>${m ? 'Попадание' : 'Промах'} · ${ZONE_RU[zoneOf(x, y)]}</title></circle>`).join('');
  // 3-очковая: дуга радиусом 143 px вокруг (17,150), прямые от y=30/270 до пересечения
  const R = 143, yTop = 30, yBot = 270;
  const xTop = 17 + Math.sqrt(R * R - (150 - yTop) ** 2);
  const court = `
    <rect x="0" y="0" width="${w}" height="${h}" fill="var(--surface-2)" stroke="var(--border)"/>
    <rect x="0" y="100" width="108" height="100" fill="var(--surface-1)" stroke="var(--text-muted)"/>
    <path d="M108,118 A32,32 0 0 1 108,182" fill="none" stroke="var(--text-muted)"/>
    <line x1="11" y1="136" x2="11" y2="164" stroke="var(--text-primary)" stroke-width="2"/>
    <circle cx="20" cy="150" r="5" fill="none" stroke="var(--text-primary)" stroke-width="1.5"/>
    <path d="M0,${yTop} L${xTop.toFixed(1)},${yTop} A${R},${R} 0 0 1 ${xTop.toFixed(1)},${yBot} L0,${yBot}" fill="none" stroke="var(--text-muted)" stroke-width="1.5"/>
    <path d="M${w},${h / 2 - 25} A25,25 0 0 0 ${w},${h / 2 + 25}" fill="none" stroke="var(--text-muted)"/>`;
  const made = (shots || []).filter(x => x[0]).length, n = (shots || []).length;
  return `<div class="shot-wrap"><svg class="chart shot" viewBox="0 0 ${w} ${h}" style="max-width:${w * s}px">${court}${dots}</svg>
    <div class="legend"><span><i style="background:var(--series-1);border-radius:50%"></i>попадание</span><span><i style="border:2px solid var(--neg);background:transparent;border-radius:50%"></i>промах</span><span class="muted">${made}/${n} · ${n ? pc0(made / n) : '–'}%</span>${opts.note ? `<span class="muted">${opts.note}</span>` : ''}</div></div>`;
}

/* Таблица зон: своя vs лига (или vs соперник) */
function zonesTable(z, ref, opts = {}) {
  if (!z) return '<div class="empty">Нет карт бросков</div>';
  const tot = ZONES.reduce((a, k) => a + z[k][1], 0) || 1;
  const refTot = ref ? ZONES.reduce((a, k) => a + ref[k][1], 0) || 1 : 1;
  const rows = ZONES.map(k => {
    const [m, a] = z[k]; const p = a ? m / a : null; const rp = ref && ref[k][1] ? ref[k][0] / ref[k][1] : null;
    const d = p != null && rp != null ? p - rp : null;
    return `<tr><td class="l">${ZONE_RU[k]}</td><td>${m}/${a}</td><td>${pc0(a / tot)}%${ref ? ` <span class="dim">${pc0(ref[k][1] / refTot)}</span>` : ''}</td><td>${p == null ? '–' : pc(p)}</td><td>${rp == null ? '–' : pc(rp)}</td><td class="${d > 0.03 ? 'pos' : d < -0.03 ? 'neg' : ''}">${d == null ? '–' : (d > 0 ? '+' : '') + (d * 100).toFixed(1)}</td><td>${a ? (ZONE_PTS[k] * m / a).toFixed(2) : '–'}</td></tr>`;
  }).join('');
  const allM = ZONES.reduce((a, k) => a + z[k][0], 0), allA = ZONES.reduce((a, k) => a + z[k][1], 0);
  return `<div class="table-wrap"><table class="data compact"><thead><tr><th class="l">Зона</th><th>Поп./Бр.</th><th title="Доля попыток из зоны (серым — ${opts.refName || 'лига'})">Доля</th><th>%</th><th>${opts.refName || 'Лига'} %</th><th>Разн.</th><th title="Очков за бросок">Очк/бр</th></tr></thead><tbody>${rows}<tr class="total"><td class="l">Всего</td><td>${allM}/${allA}</td><td></td><td>${allA ? pc(allM / allA) : '–'}</td><td></td><td></td><td></td></tr></tbody></table></div>`;
}

function allowedShots(team) {
  // броски соперников по команде (из протоколов)
  const out = [];
  Object.values(D.games).forEach(g => { if (g.shots && g.box[team]) { const o = g.box[team].opp; if (g.shots[o]) Object.values(g.shots[o]).forEach(s => out.push(...s)); } });
  return out;
}
function teamShots(team) { const out = []; Object.values(D.games).forEach(g => { if (g.shots && g.shots[team]) Object.values(g.shots[team]).forEach(s => out.push(...s)); }); return out; }

function quarterChart(mq, label) {
  const W = 360, H = 120, m = { l: 30, r: 10, t: 10, b: 22 };
  const q = mq.slice(0, 4).concat(mq[4] ? [mq[4]] : []);
  const mx = Math.max(5, ...q.map(Math.abs)) + 1;
  const Y = v => m.t + (mx - v) / (2 * mx) * (H - m.t - m.b);
  const bw = (W - m.l - m.r) / q.length;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}"><g class="grid"><line x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--text-secondary)"/><text x="${m.l - 4}" y="${Y(mx) + 4}" text-anchor="end">${sgn0(mx)}</text><text x="${m.l - 4}" y="${Y(-mx) + 4}" text-anchor="end">${sgn0(-mx)}</text></g>`;
  q.forEach((v, i) => { const x = m.l + i * bw + 6, w = bw - 12; s += `<rect class="bar" x="${x}" width="${w}" y="${Math.min(Y(0), Y(v))}" height="${Math.abs(Y(v) - Y(0))}" fill="${v >= 0 ? 'var(--pos)' : 'var(--neg)'}" data-tip="${i < 4 ? i + 1 + ' четверть' : 'овертайм'}: ${sgn(v)} в среднем"/><text x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${i < 4 ? (i + 1) + ' четв.' : 'ОТ'}</text>`; });
  return s + '</svg>';
}

/* ---------------------------------------------------------------- команда: дополнительные блоки */
function teamExtras(t) {
  const a = t.adv, teams = teamsArr(), P = a.proto;
  const rk = (f, dir) => rankOf(teams.map(f), f(t), dir);
  const tile = (label, value, sub) => `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub || ''}</div></div>`;
  let h = '<h2>Профиль команды</h2><div class="tiles">';
  h += tile('SRS', sgn(a.srs), `разница с поправкой на соперников · ${rk(x => x.adv.srs, 'hi')} место`);
  h += tile('Форма', a.form.slice(-2).map(x => sgn0(x)).join(', '), 'Net двух последних игр');
  h += tile('Против верхней половины', `${a.vs_top.w}-${a.vs_top.g - a.vs_top.w}`, a.vs_top.net != null ? `Net ${sgn(a.vs_top.net)}` : 'не играли');
  h += tile('Против нижней половины', `${a.vs_bot.w}-${a.vs_bot.g - a.vs_bot.w}`, a.vs_bot.net != null ? `Net ${sgn(a.vs_bot.net)}` : 'не играли');
  h += tile('Очки: 2 / 3 / штрафные', `${pc0(a.src.p2)} / ${pc0(a.src.p3)} / ${pc0(a.src.ft)}`, `% своих очков · пропускаем ${pc0(a.o_src.p2)} / ${pc0(a.o_src.p3)} / ${pc0(a.o_src.ft)}`);
  if (P) {
    h += tile('Время лидерства', pc0(P.lead_share) + '%', `в среднем за ${a.n_proto} игр с протоколом`);
    h += tile('Очки запасных', f1(P.bench), `у соперников ${f1(P.o_bench)}`);
    h += tile('Клатч', P.clutch_g ? `${P.clutch_w}-${P.clutch_g - P.clutch_w}` : '–', P.clutch_g ? `игры с разницей ≤5 в последние 5 мин · очки ${P.clutch_pts}:${P.clutch_opp}` : 'не было концовок ≤5 очков');
  }
  h += '</div>';
  // стартовая пятёрка и ротация
  const pl = t.players.filter(p => p.g > 0).sort((x, y) => y.mpg - x.mpg);
  const maxMin = Math.max(...pl.map(p => p.mpg), 1);
  h += '<div class="grid two">';
  h += `<div class="card"><h2>Стартовая пятёрка и ротация</h2>` +
    (a.starting_five.length ? `<p>${a.starting_five.map(s => `<b>${s.n} из ${a.g}</b>: ${s.players.map(n => { const p = t.players.find(x => x.name === n); return p ? playerLink(p, t.name) : esc(n); }).join(', ')}`).join('<br>')}</p>` : '') +
    `<div class="rotation">${pl.map(p => `<div class="rot-row"><span class="rot-name">${playerLink(p, t.name)}${p.starts ? ` <span class="dim">старт ${p.starts}</span>` : ''}</span><div class="ff-bar"><i style="width:${(p.mpg / maxMin * 100).toFixed(0)}%"></i></div><span class="ff-val">${mmss(p.mpg)}</span></div>`).join('')}</div>
    <p class="tiny">Минут за игру. Игроков с 10+ минутами: ${pl.filter(p => p.mpg >= 10).length}.</p></div>`;
  // откуда очки и четверти
  if (P) {
    h += `<div class="card"><h2>Из протоколов (${a.n_proto} игр)</h2>
      <div class="table-wrap"><table class="data compact"><thead><tr><th class="l">За игру</th><th>Мы</th><th>Соперники</th></tr></thead><tbody>
      <tr><td class="l">Очки после потерь соперника</td><td>${f1(P.pot)}</td><td>${f1(P.o_pot)}</td></tr>
      <tr><td class="l">Очки второго шанса</td><td>${f1(P.scp)}</td><td>${f1(P.o_scp)}</td></tr>
      <tr><td class="l">Очки из краски</td><td>${f1(P.paint)}</td><td>${f1(P.o_paint)}</td></tr>
      <tr><td class="l">Очки запасных</td><td>${f1(P.bench)}</td><td>${f1(P.o_bench)}</td></tr>
      <tr><td class="l">Попаданий с передачи</td><td>${pc0(P.ast_share)}%</td><td></td></tr>
      </tbody></table></div>
      <h3 style="margin-top:.8rem">Разница по четвертям</h3>${quarterChart(P.margin_q)}
      <p class="tiny">Средняя разница очков в каждой четверти. Красная четверть — где команду обычно обыгрывают.</p></div>`;
  }
  h += '</div>';
  // карты бросков
  const mine = teamShots(t.name), allowed = allowedShots(t.name);
  if (mine.length) {
    h += `<h2>Карта бросков</h2><div class="grid two">
      <div class="card"><h3>Своя атака · ${a.n_proto} игр</h3>${shotChart(mine)}${zonesTable(zonesFromShots(mine), D.league.zones)}</div>
      <div class="card"><h3>Что позволяем соперникам</h3>${shotChart(allowed)}${zonesTable(zonesFromShots(allowed), D.league.zones)}<p class="tiny">Разница со средним по лиге: плюс — соперники бросают из этой зоны лучше обычного, то есть защита тут слабее.</p></div></div>`;
  }
  // on/off
  const onoff = t.players.filter(p => p.on && p.on.games && (p.on.pf + p.on.pa) > 0);
  if (onoff.length) {
    h += `<h2>On / Off</h2><div class="card"><p class="tiny">Разница очков, пока игрок на площадке и пока на скамейке, по пятёркам из протоколов (${a.n_proto} игр). «± на 10 очков» нормирует на время: сколько команда выигрывает на каждые 10 очков, набранных обеими командами.</p>` +
      table('onoff_' + t.name, onoff, [
        { key: 'name', label: 'Игрок', l: true, fmt: (v, r) => playerLink(r, t.name) },
        { key: 'on_pf', label: 'На площадке', get: r => r.on.pf, fmt: (v, r) => `${r.on.pf}:${r.on.pa}` },
        { key: 'on_d', label: '±', get: r => r.on.diff, fmt: sgn0, sign: true },
        { key: 'on_r', label: '± на 10', get: r => r.on.diff / Math.max(r.on.pf + r.on.pa, 1) * 10, fmt: sgn, sign: true },
        { key: 'off_pf', label: 'На скамейке', get: r => r.off.pf, fmt: (v, r) => `${r.off.pf}:${r.off.pa}` },
        { key: 'off_d', label: '±', get: r => r.off.diff, fmt: sgn0, sign: true },
        { key: 'off_r', label: '± на 10', get: r => r.off.diff / Math.max(r.off.pf + r.off.pa, 1) * 10, fmt: sgn, sign: true },
        { key: 'on_off', label: 'On − Off', title: 'Насколько команда лучше с игроком, чем без него (± на 10 очков)', get: r => r.on_off, fmt: sgn, sign: true, dir: 'hi', heat: true },
      ], { sort: 'on_off' }) + '</div>';
  }
  // с передачи / клатч по игрокам
  const pb = t.players.filter(p => (p.ast_fgm + p.un_fgm) > 0 || p.clutch_fga > 0);
  if (pb.length) {
    h += `<h2>Кто создаёт себе бросок и кто играет концовки</h2><div class="card">` + table('pbp_' + t.name, pb, [
      { key: 'name', label: 'Игрок', l: true, fmt: (v, r) => playerLink(r, t.name) },
      { key: 'fgm_p', label: 'Попаданий', get: r => r.ast_fgm + r.un_fgm },
      { key: 'un', label: 'Сам создал', title: 'Попадания без передачи партнёра', get: r => r.un_fgm },
      { key: 'un_share', label: '% без передачи', get: r => r.un_fgm / Math.max(r.ast_fgm + r.un_fgm, 1), fmt: pc0 },
      { key: 'pot', label: 'Очки после потерь', get: r => r.pot },
      { key: 'scp', label: 'Второй шанс', get: r => r.scp },
      { key: 'cl_pts', label: 'Клатч очки', title: 'Последние 5 минут при разнице ≤5', get: r => r.clutch_pts },
      { key: 'cl_fg', label: 'Клатч броски', get: r => r.clutch_fga ? r.clutch_fgm / r.clutch_fga : null, fmt: (v, r) => r.clutch_fga ? `${r.clutch_fgm}/${r.clutch_fga}` : '–' },
      { key: 'q4', label: 'Очки в 4-й', get: r => r.q_pts ? r.q_pts[3] : 0 },
    ], { sort: 'fgm_p' }) + '</div>';
  }
  return h;
}

function scoutZones(T) {
  const notes = [];
  if (!T.adv.proto) return notes;
  const z = T.adv.proto.zones, oz = T.adv.proto.o_zones, L = D.league.zones;
  const tot = ZONES.reduce((a, k) => a + z[k][1], 0) || 1;
  const pz = k => z[k][1] ? z[k][0] / z[k][1] : 0, lz = k => L[k][1] ? L[k][0] / L[k][1] : 0, poz = k => oz[k][1] ? oz[k][0] / oz[k][1] : 0;
  const share3 = (z.corner3[1] + z.arc3[1]) / tot, shareRim = (z.rim[1] + z.paint[1]) / tot;
  if (shareRim > 0.55) notes.push(`идут под кольцо (${pc0(shareRim)}% бросков из краски, ${pc0((z.rim[0] + z.paint[0]) / Math.max(z.rim[1] + z.paint[1], 1))}%) — нужна помощь в краске`);
  if (pz('rim') > lz('rim') + 0.08) notes.push(`хорошо завершают у кольца (${pc0(pz('rim'))}% против ${pc0(lz('rim'))}% по лиге)`);
  if (pz('mid') > lz('mid') + 0.08 && z.mid[1] >= 8) notes.push(`опасная средняя дистанция (${pc0(pz('mid'))}%)`);
  if (z.corner3[1] >= 5 && pz('corner3') > lz('corner3') + 0.1) notes.push(`бьют угловые трёшки (${z.corner3[0]}/${z.corner3[1]})`);
  if (share3 > 0.45 && pz('arc3') < lz('arc3')) notes.push(`злоупотребляют дальними (${pc0(share3)}% попыток при ${pc0(pz('arc3'))}%) — можно садиться в краску`);
  if (poz('rim') > lz('rim') + 0.08) notes.push(`защита пропускает у кольца (соперники ${pc0(poz('rim'))}%) — атаковать проходами`);
  if (poz('arc3') > lz('arc3') + 0.06 && oz.arc3[1] >= 10) notes.push(`оставляют открытые трёшки (соперники ${pc0(poz('arc3'))}%)`);
  if (poz('rim') < lz('rim') - 0.08 && oz.rim[1] >= 10) notes.push(`краску закрывают (соперники у кольца ${pc0(poz('rim'))}%) — бросать со средней и дальней`);
  const P = T.adv.proto;
  if (P.o_pot >= 16) notes.push(`пропускают много очков после своих потерь (${f1(P.o_pot)} за игру)`);
  if (P.scp >= 12) notes.push(`добирают на подборе в нападении (${f1(P.scp)} очков второго шанса)`);
  if (P.margin_q[3] <= -4) notes.push(`проваливают 4-ю четверть (${sgn(P.margin_q[3])} в среднем)`);
  if (P.margin_q[0] <= -4) notes.push(`медленно входят в игру (1-я четверть ${sgn(P.margin_q[0])})`);
  return notes;
}

/* ---------------------------------------------------------------- игра: дополнительные блоки */
function gameExtras(g) {
  let h = '';
  const hb = g.box[g.home], ab = g.box[g.away];
  if (g.pbp && g.pbp[g.home] && g.pbp[g.away]) {
    const A = g.pbp[g.home], B = g.pbp[g.away];
    const row = (k, a, b) => `<tr><td>${a}</td><td class="l" style="text-align:center;color:var(--text-secondary)">${k}</td><td class="l">${b}</td></tr>`;
    h += `<h2>Из истории игры</h2><div class="grid two"><div class="card"><div class="table-wrap"><table class="data compact"><thead><tr><th>${esc(g.home)}</th><th class="l" style="text-align:center">показатель</th><th class="l">${esc(g.away)}</th></tr></thead><tbody>` +
      row('Очки после потерь', A.pot, B.pot) + row('Очки второго шанса', A.scp, B.scp) +
      row('Очки из краски', hb.paint_pts ?? '–', ab.paint_pts ?? '–') +
      row('Попаданий с передачи', `${A.ast_fgm} из ${A.ast_fgm + A.un_fgm}`, `${B.ast_fgm} из ${B.ast_fgm + B.un_fgm}`) +
      row('Время лидерства', pc0(A.lead_share) + '%', pc0(B.lead_share) + '%') + row('Макс. преимущество', A.biggest_lead, B.biggest_lead) +
      (A.clutch_game ? row('Клатч (посл. 5 мин, ≤5)', `${A.clutch_pts} очк., ${A.clutch_fgm}/${A.clutch_fga}`, `${B.clutch_pts} очк., ${B.clutch_fgm}/${B.clutch_fga}`) : '') +
      `</tbody></table></div></div><div class="card"><h3>Разница по четвертям · ${esc(g.home)}</h3>${quarterChart(A.margin_q)}</div></div>`;
  }
  if (g.shots && (g.shots[g.home] || g.shots[g.away])) {
    h += '<h2>Карты бросков</h2><div class="grid two">';
    [g.home, g.away].forEach(t => {
      const sh = g.shots[t] ? Object.values(g.shots[t]).flat() : [];
      const opp = t === g.home ? g.away : g.home;
      const oz = g.box[opp] && g.box[opp].zones;
      h += `<div class="card"><h3>${teamLink(t)}</h3>${shotChart(sh)}${zonesTable(zonesFromShots(sh), oz, { refName: 'Соперник' })}</div>`;
    });
    h += '</div>';
    // индивидуальные карты
    h += '<details class="card" style="margin-top:1rem"><summary><b>Карты бросков игроков</b> <span class="tiny">(раскрыть)</span></summary><div class="shot-grid">';
    [g.home, g.away].forEach(t => {
      if (!g.shots[t]) return;
      Object.entries(g.shots[t]).forEach(([num, sh]) => {
        if (!sh.length) return;
        const p = g.box[t].players.find(x => String(x.num) === num);
        h += `<div><div class="tiny"><b>${esc(t)}</b> · ${p ? playerLink(p, t) : '#' + num}</div>${shotChart(sh, { scale: 1 })}</div>`;
      });
    });
    h += '</div></details>';
  }
  return h;
}

/* ---------------------------------------------------------------- игрок */
function pagePlayer(team, num) {
  const T = D.teams[team]; if (!T) return '<div class="empty">Команда не найдена</div>';
  const p = T.players.find(x => String(x.num) === String(num)); if (!p) return '<div class="empty">Игрок не найден</div>';
  const tile = (label, value, sub) => `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub || ''}</div></div>`;
  const allP = teamsArr().flatMap(t => t.players).filter(x => x.g >= Math.max(2, Math.ceil(D.meta.day / 2)) && x.mpg >= 10);
  const rk = (k, dir = 'hi') => p.g >= 2 ? `${rankOf(allP.map(x => x[k]), p[k], dir)} из ${allP.length}` : '';
  let h = `<div class="page-title"><h1>#${p.num} ${esc(p.name)}</h1><span class="muted">${teamLink(team)} · ${p.pos ? esc(p.pos) + ' · ' : ''}${p.age ? p.age + ' лет · ' : ''}${p.height ? p.height + ' см · ' : ''}${p.weight ? p.weight + ' кг' : ''}</span></div>`;
  h += '<div class="tiles">' + tile('Игр', `${p.g}`, `в старте ${p.starts} · ${mmss(p.mpg)} мин`) + tile('Очки', f1(p.ppg), rk('ppg')) + tile('Подборы', f1(p.rpg), rk('rpg')) + tile('Передачи', f1(p.apg), rk('apg')) +
    tile('TS%', pc(p.ts), rk('ts')) + tile('USG%', pc(p.usg), rk('usg')) + tile('EFF', f1(p.eff_pg), rk('eff_pg')) + tile('+/−', sgn0(p.pm), p.kpi != null ? `КПИ ${f2(p.kpi)}` : '') + '</div>';
  // лог игр
  const log = T.games.map(gno => { const g = D.games[gno]; const b = g.box[team]; const pl = b.players.find(x => x.num === p.num); if (!pl) return null; const o = g.box[b.opp]; return { ...pl, g, opp: b.opp, res: b.totals.pts > o.totals.pts ? 'В' : 'П', score: `${b.totals.pts}:${o.totals.pts}`, fga: pl.a2 + pl.a3, fgm: pl.m2 + pl.m3 }; }).filter(Boolean);
  const W = 520, H = 140, m = { l: 26, r: 10, t: 10, b: 24 }; const mx = Math.max(10, ...log.map(x => x.pts)) + 2; const bw = (W - m.l - m.r) / Math.max(log.length, 7);
  let ch = `<svg class="chart" viewBox="0 0 ${W} ${H}" style="max-width:640px"><g class="grid"><line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/><text x="${m.l - 4}" y="${m.t + 4}" text-anchor="end">${mx}</text><text x="${m.l - 4}" y="${H - m.b}" text-anchor="end">0</text></g>`;
  log.forEach((x, i) => { const hh = x.pts / mx * (H - m.t - m.b); ch += `<a href="#/game/${x.g.game}"><rect class="bar" x="${m.l + i * bw + 4}" width="${bw - 8}" y="${H - m.b - hh}" height="${hh}" fill="${x.res === 'В' ? 'var(--pos)' : 'var(--neg)'}" data-tip="${esc(x.opp)}: ${x.pts} очков, ${x.fgm}/${x.fga} с игры, ${mmss(x.min)} мин"/></a><text x="${m.l + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${x.g.day}</text>`; });
  ch += '</svg>';
  h += `<div class="card"><h2>По играм</h2>${ch}<div class="legend"><span><i style="background:var(--pos)"></i>победа</span><span><i style="background:var(--neg)"></i>поражение</span><span class="muted">очки по турам</span></div>` +
    table('plog_' + team + num, log, [
      { key: 'day', label: 'Тур', get: r => r.g.day, fmt: (v, r) => `${v}<span class="dim"> · ${dateRu(r.g.date)}</span>`, l: true },
      { key: 'opp', label: 'Соперник', l: true, fmt: (v, r) => `${teamLink(v)} <span class="${r.res === 'В' ? 'pos' : 'neg'}">${r.res} ${gameLink(r.g.game, r.score)}</span>` },
      { key: 'start', label: 'Старт', fmt: v => v ? '●' : '' }, { key: 'min', label: 'Мин', fmt: mmss },
      { key: 'pts', label: 'Очки', dir: 'hi', heat: true }, { key: 'fg', label: 'FG', get: r => r.fga ? r.fgm / r.fga : null, fmt: (v, r) => `${r.fgm}/${r.fga}` },
      { key: 'p3', label: '3 очк.', get: r => r.a3 ? r.m3 / r.a3 : null, fmt: (v, r) => `${r.m3}/${r.a3}` }, { key: 'ft', label: 'Штраф.', get: r => r.af ? r.mf / r.af : null, fmt: (v, r) => `${r.mf}/${r.af}` },
      { key: 'reb', label: 'Подб.', dir: 'hi', heat: true }, { key: 'ast', label: 'Пер.', dir: 'hi', heat: true }, { key: 'stl', label: 'Перехв.' }, { key: 'blk', label: 'Бл.' }, { key: 'tov', label: 'Пот.', dir: 'lo', heat: true }, { key: 'pf', label: 'Фолы' },
      { key: 'kpi', label: 'КПИ', fmt: f2 }, { key: 'pm', label: '+/−', fmt: sgn0, sign: true },
    ], { sort: 'day', asc: true, cls: 'compact' }) + '</div>';
  // карта бросков и протокольные данные
  h += '<div class="grid two" style="margin-top:1rem">';
  if (p.shots && p.shots.length) h += `<div class="card"><h2>Карта бросков</h2><p class="tiny">По протоколам (${T.adv.n_proto} игр), серым в доле — лига.</p>${shotChart(p.shots)}${zonesTable(p.zones, D.league.zones)}</div>`;
  else h += `<div class="card"><h2>Карта бросков</h2><div class="empty">Нет карт бросков: протоколы игр с этим игроком ещё не загружены</div></div>`;
  let ex = '<div class="card"><h2>Из протоколов</h2>';
  if ((p.ast_fgm + p.un_fgm) > 0 || p.on) {
    ex += '<div class="table-wrap"><table class="data compact"><tbody>';
    if ((p.ast_fgm + p.un_fgm) > 0) ex += `<tr><td class="l">Попаданий с передачи / сам создал</td><td>${p.ast_fgm} / ${p.un_fgm} <span class="dim">(${pc0(p.un_fgm / (p.ast_fgm + p.un_fgm))}% сам)</span></td></tr>`;
    ex += `<tr><td class="l">Очки после потерь соперника</td><td>${p.pot}</td></tr><tr><td class="l">Очки второго шанса</td><td>${p.scp}</td></tr>`;
    if (p.q_pts) ex += `<tr><td class="l">Очки по четвертям</td><td>${p.q_pts.slice(0, 4).join(' · ')}${p.q_pts[4] ? ' · ОТ ' + p.q_pts[4] : ''}</td></tr>`;
    ex += `<tr><td class="l">Клатч (посл. 5 мин, ≤5)</td><td>${p.clutch_pts} очк., броски ${p.clutch_fgm}/${p.clutch_fga}</td></tr>`;
    if (p.on) ex += `<tr><td class="l">На площадке / на скамейке</td><td>${p.on.pf}:${p.on.pa} (${sgn0(p.on.diff)}) / ${p.off.pf}:${p.off.pa} (${sgn0(p.off.diff)})</td></tr><tr><td class="l">On − Off (± на 10 очков)</td><td class="${p.on_off > 0 ? 'pos' : 'neg'}">${sgn(p.on_off)}</td></tr>`;
    ex += '</tbody></table></div>';
  } else ex += '<div class="empty">Протоколы с этим игроком ещё не загружены</div>';
  ex += '</div>';
  h += ex + '</div>';
  // рейтинг среди игроков своей позиции не считаем — амплуа заполнены не везде
  return h;
}

/* ---------------------------------------------------------------- сравнение двух команд */
function pageCompare(a, b) {
  const names = teamsArr().map(t => t.name).sort((x, y) => x.localeCompare(y, 'ru'));
  a = a && D.teams[a] ? a : (MY || names[0]); b = b && D.teams[b] ? b : (D.teams[a].remaining[0] || names.find(n => n !== a));
  const A = D.teams[a], B = D.teams[b], teams = teamsArr();
  const sel = (id, v) => `<select id="${id}">${names.map(n => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  let h = `<div class="page-title"><h1>Сравнение</h1><span class="muted">скаутинг: сильные и слабые стороны лицом к лицу</span></div>
    <div class="filters">${sel('cmp-a', a)} <span>против</span> ${sel('cmp-b', b)}</div>`;
  setTimeout(() => ['#cmp-a', '#cmp-b'].forEach(s => $(s).addEventListener('change', () => location.hash = `#/compare/${encodeURIComponent($('#cmp-a').value)}/${encodeURIComponent($('#cmp-b').value)}`)));
  const rk = (f, T, dir) => rankOf(teams.map(f), f(T), dir);
  const row = (label, f, fmt, dir, title) => {
    const va = f(A), vb = f(B); const better = dir ? (dir === 'hi' ? va > vb : va < vb) : null;
    return `<tr title="${esc(title || '')}"><td class="${better === true ? 'pos' : ''}"><b>${fmt(va)}</b>${dir ? ` <span class="rank">${rk(f, A, dir)}</span>` : ''}</td><td class="l" style="text-align:center;color:var(--text-secondary)">${label}</td><td class="l ${better === false ? 'pos' : ''}"><b>${fmt(vb)}</b>${dir ? ` <span class="rank">${rk(f, B, dir)}</span>` : ''}</td></tr>`;
  };
  const main = `<tr><td><b>${A.adv.w}-${A.adv.l}</b></td><td class="l" style="text-align:center;color:var(--text-secondary)">Победы-поражения</td><td class="l"><b>${B.adv.w}-${B.adv.l}</b></td></tr>` +
    row('Net за 100 владений', T => T.adv.net, sgn, 'hi') + row('SRS', T => T.adv.srs, sgn, 'hi') +
    row('Атака (ORtg)', T => T.adv.ortg, f1, 'hi') + row('Защита (DRtg)', T => T.adv.drtg, f1, 'lo') + row('Темп', T => T.adv.pace, f1, null) +
    row('Очки за игру', T => T.adv.pts, f1, 'hi') + row('Пропущено', T => T.adv.opp, f1, 'lo') +
    row('eFG% своя', T => T.adv.efg, pc, 'hi') + row('eFG% соперников', T => T.adv.o_efg, pc, 'lo') +
    row('Потери %', T => T.adv.tov_pct, pc, 'lo') + row('Потери соперников %', T => T.adv.o_tov_pct, pc, 'hi') +
    row('Подбор в нападении %', T => T.adv.oreb_pct, pc, 'hi') + row('Подбор в защите %', T => T.adv.dreb_pct, pc, 'hi') +
    row('Штрафные на бросок', T => T.adv.ftr, f2, 'hi') + row('Штрафные %', T => T.adv.ft_pct, pc, 'hi') +
    row('2 очк. %', T => T.adv.p2, pc, 'hi') + row('3 очк. %', T => T.adv.p3, pc, 'hi') + row('Доля трёхочковых', T => T.adv.p3rate, pc0, null) +
    row('Перехваты', T => T.adv.stl, f1, 'hi') + row('Блоки', T => T.adv.blk, f1, 'hi') + row('Фолы', T => T.adv.pf, f1, 'lo') +
    row('Средний возраст', T => mean(T.roster.map(x => x.age).filter(Boolean)), f1, null) + row('Средний рост', T => mean(T.roster.map(x => x.height).filter(Boolean)), f0, null);
  h += `<div class="grid two"><div class="card"><h2>${teamLink(a)} vs ${teamLink(b)}</h2><div class="table-wrap"><table class="data compact"><thead><tr><th>${esc(a)}</th><th class="l" style="text-align:center">показатель</th><th class="l">${esc(b)}</th></tr></thead><tbody>${main}</tbody></table></div><p class="tiny">Синим — кто лучше. Маленькая цифра — место в лиге.</p></div>`;
  // матчап: где преимущество
  const edges = [];
  const edge = (label, va, vb, dir, fmt) => { const d = dir === 'hi' ? va - vb : vb - va; edges.push({ label, d, who: d > 0 ? a : b, va: fmt(va), vb: fmt(vb) }); };
  edge('бросок (eFG%)', A.adv.efg, B.adv.efg, 'hi', pc); edge('защита по броску (eFG% соперников)', A.adv.o_efg, B.adv.o_efg, 'lo', pc);
  edge('контроль мяча (потери %)', A.adv.tov_pct, B.adv.tov_pct, 'lo', pc); edge('отбор мяча (потери соперников %)', A.adv.o_tov_pct, B.adv.o_tov_pct, 'hi', pc);
  edge('подбор в нападении', A.adv.oreb_pct, B.adv.oreb_pct, 'hi', pc); edge('подбор в защите', A.adv.dreb_pct, B.adv.dreb_pct, 'hi', pc);
  edge('штрафные (попадание)', A.adv.ft_pct, B.adv.ft_pct, 'hi', pc);
  const h2h = Object.values(D.games).filter(g => g.box[a] && g.box[b]);
  let mh = `<div class="card"><h2>Матчап</h2>`;
  if (h2h.length) mh += `<p><b>Уже играли:</b> ${h2h.map(g => `${gameLink(g.game, `${esc(g.home)} ${g.hs}:${g.as_} ${esc(g.away)}`)} (тур ${g.day})`).join('; ')}</p>`;
  mh += `<h3>Преимущество ${esc(a)}</h3><ul>` + edges.filter(e => e.who === a && Math.abs(e.d) >= 0.015).map(e => `<li>${e.label}: ${e.va} против ${e.vb}</li>`).join('') + '</ul>';
  mh += `<h3>Преимущество ${esc(b)}</h3><ul>` + edges.filter(e => e.who === b && Math.abs(e.d) >= 0.015).map(e => `<li>${e.label}: ${e.vb} против ${e.va}</li>`).join('') + '</ul>';
  mh += `<h3>Темп</h3><p class="tiny">${A.adv.pace > B.adv.pace + 3 ? `${esc(a)} играет быстрее (${f1(A.adv.pace)} против ${f1(B.adv.pace)} владений): ${esc(b)} выгодно замедлять игру.` : B.adv.pace > A.adv.pace + 3 ? `${esc(b)} играет быстрее (${f1(B.adv.pace)} против ${f1(A.adv.pace)} владений): ${esc(a)} выгодно замедлять игру.` : 'Темп похожий.'}</p>`;
  mh += `<h3>Заметки по ${esc(b)}</h3>${scoutNotes(B)}`;
  mh += `<h3>Заметки по ${esc(a)}</h3>${scoutNotes(A)}`;
  mh += '</div></div>';
  h += mh;
  // ключевые игроки
  const top = T => [...T.players].filter(p => p.g >= 2).sort((x, y) => y.eff_pg - x.eff_pg).slice(0, 6);
  const pc_ = T => `<div class="table-wrap"><table class="data compact"><thead><tr><th class="l">Игрок</th><th>Мин</th><th>Очки</th><th>Подб</th><th>Пер</th><th>TS%</th><th>USG%</th><th>EFF</th></tr></thead><tbody>${top(T).map(p => `<tr><td class="l">${playerLink(p, T.name)}</td><td>${mmss(p.mpg)}</td><td>${f1(p.ppg)}</td><td>${f1(p.rpg)}</td><td>${f1(p.apg)}</td><td>${pc(p.ts)}</td><td>${pc(p.usg)}</td><td>${f1(p.eff_pg)}</td></tr>`).join('')}</tbody></table></div>`;
  h += `<h2>Ключевые игроки</h2><div class="grid two"><div class="card"><h3>${teamLink(a)}</h3>${pc_(A)}</div><div class="card"><h3>${teamLink(b)}</h3>${pc_(B)}</div></div>`;
  // зоны
  if (A.adv.proto && B.adv.proto) {
    h += `<h2>Броски по зонам</h2><div class="grid two">
      <div class="card"><h3>Атака ${esc(a)} против защиты ${esc(b)}</h3>${zonesTable(A.adv.proto.zones, B.adv.proto.o_zones, { refName: 'Защита соперника' })}<p class="tiny">«Разн.» плюс — ${esc(a)} бросает из зоны лучше, чем ${esc(b)} обычно позволяет.</p></div>
      <div class="card"><h3>Атака ${esc(b)} против защиты ${esc(a)}</h3>${zonesTable(B.adv.proto.zones, A.adv.proto.o_zones, { refName: 'Защита соперника' })}</div></div>`;
  }
  return h;
}
