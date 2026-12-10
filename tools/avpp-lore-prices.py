# Цены в карточках предметов лора АвПП (<b>Цена</b> …) — по данным app/systems/avpp/lib/avpp.json.
# Запуск после правки цен: py -X utf8 tools/avpp-lore-prices.py
import html, io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
LP = 'app/lore/avpp.json'
d = json.load(open('app/systems/avpp/lib/avpp.json', encoding='utf-8'))
by = {i['name']: i for i in d['items']}


def coins(v):
    v = float(v)
    if 0 < v * 100 < 1 - 1e-9:
        return '1м за %d шт' % round(1 / (v * 100))
    c = round(v * 100)
    if not c:
        return 'бесплатно'
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x)


L = json.loads(io.open(LP, encoding='utf-8', newline='').read())
n = ch = 0


def card(m):
    global n, ch
    name = html.unescape(m.group(2))
    if name not in by:
        return m.group(0)
    n += 1
    new = coins(by[name]['value'])
    if new != m.group(4).strip():
        ch += 1
    return m.group(1) + m.group(2) + m.group(3) + new


for pg in L['pages']:
    pg['html'] = re.sub(r'(<div><div><p>)([^<]+)(</p>(?:(?!<div><div><p>).)*?<b>Цена</b> )([^;<]+)', card, pg.get('html', ''), flags=re.S)
if ch:
    L['rev'] = L.get('rev', 0) + 1
    io.open(LP, 'w', encoding='utf-8', newline='').write(json.dumps(L, ensure_ascii=False, separators=(',', ':')))
print('карточек', n, 'изменено', ch, 'rev', L.get('rev'))
