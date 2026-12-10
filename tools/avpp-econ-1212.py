# Цены АвПП после аудита экономики (решение автора 09.12.2026: приняты все 18 пунктов
# design/avpp-recipes/economy-audit-rome.md). В данные пишутся только цены и правила, без ссылок на источник отчета.
# Запуск: py -X utf8 tools/avpp-econ-1212.py [--write] [--k множитель обычных металлов, по умолчанию 3]
#   без --write — только печать изменений.
import html, io, json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
NL, CRLF = chr(10), chr(13) + chr(10)
WRITE = '--write' in sys.argv
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
items = d['items']
by = {i['name']: i for i in items}
ids = {i['id']: i for i in items}
M = {m['id']: m['mult'] for m in d['rules']['grades']['materials']}
old = {i['name']: float(i['value']) for i in items}
# запуск один раз: металлы умножаются на K от нынешней цены
if float(by['Серебряный слиток']['value']) >= 100 and '--force' not in sys.argv:
    sys.exit('цены уже пересчитаны (Серебряный слиток %s); повтор — только с --force от прежних данных' % by['Серебряный слиток']['value'])


def nice(v):
    st = 0.01 if v < 0.1 else 0.1 if v < 10 else 0.5 if v < 100 else 5
    r = round(-(-round(v / st, 6) // 1) * st, 2)
    return int(r) if float(r).is_integer() else r


def setv(name, v):
    by[name]['value'] = v


# 1–4. Металлы (цена за кг). Обычные металлы — все в одной пропорции (решение 09.12.2026: ×3), чтобы порядок
# медь → бронза → железо → сталь → мифрил → торий не перевернулся. Серебро и золото — свои цены. Руда = слиток / 1,2.
K = float(sys.argv[sys.argv.index('--k') + 1]) if '--k' in sys.argv else 3
COMMON = ['Медный слиток', 'Оловянный слиток', 'Бронзовый слиток', 'Железный слиток', 'Стальной слиток',
          'Мифриловый слиток', 'Ториевый слиток', 'Слиток истинного серебра', 'Слиток черного железа',
          'Арканитовый слиток']
ORES = {'Медная руда': 'Медный слиток', 'Оловянная руда': 'Оловянный слиток', 'Железная руда': 'Железный слиток',
        'Мифриловая руда': 'Мифриловый слиток', 'Ториевая руда': 'Ториевый слиток',
        'Руда истинного серебра': 'Слиток истинного серебра', 'Руда черного железа': 'Слиток черного железа',
        'Серебряная руда': 'Серебряный слиток', 'Золотая руда': 'Золотой слиток'}
for n in COMMON:
    setv(n, nice(old[n] * K))
setv('Серебряный слиток', 110)
setv('Золотой слиток', 1320)
for o, b in ORES.items():
    v = float(by[b]['value']) / 1.2
    setv(o, round(v, 2) if v < 1 else nice(v))
RAW = set(COMMON) | set(ORES) | {'Серебряный слиток', 'Золотой слиток'}

# 6–8. Ткань и кожа с добычи и рулон льна
CLOTH = {'Льняной материал': 0.04, 'Шерсть': 0.06, 'Шелковый материал': 0.15, 'Магическая ткань': 0.4,
         'Руническая ткань': 1.2}
# кожа: кусок 0,5 кг — от 5м до 1с 20м; выделка из младшей кожи (2 Тонкие → Жесткая и т. п.) не дороже готовой
LEATHER = {'Тонкая кожа': 0.05, 'Жесткая кожа': 0.1, 'Толстая кожа': 0.3, 'Плотная кожа': 0.6, 'Грубая кожа': 1.2}
for n, v in {**CLOTH, **LEATHER}.items():
    setv(n, v)

# 9–15. Снаряжение, доспехи, ездовые
FIX = {'Палатка на двоих': 2, 'Спальный мешок': 0.5, 'Рюкзак': 1.5,
       'Кольчужная рубаха': 45, 'Комплект усиленной кольчуги': 90,
       'Латный шлем': 15, 'Латный комплект': 150, 'Бригантинный комплект': 120,
       'Обучение верховой езде (базовое)': 30, 'Обучение верховой езде (эпическое)': 300}
for i in items:
    if i['grp'] == 'Ездовые животные / Ездовые животные' and float(i['value']) == 800:
        FIX[i['name']] = 200
for n, v in FIX.items():
    setv(n, v)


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

# боеприпасы (решения 08.12.2026): пули из лавки — по цене самодельного патрона; стрела и болт — вдвое дороже выстрела
shot = float(by['Легкий искусно изготовленный патрон']['value'])
setv('Пули и порох, 20 выстрелов', max(shot, float(by['Пули и порох, 20 выстрелов']['value'])))
for n in ('Стрелы, 20 шт', 'Арбалетные болты, 20 шт'):
    v = nice(2 * float(by['Пули и порох, 20 выстрелов']['value']))
    setv(n, max(v, float(by[n]['value'])))
    each = round(float(by[n]['value']) * 100 / 20)
    by[n]['notes'] = re.sub(r'Цена — \d+м за (стрелу|болт)', lambda m: 'Цена — %dм за %s' % (each, m.group(1)), by[n]['notes'])

# ступени защиты должны ощущаться: кожаный доспех СП 2 не дешевле стеганого СП 1, СП 3 не дешевле СП 2
FLOOR = {'Комплект из дубленой кожи': 22, 'Комплект из выделанной кожи': 22, 'Чешуйчатый комплект': 32.5,
         'Темный кожаный мундир': 12}
for n, v in FLOOR.items():
    if float(by[n]['value']) < v:
        setv(n, v)


def coins(v):
    c = round(float(v) * 100)
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'


rows = [(i['grp'], i['name'], old[i['name']], float(i['value'])) for i in items if abs(old[i['name']] - float(i['value'])) > 1e-9]
for g, n, a, b in sorted(rows):
    print('| %s | %s | %s | %s | ×%.1f |' % (g, n, coins(a), coins(b), b / a if a else 0))
print('изменено', len(rows))
# 18. Перевозка груза и людей
NEWI = [dict(id='av-169', name='Возчик: 100 кг груза на 10 км', en='Carter', value=0.2,
             notes='Телега с возчиком; за каждые 100 кг груза и 10 км пути. Дальний путь — по той же цене за километр.',
             desc='Возчик с телегой довезет поклажу до соседнего селения. Платят за вес и за дорогу.'),
        dict(id='av-170', name='Место в повозке, 10 км', en='Wagon Ride', value=0.08,
             notes='Попутная повозка или дилижанс; за каждые 10 км пути.',
             desc='Место на скамье попутной повозки. Медленно и тряско, зато ноги отдыхают.')]
LP = 'app/lore/avpp.json'
DP = 'app/systems/avpp/lib/item-desc.json'
if WRITE:
    desc = json.loads(io.open(DP, encoding='utf-8', newline='').read())
    for n in NEWI:
        if n['id'] in ids:
            continue
        it = {'id': n['id'], 'name': n['name'], 'en': n['en'], 'grp': 'Еда и жилье / Услуги', 'value': n['value'], 'cur': 'с',
              'weight': '0', 'notes': n['notes'], 'tags': ['АвПП', 'Еда и жилье'], 'tl': 3, 'src': 'S',
              'reference': 'АвПП 13', 'icon': 'systems/avpp/art/items/av-38.webp'}
        items.insert(items.index(by['Проводник, день']) + 1, it)
        desc[n['id']] = n['desc']
    io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    io.open(DP, 'w', encoding='utf-8', newline='').write(json.dumps(desc, ensure_ascii=False, indent=1).replace(NL, CRLF))  # файл в CRLF
    # лор: цены карточек, новые карточки, правила изготовления, заработок, верховая езда
    L = json.loads(io.open(LP, encoding='utf-8', newline='').read())

    def lcoins(v):
        if 0 < float(v) * 100 < 1 - 1e-9:
            return '1м за %d шт' % round(1 / (float(v) * 100))
        return coins(v) if float(v) else 'бесплатно'

    TXT = [
        ('<li>материалы на половину цены вещи — добытые самим',
         '<li>материалы — добытые самим'),
        ('<p>День работы (8 часов) за каждые 2с цены вещи, но не меньше часа.</p>',
         '<p>День работы (8 часов) за каждый 1с работы, но не меньше часа. Работа — цена вещи без материалов, '
         'не меньше десятой части цены.</p><p>Материалы обычно стоят половину цены вещи, у рецептов ступени Умелец — '
         'около 40%, Искусник — около трети: чем сложнее вещь, тем больше в ней работы. У изделий из серебра и золота '
         'почти вся цена — металл, работа идет быстро.</p>'),
        ('материалы — половина, день работы за каждые 2с цены, остается около 60м в день',
         'материалы — половина, день работы за каждый 1с работы, остается около 60м в день'),
        ('<td>Наемник-авантюрист</td><td>2с 50м </td>', '<td>Наемник-авантюрист</td><td>1с 50м </td>'),
        ('<td>Верховая езда (базовая)</td><td>2з </td>', '<td>Верховая езда (базовая)</td><td>30с </td>'),
        ('<td>Верховая езда (эпическая)</td><td>20з </td>', '<td>Верховая езда (эпическая)</td><td>3з </td>'),
        ('<td>День работы за каждые 2с цены вещи; материалы на половину цены; бонуса за ступень нет.</td>',
         '<td>День работы за каждый 1с работы (цена без материалов); материалы — около половины цены, у сложных '
         'вещей меньше; бонуса за ступень нет.</td>'),
    ]
    hit = {a: 0 for a, b in TXT}
    names = sorted(by, key=len, reverse=True)
    cards = 0
    for pg in L['pages']:
        h = pg.get('html', '')
        for a, b in TXT:
            if a in h:
                hit[a] += h.count(a)
                h = h.replace(a, b)

        def card(m):
            global cards
            n = html.unescape(m.group(2))
            if n in by:
                cards += 1
                return m.group(1) + m.group(2) + m.group(3) + lcoins(by[n]['value'])
            return m.group(0)
        h = re.sub(r'(<div><div><p>)([^<]+)(</p>(?:(?!<div><div><p>).)*?<b>Цена</b> )([^;<]+)', card, h, flags=re.S)
        if 'Проводник, день</p>' in h and 'Возчик: 100 кг' not in h:
            add = ''.join('<div><div><p>%s</p><p><i>%s</i></p><p><b>Цена</b> %s</p><p>%s</p></div></div>' % (
                html.escape(n['name']), n['en'], lcoins(n['value']), html.escape(n['notes'])) for n in NEWI)
            i = h.index('<div><div><p>Проводник, день</p>')
            j = h.index('</div></div>', i) + len('</div></div>')
            h = h[:j] + add + h[j:]
        pg['html'] = h
    L['rev'] = L.get('rev', 0) + 1
    io.open(LP, 'w', encoding='utf-8', newline='').write(json.dumps(L, ensure_ascii=False, separators=(',', ':')))
    print('записано; карточек с ценой:', cards, '; тексты:', hit)
