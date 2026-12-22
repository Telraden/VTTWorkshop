# Листы зелий и расходников (ChatGPT, сетка 4×4 на светло-сером #d8d8d8) → app/assets/items/<имя>.webp, 320×320 с прозрачностью.
# Строка листа — вид (форма стекла и цвет жидкости), столбец — ступень 1…4 (размер и отделка). Фон вырезается заливкой от краев клетки,
# относительные размеры ступеней сохраняются (одинаковый масштаб клетки). Список имен — SHEETS ниже.
# Запуск: py tools/potion-sheets-import.py [папка с листами, по умолчанию design/items-potions/source]
# VTT Workshop © Sardor Isakhodjaev
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageFilter

SRC = sys.argv[1] if len(sys.argv) > 1 else 'design/items-potions/source'
OUT = 'app/assets/items'
SHEETS = {
    'sheet-w1': ['potion-health', 'potion-mana', 'potion-antidote', 'potion-poison'],
    'sheet-w2': ['potion-fire', 'potion-frost', 'potion-lightning', 'potion-holy'],
    'sheet-w3': ['potion-dark', 'potion-strength', 'potion-speed', 'potion-endurance'],
    'sheet-w4': ['potion-invisible', 'potion-nightvision', 'potion-cure', 'potion-energy'],
    'sheet-w5': ['elixir', 'tincture', 'ointment', 'powder'],
    'sheet-w6': ['oil', 'scroll-rank', 'bandage', 'flask-travel'],
}
S = 320


def cutout(cell):
    a = np.asarray(cell.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    bg = np.median(np.concatenate([a[:6, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[-6:, -6:].reshape(-1, 3)]), axis=0)
    d = np.abs(a - bg).sum(axis=2)
    cand = d < 38  # близко к фону
    # заливка от краев клетки по связным фоновым пикселям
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
    alpha = Image.fromarray(np.where(seen, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    rgba = cell.convert('RGBA')
    rgba.putalpha(alpha)
    return rgba


names = []
for sheet, kinds in SHEETS.items():
    f = os.path.join(SRC, sheet + '.png')
    if not os.path.exists(f):
        print('нет листа', f)
        continue
    im = Image.open(f).convert('RGB')
    cw, ch = im.width / 4, im.height / 4
    for r, kind in enumerate(kinds):
        for c in range(4):
            cell = im.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))
            o = cutout(cell).resize((S, S), Image.LANCZOS)
            name = f'{kind}-{c + 1}'
            o.save(f'{OUT}/{name}.webp', 'WEBP', quality=92, method=6, exact=True)
            names.append(name)
print('готово', len(names))
json.dump(names, open('design/items-potions/names.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
