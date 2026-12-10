import os
HERE = os.path.dirname(os.path.abspath(__file__))
"""Сборка гайда АвПП (1.22c, 1.22d) из 1.22b и данных приложения: py build.py <файл> [версия]."""
import sys, json, re
sys.path.insert(0, HERE)
from dom import parse, ser, Node
import merge as M
import build_text as BT
import items as IT
import gearjs

SRC = 'C:/Users/Home/Downloads/АВПП 1.22b.html'
VER = sys.argv[2] if len(sys.argv) > 2 else '1.22f'
DST = sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/Home/Downloads/АВПП %s.html' % VER
d = json.load(open('D:/Claude Projects/forge/app/lore/avpp.json', encoding='utf-8'))
R = parse(open(SRC, encoding='utf-8').read())
REP = {}

import extra as EX
# 0. ссылки «АвПП N.M» в тексте 1.22b — в нумерацию 1.22c (компендиум и данные уже в ней)
EX.shift_refs(R)

# 1. тексты разделов
locs, nf, done = BT.run(R, d)
REP['text_done'] = done
REP['not_found'] = nf

# 2. вступление «Оружие и доспехи» (над таблицами цен)
pg = next(p for p in d['pages'] if p['cat'] == 'Предметы и цены' and p['title'] == 'Оружие и доспехи')
np_ = next(x for x in parse(pg['html']).iter() if x.tag == 'p')
gn = next(x for x in R.iter() if x.tag == 'p' and x.has('gnote'))
new = M.merge_run(gn.kids, np_.kids)
M.replace_kids(gn, new)
REP['relinked'] = M.relink(R)

# 3. предметы
added, rest = IT.run(R)
REP['items_added'] = added
REP['items_rest'] = [(x['id'], x['name'], x['grp']) for x in rest]
REP['items_changes'] = IT.CH

# 4. скрипт пересчета по качеству
for s in R.iter():
    if s.tag == 'script' and s.kids and "var Q={g:0.4" in s.kids[0].text:
        t = s.kids[0].text
        a = t.index("var Q={g:0.4")
        b = t.rindex("upd();")
        b = t.index('\n', b) + 1
        s.kids[0].text = t[:a] + gearjs.js().lstrip('\n') + t[b:]
        REP['js'] = 'заменен'
        break

# 4b. старые названия предметов в данных скриптов (калькуляторы)
from items_lib import REN, BYID
REP['script_renames'] = []
olds = sorted(REN, key=len, reverse=True)
for s in R.iter():
    if s.tag == 'script' and s.kids:
        t = s.kids[0].text
        hits = [o for o in olds if re.search(r'(?<![а-яА-ЯёЁ])' + re.escape(o) + r'(?![а-яА-ЯёЁ])', t)]
        if hits and 'var Q=' not in t:
            rx = re.compile(r'(?<![а-яА-ЯёЁ])(' + '|'.join(re.escape(o) for o in hits) + r')(?![а-яА-ЯёЁ])')
            s.kids[0].text = rx.sub(lambda m: BYID[REN[m.group(1)]]['name'], t)
            REP['script_renames'] += [(o, BYID[REN[o]]['name']) for o in hits]

# 4b'. калькуляторы чар и распыления: цены реагентов — из данных (в меди), время распыления — минута за 1с цены
# (после деления денег на 10, 0.042g; в 1.22b было за 10с)
_IT = {x['name']: x for x in json.load(open('D:/Claude Projects/forge/app/systems/avpp/lib/avpp.json', encoding='utf-8'))['items']}
for s in R.iter():
    if s.tag == 'script' and s.kids and 'var R=[["' in s.kids[0].text and 'Странная пыль' in s.kids[0].text:
        t = s.kids[0].text
        cu = lambda n: int(round(float(_IT[n]['value']) * 100))
        t = re.sub(r'\["([^"]+)",(\d+),\d+\]', lambda m: '["%s",%s,%d]' % (m.group(1), m.group(2), cu(m.group(1))), t)
        dust = cu('Странная пыль')
        t = re.sub(r'last\[2\]\+=\d+;\}else rows\.push\(\["Странная пыль",1,\d+\]\);cost\+=\d+;',
                   'last[2]+=%d;}else rows.push(["Странная пыль",1,%d]);cost+=%d;' % (dust, dust, dust), t)
        t = t.replace('Math.ceil(p/1000)', 'Math.ceil(p/100)')
        s.kids[0].text = t
        REP['ench_calc'] = 'цены из данных'

# 4c. доработки: предметы набора, бес, нумерация, вкладка «Списки заклинаний», ссылки из классов
EX.add_kit_items(R)
EX.warlock(R)
EX.app_mentions(R)
EX.renumber(R)
own = EX.spell_tab(R, d)
EX.class_links(R, d, own)
EX.link_refs(R)
import patches as PT
PT.run(R)
EX.LOG.extend(PT.LOG)
REP['extra'] = EX.LOG

# 5. версия
for n in R.iter():
    if n.tag == 'title':
        n.kids[0].text = n.kids[0].text.replace('v.1.22b', 'v.' + VER)
    if n.tag == 'p' and n.has('ver'):
        for k in n.kids:
            if k.tag is None:
                k.text = k.text.replace('v.1.22b', 'v.' + VER)

# 6. список изменений: запись 1.22c сверху
tpn = next(n for n in R.iter() if n.tag == 'section' and n.get('id') == 'tpn')
old = next(k for k in tpn.elems() if k.tag == 'details')
old.raw = None
old.attrs = [(a, v) for a, v in old.attrs if a != 'open']
# записи новее 1.22b — сверху, раскрыта только верхняя
i = tpn.kids.index(old)
for fn in (['changelog-f.html'] if VER >= '1.22f' else []) + (['changelog-e.html'] if VER >= '1.22e' else []) + (['changelog-d.html'] if VER >= '1.22d' else []) + ['changelog.html']:
    newd = parse(open(HERE + '/' + fn, encoding='utf-8').read()).elems()[0]
    if fn != ('changelog-f.html' if VER >= '1.22f' else 'changelog-e.html' if VER >= '1.22e' else 'changelog-d.html' if VER >= '1.22d' else 'changelog.html'):
        newd.raw = None
        newd.attrs = [(a, v) for a, v in newd.attrs if a != 'open']
    tpn.kids.insert(i, newd); newd.parent = tpn
    i += 1

out = ser(R)
open(DST, 'w', encoding='utf-8').write(out)
json.dump(REP, open(HERE + '/rep.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(HERE + '/merge_log.txt', 'w', encoding='utf-8').write('\n'.join(M.LOG))
print('ok', len(out), 'страниц:', len(done), 'не найдено:', len(nf), 'добавлено:', added, 'вне гайда:', len(rest), 'правок предметов:', len(IT.CH))
