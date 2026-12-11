# Убирает черные пятна-тени у картинок набора «Природа и обстановка (сверху)» (деревья, кусты, валуны, лагерь, склеп):
# на песке и траве они выглядят черными кляксами. Стираются крупные почти черные пятна (все каналы темнее порога) и
# обрывки, оторванные от предмета; темные линии самого рисунка (контуры, щели) светлее порога и остаются.
# Картинки переписываются на месте (исходники — в git). Запуск: py tools/shadow-clean.py [файлы .webp...]
# VTT Workshop © Sardor Isakhodjaev
import sys
import glob
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..', 'app', 'assets', 'kits', 'nature', 'top')
files = sys.argv[1:] or sorted(
    f for d in ('trees', 'terrain', 'camp', 'crypt') for f in glob.glob(os.path.join(ROOT, d, '*.webp'))
)


def clean(p):
    a = np.array(Image.open(p).convert('RGBA'))
    rgb = a[:, :, :3].astype(int)
    al = a[:, :, 3].astype(np.float32)
    black = (rgb.max(2) < 40) & (al > 40)
    # только крупные пятна: тень, а не тонкая линия рисунка
    lab, n = ndimage.label(ndimage.binary_opening(black, structure=np.ones((3, 3))))
    big = np.zeros_like(black)
    # пятно тени лежит у края предмета (рядом прозрачное); темные места внутри листвы не трогаются
    clear = ndimage.binary_dilation(al < 10, iterations=6)
    for i in range(1, n + 1):
        m = lab == i
        if m.sum() > a.shape[0] * a.shape[1] * 0.002 and (m & clear).any():
            big |= m
    big = ndimage.binary_dilation(big, iterations=4) & (rgb.max(2) < 70)
    new = np.where(big, 0, al)
    # тонкие линии рамки и обрывки соседних клеток: размыкание отрывает линии в 1–3 пикселя, остаются заметные части
    # (не меньше 3% самой большой), край возвращается расширением
    core = ndimage.binary_opening(new > 128, structure=np.ones((5, 5)))
    lab, n = ndimage.label(core)
    if n:
        sizes = ndimage.sum(core, lab, range(1, n + 1))
        body = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.03])
        keep = ndimage.binary_dilation(body, structure=np.ones((7, 7)))
        new = np.where(keep, new, 0)
    removed = int(((al > 40) & (new <= 40)).sum())
    a[:, :, 3] = new.astype(np.uint8)
    a[new == 0, :3] = 0
    Image.fromarray(a).save(p, 'WEBP', quality=92, method=6)
    return removed


for f in files:
    print(os.path.basename(os.path.dirname(f)) + '/' + os.path.basename(f), clean(f))
