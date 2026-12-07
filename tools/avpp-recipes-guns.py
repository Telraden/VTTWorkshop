# Цены ружей инженеров (решение автора 08.12.2026): 2 × сумма ингредиентов (по B279 ружья дешевле своих ингредиентов).
# Легкий искусно изготовленный патрон — сумма ингредиентов (общее правило: не дешевле материалов). Правит данные,
# design/avpp-recipes/engineering.json и .md. Повтор безопасен (цены считаются заново от ингредиентов).
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
S = 'design/avpp-recipes/engineering'
GUNS = ['Грубо сработанный огнестрел', 'Смертоносный мушкетон', 'Искусно сделанный огнестрел', 'Мифриловая крупнокалиберная винтовка', 'Ториевая винтовка']
AMMO = ['Легкий искусно изготовленный патрон']
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
by = {i['name']: i for i in d['items']}


def ings(it):
    m = re.search(r'Ингредиенты:\s*(.+?)\.?$', it['notes'])
    out = []
    for p in re.split(r',\s*', m.group(1)):
        q = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        out.append((q.group(1), int(q.group(2))) if q else (p.strip(), 1))
    return out


def num(v):
    v = round(v, 2)
    return int(v) if float(v).is_integer() else v


new = {}
for n in GUNS + AMMO:
    s = sum(float(by[a]['value']) * q for a, q in ings(by[n]))
    new[n] = num(s * (2 if n in GUNS else 1))
    by[n]['value'] = new[n]
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
raw = io.open(S + '.json', encoding='utf-8', newline='').read()
nl = '\r\n' if '\r\n' in raw else '\n'
j = json.loads(raw)
for x in j['new']:
    if x['name'] in new:
        x['value'] = new[x['name']]
io.open(S + '.json', 'w', encoding='utf-8', newline='').write(json.dumps(j, ensure_ascii=False, indent=1).replace('\n', nl) + (nl if raw.endswith('\n') else ''))
md = io.open(S + '.md', encoding='utf-8', newline='').read()
fmt = lambda v: ('%g' % v).replace('.', ',')
for n, v in new.items():
    md, k = re.subn(r'(\| новое \| %s \([^)]*\) \|.*\| )[^|]+( \|)(\r?)$' % re.escape(n), lambda m: m.group(1) + fmt(v) + m.group(2) + m.group(3), md, flags=re.M)
    assert k == 1, n
io.open(S + '.md', 'w', encoding='utf-8', newline='').write(md)
print(new)
