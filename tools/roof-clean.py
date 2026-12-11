# Убирает остатки рамок и теней у картинок зданий (крыши «Природа и обстановка», здания набора «Гоблины» сверху):
# остается только само здание — самая большая плотная часть картинки; тонкие линии рамки по краям, обрывки соседних клеток
# и полупрозрачная тень снизу стираются. Края здания сглажены на 1–2 пикселя. Картинки переписываются на месте (исходники — в git).
# Запуск: py tools/roof-clean.py [файлы .webp...]; без файлов — все крыши и гоблинские здания.
# VTT Workshop © Sardor Isakhodjaev
import sys
import glob
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..', 'app', 'assets', 'kits')
files = sys.argv[1:] or sorted(glob.glob(os.path.join(ROOT, 'nature', 'top', 'roofs', '*.webp')) + glob.glob(os.path.join(ROOT, 'goblins', 'top', 'houses', '*.webp')))


def clean(p):
    im = Image.open(p).convert('RGBA')
    a = np.array(im)
    al = a[:, :, 3].astype(np.float32)
    solid = al > 160
    # размыкание: тонкие линии рамки (1–3 пикселя) отрываются от здания
    k = max(2, round(min(a.shape[:2]) / 60))
    core = ndimage.binary_opening(solid, structure=np.ones((2 * k + 1, 2 * k + 1)))
    lab, n = ndimage.label(core)
    if n == 0:
        return 0
    sizes = ndimage.sum(core, lab, range(1, n + 1))
    body = lab == (1 + int(np.argmax(sizes)))
    # здание с запасом на исходный край (без размыкания) и мягкая кромка
    keep = ndimage.binary_dilation(body, structure=np.ones((2 * k + 3, 2 * k + 3))) & (al > 0)
    soft = ndimage.gaussian_filter(keep.astype(np.float32), 0.8)
    new = np.minimum(al, np.where(keep, al, soft * al))
    removed = int(((al > 32) & (new <= 32)).sum())
    a[:, :, 3] = new.astype(np.uint8)
    a[new == 0, :3] = 0
    # обрезка до здания
    ys, xs = np.nonzero(a[:, :, 3] > 8)
    out = Image.fromarray(a).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    out.save(p, 'WEBP', quality=92, method=6)
    return removed, im.size, out.size


for f in files:
    r = clean(f)
    print(os.path.basename(os.path.dirname(f)) + '/' + os.path.basename(f), r)
