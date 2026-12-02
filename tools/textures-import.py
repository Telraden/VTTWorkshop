# Текстуры для кисти «Пол» и «Область» Картографа (материалы, а не предметы): из app/assets/floors, walls и
# листа «Атлас мира» (kits/world-atlas: textures, water). Края с рамкой листа срезаются, чтобы при замощении
# не было швов; картинки пишутся в app/assets/textures/*.webp, список — app/assets/textures.json.
# Запуск: py tools/textures-import.py [--sheet]   (--sheet: контрольный лист в scratchpad не пишется, путь — TEMP)
import io
import json
import os
import re
import sys

import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
A = os.path.join(ROOT, 'app', 'assets')
OUT = os.path.join(A, 'textures')
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.endswith('.webp'):
        os.remove(os.path.join(OUT, f))

STYLE_RU = {
    'belf': 'эльфы крови', 'draenei': 'дренеи', 'dwarf': 'дворфы', 'fel': 'скверна', 'goblin': 'гоблины',
    'human': 'люди', 'nelf': 'ночные эльфы', 'orc': 'орки', 'scifi': 'будущее', 'undead': 'нежить', 'void': 'бездна',
}
GENERIC_RU = {
    'brick': 'Кирпич', 'cobble': 'Брусчатка', 'dirt': 'Земля', 'metal': 'Металл', 'ornate': 'Орнамент',
    'sand': 'Песок', 'stone': 'Камень', 'tiles': 'Плитка', 'wood': 'Дерево',
}
# Атлас мира, лист «textures» (по порядку 01–16): что нарисовано на плитке
ATLAS_TEX = ['Трава', 'Земля', 'Сухая глина', 'Песок', 'Булыжник светлый', 'Булыжник бурый', 'Снег', 'Лед',
             'Мох и дерн', 'Темная земля', 'Заросшая брусчатка', 'Брусчатка', 'Камень', 'Камень темный', 'Лава', 'Скверна']
ATLAS_WATER = ['Вода', 'Вода светлая', 'Глубокая вода', 'Мелководье', None, 'Озерная вода']


# названия стен — как в app/wall-mats.js
WALL_RU = {
    'bone': 'Кость', 'brick': 'Кирпич', 'clay': 'Глина', 'copper': 'Медь с патиной', 'darkwood': 'Темное дерево с оковкой',
    'fieldstone': 'Полевой камень', 'gothic': 'Готическая кладка', 'ice': 'Лед', 'lava': 'Вулканический камень',
    'logs': 'Бревна', 'marble': 'Мрамор', 'ornate': 'Отделанный металл', 'rubblestone': 'Бутовый камень',
    'ruins': 'Древняя кладка', 'sandstone': 'Песчаник', 'steel': 'Сталь', 'wattle': 'Плетень', 'wood': 'Дерево',
}


def safe(s):
    return re.sub(r'[^a-z0-9]+', '_', s.lower()).strip('_')


items = []


def seamless(im):
    # бесшовная ли плитка: стык правого края с левым (и нижнего с верхним) не заметнее обычного шага между соседними столбцами
    a = np.asarray(im.convert('L'), dtype=float)
    def edge(x):
        e = np.abs(x[:, 0] - x[:, -1]).mean()
        inner = np.abs(np.diff(x, axis=1)).mean() or 1
        return e / inner
    return bool(max(edge(a), edge(a.T)) < 1.8)


def put(src, id_, name, cat, crop, maxside=384):
    im = Image.open(os.path.join(A, src)).convert('RGBA')
    w, h = im.size
    cx, cy = crop
    im = im.crop((round(w * cx), round(h * cy), round(w * (1 - cx)), round(h * (1 - cy))))
    if max(im.size) > maxside:
        k = maxside / max(im.size)
        im = im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS)
    # плитка непрозрачная: прозрачные края (если остались) заливаются средним цветом
    bg = Image.new('RGBA', im.size, tuple(int(x) for x in im.resize((1, 1), Image.BOX).getpixel((0, 0))[:3]) + (255,))
    bg.alpha_composite(im)
    bg.convert('RGB').save(os.path.join(OUT, id_ + '.webp'), 'WEBP', quality=88)
    items.append({'id': id_, 'src': 'textures/' + id_ + '.webp', 'name': name, 'cat': cat, 'ar': round(bg.size[0] / bg.size[1], 3),
                  # плитки по стилю — готовые клетки пола (рамка у края): кладутся как есть; остальное зеркалится, если стык заметен
                  'tile': 'plain' if cat.startswith('Полы: ') or seamless(bg.convert('RGB')) else 'mirror'})


# общие полы
for f in sorted(os.listdir(os.path.join(A, 'floors'))):
    p = os.path.join(A, 'floors', f)
    if os.path.isfile(p) and f.endswith('.webp'):
        k = f[:-5]
        put('floors/' + f, 'tx_floor_' + safe(k), GENERIC_RU.get(k, k), 'Полы и земля', (0.02, 0.02))
# полы по стилю
for st in sorted(STYLE_RU):
    d = os.path.join(A, 'floors', st)
    if not os.path.isdir(d):
        continue
    for f in sorted(os.listdir(d), key=lambda x: int(re.sub(r'\D', '', x) or 0)):
        n = re.sub(r'\D', '', f)
        put('floors/%s/%s' % (st, f), 'tx_floor_%s_%s' % (st, n), 'Узор %s' % n, 'Полы: ' + STYLE_RU[st], (0.04, 0.04))
# атлас мира: плитки грунта и вода (рамка листа срезана)
for i, nm in enumerate(ATLAS_TEX, 1):
    put('kits/world-atlas/top/textures/%02d.webp' % i, 'tx_atlas_%02d' % i, nm, 'Земля и местность', (0.13, 0.13))
for i, nm in enumerate(ATLAS_WATER, 1):
    if nm:
        put('kits/world-atlas/top/water/%02d.webp' % i, 'tx_water_%02d' % i, nm, 'Земля и местность', (0.14, 0.14))
# стены полосами
for f in sorted(os.listdir(os.path.join(A, 'walls'))):
    if f.endswith('.webp') and Image.open(os.path.join(A, 'walls', f)).size[0] >= 3 * Image.open(os.path.join(A, 'walls', f)).size[1]:
        k = f[:-5]
        put('walls/' + f, 'tx_wall_' + safe(k), WALL_RU.get(k) or STYLE_RU.get(k, k).capitalize(), 'Стены (полосы)', (0.01, 0.04), 640)

json.dump(items, io.open(os.path.join(A, 'textures.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
print('текстур:', len(items))
# контрольный лист
if '--sheet' in sys.argv:
    s = 100
    n = 12
    M = Image.new('RGB', (n * s, ((len(items) + n - 1) // n) * s), (60, 70, 76))
    for i, t in enumerate(items):
        im = Image.open(os.path.join(A, t['src'])).convert('RGB')
        im.thumbnail((s - 4, s - 4))
        M.paste(im, ((i % n) * s + 2, (i // n) * s + 2))
    M.save(os.path.join(os.environ.get('TEMP', '.'), 'shots', 'textures.png'))
