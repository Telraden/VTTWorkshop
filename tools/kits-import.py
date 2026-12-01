# Импорт наборов для карт (дома, стены, башни, площади, дороги, мосты, причалы, рынок, мебель, свет, природа, декор)
# из листов design/tex/source/kits/<набор>.(png|webp|jpg) в app/assets/kits/<набор>/<ракурс>/<раздел>/NN.webp.
# Лист: темный фон, разделы в рамках, у каждого раздела плашка-заголовок. Предметы находятся сами: темный фон и рамки
# отбрасываются, плашки заголовков становятся границами разделов, каждый предмет относится к ближайшему заголовку над ним.
# Заголовки разделов читает встроенное распознавание текста Windows (tools/ocr.ps1, русский): текст на листе есть только
# в плашках, поэтому каждая распознанная строка с русскими буквами — заголовок раздела. Папка раздела — латиницей
# по ключевым словам (houses, walls, towers…), русское название — в app/assets/kits/kits.json для интерфейса.
# Ракурс: имя листа на -iso / -top; у двойного листа (изометрия слева, вид сверху справа) — по половине листа.
# design/tex/source/kits/kits.json: { "<лист>": { "name": "Русское название", "double": false, "skip": true } }.
# Отдельно сохраняется картинка с разметкой (design/tex/source/kits/check/<набор>.png) — проверить глазами.
# Запуск: py tools/kits-import.py [имя набора]
# VTT Workshop © Sardor Isakhodjaev
import json
import os
import re
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'tex', 'source', 'kits')
OUT = os.path.join(ROOT, 'app', 'assets', 'kits')
CHECK = os.path.join(SRC, 'check')


def save(im, path, maxside=512):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    w, h = im.size
    k = min(1.0, maxside / max(w, h))
    if k < 1:
        im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    im.save(path, 'WEBP', quality=86, method=6)


# раздел по словам заголовка: латинская папка (имена файлов приложения — только ASCII)
SECT = [
    ('examples', ('пример', 'квартал', 'сборк')),
    ('stalls', ('кабин',)),
    ('washbasins', ('раковин', 'умываль')),
    ('baths', ('купел', 'ванн', 'больш')),
    ('buckets', ('ведр', 'бочк', 'емкост')),
    ('accessories', ('аксессуар', 'принадлеж')),
    ('household', ('хозяйств', 'инвентар')),
    ('public', ('уличн', 'обществен')),
    ('modular', ('модульн', 'строител')),
    ('sanitation', ('санитар', 'туалет', 'уборн', 'отхож', 'бан')),
    ('houses', ('дом', 'здани', 'жилищ', 'хижин', 'постройк')),
    ('walls', ('крепост', 'стен', 'укреплен', 'ограж', 'забор', 'частокол', 'ворот')),
    ('towers', ('башн',)),
    ('plazas', ('площад', 'фонтан')),
    ('roads', ('дорог', 'покрыт', 'тропы')),
    ('stairs', ('лестниц', 'переход', 'арки', 'арка')),
    ('bridges', ('мост',)),
    ('docks', ('причал', 'вода', 'пристан', 'берег')),
    ('market', ('рынок', 'рыноч', 'торгов', 'городск')),
    ('furniture', ('мебел', 'интерьер')),
    ('lights', ('свет', 'фонар', 'факел')),
    ('nature', ('природ', 'окружен', 'деревь', 'растен', 'растит', 'лес')),
    ('decor', ('декор', 'статуи', 'флаг', 'знамен', 'тотем')),
    ('floors', ('пол', 'плитк')),
    ('terrain', ('рельеф', 'гор', 'холм', 'местност', 'покров', 'почв', 'текстур')),
    ('borders', ('границ', 'кромк', 'край')),
    ('symbols', ('символ', 'значк', 'отметк', 'иконк')),
]


def slug(text):
    t = text.lower()
    for k, words in SECT:
        if any(w in t for w in words):
            return k
    return 'misc'


def clean_title(t):
    t = re.sub(r'\((вид сверху|изометрия|3/4|90)[^)]*\)?', '', t, flags=re.I)
    t = re.sub(r'[^А-Яа-яЁё0-9 ,()/-]', '', t).strip(' ,-()/')
    t = re.sub(r'^[\d\s,()/-]+', '', t)
    t = re.sub(r'\s*\([^)]*$', '', t).strip(' ,-()/')
    t = re.sub(r'\s+', ' ', t).replace('ё', 'е').replace('Ё', 'Е')
    return t[:1].upper() + t[1:]


def ocr_lines(files):
    """строки текста листов (OCR Windows по увеличенной вдвое копии); кэш — check/ocr.json"""
    od = os.path.join(CHECK, 'ocr')
    js = os.path.join(CHECK, 'ocr.json')
    cache = json.load(open(js, encoding='utf-8')) if os.path.exists(js) else {}
    need = [(n, p) for n, p in files if n not in cache]
    if need:
        os.makedirs(od, exist_ok=True)
        for f in os.listdir(od):
            os.remove(os.path.join(od, f))
        for n, p in need:
            im = Image.open(p).convert('RGB')
            im.resize((im.width * 2, im.height * 2), Image.LANCZOS).save(os.path.join(od, n + '.png'))
        tmp = os.path.join(CHECK, 'ocr-new.json')
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'tools', 'ocr.ps1'), od, tmp],
                       check=True)
        new = json.load(open(tmp, encoding='utf-8-sig'))
        for k, v in new.items():
            cache[k] = v if isinstance(v, list) else [v]
        json.dump(cache, open(js, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        os.remove(tmp)
        shutil.rmtree(od)
    return cache


def heads_of(lines, W, H):
    """заголовки разделов из строк OCR: русские буквы (не меньше 4 и большая часть строки), высота как у плашки"""
    out = []
    for L in lines or []:
        t = (L or {}).get('t') or ''
        cyr = len(re.findall(r'[А-Яа-яЁё]', t))
        if cyr < 4 or cyr < 0.6 * len(re.sub(r'\s', '', t)):
            continue
        x0, y0, x1, y1 = L['x'] / 2, L['y'] / 2, (L['x'] + L['w']) / 2, (L['y'] + L['h']) / 2
        if y1 - y0 < 0.007 * H or y1 - y0 > 0.05 * H:
            continue
        out.append([x0, y0, x1, y1, clean_title(t)])
    # название листа (раса, крупным шрифтом) — не раздел
    if out:
        hs = sorted(b[3] - b[1] for b in out)
        med = hs[len(hs) // 2]
        out = [b for b in out if b[3] - b[1] <= med * 1.35]
    out.sort(key=lambda b: (b[1], b[0]))
    return out


def analyze(im):
    """фон, заголовки и предметы листа"""
    a = np.array(im.convert('RGBA')).astype(np.int16)
    rgb, al = a[..., :3], a[..., 3]
    H, W = al.shape
    dark = (rgb.max(axis=2) <= 38) | (al < 20)
    lab, n = ndimage.label(dark)
    sizes = ndimage.sum(dark, lab, range(1, n + 1))
    bg = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 0.004 * W * H])
    fg = ~bg
    fg = ndimage.binary_opening(fg, iterations=1)
    # рамки разделов: длинные тонкие линии по горизонтали и вертикали — убираются, иначе предметы срастаются с рамкой
    for st, thick in ((np.ones((1, 90), bool), np.ones((10, 90), bool)), (np.ones((90, 1), bool), np.ones((90, 10), bool))):
        line = ndimage.binary_opening(fg, structure=st) & ~ndimage.binary_opening(fg, structure=thick)
        fg &= ~ndimage.binary_dilation(line, iterations=2)
    lab, n = ndimage.label(ndimage.binary_dilation(fg, iterations=3))
    heads, items = [], []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        w, h = x1 - x0, y1 - y0
        area = int(((lab[sl] == i) & fg[sl]).sum())
        fill = area / max(1, w * h)
        # рамки разделов: длинные тонкие линии или пустые прямоугольники
        if min(w, h) <= 10 or (fill < 0.2 and max(w, h) > 160):
            continue
        # плашка заголовка: широкая и низкая
        if h <= 0.045 * H and w >= 4.5 * h and w > 0.06 * W:
            heads.append([x0, y0, x1, y1])
            continue
        if area < 0.00035 * W * H:
            continue
        items.append([x0, y0, x1, y1])
    heads.sort(key=lambda b: (round(b[1] / (0.03 * H)), b[0]))
    return bg, heads, items


def analyze_light(im, lines):
    """светлый лист (атлас на пергаменте): фон ровный, рисунки фактурные — фон по слабой фактуре; надписи — не предметы"""
    hsv = ndimage.uniform_filter(np.array(im.convert('HSV')).astype(np.float32), size=(5, 5, 1))
    H, W = hsv.shape[:2]
    # пергамент: желто-коричневый тон, средняя насыщенность, светлый; рисунки насыщеннее, темнее или другого тона
    hh, ss, vv = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    fg = ~((hh >= 14) & (hh <= 34) & (ss >= 70) & (ss <= 190) & (vv >= 185))
    # тонкие рамки разделов и подписи-ленты
    fg = ndimage.binary_opening(fg, iterations=3)
    for L in lines or []:
        x0, y0 = int(L['x'] / 2) - 3, int(L['y'] / 2) - 3
        fg[max(0, y0):y0 + int(L['h'] / 2) + 6, max(0, x0):x0 + int(L['w'] / 2) + 6] = False
    fg = ndimage.binary_fill_holes(ndimage.binary_closing(fg, iterations=2))
    lab, n = ndimage.label(fg)
    items = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        if (y1 - y0) * (x1 - x0) < 0.0006 * W * H or min(y1 - y0, x1 - x0) < 14:
            continue
        if max(y1 - y0, x1 - x0) > 0.3 * max(W, H):
            continue
        items.append([x0, y0, x1, y1])
    bg = ~ndimage.binary_dilation(fg, iterations=1)
    return bg, items


def heads_light(lines, W, H):
    """заголовки светлого листа — строки крупнее подписей; название листа сверху — не раздел"""
    L = []
    for x in lines or []:
        t = (x or {}).get('t') or ''
        if len(re.findall(r'[А-Яа-яЁё]', t)) < 3:
            continue
        L.append(x)
    if not L:
        return [], []
    # заголовки крупнее подписей: граница — самый большой разрыв в высотах строк
    L = [x for x in L if x['h'] / 2 <= 0.05 * H]
    hs = sorted({x['h'] for x in L if x['y'] / 2 >= 0.075 * H})
    # без названия листа и мусора крупным шрифтом: разрыв ищется среди высот не больше 1,6 медианы
    if hs:
        hs = [h for h in hs if h <= 1.6 * hs[len(hs) // 2]]
    allh = sorted(x['h'] for x in L if x['y'] / 2 >= 0.075 * H)
    q = max(1, len(allh) // 4)
    gaps = [(hs[i + 1] - hs[i], (hs[i + 1] + hs[i]) / 2) for i in range(len(hs) - 1)
            if sum(h <= hs[i] for h in allh) >= q and sum(h >= hs[i + 1] for h in allh) >= q]
    thr = max(gaps)[1] if gaps else 0
    heads, caps = [], []
    for x in L:
        if x['y'] / 2 < 0.075 * H:
            continue
        if x['h'] > thr:
            heads.append([x['x'] / 2, x['y'] / 2, (x['x'] + x['w']) / 2, (x['y'] + x['h']) / 2, clean_title(x['t'])])
        else:
            # подписи — по словам: под соседними предметами они читаются одной строкой
            for w in x.get('words') or [x]:
                caps.append([w['x'] / 2, w['y'] / 2, (w['x'] + w['w']) / 2, (w['y'] + w['h']) / 2, w['t']])
    heads.sort(key=lambda b: (b[1], b[0]))
    return heads, caps


def section(item, heads, H, W=None):
    """раздел предмета: ближайший ряд плашек над ним, в ряду — плашка, ближайшая по горизонтали
    (у двойного листа — только из той же половины)"""
    cx, cy = (item[0] + item[2]) / 2, (item[1] + item[3]) / 2
    above = [(i, h) for i, h in enumerate(heads) if h[1] <= item[1] + 4 and h[3] <= cy]
    if W:
        half = [(i, h) for i, h in above if ((h[0] + h[2]) / 2 < W / 2) == (cx < W / 2)]
        above = half or above
    if not above:
        return -1
    row = max(h[1] for _, h in above)
    near = [(i, h) for i, h in above if h[1] >= row - 0.04 * H]
    return min(near, key=lambda ih: abs((ih[1][0] + ih[1][2]) / 2 - cx))[0]


def run(name, path, cfg, lines):
    im = Image.open(path).convert('RGBA')
    W, H = im.size
    caps = []
    vlabels, nheads = [], []
    if cfg.get('light'):
        bg, items = analyze_light(im, lines)
        heads, caps = heads_light(lines, W, H)
    else:
        bg, _, items = analyze(im)
        heads = heads_of(lines, W, H)
    # подписи ракурса в строках («Изометрия», «Вид сверху») — не разделы
    if cfg.get('viewRows'):
        vlabels = [h for h in heads if re.search(r'изометр|сверху', h[4], re.I)]
        heads = [h for h in heads if h not in vlabels]
    # разделы только из верхней полосы листа; остальные строки — имена (дом, раса)
    if cfg.get('headsMaxY'):
        nheads = [h for h in heads if h[1] > cfg['headsMaxY'] * H]
        heads = [h for h in heads if h[1] <= cfg['headsMaxY'] * H]
    # заголовки без раздела по словам (названия рас) — имена предметов под ними
    if cfg.get('nameHeads'):
        ny = cfg['nameHeads'] * H if isinstance(cfg['nameHeads'], float) else H
        nm = [h for h in heads if slug(h[4]) == 'misc' and h[1] < ny]
        nheads += nm
        heads = [h for h in heads if h not in nm]
    # плашки заголовков и надписи — не предметы
    # обрывок рамки, захвативший соседей: внутри него центры двух и больше других предметов
    def holds(b):
        return sum(1 for o in items if o is not b and b[0] <= (o[0] + o[2]) / 2 <= b[2] and b[1] <= (o[1] + o[3]) / 2 <= b[3]) >= 2
    items = [b for b in items if not holds(b)]
    items = [b for b in items if not any(b[0] >= h[0] - 12 and b[2] <= h[2] + 12 and b[1] >= h[1] - 10 and b[3] <= h[3] + 10 for h in heads)]
    # плашка заголовка целиком (она шире и выше своего текста): низкая рамка вокруг строки заголовка
    def plate(b):
        for h in heads:
            hc, vc = (h[0] + h[2]) / 2, (h[1] + h[3]) / 2
            if b[0] <= hc <= b[2] and b[1] <= vc <= b[3] and (b[3] - b[1]) < 2.6 * (h[3] - h[1]) + 8:
                return True
        return False
    items = [b for b in items if not plate(b)]
    for G in cfg.get('grids') or []:
        gx0, gx1, gy0, gy1 = G['x'][0], G['x'][1], G['rows'][0][0], G['rows'][-1][1]
        items = [b for b in items if not (gx0 - 6 <= (b[0] + b[2]) / 2 <= gx1 + 6 and gy0 - 6 <= (b[1] + b[3]) / 2 <= gy1 + 6)]
    a = np.array(im)
    a[..., 3] = np.where(bg, 0, a[..., 3])
    clean = Image.fromarray(a)
    kit = re.sub(r'-(iso|top)$', '', name)
    m = re.search(r'-(iso|top)$', name)
    views = [m.group(1)] if m else (['iso', 'top'] if cfg.get('double', True) else ['top'])
    count = {}
    labels = {}
    names = {}
    dbg = im.convert('RGB').copy()
    d = ImageDraw.Draw(dbg)
    for j, h in enumerate(heads):
        d.rectangle(h[:4], outline=(255, 60, 60), width=2)
        d.text((h[0] + 2, h[1] + 2), str(j), fill=(255, 255, 0))
    for b in items:
        s = section(b, heads, H, W if len(views) > 1 else None)
        # ракурс: на двойном листе левая половина — изометрия, правая — вид сверху
        v = views[0] if len(views) == 1 else views[0 if (b[0] + b[2]) / 2 < W / 2 else 1]
        cy = (b[1] + b[3]) / 2
        if vlabels:
            near = [h for h in vlabels if h[0] < b[0]]
            if near:
                vl = min(near, key=lambda h: abs((h[1] + h[3]) / 2 - cy))
                if abs((vl[1] + vl[3]) / 2 - cy) < 0.08 * H:
                    v = 'top' if re.search(r'сверху', vl[4], re.I) else 'iso'
        dsec = cfg.get('defaultSec') or ['misc', 'Прочее']
        sec = slug(heads[s][4]) if s >= 0 else dsec[0]
        labels.setdefault(v, {}).setdefault(sec, heads[s][4] if s >= 0 else dsec[1])
        key = (v, sec)
        count[key] = count.get(key, 0) + 1
        c = clean.crop((max(0, b[0] - 2), max(0, b[1] - 2), min(W, b[2] + 2), min(H, b[3] + 2)))
        bb = c.getbbox()
        if bb:
            c = c.crop(bb)
        save(c, os.path.join(OUT, kit, v, sec, f'{count[key]:02d}.webp'))
        cx = (b[0] + b[2]) / 2
        pk = f'{kit}/{v}/{sec}/{count[key]:02d}.webp'
        # имя по строке листа (rowNames: строки сверху вниз между rowsY)
        if cfg.get('rowNames'):
            R = cfg['rowNames']
            y0r, y1r = cfg.get('rowsY', [0, 1])
            r = int((cy / H - y0r) / (y1r - y0r) * len(R))
            if 0 <= r < len(R):
                names[pk] = R[r]
        # имя по заголовку-имени над предметом (раса)
        elif nheads:
            up = [h for h in nheads if h[3] <= b[1] + 6 and h[0] - 40 <= cx <= h[2] + 40]
            if up:
                names[pk] = max(up, key=lambda h: h[1])[4]
        # подпись под предметом (светлый лист) — его русское имя
        under = [cp for cp in caps if b[3] - 6 <= cp[1] <= b[3] + 34 and b[0] - 8 <= (cp[0] + cp[2]) / 2 <= b[2] + 8]
        if under:
            top = min(cp[1] for cp in under)
            row = sorted([cp for cp in under if cp[1] <= top + 22], key=lambda cp: (round(cp[1] / 12), cp[0]))
            nm = clean_title(' '.join(cp[4] for cp in row))
            if len(re.findall(r'[А-Яа-яЁё]', nm)) >= 3:
                names[f'{kit}/{v}/{sec}/{count[key]:02d}.webp'] = nm
        d.rectangle(b, outline=(60, 220, 255), width=2)
        d.text((b[0] + 2, b[1] + 2), str(s), fill=(60, 255, 120))
    # сетки разделов, заданные вручную (kits.json: grids) — для листов, где автоматика путает рисунок с фоном
    for G in cfg.get('grids') or []:
        x0, x1 = G['x']
        n = G['cols']
        v = views[0]
        labels.setdefault(v, {})[G['sec']] = G['label']
        k = 0
        for y0, y1 in G['rows']:
            for c in range(n):
                cx0, cx1 = round(x0 + (x1 - x0) * c / n), round(x0 + (x1 - x0) * (c + 1) / n)
                cell = im.crop((cx0, y0, cx1, y1))
                if G.get('key', True):
                    hsv = ndimage.uniform_filter(np.array(cell.convert('HSV')).astype(np.float32), size=(3, 3, 1))
                    hh, ss, vv = hsv[..., 0], hsv[..., 1], hsv[..., 2]
                    m = ~((hh >= 14) & (hh <= 34) & (ss >= 70) & (ss <= 190) & (vv >= 185))
                    m = ndimage.binary_fill_holes(ndimage.binary_closing(ndimage.binary_opening(m, iterations=1), iterations=2))
                    lab, nn = ndimage.label(m)
                    if nn:
                        sz = ndimage.sum(m, lab, range(1, nn + 1))
                        m = np.isin(lab, [i + 1 for i, z in enumerate(sz) if z >= 0.08 * sz.max()])
                    a2 = np.array(cell)
                    a2[..., 3] = np.where(ndimage.binary_dilation(m, iterations=1), a2[..., 3], 0)
                    cell = Image.fromarray(a2)
                bb = cell.getbbox()
                if not bb or (bb[2] - bb[0]) * (bb[3] - bb[1]) < 200:
                    continue
                k += 1
                save(cell.crop(bb), os.path.join(OUT, kit, v, G['sec'], f'{k:02d}.webp'))
                count[(v, G['sec'])] = k
                nm = (G.get('names') or [])
                idx = (G['rows'].index([y0, y1])) * n + c
                if idx < len(nm) and nm[idx]:
                    names[f'{kit}/{v}/{G["sec"]}/{k:02d}.webp'] = nm[idx]
                d.rectangle((cx0, y0, cx1, y1), outline=(255, 200, 40), width=2)
    os.makedirs(CHECK, exist_ok=True)
    dbg.save(os.path.join(CHECK, name + '.png'))
    return {'kit': kit, 'labels': labels, 'names': names, 'заголовков': len(heads), 'предметов': len(items), 'разделов': len(count)}


if __name__ == '__main__':
    cfgp = os.path.join(SRC, 'kits.json')
    CFG = json.load(open(cfgp, encoding='utf-8')) if os.path.exists(cfgp) else {}
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    rep = {}
    files = []
    for f in sorted(os.listdir(SRC)):
        m = re.match(r'(.+)\.(png|webp|jpe?g)$', f, re.I)
        if m and (not only or m.group(1) == only) and not CFG.get(m.group(1), {}).get('skip'):
            files.append((m.group(1), os.path.join(SRC, f)))
    OCR = ocr_lines(files)
    # набор пересобирается целиком: старые картинки его ракурсов удаляются
    for n, p in files:
        mv = re.search(r'-(iso|top)$', n)
        k = re.sub(r'-(iso|top)$', '', n)
        for v in ([mv.group(1)] if mv else ['iso', 'top']):
            if os.path.isdir(os.path.join(OUT, k, v)):
                shutil.rmtree(os.path.join(OUT, k, v))
    for n, p in files:
        rep[n] = run(n, p, CFG.get(n, {}), OCR.get(n))
    # описание наборов для интерфейса: набор -> название, ракурс -> раздел -> русское название
    kj = os.path.join(OUT, 'kits.json')
    K = json.load(open(kj, encoding='utf-8')) if os.path.exists(kj) else {}
    for n, r in rep.items():
        e = K.setdefault(r['kit'], {'name': r['kit'], 'views': {}})
        e['name'] = CFG.get(n, {}).get('name', e['name'])
        for v in r['labels']:
            e['views'][v] = {}
        for v, L in r['labels'].items():
            e['views'][v].update(L)
        if r['names']:
            e['items'] = r['names']
    json.dump(K, open(kj, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # индекс ассетов: группа kits
    ip = os.path.join(ROOT, 'app', 'assets', 'assets-index.json')
    idx = json.load(open(ip, encoding='utf-8'))
    L = []
    for dp, _, fs in os.walk(OUT):
        for fn in fs:
            if fn.endswith('.webp'):
                L.append(os.path.relpath(os.path.join(dp, fn), os.path.join(ROOT, 'app', 'assets')).replace(os.sep, '/'))
    idx['kits'] = sorted(L)
    json.dump(idx, open(ip, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(json.dumps({n: {k: v for k, v in r.items() if k not in ('labels', 'names')} for n, r in rep.items()}, ensure_ascii=False))
