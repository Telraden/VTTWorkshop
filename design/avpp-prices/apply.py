# Применяет design/avpp-prices/prices.json к items[] файла app/systems/avpp/lib/avpp.json.
# Меняет только поля value и cur у предметов с указанными id. Файл читается и записывается сразу
# (запись во временный файл и замена), чтобы не затереть правки других. Запуск: py design/avpp-prices/apply.py [--dry]
import json, os, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__))
target = os.path.normpath(os.path.join(here, '..', '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json'))
prices = json.load(open(os.path.join(here, 'prices.json'), encoding='utf-8'))
with open(target, encoding='utf-8', newline='') as f:
    text = f.read()
data = json.loads(text)
byid = {x['id']: x for x in data['items']}
miss = [i for i in prices if i not in byid]
if miss:
    sys.exit('нет предметов: ' + ', '.join(miss))
n = 0
for i, p in prices.items():
    it = byid[i]
    v = p['value']
    v = int(v) if float(v).is_integer() else v
    if it.get('value') != v or it.get('cur') != p['cur']:
        it['value'], it['cur'] = v, p['cur']
        n += 1
out = json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ('\n' if text.endswith('\n') else '')
print('изменено предметов:', n)
if '--dry' in sys.argv:
    sys.exit(0)
fd, tmp = tempfile.mkstemp(dir=os.path.dirname(target), suffix='.tmp')
with os.fdopen(fd, 'w', encoding='utf-8', newline='') as f:
    f.write(out)
os.replace(tmp, target)
