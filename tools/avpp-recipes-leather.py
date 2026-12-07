# Выделка кожи с выгодой (решение автора 08.12.2026): меньше сырья — материалы дешевле готовой кожи.
# Тонкая 2 → Жесткая (0,4 с → 0,5), Жесткая 3 → Толстая (1,5 → 2), Толстая 2 → Плотная (4 → 5), Плотная 2 → Грубая (10 → 15).
# Правит данные и design/avpp-recipes/leatherworking.json/.md. Повтор безопасен.
import io, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
S = 'design/avpp-recipes/leatherworking'
NEW = {'av-141': ('Тонкая кожа', 'Тонкие кожи', 2), 'av-142': ('Жесткая кожа', 'Жесткие кожи', 3),
       'av-143': ('Толстая кожа', 'Толстые кожи', 2), 'av-144': ('Плотная кожа', 'Плотные кожи', 2)}
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
by = {i['id']: i for i in d['items']}
for k, (n, pl, q) in NEW.items():
    by[k]['notes'] = re.sub(r'Ингредиенты:.*$', 'Ингредиенты: %s (%d).' % (n, q), by[k]['notes'])
    by[k]['notes'] = re.sub(r'Выделка: \d+ \S+ кож\S* → ', 'Выделка: %d %s → ' % (q, pl), by[k]['notes'])
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
raw = io.open(S + '.json', encoding='utf-8', newline='').read()
nl = '\r\n' if '\r\n' in raw else '\n'
j = json.loads(raw)
for x in j['new']:
    if x.get('existingId') in NEW:
        n, pl, q = NEW[x['existingId']]
        x['ings'] = [[n, q]]
        x['effect'] = re.sub(r'Выделка: \d+ \S+ кож\S* → ', 'Выделка: %d %s → ' % (q, pl), x['effect'])
        ing = q * float(by[{'Тонкая кожа': 'av-140', 'Жесткая кожа': 'av-141', 'Толстая кожа': 'av-142', 'Плотная кожа': 'av-143'}[n]]['value'])
        x['why'] = re.sub(r'материалы [\d,]+ с\.', ('материалы %g с.' % ing).replace('.', ',', 1) if False else 'материалы %s с.' % ('%g' % ing).replace('.', ','), x['why'])
        x['why'] = x['why'].replace('Выделка невыгодна по цене (как и в WoW), зато снимает', 'Выделка снимает')
io.open(S + '.json', 'w', encoding='utf-8', newline='').write(json.dumps(j, ensure_ascii=False, indent=1).replace('\n', nl) + (nl if raw.endswith('\n') else ''))
md = io.open(S + '.md', encoding='utf-8', newline='').read()
for k, (n, pl, q) in NEW.items():
    md, c = re.subn(r'(\| новое \(рецепт к %s\) \|[^|]*\|[^|]*\|[^|]*\| )%s \(\d+\) \| Выделка: \d+ \S+ кож\S* → ' % (k, n), r'\g<1>%s (%d) | Выделка: %d %s → ' % (n, q, q, pl), md)
    assert c == 1, k
io.open(S + '.md', 'w', encoding='utf-8', newline='').write(md)
for k in NEW:
    print(k, by[k]['name'], by[k]['value'], '|', by[k]['notes'])
