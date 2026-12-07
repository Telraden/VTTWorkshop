"""Единые русские названия заклинаний GURPS Magic в лоре АвПП и данных класса.

Канон — app/systems/gurps4/lib/names.json (раздел p, русская «Магия»).
Пары «Русское (English…)» приводятся к канону; имена классовых способностей WoW
с аналогом в скобках (ALIAS) не трогаются. Затем одиночные упоминания тех же
вариантов (без английского) — по списку замен (только многословные и проверенные).
Запуск: py -X utf8 spellnames.py [--write]
"""
import json, re, sys, collections

ROOT = 'D:/Claude Projects/forge/'
LORE = ROOT + 'app/lore/avpp.json'
DATA = ROOT + 'app/systems/avpp/lib/avpp.json'
P = json.load(open(ROOT + 'app/systems/gurps4/lib/names.json', encoding='utf-8'))['p']

# имена способностей WoW с аналогом GURPS в скобках — это не перевод заклинания
ALIAS = {('Кара', 'Sunbolt'), ('Лунный огонь', 'Sunbolt'), ('Искупление', 'Resurrection'),
         ('Дух предков', 'Resurrection'), ('Возрождение', 'Resurrection'), ('Облик волка', 'Shapeshifting'),
         ('Облик зверя', 'Shapeshifting'), ('Спячка', 'Sleep'), ('Превращение в овцу', 'Shapeshift Others'),
         ('Чародейский интеллект', 'Wisdom'), ('Щит маны', 'Shield'), ('Ураган', 'Windstorm')}
# падежные формы канона — не менять
KEEP = {('Каменного снаряда', 'Stone Missile'), ('Касания смерти', 'Deathtouch')}
# составные пары, которые правятся целиком
SPECIAL = [('Защита от огня и холода (Resist Fire, Resist Cold)', 'Сопротивление огню и холоду (Resist Fire, Resist Cold)')]

EN = r"([A-Z][A-Za-z'\-/ ]+?)"
PAIR = re.compile(r'((?:<b>)?)([А-Я][^;<>()«»:—.]*?)((?:</b>)?) \(' + EN + r'(?=[,;)])')

log = collections.Counter()
var = {}          # вариант → канон (для одиночных упоминаний)


def fix_pairs(s, where, known, alias=True):
    for a, b in SPECIAL:
        if a in s:
            s = s.replace(a, b); log[(where, a.split(' (')[0], 'Resist Fire/Cold', b.split(' (')[0])] += 1

    def rep(m):
        b1, ru, b2, en = m.groups()
        if en not in P:
            return m.group(0)
        c = P[en]
        # граница имени: самый длинный хвост ru, известный как вариант этого заклинания
        words = ru.split(' ')
        for i in range(len(words)):
            tail = ' '.join(words[i:])
            if tail == c or (alias and (tail, en) in ALIAS) or (tail, en) in KEEP:
                return m.group(0)
            if tail in known.get(en, ()):
                head = ' '.join(words[:i])
                log[(where, tail, en, c)] += 1
                var[tail] = c
                return b1 + (head + ' ' if head else '') + c + b2 + ' (' + en
        return m.group(0)
    return PAIR.sub(rep, s)


# одиночные упоминания (без английского) — проверенный список; только «Магия и ресурсы классов»,
# карточки классов и тексты классов в avpp.json
STANDALONE = [('Определение заклинаний', 'Определить заклинание'), ('Формирование огня', 'Формировать огонь'),
              ('Формирование воды', 'Формировать воду'), ('Обнаружение магии', 'Обнаружить магию'),
              ('Нейтрализация яда', 'Нейтрализовать яд'), ('Излечение болезни', 'Исцеление болезней'),
              ('Передача энергии', 'Передать энергию'), ('Хождение по воде', 'Ходить по воде'),
              ('Дыхание водой', 'Дышать водой'), ('Глаз волшебника', 'Волшебный глаз'),
              ('Видения смерти', 'Видение смерти'), ('Защита от огня', 'Сопротивление огню'),
              ('Изгнание зомби', 'Изгнать зомби'), ('Огненная струя', 'Струя огня'), ('Речь зверей', 'Звериная речь'),
              ('Очистка воды', 'Очистить воду'), ('Поиск воды', 'Искать воду'), ('Рассеивание магии', 'Рассеять магию'),
              ('Передача здоровья', 'Передать здоровье'), ('Пробуждение', 'Пробудить'), ('Изгнание', 'Изгнать'),
              ('Скачок', 'Мерцание')]
B0 = r'(?:(?<=^)|(?<=[>\s,;:—(«]))'
B1 = r'(?=$|\s*[,;.<)»]|\s\(|\s—|\s+и\s)'


def fix_alone(s, where):
    for v, c in STANDALONE:
        r = re.compile(B0 + re.escape(v) + B1)
        out, last = [], 0
        for m in r.finditer(s):
            if s.rfind('<', 0, m.start()) > s.rfind('>', 0, m.start()):
                continue          # внутри тега
            if s.startswith(v + ' (', m.start()) and re.match(r' \([A-Z]', s[m.end():]):
                continue          # пара — уже приведена
            out.append(s[last:m.start()] + c); last = m.end()
            log[(where, v + ' [одиночное]', '', c)] += 1
        s = ''.join(out) + s[last:]
    return s


OLD_INTRO = 'русские названия заклинаний — перевод приложения, английские — как в GURPS Magic.'
NEW_INTRO = 'русские названия заклинаний — по русскому изданию «Магии» (чего там нет — свой перевод), английские — как в GURPS Magic.'


def tidy(h):
    """Списки в алфавитном порядке после замен; вступление без «перевода приложения»; число у друида по списку."""
    h = h.replace(OLD_INTRO, NEW_INTRO)
    h = re.sub(r'<p>([^<]*\([A-Z][^<]*)</p>', lambda m: '<p>' + '; '.join(sorted(m.group(1).split('; '))) + '</p>', h)
    h = re.sub(r'<ul>((?:<li>.*?</li>)+)</ul>', lambda m: '<ul>' + ''.join(sorted(re.findall(r'<li>.*?</li>', m.group(1)), key=lambda x: re.sub('<[^>]+>', '', x))) + '</ul>', h)
    return h


def main(write):
    raw = open(LORE, encoding='utf-8').read()
    L = json.loads(raw)
    # варианты переводов: все пары в списках заклинаний + проверенные пары из «Магии и ресурсов» и карточек классов
    known = collections.defaultdict(set)
    for pg in L['pages']:
        for m in PAIR.finditer(pg['html']):
            ru, en = m.group(2), m.group(4)
            if en not in P:
                continue
            if pg['cat'] == 'Списки заклинаний':
                known[en].add(ru)
    EXTRA = {'Flaming Weapon': 'Огненное оружие', 'Resist Cold': 'Защита от холода', 'Resist Fire': 'Защита от огня',
             'Resist Lightning': 'Защита от молнии', 'Wizard Eye': 'Глаз волшебника', 'Vigor': 'Стойкость',
             'Turn Zombie': 'Изгнание зомби', 'Hide': 'Скрытность', 'Body of Shadow': 'Тело тени', 'Frailty': 'Немощь',
             'Steal Vitality': 'Похищение жизни', 'Steal Energy': 'Похищение энергии', 'Lightning Armor': 'Броня из молний',
             'Flame Jet': 'Огненная струя', 'Create Food': 'Сотворение пищи', 'Slow Healing': 'Замедленное лечение',
             'Great Ward': 'Большой оберег', 'Suspend Spell': 'Приостановка чар', 'Steal Spell': 'Похищение чар',
             'Spell Shield': 'Щит от чар', 'Spell Wall': 'Стена от чар', 'Shape Fire': 'Формирование огня',
             'Purify Water': 'Очистка воды', 'Shape Water': 'Формирование воды', 'Identify Spell': 'Определение заклинаний',
             'Death Vision': 'Видения смерти'}
    for en, ru in EXTRA.items():
        known[en].add(ru)
    targets = [pg for pg in L['pages'] if pg['cat'] in ('Списки заклинаний', 'Классы')]
    for pg in targets:
        pg['html'] = fix_pairs(pg['html'], pg['title'], known, pg['cat'] != 'Списки заклинаний')
        if pg['cat'] == 'Классы':
            pg['html'] = fix_alone(pg['html'], pg['title'])
    for pg in L['pages']:
        if pg['cat'] == 'Списки заклинаний':
            pg['html'] = tidy(pg['html'])
    # число заклинаний в обзоре — по фактическому списку (разные английские имена, без «Своих» и «Закрыто»)
    ov = next(pg for pg in L['pages'] if pg['title'] == 'Списки заклинаний: обзор')
    for pg in L['pages']:
        if pg['cat'] != 'Списки заклинаний' or pg is ov:
            continue
        parts = re.split(r'<h3>(.*?)</h3>', pg['html'])
        ens = set()
        for i in range(1, len(parts), 2):
            if 'Закрыто' in parts[i] or 'Свои' in parts[i]:
                continue
            ens |= set(re.findall(r'\(([A-Z][^()]*?)\)(?=[;<])', parts[i + 1]))
        old = re.search(r'\[\[' + re.escape(pg['title']) + r'\]\] — (\d+)', ov['html'])
        if old and int(old.group(1)) != len(ens):
            print('ЧИСЛО', pg['title'], old.group(1), '->', len(ens))
            ov['html'] = ov['html'].replace(old.group(0), '[[%s]] — %d' % (pg['title'], len(ens)))
    A = json.loads(open(DATA, encoding='utf-8').read())

    def walk(o, path):
        if isinstance(o, dict):
            for k in o:
                o[k] = walk(o[k], path + '/' + k)
        elif isinstance(o, list):
            for i in range(len(o)):
                o[i] = walk(o[i], path)
        elif isinstance(o, str):
            return fix_alone(fix_pairs(o, 'avpp.json' + path[:24], known), 'avpp.json' + path[:24])
        return o
    A['classes'] = walk(A['classes'], '/classes')
    for k, v in sorted(log.items()):
        print('ПАРА', k, v)
    print('вариантов', len(var))
    json.dump(var, open(sys.argv[0].rsplit('/', 1)[0] + '/spellnames-var.json' if '/' in sys.argv[0] else 'spellnames-var.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    if write:
        open(LORE, 'w', encoding='utf-8').write(json.dumps(L, ensure_ascii=False, separators=(',', ':')))
        open(DATA, 'w', encoding='utf-8').write(json.dumps(A, ensure_ascii=False, separators=(',', ':')))
        print('записано')


if __name__ == '__main__':
    main('--write' in sys.argv)
