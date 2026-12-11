# Проверка цифр АвПП (11.12.2026, просьба автора «перепроверь везде математику и цифры»): только чтение, отчет в
# design/avpp-recipes/math-audit-1211.md. Запуск: py -X utf8 tools/avpp-audit-math.py
import html, io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
d = json.load(open('app/systems/avpp/lib/avpp.json', encoding='utf-8'))
L = json.load(open('app/lore/avpp.json', encoding='utf-8'))
g = json.load(open('app/systems/gurps4/lib/equipment.json', encoding='utf-8'))
G = g if isinstance(g, list) else list(g.values())[0]
GN = {}
for e in G:
    GN.setdefault(e['name'], e)
items = d['items']
by = {i['name']: i for i in items}
ids = {i['id']: i for i in items}
M = {m['id']: m['mult'] for m in d['rules']['grades']['materials']}
out = []
def sec(t): out.append('\n## ' + t + '\n')
def row(*a): out.append('- ' + ' | '.join(str(x) for x in a))

def coins(v):
    c = round(float(v) * 100)
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'

# 1. цена: целое число меди, не отрицательная
sec('Цены: доли медяка и пустые')
for i in items:
    v = float(i['value'])
    if v < 0 or abs(v * 100 - round(v * 100)) > 1e-6:
        row(i['id'], i['name'], i['value'])
# 2. рецепты: ингредиенты есть в данных, цена не ниже материалов
TN = {'Ученик': 0, 'Подмастерье': 1, 'Умелец': 2, 'Искусник': 3}
K = {0: 2, 1: 2, 2: 2.5, 3: 3}
PREC = {'Серебряный слиток', 'Золотой слиток'}
def parse(s):
    r = []
    for p in re.split(r',\s*', s):
        m = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        r.append((m.group(1), int(m.group(2))) if m else (p.strip(), 1))
    return r
sec('Рецепты: неизвестные ингредиенты')
bad_ing, under = [], []
for i in items:
    n = i.get('notes', '')
    m = re.search(r'Профессия:[^.]*\.\s*(?:Выход: \d+ шт\.\s*)?Ингредиенты:\s*(.+?)\.?$', n)
    if not m:
        continue
    o = int((re.search(r'Выход: (\d+)', n) or [0, 1])[1])
    t = TN.get((re.search(r'ступень (\S+?)[.,]', n) or [0, 'Подмастерье'])[1], 1)
    for var in m.group(1).split(';'):
        Lv = parse(re.sub(r'^[^:]{1,20}:\s*', '', var.strip()))
        miss = [a for a, q in Lv if a not in by]
        if miss:
            row(i['name'], 'нет в данных: ' + ', '.join(miss))
            continue
        tot = sum(float(by[a]['value']) * q for a, q in Lv)
        k = 1.1 if tot and sum(float(by[a]['value']) * q for a, q in Lv if a in PREC) / tot >= .5 else K[t]
        need = k * tot / o
        if float(i['value']) + 0.005 < tot / o:
            under.append((i['name'], i['value'], tot / o, need))
sec('Рецепты: вещь дешевле своих материалов')
for x in under:
    row(x[0], 'цена ' + coins(x[1]), 'материалы ' + coins(x[2]))
sec('Рецепты на металл: ингредиенты и металл')
for c in d.get('crafts', []):
    miss = [a for a, q in c['ings'] if a not in by]
    if miss or (c.get('mat') and c['mat'] not in M) or c['item'] not in ids:
        row(c['name'], miss, c.get('mat'))
# 3. лор: «Цена» в карточках = данным
sec('Лор: цена в карточке не равна данным')
for pg in L['pages']:
    for m in re.finditer(r'<p>([^<]+)</p><p><i>([^<]*)</i></p><p><b>Цена</b> ([^<]+)</p>', pg.get('html', '')):
        n = html.unescape(m.group(1))
        if n in by and coins(by[n]['value']) != m.group(3).strip():
            row(pg['title'], n, 'лор ' + m.group(3), 'данные ' + coins(by[n]['value']))
# 4. числа в описаниях: «Вес N кг» и поле weight, цена в тексте
sec('Описания: вес в тексте не равен полю веса')
for i in items:
    m = re.search(r'Вес ([\d,.]+) кг', i.get('notes', ''))
    w = re.match(r'([\d.]+) kg', str(i.get('weight', '')))
    if m and w and abs(float(m.group(1).replace(',', '.')) - float(w.group(1))) > 0.011:
        row(i['name'], 'текст ' + m.group(1), 'поле ' + i['weight'])
sec('Описания: цена в тексте')
for i in items:
    for m in re.finditer(r'(?:Цена|цена|стоит)[^.;]{0,30}?(\d[\d,.]*)\s*([мсз])\b', i.get('notes', '')):
        row(i['name'], m.group(0), 'данные ' + coins(i['value']))
# 5. оружие и доспехи АвПП против GURPS с тем же английским названием: урон, СЛ, досягаемость, вес
sec('Оружие АвПП и GURPS с тем же названием')
def lb(w):
    m = re.match(r'([\d.]+) (lb|kg)', str(w or ''))
    return float(m.group(1)) * (0.5 if m.group(2) == 'lb' else 1) if m else None
for i in items:
    e = GN.get(i.get('en', ''))
    if not e or not i.get('weapons'):
        continue
    a = [(w.get('damage'), w.get('strength'), w.get('reach') or w.get('range')) for w in i['weapons']]
    b = [(w.get('damage'), w.get('strength'), w.get('reach') or w.get('range')) for w in e.get('weapons', [])]
    wi, we = lb(i.get('weight')), lb(e.get('weight'))
    if sorted(map(str, a)) != sorted(map(str, b)) or (wi and we and abs(wi - we) > 0.05):
        row(i['name'], 'АвПП %s, %s кг' % (a, wi), 'GURPS %s, %s кг' % (b, we))
# 6. наборы: «N шт» и цена за штуку в тексте
sec('Наборы «N шт»')
for i in items:
    m = re.search(r', (\d+) (?:шт|выстрелов)', i['name'])
    if m:
        row(i['name'], coins(i['value']), 'за штуку ' + coins(float(i['value']) / int(m.group(1))), i.get('notes', '')[:120])
io.open('design/avpp-recipes/math-audit-1211.md', 'w', encoding='utf-8').write('# Проверка цифр АвПП, 11.12.2026\n' + '\n'.join(out) + '\n')
print('\n'.join(out))
