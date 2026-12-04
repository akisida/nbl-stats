#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Сборка docs/data.json из xlsx-выгрузок НБЛ.

Использование:
    python -X utf8 build.py            # обрабатывает все папки в raw/
    python -X utf8 build.py --my-team "VA-BANK"   # команда, которую подсвечивать по умолчанию

Каждая папка raw/Stat_<N>d_<YY-MM-DD>/ — выгрузка после игрового дня N.
Из самой свежей папки берутся файлы команд (накопительные), таблица, рейтинг и номинации.
Из всех папок берутся протоколы игр (Игра №…), чтобы не терять пятёрки и четверти прошлых дней.
"""
import sys, re, os, glob, json, argparse, datetime
import openpyxl
import shots, pbp
from collections import Counter

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'docs', 'data.json')
CONFIG = os.path.join(ROOT, 'config.json')

# ---------------------------------------------------------------- helpers
def ma(s):
    m = re.match(r'\s*(\d+)\s*/\s*(\d+)', str(s)); return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
def paren(s):
    m = re.match(r'\s*(\d+)\s*\((\d+)/(\d+)\)', str(s)); return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else (0, 0, 0)
def fouls(s):
    m = re.match(r'\s*(\d+)\s*\((\d+)/(\d+)/(\d+)\)\s*-\s*(\d+)', str(s)); return tuple(int(x) for x in m.groups()) if m else (0, 0, 0, 0, 0)
def mins(s):
    m = re.match(r'(\d+):(\d+)', str(s)); return round(int(m.group(1)) + int(m.group(2)) / 60, 2) if m else 0.0
def I(x):
    try: return int(x)
    except (TypeError, ValueError): return 0
def F(x):
    try: return float(str(x).replace(',', '.'))
    except (TypeError, ValueError): return None
def clean(s): return re.sub(r'\s+', ' ', str(s)).strip()
def norm_name(s): return re.sub(r'\s+', ' ', str(s)).strip().upper().replace('Ё', 'Е')
def pct_cell(s):
    """'36,2% (25/69)' -> (25, 69)"""
    m = re.search(r'\((\d+)/(\d+)\)', str(s)); return (int(m.group(1)), int(m.group(2))) if m else (0, 0)

def player_row(r):
    """Строка игрока из листов 'Общая сводная статистика' / 'Детальная статистика'."""
    m2, a2 = ma(r[5]); m3, a3 = ma(r[7]); mf, af = ma(r[9])
    reb, dreb, oreb = paren(r[11]); tov, tov_pass, tov_tech = paren(r[16]); fc = fouls(r[17])
    return dict(pts=I(r[3]), min=mins(r[4]), m2=m2, a2=a2, m3=m3, a3=a3, mf=mf, af=af,
                reb=reb, dreb=dreb, oreb=oreb, ast=I(r[12]), stl=I(r[13]), blk=I(r[14]), fd=I(r[15]),
                tov=tov, tov_pass=tov_pass, tov_tech=tov_tech, pf=fc[0], U=fc[1], T=fc[2], D=fc[3])

def split_name(cell):
    """'#12. КУДРЕВИЧ Артем' -> (12, 'КУДРЕВИЧ Артем')"""
    m = re.match(r'#(\d+)\.\s*(.*)', clean(cell))
    return (int(m.group(1)), m.group(2).strip()) if m else (None, clean(cell))

# ---------------------------------------------------------------- folders
def stat_folders():
    out = []
    for d in glob.glob(os.path.join(RAW, '*')):
        if not os.path.isdir(d): continue
        name = os.path.basename(d)
        m = re.match(r'Stat_(\d+)d_(\d\d)-(\d\d)-(\d\d)', name)
        if not m: continue
        # число перед d — номер дивизиона, а не тура; тур = порядковый номер папки по дате
        date = f"20{m.group(2)}-{m.group(3)}-{m.group(4)}"
        inner = os.path.join(d, name)
        folder = inner if os.path.isdir(inner) else d
        out.append(dict(div=int(m.group(1)), date=date, path=folder, name=name))
    out.sort(key=lambda x: x['date'])
    for i, f in enumerate(out): f['day'] = i + 1
    return out

SERVICE = ('Лучшие по номинациям', 'Положение команд', 'Рейтинг команд')

# ---------------------------------------------------------------- standings
def parse_standings(path):
    wb = openpyxl.load_workbook(os.path.join(path, 'Положение команд.xlsx'), data_only=True)
    groups = {}
    for ws in wb.worksheets:
        gname = ws.title.strip().replace('Группа ', '')
        rows, schedule, cur_date = [], [], None
        for r in ws.iter_rows(values_only=True):
            r = list(r)
            if isinstance(r[1], (int, float)) and r[2] and isinstance(r[3], (int, float)):
                gf, ga = [int(x) for x in re.findall(r'\d+', str(r[6]))][:2]
                rows.append(dict(place=int(r[1]), team=clean(r[2]), g=int(r[3]), w=int(r[4]), l=int(r[5]), gf=gf, ga=ga, pts=int(r[7])))
            elif isinstance(r[1], datetime.datetime):
                cur_date = r[1].date().isoformat()
            elif r[1] and ' - ' in str(r[1]) and re.search(r'\d+:\d+ \(', str(r[1])):
                m = re.match(r'(.+?) - (.+?) (\d+):(\d+) \((\d+:\d+), (.+)\)', str(r[1]))
                if m: schedule.append(dict(date=cur_date, home=m.group(1).strip(), away=m.group(2).strip(), hs=int(m.group(3)), as_=int(m.group(4)), time=m.group(5), venue=m.group(6)))
        groups[gname] = dict(table=rows, schedule=schedule)
    return groups

# ---------------------------------------------------------------- team files
def parse_team(path):
    name = os.path.basename(path)[:-5]
    wb = openpyxl.load_workbook(path, data_only=True)
    team = dict(name=name, roster=[], players=[], games={}, info={})
    # --- О команде: состав (номер, амплуа, ФИО, возраст, рост, вес)
    ws = wb['О команде']
    for r in ws.iter_rows(values_only=True):
        r = list(r)
        if isinstance(r[17], (int, float)) and r[19] and isinstance(r[30], (int, float)):
            team['roster'].append(dict(num=int(r[17]), pos=clean(r[18]) if r[18] else '', fio=clean(r[19]), age=I(r[30]), height=I(r[32]), weight=I(r[34])))
        if r[0] and str(r[0]).startswith('3.Дивизион'): team['info']['division'] = clean(r[7])
        if r[0] and str(r[0]).startswith('1.Сезон'): team['info']['season'] = clean(r[7])
    # --- Общая сводная статистика: сезонные суммы по игрокам
    ws = wb['Общая сводная статистика']
    for r in ws.iter_rows(values_only=True):
        r = list(r)
        c = clean(r[1]) if r[1] is not None else ''
        if c.lower() == 'итого': break
        if c.startswith('#') and isinstance(r[2], (int, float)):
            num, pname = split_name(c)
            d = player_row(r); d.update(num=num, name=pname, g=I(r[2]))
            team['players'].append(d)
    # --- Детальная статистика: боксскор по каждой игре
    ws = wb['Детальная статистика']
    cur = None
    for r in ws.iter_rows(values_only=True):
        r = list(r)
        c = clean(r[1]) if r[1] is not None else ''
        m = re.match(r'Игра№?\s*(\d+),\s*(.*?),\s*(.+?) - (.+?) (\d+):(\d+),\s*(\d+\.\d+\.\d+)\s+(\d+:\d+),\s*(.+)', c)
        if m:
            gno = int(m.group(1))
            d, mth, y = m.group(7).split('.')
            cur = dict(game=gno, stage=m.group(2), home=m.group(3).strip(), away=m.group(4).strip(), hs=int(m.group(5)), as_=int(m.group(6)),
                       date=f"{y}-{int(mth):02d}-{int(d):02d}", time=m.group(8), venue=m.group(9).strip(), players=[])
            team['games'][gno] = cur
            continue
        if cur is not None and c.startswith('#') and isinstance(r[3], (int, float)):
            num, pname = split_name(c)
            d = player_row(r); d.update(num=num, name=pname, start=(r[2] == '*'), kpi=F(r[18]), pm=I(r[19]) if len(r) > 19 else None)
            cur['players'].append(d)
    return team

# ---------------------------------------------------------------- nominations
def parse_nominations(path):
    f = os.path.join(path, 'Лучшие по номинациям.xlsx')
    if not os.path.exists(f): return {}
    wb = openpyxl.load_workbook(f, data_only=True)
    out = {}
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        if ws.title == 'MVP':
            items = []
            for r in rows[2:]:
                if r[0] and '/' in str(r[0]):
                    m = re.match(r'(.+?)\s*/№?(\d+)?,?\s*(.+?)/', str(r[0]))
                    items.append(dict(player=m.group(1).strip() if m else clean(r[0]), team=m.group(3).strip() if m else '', g=I(r[1]),
                                      pts=F(r[2]), fg=clean(r[3]), reb=F(r[4]), ast=F(r[5]), stl=F(r[6]), blk=F(r[7]), min=clean(r[8])))
            out['MVP'] = dict(title='Претенденты на MVP', season=items, day=[])
            continue
        title = clean(rows[0][0]) if rows and rows[0][0] else ws.title
        season, day = [], []
        for r in rows[3:]:
            r = list(r) + [None] * 11
            if r[1] and '/' in str(r[1]):
                m = re.match(r'(.+?)\s*/№(\d+),\s*(.+?)/', str(r[1]))
                season.append(dict(rank=I(r[0]), player=m.group(1).strip() if m else clean(r[1]), num=int(m.group(2)) if m else None,
                                   team=m.group(3).strip() if m else '', games=clean(r[2]), avg_min=clean(r[3]), total=clean(r[4]), value=clean(r[5])))
            if r[8] and '/' in str(r[8]):
                m = re.match(r'(.+?)\s*/(.+?)/', str(r[8]))
                day.append(dict(rank=I(r[7]), player=m.group(1).strip() if m else clean(r[8]), team=m.group(2).strip() if m else '', min=clean(r[9]), value=clean(r[10])))
        out[ws.title] = dict(title=title, season=season, day=day)
    return out

# ---------------------------------------------------------------- game files (протоколы)
def parse_game_file(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    g = {}
    ws = wb['Игра']
    rows = [list(r) + [None] * 9 for r in ws.iter_rows(values_only=True)]
    hdr = next(r for r in rows if r[0] == '№ игры')
    i0 = rows.index(hdr)
    g['game'] = I(hdr[1]); g['home'] = clean(hdr[3]); g['away'] = clean(hdr[5])
    g['hs'] = I(rows[i0 + 1][3]); g['as_'] = I(rows[i0 + 1][5])
    quarters, extra, stats = [], {}, {}
    for r in rows[i0 + 2:]:
        if r[4] in (1, 2, 3, 4) or (r[4] == 'доп' and (I(r[3]) or I(r[5]))):
            quarters.append(dict(q=str(r[4]), h=I(r[3]), a=I(r[5])))
        elif isinstance(r[4], str) and r[4] not in ('доп',):
            stats[clean(r[4])] = (r[3], r[5])
        if r[7]: extra[clean(r[7])] = clean(r[8]) if r[8] is not None else ''
    g['quarters'] = quarters
    g['extra'] = extra
    g['bench_pts'] = dict(h=I(stats.get('Очки запасных', (0, 0))[0]), a=I(stats.get('Очки запасных', (0, 0))[1]))
    # --- Эффективность: пятёрки
    lineups = {}
    if 'Эффективность' in wb.sheetnames:
        cur = None
        for r in wb['Эффективность'].iter_rows(values_only=True):
            r = list(r)
            if r[1] and r[2] is None and r[6] is None and clean(r[1]) in (g['home'], g['away']):
                cur = clean(r[1]); lineups[cur] = []; continue
            if cur and r[6] and re.match(r'\d+\s*-\s*\d+', str(r[6])) and r[1] and clean(r[1]) != 'Игрок 1':
                pf, pa = [int(x) for x in re.findall(r'\d+', str(r[6]))][:2]
                lineups[cur].append(dict(players=[clean(x) for x in r[1:6] if x], pf=pf, pa=pa, diff=pf - pa))
    g['lineups'] = lineups
    # --- История: ход счёта
    flow = []
    if 'История' in wb.sheetnames:
        q = 0
        for r in wb['История'].iter_rows(values_only=True):
            r = list(r)
            c0 = clean(r[0]) if r[0] is not None else ''
            m = re.match(r'(\d+) четверть', c0)
            if m: q = int(m.group(1)); continue
            if 'овертайм' in c0.lower() or 'доп' in c0.lower(): q += 1; continue
            if r[2] and re.match(r'\d+\s*-\s*\d+', str(r[2])):
                t = r[0]
                sec = (t.hour * 60 + t.minute) if isinstance(t, datetime.time) else 0
                h, a = [int(x) for x in re.findall(r'\d+', str(r[2]))][:2]
                flow.append([q, sec, h, a])
    g['flow'] = flow
    # --- карты бросков
    try:
        sh = shots.parse_sheets(wb)
        g['shots'] = {}
        for (team, num), v in sh['players'].items():
            g['shots'].setdefault(team, {})[str(num)] = v['shots']
        g['team_shots'] = sh['team']
    except Exception as e:
        print('  ! карты бросков', os.path.basename(path), e); g['shots'] = {}; g['team_shots'] = {}
    # --- история игры
    try:
        ev = pbp.parse(wb['История'], g['home'], g['away'])
        g['pbp_teams'], g['pbp_players'] = pbp.derive(ev, g['home'], g['away'])
    except Exception as e:
        print('  ! история', os.path.basename(path), e); g['pbp_teams'] = {}; g['pbp_players'] = {}
    return g

# ---------------------------------------------------------------- advanced metrics
def team_totals(players):
    keys = ['pts', 'm2', 'a2', 'm3', 'a3', 'mf', 'af', 'reb', 'dreb', 'oreb', 'ast', 'stl', 'blk', 'fd', 'tov', 'tov_pass', 'tov_tech', 'pf', 'U', 'T', 'D']
    t = {k: sum(p.get(k, 0) for p in players) for k in keys}
    t['fga'] = t['a2'] + t['a3']; t['fgm'] = t['m2'] + t['m3']
    t['poss'] = t['fga'] - t['oreb'] + t['tov'] + 0.44 * t['af']
    return t

def advanced(me, op, games):
    """me/op — суммарные тоталы команды и соперников за games игр."""
    P = (me['poss'] + op['poss']) / 2 or 1
    d = dict(
        g=games, pts=me['pts'] / games, opp=op['pts'] / games, diff=(me['pts'] - op['pts']) / games,
        pace=P / games, ortg=100 * me['pts'] / P, drtg=100 * op['pts'] / P,
        efg=(me['fgm'] + 0.5 * me['m3']) / (me['fga'] or 1), o_efg=(op['fgm'] + 0.5 * op['m3']) / (op['fga'] or 1),
        ts=me['pts'] / (2 * (me['fga'] + 0.44 * me['af']) or 1),
        tov_pct=me['tov'] / P, o_tov_pct=op['tov'] / P,
        oreb_pct=me['oreb'] / ((me['oreb'] + op['dreb']) or 1), dreb_pct=me['dreb'] / ((me['dreb'] + op['oreb']) or 1),
        ftr=me['af'] / (me['fga'] or 1), o_ftr=op['af'] / (op['fga'] or 1), ft_pct=me['mf'] / (me['af'] or 1),
        p3rate=me['a3'] / (me['fga'] or 1), p3=me['m3'] / (me['a3'] or 1), p2=me['m2'] / (me['a2'] or 1), fg=me['fgm'] / (me['fga'] or 1),
        o_p3=op['m3'] / (op['a3'] or 1), o_p2=op['m2'] / (op['a2'] or 1), o_ft_pct=op['mf'] / (op['af'] or 1),
        ast_fgm=me['ast'] / (me['fgm'] or 1), ast=me['ast'] / games, stl=me['stl'] / games, blk=me['blk'] / games, tov=me['tov'] / games,
        reb=me['reb'] / games, oreb=me['oreb'] / games, dreb=me['dreb'] / games, pf=me['pf'] / games, fd=me['fd'] / games, fta=me['af'] / games, o_fta=op['af'] / games,
        o_stl=op['stl'] / games, o_blk=op['blk'] / games, o_ast=op['ast'] / games, o_reb=op['reb'] / games,
    )
    d['net'] = d['ortg'] - d['drtg']
    d['pyth'] = me['pts'] ** 10 / ((me['pts'] ** 10 + op['pts'] ** 10) or 1)
    return d

def player_adv(p, team_tot, team_min):
    fga = p['a2'] + p['a3']; fgm = p['m2'] + p['m3']; g = p['g'] or 1
    tsa = fga + 0.44 * p['af']
    team_tsa = team_tot['fga'] + 0.44 * team_tot['af'] + team_tot['tov']
    usg = ((fga + 0.44 * p['af'] + p['tov']) * (team_min / 5) / (p['min'] * team_tsa)) if p['min'] > 0 and team_tsa else 0
    eff = p['pts'] + p['reb'] + p['ast'] + p['stl'] + p['blk'] - p['tov'] - (fga - fgm) - (p['af'] - p['mf'])
    return dict(fga=fga, fgm=fgm, fg=fgm / fga if fga else None, efg=(fgm + 0.5 * p['m3']) / fga if fga else None,
                ts=p['pts'] / (2 * tsa) if tsa else None, usg=usg, eff=eff, eff_pg=eff / g,
                ppg=p['pts'] / g, rpg=p['reb'] / g, apg=p['ast'] / g, spg=p['stl'] / g, bpg=p['blk'] / g, tpg=p['tov'] / g, mpg=p['min'] / g,
                p3rate=p['a3'] / fga if fga else None, ast_to=p['ast'] / p['tov'] if p['tov'] else None,
                pts_share=p['pts'] / (team_tot['pts'] or 1), per36=36 * eff / p['min'] if p['min'] >= 10 else None)

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--my-team', default=None, help='команда, подсвечиваемая на сайте по умолчанию')
    args = ap.parse_args()
    cfg = json.load(open(CONFIG, encoding='utf-8')) if os.path.exists(CONFIG) else {}
    if args.my_team: cfg['my_team'] = args.my_team
    json.dump(cfg, open(CONFIG, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    folders = stat_folders()
    if not folders: sys.exit('В raw/ нет папок вида Stat_4d_26-11-14')
    latest = folders[-1]
    print(f"Папок: {len(folders)}, свежая: {latest['name']} (тур {latest['day']}, {latest['date']})")

    standings = parse_standings(latest['path'])
    group_of = {row['team']: g for g, v in standings.items() for row in v['table']}

    teams = {}
    for f in sorted(glob.glob(os.path.join(latest['path'], '*.xlsx'))):
        b = os.path.basename(f)[:-5]
        if b.startswith('Игра') or b in SERVICE: continue
        t = parse_team(f); teams[t['name']] = t
        print(f"  команда {t['name']}: {len(t['players'])} игроков, {len(t['games'])} игр")

    # протоколы из всех папок
    protocols = {}
    for fd in folders:
        for f in sorted(glob.glob(os.path.join(fd['path'], 'Игра*.xlsx'))):
            try:
                g = parse_game_file(f); g['day'] = fd['day']; protocols[g['game']] = g
            except Exception as e:
                print('  ! протокол', os.path.basename(f), e)
    print(f"Протоколов игр: {len(protocols)}")

    # игры: собираем боксскоры обеих команд
    games = {}
    for tname, t in teams.items():
        for gno, g in t['games'].items():
            G = games.setdefault(gno, dict(game=gno, day=None, stage=g['stage'], date=g['date'], time=g['time'], venue=g['venue'],
                                           home=g['home'], away=g['away'], hs=g['hs'], as_=g['as_'], group=group_of.get(g['home']), box={}))
            tot = team_totals(g['players'])
            G['box'][tname] = dict(players=g['players'], totals=tot)
    for gno, G in games.items():
        if gno in protocols:
            p = protocols[gno]
            G.update(day=p['day'], quarters=p['quarters'], lineups=p['lineups'], flow=p['flow'], extra=p['extra'], bench_pts=p['bench_pts'],
                     shots=p['shots'], team_shots=p['team_shots'], pbp=p['pbp_teams'], pbp_players=p['pbp_players'])
            # очки по зонам из карт бросков
            for tname, sh in p['shots'].items():
                if tname in G['box']:
                    zs = shots.summarize([x for v in sh.values() for x in v])
                    G['box'][tname]['zones'] = zs
                    G['box'][tname]['paint_pts'] = 2 * (zs['rim'][0] + zs['paint'][0])
        for tname, b in G['box'].items():
            opp = [x for x in G['box'] if x != tname]
            if opp:
                o = G['box'][opp[0]]['totals']
                b['adv'] = advanced(b['totals'], o, 1)
                b['opp'] = opp[0]
    # день по дате, если протокола нет: порядковый номер уникальных дат (выходные = один тур)
    dates = sorted({G['date'] for G in games.values()})
    weekends = []
    for d in dates:
        dt = datetime.date.fromisoformat(d)
        if weekends and (dt - datetime.date.fromisoformat(weekends[-1][-1])).days <= 1: weekends[-1].append(d)
        else: weekends.append([d])
    day_of_date = {d: i + 1 for i, w in enumerate(weekends) for d in w}
    for G in games.values():
        if G['day'] is None: G['day'] = day_of_date[G['date']]

    # командные продвинутые показатели
    team_out = {}
    net = {}
    for tname, t in teams.items():
        my_games = [G for G in games.values() if tname in G['box'] and len(G['box']) == 2]
        me = team_totals([p for G in my_games for p in G['box'][tname]['players']])
        op = team_totals([p for G in my_games for p in G['box'][G['box'][tname]['opp']]['players']])
        adv = advanced(me, op, len(my_games) or 1)
        margins = [G['box'][tname]['totals']['pts'] - G['box'][G['box'][tname]['opp']]['totals']['pts'] for G in sorted(my_games, key=lambda x: x['game'])]
        adv['margins'] = margins
        adv['sd'] = (sum((m - adv['diff']) ** 2 for m in margins) / len(margins)) ** 0.5 if margins else 0
        adv['w'] = sum(1 for m in margins if m > 0); adv['l'] = sum(1 for m in margins if m < 0)
        adv['close_w'] = sum(1 for m in margins if 0 < m <= 5); adv['close_l'] = sum(1 for m in margins if -5 <= m < 0)
        net[tname] = adv['net']
        team_min = sum(p['min'] for p in t['players'])
        players = []
        for p in t['players']:
            q = dict(p); q.update(player_adv(p, me, team_min)); q['team'] = tname
            # +/- и КПИ по играм
            pms = [pl['pm'] for G in my_games for pl in G['box'][tname]['players'] if pl['num'] == p['num'] and pl['pm'] is not None]
            kpis = [pl['kpi'] for G in my_games for pl in G['box'][tname]['players'] if pl['num'] == p['num'] and pl['kpi'] is not None]
            starts = sum(1 for G in my_games for pl in G['box'][tname]['players'] if pl['num'] == p['num'] and pl['start'])
            q['pm'] = sum(pms) if pms else None; q['kpi'] = sum(kpis) / len(kpis) if kpis else None; q['starts'] = starts
            # --- из протоколов: броски по зонам, с передачи, клатч, on/off
            key_up = norm_name(p['name'])
            sh_all = []; pp = dict(ast_fgm=0, un_fgm=0, clutch_pts=0, clutch_fga=0, clutch_fgm=0, pot=0, scp=0, q_pts=[0]*5); on_pf = on_pa = 0; on_games = 0; tot_pf = tot_pa = 0
            for G in my_games:
                if 'shots' in G and tname in G['shots'] and str(p['num']) in G['shots'][tname]:
                    sh_all.extend(G['shots'][tname][str(p['num'])])
                if 'pbp_players' in G:
                    for k, v in G['pbp_players'].items():
                        t_, n_ = k.split('|', 1)
                        if t_ == tname and norm_name(n_) == key_up:
                            for kk in ('ast_fgm', 'un_fgm', 'clutch_pts', 'clutch_fga', 'clutch_fgm', 'pot', 'scp'): pp[kk] += v[kk]
                            pp['q_pts'] = [a + b for a, b in zip(pp['q_pts'], v['q_pts'])]
                if 'lineups' in G and tname in G['lineups']:
                    on_games += 1
                    for lu in G['lineups'][tname]:
                        tot_pf += lu['pf']; tot_pa += lu['pa']
                        if any(norm_name(x) == key_up for x in lu['players']): on_pf += lu['pf']; on_pa += lu['pa']
            q['shots'] = sh_all; q['zones'] = shots.summarize(sh_all) if sh_all else None
            q.update(pp)
            if on_games:
                q['on'] = dict(pf=on_pf, pa=on_pa, diff=on_pf - on_pa, games=on_games)
                q['off'] = dict(pf=tot_pf - on_pf, pa=tot_pa - on_pa, diff=(tot_pf - on_pf) - (tot_pa - on_pa))
                q['on_off'] = (on_pf - on_pa) / max(on_pf + on_pa, 1) * 10 - ((tot_pf - on_pf) - (tot_pa - on_pa)) / max((tot_pf - on_pf) + (tot_pa - on_pa), 1) * 10
            players.append(q)
        roster = {r['num']: r for r in t['roster']}
        for q in players:
            r = roster.get(q['num'])
            if r: q.update(fio=r['fio'], pos=r['pos'], age=r['age'], height=r['height'], weight=r['weight'])
        # --- стартовая пятёрка, источники очков, форма
        starts_c = Counter()
        for G in my_games:
            st = tuple(sorted(pl['name'] for pl in G['box'][tname]['players'] if pl['start']))
            if len(st) == 5: starts_c[st] += 1
        adv['starting_five'] = [dict(players=list(k), n=v) for k, v in starts_c.most_common(3)]
        adv['src'] = dict(p2=2 * me['m2'] / (me['pts'] or 1), p3=3 * me['m3'] / (me['pts'] or 1), ft=me['mf'] / (me['pts'] or 1))
        adv['o_src'] = dict(p2=2 * op['m2'] / (op['pts'] or 1), p3=3 * op['m3'] / (op['pts'] or 1), ft=op['mf'] / (op['pts'] or 1))
        srt = sorted(my_games, key=lambda x: x['game'])
        adv['form'] = [G['box'][tname]['adv']['net'] for G in srt]
        # --- из протоколов
        proto = [G for G in srt if 'pbp' in G and tname in G['pbp']]
        adv['n_proto'] = len(proto)
        if proto:
            P_ = dict(pot=0, scp=0, o_pot=0, o_scp=0, ast_fgm=0, un_fgm=0, clutch_g=0, clutch_w=0, clutch_pts=0, clutch_opp=0, bench=0, o_bench=0, paint=0, o_paint=0, lead=0, mq=[0]*5)
            zf = {k: [0, 0] for k in shots.ZONES}; za = {k: [0, 0] for k in shots.ZONES}
            for G in proto:
                o = G['box'][tname]['opp']; a_ = G['pbp'][tname]; b_ = G['pbp'][o]
                P_['pot'] += a_['pot']; P_['scp'] += a_['scp']; P_['o_pot'] += b_['pot']; P_['o_scp'] += b_['scp']
                P_['ast_fgm'] += a_['ast_fgm']; P_['un_fgm'] += a_['un_fgm']; P_['lead'] += a_['lead_share']
                P_['mq'] = [x + y for x, y in zip(P_['mq'], a_['margin_q'])]
                if a_['clutch_game']:
                    P_['clutch_g'] += 1; P_['clutch_w'] += G['box'][tname]['totals']['pts'] > G['box'][o]['totals']['pts']
                    P_['clutch_pts'] += a_['clutch_pts']; P_['clutch_opp'] += a_['clutch_opp']
                bp = G.get('bench_pts') or {}
                P_['bench'] += bp.get('h' if G['home'] == tname else 'a', 0); P_['o_bench'] += bp.get('h' if G['home'] == o else 'a', 0)
                P_['paint'] += G['box'][tname].get('paint_pts', 0); P_['o_paint'] += G['box'][o].get('paint_pts', 0)
                for k in shots.ZONES:
                    if 'zones' in G['box'][tname]: zf[k][0] += G['box'][tname]['zones'][k][0]; zf[k][1] += G['box'][tname]['zones'][k][1]
                    if 'zones' in G['box'][o]: za[k][0] += G['box'][o]['zones'][k][0]; za[k][1] += G['box'][o]['zones'][k][1]
            n_ = len(proto)
            adv['proto'] = dict(pot=P_['pot'] / n_, scp=P_['scp'] / n_, o_pot=P_['o_pot'] / n_, o_scp=P_['o_scp'] / n_,
                                ast_share=P_['ast_fgm'] / max(P_['ast_fgm'] + P_['un_fgm'], 1), clutch_g=P_['clutch_g'], clutch_w=P_['clutch_w'],
                                clutch_pts=P_['clutch_pts'], clutch_opp=P_['clutch_opp'], bench=P_['bench'] / n_, o_bench=P_['o_bench'] / n_,
                                paint=P_['paint'] / n_, o_paint=P_['o_paint'] / n_, lead_share=P_['lead'] / n_, margin_q=[x / n_ for x in P_['mq']],
                                zones=zf, o_zones=za)
        team_out[tname] = dict(name=tname, group=group_of.get(tname), info=t['info'], roster=t['roster'], players=players, adv=adv, totals=me, opp_totals=op,
                               games=[G['game'] for G in srt])
    # сила календаря и оставшиеся соперники
    for tname, T in team_out.items():
        opps = [games[g]['box'][tname]['opp'] for g in T['games']]
        T['adv']['sos'] = sum(net[o] for o in opps) / len(opps) if opps else 0
        grp = [x for x, g in group_of.items() if g == T['group'] and x != tname]
        T['remaining'] = [o for o in grp if o not in opps]
    # SRS: разница с поправкой на силу соперников (итерации)
    srs = {t: T['adv']['diff'] for t, T in team_out.items()}
    for _ in range(50):
        new = {}
        for t, T in team_out.items():
            opps = [games[g]['box'][t]['opp'] for g in T['games']]
            new[t] = T['adv']['diff'] + (sum(srs[o] for o in opps) / len(opps) if opps else 0)
        m_ = sum(new.values()) / len(new); srs = {t: v - m_ for t, v in new.items()}
    order = sorted(team_out, key=lambda t: -net[t]); top = set(order[:len(order) // 2])
    for t, T in team_out.items():
        T['adv']['srs'] = srs[t]
        gs_top = [g for g in T['games'] if games[g]['box'][t]['opp'] in top]; gs_bot = [g for g in T['games'] if games[g]['box'][t]['opp'] not in top]
        T['adv']['vs_top'] = dict(g=len(gs_top), w=sum(1 for g in gs_top if games[g]['box'][t]['totals']['pts'] > games[g]['box'][games[g]['box'][t]['opp']]['totals']['pts']),
                                  net=sum(games[g]['box'][t]['adv']['net'] for g in gs_top) / len(gs_top) if gs_top else None)
        T['adv']['vs_bot'] = dict(g=len(gs_bot), w=sum(1 for g in gs_bot if games[g]['box'][t]['totals']['pts'] > games[g]['box'][games[g]['box'][t]['opp']]['totals']['pts']),
                                  net=sum(games[g]['box'][t]['adv']['net'] for g in gs_bot) / len(gs_bot) if gs_bot else None)

    # лиговые средние
    all_me = team_totals([p for T in team_out.values() for p in T['players']])
    n_games = len([G for G in games.values() if len(G['box']) == 2])
    league = advanced(all_me, all_me, n_games * 2)
    lz = {k: [0, 0] for k in shots.ZONES}
    for T in team_out.values():
        if 'proto' in T['adv']:
            for k in shots.ZONES: lz[k][0] += T['adv']['proto']['zones'][k][0]; lz[k][1] += T['adv']['proto']['zones'][k][1]
    league['zones'] = lz
    league['zone_names'] = shots.ZONE_RU
    league['players_eff_pg'] = sorted([q['eff_pg'] for T in team_out.values() for q in T['players'] if q['g'] >= 2], reverse=True)

    noms = parse_nominations(latest['path'])

    data = dict(
        meta=dict(built=datetime.datetime.now().isoformat(timespec='seconds'), day=latest['day'], date=latest['date'],
                  season=next((T['info'].get('season') for T in team_out.values() if T['info'].get('season')), ''),
                  division=next((T['info'].get('division') for T in team_out.values() if T['info'].get('division')), ''),
                  my_team=cfg.get('my_team'), folders=[f['name'] for f in folders], games=n_games),
        groups={g: dict(table=v['table'], schedule=v['schedule']) for g, v in standings.items()},
        teams=team_out,
        games={str(k): v for k, v in sorted(games.items())},
        league=league,
        nominations=noms,
    )
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"OK -> {OUT} ({os.path.getsize(OUT) // 1024} KB), игр {n_games}, команд {len(team_out)}")

if __name__ == '__main__':
    main()
