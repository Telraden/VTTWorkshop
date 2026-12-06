# -*- coding: utf-8 -*-
"""Ремесло АвПП из пакета v1.22b (08 Ремесло): значки профессий и металлов -> app/systems/avpp/art/crafts/*.webp,
поле icon у profs и rules.grades.materials в avpp.json. Запуск: py tools/avpp-craft-import.py"""
import os, re, json
from PIL import Image
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(R, 'design', 'avpp-icons-v122', 'source', '08 Ремесло — профессии, материалы, реагенты')
JS = os.path.join(R, 'app', 'systems', 'avpp', 'lib', 'avpp.json')
OUT = os.path.join(R, 'app', 'systems', 'avpp', 'art', 'crafts')
os.makedirs(OUT, exist_ok=True)
PROF = {'Травничество': 'herbalism', 'Горное дело': 'mining', 'Снятие шкур': 'skinning', 'Алхимия': 'alchemy', 'Кузнечное дело': 'blacksmithing',
        'Кожевничество': 'leatherworking', 'Портняжное дело': 'tailoring', 'Инженерное дело': 'engineering', 'Наложение чар': 'enchanting',
        'Ювелирное дело': 'jewelcrafting', 'Кулинария': 'cooking', 'Первая помощь': 'first-aid', 'Рыбная ловля': 'fishing', 'Знахарь': 'herb-lore',
        'Тауматология': 'thaumatology', 'Торговое дело': 'trade', 'Верховая езда': 'riding', 'Яды': 'poisons', 'Взлом': 'lockpicking'}
MAT = {'Медь': 'copper', 'Бронза': 'bronze', 'Железо': 'iron', 'Сталь': 'steel', 'Мифрил': 'mithril', 'Торий': 'thorium',
       'Истинное серебро': 'truesilver', 'Темное железо': 'darkiron', 'Арканит': 'arcanite'}
j = json.load(open(JS, encoding='utf-8'))
pic = {}
for f in os.listdir(SRC):
    ru = re.sub(r'[A-Z][A-Za-z\' ]+$', '', re.sub(r'^\d+\s+', '', os.path.splitext(f)[0]))
    slug = PROF.get(ru) or ('mat-' + MAT[ru] if ru in MAT else None)
    if not slug: continue
    Image.open(os.path.join(SRC, f)).convert('RGBA').save(os.path.join(OUT, slug + '.webp'), 'WEBP', lossless=True)
    pic[ru] = slug
for p in j['profs']:
    if p['name'] in pic: p['icon'] = 'systems/avpp/art/crafts/%s.webp' % pic[p['name']]
for m in j['rules']['grades']['materials']:
    if m['name'] in pic: m['icon'] = 'systems/avpp/art/crafts/%s.webp' % pic[m['name']]
json.dump(j, open(JS, 'w', encoding='utf-8', newline=''), ensure_ascii=False, separators=(',', ':'))
print(len(pic), 'значков;', sum(1 for p in j['profs'] if p.get('icon')), 'профессий;', sum(1 for m in j['rules']['grades']['materials'] if m.get('icon')), 'материалов')
