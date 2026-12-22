# Значки вещей GURPS в АвПП (11.12.2026, просьба автора): разновидности оружия и доспехов (колющий палаш, кольчужный
# хауберк, баклер с шипом…) получают значок своей основы из АвПП. Записывает rules.gurpsEquip.icon {id GURPS: путь};
# накладывается в engine-gurps.js вместе с ценами. Вещи без явной основы в АвПП (кнуты, сети, лассо, фурнитура) не трогаем.
# Запуск: py -X utf8 tools/avpp-gurps-icons.py  (имена GURPS — из app/systems/gurps4/lib/equipment.json)
import io, json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
g = json.load(open('app/systems/gurps4/lib/equipment.json', encoding='utf-8'))
G = g if isinstance(g, list) else list(g.values())[0]
keep = d['rules']['gurpsEquip']['keep']
BASE = {
    'avg-19': ['Bastard Sword', 'Thrusting Bastard Sword', 'Longsword', 'Backsword', 'Thrusting Broadsword'],
    'avg-14': ['Thrusting Greatsword'],
    'avg-9': ['Cavalry Saber'],
    'avg-1': ['Shortsword', 'Falchion', 'Small Falchion', 'Large Falchion'],
    'avg-8': ['Long Knife', 'Rondel Dagger', 'Stiletto', 'Main-Gauche', 'Small Knife'],
    'avg-4': ['Small Axe'],
    'avg-47': ['Small Throwing Axe'],
    'avg-0': ['Small Mace', 'Round Mace', 'Small Round Mace', 'Knobbed Club'],
    'avg-18': ['Morningstar'],
    'avg-11': ['Warhammer'],
    'avg-2': ['Glaive', 'Halberd', 'Poleaxe', 'Bill', 'Dueling Bill', 'Dueling Glaive', 'Dueling Halberd', 'Dueling Pollaxe'],
    'avg-27': ['Lance'],
    'avg-7': ['Short Staff'],
    'avg-48': ['Harpoon'],
    'avg-29': ['Bladed Hand'],
    'avg-31': ['Composite Bow'],
    'avg-33': ['Repeating Crossbow', 'Composite Crossbow'] + ['Prodd (ST%d)' % n for n in range(7, 21)],
    'avg-46': ['Large Throwing Knife', 'Small Throwing Knife'],
    'avg-43': ['Arrow, Bodkin'],
    'avg-41': ['Hip Quiver', 'Shoulder Quiver'],
    'avg-76': ['Mail Hauberk', 'Double Mail Hauberk', 'Mail Leggings', 'Mail Sleeves'],
    'avg-53': ['Leather Armor', 'Leather Leggings', 'Leather Pants', 'Heavy Leather Leggings', 'Heavy Leather Sleeves',
               'Studded Leather Skirt', 'Buff Coat (Leather)'],
    'av-r89': ['Leather Gloves'],
    'av-r98': ['Cloth Gloves'],
    'av-r86': ['Boots'],
    'avg-51': ['Cloth Armor', 'Cloth Sleeves'],
    'avg-56': ['Scale Leggings', 'Scale Sleeves'],
    'avg-60': ['Plate Arms', 'Plate Legs', 'Heavy Plate Arms', 'Heavy Plate Legs', 'Steel Laminate Plate', 'Gauntlets',
               'Heavy Gauntlets', 'Bronze Armbands', 'Bronze Greaves', 'Sollerets'],
    'avg-69': ['Steel Breastplate', 'Heavy Steel Corselet', 'Bronze Breastplate', 'Bronze Corselet'],
    'avg-68': ['Barrel Helm', 'Bronze Helmet', 'Bronze Pot-Helm'],
    'avg-72': ['Light Buckler', 'Light Buckler with Spike', 'Medium Buckler', 'Medium Buckler with Spike', 'Small Buckler',
               'Small Buckler with Spike'],
}
AV = {i['id']: i for i in d['items']}
by = {}
for e in G:
    if e['id'] in keep:
        by.setdefault(e['name'], []).append(e['id'])
icon, miss = {}, []
for aid, names in BASE.items():
    for n in names:
        if n not in by:
            miss.append(n)
        for gid in by.get(n, []):
            icon[gid] = AV[aid]['icon']
d['rules']['gurpsEquip']['icon'] = icon
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('значков', len(icon), 'не найдено', miss)
