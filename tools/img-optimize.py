# Пережатие WebP-картинок приложения без видимых потерь: меньше установщик и быстрее загрузка.
# Каждый файл пересохраняется с качеством по папке; результат принимается, только если файл стал меньше на 8% и больше,
# а PSNR к прежнему не ниже порога (по умолчанию 38 дБ, на глаз без разницы); иначе файл остается как есть.
# Уже обработанные файлы записываются в app/assets/.optimized.json (путь → размер после) и повторно не пережимаются
# (чтобы не копить потери). Исходники для перерисовки лежат в design/ и не трогаются.
# Запуск: py tools/img-optimize.py [--dry] [папка ...]   (по умолчанию все папки из QUALITY)
# VTT Workshop © Sardor Isakhodjaev
import glob, io, json, os, sys
sys.stdout.reconfigure(encoding='utf-8')
import numpy as np
from PIL import Image

ROOT = 'app/assets'
MANIFEST = os.path.join(ROOT, '.optimized.json')
# качество WebP по папке (прозрачность сохраняется, размеры не меняются)
QUALITY = {
    'frames': 76,
    'items': 86,
    'props': 84,
    'kits': 84,
    'sheet-bg': 84,
    'textures': 84,
    'lights': 86,
    'rubble': 86,
    'floors': 84,
    'walls': 84,
    'emblems': 86,
    'doll': 86,
    'vfx': 86,
}
MIN_PSNR = 38.0
MIN_GAIN = 0.08

args = [a for a in sys.argv[1:] if not a.startswith('--')]
dry = '--dry' in sys.argv
dirs = args or list(QUALITY)
man = json.load(open(MANIFEST, encoding='utf-8')) if os.path.exists(MANIFEST) else {}


def psnr(a, b):
    a = np.asarray(a.convert('RGBA')).astype(np.float32)
    b = np.asarray(b.convert('RGBA')).astype(np.float32)
    m = ((a - b) ** 2).mean()
    return 99.0 if m == 0 else 10 * np.log10(255.0**2 / m)


before = after = n = skipped = kept = 0
for d in dirs:
    q = QUALITY.get(d, 84)
    print('папка', d, flush=True)
    for f in sorted(glob.glob(f'{ROOT}/{d}/**/*.webp', recursive=True)):
        key = os.path.relpath(f, ROOT).replace('\\', '/')
        size = os.path.getsize(f)
        if man.get(key) == size:
            skipped += 1
            before += size
            after += size
            continue
        try:
            im = Image.open(f)
            im.load()
            rgba = im.convert('RGBA')
        except Exception as e:
            print('!', key, e)
            continue
        buf = io.BytesIO()
        rgba.save(buf, 'WEBP', quality=q, method=4, exact=True)
        data = buf.getvalue()
        before += size
        if len(data) <= size * (1 - MIN_GAIN) and psnr(rgba, Image.open(io.BytesIO(data))) >= MIN_PSNR:
            after += len(data)
            n += 1
            if not dry:
                with open(f, 'wb') as o:
                    o.write(data)
                man[key] = len(data)
        else:
            after += size
            kept += 1
            if not dry:
                man[key] = size
    if not dry:
        with open(MANIFEST, 'w', encoding='utf-8') as o:
            json.dump(man, o, ensure_ascii=False, indent=0, sort_keys=True)
if not dry:
    with open(MANIFEST, 'w', encoding='utf-8') as o:
        json.dump(man, o, ensure_ascii=False, indent=0, sort_keys=True)
# миниатюры фонов листа для плиток «Оформление листа» (480 px по ширине): плитки не тянут полные 2560×1440
os.makedirs(f'{ROOT}/sheet-bg/thumb', exist_ok=True)
if not dry:
    for f in sorted(glob.glob(f'{ROOT}/sheet-bg/*.webp')):
        if f.endswith('-cold.webp'):
            continue
        im = Image.open(f).convert('RGB')
        im.resize((480, round(im.height * 480 / im.width)), Image.LANCZOS).save(f'{ROOT}/sheet-bg/thumb/{os.path.basename(f)}', 'WEBP', quality=78, method=6)
print(f'пережато {n}, оставлено как есть {kept}, уже обработано {skipped}')
print(f'было {before / 1048576:.1f} МБ → стало {after / 1048576:.1f} МБ (−{(before - after) / 1048576:.1f} МБ)')
