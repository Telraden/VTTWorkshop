# Категории предметов АвПП для фильтра компендиума (11.12.2026): фильтр «Категория» строится по меткам (tags),
# у предметов GURPS это метки GCS (Melee Weapon и др.), у предметов АвПП их не было — оружие, доспехи и щиты АвПП
# не находились по категории. Добавляет метки GCS по группе и защищаемым местам, а подгруппу (Еда, Зелья и эликсиры…)
# — своей меткой. Повторный запуск ничего не меняет. Запуск: py -X utf8 tools/avpp-tags.py
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
AMMO = re.compile(r'Стрел|болт|Пули|пули|патрон|Колчан|Подсумок', re.I)
SUB = {'Инструменты': 'Tools', 'Перевязка': 'Medical Gear', 'Усиления оружия': 'Weapon and Combat Accessories'}
log = []
for i in d['items']:
    g = i['grp']
    parts = [x.strip() for x in g.split('/')]
    t = list(i.get('tags') or [])
    add = []
    if g == 'Оружие ближнего боя':
        add.append('Melee Weapon')
    elif g == 'Оружие дальнего боя':
        add.append('Ammunition' if AMMO.search(i['name']) else 'Missile Weapon')
    elif g == 'Щиты':
        add.append('Shield')
    elif g == 'Доспехи':
        locs = {l for r in i.get('dr', []) for l in r['loc']}
        if not locs or locs & {'torso', 'groin'}:
            add.append('Body Armor')
        if locs & {'arm', 'leg'}:
            add.append('Limb Armor')
        if locs & {'skull', 'face', 'eye', 'neck'}:
            add.append('Headgear')
        if locs == {'hand'}:
            add.append('Gloves')
        if locs == {'foot'}:
            add.append('Footwear')
    if len(parts) > 1 and parts[-1] != parts[0]:
        add.append(SUB.get(parts[-1], parts[-1]))
    if 'Tools' in add and 'Инструменты' in t:
        t.remove('Инструменты')
    new = t + [x for x in add if x not in t]
    if new != (i.get('tags') or []):
        log.append((i['id'], i['name'], g, [x for x in new if x not in (i.get('tags') or [])]))
        i['tags'] = new
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('изменено', len(log))
import collections
print(collections.Counter(x for l in log for x in l[3]).most_common())
