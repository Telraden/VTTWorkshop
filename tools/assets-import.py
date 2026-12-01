# Импорт листов картинок из design/tex/source в app/assets (мебель, эффекты, стены, полы, обломки, свет).
# Предметы на листе находятся сами: прозрачный (или черный, или белый) фон отделяется, части одного предмета
# склеиваются, предметы раскладываются по строкам и столбцам и сохраняются WebP с обрезкой пустых краев.
# Запуск: py tools/assets-import.py   (нужны Pillow, numpy, scipy)
# VTT Workshop © Sardor Isakhodjaev
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'tex', 'source')
APP = os.path.join(ROOT, 'app', 'assets')
OUT_PROPS = os.path.join(APP, 'props')
OUT_VFX = os.path.join(APP, 'vfx')


def P(*a):
    """путь в app/assets с созданием папки: группа / стиль / файл"""
    p = os.path.join(APP, *a)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p

# порядок предметов на листах мебели — как в props.js (PROPS)
PROPS = ['table', 'round-table', 'desk', 'counter', 'chair', 'stool', 'bench', 'armchair', 'bed', 'bunk', 'nightstand', 'wardrobe',
         'bookshelf', 'chest', 'barrel', 'crate', 'sack', 'rack', 'anvil', 'workbench', 'fireplace', 'stove', 'cauldron', 'altar',
         'throne', 'rug', 'console', 'locker', 'terminal', 'capsule']
SHEETS = {'props-wood': 'wood', 'props-stone': 'stone', 'props-scifi': 'scifi', 'props-orc': 'orc', 'props-belf': 'belf',
          'props-goblin': 'goblin', 'props-nelf': 'nelf'}
VFX = ['fire', 'frost', 'lightning', 'acid', 'holy', 'shadow', 'arcane', 'water', 'smoke', 'blood', 'charm', 'death', 'slime', 'magic']
RUBBLE = ['stone', 'brick', 'planks', 'logs', 'metal', 'ruins', 'bones', 'ice', 'lava', 'gold', 'emerald', 'amethyst', 'battle',
          'cart', 'mine', 'dungeon']
# стены-полосы на листе walls (3 столбца × 6 строк, по строкам)
WALLS = ['fieldstone', 'marble', 'wood', 'brick', 'steel', 'sandstone', 'rubblestone', 'logs', 'wattle', 'ice', 'lava', 'bone',
         'ruins', 'darkwood', 'ornate', 'clay', 'copper', 'gothic']
FLOORS = ['stone', 'cobble', 'wood', 'tiles', 'dirt', 'sand', 'brick', 'metal', 'ornate']
# лист styles-walls-floors: 2 столбца × 5 групп; в группе строка стен (6 частей) и строка полов (6 плиток)
STYLES = [['human', 'orc'], ['dwarf', 'belf'], ['nelf', 'goblin'], ['undead', 'void'], ['scifi', 'fel']]
# свет: 8 строк стилей × 14 видов
LIGHT_STYLES = ['human', 'orc', 'belf', 'nelf', 'goblin', 'undead', 'draenei', 'neutral']
LIGHTS = ['torch-wall', 'torch-banner', 'torch-stand', 'brazier-small', 'brazier', 'lantern-hang', 'lamppost-banner', 'lamppost',
          'lantern-stand', 'chandelier', 'campfire-small', 'firepit', 'firepit-big', 'bonfire']

report = {}


def load(name):
    return Image.open(os.path.join(SRC, name + '.webp')).convert('RGBA')


# единый вид всех картинок: листы разных генераций приводятся к одной яркости, контрасту и насыщенности
GRADE = {'lo': 0.04, 'hi': 0.96, 'mix': 0.5, 'sat': 0.62, 'gamma': 1.0}


def grade(im):
    """мягкая коррекция по непрозрачной части: растяжение яркости 2–98 % наполовину, насыщенность к общему уровню"""
    a = np.array(im.convert('RGBA')).astype(np.float32) / 255.0
    rgb, al = a[..., :3], a[..., 3]
    m = al > 0.5
    if m.sum() < 64:
        return im
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    lo, hi = np.percentile(lum[m], 2), np.percentile(lum[m], 98)
    if hi - lo > 0.05:
        k = (GRADE['hi'] - GRADE['lo']) / (hi - lo)
        st = (rgb - lo) * k + GRADE['lo']
        rgb = rgb * (1 - GRADE['mix']) + st * GRADE['mix']
    # насыщенность: средняя по картинке тянется к общей (не больше чем вдвое в любую сторону)
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = np.where(mx > 1e-3, (mx - mn) / np.maximum(mx, 1e-3), 0)
    cur = float(np.median(sat[m])) or 1e-3
    k = max(0.6, min(1.6, GRADE['sat'] / cur)) if cur > 0.08 else 1.0
    lum = (rgb @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    rgb = lum + (rgb - lum) * (1 + (k - 1) * 0.6)
    a[..., :3] = np.clip(rgb, 0, 1)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA')


def save(im, path, maxside=512, q=86):
    im = grade(im)
    w, h = im.size
    k = min(1.0, maxside / max(w, h))
    if k < 1:
        im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    im.save(path, 'WEBP', quality=q, method=6)


def key_bg(im, color):
    """фон заливкой от края: color — 'black' или 'white'; возвращает картинку с прозрачным фоном"""
    a = np.array(im).astype(np.int16)
    rgb = a[..., :3]
    if color == 'black':
        cand = rgb.max(axis=2) <= 26
    else:
        cand = (rgb.min(axis=2) >= 228) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 22)
    lab, n = ndimage.label(cand)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    out = np.array(im)
    out[..., 3] = np.where(bg, 0, out[..., 3])
    # мягкий край: соседние с фоном пиксели цвета фона — полупрозрачные
    ring = ndimage.binary_dilation(bg, iterations=2) & ~bg
    if color == 'black':
        lum = rgb.max(axis=2)
        al = np.clip((lum - 10) / 60.0, 0, 1)
    else:
        lum = rgb.min(axis=2)
        al = np.clip((255 - lum) / 60.0, 0, 1)
    out[..., 3] = np.where(ring, (out[..., 3] * al).astype(np.uint8), out[..., 3])
    return Image.fromarray(out)


def items(im, grow=7, minfrac=0.0012):
    """предметы листа: [(x0, y0, x1, y1)] по строкам сверху вниз, в строке слева направо"""
    a = np.array(im)[..., 3] > 24
    m = ndimage.binary_dilation(a, iterations=grow)
    lab, n = ndimage.label(m)
    sl = ndimage.find_objects(lab)
    H, W = a.shape
    boxes = []
    for s in sl:
        if s is None:
            continue
        y0, y1, x0, x1 = s[0].start, s[0].stop, s[1].start, s[1].stop
        if (y1 - y0) * (x1 - x0) < minfrac * W * H:
            continue
        boxes.append([max(0, x0 + grow), max(0, y0 + grow), min(W, x1 - grow), min(H, y1 - grow)])
    if not boxes:
        return []
    # строки: по центру по вертикали
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    hs = sorted(b[3] - b[1] for b in boxes)
    med = hs[len(hs) // 2]
    rows, cur, cy = [], [], None
    for b in boxes:
        c = (b[1] + b[3]) / 2
        if cy is not None and c - cy > med * 0.55:
            rows.append(cur)
            cur = []
        cur.append(b)
        cy = c if cy is None else (cy * (len(cur) - 1) + c) / len(cur)
    rows.append(cur)
    return [sorted(r, key=lambda b: b[0]) for r in rows]


def gaps(proj, k, thr):
    """k отрезков по проекции: границы — в k-1 самых широких пустых промежутках (проекция <= thr)"""
    nz = np.where(proj > thr)[0]
    if len(nz) == 0:
        return []
    a, b = nz[0], nz[-1] + 1
    runs, i = [], a
    while i < b:
        if proj[i] <= thr:
            j = i
            while j < b and proj[j] <= thr:
                j += 1
            runs.append((j - i, i, j))
            i = j
        else:
            i += 1
    cut = sorted(sorted(runs, reverse=True)[: k - 1], key=lambda r: r[1])
    if len(cut) < k - 1:
        step = (b - a) / k
        return [(round(a + t * step), round(a + (t + 1) * step)) for t in range(k)]
    edges = [a] + [x for r in cut for x in (r[1], r[2])] + [b]
    return [(edges[2 * t], edges[2 * t + 1]) for t in range(k)]


def grid(im, counts, thr_frac=0.002):
    """предметы по известной сетке: counts — сколько предметов в каждой строке"""
    m = (np.array(im)[..., 3] > 40).astype(np.int32)
    H, W = m.shape
    rows = gaps(m.sum(axis=1), len(counts), thr_frac * W)
    out = []
    for (y0, y1), n in zip(rows, counts):
        band = m[y0:y1]
        cols = gaps(band.sum(axis=0), n, thr_frac * (y1 - y0))
        # пустой или слишком узкий отрезок — разрез попал внутрь предмета: ровные клетки по ширине ряда
        ws = sorted(b - a for a, b in cols)
        if cols and (ws[0] < 0.45 * ws[len(ws) // 2] or len(cols) != n):
            nz = np.where(band.sum(axis=0) > 0)[0]
            a, b = (nz[0], nz[-1] + 1) if len(nz) else (0, W)
            cols = [(round(a + t * (b - a) / n), round(a + (t + 1) * (b - a) / n)) for t in range(n)]
        out.append([(x0, y0, x1, y1) for x0, x1 in cols])
    return out


def crop(im, b, pad=2, main=True):
    x0, y0, x1, y1 = b
    c = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    if main:
        # в клетке остается главный предмет и то, что к нему примыкает: обрезки соседей у края клетки убираются
        a = np.array(c)
        m = ndimage.binary_dilation(a[..., 3] > 30, iterations=3)
        lab, n = ndimage.label(m)
        if n > 1:
            sizes = ndimage.sum(m, lab, range(1, n + 1))
            big = int(np.argmax(sizes)) + 1
            sl = ndimage.find_objects(lab)[big - 1]
            ys, xs = sl[0], sl[1]
            mh, mw = (ys.stop - ys.start) * 0.25, (xs.stop - xs.start) * 0.25
            keep = np.zeros(n + 1, bool)
            for i, s2 in enumerate(ndimage.find_objects(lab), start=1):
                if s2 is None:
                    continue
                cy, cx = (s2[0].start + s2[0].stop) / 2, (s2[1].start + s2[1].stop) / 2
                keep[i] = i == big or (
                    ys.start - mh <= cy <= ys.stop + mh and xs.start - mw <= cx <= xs.stop + mw and sizes[i - 1] < sizes[big - 1]
                    and s2[1].start > 1 and s2[1].stop < a.shape[1] - 1
                )
            a[..., 3] = np.where(keep[lab], a[..., 3], 0)
            c = Image.fromarray(a)
    bb = c.getbbox()
    return c.crop(bb) if bb else c


def flat(rows):
    return [b for r in rows for b in r]


def props():
    for name, mat in SHEETS.items():
        im = load(name)
        L = flat(grid(im, [6] * 5))
        report[name] = len(L)
        if len(L) != 30:
            print('!', name, 'предметов', len(L), 'вместо 30', file=sys.stderr)
        for i, b in enumerate(L[:30]):
            save(crop(im, b), P('props', mat, f'{PROPS[i]}.webp'))
    # дренеи: 5 строк мебели, затем строка стен и строка полов (фон светлый, клетчатый — отделяется по белому)
    im = load('props-draenei')
    if np.array(im)[..., 3].min() == 255:
        im = key_bg(im, 'white')
    rows = grid(im, [6] * 5 + [9, 8])
    furn = flat(rows[:5])
    report['props-draenei'] = len(furn)
    for i, b in enumerate(furn[:30]):
        save(crop(im, b), P('props', 'draenei', f'{PROPS[i]}.webp'))
    if len(rows) > 6:
        if rows[5]:
            save(crop(im, rows[5][0]), P('walls', 'draenei.webp'), maxside=1024)
        for j, b in enumerate(rows[6][:8]):
            save(crop(im, b, main=False), P('floors', 'draenei', f'{j + 1}.webp'))


def vfx():
    im = load('vfx')
    W, H = im.size
    L = [(round(c * W / 7), round(r * H / 2), round((c + 1) * W / 7), round((r + 1) * H / 2)) for r in range(2) for c in range(7)]
    report['vfx'] = len(L)
    for i, b in enumerate(L[:14]):
        save(crop(im, b, pad=8, main=False), P('vfx', f'{VFX[i]}.webp'), maxside=256)


def rubble():
    im = load('rubble')
    W, H = im.size
    L = [(round(c * W / 4), round(r * H / 4), round((c + 1) * W / 4), round((r + 1) * H / 4)) for r in range(4) for c in range(4)]
    report['rubble'] = len(L)
    for i, b in enumerate(L[:16]):
        save(crop(im, b), P('rubble', f'{RUBBLE[i]}.webp'), maxside=384)


def walls():
    im = load('walls')
    W, H = im.size
    cw, ch = W / 3, H / 6
    n = 0
    for r in range(6):
        for c in range(3):
            # полоса внутри клетки: отступ на темную рамку
            box = (round(c * cw + 6), round(r * ch + 6), round((c + 1) * cw - 6), round((r + 1) * ch - 6))
            save(im.crop(box), P('walls', f'{WALLS[n]}.webp'), maxside=1024)
            n += 1
    save(load('wall-stone-big'), P('walls', 'stone.webp'), maxside=1024)
    report['walls'] = n + 1


def floors():
    im = load('floors')
    W, H = im.size
    n = 0
    for r in range(3):
        for c in range(3):
            box = (round(c * W / 3 + 5), round(r * H / 3 + 5), round((c + 1) * W / 3 - 5), round((r + 1) * H / 3 - 5))
            save(im.crop(box), P('floors', f'{FLOORS[n]}.webp'))
            n += 1
    report['floors'] = n


def styles():
    im = key_bg(load('styles-walls-floors'), 'black')
    W, H = im.size
    got = 0
    for col in range(2):
        half = im.crop((round(col * W / 2), 0, round((col + 1) * W / 2), H))
        rows = grid(half, [6] * 10)
        # пары строк: стены, полы
        for g in range(5):
            if 2 * g + 1 >= len(rows):
                break
            st = STYLES[g][col]
            wr, fr = rows[2 * g], rows[2 * g + 1]
            if wr:
                save(crop(half, wr[0]), P('walls', f'{st}.webp'), maxside=1024)
                got += 1
            for j, b in enumerate(fr[:6]):
                save(crop(half, b, main=False), P('floors', st, f'{j + 1}.webp'))
    report['styles'] = got


def row_items(im, rows, n, alpha=140, grow=2):
    """предметы ряда по плотной части (без ореолов): связные области по x; лишние склеиваются по самому узкому зазору"""
    out = []
    for r in rows:
        if not r:
            out.append(r)
            continue
        y0, y1 = r[0][1], r[0][3]
        band = np.array(im)[y0:y1, :, 3] > alpha
        cols = band.sum(axis=0) > max(1, 0.02 * (y1 - y0))
        cols = ndimage.binary_closing(cols, iterations=grow)
        lab, k = ndimage.label(cols)
        segs = [(s[0].start, s[0].stop) for s in ndimage.find_objects(lab) if s and s[0].stop - s[0].start >= 6]
        while len(segs) > n:
            i = min(range(len(segs) - 1), key=lambda j: segs[j + 1][0] - segs[j][1])
            segs[i:i + 2] = [(segs[i][0], segs[i + 1][1])]
        proj = band.sum(axis=0)
        while 0 < len(segs) < n:
            # делится тот из широких отрезков, где «перешеек» тоньше всего относительно самого предмета
            med = sorted(b - a for a, b in segs)[len(segs) // 2]

            def neck(j):
                a, b = segs[j]
                if b - a < 1.4 * med:
                    return 9.0
                lo, hi = a + (b - a) // 5, b - (b - a) // 5
                return proj[lo:hi].min() / max(1, proj[a:b].max())

            i = min(range(len(segs)), key=neck)
            a, b = segs[i]
            lo, hi = a + (b - a) // 5, b - (b - a) // 5
            c = lo + int(np.argmin(proj[lo:hi]))
            segs[i:i + 1] = [(a, c), (c, b)]
        if len(segs) != n:
            out.append(r)
            continue
        # границы клеток — середины зазоров, чтобы ореол остался при своем предмете
        ed = [0] + [(segs[j][1] + segs[j + 1][0]) // 2 for j in range(n - 1)] + [im.width]
        out.append([(ed[j], y0, ed[j + 1], y1) for j in range(n)])
    return out


def lights():
    im = load('lights')
    rows = row_items(im, grid(im, [14] * 8), 14)
    report['lights'] = [len(r) for r in rows]
    for ri, r in enumerate(rows[:8]):
        for ci, b in enumerate(r[:14]):
            save(crop(im, b), P('lights', LIGHT_STYLES[ri], f'{LIGHTS[ci]}.webp'), maxside=256)


if __name__ == '__main__':
    props()
    vfx()
    rubble()
    walls()
    floors()
    styles()
    lights()
    idx = {}
    for g in ('props', 'lights', 'walls', 'floors', 'rubble', 'vfx'):
        base = os.path.join(APP, g)
        L = []
        for dp, _, fs in os.walk(base):
            for fn in fs:
                if fn.endswith('.webp'):
                    L.append(os.path.relpath(os.path.join(dp, fn), APP).replace(os.sep, '/'))
        idx[g] = sorted(L)
    json.dump(idx, open(os.path.join(APP, 'assets-index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(json.dumps(report, ensure_ascii=False))
