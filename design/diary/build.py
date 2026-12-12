"""Готовые файлы «дневника» из source/ в out/: бесшовные страницы, линовка, нарезка листов декора.

Запуск: py design/diary/build.py
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'source')
OUT = os.path.join(HERE, 'out')


def load(name, mode='RGB'):
    return np.asarray(Image.open(os.path.join(SRC, name)).convert(mode)).astype(np.float32)


def save(arr, *parts):
    p = os.path.join(OUT, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(p, optimize=True)
    return p


def flatten(img, sigma=120):
    """Убирает крупные перепады света (темные края, пятна света), мелкая фактура остается."""
    low = ndimage.gaussian_filter(img, sigma=(sigma, sigma, 0), mode='wrap')
    mean = img.reshape(-1, 3).mean(0)
    return img / np.maximum(low, 1) * mean


def seamless(img):
    """Склейка краев: смесь с картинкой, сдвинутой на половину, сначала по x, потом по y."""
    h, w = img.shape[:2]
    for axis, n in ((1, w), (0, h)):
        t = np.arange(n, dtype=np.float32)
        wt = 1 - np.abs(2 * t / (n - 1) - 1)          # 0 на краях, 1 в середине
        wt = np.clip(wt * 1.6, 0, 1) ** 1.5             # шире середина, мягче переход
        shape = [1, 1, 1]
        shape[axis] = n
        wt = wt.reshape(shape)
        rolled = np.roll(img, n // 2, axis=axis)
        img = img * wt + rolled * (1 - wt)
    return img


def page(name, out_name, size=1024):
    img = seamless(flatten(load(name)))
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    p = os.path.join(OUT, out_name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, optimize=True)
    return np.asarray(im).astype(np.float32)


def lined(base, out_name, lines=32, color=(120, 85, 50), alpha=0.22):
    """Линовка поверх бесшовной страницы: шаг делит высоту, поэтому плитка не ломается."""
    img = base.copy()
    h = img.shape[0]
    step = h / lines
    y = np.arange(h, dtype=np.float32)
    d = np.abs(((y - step * 0.7) % step) - 0)
    d = np.minimum(d, step - d)
    a = np.clip(1.2 - d, 0, 1) * alpha                 # линия толщиной ~2 px
    a = a[:, None, None]
    img = img * (1 - a) + np.array(color, np.float32) * a
    return save(img, out_name)


def slice_sheet(name, folder, names, min_area=1500, gap=14):
    """Режет прозрачный лист на отдельные PNG по связным областям (близкие части склеиваются)."""
    rgba = np.asarray(Image.open(os.path.join(SRC, name)).convert('RGBA'))
    mask = rgba[..., 3] > 24
    grown = ndimage.binary_dilation(mask, iterations=gap)
    lab, n = ndimage.label(grown)
    boxes = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        part = (lab[sl] == i) & mask[sl]
        if part.sum() < min_area:
            continue
        ys, xs = np.nonzero(part)
        y0, y1 = sl[0].start + ys.min(), sl[0].start + ys.max() + 1
        x0, x1 = sl[1].start + xs.min(), sl[1].start + xs.max() + 1
        boxes.append((y0, x0, y1, x1, i))
    # порядок: строками сверху вниз, в строке слева направо
    boxes.sort(key=lambda b: (round((b[0] + b[2]) / 2 / 120), b[1]))
    res = []
    for k, (y0, x0, y1, x1, i) in enumerate(boxes):
        crop = rgba[y0:y1, x0:x1].copy()
        keep = (lab[y0:y1, x0:x1] == i)
        crop[..., 3] = np.where(keep, crop[..., 3], 0)
        nm = names[k] if k < len(names) else f'part-{k + 1:02d}'
        p = os.path.join(OUT, folder, nm + '.png')
        os.makedirs(os.path.dirname(p), exist_ok=True)
        Image.fromarray(crop).save(p, optimize=True)
        res.append((nm, x1 - x0, y1 - y0))
    return res


if __name__ == '__main__':
    import json, sys
    a = page('diary-A-parchment-page.webp', 'A/page.png')
    lined(a, 'A/page-lined.png')
    page('diary-B-frost-page.webp', 'B/page.png')
    page('diary-C-field-page.webp', 'C/page.png')
    names = json.load(open(os.path.join(HERE, 'slices.json'), encoding='utf-8')) if os.path.exists(os.path.join(HERE, 'slices.json')) else {}
    for st, sheet, gap in (('A/decor', 'diary-A-ornaments-sheet.webp', 14), ('A/kit', 'diary-A-sheet-kit.webp', 4),
                           ('B/decor', 'diary-B-frost-ornaments-sheet.webp', 4), ('B/kit', 'diary-B-sheet-kit.webp', 4),
                           ('C/decor', 'diary-C-field-ornaments-sheet.webp', 4), ('C/kit', 'diary-C-sheet-kit.webp', 4)):
        print(sheet, slice_sheet(sheet, st, names.get(sheet, []), gap=gap))
    for st, cover in (('A', 'diary-A-leather-cover.webp'), ('B', 'diary-B-frost-cover.webp'), ('C', 'diary-C-field-cover.webp')):
        Image.open(os.path.join(SRC, cover)).convert('RGB').save(os.path.join(OUT, st, 'cover.png'), optimize=True)
    Image.open(os.path.join(SRC, 'diary-A-stains-overlay-v2.webp')).save(os.path.join(OUT, 'A', 'stains.png'), optimize=True)


# рамка поля «9 частей» для border-image: уголки field-square, кромки — ровный кусок между уголком и серединой
# (украшение посередине кромки не растягивается), середина — внутренность рамки; уголок в файле FRAME_C px
FRAME_C = 48


def frame9(st, k=0.26, mid=12):
    im = Image.open(os.path.join(OUT, st, 'kit', 'field-square.png')).convert('RGBA')
    w, h = im.size
    c = round(min(w, h) * k)
    at = lambda n: round(c + (n - 2 * c) * 0.18)  # ровный участок кромки
    o = Image.new('RGBA', (2 * c + mid, 2 * c + mid))
    for (x, y) in ((0, 0), (w - c, 0), (0, h - c), (w - c, h - c)):
        o.paste(im.crop((x, y, x + c, y + c)), (0 if x == 0 else c + mid, 0 if y == 0 else c + mid))
    ex, ey = at(w), at(h)
    o.paste(im.crop((ex, 0, ex + 2, c)).resize((mid, c)), (c, 0))
    o.paste(im.crop((ex, h - c, ex + 2, h)).resize((mid, c)), (c, c + mid))
    o.paste(im.crop((0, ey, c, ey + 2)).resize((c, mid)), (0, c))
    o.paste(im.crop((w - c, ey, w, ey + 2)).resize((c, mid)), (c + mid, c))
    cx, cy = w // 2, h // 2
    o.paste(im.crop((cx - 2, cy - 2, cx + 2, cy + 2)).resize((mid, mid)), (c, c))
    s = FRAME_C / c
    o = o.resize((round(o.width * s), round(o.height * s)), Image.LANCZOS)
    dst = os.path.join(OUT, st, 'kit', 'frame.png')
    o.save(dst, optimize=True)
    return dst


# --- рабочие размеры для приложения: app/assets/diary/<a|b|c>/ (WebP) ---
APP = os.path.join(HERE, '..', '..', 'app', 'assets', 'diary')
APP_SIZES = {
    'page.png': (1024, None), 'stains.png': (1024, None),
    'decor/corner-tl.png': (160, None), 'decor/corner-tr.png': (160, None),
    'decor/corner-bl.png': (160, None), 'decor/corner-br.png': (160, None),
    'decor/ribbon.png': (None, 360), 'decor/tape.png': (300, None), 'decor/divider-long.png': (900, None),
    'kit/header.png': (900, None), 'kit/frame.png': (None, None), 'kit/medallion.png': (160, None), 'kit/check-on.png': (64, None), 'kit/check-off.png': (64, None),
}


def export_app():
    out = []
    for st in 'ABC':
        for rel, (w, h) in APP_SIZES.items():
            src = os.path.join(OUT, st, rel)
            if not os.path.exists(src):
                continue
            im = Image.open(src)
            if w and im.width > w:
                im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
            if h and im.height > h:
                im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
            dst = os.path.join(APP, st.lower(), os.path.basename(rel).replace('.png', '.webp'))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            im.save(dst, quality=86, method=6) if im.mode == 'RGB' else im.save(dst, quality=90, method=6)
            out.append((dst, os.path.getsize(dst)))
    return out


if __name__ == '__main__':
    for st in 'ABC':
        frame9(st)
    for p, n in export_app():
        print(os.path.relpath(p, APP), n // 1024, 'KB')
