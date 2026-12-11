# Предметы библиотеки GURPS в АвПП (решение автора 09.12.2026): в АвПП остаются только вещи, подходящие миру
# времен Burning Crusade, с ценами по экономике АвПП. Скрипт делит предметы GURPS на «оставить» и «убрать»
# и считает цены: цена GURPS × 0,025 (прежний курс) × множитель класса, взятый по таким же вещам АвПП после
# пересчета (металлическое оружие ×3, мечи ×1,3, дерево и веревки ×1, кольчуга ×6, латы ×1,6 и т. д.).
# Запуск: py -X utf8 tools/avpp-gurps-equip.py — пишет design/avpp-recipes/gurps-in-avpp.md и gurps-keep.json
# (список для данных); с --write — в rules.gurpsEquip данных АвПП (решение автора «делаем» 09.12.2026).
# Алхимия и камни силы GURPS Magic пока остаются (ждут решения), --drop-alchemy убирает их.
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
E = json.load(open('app/systems/gurps4/lib/equipment.json', encoding='utf-8'))
N = json.load(open('app/systems/gurps4/lib/names.json', encoding='utf-8'))['e']
A = json.load(open('app/systems/avpp/lib/avpp.json', encoding='utf-8'))
AEN = {(i.get('en') or '').lower(): i['name'] for i in A['items']}
# совпадают с вещами АвПП, но en у них другое
DUP = {'Pickaxe': 'Шахтерская кирка', 'Bandages': 'Льняные бинты', 'Arrow': 'Стрелы, 20 шт', 'Crossbow Bolt': 'Арбалетные болты, 20 шт',
       'Oil, Lantern, 1 Pint': 'Масло для фонаря', 'Tent, 2-Man': 'Палатка на двоих', 'Backpack, Small': 'Рюкзак',
       'Lockpicks': 'Отмычки', 'Rope, 3/8", 10 yards': 'Веревка, 10 ярдов', 'Quarterstaff': 'Шест', 'Dagger': 'Кинжал',
       'Greatsword': 'Клеймор', 'Great Axe': 'Боевой топор', 'Large Knife': 'Джамбия', 'Brass Knuckles': 'Кастет',
       'Saber': 'Ятаган', 'Spear': 'Короткое копье', 'Long Spear': 'Тяжелое копье', 'Axe': 'Бородовидный топор',
       'Light Shield': 'Металлический баклер', 'Small Shield': 'Укрепленный тарч', 'Medium Shield': 'Гербовый щит',
       'Large Shield': 'Тяжелая павеза', 'Scale Armor': 'Чешуйчатый жилет', 'Light Scale Armor': 'Кирбули-жилет',
       'Leather Jacket': 'Грубый кожаный жилет', 'Mail Coif': 'Кольчужный шлем (усиленный)', 'Pot-Helm': 'Бригантинный шлем',
       'Greathelm': 'Латный шлем', 'Steel Corselet': 'Латный нагрудник', 'Regular Bow': 'Лук', 'Composite Crossbow': None}
DUP = {k: v for k, v in DUP.items() if v}
FIRE = re.compile(r'Musket|Pistol|Handgonne|Blunderbuss|Arquebus|Rifle|Grenade|Carbine', re.I)
EXOTIC = {'Katana', 'Late Katana', 'Naginata', 'Nunchaku', 'Kusari', 'Kusarigama', 'Kusarijutte', 'Sai', 'Jutte', 'Kakute',
          'Tonfa', 'Bokken', 'Jo', 'Eku', 'Sodegarami', 'Tetsubo', 'Shuriken', 'Dao', 'Jian', 'Hook Sword',
          'Qian Kun Ri Yue Dao', 'Monk\'s Spade', 'Lajatang', 'Gada', 'Katar', 'Large Katar', 'Kukri', 'Balisong', 'Urumi',
          'Chakram', 'Hungamunga', 'Large Hungamunga', 'Rope Dart', 'Combat Fan', 'Deer Antlers', 'Knife-Wheel',
          'Slashing Wheel', 'Three-Part Staff', 'Myrmex', 'Cestus', 'Plumbata', 'Lorica Segmentata', 'Legionary Helmet',
          'Weighted Scarf', 'Bola Perdida', 'Dusack', 'Atlatl w/Dart', 'Atlatl w/Javelin', 'Blowpipe', 'Blowpipe Darts'}
WHY_EX = 'названия и вид из земных культур (Япония, Китай, Индия, Рим), в Азероте времен BC таких нет'
SWORD = {'Broadsword', 'Shortsword', 'Two-Handed Sword', 'Rapier', 'Saber', 'Smallsword'}
# ножи и кинжалы — не мечи (11.12.2026: стилет и рондель выходили дешевле малого ножа, потому что по умолчанию навык Main-Gauche)
KNIFE = re.compile(r'Knife|Dagger|Stiletto|Main-Gauche')
SOFT = re.compile(r'^(?!Chain)(?:.*)(?:Staff|Club|Baton|Whip|Net|Lariat|Bolas|Sling|Garrote|Stake|Sap|Blackjack|Stick|Boomerang|Scythe)', re.I)


def tl(i):
    t = str(i.get('tl', ''))
    try:
        return int(t.split('-')[0].rstrip('+^'))
    except ValueError:
        return None


def nice(v):
    st = 0.01 if v < 0.1 else 0.1 if v < 10 else 0.5 if v < 100 else 5
    r = round(-(-round(v / st, 6) // 1) * st, 2)
    return int(r) if float(r).is_integer() else r


def wclass(i):
    if SOFT.search(i['name']):
        return 1, 'дерево, кожа, веревка — как посохи и луки АвПП ×1'
    sk = set()
    for w in i.get('weapons', []):
        for df in w.get('defaults', []):
            if df.get('type') == 'skill' and not df.get('modifier'):
                sk.add(df.get('name'))
    if sk & {'Bow', 'Crossbow', 'Thrown Weapon (Dart)'} or re.search(r'Bow|Prodd|Crossbow', i['name']):
        return 1, 'луки и арбалеты — как в АвПП ×1'
    if KNIFE.search(i['name']):
        return 3, 'нож и кинжал — как кинжалы АвПП ×3 (металл подорожал втрое)'
    if sk & SWORD or re.search(r'Sword|Saber|Rapier|Falchion|Estoc|Backsword|Smallsword', i['name']):
        return 1.3, 'меч — как мечи АвПП ×1,3 (сложная ковка уже в цене GURPS)'
    return 3, 'металлическое оружие — как топоры, палицы и копья АвПП ×3 (металл подорожал втрое)'


def aclass(n):
    for pat, k, why in [(r'Mail|Hauberk|Coif', 9, 'кольчуга — как кольчуга АвПП ×9'),
                        (r'Scale', 5, 'чешуя — как чешуя АвПП ×5'),
                        (r'Leather|Fur|Buff|Studded', 3, 'кожа и мех — как кожаные комплекты АвПП ×3'),
                        (r'Cloth', 5, 'стеганая ткань — как тканевые комплекты АвПП ×5'),
                        (r'Plate|Steel|Laminate|Helm|Gauntlet|Sollerets|Face Mask|Bronze', 1.6, 'латы и шлемы — как латы АвПП ×1,6'),
                        (r'Boots|Shoes|Sandals', 1.5, 'обувь — как сапоги АвПП ×1,5')]:
        if re.search(pat, n):
            return k, why
    return 2, 'прочая броня ×2'


keep, drop, hold = [], [], []
for i in E:
    n, t, tg = i['name'], tl(i), (i.get('tags') or ['-'])[0]
    ru = N.get(n, '')
    base = float(i.get('value') or 0) * 0.025
    why = None
    if (tg in ('Powerstone',) or tg in ('Ointment', 'Pastille', 'Potion', 'Powder')) and '--drop-alchemy' in os.sys.argv:
        why = 'алхимия и камни силы GURPS Magic — в АвПП свои зелья, реагенты и чары'
    elif tg in ('Powerstone', 'Ointment', 'Pastille', 'Potion', 'Powder'):
        hold.append(i['id'])
        keep.append((tg, n, ru, i.get('tl', ''), i.get('value'), nice(base) if base else 0, 'ждет решения автора: цена GURPS по курсу ×1', i['id']))
        continue
    elif tg.startswith('Money'):
        why = 'монеты GURPS — в АвПП свои деньги'
    elif re.search(r'Force|Plasma|Monowire', n):
        why = 'фантастика (силовое поле, плазма, мономолекулярная нить)'
    elif t is not None and t >= 5:
        why = 'ТУ %s — техника после пороха и паровых машин, для BC слишком поздно' % i.get('tl')
    elif FIRE.search(n):
        why = 'огнестрел GURPS — в АвПП свои мушкеты дворфов и гоблинов'
    elif n in EXOTIC:
        why = WHY_EX
    elif n in DUP or n.lower() in AEN:
        why = 'уже есть в АвПП: «%s»' % (DUP.get(n) or AEN[n.lower()])
    elif n == 'Scorpion':
        why = 'осадная машина за 1з 25с; в лавке персонажа не нужна'
    elif n == 'Life-Preserver':
        why = 'спасательный жилет XX века'
    if why:
        drop.append((tg, n, ru, i.get('tl', ''), why))
        continue
    if tg in ('Melee Weapon', 'Missile Weapon') or tg.startswith('AmmoType'):
        k, r = wclass(i)
        if tg.startswith('AmmoType'):
            k, r = (3, 'свинец и металл ×3') if re.search(r'Lead|Bodkin|Javelin', n) else (1, 'камень и дерево ×1')
    elif tg in ('Body Armor', 'Limb Armor', 'Headgear', 'Gloves', 'Footwear'):
        k, r = aclass(n)
    elif tg == 'Shield':
        k, r = (3, 'металлический баклер — как баклер АвПП ×3') if 'Buckler' in n else (4, 'щит — как щиты АвПП ×4')
    elif tg == 'Clothing':
        k, r = 1, 'одежда по статусу — как одежда АвПП ×1'
    elif tg in ('Tools', 'Equestrian Gear', 'Law-Enforcement', 'Medical Gear') and re.search(r'Iron|Saw|Shovel|Horseshoes|Stirrups|Spurs|Surgical|Bit|Crowbar|Spike|Needles', n):
        k, r = 3, 'железный инструмент — металл подорожал втрое ×3'
    elif tg in ('Camping and Survival Gear', 'Equestrian Gear', 'Weapon and Combat Accessories'):
        k, r = 2, 'походное снаряжение — как палатка, рюкзак и веревка АвПП ×2'
    else:
        k, r = 1.5, 'прочие простые вещи ×1,5'
    keep.append((tg, n, ru, i.get('tl', ''), i.get('value'), nice(base * k) if base else 0, r, i['id']))


def coins(v):
    c = round(float(v) * 100)
    if not c:
        return '0'
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x)


o = ['# Предметы GURPS в АвПП', '', 'Оставить: %d, убрать: %d. Цена «было» — цена GURPS по прежнему курсу ($1 = 2,5м).' % (len(keep), len(drop)), '',
     '## Оставить (цены АвПП)', '', '| вид | предмет | ТУ | было | стало | почему так |', '|---|---|---|---|---|---|']
for tg, n, ru, t, v, p, r, _ in sorted(keep):
    o.append('| %s | %s (%s) | %s | %s | %s | %s |' % (tg, ru or n, n, t, coins(float(v or 0) * 0.025), coins(p), r))
o += ['', '## Убрать из АвПП', '', '| вид | предмет | ТУ | почему |', '|---|---|---|---|']
for tg, n, ru, t, why in sorted(drop, key=lambda x: (x[4], x[0], x[1])):
    o.append('| %s | %s (%s) | %s | %s |' % (tg, ru or n, n, t, why))
io.open('design/avpp-recipes/gurps-in-avpp.md', 'w', encoding='utf-8').write('\n'.join(o) + '\n')
io.open('design/avpp-recipes/gurps-keep.json', 'w', encoding='utf-8').write(json.dumps({x[7]: x[5] for x in keep}, ensure_ascii=False, indent=1))
# в данные АвПП: rules.gurpsEquip — какие вещи GURPS остаются (id → цена в серебре) и чем заменены дубли (для конструктора врагов)
if '--write' in os.sys.argv:
    P = 'app/systems/avpp/lib/avpp.json'
    A['rules']['gurpsEquip'] = {'keep': {x[7]: x[5] for x in keep}, 'alias': DUP}
    io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(A, ensure_ascii=False, separators=(',', ':')))
    print('записано в', P)
import collections
print('оставить', len(keep), 'убрать', len(drop))
print(collections.Counter(x[4] if not x[4].startswith('ТУ') else 'ТУ5+' for x in drop))
