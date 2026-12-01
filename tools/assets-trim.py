# Убирает обрывки соседних клеток у краев нарезанных картинок (полоса у края, отделенная пустым промежутком).
# Запуск: py -I tools/assets-trim.py [папка ...]  (по умолчанию app/assets/lights и app/assets/props)
import sys, glob
import numpy as np
from PIL import Image
from scipy import ndimage

def bands(occ):
    out, s = [], None
    for i, v in enumerate(occ):
        if v and s is None: s = i
        if not v and s is not None: out.append((s, i)); s = None
    if s is not None: out.append((s, len(occ)))
    return out

def trim(a, axis):
    occ = (a[..., 3] > 110).sum(axis=1 - axis) > 0 if axis == 0 else (a[..., 3] > 110).sum(axis=0) > 0
    B = bands(occ)
    if len(B) < 2: return a, False
    n = len(occ); big = max(B, key=lambda b: b[1] - b[0]); ch = False
    for b in B:
        if b is big: continue
        edge = b[0] <= 1 or b[1] >= n - 1
        if edge and (b[1] - b[0]) < 0.18 * n:
            if axis == 0: a[b[0]:b[1], :, 3] = 0
            else: a[:, b[0]:b[1], 3] = 0
            ch = True
    return a, ch

def edge_bits(a):
    """мелкие плотные куски, касающиеся верхнего или нижнего края и низкие (обрезки соседнего ряда)"""
    m = a[..., 3] > 60
    lab, n = ndimage.label(m)
    if n < 2: return a, False
    H, W = m.shape; sz = ndimage.sum(m, lab, range(1, n + 1)); big = int(np.argmax(sz)) + 1; ch = False
    for i, s2 in enumerate(ndimage.find_objects(lab), start=1):
        if i == big or s2 is None: continue
        h = s2[0].stop - s2[0].start
        if (s2[0].start == 0 or s2[0].stop >= H) and h < 0.12 * H and (s2[1].stop - s2[1].start) > 0.2 * W:
            reg = ndimage.binary_dilation(lab == i, iterations=3)
            a[..., 3] = np.where(reg & ~(lab == big), 0, a[..., 3]); ch = True
    return a, ch

dirs = sys.argv[1:] or ['app/assets/lights', 'app/assets/props']
n = 0
for d in dirs:
    for f in glob.glob(d + '/**/*.webp', recursive=True):
        a = np.array(Image.open(f).convert('RGBA'))
        a, c1 = trim(a, 0)
        a, c2 = trim(a, 1)
        a, c3 = edge_bits(a)
        if c1 or c2 or c3:
            Image.fromarray(a).save(f, 'WEBP', quality=90, method=6)
            n += 1; print('trim', f)
print('исправлено', n)
