# Земля и обстановка сверху для Картографа и стола: листы ChatGPT из design/tex/source/nature-gpt.
#  - tex-1..4.png: сетки 2x2 бесшовных текстур земли -> app/assets/textures/tx_gnd_*.webp (1024) + textures.json
#  - top-*.png: листы 4x4 предметов вида сверху на сером #d8d8d8 -> набор app/assets/kits/nature/top/<раздел>/NN.webp,
#    названия в kits.json (набор nature, items), список в assets-index.json (kits)
# Запуск: py tools/nature-import.py   (нужны Pillow, numpy, scipy)
# VTT Workshop © Sardor Isakhodjaev
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'tex', 'source', 'nature-gpt')
APP = os.path.join(ROOT, 'app', 'assets')

TEX = {
    'tex-1': [('tx_gnd_cobble', 'Булыжник (улица)'), ('tx_gnd_dirt', 'Утоптанная земля'), ('tx_gnd_grass1', 'Трава темная'), ('tx_gnd_grass2', 'Трава луговая')],
    'tex-2': [('tx_gnd_rock', 'Темная скала'), ('tx_gnd_planks', 'Доски'), ('tx_gnd_slab_l', 'Плиты светлые'), ('tx_gnd_slab_d', 'Плиты темные')],
    'tex-3': [('tx_gnd_sand', 'Песок золотой'), ('tx_gnd_snow', 'Снег'), ('tx_gnd_lava', 'Лава'), ('tx_gnd_swamp', 'Болотная жижа')],
    'tex-4': [('tx_gnd_pave', 'Мостовая города'), ('tx_gnd_gravel', 'Гравий'), ('tx_gnd_grass3', 'Трава лесная с листьями'), ('tx_gnd_moss', 'Замшелый камень')],
}

KIT = {
    'top-trees': ('trees', 'Деревья и кустарники', ['Дуб', 'Сосна', 'Темная ель', 'Осенний клен', 'Мертвое дерево', 'Ива', 'Береза', 'Пальма', 'Зеленый куст', 'Цветущий куст', 'Колючий сухой куст', 'Ягодный куст', 'Папоротник', 'Пучок высокой травы', 'Грибы', 'Саженец']),
    'top-roofs': ('roofs', 'Крыши домов', ['Красная черепичная, прямоугольная', 'Красная черепичная, квадратная', 'Красная черепичная, Г-образная', 'Синяя сланцевая, прямоугольная', 'Синяя сланцевая, квадратная', 'Синяя сланцевая, Г-образная', 'Зеленая медная', 'Зеленая замшелая', 'Коричневая дранка, прямоугольная', 'Коричневая дранка, Г-образная', 'Соломенная, прямоугольная', 'Соломенная круглая хижина', 'Темный сланец, прямоугольная', 'Темный сланец, башня', 'Длинная крыша амбара', 'Навес сарая']),
    'top-terrain': ('terrain', 'Валуны, заборы, мосты', ['Большой валун', 'Груда камней', 'Мшистый валун', 'Поваленный ствол', 'Частокол', 'Угол забора', 'Низкая каменная стена', 'Дощатые мостки', 'Каменная лестница', 'Деревянная лестница', 'Колодец', 'Поленница', 'Деревянные ворота', 'Решетка-герса', 'Каменный мост', 'Деревянный причал']),
    'top-camp': ('camp', 'Лагерь, рынок, склад', ['Бочка', 'Бочки штабелем', 'Ящик', 'Ящики и мешки', 'Ручная тележка', 'Крытая повозка', 'Круглая палатка', 'Походная палатка', 'Костер', 'Рыночный прилавок', 'Тюк сена', 'Стог', 'Стол со скамьями', 'Лодка', 'Кузнечный верстак', 'Вывеска на столбе']),
    'top-decor': ('crypt', 'Храм, кладбище, подземелье', ['Надгробие', 'Крест на могиле', 'Крышка саркофага', 'Статуя рыцаря', 'Круглая колонна', 'Квадратный столб', 'Упавшая колонна', 'Алтарь со свечами', 'Решетка в полу', 'Жаровня', 'Факельная стойка', 'Кольцо-люстра со свечами', 'Магический круг с рунами', 'Груда костей и черепов', 'Сундук закрытый', 'Сундук с золотом']),
    'top-decals': ('decals', 'Пятна и следы на полу', ['Лужа крови', 'Брызги крови', 'Дорожка капель крови', 'Кровавый отпечаток ладони', 'Пятно сажи', 'Выжженная земля', 'Лужа кислоты', 'Лужа темной слизи', 'Синий рунный круг', 'Красная пентаграмма', 'Трещина в земле', 'Груда обломков', 'Опавшие листья', 'Грязная лужа', 'Паутина', 'Следы в грязи']),
}
KIT_ID, KIT_NAME = 'nature', 'Природа и обстановка (сверху)'


def cutout(cell, aggr=False):
    a = np.asarray(cell.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    bg = np.median(np.concatenate([a[:6, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[-6:, -6:].reshape(-1, 3)]), axis=0)
    cand = np.abs(a - bg).sum(axis=2) < 34
    lab, n = ndimage.label(cand)
    edge = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    edge.discard(0)
    bgm = np.isin(lab, list(edge))
    # крупные замкнутые просветы внутри предмета
    rest = cand & ~bgm
    lab2, n2 = ndimage.label(rest)
    if n2:
        sizes = ndimage.sum(rest, lab2, range(1, n2 + 1))
        for i, s in enumerate(sizes):
            if s > 500:
                bgm |= lab2 == i + 1
    # мягкая тень под предметом: светло-серые малонасыщенные пиксели у края фона становятся полупрозрачной черной тенью
    lum = a.mean(axis=2)
    mx, mn = a.max(axis=2), a.min(axis=2)
    lowsat = (mx - mn) < 26
    near = ndimage.distance_transform_edt(~bgm) <= 40
    m1 = ndimage.uniform_filter(lum, 5)
    smooth = np.sqrt(np.maximum(ndimage.uniform_filter(lum * lum, 5) - m1 * m1, 0)) < 5
    sh = (~bgm) & lowsat & near & smooth & (lum > 100) & (lum < bg.mean() - 3)
    # только связные с фоном
    labs, _ = ndimage.label(sh | bgm)
    bgl = set(np.unique(labs[bgm])) - {0}
    sh &= np.isin(labs, list(bgl))
    rim = (~bgm) & lowsat & smooth & (lum >= bg.mean() - 6) & (ndimage.distance_transform_edt(~bgm) <= 8)
    if aggr:
        g = (~bgm) & lowsat & near & (lum > 135)
        lg, _ = ndimage.label(g | bgm)
        rim |= g & np.isin(lg, list(set(np.unique(lg[bgm])) - {0}))
    arr = np.where(bgm | rim, 0, 255).astype(np.float32)
    arr[sh] = np.clip((bg.mean() - lum[sh]) * 2.4, 0, 150)
    alpha = Image.fromarray(arr.astype(np.uint8))
    alpha = alpha.filter(__import__('PIL.ImageFilter', fromlist=['x']).MinFilter(3)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(0.7))
    rgba = cell.convert('RGBA')
    px = np.asarray(rgba).copy()
    px[sh, :3] = 18
    rgba = Image.fromarray(px)
    rgba.putalpha(alpha)
    return rgba


def main():
    # текстуры
    tj = os.path.join(APP, 'textures.json')
    T = json.load(open(tj, encoding='utf-8'))
    have = {x['id'] for x in T}
    for sheet, lst in TEX.items():
        im = Image.open(os.path.join(SRC, sheet + '.png')).convert('RGB')
        w, h = im.size
        for i, (tid, name) in enumerate(lst):
            r, c = divmod(i, 2)
            ins = 8
            box = (c * w // 2 + ins, r * h // 2 + ins, (c + 1) * w // 2 - ins, (r + 1) * h // 2 - ins)
            t = im.crop(box).resize((1024, 1024), Image.LANCZOS)
            t.save(os.path.join(APP, 'textures', tid + '.webp'), 'WEBP', quality=88, method=6)
            if tid not in have:
                T.append({'id': tid, 'src': f'textures/{tid}.webp', 'name': name, 'cat': 'Земля и местность', 'ar': 1.0, 'tile': 'mirror'})
    open(tj, 'w', encoding='utf-8', newline='').write(json.dumps(T, ensure_ascii=False, indent=1))
    # набор объектов сверху
    kj = os.path.join(APP, 'kits', 'kits.json')
    K = json.load(open(kj, encoding='utf-8'))
    ij = os.path.join(APP, 'assets-index.json')
    I = json.load(open(ij, encoding='utf-8'))
    views = {}
    items = {}
    newk = []
    for sheet, (sec, secname, names) in KIT.items():
        f = os.path.join(SRC, sheet + '.png')
        if not os.path.exists(f):
            continue
        im = Image.open(f).convert('RGB')
        cw, ch = im.width / 4, im.height / 4
        d = os.path.join(APP, 'kits', KIT_ID, 'top', sec)
        os.makedirs(d, exist_ok=True)
        views[sec] = secname
        for i, nm in enumerate(names):
            r, c = divmod(i, 4)
            cell = im.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))
            rg = cutout(cell, sheet == 'top-trees')
            bb = rg.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
            if bb:
                rg = rg.crop(bb)
            k = 256 / max(rg.size)
            if k < 1:
                rg = rg.resize((max(1, round(rg.width * k)), max(1, round(rg.height * k))), Image.LANCZOS)
            rel = f'{KIT_ID}/top/{sec}/{i + 1:02d}.webp'
            rg.save(os.path.join(APP, 'kits', rel), 'WEBP', quality=90, method=6, exact=True)
            items[rel] = nm
            newk.append('kits/' + rel)
    K[KIT_ID] = {'name': KIT_NAME, 'views': {'top': views}, 'items': items}
    open(kj, 'w', encoding='utf-8', newline='').write(json.dumps(K, ensure_ascii=False, indent=1))
    I['kits'] = sorted(set(I['kits']) | set(newk))
    open(ij, 'w', encoding='utf-8', newline='').write(json.dumps(I, ensure_ascii=False, indent=0))
    print('готово: текстур', sum(len(v) for v in TEX.values()), 'предметов', len(newk))


main()
