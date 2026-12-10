# Второй проход цен АвПП (решение автора 09.12.2026: «все ценники подстроить под нашу экономику»):
# цена от материала, сложности работы и доступности слою населения (батрак — 15м в день, горожанин — около 50м).
# Правит то, что первый проход (tools/avpp-econ-1212.py) не трогал: напитки и простая еда, перевозки, базовые
# инструменты, эпический ездовой; затем та же цепочка рецептов (вещь не дешевле двух сумм материалов).
# Запуск: py -X utf8 tools/avpp-econ-1210b.py [--write]
import html, io, json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
WRITE = '--write' in sys.argv
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
items = d['items']
by = {i['name']: i for i in items}
ids = {i['id']: i for i in items}
M = {m['id']: m['mult'] for m in d['rules']['grades']['materials']}
old = {i['name']: float(i['value']) for i in items}
# сырье (слитки и руда) — цены первого прохода, по цепочке не дорожают
RAW = {'Медный слиток', 'Оловянный слиток', 'Бронзовый слиток', 'Железный слиток', 'Стальной слиток', 'Мифриловый слиток',
       'Ториевый слиток', 'Слиток истинного серебра', 'Слиток черного железа', 'Арканитовый слиток', 'Серебряный слиток',
       'Золотой слиток'}


def nice(v):
    st = 0.01 if v < 0.1 else 0.1 if v < 10 else 0.5 if v < 100 else 5
    r = round(-(-round(v / st, 6) // 1) * st, 2)
    return int(r) if float(r).is_integer() else r


FIX = {
    # напитки: порция питья — по карману батраку; дорогие соки — лакомство, не месячный заработок
    'Ледяное молоко': 0.02, 'Дынный сок': 0.03, 'Сладкий нектар': 0.05, 'Сок луноягоды': 0.08,
    'Славная утренняя роса': 0.15,
    # простая еда без бонуса: прием пищи — от 2м до 5м, выпечка с привозным — дороже, пирог — угощение
    'Небольшое яйцо': 0.01, 'Свежевыпеченный хлеб': 0.05, 'Подмокший кукурузный хлеб': 0.04,
    'Мулгорский хлеб с пряностями': 0.1, 'Свежий банановый хлеб': 0.3, 'Домашний пирог с вишней': 0.3,
    # перевозки: полет быстрее и дороже повозки, море — дешевле суши за то же расстояние
    'Полет на грифоне / виверне': 0.3, "Лодка: Аубердин – Рут'теран": 0.1,
    'Корабль: Аубердин – остров Лазурной Дымки': 0.5, 'Корабль: Менетил – Аубердин': 1,
    'Корабль: Менетил – Терамор': 1, 'Корабль: Кабестан – Пиратская бухта': 1,
    "Дирижабль: Подгород – Гром'гол": 1, 'Дирижабль: Оргриммар – Подгород': 1.5,
    "Дирижабль: Оргриммар – Гром'гол": 1.5, 'Подземный поезд: Штормград – Стальгорн': 0.2,
    # базовые инструменты: железная часть по цене железа (90м за кг) и работа
    'Шахтерская кирка': 2.7, 'Удочка': 0.05,
    # эпический ездовой — во столько же раз дешевле, во сколько обычный (8з → 2з)
    'Боевой ездовой (эпический)': 2250,
    # кожаная броня СП 1 не дешевле стеганой ткани СП 1 (кожа в GURPS дороже ткани)
    'Грубый кожаный жилет': 3, 'Тисненый кожаный жилет': 3.5, 'Грубый кожаный комплект': 15,
}
for n, v in FIX.items():
    by[n]['value'] = max(v, float(by[n]['value'])) if n.startswith(('Грубый кож', 'Тисненый')) else v

# цепочка рецептов
def parse(s):
    out = []
    for p in re.split(r',\s*', s):
        m = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        out.append((m.group(1), int(m.group(2))) if m else (p.strip(), 1))
    return out


def recipe(i):
    n = i.get('notes', '')
    m = re.search(r'Профессия:[^.]*\.\s*(?:Выход: \d+ шт\.\s*)?Ингредиенты:\s*(.+?)\.?$', n)
    if not m:
        return None
    o = re.search(r'Выход: (\d+)', n)
    var = [parse(re.sub(r'^[^:]{1,20}:\s*', '', v.strip())) for v in m.group(1).split(';')]
    return var, int(o.group(1)) if o else 1


PREC = {'Серебряный слиток', 'Золотой слиток'}


TIERK = {0: 2, 1: 2, 2: 2.5, 3: 3}
TN = {'Ученик': 0, 'Подмастерье': 1, 'Умелец': 2, 'Искусник': 3}


def ntier(it):
    m = re.search(r'ступень (Ученик|Подмастерье|Умелец|Искусник)', it.get('notes', ''))
    return TN[m.group(1)] if m else 1


def kfor(it, L, tier=None):
    tier = ntier(it) if tier is None else tier
    # 5. изделия, где серебро и золото — больше половины материалов: металл + 10% за работу
    tot = sum(float(by[a]['value']) * q for a, q in L if a in by)
    pm = sum(float(by[a]['value']) * q for a, q in L if a in PREC)
    if tot and pm / tot >= 0.5:
        return 1.1
    # сложность: чем выше ступень рецепта, тем больше в цене работы
    return TIERK.get(tier, 2)


R = {i['name']: recipe(i) for i in items}
R = {k: v for k, v in R.items() if v and k not in RAW and not by[k]['grp'].startswith('Сырье и ремесло / Ресурсы')}
crafts = d.get('crafts', [])
# превращения (Субстанция Воды ↔ Земли и т. п.) образуют круги: по ним цена не поднимается, иначе растет без конца
G = {}
for name, (var, out) in R.items():
    for L in var:
        for a, q in L:
            G.setdefault(a, set()).add(name)
for c in crafts:
    for a, q in c['ings']:
        G.setdefault(a, set()).add(ids[c['item']]['name'])


def reach(s):
    seen, st = set(), [s]
    while st:
        for y in G.get(st.pop(), ()):
            if y not in seen:
                seen.add(y)
                st.append(y)
    return seen


CYC = {n for n in G if n in reach(n)}
R = {k: v for k, v in R.items() if k not in CYC}
crafts_all = crafts
crafts = [c for c in crafts if ids[c['item']]['name'] not in CYC]
for it_ in range(40):
    ch = 0
    for name, (var, out) in R.items():
        it = by[name]
        need = max(nice(kfor(it, L) * sum(float(by[a]['value']) * q for a, q in L if a in by) / out) for L in var)
        if need > float(it['value']) + 1e-9:
            it['value'] = need
            ch += 1
    for c in crafts:
        b = ids[c['item']]
        mult = M.get(c.get('mat', ''), 1)
        L = c['ings']
        mat = sum(float(by[a]['value']) * q for a, q in L if a in by) / int(c.get('out') or 1)
        need = nice(kfor(b, L, 1) * mat / mult)  # у рецептов на металл ступень уже в множителе металла
        if need > float(b['value']) + 1e-9:
            b['value'] = need
            ch += 1
    if not ch:
        break


rows = [(i['grp'], i['name'], old[i['name']], float(i['value'])) for i in items if abs(old[i['name']] - float(i['value'])) > 1e-9]


def coins(v):
    c = round(float(v) * 100)
    if not c:
        return '0' if not float(v) else '%sм' % str(round(float(v) * 100, 1)).replace('.', ',')
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x)


for g, n, a, b in sorted(rows):
    print('| %s | %s | %s | %s |' % (g, n, coins(a), coins(b)))
print('изменено', len(rows))
if WRITE:
    io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    print('записано')
