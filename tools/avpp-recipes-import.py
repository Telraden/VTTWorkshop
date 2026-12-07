# Рецепты профессий АвПП по всем ступеням (07.12.2026): предложения из design/avpp-recipes/*.json → данные сеттинга.
# Новые вещи и ингредиенты — записи items (id av-r* и av-ing*); рецепт на уже имеющийся предмет — строка «Профессия: …» в его notes;
# рецепт на имеющийся предмет из другого металла (клеймор из меди) — setting.crafts {name, en, item, prof, tier, mat, ings}.
# Значки — design/avpp-recipes/icons (jpg с wow.zamimg.com → webp). Запуск: py -X utf8 tools/avpp-recipes-import.py (повтор не дублирует).
import io, json, os, re, sys, urllib.request
from PIL import Image, ImageDraw

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
DP = 'app/systems/avpp/lib/item-desc.json'
SRC = 'design/avpp-recipes'
ICO = SRC + '/icons'
ART = 'app/systems/avpp/art/items'
# порядок файлов: при одинаковых новых ингредиентах берется цена из первого файла
FILES = ['blacksmithing', 'jewelcrafting', 'alchemy', 'poisons', 'engineering', 'first-aid', 'leatherworking', 'tailoring', 'enchanting', 'cooking']
TIER = {'Ученик': 0, 'Подмастерье': 1, 'Умелец': 2, 'Искусник': 3}

d = json.loads(io.open(P, encoding='utf-8', newline='').read())
raw = io.open(DP, encoding='utf-8', newline='').read()
crlf = '\r\n' in raw
de = json.loads(raw)
lib = json.load(open('app/systems/gurps4/lib/equipment.json', encoding='utf-8'))
items = d['items']
by = {i['name']: i for i in items}
MAT = {m['name']: m['id'] for m in d['rules']['grades']['materials']}


def libw(name):
    def walk(L):
        for r in L:
            yield r
            yield from walk(r.get('children') or [])
    for r in walk(lib if isinstance(lib, list) else lib.get('rows', [])):
        if r.get('name') == name:
            return r
    sys.exit('нет в библиотеке GURPS: ' + name)


def ings_txt(L):
    return ', '.join(n + (' (%s)' % q if q != 1 else '') for n, q in L)


def rec_txt(prof, tier, L):
    return 'Профессия: %s, ступень %s.' % (prof, tier) + (' Ингредиенты: %s.' % ings_txt(L) if L else '')


def num(n):
    return int(n) if float(n).is_integer() else n


icons = {}
log = []


def add_item(o, desc, icon):
    items.append(o)
    by[o['name']] = o
    de[o['id']] = desc
    if icon:
        icons[o['id']] = icon
    log.append('+ ' + o['id'] + ' ' + o['name'])


nid = [max([int(i['id'][4:]) for i in items if re.fullmatch(r'av-r\d+', i['id'])] + [0])]
ning = [max(int(i['id'][6:]) for i in items if re.fullmatch(r'av-ing\d+', i['id']))]
navg = [max(int(i['id'][4:]) for i in items if re.fullmatch(r'avg-\d+', i['id']))]


def next_id(kind):
    c = {'r': nid, 'ing': ning, 'avg': navg}[kind]
    c[0] += 1
    return {'r': 'av-r', 'ing': 'av-ing', 'avg': 'avg-'}[kind] + str(c[0])


crafts = d.setdefault('crafts', [])
have_craft = {(c['item'], c.get('mat', '')) for c in crafts}
for f in FILES:
    j = json.load(open('%s/%s.json' % (SRC, f), encoding='utf-8'))
    prof = j['prof']
    # новые ингредиенты
    for x in j.get('newIngredients', []):
        if x['name'] in by:
            continue
        add_item({'id': next_id('ing'), 'name': x['name'], 'en': x['en'], 'grp': x['grp'], 'value': num(x['value']), 'cur': 'с',
                  'weight': x['weight'], 'notes': 'Ингредиент рецептов (%s). Цена ориентировочная — по аналогам. Название по WoW (%s, предмет %s).' % (prof, x['en'], x['wowItem']),
                  'tags': ['АвПП', x['grp'].split(' / ')[0]], 'tl': 3, 'src': 'S', 'reference': 'АвПП 13 (рецепты)',
                  'icon': ''}, x['desc'], x.get('icon'))
    for x in j['new']:
        tier = x['tier']
        rt = rec_txt(prof, tier, x['ings'])
        ex = x.get('existingId') and next((i for i in items if i['id'] == x['existingId']), None)
        if not ex and x.get('existingItem') and not x.get('material'):
            ex = by.get(x['existingItem'])
        if ex:
            # рецепт на имеющийся предмет: строка рецепта в notes (старая строка профессии заменяется)
            n = re.sub(r'\s*Профессия:[^.]*\.(\s*Ингредиенты:[^.]*\.)?', '', ex.get('notes', '')).strip()
            if x.get('dr'):
                # вещь становится носимой: СП, вес и цена из предложения
                ex.update({'grp': x['grp'], 'value': num(x['value']), 'weight': x['weight'], 'kind': 'armor', 'dr': x['dr']})
                n = x['effect'].strip().rstrip('.') + '.'
                de[ex['id']] = x['desc']
            ex['notes'] = (n.rstrip('.') + '. ' if n else '') + rt
            log.append('~ ' + ex['id'] + ' ' + ex['name'] + ': ' + rt)
            continue
        if x.get('material'):
            base = by.get(x['existingItem'])
            if not base and x.get('newBaseItem'):
                b = x['newBaseItem']
                base = {'id': next_id('avg'), 'name': b['name'], 'en': b['en'], 'grp': b['grp'], 'value': num(b['value']), 'cur': 'с',
                        'weight': b['weight'], 'notes': b['notes'], 'tags': ['АвПП', 'Оружие и доспехи'], 'tl': 3, 'src': 'S',
                        'reference': 'АвПП 13.3', 'kind': b.get('kind', 'armor'), 'icon': '', 'dr': b['dr']}
                add_item(base, b['desc'], x.get('icon'))
            assert base, x['existingItem']
            key = (base['id'], MAT[x['material']])
            if key in have_craft:
                continue
            crafts.append({'name': x['name'], 'en': x['en'], 'item': base['id'], 'prof': prof, 'tier': TIER[tier], 'mat': MAT[x['material']],
                           'ings': [[n, q] for n, q in x['ings']], 'wow': x['wowItem'], 'note': x['effect']})
            have_craft.add(key)
            log.append('* рецепт %s → %s (%s)' % (x['name'], base['name'], x['material']))
            continue
        if x['name'] in by:
            continue
        o = {'id': next_id('r'), 'name': x['name'], 'en': x['en'], 'grp': x['grp'], 'value': num(x['value']), 'cur': 'с', 'weight': x['weight'],
             'notes': x['effect'].strip().rstrip('.') + '. Название по WoW (%s, предмет %s). ' % (x['en'], x['wowItem']) + rt,
             'tags': ['АвПП', 'Оружие и доспехи' if x['grp'] in ('Доспехи', 'Щиты') or x['grp'].startswith('Оружие') else x['grp'].split(' / ')[0]],
             'tl': 3, 'src': 'S', 'reference': 'АвПП 13', 'icon': ''}
        if x.get('dr'):
            o['kind'] = 'armor'
            o['dr'] = x['dr']
        if x.get('base'):
            w = libw(x['base'])
            o['kind'] = 'ranged'
            o['base'] = x['base']
            o['weapons'] = w['weapons']
        add_item(o, x['desc'], x.get('icon'))

# ступени старых ядов по уровню изучения в WoW (Смертельный — с 30-го уровня, Подмастерье)
for i in items:
    if i['name'] == 'Смертельный яд':
        i['notes'] = i['notes'].replace('Профессия: Яды, ступень Ученик', 'Профессия: Яды, ступень Подмастерье')

# значки
os.makedirs(ICO + '/out', exist_ok=True)
mask = Image.new('L', (320, 320), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 319, 319), radius=28, fill=255)
mask = mask.point(lambda v: 255 if v > 127 else 0)
miss = []
for iid, ic in icons.items():
    jp = '%s/%s.jpg' % (ICO, ic)
    if not os.path.exists(jp):
        try:
            urllib.request.urlretrieve('https://wow.zamimg.com/images/wow/icons/large/%s.jpg' % ic, jp)
        except Exception as e:
            miss.append((iid, ic, str(e)))
            continue
    im = Image.open(jp).convert('RGB')
    w, h = im.size
    im = im.crop((2, 2, w - 2, h - 2)).resize((320, 320), Image.LANCZOS).convert('RGBA')
    im.putalpha(mask)
    im.save('%s/%s.webp' % (ART, iid), 'WEBP', quality=90)
    next(i for i in items if i['id'] == iid)['icon'] = 'systems/avpp/art/items/%s.webp' % iid
json.dump(icons, open(ICO + '/mapping.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
out = json.dumps(de, ensure_ascii=False, indent=1)
if crlf:
    out = out.replace('\n', '\r\n')
io.open(DP, 'w', encoding='utf-8', newline='').write(out + (('\r\n' if crlf else '\n') if raw.endswith('\n') else ''))
io.open(SRC + '/import-log.txt', 'w', encoding='utf-8').write('\n'.join(log))
print('предметов', len(items), 'рецептов с металлом', len(crafts), 'значков', len(icons), 'без значка', miss)
