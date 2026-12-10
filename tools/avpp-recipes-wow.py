# Рецепты АвПП из WoW Classic для всего, что можно изготовить (решение автора 09.12.2026: только АвПП, составы из WoW,
# расход ресурсов и цены по нашим пересчетам, на каждый металл свой рецепт, каждый учится отдельно).
# Источник рецептов — design/avpp-recipes/wow-classic.json (выгрузка github.com/nexus-devs/wow-classic-items, навык до 300),
# русские названия — design/avpp-recipes/wow-ru.json (подсказки nether.wowhead.com/tbc/ru, кэш).
#
# 1. Оружие и доспехи с отметкой «Металл»: для вида вещи (одноручный меч, двуручный топор, кольчуга на торс…) и металла
#    берется самый простой рецепт кузнеца WoW этого вида, где этот металл главный (больше всего слитков). Если рецепт на металл
#    уже есть в setting.crafts (медный клеймор и др.), берется он. Рецепт получает каждая вещь этого вида: название WoW —
#    у главной вещи вида, у остальных «Тесак (медь)». Запись — setting.crafts {name, en, item, prof, tier, mat, ings, out, wow, auto}.
# 2. Слитки по массе (design/avpp-recipes/mass-pass.md): масса вещи × доля металла (клинок 0,9, топор и булава 0,5,
#    доспех 1) × 1,25 на отходы, слиток 1 кг; если из слитка выходит вдвое больше нужного — партия («Выход»).
#    Прочие металлы рецепта (серебро, золото) — в той же доле, не меньше 1. Камни, плавень, кожа, самоцветы — по WoW.
# 3. Цена (правило ×2, 08.12.2026): материалы не дороже половины цены вещи (цена белой вещи × множитель металла × выход).
#    Если дороже — прочие материалы уменьшаются в той же доле, что и слитки; если и так дороже — рецепт не вносится,
#    а попадает в отчет (цены вещей и слитков этот скрипт не меняет).
# 4. Ингредиенты, которые в WoW делают по рецепту (слитки, трубы, взрывчатка, устройства, масла, эликсиры), получают строку
#    «Профессия: …, ступень …. Ингредиенты: …» в описании; второй рецепт той же вещи (превращение алхимика) — запись crafts с vname.
# 5. Новые ингредиенты, без которых нет металла в таблице материалов (олово, черное железо, арканит и др.), — записи items
#    с ценой по аналогу (обоснование в notes), описанием и значком WoW.
# Отчет — design/avpp-recipes/wow-pass.md. Запуск: py -X utf8 tools/avpp-recipes-wow.py [--write]. Повтор безопасен.
import io, json, math, os, re, sys, urllib.request

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
WRITE = '--write' in sys.argv
P = 'app/systems/avpp/lib/avpp.json'
DP = 'app/systems/avpp/lib/item-desc.json'
SRC = 'design/avpp-recipes'
ART = 'app/systems/avpp/art/items'
J = json.load(open(SRC + '/wow-classic.json', encoding='utf-8'))
RUF = SRC + '/wow-ru.json'
RU = json.load(open(RUF, encoding='utf-8')) if os.path.exists(RUF) else {}
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
raw = io.open(DP, encoding='utf-8', newline='').read()
de = json.loads(raw)
items = d['items']
REA = {int(k): v['en'] for k, v in J['reagents'].items()}
WI = {w['en']: w for w in J['items']}
MATS = {m['id']: m for m in d['rules']['grades']['materials']}
TIER = ['Ученик', 'Подмастерье', 'Умелец', 'Искусник']
PROF = {'Blacksmithing': 'Кузнечное дело', 'Mining': 'Горное дело', 'Engineering': 'Инженерное дело', 'Alchemy': 'Алхимия',
        'Leatherworking': 'Кожевничество', 'Tailoring': 'Портняжное дело', 'Enchanting': 'Наложение чар',
        'Cooking': 'Кулинария', 'First Aid': 'Первая помощь'}
BAR = {'Copper Bar': 'copper', 'Bronze Bar': 'bronze', 'Iron Bar': '', 'Steel Bar': 'steel', 'Mithril Bar': 'mithril',
       'Thorium Bar': 'thorium', 'Truesilver Bar': 'truesilver', 'Dark Iron Bar': 'darkiron', 'Arcanite Bar': 'arcanite'}
METALS = set(BAR) | {'Silver Bar', 'Gold Bar', 'Tin Bar'}
MAT_EN = {v: k.replace(' Bar', '') for k, v in BAR.items()}


def tier(skill):
    return 0 if skill < 75 else 1 if skill < 150 else 2 if skill < 225 else 3


def ru(wid):
    k = str(wid)
    if k not in RU:
        u = 'https://nether.wowhead.com/tbc/ru/tooltip/item/%s' % wid
        RU[k] = json.loads(urllib.request.urlopen(u, timeout=30).read().decode('utf-8'))['name']
        json.dump(RU, open(RUF, 'w', encoding='utf-8'), ensure_ascii=False, indent=1, sort_keys=True)
    return RU[k].replace('ё', 'е').replace('Ё', 'Е')


# новые ингредиенты: цена — по аналогу, как у прежних (обоснование — в notes)
NEW = [
    dict(en='Tin Bar', wid=3576, value=0.12, weight='1 kg',
         why='цена — руда × 1,2, как у прочих слитков (Оловянная руда 10м)', desc='Мягкий серый слиток олова. Вместе с медью идет на бронзу.'),
    dict(en='Dark Iron Bar', wid=11371, value=4.5, weight='1 kg',
         why='цена — руда × 1,2, как у прочих слитков (Руда черного железа 3с 75м); это и 0,3с × множитель металла 15, как у меди, мифрила и тория',
         desc='Тяжелый черный слиток из руды Черной горы. Из него куют вещи из темного железа.'),
    dict(en='Arcane Crystal', wid=12363, value=2.1, weight='0.1 kg', gather='Горное дело, ступень Искусник',
         why='цена — чтобы превращение в Арканитовый слиток (9с) окупалось по правилу ×2: 9 / 2 − 2,4 (Ториевый слиток)',
         desc='Редкий кристалл, который изредка попадается в ториевых жилах. Алхимики превращают его вместе с торием в арканит.'),
    dict(en='Arcanite Bar', wid=12360, value=9, weight='1 kg',
         why='цена — 0,3с × множитель металла 30, как у меди, мифрила и тория',
         desc='Слиток арканита, самого прочного металла, какой знают кузнецы. Его не плавят из руды, а получают превращением.'),
    dict(en='Dense Grinding Stone', wid=12644, value=4, weight='0.4 kg',
         why='цена — 2 суммы материалов (Массивный камень 4 × 50м), как у Твердого шлифовального камня',
         desc='Тяжелый шлифовальный камень из массивного камня. Нужен для ториевого оружия.'),
    dict(en='Heart of Fire', wid=7077, value=30, weight='0.1 kg', gather='с огненных элементалей',
         why='цена — как у Первородного огня (в WoW у них одна цена продажи, 4с)',
         desc='Пылающее сердце огненного элементаля, долго не остывает. Алхимик делит его на частицы первородного огня.'),
    dict(en='Lesser Moonstone', wid=1705, value=10.3, weight='0.1 kg', gather='Горное дело, ступень Подмастерье',
         why='цена — по цене продажи в WoW относительно Нефрита (6с против 7с: 12с × 6/7)',
         desc='Бледный лунный камень из железных и серебряных жил. Кузнецы вставляют его в рукояти и гарды.'),
]


def price(it):
    v = float(it.get('value') or 0)
    return v if it.get('cur') else v * d['rules']['money']['perDollar']


def kg(it):
    return float(str(it.get('weight') or '0').split()[0])


def set_price(it, v):
    it['value'] = v if it.get('cur') else round(v / d['rules']['money']['perDollar'], 4)


by_en = {str(i.get('en') or '').lower(): i for i in items}
by_name = {i['name']: i for i in items}
NEWBY = {n['en']: n for n in NEW}
KNOWN0 = set(by_en) | {n.lower() for n in NEWBY}


def known(en):
    return en.lower() in by_en or en in NEWBY


def item_of(en):
    return by_en.get(en.lower())


def ing_price(en):
    it = item_of(en)
    return price(it) if it else NEWBY[en]['value']


def ing_name(en):
    it = item_of(en)
    return it['name'] if it else ru(NEWBY[en]['wid'])


# --- недостающие ингредиенты рецептов WoW (решение автора 09.12.2026: «да, смотря на WoW») ---
# Цена — цена продажи торговцу в WoW × медиана отношения «цена АвПП / цена WoW» у вещей того же класса WoW, что уже есть в данных
# (травы, кожа, самоцветы, стихии…); у вещи, которую делают по рецепту, — не меньше 2 сумм материалов (правило ×2).
# Источник цен WoW — design/avpp-recipes/wow-sell.json (выгрузка github.com/nexus-devs/wow-classic-items).
SELL = json.load(open(SRC + '/wow-sell.json', encoding='utf-8'))['items']
SELL_L = {k.lower(): (k, v) for k, v in SELL.items()}


def _med(L):
    L = sorted(L)
    return L[len(L) // 2]


_rat = {}
for _it in items:
    _s = SELL_L.get(str(_it.get('en') or '').lower())
    if _s and _s[1][3] and price(_it) > 0:
        _rat.setdefault(_s[1][1] + '/' + _s[1][2], []).append(price(_it) / (_s[1][3] / 10000))
RAT_ALL = _med([x for L in _rat.values() for x in L])
RAT = {k: _med(L) for k, L in _rat.items() if len(L) >= 3}
# откуда берут (WoW); у вещей с рецептом WoW, которые в первую очередь добывают (сущности стихий), — тоже здесь
GATHER_OVR = {
    'Large Fang': 'с животных', 'Sharp Claw': 'с животных', 'Powerful Mojo': 'с троллей', 'Demonic Rune': 'с демонов',
    'Lava Core': 'с огненных элементалей', 'Fiery Core': 'с огненных элементалей', 'Blood of the Mountain': 'с элементалей',
    'Guardian Stone': 'с монстров', 'Volatile Rum': 'покупка у трактирщика', 'Green Dye': 'покупка у торговца',
    'Simple Flour': 'покупка у торговца', 'Oily Blackmouth': 'Рыбная ловля', 'Stonescale Eel': 'Рыбная ловля',
    'Firefin Snapper': 'Рыбная ловля', 'Deeprock Salt': 'Горное дело', 'Lesser Eternal Essence': 'Распыление',
    'Essence of Earth': 'с элементалей', 'Essence of Water': 'с элементалей', 'Essence of Fire': 'с элементалей',
    'Essence of Air': 'с элементалей', 'Essence of Undeath': 'с нежити', 'Living Essence': 'с элементалей',
}
PRICE_OVR = {
    'Lesser Eternal Essence': (290, 'по ряду простых субстанций: Астральная 40с, Таинственная 77с, Хаоса 150с — каждая следующая '
                                    'примерно вдвое дороже (в WoW ее не продают торговцу)'),
}
# рецепт, которого в выгрузке нет: в WoW соль очищают Солонкой кожевника
EXTRA_REC = {'Refined Deeprock Salt': dict(prof='Leatherworking', skill=250, out=[1, 1], ings=[['Deeprock Salt', 1]])}
DESC = {
    'Enchanted Leather': 'Грубая кожа, пропитанная вечной субстанцией. Ее не берет ни огонь, ни сырость.',
    'Enchanted Thorium Bar': 'Ториевый слиток, закаленный сонной пылью. Из него куют зачарованные доспехи и оружие.',
    'Lesser Eternal Essence': 'Малая вечная субстанция: ее получают распылением могучих зачарованных вещей.',
    'Frost Oil': 'Холодное масло на зимнем укусе. Им покрывают клинки, чтобы они студили рану.',
    'Shadow Oil': 'Темное масло, от которого клинок оставляет теневой ожог.',
    "Elixir of Ogre's Strength": 'Эликсир силы огра: на час прибавляет сил. Кузнецы подмешивают его в закалку.',
    'Refined Deeprock Salt': 'Очищенная соль глубин. Кожевник выделывает ею грубые шкуры.',
    'Simple Flour': 'Мешочек простой муки. Основа хлеба и выпечки.',
    'Volatile Rum': 'Крепкий ром, который легко вспыхивает. Гоблины добавляют его в ракетное топливо.',
    'Green Dye': 'Зеленая краска для ткани, кожи и металла.',
    'Deeprock Salt': 'Соль из глубоких шахт. Кожевники выделывают ею плотные шкуры.',
    'Blood of the Mountain': 'Застывшая кровь горы — алый самоцвет, его добывают с элементалей.',
    'Fiery Core': 'Раскаленное ядро огненного элементаля, не остывает годами.',
    'Lava Core': 'Застывшее ядро лавового элементаля.',
    'Powerful Mojo': 'Сильный амулет троллей-шаманов. Кузнецы вплетают его силу в оружие.',
    'Demonic Rune': 'Руна, вырезанная демонами; хранит частицу их силы.',
    'Essence of Undeath': 'Сгусток силы нежити. Алхимики превращают его в другие субстанции.',
    'Living Essence': 'Сгусток живой силы растений-элементалей.',
}
DESC_CLS = {
    'Herb': 'Трава. Ее собирают травники, она идет в зелья и масла.',
    'Hide': 'Необработанная шкура. Кожевник выделывает ее солью.',
    'Gem': 'Самоцвет из рудных жил. Идет в рецепты кузнецов, ювелиров и зачарователей.',
    'Elemental': 'Частица стихии, ее добывают с элементалей. Идет в рецепты алхимиков, кузнецов и инженеров.',
    'Fish': 'Рыба. Алхимики вытапливают из нее масло.',
    'Stone': 'Камень особой прочности. Идет в рецепты кузнецов.',
    'Other': 'Трофей с монстров. Идет в рецепты ремесленников.',
}


def coins(v):
    c = round(v * 100)
    z, s, mm = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % mm) if mm else ''] if x) or '0'


def addable(en):
    if known(en):
        return True
    s = SELL_L.get(en.lower())
    return bool(s and (s[1][3] or en in PRICE_OVR))


def ensure(en):
    """Новый ингредиент из WoW: запись NEW с ценой и источником; рецепт — через ing_recipes (new=True)."""
    if known(en):
        return
    wid, cls, sub, sell, icon, ilvl = SELL_L[en.lower()][1]
    crafted = en in WI or en in EXTRA_REC
    rat = RAT.get(cls + '/' + sub, RAT_ALL)
    if en in PRICE_OVR:
        v, why = PRICE_OVR[en]
    else:
        v = round(sell / 10000 * rat, 2) or 0.01
        why = 'цена продажи в WoW %s × %s — отношение цен АвПП и WoW у вещей класса «%s / %s»' % (
            ('%gз' % (sell / 10000)), ('%g' % round(rat, 2)), cls, sub)
    gather = GATHER_OVR.get(en)
    if not gather and not crafted:
        gather = {'Herb': 'Травничество', 'Leather': 'Снятие шкур', 'Simple': 'Горное дело', 'Metal & Stone': 'Горное дело',
                  'Elemental': 'с элементалей', 'Enchanting': 'Распыление'}.get(sub, 'с монстров')
    if gather in ('Травничество', 'Снятие шкур', 'Горное дело', 'Рыбная ловля'):
        gather += ', ступень ' + TIER[tier(ilvl * 5)]
    n = dict(en=en, wid=wid, value=v, why=why, auto=True, cls=cls, sub=sub, icon=icon,
             weight='1 kg' if en.endswith(' Bar') else '0.5 kg' if sub in ('Leather', 'Food & Drink') else '0.1 kg')
    if gather:
        n['gather'] = gather
    NEW.append(n)
    NEWBY[en] = n
    k = 'Hide' if en.endswith('Hide') else 'Gem' if cls == 'Gem' else 'Herb' if sub == 'Herb' else \
        'Elemental' if sub == 'Elemental' else 'Fish' if gather and gather.startswith('Рыбная') else \
        'Stone' if sub == 'Metal & Stone' else 'Other'
    n['desc'] = DESC.get(en) or DESC_CLS[k]
    rec = EXTRA_REC.get(en) or (WI[en]['by'][0] if en in WI else None)
    if rec:
        L = []
        for r, a in rec['ings']:
            rn = r if isinstance(r, str) else REA[r]
            if not addable(rn):
                return
            ensure(rn)
            L.append([rn, 1 if rn.endswith(' Ore') else a])
        cost = sum(ing_price(x) * a for x, a in L) / rec['out'][0]
        if not gather and 2 * cost > v:
            n['value'] = round(2 * cost + 0.004, 2)
            n['why'] = '2 суммы материалов по рецепту WoW (%s)' % itxt([[ing_name(x), a] for x, a in L])


def itxt(L):
    return ', '.join(n + (' (%d)' % a if a != 1 else '') for n, a in L)


# виды вещей: главная вещь вида (получает название WoW) — первой; доля металла в массе
KINDS = {
    'mace1': (['avg-0', 'avg-11'], 0.5), 'mace2': (['avg-5', 'avg-23', 'avg-18'], 0.5),
    'axe1': (['avg-12', 'avg-4', 'avg-10'], 0.5), 'axe2': (['avg-20', 'avg-2', 'avg-16', 'avg-26'], 0.5),
    'sword1': (['avg-19', 'avg-1', 'avg-9', 'avg-25'], 0.9), 'sword2': (['avg-6', 'avg-14', 'avg-24'], 0.9),
    'dagger': (['avg-8', 'avg-3', 'avg-17'], 0.9),
    'mailChest': (['avg-76', 'avg-65'], 1), 'plateChest': (['avg-69'], 1),
    'mailHead': (['avg-66'], 1), 'plateHead': (['avg-68', 'avg-67'], 1),
}
ARMOR = {'mailChest', 'plateChest', 'mailHead', 'plateHead'}
# близкие виды: образец для металла, у которого в WoW нет рецепта этого вида (решение автора 09.12.2026: «придумываем по логике»)
NEAR = {'mace1': ['mace2', 'axe1', 'sword1', 'axe2', 'dagger', 'sword2'], 'mace2': ['axe2', 'mace1', 'sword2', 'axe1', 'sword1', 'dagger'],
        'axe1': ['axe2', 'mace1', 'sword1', 'mace2', 'dagger', 'sword2'], 'axe2': ['axe1', 'mace2', 'sword2', 'mace1', 'sword1', 'dagger'],
        'sword1': ['sword2', 'dagger', 'axe1', 'mace1', 'axe2', 'mace2'], 'sword2': ['sword1', 'axe2', 'mace2', 'dagger', 'axe1', 'mace1'],
        'dagger': ['sword1', 'sword2', 'axe1', 'mace1', 'axe2', 'mace2'],
        'mailChest': ['plateChest', 'mailHead', 'plateHead'], 'plateChest': ['mailChest', 'plateHead', 'mailHead'],
        'mailHead': ['plateHead', 'mailChest', 'plateChest'], 'plateHead': ['mailHead', 'plateChest', 'mailChest']}
# вещи с отметкой «Металл», у которых в WoW нет кузнечного рецепта: (вещи, доля металла, образцы, профессия, прочее, почему)
LOGIC_KINDS = {
    'spear': (['avg-22', 'avg-27'], 0.5, ['axe2', 'mace2', 'sword2', 'axe1', 'mace1', 'sword1', 'dagger'], 'Кузнечное дело', [],
              'наконечник и оковка древка: доля металла 0,5, как у топора; прочее — по рецепту WoW двуручного топора того же металла (если его нет — близкого вида)'),
    'knuckle': (['avg-28', 'avg-29'], 1, ['dagger', 'sword1', 'axe1', 'mace1', 'sword2', 'axe2', 'mace2'], 'Кузнечное дело', [],
                'цельнометаллические: доля металла 1; прочее — по рецепту WoW кинжала того же металла (если его нет — близкого вида)'),
    'tknife': (['avg-46'], 0.9, ['dagger', 'sword1', 'axe1', 'mace1', 'sword2', 'axe2', 'mace2'], 'Кузнечное дело', [], 'клинок: доля 0,9; прочее — по рецепту WoW кинжала'),
    'taxe': (['avg-47'], 0.5, ['axe1', 'mace1', 'axe2', 'sword1', 'dagger', 'mace2', 'sword2'], 'Кузнечное дело', [], 'доля 0,5, как у топора; прочее — по рецепту WoW одноручного топора'),
    'javelin': (['avg-48'], 0.5, ['axe2', 'dagger', 'axe1', 'sword1', 'mace1', 'sword2', 'mace2'], 'Кузнечное дело', [], 'наконечник: доля 0,5, как у копья; прочее — по рецепту WoW двуручного топора'),
    'shieldM': (['avg-70', 'avg-75'], 0.5, ['plateChest', 'mailChest'], 'Кузнечное дело', [['Simple Wood', 1]],
                'деревянный щит с металлом: доля 0,5 и Простая древесина; прочее — по рецепту WoW латного нагрудника'),
    'buckler': (['avg-72'], 1, ['plateChest', 'mailChest'], 'Кузнечное дело', [],
                'цельнометаллический: доля 1; прочее — по рецепту WoW латного нагрудника'),
    'setMail': (['avg-58', 'avg-57'], 1, ['mailChest', 'plateChest'], 'Кузнечное дело', [],
                'кольчуга и чешуя целиком: доля 1; прочее — по рецепту WoW кольчуги на торс'),
    'setPlate': (['avg-60'], 1, ['plateChest', 'mailChest'], 'Кузнечное дело', [], 'латы: доля 1; прочее — по рецепту WoW латного нагрудника'),
    'setMixed': (['avg-56', 'avg-59'], 0.6, ['mailChest', 'plateChest'], 'Кузнечное дело', [['Heavy Leather', 0.4]],
                 'металл на торсе, кожа на руках и ногах: доля металла 0,6, остальное — Толстая кожа по массе (кусок 0,5 кг, ×1,5); '
                 'прочее — по рецепту WoW кольчуги на торс'),
    'musket': (['avg-34', 'avg-35'], 0.5, None, 'Инженерное дело', [],
               'ствол и замок: доля металла 0,5; приклад (Деревянный до железа, Прочный дальше) и Горсть медных винтов — как у Грубо сработанного огнестрела'),
}
LOGIC_ARMOR = {'shieldM', 'buckler', 'setMail', 'setPlate', 'setMixed'}


def kind(w):
    s, sl = w['sub'], w['slot']
    if w['cls'] == 'Weapon':
        two = sl == 'Two-Hand'
        return {'Mace': 'mace2' if two else 'mace1', 'Axe': 'axe2' if two else 'axe1', 'Sword': 'sword2' if two else 'sword1',
                'Dagger': 'dagger'}.get(s)
    if w['cls'] == 'Armor' and s in ('Mail', 'Plate') and sl in ('Chest', 'Head'):
        return s.lower() + sl
    return None


ids = {i['id']: i for i in items}
old = [c for c in d.get('crafts', []) if not c.get('auto')]
OLD_EN = {c['en']: c for c in old}
cand = {}
for w in J['items']:
    if w['q'] == 'Epic':
        continue
    c = next((c for c in w['by'] if c['prof'] == 'Blacksmithing'), None)
    k = kind(w) if c else None
    if not k:
        continue
    best, bn = None, 0
    for rid, a in c['ings']:
        n = REA[rid]
        if n in BAR and a > bn:
            best, bn = BAR[n], a
    if best is None:
        continue
    if w['en'] in OLD_EN:
        best = OLD_EN[w['en']].get('mat', '')
    cand.setdefault((k, best), []).append((c['skill'], w, c))
MBAR = {v: k for k, v in BAR.items()}
used_new = set()
RAISE_NEED = {}  # id вещи → цена, при которой одни слитки (и прочее в доле слитков) укладываются в половину (решение автора 09.12.2026: «поднять»)
RAISED = {}  # id → (была, стала)


def make(base, share, m, wb, extra, name, en, prof, skill, row_extra):
    """Рецепт на металл m для вещи base по списку WoW wb [(англ. название, число)]: слитки по массе, прочее по WoW, правило ×2."""
    need = kg(base) * share * 1.25 * MATS[m].get('wt', 1)
    total = max(1, round(need))
    out = int(1 // need) if need > 0 and 1 / need >= 2 else 1
    mbar = MBAR[m]
    msum = dict(wb).get(mbar) or 1
    ratio = total / msum
    ings = [[mbar, total]]
    # прочие металлы (серебро, золото) — отделка в доле слитков, не меньше 1; камни, плавень, кожа, самоцветы — по WoW
    other = [[n, max(1, round(a * ratio)) if n in METALS else a] for n, a in wb if n != mbar]
    # прочее по логике: Простая древесина и т. п. — числом, кожа (доля < 1) — по массе вещи (кусок 0,5 кг, ×1,5)
    fixed = [[n, max(1, round(kg(base) * a * 1.5 / 0.5)) if a < 1 else a] for n, a in extra]
    cost_m = sum(ing_price(n) * a for n, a in ings)
    val = price(base) * MATS[m]['mult'] * out
    cost = cost_m + sum(ing_price(n) * a for n, a in other + fixed)
    scaled = False
    if 2 * cost > val + 1e-9 and ratio < 1:
        other = [[n, max(1, round(a * ratio))] for n, a in other]
        cost = cost_m + sum(ing_price(n) * a for n, a in other + fixed)
        scaled = True
    other += fixed
    if 2 * cost_m > val + 1e-9:
        # одни слитки дороже половины цены: цену основы поднять до 2 сумм слитков и еще на четверть — на плавень, кожу, камни
        # (дорогое прочее — самоцветы, стихии — уберется по правилу ×2)
        p = 2 * cost_m * 1.25 / (MATS[m]['mult'] * out)
        RAISE_NEED[base['id']] = max(RAISE_NEED.get(base['id'], 0), math.ceil(p * 20 - 1e-9) / 20)
        return None
    dropped = []
    while 2 * cost > val + 1e-9 and other:
        other.sort(key=lambda x: ing_price(x[0]) * x[1])
        dropped.append(other.pop()[0])
        cost = cost_m + sum(ing_price(n) * a for n, a in other)
    for n, _ in ings + other:
        if n in NEWBY:
            used_new.add(n)
    row = dict(m=m, base=base['name'], bid=base['id'], name=name, skill=skill, ings=ings + other, out=out, val=val, cost=cost,
               scaled=scaled, dropped=dropped, **row_extra)
    craft = {'name': name, 'en': en, 'item': base['id'], 'prof': prof, 'tier': tier(skill), 'mat': m,
             'ings': [[ing_name(n), a] for n, a in ings + other], **({'out': out} if out > 1 else {})}
    return row, craft


def mname(base, m):
    return '%s (%s)' % (base['name'], MATS[m]['name'].lower())


def men(base, m):
    return '%s (%s)' % (base['en'], MAT_EN[m])


def build():
    """Все рецепты на металл: из WoW, затем придуманные по образцу WoW того же металла. Повторяется, пока поднимаются цены."""
    global report_ok, report_bad, report_none, new_crafts, logic_rows, logic_crafts, PICK
    report_ok, report_bad, report_none, new_crafts, logic_rows, logic_crafts, PICK = [], [], [], [], [], [], {}
    for (k, m), L in sorted(cand.items()):
        bases, share = KINDS[k]
        if m and MATS[m].get('weaponOnly') and k in ARMOR:
            continue
        L.sort(key=lambda x: x[0])
        have_old = [c for c in old if c['item'] == bases[0] and c.get('mat', '') == m]
        pick = None
        if have_old:
            pick = next((x for x in L if x[1]['en'] == have_old[0]['en']), None)
        if not pick:
            pick = next((x for x in L if all(REA[r].lower() in KNOWN0 for r, _ in x[2]['ings'])), None)
        if not pick:
            # нет рецепта на одних известных ингредиентах — берется тот, где меньше новых, и они добавляются по WoW
            ok = [x for x in L if all(addable(REA[r]) for r, _ in x[2]['ings'])]
            if ok:
                pick = min(ok, key=lambda x: (sum(REA[r].lower() not in KNOWN0 for r, _ in x[2]['ings']), x[0]))
                for r, _ in pick[2]['ings']:
                    ensure(REA[r])
        if not pick:
            report_none.append((k, m, [(x[1]['en'], [REA[r] for r, _ in x[2]['ings'] if not addable(REA[r])]) for x in L]))
            continue
        PICK[(k, m)] = pick
        skill, w, c = pick
        wb = [(REA[r], a) for r, a in c['ings']]
        if MBAR[m] not in dict(wb):
            continue
        for bi, bid in enumerate(bases):
            base = ids[bid]
            if any(c2['item'] == bid and c2.get('mat', '') == m for c2 in old):
                continue
            name = ru(w['id']) if bi == 0 else mname(base, m)
            r = make(base, share, m, wb, [], name, w['en'] if bi == 0 else men(base, m), 'Кузнечное дело', skill,
                     dict(k=k, en=w['en']))
            if not r:
                report_bad.append(dict(k=k, m=m, base=base['name'], en=w['en'], skill=skill))
                continue
            report_ok.append(r[0])
            new_crafts.append({**r[1], 'wow': w['id'], 'auto': True})
    have = {(c['item'], c.get('mat', '')) for c in old + new_crafts}
    metals = [x['id'] for x in d['rules']['grades']['materials']]
    # пробелы в видах из WoW и вещи «Металл» без рецепта WoW — по образцу рецепта WoW близкого вида на тот же металл
    todo = [(k, bases, share, NEAR[k], 'Кузнечное дело', [], k in ARMOR, 'нет рецепта WoW этого вида на этот металл; образец — '
             'рецепт WoW близкого вида на тот же металл, слитки по массе вещи') for k, (bases, share) in KINDS.items()]
    todo += [(k, v[0], v[1], v[2], v[3], v[4], k in LOGIC_ARMOR, v[5]) for k, v in LOGIC_KINDS.items()]
    for k, bases, share, near, prof, extra, armor, why in todo:
        for m in metals:
            if armor and MATS[m].get('weaponOnly'):
                continue
            if near is None:
                sk = min((p[0] for (kk, mm), p in PICK.items() if mm == m), default=None)
                if sk is None:
                    continue
                wb = [(MBAR[m], 1), ('Wooden Stock' if tier(sk) <= 1 else 'Heavy Stock', 1), ('Handful of Copper Bolts', 1)]
                tmpl = None
            else:
                kk = next((x for x in near if (x, m) in PICK and MBAR[m] in [REA[r] for r, _ in PICK[(x, m)][2]['ings']]), None)
                if not kk:
                    continue
                sk, w, c = PICK[(kk, m)]
                wb = [(REA[r], a) for r, a in c['ings']]
                tmpl = w
            for bid in bases:
                base = ids[bid]
                if (bid, m) in have:
                    continue
                r = make(base, share, m, wb, extra, mname(base, m), men(base, m), prof, sk,
                         dict(k=k, tmpl=(ru(tmpl['id']) + ' (' + tmpl['en'] + ')') if tmpl else 'Грубо сработанный огнестрел', why=why))
                if not r:
                    continue
                have.add((bid, m))
                logic_rows.append(r[0])
                logic_crafts.append({**r[1], 'logic': True, 'auto': True})


for _ in range(4):
    build()
    if not RAISE_NEED:
        break
    for bid, v in RAISE_NEED.items():
        it = ids[bid]
        RAISED.setdefault(bid, (price(it), v))
        RAISED[bid] = (RAISED[bid][0], v)
        set_price(it, v)
    RAISE_NEED.clear()

# ингредиенты и прочее, что в WoW делают по рецепту: строка «Профессия» в описании (первый рецепт), второй — crafts с vname
ING_SKIP = {'Light Leather'}  # из Испорченных обрывков кожи в WoW: кожу получают снятием шкур
ing_rec, ing_none = [], []


def ing_recipes(it, new=False):
    en = it.get('en')
    w = WI.get(en)
    by = (w or {}).get('by') or ([EXTRA_REC[en]] if en in EXTRA_REC else [])
    if not by or en in ING_SKIP:
        return
    for ci, c in enumerate(by):
        prof = PROF[c['prof']]
        names = [r if isinstance(r, str) else REA[r] for r, _ in c['ings']]
        miss = [n for n in names if not addable(n)]
        if miss:
            ing_none.append((en, prof, miss))
            continue
        for n in names:
            ensure(n)
        L = []
        wt = float(str(it.get('weight') or '0').split()[0])
        msum = sum(x for n, (rr, x) in zip(names, c['ings']) if n in METALS)
        for n, (r, a) in zip(names, c['ings']):
            # слитки на деталь — по массе детали (трубы, устройства), кроме плавки (слиток из руды и слитков)
            if n in METALS and en not in METALS and wt > 0:
                a = max(1, round(wt * 1.25 * a / msum))
            # руда и слиток весят по 1 кг: на слиток — одна руда (в WoW на слиток черного железа уходит 8)
            if n.endswith(' Ore'):
                a = 1
            L.append([n, a])
        if ci > 0 and any(r['en'] == en and r['ings'] == L for r in ing_rec):
            continue  # тот же рецепт под другой профессией (Зачарованный ториевый слиток) — один
        cost = sum(ing_price(n) * a for n, a in L) / c['out'][0]
        ing_rec.append(dict(en=en, prof=prof, skill=c['skill'], ings=L, out=c['out'][0], alt=ci > 0, new=new, cost=cost,
                            val=price(it) if not new else it['value'], wid=(w or {}).get('id')))
        for n, _ in L:
            if n in NEWBY:
                used_new.add(n)


# вещи, которым рецепт уже вписан этим скриптом (для повторного запуска и отчета) — design/avpp-recipes/wow-ings.json
DONEF = SRC + '/wow-ings.json'
DONE_EN = set(json.load(open(DONEF, encoding='utf-8'))) if os.path.exists(DONEF) else set()
for it in items:
    if (it.get('en') in DONE_EN or not re.search(r'Ингредиенты:', it.get('notes') or '')) and not (
            it.get('weapons') or it.get('kind') in ('armor', 'shield')):
        ing_recipes(it)
# новые ингредиенты — только нужные рецептам выше, со своими рецептами (Арканитовый слиток тянет Тайный кристалл)
done = set()
while used_new - done:
    for n in sorted(used_new - done):
        done.add(n)
        if not item_of(n):
            ing_recipes(NEWBY[n], True)

# --- рецепты по логике на вещи без металла (решение автора 09.12.2026: «придумываем по логике») ---
# Масса: кожа — кусок 0,5 кг ×1,5, ткань — рулон 0,25 кг ×1,3 (design/avpp-recipes/mass-pass.md); древесина — одна заготовка
# на вещь (две-три на большую), а не по массе: Простая древесина стоит как материал для жезлов. Цена: материалы не дороже
# половины цены вещи; если дороже — цена поднимается до 2 сумм материалов, но не больше чем втрое; иначе рецепт не вносится.
LOGIC_NOTES = [
    # Кулинария
    ('av-0', 'Кулинария', 0, [('Simple Flour', 1), ('Refreshing Spring Water', 1)], 2, 'хлеб из муки и воды; из мешочка муки — 2 краюхи'),
    ('av-1', 'Кулинария', 0, [('Simple Flour', 1), ('Refreshing Spring Water', 1), ('Small Egg', 1)], 1, 'сдобный хлеб: мука, вода, яйцо'),
    ('av-3', 'Кулинария', 1, [('Simple Flour', 1), ('Refreshing Spring Water', 1), ('Mild Spices', 1)], 1, 'хлеб с пряностями'),
    ('av-4', 'Кулинария', 2, [('Simple Flour', 1), ("Tel'Abim Banana", 1), ('Small Egg', 1)], 1, 'хлеб с бананами'),
    ('av-8', 'Кулинария', 0, [('Chunk of Boar Meat', 4), ('Salt', 1)], 4, 'вяленое соленое мясо; соли хватает на 4 порции'),
    ('av-11', 'Кулинария', 2, [('Bear Meat', 2), ('Hot Spices', 1)], 1, 'сытное блюдо из мяса с острыми специями'),
    # Кузнечное дело
    ('av-39', 'Кузнечное дело', 0, [('Copper Bar', 2), ('Weak Flux', 1)], 1, 'кирка 4 кг: доля металла 0,5, как у топора; рукоять не считается'),
    ('av-40', 'Кузнечное дело', 0, [('Copper Bar', 1), ('Weak Flux', 1)], 3, 'малый нож 0,25 кг: доля 0,9; из слитка — 3 ножа'),
    ('av-41', 'Кузнечное дело', 1, [('Bronze Bar', 1), ('Weak Flux', 1)], 1, 'молот 2 кг: доля 0,5; бронза — дешевый прочный металл'),
    ('av-53', 'Кузнечное дело', 0, [('Copper Bar', 1)], 1, 'по образцу Серебряного жезла WoW (слиток и шлифовальные камни), без камней'),
    ('av-54', 'Кузнечное дело', 0, [('Rough Stone', 1)], 1, 'плавень — толченый камень'),
    ('av-55', 'Кузнечное дело', 1, [('Heavy Stone', 2)], 1, 'плавень — толченый тяжелый камень'),
    ('av-74', 'Кузнечное дело', 1, [('Iron Bar', 1)], 1, 'набор отмычек 0,1 кг; по образцу Ключа-отмычки WoW (слиток металла)'),
    ('avg-15', 'Кузнечное дело', 0, [('Heavy Stone', 6), ('Simple Wood', 1)], 1, 'каменный боек и деревянная рукоять'),
    # Инженерное дело: дерево и механика (приклады, луки, самострелы, фонари, боеприпасы)
    ('av-42', 'Инженерное дело', 0, [('Simple Wood', 1), ('Coarse Thread', 1)], 1, 'удилище из заготовки и леска'),
    ('av-44', 'Инженерное дело', 0, [('Delicate Copper Wire', 2)], 1, 'блесна из медной проволоки'),
    ('av-62', 'Инженерное дело', 0, [('Simple Wood', 1)], 1, 'приклад из одной заготовки'),
    ('av-63', 'Инженерное дело', 1, [('Simple Wood', 2), ('Handful of Copper Bolts', 1)], 1, 'тяжелый приклад на винтах'),
    ('av-71', 'Инженерное дело', 0, [('Copper Bar', 1), ('Empty Vial', 1)], 1, 'медный корпус и стекло'),
    ('avg-7', 'Инженерное дело', 0, [('Simple Wood', 1)], 1, 'шест из одной заготовки'),
    ('avg-13', 'Инженерное дело', 0, [('Simple Wood', 1)], 1, 'посох из одной заготовки'),
    ('avg-21', 'Инженерное дело', 0, [('Simple Wood', 1)], 1, 'посох из одной заготовки'),
    ('avg-30', 'Инженерное дело', 0, [('Simple Wood', 1), ('Coarse Thread', 1)], 1, 'дерево и тетива из грубой нити'),
    ('avg-31', 'Инженерное дело', 1, [('Simple Wood', 1), ('Fine Thread', 1), ('Medium Leather', 1)], 1, 'дерево, тетива, кожаная обмотка'),
    ('avg-32', 'Инженерное дело', 2, [('Simple Wood', 2), ('Silken Thread', 1), ('Heavy Leather', 1)], 1, 'длинное плечо из двух заготовок, шелковая тетива'),
    ('avg-33', 'Инженерное дело', 1, [('Simple Wood', 2), ('Bronze Bar', 1), ('Handful of Copper Bolts', 1), ('Fine Thread', 1)], 1,
     'ложе, бронзовая дуга и спуск на винтах'),
    ('avg-43', 'Инженерное дело', 0, [('Simple Wood', 1), ('Copper Bar', 1)], 2, 'древки из заготовки, медные наконечники; на 2 пачки'),
    ('avg-44', 'Инженерное дело', 0, [('Simple Wood', 1), ('Copper Bar', 1)], 2, 'как стрелы'),
    ('avg-45', 'Инженерное дело', 0, [('Copper Bar', 1), ('Rough Blasting Powder', 2)], 2,
     'по правилу патронов (mass-pass.md): из медного слитка 2 пачки, 2 меры пороха'),
    ('av-t3', 'Инженерное дело', 1, [('Leaded Vial', 6), ('Bronze Tube', 2), ('Copper Bar', 2)], 1, 'колбы, трубки, медная горелка'),
    ('av-t7', 'Инженерное дело', 1, [('Bronze Bar', 4), ('Handful of Copper Bolts', 4), ('Copper Tube', 1)], 1, 'инструменты из бронзы и запас винтов'),
    ('av-t4', 'Кузнечное дело', 1, [('Iron Bar', 6), ('Blacksmith Hammer', 1), ('Heavy Leather', 2)], 1,
     'клещи, зубила, наковаленка: 9 кг, доля металла 0,5; молот и кожаный фартук'),
    # Наложение чар: жезлы по образцу Малого магического жезла WoW (Простая древесина и субстанция) и стихия жезла
    ('avg-38', 'Наложение чар', 2, [('Simple Wood', 1), ('Lesser Magic Essence', 1), ('Fire Oil', 1)], 1, 'по образцу Малого магического жезла WoW, огонь — Зажигательное масло'),
    ('avg-39', 'Наложение чар', 2, [('Simple Wood', 1), ('Lesser Magic Essence', 1), ('Wintersbite', 1)], 1, 'по образцу Малого магического жезла WoW, лед — Морозник'),
    ('avg-40', 'Наложение чар', 2, [('Simple Wood', 1), ('Lesser Magic Essence', 1), ('Dust of Decay', 1)], 1, 'по образцу Малого магического жезла WoW, тьма — Пыль тления'),
    # Кожевничество
    ('avg-41', 'Кожевничество', 0, [('Light Leather', 2), ('Coarse Thread', 1)], 1, 'колчан 0,5 кг'),
    ('avg-42', 'Кожевничество', 0, [('Light Leather', 1), ('Coarse Thread', 1)], 1, 'подсумок 0,25 кг'),
    ('avg-52', 'Кожевничество', 0, [('Light Leather', 14), ('Coarse Thread', 2)], 1, 'комплект 4,5 кг из тонкой кожи'),
    ('avg-53', 'Кожевничество', 1, [('Medium Leather', 29), ('Coarse Thread', 2)], 1, 'комплект 9,5 кг из жесткой кожи'),
    ('avg-54', 'Кожевничество', 1, [('Heavy Leather', 29), ('Salt', 2), ('Fine Thread', 2)], 1, 'комплект 9,5 кг из толстой кожи, выделанной солью'),
    ('avg-55', 'Кожевничество', 2, [('Thick Leather', 36), ('Fine Thread', 2)], 1, 'комплект 12 кг из плотной кожи, вареной'),
    ('avg-63', 'Кожевничество', 0, [('Light Leather', 6), ('Coarse Thread', 1)], 1, 'жилет 2 кг (как в mass-pass.md: жилет — 6 кусков)'),
    ('avg-64', 'Кожевничество', 2, [('Thick Leather', 23), ('Fine Thread', 1)], 1, 'жилет 7,5 кг из плотной кожи'),
    ('avg-71', 'Кожевничество', 1, [('Simple Wood', 2), ('Heavy Leather', 8), ('Fine Thread', 1)], 1, 'дерево, обтянутое толстой кожей (треть массы)'),
    ('avg-73', 'Кожевничество', 2, [('Simple Wood', 3), ('Heavy Leather', 12), ('Fine Thread', 1)], 1, 'большой щит: дерево и толстая кожа'),
    ('avg-74', 'Кожевничество', 0, [('Simple Wood', 1), ('Medium Leather', 1), ('Coarse Thread', 1)], 1, 'малый деревянный щит в коже'),
    ('av-t0', 'Кожевничество', 0, [('Medium Leather', 10), ('Copper Bar', 2), ('Empty Vial', 4), ('Coarse Thread', 1)], 1, 'сумки, серп, банки'),
    ('av-t5', 'Кожевничество', 0, [('Copper Bar', 2), ('Skinning Knife', 1), ('Medium Leather', 4), ('Coarse Thread', 2)], 1, 'резаки, шилья, кожаный сверток'),
    # Портняжное дело
    ('av-48', 'Портняжное дело', 0, [('Linen Cloth', 1)], 1, 'нить из льняного материала'),
    ('av-49', 'Портняжное дело', 1, [('Wool Cloth', 1)], 1, 'нить из шерсти'),
    ('av-50', 'Портняжное дело', 2, [('Silk Cloth', 1)], 1, 'нить из шелка'),
    ('av-51', 'Портняжное дело', 2, [('Silk Cloth', 3)], 1, 'крученая нить из шелка'),
    ('av-52', 'Портняжное дело', 3, [('Runecloth', 2)], 1, 'нить из рунической ткани'),
    ('av-64', 'Портняжное дело', 0, [('Bolt of Linen Cloth', 8), ('Coarse Thread', 2)], 1, 'рюкзак 1,5 кг из льна'),
    ('av-67', 'Портняжное дело', 0, [('Linen Cloth', 10), ('Coarse Thread', 1)], 1, 'одеяло 2 кг из льняного материала'),
    ('av-68', 'Портняжное дело', 0, [('Linen Cloth', 31), ('Coarse Thread', 4)], 1, 'полотнище 6 кг, растяжки из нити'),
    ('av-69', 'Портняжное дело', 0, [('Linen Cloth', 4)], 1, 'веревка 0,75 кг из льна'),
    ('avg-49', 'Портняжное дело', 1, [('Bolt of Woolen Cloth', 5), ('Fine Thread', 1)], 1, 'вязаный комплект 1 кг из шерсти'),
    ('avg-50', 'Портняжное дело', 0, [('Bolt of Linen Cloth', 31), ('Coarse Thread', 3)], 1, 'комплект 6 кг из льна'),
    ('avg-51', 'Портняжное дело', 1, [('Bolt of Woolen Cloth', 31), ('Fine Thread', 3)], 1, 'комплект 6 кг из шерсти'),
    ('avg-61', 'Портняжное дело', 0, [('Bolt of Linen Cloth', 3), ('Coarse Thread', 1)], 1, 'рубаха 0,5 кг из льна'),
    ('avg-62', 'Портняжное дело', 1, [('Bolt of Woolen Cloth', 3), ('Coarse Thread', 1)], 1, 'туника 0,5 кг из шерсти'),
    ('av-t6', 'Портняжное дело', 0, [('Copper Bar', 1), ('Bolt of Linen Cloth', 4), ('Coarse Thread', 4)], 1, 'ножницы, иглы, лоскут и нитки'),
    # Алхимия, Ювелирное дело
    ('av-61', 'Алхимия', 0, [('Empty Vial', 1), ('Rough Stone', 1)], 1, 'краска из толченого камня'),
    ('av-t8', 'Ювелирное дело', 1, [('Copper Bar', 2), ('Delicate Copper Wire', 4), ('Rough Grinding Stone', 2)], 1, 'щипцы, проволока, точильные камни'),
]
# не делаются: нет подходящих материалов в данных или вещь добывают
LOGIC_SKIP = [
    ('av-2', 'нужна кукуруза — ее нет в данных'), ('av-5', 'нужна вишня — ее нет в данных'),
    ('av-6', 'фрукт — собирают или покупают'), ('av-7', 'фрукт — собирают или покупают'), ('av-9', 'сырое мясо — добыча'),
    ('av-43', 'наживка — ее копают'), ('av-45', 'нет стекла или песка в данных'), ('av-46', 'нет стекла и свинца в данных'),
    ('av-47', 'нет стекла и хрусталя в данных'), ('av-56', 'уголь добывают'), ('av-57', 'соль добывают'),
    ('av-58', 'специи покупают'), ('av-59', 'специи покупают'), ('av-60', 'специи покупают'),
    ('av-70', 'нужна смола — ее нет в данных'), ('av-72', 'нужен жир или масло — их нет в данных'), ('av-73', 'кремень — добыча'),
    ('avk-totem-earth', 'тотем шаман делает сам, не ремеслом'), ('avk-totem-fire', 'тотем шаман делает сам, не ремеслом'),
    ('avk-totem-water', 'тотем шаман делает сам, не ремеслом'), ('avk-totem-air', 'тотем шаман делает сам, не ремеслом'),
    ('avk-hearth', 'камень возвращения дает трактирщик'),
]
logic_notes, logic_none = [], []
for iid, prof, t, L, out, why in LOGIC_NOTES:
    it = ids[iid]
    if not all(addable(n) for n, _ in L):
        logic_none.append((it['name'], 'нет: ' + ', '.join(n for n, _ in L if not addable(n))))
        continue
    for n, _ in L:
        ensure(n)
        if n in NEWBY:
            used_new.add(n)
    cost = sum(ing_price(n) * a for n, a in L) / out
    val = price(it)
    new = val
    if 2 * cost > val + 1e-9:
        new = math.ceil(2 * cost * 100 - 1e-9) / 100
        if new > 3 * val + 1e-9:
            logic_none.append((it['name'], 'материалы %s за штуку при цене %s: цена выросла бы в %.1f раза' % (coins(cost), coins(val), new / val)))
            continue
    logic_notes.append(dict(id=iid, name=it['name'], prof=prof, tier=t, ings=L, out=out, why=why, val=val, new=new, cost=cost))
while used_new - done:
    for n in sorted(used_new - done):
        done.add(n)
        if not item_of(n):
            ing_recipes(NEWBY[n], True)


# --- запись ---
if WRITE:
    nid = [max(int(i['id'][6:]) for i in items if re.fullmatch(r'av-ing\d+', i['id']))]
    for n in NEW:
        if n['en'] not in used_new or item_of(n['en']):
            continue
        nid[0] += 1
        iid = 'av-ing%d' % nid[0]
        # у новых из выгрузки WoW расчет цены — только в отчете, в описании — коротко
        why = ('по цене в WoW относительно похожих вещей' if n['why'].startswith('цена продажи') else
               'две суммы материалов' if n['why'].startswith('2 суммы') else n['why'].replace('цена — ', '', 1)) if n.get('auto') else n['why'].replace('цена — ', '', 1)
        notes = 'Ингредиент рецептов. Цена ориентировочная — %s. Название по WoW (%s, предмет %d).' % (why, n['en'], n['wid'])
        if n.get('gather'):
            g = n['gather']
            notes += (' Продается у %s.' % g.split(' у ', 1)[1]) if g.startswith('покупка') else ' Добыча: %s.' % g
        o = {'id': iid, 'name': ru(n['wid']), 'en': n['en'], 'grp': 'Сырье и ремесло / Ингредиенты рецептов', 'value': n['value'], 'cur': 'с',
             'weight': n['weight'], 'notes': notes, 'tags': ['АвПП', 'Сырье и ремесло'], 'tl': 3, 'src': 'S', 'reference': 'АвПП 13 (рецепты)',
             'icon': 'systems/avpp/art/items/%s.webp' % iid}
        items.append(o)
        by_en[n['en'].lower()] = o
        de[iid] = n['desc']
        icon = n.get('icon') or WI.get(n['en'], {}).get('icon') or J['reagents'].get(str(n['wid']), {}).get('icon')
        jp = '%s/icons/%s.jpg' % (SRC, icon)
        if not os.path.exists(jp):
            urllib.request.urlretrieve('https://wow.zamimg.com/images/wow/icons/large/%s.jpg' % icon, jp)
        from PIL import Image, ImageDraw
        mask = Image.new('L', (320, 320), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, 319, 319), radius=28, fill=255)
        mask = mask.point(lambda v: 255 if v > 127 else 0)
        im = Image.open(jp).convert('RGB')
        ww, hh = im.size
        im = im.crop((2, 2, ww - 2, hh - 2)).resize((320, 320), Image.LANCZOS).convert('RGBA')
        im.putalpha(mask)
        im.save('%s/%s.webp' % (ART, iid), 'WEBP', quality=90)
    d['crafts'] = old + new_crafts + logic_crafts
    for r in ing_rec:
        it = item_of(r['en'])
        if not it:
            continue
        line = 'Профессия: %s, ступень %s.%s Ингредиенты: %s.' % (
            r['prof'], TIER[tier(r['skill'])], (' Выход: %d шт.' % r['out']) if r['out'] > 1 else '', itxt([[ing_name(n), a] for n, a in r['ings']]))
        if not r['alt']:
            if 'Ингредиенты:' not in (it.get('notes') or ''):
                it['notes'] = ((it.get('notes') or '').rstrip() + ' ' + line).strip()
        else:
            d['crafts'].append({'name': it['name'], 'en': it['en'], 'item': it['id'], 'prof': r['prof'], 'tier': tier(r['skill']),
                                'vname': 'превращение' if r['prof'] == 'Алхимия' else r['prof'].lower(),
                                'ings': [[ing_name(n), a] for n, a in r['ings']], **({'out': r['out']} if r['out'] > 1 else {}),
                                **({'wow': r['wid']} if r.get('wid') else {}), 'auto': True})
    for r in logic_notes:
        it = ids[r['id']]
        if r['new'] != r['val']:
            set_price(it, r['new'])
        line = 'Профессия: %s, ступень %s.%s Ингредиенты: %s.' % (
            r['prof'], TIER[r['tier']], (' Выход: %d шт.' % r['out']) if r['out'] > 1 else '', itxt([[ing_name(n), a] for n, a in r['ings']]))
        n0 = re.sub(r'\s*Профессия:[^.]*\.', '', it.get('notes') or '')
        it['notes'] = (n0.rstrip() + ' ' + line).strip()
    json.dump(sorted(DONE_EN | {r['en'] for r in ing_rec}), open(DONEF, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    out = json.dumps(de, ensure_ascii=False, indent=1)
    if '\r\n' in raw:
        out = out.replace('\n', '\r\n')
    io.open(DP, 'w', encoding='utf-8', newline='').write(out + (('\r\n' if '\r\n' in raw else '\n') if raw.endswith('\n') else ''))


def mat(m):
    return MATS[m]['name']


def ingl(r):
    return itxt([[ing_name(n), a] for n, a in r['ings']]) + (' *' if r['scaled'] else '') + (
        (' (без: %s)' % ', '.join(ing_name(x) for x in r['dropped'])) if r['dropped'] else '')


# --- отчет: рецепты из WoW ---
R = ['# Рецепты из WoW Classic на изделия АвПП (09–10.12.2026)', '',
     'Скрипт — `tools/avpp-recipes-wow.py`, правила — в его начале. Придуманные рецепты — в `logic-pass.md`.', '',
     '## Поднятые цены: одни слитки выходили дороже половины цены вещи (%d)' % len(RAISED), '',
     'Решение автора 09.12.2026: поднять. Новая цена — 2 суммы слитков и еще четверть на плавень, кожу и камни (по металлу, '
     'где нужно больше всего), с округлением вверх до 5 медяков. Дорогое прочее (самоцветы, стихии) убирается по правилу ×2.', '', '| Вещь | Была | Стала |', '|---|---|---|']
for bid, (a, b) in sorted(RAISED.items(), key=lambda x: ids[x[0]]['name']):
    R.append('| %s | %s | %s |' % (ids[bid]['name'], coins(a), coins(b)))
R += ['', '## Рецепты кузнеца на металл: внесено %d' % len(report_ok), '',
      '| Вещь | Металл | Рецепт | По рецепту WoW | Ступень | Ингредиенты | Выход | Цена вещи | Материалы |', '|---|---|---|---|---|---|---|---|---|']
for r in sorted(report_ok, key=lambda r: (r['base'], r['val'])):
    R.append('| %s | %s | %s | %s (%d) | %s | %s | %s | %s | %s |' % (r['base'], mat(r['m']), r['name'], r['en'], r['skill'],
             TIER[tier(r['skill'])], ingl(r), r['out'], coins(r['val']), coins(r['cost'])))
R += ['', '\\* прочие материалы уменьшены в доле слитков: по WoW выходили дороже половины цены вещи.', '']
if report_bad:
    R += ['## Не внесено: одни слитки дороже половины цены и после подъема (%d)' % len(report_bad), '']
    R += ['- %s, %s (%s)' % (r['base'], mat(r['m']), r['en']) for r in report_bad] + ['']
if report_none:
    R += ['## Сочетания вида и металла без рецепта WoW на известных ингредиентах', '']
    for k, m, L in report_none:
        R.append('- %s, %s: %s' % (k, mat(m), '; '.join('%s (нет: %s)' % (e, ', '.join(x)) for e, x in L)))
    R.append('')
R += ['## Рецепты ингредиентов: внесено %d' % len(ing_rec), '']
for r in ing_rec:
    R.append('- %s (%s) — %s, %s%s: %s%s; цена %s, материалы на штуку %s%s' % (
        ing_name(r['en']), r['en'], r['prof'], TIER[tier(r['skill'])], ' (второй рецепт)' if r['alt'] else '',
        itxt([[ing_name(n), a] for n, a in r['ings']]), (', выход %d' % r['out']) if r['out'] > 1 else '', coins(r['val']), coins(r['cost']),
        ' — **дороже половины цены**' if 2 * r['cost'] > r['val'] + 1e-9 else ''))
if ing_none:
    R += ['', '## Рецепты WoW, у которых нет ингредиента и в выгрузке WoW (не внесены)', '']
    R += ['- %s — %s: нет %s' % (en, prof, ', '.join(miss)) for en, prof, miss in ing_none]
R += ['', '## Новые ингредиенты: %d' % len(used_new), '',
      'Цена — по цене продажи в WoW (подробности — в описании каждого); вещь с рецептом — не дешевле 2 сумм материалов.', '']
for n in NEW:
    if n['en'] in used_new:
        R.append('- %s — %s (%s): %s.%s %s' % (ing_name(n['en']), n['en'], coins(n['value']), n['why'],
                                             (' Добыча: %s.' % n['gather']) if n.get('gather') else '', n['desc']))
io.open(SRC + '/wow-pass.md', 'w', encoding='utf-8').write('\n'.join(R) + '\n')

# --- отчет: рецепты по логике ---
L = ['# Рецепты по логике — для просмотра автором (10.12.2026)', '',
     'Решение автора 09.12.2026: где в WoW рецепта нет, составы придумываем по логике. Здесь все такие рецепты, '
     'отдельно от взятых из WoW (`wow-pass.md`). Скрипт — `tools/avpp-recipes-wow.py`.', '',
     '## Вещи из металла: %d рецептов' % len(logic_rows), '',
     'Слитки — по массе вещи (доля металла × 1,25, слиток 1 кг; мифрил вдвое легче). Прочие материалы — из рецепта WoW '
     'того же металла на близкий вид вещи (образец указан); если выходит дороже половины цены, прочее уменьшается в доле '
     'слитков, а самое дорогое убирается. Если одни слитки дороже половины цены, цена вещи поднята (таблица в конце).', '']
for k in list(KINDS) + list(LOGIC_KINDS):
    rows = [r for r in logic_rows if r['k'] == k]
    if not rows:
        continue
    L += ['### %s' % ', '.join(sorted({r['base'] for r in rows})), '', rows[0]['why'] + '.', '',
          '| Вещь | Металл | Ступень | Ингредиенты | Выход | Цена | Материалы | Образец |', '|---|---|---|---|---|---|---|---|']
    for r in sorted(rows, key=lambda r: (r['base'], MATS[r['m']]['mult'])):
        L.append('| %s | %s | %s | %s | %s | %s | %s | %s |' % (r['base'], mat(r['m']), TIER[tier(r['skill'])], ingl(r), r['out'],
                 coins(r['val']), coins(r['cost']), r['tmpl']))
    L.append('')
L += ['\\* прочие материалы уменьшены в доле слитков.', '', '## Прочие вещи: %d рецептов' % len(logic_notes), '',
      'Масса: кожа — кусок 0,5 кг ×1,5, ткань — рулон 0,25 кг ×1,3 (`mass-pass.md`). Древесина — одна заготовка на вещь '
      '(две-три на большую), а не по массе: Простая древесина стоит как материал для жезлов. Если материалы дороже половины '
      'цены, цена поднята до 2 сумм материалов; больше чем втрое не поднимали — такие вещи в списке ниже.', '',
      '| Вещь | Профессия | Ступень | Ингредиенты | Выход | Цена | Материалы | Почему так |', '|---|---|---|---|---|---|---|---|']
for r in sorted(logic_notes, key=lambda r: (r['prof'], r['tier'], r['name'])):
    L.append('| %s | %s | %s | %s | %s | %s | %s | %s |' % (r['name'], r['prof'], TIER[r['tier']], itxt([[ing_name(n), a] for n, a in r['ings']]),
             r['out'], coins(r['val']) + ('' if r['new'] == r['val'] else ' → **%s**' % coins(r['new'])), coins(r['cost']), r['why']))
L += ['', '## Без рецепта (%d)' % (len(logic_none) + len(LOGIC_SKIP)), '']
L += ['- %s — %s' % (n, why) for n, why in logic_none]
L += ['- %s — %s' % (ids[i]['name'], why) for i, why in LOGIC_SKIP]
L += ['', '## Поднятые цены вещей из металла', '', 'Одни слитки выходили дороже половины цены: цена — 2 суммы слитков и еще четверть '
      '(тот же список, что в `wow-pass.md`).', '', '| Вещь | Была | Стала |', '|---|---|---|']
L += ['| %s | %s | %s |' % (ids[b]['name'], coins(x), coins(y)) for b, (x, y) in sorted(RAISED.items(), key=lambda x: ids[x[0]]['name'])]
L.append('')
io.open(SRC + '/logic-pass.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('металл WoW:', len(report_ok), 'не внесено', len(report_bad), 'нет ингредиентов', len(report_none), '| поднято цен', len(RAISED),
      '| по логике: металл', len(logic_rows), 'прочее', len(logic_notes), 'без рецепта', len(logic_none),
      '| ингредиенты', len(ing_rec), 'без ингредиента', len(ing_none), '| новые', len(used_new), sorted(used_new), '| write' if WRITE else '')
