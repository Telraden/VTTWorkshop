# Картинки АвПП из архива «Иконки и арты АвПП v1.22b» → app/systems/avpp/art.
# Исходники лежат в design/avpp-icons-v122/source (папки архива с русскими именами, не менять).
# Что делает: классы (07) → art/classes/c0…c9, малые значки классов (05) → art/classes/s0…s9, расы (06) → art/races/r0…r13,
# фракции (04) → art/factions/<имя>.webp (Альянс и Орда — alliance.webp и horde.webp), деньги (09) → art/money/.
# Одноцветные варианты («Иконки» в настройках) — art/mono/…: яркость исходной картинки переводится в бирюзовую гамму.
# Порядок классов и рас такой же, как в app/systems/avpp/lib/avpp.json. Запуск: py tools/avpp-art-import.py
# Прежние картинки (до 0.042b) лежат в design/avpp-icons/archive-0.042b.
import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'avpp-icons-v122', 'source')
OUT = os.path.join(ROOT, 'app', 'systems', 'avpp', 'art')
Q = 90

# бирюзовая гамма одноцветного варианта: тень → свет
DARK = (8, 22, 28)
BASE = (46, 196, 182)
LIGHT = (214, 248, 244)

# файлы архива «04 Фракции» → имя файла в приложении (по-русски — в list.json)
FACTIONS = [
    ('01 Альянс', 'alliance'),
    ('02 Орда', 'horde'),
    ('03 Пылающий Легион', 'burning-legion'),
    ('04 Плеть', 'scourge'),
    ('05 Серебряный Рассвет', 'argent-dawn'),
    ('06 Серебряная Длань', 'silver-hand'),
    ('07 Рыцари крови', 'blood-knights'),
    ('08 Круг Кенария', 'cenarion-circle'),
    ('09 Кирин-Тор', 'kirin-tor'),
    ('10 Лига Исследователей', 'explorers-league'),
    ('11 Среброкрылые Часовые', 'silverwing-sentinels'),
    ('12 Реликварий', 'reliquary'),
    ('13 Картель Хитрая Шестеренка', 'steamwheedle-cartel'),
    ('14 Люди', 'humans'),
    ('15 Дворфы', 'dwarves'),
    ('16 Ночные эльфы', 'night-elves'),
    ('17 Гномы', 'gnomes'),
    ('18 Дренеи', 'draenei'),
    ('19 Орки', 'orcs'),
    ('20 Таурены', 'tauren'),
    ('21 Племя Черного Копья', 'darkspear-tribe'),
    ('22 Отрекшиеся', 'forsaken'),
    ('23 Эльфы крови', 'blood-elves'),
    ('24 Алый орден', 'scarlet-crusade'),
    ('25 Культ Проклятых', 'cult-of-the-damned'),
    ('26 Клан Пылающего Клинка', 'burning-blade'),
    ('27 Культ Сумеречного Молота', 'twilights-hammer'),
    ('28 Клан Черного Железа', 'black-iron-dwarves'),
]
MONEY = [
    ('01 Альянс — золото', 'alliance-gold'),
    ('02 Альянс — серебро', 'alliance-silver'),
    ('03 Альянс — медь', 'alliance-copper'),
    ('04 Орда — золото', 'horde-gold'),
    ('05 Орда — серебро', 'horde-silver'),
    ('06 Орда — медь', 'horde-copper'),
]


def find(folder, stem):
    d = os.path.join(SRC, folder)
    for f in os.listdir(d):
        if os.path.splitext(f)[0] == stem:
            return os.path.join(d, f)
    raise FileNotFoundError(folder + '/' + stem)


def mono(im):
    # яркость → бирюза; прозрачность сохраняется
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            L = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            if L < 0.55:
                t = L / 0.55
                c = tuple(round(DARK[i] + (BASE[i] - DARK[i]) * t) for i in range(3))
            else:
                t = (L - 0.55) / 0.45
                c = tuple(round(BASE[i] + (LIGHT[i] - BASE[i]) * t) for i in range(3))
            px[x, y] = (*c, a)
    return im


def put(src, rel, with_mono=True):
    im = Image.open(src)
    im = im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB')
    dst = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, 'WEBP', quality=Q, method=6)
    if with_mono:
        md = os.path.join(OUT, 'mono', rel)
        os.makedirs(os.path.dirname(md), exist_ok=True)
        mono(im).save(md, 'WEBP', quality=Q, method=6)
    print('ok', rel, im.size, os.path.getsize(dst) // 1024, 'KB')


def main():
    names = ['Воин', 'Паладин', 'Охотник', 'Разбойник', 'Жрец', 'Шаман', 'Маг', 'Чернокнижник', 'Друид', 'Разрушитель чар']
    for i, n in enumerate(names):
        put(find('07 Классы', '%02d %s' % (i + 1, n)), 'classes/c%d.webp' % i)
        put(find('05 Классы — малые иконки', '%02d %s' % (i + 1, n)), 'classes/s%d.webp' % i)
    races = ['Человек', 'Дворф', 'Ночной эльф', 'Гном', 'Дреней', 'Высший эльф', 'Орк', 'Отрекшийся', 'Таурен', 'Тролль', 'Эльф крови', 'Гоблин', 'Полуэльф', 'Юный дракон']
    for i, n in enumerate(races):
        put(find('06 Расы', '%02d %s' % (i + 1, n)), 'races/r%d.webp' % i)
    lst = {}
    for stem, slug in FACTIONS:
        put(find('04 Фракции', stem), 'factions/%s.webp' % slug, with_mono=slug in ('alliance', 'horde'))
        lst[slug] = stem[3:]
    json.dump(lst, open(os.path.join(OUT, 'factions', 'list.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    lm = {}
    for stem, slug in MONEY:
        put(find('09 Деньги', stem), 'money/%s.webp' % slug, with_mono=False)
        lm[slug] = stem[3:]
    json.dump(lm, open(os.path.join(OUT, 'money', 'list.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
