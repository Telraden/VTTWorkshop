# Перекраска значков рас, классов и фракций АвПП в тематические цвета WoW.
# Исходные (бирюзовые) значки лежат в design/avpp-icons/source; результат пишется в app/systems/avpp/art.
# Значок одноцветный: яркость каждой точки переводится в оттенок своего цвета (темное — тень цвета, светлое — блик),
# прозрачность сохраняется. Запуск: py tools/avpp-recolor.py
import os
import shutil
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'avpp-icons', 'source')
OUT = os.path.join(ROOT, 'app', 'systems', 'avpp', 'art')

# цвета классов — как в WoW; расы и фракции — по их гербам и знаменам
COL = {
    'classes/c0.webp': '#C69B6D',  # воин
    'classes/c1.webp': '#F48CBA',  # паладин
    'classes/c2.webp': '#AAD372',  # охотник
    'classes/c3.webp': '#FFF468',  # разбойник
    'classes/c4.webp': '#E9E9F2',  # жрец
    'classes/c5.webp': '#0070DD',  # шаман
    'classes/c6.webp': '#3FC7EB',  # маг
    'classes/c7.webp': '#8788EE',  # чернокнижник
    'classes/c8.webp': '#FF7C0A',  # друид
    'classes/c9.webp': '#C8342F',  # разрушитель чар (Кель'Талас: багрянец и золото)
    'races/r0.webp': '#3D6BC4',  # человек — синь Штормграда
    'races/r1.webp': '#B87333',  # дворф — бронза Стальгорна
    'races/r2.webp': '#8A63D2',  # ночной эльф — лунный фиолет
    'races/r3.webp': '#D95FA6',  # гном — розовый Гномрегана
    'races/r4.webp': '#6FB7EE',  # дреней — свет наару
    'races/r5.webp': '#4A9BD9',  # высший эльф — лазурь Кель'Таласа
    'races/r6.webp': '#4E9A2F',  # орк — зелень Орды
    'races/r7.webp': '#7A6A9C',  # отрекшийся — пепельный лиловый
    'races/r8.webp': '#A0642D',  # таурен — охра Мулгора
    'races/r9.webp': '#2BA39B',  # тролль — бирюза Черного Копья
    'races/r10.webp': '#C0392B',  # эльф крови — багрянец Луносвета
    'races/r11.webp': '#7FB83A',  # гоблин — кислотная зелень
    'races/r12.webp': '#9AA9BB',  # полуэльф — серебро
    'races/r13.webp': '#C9A227',  # юный дракон — золото
    'factions/alliance.webp': '#2F62C8',  # Альянс — синий
    'factions/horde.webp': '#B3141B',  # Орда — красный
}


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def recolor(src, dst, col):
    im = Image.open(src).convert('RGBA')
    base = hexrgb(col)
    dark = mix(base, (8, 10, 16), 0.72)
    light = mix(base, (255, 255, 255), 0.82)
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a:
                continue
            L = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            c = mix(dark, base, L / 0.55) if L < 0.55 else mix(base, light, (L - 0.55) / 0.45)
            px[x, y] = (*c, a)
    im.save(dst, 'WEBP', quality=92, method=6)


def main():
    for rel, col in COL.items():
        src = os.path.join(SRC, rel)
        out = os.path.join(OUT, rel)
        if not os.path.exists(src):
            # первый запуск: исходник — текущий значок приложения
            os.makedirs(os.path.dirname(src), exist_ok=True)
            shutil.copy2(out, src)
        recolor(src, out, col)
        print('ok', rel, col)


if __name__ == '__main__':
    main()
