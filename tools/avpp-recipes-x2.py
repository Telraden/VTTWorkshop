# Единое правило цены вещей из рецептов (решение автора 08.12.2026): цена партии не меньше двух сумм материалов,
# книжная или прежняя цена — нижняя граница. Пересчет идет по цепочке, пока цены не перестанут меняться
# (детали дорожают — дорожают и вещи из них). Рецепты кузнеца на металл (crafts): цена основы × множитель металла
# не меньше двух сумм материалов: основа дорожает, если не хватает (кроме книжного оружия — там разница печатается). Запуск: py -X utf8 tools/avpp-recipes-x2.py — печатает изменения.
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
items = d['items']
by = {i['name']: i for i in items}
ids = {i['id']: i for i in items}
M = {m['id']: m['mult'] for m in d['rules']['grades']['materials']}


def nice(v):
    # шаг округления после деления денег на 10 (0.042g): до 10м — по 1м, до 10с — по 10м, до 1з — по 50м, дальше — по 5с
    st = 0.01 if v < 0.1 else 0.1 if v < 10 else 0.5 if v < 100 else 5
    r = round(-(-round(v / st, 6) // 1) * st, 2)
    return int(r) if float(r).is_integer() else r


def parse(s):
    out = []
    for p in re.split(r',\s*', s):
        m = re.match(r'(.+?)\s*\((\d+)\)$', p.strip())
        out.append((m.group(1), int(m.group(2))) if m else (p.strip(), 1))
    return out


def recipe(i):
    n = i.get('notes', '')
    m = re.search(r'Профессия:[^.]*\.\s*Ингредиенты:\s*(.+?)\.?$', n)
    if not m:
        return None
    o = re.search(r'Выход: (\d+)', n)
    var = [parse(re.sub(r'^[^:]{1,20}:\s*', '', v.strip())) for v in m.group(1).split(';')]
    return var, int(o.group(1)) if o else 1


R = {i['name']: recipe(i) for i in items}
# сырье (руда, ткань, кожа, травы) добывают; выделка — запасной путь, цена сырья не растет (после деления денег на 10
# у младших кож и тканей цена — 1м, самая мелкая монета, и выделка Жесткой и Толстой кожи стоит на 1м дороже кожи)
R = {k: v for k, v in R.items() if v and not by[k]['grp'].startswith('Сырье и ремесло / Ресурсы')}
old = {i['name']: i['value'] for i in items}
for _ in range(20):
    ch = 0
    for name, (var, out) in R.items():
        it = by[name]
        mat = max(sum(float(by[a]['value']) * q for a, q in L if a in by) for L in var) / out
        need = nice(2 * mat)
        if need > float(it['value']) + 1e-9:
            it['value'] = need
            ch += 1
    if not ch:
        break
crafts = []
for c in d.get('crafts', []):
    b = ids[c['item']]
    mat = sum(float(by[a]['value']) * q for a, q in c['ings'] if a in by) / int(c.get('out') or 1)
    if float(b['value']) * M[c['mat']] < 2 * mat - 1e-9:
        if not b['grp'].startswith('Оружие') and b['grp'] != 'Щиты':
            b['value'] = nice(2 * mat / M[c['mat']])
        crafts.append((c['name'], b['name'], b['value'], 2 * mat / M[c['mat']]))
for i in items:
    i['notes'] = i.get('notes', '').replace('цена — по стоимости ингредиентов', 'цена — две суммы ингредиентов').replace('Цена — по ингредиентам', 'Цена — две суммы ингредиентов')
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))


def coins(v):
    c = round(float(v) * 100)
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'


n = 0
for i in items:
    if old[i['name']] != i['value']:
        n += 1
        print('| %s | %s | %s |' % (i['name'], coins(old[i['name']]), coins(i['value'])))
print('изменено', n)
for c in crafts:
    print('crafts ниже ×2:', c)
