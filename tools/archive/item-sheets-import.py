# Листы иконок предметов «WoW-серьезный» стиль (ChatGPT, 4×4 на светло-сером #d8d8d8) → app/assets/items/<имя>.webp, 320×320 с прозрачностью.
# Какой лист какие 16 имен содержит (слева направо, сверху вниз) — design/items-wow/sheets.json. Листы — design/items-wow/source/<лист>.png.
# Фон вырезается заливкой от краев клетки; новые имена дописываются в app/assets/items/list.json.
# Запуск: py tools/item-sheets-import.py [лист ...]   (без аргументов — все найденные листы)
# VTT Workshop © Sardor Isakhodjaev
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

SRC = 'design/items-wow/source'
OUT = 'app/assets/items'
S = 320
SHEETS = json.load(open('design/items-wow/sheets.json', encoding='utf-8'))


def cutout(cell):
    a = np.asarray(cell.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    bg = np.median(np.concatenate([a[:6, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[-6:, -6:].reshape(-1, 3)]), axis=0)
    cand = np.abs(a - bg).sum(axis=2) < 34
    seen = np.zeros((h, w), bool)
    stack = [(y, x) for y in (0, h - 1) for x in range(w)] + [(y, x) for x in (0, w - 1) for y in range(h)]
    stack = [p for p in stack if cand[p]]
    for p in stack:
        seen[p] = True
    while stack:
        y, x = stack.pop()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and cand[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                stack.append((ny, nx))
    # просветы внутри предмета (между плечами лука, петлей аркана): крупные замкнутые области цвета фона тоже прозрачны
    rest = cand & ~seen
    lab = np.zeros((h, w), bool)
    for y0, x0 in zip(*np.nonzero(rest)):
        if lab[y0, x0]:
            continue
        comp, st = [], [(y0, x0)]
        lab[y0, x0] = True
        while st:
            y, x = st.pop()
            comp.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and rest[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = True
                    st.append((ny, nx))
        if len(comp) > 500:
            for y, x in comp:
                seen[y, x] = True
    alpha = Image.fromarray(np.where(seen, 0, 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    rgba = cell.convert('RGBA')
    rgba.putalpha(alpha)
    return rgba


want = sys.argv[1:] or list(SHEETS)
done = []
for sheet in want:
    f = os.path.join(SRC, sheet + '.png')
    if not os.path.exists(f):
        print('нет листа', sheet)
        continue
    im = Image.open(f).convert('RGB')
    cw, ch = im.width / 4, im.height / 4
    for i, name in enumerate(SHEETS[sheet]):
        r, c = divmod(i, 4)
        cell = im.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))
        cutout(cell).resize((S, S), Image.LANCZOS).save(f'{OUT}/{name}.webp', 'WEBP', quality=92, method=6, exact=True)
        done.append(name)
p = f'{OUT}/list.json'
L = set(json.load(open(p, encoding='utf-8'))) | set(done)
open(p, 'w', encoding='utf-8', newline='').write(json.dumps(sorted(L), ensure_ascii=False, separators=(',', ':')))
print('готово', len(done))
