# Меньше слитков в рецептах на металл (решение автора 08.12.2026): материалы не дороже готовой вещи.
# Правит setting.crafts и Инкрустированный мифриловый цилиндр в данных и design/avpp-recipes/blacksmithing.json. Повтор безопасен.
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
S = 'design/avpp-recipes/blacksmithing.json'
NEW = {
    'Медный клеймор': [['Медный слиток', 6], ['Слабый плавень', 2], ['Грубый шлифовальный камень', 1], ['Тонкая кожа', 1]],
    'Медный плетеный нагрудник': [['Медный слиток', 1], ['Грубый шлифовальный камень', 2]],
    'Грубая бронзовая кираса': [['Бронзовый слиток', 2]],
    'Бронзовый боевой топор': [['Бронзовый слиток', 1], ['Слабый плавень', 1], ['Жесткая кожа', 2]],
    'Стальная кираса': [['Стальной слиток', 1], ['Тяжелый точильный камень', 3]],
    'Тяжелый мифриловый топор': [['Мифриловый слиток', 1], ['Твердый шлифовальный камень', 1], ['Толстая кожа', 1]],
    'Защитник из истинного серебра': [['Слиток истинного серебра', 3], ['Мифриловый слиток', 2], ['Звездный рубин', 1], ['Дыхание ветра', 1], ['Твердый шлифовальный камень', 1], ['Плотная кожа', 1]],
    'Имперский латный нагрудник': [['Ториевый слиток', 10]],
    'Инкрустированный мифриловый цилиндр': [['Мифриловый слиток', 1], ['Золотой слиток', 1], ['Слиток истинного серебра', 1]],
}
CYL_PRICE = 525  # цена ориентировочная: не дешевле материалов (522 с)
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
for c in d['crafts']:
    if c['name'] in NEW:
        c['ings'] = NEW[c['name']]
txt = lambda L: ', '.join(n + (' (%d)' % q if q != 1 else '') for n, q in L)
for i in d['items']:
    if i['name'] == 'Инкрустированный мифриловый цилиндр':
        i['notes'] = re.sub(r'Ингредиенты:.*$', 'Ингредиенты: %s.' % txt(NEW[i['name']]), i['notes'])
        i['value'] = CYL_PRICE
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
raw = io.open(S, encoding='utf-8', newline='').read()
j = json.loads(raw)
n = 0
def walk(o):
    global n
    if isinstance(o, dict):
        if o.get('name') in NEW and 'ings' in o:
            o['ings'] = NEW[o['name']]; n += 1
            if o['name'] == 'Инкрустированный мифриловый цилиндр' and 'value' in o:
                o['value'] = CYL_PRICE
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
walk(j)
nl = '\r\n' if '\r\n' in raw else '\n'
io.open(S, 'w', encoding='utf-8', newline='').write(json.dumps(j, ensure_ascii=False, indent=1).replace('\n', nl) + (nl if raw.endswith('\n') else ''))
print('в предложениях исправлено', n)
