# -*- coding: utf-8 -*-
"""Разбор карт бросков из протоколов (картинки с точками: зелёные — попадания, красные — промахи)."""
import io, re, math
import numpy as np
from PIL import Image

W, H = 542, 300           # размер картинки площадки
BASKET_L = (17.0, 150.0)  # центр кольца слева
PX_M = 20.5               # пикселей в метре (ширина площадки 15 м ≈ 300 px, ключ 4.9 м ≈ 100 px)
DOT_PX = 60               # площадь одной точки (с запасом на перекрытия)

def _blobs(mask):
    H_, W_ = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if seen[y0, x0]: continue
        stack = [(y0, x0)]; seen[y0, x0] = True; pts = []
        while stack:
            cy, cx = stack.pop(); pts.append((cy, cx))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < H_ and 0 <= nx < W_ and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True; stack.append((ny, nx))
        n = len(pts)
        k = max(1, round(n / DOT_PX))
        out.append((sum(p[1] for p in pts) / n, sum(p[0] for p in pts) / n, k))
    return out

def parse_image(data):
    """-> список бросков [made, x, y] в координатах левой половины (кольцо в BASKET_L)."""
    im = np.array(Image.open(io.BytesIO(data)).convert('RGB')).astype(int)
    if im.shape[1] != W or im.shape[0] != H:
        # масштабируем к стандартному размеру
        pil = Image.open(io.BytesIO(data)).convert('RGB').resize((W, H)); im = np.array(pil).astype(int)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    red = (r > 180) & (g < 90) & (b < 90)
    green = (g > 90) & (r < 90) & (b < 90)
    shots = []
    for mask, made in ((red, 0), (green, 1)):
        for x, y, k in _blobs(mask):
            if x > W / 2: x = W - x   # зеркалим правую корзину в левую
            for _ in range(k): shots.append([made, round(x, 1), round(y, 1)])
    return shots

def zone(x, y):
    """Зона броска: rim / paint / mid / corner3 / arc3."""
    dx, dy = x - BASKET_L[0], y - BASKET_L[1]
    d = math.hypot(dx, dy) / PX_M  # метров
    if y <= 30 or y >= 270:
        return 'corner3' if x < 150 else 'arc3'
    if d >= 6.6: return 'arc3'
    if d <= 1.6: return 'rim'
    if x <= 112 and 98 <= y <= 202: return 'paint'
    return 'mid'

ZONES = ['rim', 'paint', 'mid', 'corner3', 'arc3']
ZONE_RU = {'rim': 'У кольца', 'paint': 'Краска', 'mid': 'Средняя', 'corner3': 'Угловая трёшка', 'arc3': 'Трёшка с дуги'}

def summarize(shots):
    z = {k: [0, 0] for k in ZONES}
    for made, x, y in shots:
        k = zone(x, y); z[k][0] += made; z[k][1] += 1
    return z

def parse_sheets(wb):
    """Из книги протокола: {'team': {name: {'h1': shots, 'h2': shots}}, 'players': {(num, name, team): shots}}"""
    out = dict(team={}, players={})
    if 'Карта общая' in wb.sheetnames:
        ws = wb['Карта общая']
        labels = {}
        for i, row in enumerate(ws.iter_rows(values_only=True), start=1):
            for j, c in enumerate(row, start=1):
                if c and 'Карта бросков' in str(c):
                    m = re.match(r'Карта бросков команды (.+?) \((.+?)\)', str(c))
                    if m: labels[(i, j)] = (m.group(1).strip(), 'h1' if 'I-II' in m.group(2) else 'h2')
        for im in ws._images:
            a = im.anchor._from; r, c = a.row + 1, a.col + 1
            best = min(labels, key=lambda rc: (abs(rc[0] - r) + (0 if abs(rc[1] - c) <= 2 else 100)), default=None)
            if best is None: continue
            team, half = labels[best]
            out['team'].setdefault(team, {})[half] = parse_image(im._data())
    if 'Карта индивидуальная' in wb.sheetnames:
        ws = wb['Карта индивидуальная']
        labels = []
        for i, row in enumerate(ws.iter_rows(values_only=True), start=1):
            c = next((x for x in row if x and str(x).startswith('#')), None)
            if c:
                m = re.match(r'#(\d+)\.\s*(.+?)\s*/(.+?)/', str(c))
                if m: labels.append((i, int(m.group(1)), m.group(2).strip(), m.group(3).strip()))
        for im in ws._images:
            r = im.anchor._from.row + 1
            prev = [l for l in labels if l[0] <= r]
            if not prev: continue
            _, num, name, team = prev[-1]
            out['players'][(team, num)] = dict(name=name, shots=parse_image(im._data()))
    return out
