# Холодные версии фонов листа: class-*.webp и race-*.webp → *-cold.webp. Оригинал остается как есть («Оригинал» в попапе палитры),
# холодный вариант — двухцветная раскраска по яркости (глубокий синий → ледяной голубой) с 25% исходных красок, чтобы цвет класса угадывался.
# Запуск: py tools/bg-cold.py   (после замены оригиналов нужно запускать заново)
# VTT Workshop © Sardor Isakhodjaev
import glob, os
import numpy as np
from PIL import Image

D = 'app/assets/sheet-bg'
LO = np.array([6, 14, 26], dtype=np.float32)
MID = np.array([22, 78, 118], dtype=np.float32)
HI = np.array([170, 222, 240], dtype=np.float32)
n = 0
for f in sorted(glob.glob(f'{D}/*.webp')):
    if f.endswith('-cold.webp'):
        continue
    im = Image.open(f).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11) / 255.0
    lum = np.clip((lum - 0.03) / 0.9, 0, 1) ** 0.9
    t = lum[..., None]
    duo = np.where(t < 0.5, LO + (MID - LO) * (t / 0.5), MID + (HI - MID) * ((t - 0.5) / 0.5))
    out = np.clip(duo * 0.75 + a * 0.25, 0, 255).astype(np.uint8)
    o = f[:-5] + '-cold.webp'
    Image.fromarray(out).save(o, 'WEBP', quality=90, method=6)
    n += 1
    print(os.path.basename(o), os.path.getsize(o) // 1024, 'KB')
print('холодных вариантов', n)
