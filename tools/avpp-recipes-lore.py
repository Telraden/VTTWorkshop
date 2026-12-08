# Карточки новых предметов рецептов (tools/avpp-recipes-import.py) в лоре АвПП, «Предметы и цены»; рецепты кузнеца на металл — раздел
# «Рецепты кузнеца: металл» в «Сырье и ремесло». Карточка уже есть (по названию) — заменяется. Запуск: py -X utf8 tools/avpp-recipes-lore.py
import io, json, os, re, html
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
LP = 'app/lore/avpp.json'
L = json.loads(io.open(LP, encoding='utf-8', newline='').read())
d = json.load(open('app/systems/avpp/lib/avpp.json', encoding='utf-8'))
log = [l[2:].split(' ', 1)[0] for l in io.open('design/avpp-recipes/import-log.txt', encoding='utf-8').read().splitlines() if l[:2] in ('+ ', '~ ')]
NEW = set(log) | {'av-ing57', 'av-ing58', 'av-165', 'av-166', 'av-167', 'av-168', 'av-ing2'}
by = {i['id']: i for i in d['items']}
TIERS = ['Ученик', 'Подмастерье', 'Умелец', 'Искусник']
LOC = {'torso': 'торс', 'groin': 'пах', 'arm': 'руки', 'hand': 'кисти', 'leg': 'ноги', 'foot': 'ступни', 'skull': 'голова', 'face': 'лицо', 'neck': 'шея'}
METAL = {'Оружие ближнего боя', 'Оружие дальнего боя', 'Доспехи', 'Щиты'}
e = html.escape


def coins(v):
    if 0 < float(v) * 100 < 1 - 1e-9:  # дешевле 1м (после деления денег на 10, 0.042g)
        return '1м за %d шт' % round(1 / (float(v) * 100))
    c = round(float(v) * 100)
    if not c:
        return 'бесплатно'
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x)


def kg(w):
    m = re.match(r'([\d.]+)', str(w or ''))
    return (('%g' % float(m.group(1))).replace('.', ',') + ' кг') if m else '—'


def place(it):
    g = it['grp']
    if g in ('Оружие ближнего боя', 'Оружие дальнего боя', 'Щиты'):
        return 'Оружие и доспехи', g
    if g == 'Доспехи':
        locs = {l for x in it.get('dr', []) for l in x['loc'] if l != 'vitals'}
        return 'Оружие и доспехи', 'Доспехи: комплекты' if len(locs) >= 4 else 'Доспехи: части'
    a, b = g.split(' / ', 1)
    if a == 'Оружие и доспехи':
        return a, b
    return a, b


def card(it):
    n = it.get('notes', '')
    m = re.search(r'Профессия:\s*([^,.(]+?)\s*(\([^)]*\))?\s*(?:,\s*ступень\s*([А-Яа-я]+))?\.', n)
    ing = re.search(r'Ингредиенты:\s*(.+?)\.?$', n)
    text = re.sub(r'\s*Профессия:[^.]*\.(\s*Ингредиенты:.*)?$', '', n).strip()
    chips = []
    if m:
        chips.append(m.group(1).strip() + (' ' + m.group(2) if m.group(2) else '') + ' ' + (m.group(3) or 'Ученик'))
    if 'Металл' in n:
        chips.append('Металл')
    line = '<b>Цена</b> %s' % coins(it['value'])
    if it.get('dr'):
        sp = max(x['n'] for x in it['dr'] if x['n'] > 0)
        locs = []
        for x in it['dr']:
            for l in x['loc']:
                if l in LOC and LOC[l] not in locs:
                    locs.append(LOC[l])
        line += '; <b><abbr>СП</abbr></b> %d; <b>Защищает</b> %s' % (sp, ', '.join(locs))
    line += '; <b>Вес</b> %s' % kg(it.get('weight'))
    h = '<div><div><p>%s</p><p><i>%s</i></p>' % (e(it['name']), e(it.get('en', '')))
    if chips:
        h += '<div>%s </div>' % ' '.join(e(c) for c in chips)
    h += '<p>%s</p>' % line
    if text:
        h += '<p>%s</p>' % e(text)
    if ing:
        h += '<p><b>Ингредиенты:</b> %s</p>' % e(ing.group(1))
    return h + '</div></div>'


pages = {p['title']: p for p in L['pages'] if p['cat'] == 'Предметы и цены'}


def put(page, sec, h, name):
    p = pages[page]
    s = p['html']
    # заменить карточку с тем же названием
    pat = re.compile(r'<div><div><p>%s</p>.*?</div></div>(?=<div><div><p>|</div></div>)' % re.escape(e(name)), re.S)
    if pat.search(s):
        p['html'] = pat.sub(lambda _: h, s, count=1)
        return 'заменена'
    k = s.find('<h4>%s</h4>' % sec)
    if k < 0:
        # нет раздела — новый в конце страницы
        p['html'] = s + '<div><h4>%s</h4><div>%s</div></div>' % (sec, h)
        return 'новый раздел'
    # конец списка карточек раздела: перед следующим <div><h4> или в конце
    nx = s.find('<div><h4>', k)
    end = (nx if nx >= 0 else len(s))
    # список карточек закрывается '</div></div>' перед концом раздела
    j = s.rfind('</div></div>', k, end)
    p['html'] = s[:j] + h + s[j:]
    return 'добавлена'


cnt = {}
for iid in sorted(NEW, key=lambda x: [i['id'] for i in d['items']].index(x)):
    it = by[iid]
    pg, sec = place(it)
    r = put(pg, sec, card(it), it['name'])
    cnt[r] = cnt.get(r, 0) + 1
# рецепты кузнеца на металл
mn = {m['id']: m['name'].lower() for m in d['rules']['grades']['materials']}
h = ''
for c in d.get('crafts', []):
    base = by[c['item']]
    h += '<div><div><p>%s</p><p><i>%s</i></p><div>%s %s </div><p><b>Делает</b> %s (%s)</p><p><b>Ингредиенты:</b> %s</p></div></div>' % (
        e(c['name']), e(c['en']), e(c['prof']), TIERS[c['tier']], e(base['name']), mn.get(c['mat'], c['mat']),
        e(', '.join(n + (' (%d)' % q if q != 1 else '') for n, q in c['ings'])))
p = pages['Сырье и ремесло']
p['html'] = re.sub(r'<div><h4>Рецепты кузнеца: металл</h4>.*$', '', p['html'], flags=re.S)
p['html'] += '<div><h4>Рецепты кузнеца: металл</h4><p>Рецепт делает уже известный предмет из названного металла: цена, урон и <abbr>СП</abbr> — по таблице материалов («Качество и материалы»).</p><div>%s</div></div>' % h
io.open(LP, 'w', encoding='utf-8', newline='').write(json.dumps(L, ensure_ascii=False, separators=(',', ':')))
print(cnt, 'металл', len(d.get('crafts', [])))
