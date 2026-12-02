# Апскейл мелких картинок без нейросети: Lanczos ×2 + мягкая резкость по цвету (края альфа-канала не трогаются), WebP с прозрачностью.
# Нужен для предметов, обстановки, света, обломков, полов и наборов: на столе и в Картографе их показывают крупнее исходных 128–256 px.
# Размер вдвое больше, пропорции прежние (код считает по отношению сторон). Запуск: py tools/art-upscale.py [папка ...] [--min 600]
# Уже большие файлы (длинная сторона ≥ --min) пропускаются. Исходники для повтора — в git и в design/.
# VTT Workshop © Sardor Isakhodjaev
import glob, os, sys
from PIL import Image, ImageFilter

args = [a for a in sys.argv[1:] if not a.startswith('--')]
mn = 600
if '--min' in sys.argv:
    mn = int(sys.argv[sys.argv.index('--min') + 1])
    args = [a for a in args if a != str(mn)]
dirs = args or ['items', 'props', 'lights', 'rubble', 'floors', 'kits']
done = skip = 0
for d in dirs:
    for f in glob.glob(f'app/assets/{d}/**/*.webp', recursive=True):
        try:
            im = Image.open(f)
            if max(im.size) >= mn:
                skip += 1
                continue
            rgba = im.convert('RGBA')
            w, h = rgba.size
            big = rgba.resize((w * 2, h * 2), Image.LANCZOS)
            rgb, a = big.convert('RGB'), big.getchannel('A')
            rgb = rgb.filter(ImageFilter.UnsharpMask(radius=1.4, percent=70, threshold=2))
            out = Image.merge('RGBA', (*rgb.split(), a))
            out.save(f, 'WEBP', quality=92, method=6, exact=True)
            done += 1
        except Exception as e:
            print('!', f, e)
print('увеличено', done, 'пропущено', skip)
