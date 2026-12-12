# Холодные версии фонов листа: class-*.webp и race-*.webp → *-cold.webp. Оригинал остается как есть («Оригинал» в попапе палитры).
# Картинка та же, меняются только цвета: теплые оттенки (красный, оранжевый, желтый) сдвигаются в холодные (индиго, синий, бирюзовый),
# холодные и зеленые остаются как были; насыщенность и яркость сохраняются, поэтому цвет класса и детали не теряются.
# Запуск: py tools/bg-cold.py --force
# 11.12.2026: холодные фоны в приложении теперь рисованные (паладин и народы, исходники — design/sheet-bg/source/cold), а холодные
# полосы девяти классов убраны по решению автора. Скрипт перезаписал бы рисованные картинки сдвигом оттенка, поэтому без --force
# не запускается; список фонов с холодным вариантом — BG_COLD в app/util-themes.js.
# VTT Workshop © Sardor Isakhodjaev
import glob, os, sys
import numpy as np
from PIL import Image

if '--force' not in sys.argv:
    sys.exit('bg-cold.py: холодные фоны рисованные, скрипт перезапишет их. Запуск только с --force.')

D = 'app/assets/sheet-bg'
# теплый диапазон оттенка (градусы): от -45 (пурпурно-красный) до 80 (желто-зеленый) → переносится на 250…170 (индиго → бирюза)
W0, W1 = -45.0, 80.0
C0, C1 = 250.0, 172.0


def to_cold(rgb):
    a = rgb.astype(np.float32) / 255.0
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(-1)
    mn = a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = np.where(m & (mx == r), ((g - b) / np.where(m, d, 1)) % 6, 0)
    gc = np.where(m & (mx == g) & (mx != r), (b - r) / np.where(m, d, 1) + 2, 0)
    bc = np.where(m & (mx == b) & (mx != r) & (mx != g), (r - g) / np.where(m, d, 1) + 4, 0)
    h = (rc + gc + bc) * 60.0
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1), 0)
    v = mx
    hw = np.where(h > 180, h - 360, h)  # -180..180
    inw = (hw >= W0) & (hw <= W1)
    t = np.clip((hw - W0) / (W1 - W0), 0, 1)
    new = C0 + (C1 - C0) * t
    # плавный край: у границ диапазона сдвиг ослабляется
    edge = np.clip(np.minimum(hw - W0, W1 - hw) / 18.0, 0, 1)
    wgt = np.where(inw, edge, 0) * np.clip(s * 2.2, 0, 1)
    h2 = np.where(wgt > 0, (h * (1 - wgt) + ((new + 360) % 360) * wgt), h)
    # круговое смешение: считаем через разницу, чтобы не шло через весь круг
    dh = ((new - h + 540) % 360) - 180
    h2 = (h + dh * wgt) % 360
    # приглушаем яркость теплых бликов чуть-чуть, чтобы синее не слепило
    v2 = v * (1 - 0.08 * wgt)
    s2 = np.clip(s * (1 + 0.10 * wgt), 0, 1)
    hh = h2 / 60.0
    i = np.floor(hh).astype(int) % 6
    f = hh - np.floor(hh)
    p = v2 * (1 - s2)
    q = v2 * (1 - s2 * f)
    tt = v2 * (1 - s2 * (1 - f))
    out = np.zeros_like(a)
    for k, (rr, gg, bb) in enumerate([(v2, tt, p), (q, v2, p), (p, v2, tt), (p, q, v2), (tt, p, v2), (v2, p, q)]):
        sel = i == k
        out[..., 0] = np.where(sel, rr, out[..., 0])
        out[..., 1] = np.where(sel, gg, out[..., 1])
        out[..., 2] = np.where(sel, bb, out[..., 2])
    return np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)


n = 0
for f in sorted(glob.glob(f'{D}/*.webp')):
    if f.endswith('-cold.webp'):
        continue
    im = Image.open(f).convert('RGB')
    out = to_cold(np.asarray(im))
    o = f[:-5] + '-cold.webp'
    Image.fromarray(out).save(o, 'WEBP', quality=90, method=6)
    n += 1
    print(os.path.basename(o), os.path.getsize(o) // 1024, 'KB')
print('холодных вариантов', n)
