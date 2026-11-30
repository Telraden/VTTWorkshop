# Импорт наборов для карт (дома, стены, башни, площади, дороги, мосты, причалы, рынок, мебель, свет, природа, декор)
# из листов design/tex/source/kits/<набор>.(png|webp|jpg) в app/assets/kits/<набор>/<ракурс>/<раздел>/NN.webp.
# Лист: темный фон, разделы в рамках, у каждого раздела плашка-заголовок. Предметы находятся сами: темный фон и рамки
# отбрасываются, плашки заголовков становятся границами разделов, каждый предмет относится к ближайшему заголовку над ним.
# Разделы и ракурсы по листам задает design/tex/source/kits/kits.json: { "<набор>": { "views": ["iso", "top"] или ["top"],
# "sections": [[название раздела по порядку заголовков], ...] } }. Без описания разделы называются «раздел-N».
# Отдельно сохраняется картинка с разметкой (design/tex/source/kits/check/<набор>.png) — проверить глазами.
# Запуск: py tools/kits-import.py [имя набора]
# VTT Workshop © Sardor Isakhodjaev
import json
import os
import re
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
        if min(w, h) <= 10 or (fill < 0.12 and max(w, h) > 160):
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


def section(item, heads, H):
    cx, cy = (item[0] + item[2]) / 2, (item[1] + item[3]) / 2
    best, by = -1, -1
    for i, h in enumerate(heads):
        if h[3] <= cy and h[1] > by:
            # заголовок над предметом: по ширине раздел обычно шире плашки — запас в обе стороны
            ext = (h[2] - h[0]) * 1.6 + 0.05 * H
            if h[0] - ext <= cx <= h[2] + ext:
                best, by = i, h[1]
    return best


def run(name, path, cfg):
    im = Image.open(path).convert('RGBA')
    W, H = im.size
    bg, heads, items = analyze(im)
    a = np.array(im)
    a[..., 3] = np.where(bg, 0, a[..., 3])
    clean = Image.fromarray(a)
    views = cfg.get('views') or ['top']
    names = cfg.get('sections') or []
    count = {}
    dbg = im.convert('RGB').copy()
    d = ImageDraw.Draw(dbg)
    for j, h in enumerate(heads):
        d.rectangle(h, outline=(255, 60, 60), width=2)
        d.text((h[0] + 2, h[1] + 2), str(j), fill=(255, 255, 0))
    for b in items:
        s = section(b, heads, H)
        # ракурс: на двойном листе левая половина — изометрия, правая — вид сверху
        v = views[0] if len(views) == 1 else views[0 if (b[0] + b[2]) / 2 < W / 2 else 1]
        sec = names[s] if 0 <= s < len(names) else f'раздел-{s + 1}'
        key = (v, sec)
        count[key] = count.get(key, 0) + 1
        c = clean.crop((max(0, b[0] - 2), max(0, b[1] - 2), min(W, b[2] + 2), min(H, b[3] + 2)))
        bb = c.getbbox()
        if bb:
            c = c.crop(bb)
        save(c, os.path.join(OUT, name, v, sec, f'{count[key]:02d}.webp'))
        d.rectangle(b, outline=(60, 220, 255), width=2)
        d.text((b[0] + 2, b[1] + 2), str(s), fill=(60, 255, 120))
    os.makedirs(CHECK, exist_ok=True)
    dbg.save(os.path.join(CHECK, name + '.png'))
    return {'заголовков': len(heads), 'предметов': len(items), 'разделов': len(count)}


if __name__ == '__main__':
    cfgp = os.path.join(SRC, 'kits.json')
    CFG = json.load(open(cfgp, encoding='utf-8')) if os.path.exists(cfgp) else {}
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    rep = {}
    for f in sorted(os.listdir(SRC)):
        m = re.match(r'(.+)\.(png|webp|jpe?g)$', f, re.I)
        if not m or (only and m.group(1) != only):
            continue
        rep[m.group(1)] = run(m.group(1), os.path.join(SRC, f), CFG.get(m.group(1), {}))
    print(json.dumps(rep, ensure_ascii=False))
