# Апскейл фонов листа без нейросети: Lanczos в 2560 px по ширине + мягкая резкость + тонкое зерно (убирает «пластик» и полосы градиентов).
# Классы и расы — из исходных PNG в design/sheet-bg/source (1672×941 → 2560×1440).
# Запуск: py tools/bg-upscale.py   (перезаписывает app/assets/sheet-bg/*.webp)
# VTT Workshop © Sardor Isakhodjaev
import glob, os, random
import numpy as np
from PIL import Image, ImageFilter

SRC = 'design/sheet-bg/source'
OUT = 'app/assets/sheet-bg'


def up(im, w):
    k = w / im.width
    im = im.convert('RGB').resize((w, round(im.height * k)), Image.LANCZOS)
    # резкость: мягкая маска, чтобы не звенели края
    im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=2))
    # зерно ±2: ломает «ступеньки» градиентов после сжатия в WebP
    a = np.asarray(im).astype(np.int16)
    rng = np.random.default_rng(7)
    a = np.clip(a + rng.integers(-2, 3, a.shape[:2] + (1,)), 0, 255).astype(np.uint8)
    return Image.fromarray(a)


n = 0
# все фоны (классы и расы) из исходников design/sheet-bg/source; расы и классы одного формата 16:9
for f in sorted(glob.glob(SRC + '/class-*.png') + glob.glob(SRC + '/race-*.png')):
    name = os.path.splitext(os.path.basename(f))[0]
    im = up(Image.open(f), 2560)
    im.save(f'{OUT}/{name}.webp', 'WEBP', quality=90, method=6)
    n += 1
    print(name, im.size, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')
print('готово', n)
