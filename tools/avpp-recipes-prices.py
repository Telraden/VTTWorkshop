# Цены после пересчета по массе (решение автора 08.12.2026: «дороже вещи»): вещь из рецепта стоит не меньше
# 2 сумм своих материалов на штуку (ремесло покупает материалы за половину цены вещи, avpp-craft.js), цены вниз не идут.
# Рецепты на металл (crafts): поднимается цена основы, чтобы основа × множитель металла была не меньше 2 сумм материалов.
# Охват — рецепты tools/avpp-recipes-mass.py; цепочки (деталь → ружье) считаются до устойчивых цен. Повтор безопасен.
import io, json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
src = io.open('tools/avpp-recipes-mass.py', encoding='utf-8').read()
NAMES = re.findall(r"^    '([^']+)': \(\[", src, re.M) + ['Льняная сумка / Шерстяная сумка']
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
by = {i['name']: i for i in d['items']}
ids = {i['id']: i for i in d['items']}
M = {m['id']: m for m in d['rules']['grades']['materials']}


def parse(s):
    out = []
    for p in re.split(r',\s*', s):
        m = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        out.append((m.group(1), int(m.group(2))) if m else (p.strip(), 1))
    return out


def mat(it):
    n = it['notes']
    f = re.search(r'Ингредиенты:\s*(.+?)\.?$', n).group(1).split(';')[0]
    f = re.sub(r'^[^:]{1,20}:\s*', '', f)
    o = re.search(r'Выход: (\d+)', n)
    return sum(float(by[a]['value']) * q for a, q in parse(f)) / (int(o.group(1)) if o else 1)


def nice(v):
    # округление вверх: до 5 м меньше 1 с, до 1 с меньше 100 с, до 5 с меньше 10 з, дальше до 50 с
    st = 0.05 if v < 1 else 1 if v < 100 else 5 if v < 1000 else 50
    r = -(-round(v / st, 6) // 1) * st
    r = round(r, 2)
    return int(r) if float(r).is_integer() else r


old = {n: float(by[n]['value']) for n in NAMES}
for _ in range(10):
    ch = False
    for n in NAMES:
        need = 2 * mat(by[n])
        if float(by[n]['value']) + 1e-9 < need:
            by[n]['value'] = nice(need)
            ch = True
    if not ch:
        break
base_old = {}
for c in d['crafts']:
    b = ids[c['item']]
    need = 2 * sum(float(by[a]['value']) * q for a, q in c['ings']) / M[c['mat']]['mult']
    if float(b['value']) + 1e-9 < need:
        base_old.setdefault(b['name'], float(b['value']))
        b['value'] = nice(need)
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))


def coins(v):
    c = round(v * 100)
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'


rows = ['| %s | %s | %s |' % (n, coins(o), coins(float(by[n]['value']))) for n, o in old.items() if abs(float(by[n]['value']) - o) > 1e-9]
rows += ['| %s (основа рецептов на металл) | %s | %s |' % (n, coins(o), coins(float(by[n]['value']))) for n, o in base_old.items()]
print('\n'.join(rows))
