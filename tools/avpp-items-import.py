# -*- coding: utf-8 -*-
"""Иконки предметов АвПП из пакета v1.22b (design/avpp-icons-v122/source/10 Предметы и частично 08 Ремесло):
png -> app/systems/avpp/art/items/<id>.webp (без потерь), icon в avpp.json, старые svg -> design/avpp-icons/archive-0.042b/items.
Запуск: py tools/avpp-items-import.py [--dry]"""
import os, re, json, subprocess, sys
from PIL import Image
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(R, 'design', 'avpp-icons-v122', 'source')
JS = os.path.join(R, 'app', 'systems', 'avpp', 'lib', 'avpp.json')
ART = os.path.join(R, 'app', 'systems', 'avpp', 'art', 'items')
ARC = os.path.join(R, 'design', 'avpp-icons', 'archive-0.042b', 'items')
LEFT = os.path.join(R, 'design', 'avpp-icons-v122', 'items-v122')
dry = '--dry' in sys.argv
norm = lambda s: re.sub(r'[^a-zа-я0-9]', '', s.lower().replace('ё', 'е'))
j = json.load(open(JS, encoding='utf-8'))
by = {}
for i in j['items']: by.setdefault(norm(i['name']), []).append(i)
files = []
for sub in ('10 Предметы', '08 Ремесло — профессии, материалы, реагенты'):
    for d, _, fs in os.walk(os.path.join(SRC, sub)):
        for f in sorted(fs):
            if f.lower().endswith('.png'): files.append(os.path.join(d, f))
used, left = {}, []
for p in files:
    b = re.sub(r'^\d+\s+', '', os.path.splitext(os.path.basename(p))[0])
    b = re.sub(r'[A-Z][A-Za-z\' ]+$', '', b)   # английское имя в хвосте ремесла
    c = by.get(norm(b))
    while not c and ' (' in b:                 # хвосты «(sw+4 cr», «(СП 1»: снимаем по одной скобке
        b = b.rsplit(' (', 1)[0]
        c = by.get(norm(b))
    if not c:
        left.append(p); continue
    for it in c: used[it['id']] = p
print('сопоставлено', len(used), 'предметов из', len(files), 'файлов; без пары:', [os.path.basename(x) for x in left])
if dry: sys.exit()
os.makedirs(ART, exist_ok=True); os.makedirs(ARC, exist_ok=True); os.makedirs(LEFT, exist_ok=True)
for iid, p in used.items():
    Image.open(p).convert('RGBA').save(os.path.join(ART, iid + '.webp'), 'WEBP', lossless=True)
    old = os.path.join(ART, iid + '.svg')
    if os.path.exists(old):
        subprocess.run(['git', 'mv', old, os.path.join(ARC, iid + '.svg')], cwd=R, check=True)
for it in j['items']:
    if it['id'] in used: it['icon'] = 'systems/avpp/art/items/%s.webp' % it['id']
for p in left:
    Image.open(p).save(os.path.join(LEFT, os.path.basename(p)))
json.dump(j, open(JS, 'w', encoding='utf-8', newline=''), ensure_ascii=False, separators=(',', ':'))
print('готово')
