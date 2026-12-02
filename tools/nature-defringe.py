# Убирает светлую кайму вокруг предметов набора nature (kits/nature/top): фон листа (светло-серый, малонасыщенный), связанный с краем картинки,
# становится прозрачным, а вместо него рисуется своя мягкая темная тень со сдвигом. Декали (кровь, сажа, руны) не трогаются: они полупрозрачные по замыслу.
# Запуск: py tools/nature-defringe.py [--src <папка с исходными разделами>] [раздел ...]; по умолчанию trees roofs terrain camp crypt, исходники — те же файлы.
# VTT Workshop © Sardor Isakhodjaev
import glob, os, sys
import numpy as np
from PIL import Image, ImageFilter

args = sys.argv[1:]
src = None
if '--src' in args:
    i = args.index('--src')
    src = args[i + 1]
    args = args[:i] + args[i + 2:]
secs = args or ['trees', 'roofs', 'terrain', 'camp', 'crypt']


def flood(cand):
    """Связанная с краем картинки часть маски cand."""
    h, w = cand.shape
    reg = np.zeros_like(cand)
    reg[0, :] = cand[0, :]; reg[-1, :] = cand[-1, :]; reg[:, 0] = cand[:, 0]; reg[:, -1] = cand[:, -1]
    for _ in range(max(h, w) * 2):
        n = reg.copy()
        n[1:, :] |= reg[:-1, :]; n[:-1, :] |= reg[1:, :]; n[:, 1:] |= reg[:, :-1]; n[:, :-1] |= reg[:, 1:]
        n &= cand
        if (n == reg).all():
            break
        reg = n
    return reg


n = 0
for sec in secs:
    for f in glob.glob(f'app/assets/kits/nature/top/{sec}/*.webp'):
        s = os.path.join(src, sec, os.path.basename(f)) if src else f
        im = Image.open(s).convert('RGBA')
        a = np.asarray(im).astype(np.float32)
        al = a[..., 3]
        lum = a[..., :3].mean(axis=2)
        sat = a[..., :3].max(axis=2) - a[..., :3].min(axis=2)
        # фон листа и его тень: нейтрально-серые пикселы (насыщенность почти 0), у самого предмета оттенок есть
        cand = (al < 30) | ((lum > 95) & (sat < 7)) | ((al < 250) & (lum > 90) & (sat < 20))
        bg = flood(cand)
        obj = ~bg & (al > 20)
        # кромка объекта на 1 пиксель мягче
        m = Image.fromarray((obj * 255).astype(np.uint8), 'L')
        m_soft = m.filter(ImageFilter.GaussianBlur(0.7))
        rgb = Image.fromarray(a[..., :3].astype(np.uint8), 'RGB')
        # тень: размытая маска объекта, сдвиг вправо-вниз
        sh = m.filter(ImageFilter.GaussianBlur(3.2))
        sh_arr = np.asarray(sh).astype(np.float32) * 0.5
        sh_arr = np.roll(np.roll(sh_arr, 4, axis=0), 3, axis=1)
        sh_im = Image.new('RGBA', im.size, (8, 8, 8, 0))
        sh_im.putalpha(Image.fromarray(sh_arr.astype(np.uint8), 'L'))
        obj_im = rgb.convert('RGBA')
        obj_im.putalpha(m_soft)
        out = Image.alpha_composite(sh_im, obj_im)
        out.save(f, 'WEBP', quality=92, method=6, exact=True)
        n += 1
print('обработано', n)
