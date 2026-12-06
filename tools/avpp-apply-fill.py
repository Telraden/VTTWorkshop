# Разовое внесение в app/systems/avpp/lib/avpp.json: 12 недостающих ингредиентов, цены баланса (design/avpp-prices),
# иконки и описания (design/avpp-items-fill), английские названия черт (design/avpp-ingredients/names-en.json).
# Запуск: py tools/avpp-apply-fill.py (повторный запуск безопасен)
import io, json, subprocess, sys
P = 'app/systems/avpp/lib/avpp.json'
D = 'app/systems/avpp/lib/item-desc.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
items = d['items']
byname = {i['name']: i for i in items}
# 1) недостающие ингредиенты (цены — предложение design/avpp-prices/missing.json; английские названия из WoW, не сверенные помечены в notes)
EN = {
 'Рулон шерстяной ткани': ('Bolt of Woolen Cloth', 1), 'Пыль тления': ('Dust of Decay', 1), 'Смерть-трава': ('Deathweed', 1),
 'Субстанция боли': ('Essence of Pain', 1), 'Нестабильное пусковое устройство': ('Unstable Trigger', 1),
 'Черные сапоги из магической ткани': ('Black Mageweave Boots', 1), 'Гоблинское ракетное топливо': ('Goblin Rocket Fuel', 1),
 'Настой колдунства': ('Sorcery Infusion', 0), 'Преобразователь истинного серебра': ('Truesilver Transformer', 1),
 'Ядро земли': ('Core of Earth', 0), 'Магическая сфера воды': ('Globe of Water', 1), 'Инкрустированный мифриловый цилиндр': ('Inlaid Mithril Cylinder', 1),
}
miss = json.load(io.open('design/avpp-prices/missing.json', encoding='utf-8'))
k = 100
for ru, v in miss.items():
    if ru in byname: continue
    en, sure = EN[ru]
    k += 1
    it = {'id': 'av-ing%d' % k, 'name': ru, 'en': en, 'grp': 'Сырье и ремесло / Ингредиенты рецептов', 'value': v, 'cur': 'с',
          'weight': '0.25 kg' if 'ткани' in ru else '0.1 kg',
          'notes': 'Ингредиент рецептов. В гайде отдельной записи нет, цена ориентировочная (баланс цен).' + ('' if sure else ' Английское название не сверено.'),
          'tags': ['АвПП', 'Сырье и ремесло'], 'tl': 3, 'src': 'S', 'reference': 'АвПП 12 (рецепты)'}
    items.append(it); byname[ru] = it
# 2) цены
pr = json.load(io.open('design/avpp-prices/prices.json', encoding='utf-8'))
byid = {i['id']: i for i in items}
n = 0
for i, v in pr.items():
    if i in byid:
        byid[i]['value'] = v['value']; byid[i]['cur'] = v.get('cur', 'с'); n += 1
# цены 12 новых — из missing.json уже стоят
# 3) иконки
ic = json.load(io.open('design/avpp-items-fill/icons.json', encoding='utf-8'))
m = 0
for i, path in ic.items():
    if i in byid and not byid[i].get('icon'): byid[i]['icon'] = path; m += 1
# 4) английские названия черт рас и классов
ne = json.load(io.open('design/avpp-ingredients/names-en.json', encoding='utf-8'))
z = 0; bad = []
for x in ne:
    kind, ident = x['where'].split(':', 1)
    src = d['races'] if kind == 'race' else d['classes']
    o = next((r for r in src if r['id'] == ident), None)
    t = o and next((t for t in o.get('traits', []) if t['name'] == x['ru']), None)
    if t is None: bad.append(x['where'] + ' ' + x['ru']); continue
    t['en'] = x['en']; z += 1
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
# 5) описания
ds = json.loads(io.open(D, encoding='utf-8', newline='').read())
dd = json.load(io.open('design/avpp-items-fill/desc.json', encoding='utf-8'))
q = 0
for i, t in dd.items():
    if i not in ds: ds[i] = t; q += 1
io.open(D, 'w', encoding='utf-8', newline='').write(json.dumps(ds, ensure_ascii=False, indent=1))
print('новых ингредиентов', k - 100, '| цен', n, '| иконок', m, '| названий', z, 'не найдено', bad, '| описаний', q)
