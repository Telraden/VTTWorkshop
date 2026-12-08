# Дешевый металл, ткань и кожа (решение автора 08.12.2026, «что-то среднее»: серебро и медь не должны уходить из оборота).
# Ткань и кожа — тем же способом (решение автора 08.12.2026): обычные ткань, кожа и обработанные шкуры дешевле в 10 раз;
# редкие (Луноткань, Тенешелк, Плотная паутина, Ткань Скверны) — прежние.
# Руда и слитки обычных металлов (медь, олово, бронза, железо, сталь, мифрил, торий, истинное серебро, черное железо) и уголь
# дешевле в 10 раз; серебро и золото — монетный и ювелирный металл, их цены прежние.
# Цены вещей из рецептов со слитками считаются заново:
# - оружие, доспехи и одежда — книжная цена (как до подъема efcc704c) или 2 суммы материалов, что больше;
# - детали, патроны, ружья, кольца, статуэтки, бомбы — 2 суммы материалов на штуку (ремесло покупает материалы за половину цены);
# - основы рецептов на металл — книжная цена или столько, чтобы основа × множитель металла была не меньше 2 сумм материалов.
# Вне пересчета по массе (tools/avpp-recipes-mass.py) цены не меняются.
# Запуск: py -X utf8 tools/avpp-metal-prices.py <avpp.json до efcc704c> (повтор безопасен).
import io, json, os, re, sys
BASE = sys.argv[1]
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
b0 = {i['name']: float(i['value']) for i in json.load(open(BASE, encoding='utf-8'))['items']}
by = {i['name']: i for i in d['items']}
ids = {i['id']: i for i in d['items']}
M = {m['id']: m for m in d['rules']['grades']['materials']}
CHEAP = {'Медная руда': 1.25, 'Оловянная руда': 1, 'Железная руда': 2.5, 'Мифриловая руда': 12.5, 'Ториевая руда': 20,
         'Руда истинного серебра': 25, 'Руда черного железа': 37.5, 'Уголь': 0.5,
         'Медный слиток': 1.5, 'Бронзовый слиток': 1.35, 'Железный слиток': 3, 'Стальной слиток': 3.5,
         'Мифриловый слиток': 15, 'Ториевый слиток': 24, 'Слиток истинного серебра': 30,
         'Льняной материал': 0.02, 'Шерсть': 0.05, 'Шелковый материал': 0.1, 'Магическая ткань': 0.3, 'Руническая ткань': 1,
         'Тонкая кожа': 0.02, 'Жесткая кожа': 0.05, 'Толстая кожа': 0.2, 'Плотная кожа': 0.5, 'Грубая кожа': 1.5,
         'Обработанная плотная шкура': 0.8, 'Обработанная грубая шкура': 1.5}
old = {n: float(i['value']) for n, i in by.items()}
for n, v in CHEAP.items():
    by[n]['value'] = v


def parse(s):
    out = []
    for p in re.split(r',\s*', s):
        m = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        out.append((m.group(1), int(m.group(2))) if m else (p.strip(), 1))
    return out


def ings(it):
    n = it.get('notes', '')
    m = re.search(r'Профессия:[^.]*\.(?:\s*Ингредиенты:\s*(.+?)\.?$)', n)
    if not m:
        return None, 1
    f = re.sub(r'^[^:]{1,20}:\s*', '', m.group(1).split(';')[0])
    o = re.search(r'Выход: (\d+)', n)
    return parse(f), (int(o.group(1)) if o else 1)


def mat(L, out):
    return sum(float(by[a]['value']) * q for a, q in L if a in by) / out


def nice(v):
    st = 0.05 if v < 1 else 1 if v < 100 else 5 if v < 1000 else 50
    r = round(-(-round(v / st, 6) // 1) * st, 2)
    return int(r) if float(r).is_integer() else r


PROF = lambda it: (re.search(r'Профессия:\s*([^,.(]+)', it.get('notes', '')) or [None, ''])[1].strip()
# детали и вещи-«изделия по материалам» — 2 суммы материалов; готовые вещи (оружие, доспехи, одежда, сумки) — не дешевле книжной цены
# книжная цена — у оружия, доспехов и щитов, а также у вещей кожевников и портных (одежда, плащи, сумки, колчаны)
BOOK = lambda it: (it.get('kind') in ('armor', 'melee', 'ranged', 'shield') and not it.get('base') or it.get('grp') in ('Доспехи', 'Щиты')
                   or (PROF(it) in ('Кожевничество', 'Портняжное дело') and not it.get('grp', '').startswith('Сырье и ремесло')))
GUN = lambda it: bool(it.get('base')) or 'патрон' in it['name'].lower() or 'пули' in it['name'].lower()
# охват: рецепты, где в цепочке есть дешевый металл
rec = {n: ings(i) for n, i in by.items() if ings(i)[0]}


def has_metal(n, seen=()):
    L = rec.get(n, (None,))[0]
    return bool(L) and any(a in CHEAP or (a in rec and a not in seen and has_metal(a, seen + (n,))) for a, _ in L)


MASS = set(re.findall(r"^    '([^']+)': \(\[", io.open('tools/avpp-recipes-mass.py', encoding='utf-8').read(), re.M))
SCOPE = [n for n in rec if (has_metal(n) or GUN(by[n])) and n not in CHEAP]
MASS.add('Рулон льняной ткани')
for _ in range(20):
    ch = False
    for n in SCOPE:
        it = by[n]
        need = 2 * mat(*rec[n])
        floor = b0.get(n, old[n]) if (BOOK(it) and not GUN(it)) else 0
        v = max(nice(need), floor) if need else old[n]
        # вне пересчета по массе цены не трогаются (кроме ружей и патронов)
        if n not in MASS and not GUN(it):
            v = old[n]
        if abs(float(it['value']) - v) > 1e-9:
            it['value'] = v
            ch = True
    if not ch:
        break
for c in d['crafts']:
    b = ids[c['item']]
    if b['name'] in b0:
        b['value'] = b0[b['name']] if float(b0[b['name']]).is_integer() is False else int(b0[b['name']])
for c in d['crafts']:
    b = ids[c['item']]
    need = 2 * sum(float(by[a]['value']) * q for a, q in c['ings']) / M[c['mat']]['mult']
    if float(b['value']) + 1e-9 < need:
        b['value'] = nice(need)
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))


def coins(v):
    c = round(float(v) * 100)
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'


for n, i in by.items():
    if abs(float(i['value']) - old[n]) > 1e-9:
        print('| %s | %s | %s |' % (n, coins(old[n]), coins(i['value'])))
