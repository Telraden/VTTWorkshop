# Все деньги АвПП делятся на 10 (решение автора 08.12.2026): ломоть хлеба — пара медяков, батрак — 15м в день,
# серебро — ценная монета, золото — редкая. Соотношения цен не меняются. Курс $1 ≈ 2,5м (было 25м).
# Данные: цены вещей ÷10 (не меньше 1м), стартовые деньги и курс в rules.money; лор: суммы в тексте разделов (кроме
# «Списка изменений» и определения монет «1з = 100с, 1с = 100м»); карточки цен потом обновляются по данным.
# Запускать один раз: повтор разделит еще раз. Проверка: цена «Черствой краюхи хлеба» до запуска — 25м.
import io, json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
P = 'app/systems/avpp/lib/avpp.json'
LP = 'app/lore/avpp.json'
d = json.loads(io.open(P, encoding='utf-8', newline='').read())
bread = next(i for i in d['items'] if i['name'] == 'Черствая краюха хлеба')
if abs(float(bread['value']) - 0.25) > 1e-9:
    sys.exit('похоже, деление уже сделано: Черствая краюха хлеба = %s' % bread['value'])


def div(v):
    v = float(v)
    if not v:
        return 0
    c = max(1, int(v * 10 + 0.5 + 1e-9))  # в меди, округление половины вверх
    r = c / 100
    return int(r) if r.is_integer() else r


def coins(c):
    z, s, m = c // 10000, c % 10000 // 100, c % 100
    return ' '.join(x for x in [('%dз' % z) if z else '', ('%dс' % s) if s else '', ('%dм' % m) if m else ''] if x) or '0'


CO = re.compile(r'(?<![\w.,$])(\d+)з(?:\s(\d+)с)?(?:\s(\d+)м)?(?![а-яёa-z])|(?<![\w.,$])(\d+)с(?:\s(\d+)м)?(?![а-яёa-z])|(?<![\w.,$])(\d+)м(?![а-яёa-z])')


def scale(m):
    z = int(m.group(1) or 0)
    s = int(m.group(2) or m.group(4) or 0)
    mm = int(m.group(3) or m.group(5) or m.group(6) or 0)
    c = z * 10000 + s * 100 + mm
    return coins(max(1, (c + 5) // 10))


n = 0
for i in d['items']:
    i['value'] = div(i['value'])
    nt = i.get('notes', '')
    i['notes'] = re.sub(r'(— )(\d+[см])(?= |\.|$)', lambda m: m.group(1) + CO.sub(scale, m.group(2)), nt)
    n += 1
d['rules']['money']['start'] = d['rules']['money']['start'] / 10
d['rules']['money']['perDollar'] = 0.025
io.open(P, 'w', encoding='utf-8', newline='').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))

L = json.loads(io.open(LP, encoding='utf-8', newline='').read())
FIX = [('$1 ≈ 25м', '$1 ≈ 2,5м')]
k = 0
for p in L['pages']:
    if p['cat'] == 'Список изменений':
        continue
    h = p['html']
    for a, b in FIX:
        h = h.replace(a, b)
    # суммы в тексте; цены карточек (<b>Цена</b> …) обновит tools/avpp-recipes-lore.py и сверка по данным, определение монет не трогается
    parts = re.split(r'(<b>Цена</b> [^;<]+|1з = 100с, 1с = 100м|\$1 ≈ 2,5м)', h)
    for j in range(0, len(parts), 2):
        new = re.sub(r'>[^<]*<', lambda t: CO.sub(scale, t.group(0)), '>' + parts[j] + '<')[1:-1]
        if new != parts[j]:
            k += len(CO.findall(parts[j]))
            parts[j] = new
    p['html'] = ''.join(parts)
io.open(LP, 'w', encoding='utf-8', newline='').write(json.dumps(L, ensure_ascii=False, separators=(',', ':')))
print('вещей', n, 'сумм в лоре', k)
