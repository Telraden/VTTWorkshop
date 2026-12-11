# Бесшовный край у текстур «атласа» (tile: plain в app/assets/textures.json): при повторе плитки на большой области
# (холмы, пустыня Картографа) на стыках видны прямые швы. Плитка смешивается со своей копией, сдвинутой на половину:
# в середине — исходная картинка, у краев — сдвинутая (ее край — бывшая середина), переход плавный (косинус).
# Перезаписывает файлы на месте (исходники — в git). Запуск: py tools/tex-seamless.py tx_atlas_03 [tx_atlas_10 ...]
# VTT Workshop © Sardor Isakhodjaev
import sys
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'app', 'assets', 'textures')
for tid in sys.argv[1:]:
    p = os.path.join(ROOT, tid + '.webp')
    im = Image.open(p)
    mode = im.mode
    a = np.array(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    rolled = np.roll(np.roll(a, h // 2, 0), w // 2, 1)

    def ramp(n, edge):
        # 0 у края, 1 дальше edge от края
        x = np.arange(n, dtype=np.float32)
        d = np.minimum(x, n - 1 - x) / edge
        return 0.5 - 0.5 * np.cos(np.pi * np.clip(d, 0, 1))

    m = np.minimum.outer(ramp(h, h * 0.22), ramp(w, w * 0.22))[:, :, None]
    out = a * m + rolled * (1 - m)
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(p, 'WEBP', quality=92, method=6)
    print(tid, w, h, mode)
