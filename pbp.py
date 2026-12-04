# -*- coding: utf-8 -*-
"""Разбор листа «История» протокола: события по времени -> производные показатели."""
import re, datetime

EV = {
    'попытка 2 очк.': 'fga2', 'попадание 2 очк.': 'fgm2',
    'попытка 3 очк.': 'fga3', 'попадание 3 очк.': 'fgm3',
    'попытка штраф. броска': 'fta', 'попадание штраф. броска': 'ftm',
    'подбор на своем щите': 'dreb', 'подбор на чужом щите': 'oreb',
    'результативная передача': 'ast', 'перехват': 'stl', 'блок-шот': 'blk',
    'потеря при передаче': 'tov', 'потеря техническая': 'tov',
    'фол': 'pf', 'фол соперника': 'fd',
    'выход на площадку': 'in', 'уход с площадки': 'out',
}
QLEN = 600

def parse(ws, home, away):
    """-> список событий [{q, t, team, player, ev, h, a}] (h/a — счёт после строки)."""
    events = []
    q = 0; h = a = 0
    for r in ws.iter_rows(values_only=True):
        r = list(r) + [None] * 4
        c0 = r[0]
        if isinstance(c0, str):
            m = re.match(r'(\d+) четверть', c0)
            if m: q = int(m.group(1)); continue
            if 'овертайм' in c0.lower() or 'доп' in c0.lower(): q += 1; continue
            continue
        if not isinstance(c0, datetime.time): continue
        t = c0.hour * 60 + c0.minute
        if r[2] and re.match(r'\d+\s*-\s*\d+', str(r[2])):
            h, a = [int(x) for x in re.findall(r'\d+', str(r[2]))][:2]
        row = []
        for cell, team in ((r[1], home), (r[3], away)):
            if not cell: continue
            for e in str(cell).split(';'):
                e = e.strip()
                if ':' not in e: continue
                player, ev = e.split(':', 1)
                code = EV.get(ev.strip())
                if code: row.append(dict(q=q, t=t, team=team, player=player.strip(), ev=code))
        for e in row: e.update(h=h, a=a)
        events.extend(row)
    return events

def derive(events, home, away):
    """Производные показатели по игре."""
    teams = {home: _blank(), away: _blank()}
    players = {}
    def P(team, name):
        return players.setdefault((team, name), dict(ast_fgm=0, un_fgm=0, clutch_pts=0, clutch_fga=0, clutch_fgm=0, q_pts=[0, 0, 0, 0, 0], pot=0, scp=0))
    other = {home: away, away: home}
    # владение: откуда пришёл мяч у каждой команды
    src = {home: 'other', away: 'other'}
    # «с передачи»: передача ищется к ближайшему незанятому попаданию той же команды в пределах 15 с
    for k, e in enumerate(events): e['idx'] = k
    assisted = set()
    for tm in (home, away):
        makes = [e for e in events if e['team'] == tm and e['ev'] in ('fgm2', 'fgm3')]
        for a_ev in [e for e in events if e['team'] == tm and e['ev'] == 'ast']:
            ta = _abs(a_ev['q'], a_ev['t'])
            cand = [m for m in makes if m['idx'] not in assisted and abs(_abs(m['q'], m['t']) - ta) <= 15]
            if cand:
                best = min(cand, key=lambda m: abs(_abs(m['q'], m['t']) - ta)); assisted.add(best['idx'])
    i = 0
    n = len(events)
    last_margin = 0
    clutch_game = False
    while i < n:
        j = i
        while j < n and events[j]['q'] == events[i]['q'] and events[j]['t'] == events[i]['t']: j += 1
        row = events[i:j]; i = j
        for e in row:
            tm, op = e['team'], other[e['team']]
            T = teams[tm]
            pre_margin = last_margin
            clutch = (e['q'] >= 4) and (e['q'] > 4 or e['t'] >= QLEN - 300) and abs(pre_margin) <= 5
            if clutch: clutch_game = True
            pts = 2 if e['ev'] == 'fgm2' else 3 if e['ev'] == 'fgm3' else 1 if e['ev'] == 'ftm' else 0
            if e['ev'] in ('fgm2', 'fgm3'):
                p = P(tm, e['player'])
                if e['idx'] in assisted: p['ast_fgm'] += 1; T['ast_fgm'] += 1
                else: p['un_fgm'] += 1; T['un_fgm'] += 1
            if pts:
                p = P(tm, e['player'])
                p['q_pts'][min(e['q'], 5) - 1] += pts
                T['q_pts'][min(e['q'], 5) - 1] += pts
                if src[tm] == 'tov': T['pot'] += pts; p['pot'] += pts
                if src[tm] == 'oreb': T['scp'] += pts; p['scp'] += pts
                if clutch: T['clutch_pts'] += pts; p['clutch_pts'] += pts; teams[op]['clutch_opp'] += pts
            # в протоколе «попытка» - это промах, «попадание» - отдельное событие
            if clutch and e['ev'] in ('fga2', 'fga3', 'fgm2', 'fgm3'):
                p = P(tm, e['player']); p['clutch_fga'] += 1; T['clutch_fga'] += 1
                if e['ev'] in ('fgm2', 'fgm3'): p['clutch_fgm'] += 1; T['clutch_fgm'] += 1
            # смена владения
            if e['ev'] in ('fgm2', 'fgm3'):
                src[tm] = 'other'; src[op] = 'score'
            elif e['ev'] == 'tov':
                src[op] = 'tov'; src[tm] = 'other'
            elif e['ev'] == 'stl':
                src[tm] = 'tov'
            elif e['ev'] == 'dreb':
                src[tm] = 'dreb'
            elif e['ev'] == 'oreb':
                src[tm] = 'oreb'
            elif e['ev'] == 'ftm':
                # последний штрафной забит -> мяч у соперника; упрощённо: после попадания штрафного владение не меняем,
                # т.к. не знаем, последний ли он. Источник очков сохраняем.
                pass
        last_margin = row[-1]['h'] - row[-1]['a']
        if row[-1]['team'] == away: last_margin = row[-1]['h'] - row[-1]['a']
    teams[home]['margin_q'] = [teams[home]['q_pts'][k] - teams[away]['q_pts'][k] for k in range(5)]
    teams[away]['margin_q'] = [-x for x in teams[home]['margin_q']]
    teams[home]['clutch_game'] = teams[away]['clutch_game'] = clutch_game
    # ход счёта с точки зрения каждой команды: максимум и минимум разницы, время лидерства
    lead_time = {home: 0, away: 0}
    prev_t = 0; prev_q = 1; margin = 0; prev_abs = None
    biggest = {home: 0, away: 0}
    for e in events:
        if e['ev'] in ('fgm2', 'fgm3', 'ftm'):
            abs_t = _abs(e['q'], e['t'])
            if prev_abs is not None:
                if margin > 0: lead_time[home] += abs_t - prev_abs
                elif margin < 0: lead_time[away] += abs_t - prev_abs
            margin = e['h'] - e['a']; prev_abs = abs_t
            biggest[home] = max(biggest[home], margin); biggest[away] = max(biggest[away], -margin)
    total = _abs(max(x['q'] for x in events) if events else 4, QLEN if (max(x['q'] for x in events) if events else 4) <= 4 else 300)
    if prev_abs is not None:
        if margin > 0: lead_time[home] += total - prev_abs
        elif margin < 0: lead_time[away] += total - prev_abs
    for tm in (home, away):
        teams[tm]['lead_share'] = lead_time[tm] / total if total else 0
        teams[tm]['biggest_lead'] = biggest[tm]
    return teams, {f"{k[0]}|{k[1]}": v for k, v in players.items()}

def _abs(q, t):
    return (q - 1) * QLEN + t if q <= 4 else 4 * QLEN + (q - 5) * 300 + t

def _blank():
    return dict(ast_fgm=0, un_fgm=0, pot=0, scp=0, clutch_pts=0, clutch_opp=0, clutch_fga=0, clutch_fgm=0, q_pts=[0, 0, 0, 0, 0])
