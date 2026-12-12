#!/usr/bin/env python3
"""Разовый инструмент: разобрать util.js на части. util.js остается «фасадом»: импортирует части и отдает те же имена, поэтому
остальным модулям ничего менять не нужно. Части импортируют друг у друга только то, что им нужно (подбирает линтер).
Границы частей заданы началом первого объявления каждой области (см. PLAN)."""
import re, subprocess, json, os, sys
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
src = open('app/util.js', encoding='utf-8').read()
L = src.split('\n')
find = lambda t: next(i for i, l in enumerate(L) if l.startswith(t))
def up(i):  # захватить комментарий над объявлением
    while L[i - 1].startswith('//'): i -= 1
    return i
cut = [up(find(t)) for t in ('const $ = ', 'const rollLog', 'const THEMES', 'const icon = ', 'function appTheme', 'function askText', 'const ROLL_TAGS', 'const Inv = ', 'function rollConfirm', '// ---------- безопасность', '// ---------- боезапас', 'export {')]
names = ['base', 'dice', 'themes', 'base', 'themes', 'base', 'dice', 'inv', 'dice', 'base', 'ammo', None]
NOTE = {
    'base': 'Основа: выбор элементов, разметка HTM, экранирование, сообщения, значки, окно ввода, чистка чужой разметки, хранение частями',
    'dice': 'Кубы: выражения и броски всех систем, окно броска и лоток, корзина модификаторов и постоянные эффекты, подтверждение броска',
    'themes': 'Оформление: темы и цвета листа и интерфейса, шрифты',
    'inv': 'Инвентарь: контейнеры, разделы, порядок и перетаскивание предметов',
    'ammo': 'Боезапас: магазины, зарядка, расход выстрелов, типы боеприпасов',
}
parts = {}
for k, (a, n) in enumerate(zip(cut, names)):
    if n is None: break
    parts.setdefault(n, []).extend(L[a:cut[k + 1]])
head, tail = L[:cut[0]], L[cut[-1]:]
decl = {}
for n, ls in parts.items():
    for l in ls:
        m = re.match(r'^(?:(?:async )?function ([\w$]+)\(|(?:const|let) ([\w$]+)(?=[\s=]))', l)
        if m: decl[m.group(1) or m.group(2)] = n
def lint(f):
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', f], capture_output=True, text=True, encoding='utf-8')
    return sorted({re.search(r"'(.+?)'", m['message']).group(1) for m in json.loads(r.stdout)[0]['messages'] if m['ruleId'] == 'no-undef'})
# сеттеры реестра уходят в модуль-владелец переменной
setters = {'USER_THEMES': 'themes', 'askText': 'base'}
info = {}
for n, ls in parts.items():
    f = 'app/%s.js' % ('u-' + n)
    need = {}
    for it in range(6):
        by = {}
        for nm, m in need.items(): by.setdefault(m, []).append(nm)
        imp = ''.join("import { %s } from './u-%s.js';\n" % (', '.join(sorted(v)), m) for m, v in sorted(by.items()))
        own = sorted(k for k, v in decl.items() if v == n)
        regs = [k for k, v in setters.items() if v == n]
        body = "import { G$, reg } from './reg.js';\n" + imp + '// ' + NOTE[n] + '\n// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.\n' + '\n'.join(ls).rstrip('\n') + '\n'
        if 'USER_THEMES' in regs: body += "reg({ USER_THEMES: () => USER_THEMES }, { USER_THEMES: v => (USER_THEMES = v) });\n"
        if 'askText' in regs: body += "// подмена окна ввода в проверках\nreg({ askText: () => askText }, {\n  // eslint-disable-next-line no-func-assign\n  askText: v => (askText = v),\n});\n"
        body += 'export { %s };\n' % ', '.join(own)
        open(f, 'w', encoding='utf-8', newline='\n').write(body)
        U = lint(f)
        miss = [u for u in U if u not in decl]
        if miss: sys.exit('%s: неизвестные имена %s' % (f, miss))
        if not U: break
        for u in U: need[u] = decl[u]
    info[n] = need
# фасад
by = {}
for k, v in decl.items(): by.setdefault(v, []).append(k)
h = '\n'.join(head)
h = re.sub(r",\n  \{\n    USER_THEMES: v => \(USER_THEMES = v\),.*?\n  \}\n\);", "\n);", h, flags=re.S)
for k in setters: h = re.sub(r"\n    %s: \(\) => %s," % (re.escape(k), re.escape(k)), '', h)
used = set(re.findall(r'^\s+([\w$]+),?$', '\n'.join(tail), re.M)) | set(re.findall(r'^\s+([\w$]+): \(\) =>', h, re.M))
imp = ''.join("import { %s } from './u-%s.js';\n" % (', '.join(sorted(x for x in v if x in used)), m) for m, v in sorted(by.items()))
h = h.replace("import { G$, reg } from './reg.js';", "import { reg } from './reg.js';\n" + imp + "// util.js — фасад общих функций: сами функции лежат в util-base.js, util-dice.js, util-themes.js, util-inv.js, util-ammo.js.", 1)
open('app/util.js', 'w', encoding='utf-8', newline='\n').write(h.rstrip('\n') + '\n' + '\n'.join(tail))
H = open('app/index.html', encoding='utf-8').read()
tag = '<script type="module" src="util.js"></script>'
order = ['base', 'themes', 'dice', 'inv', 'ammo']
if 'util-base.js' not in H: open('app/index.html', 'w', encoding='utf-8', newline='\n').write(H.replace(tag, ''.join('<script type="module" src="u-%s.js"></script>\n' % n for n in order) + tag, 1))
for n in order: print('u-%s.js' % n, len(parts[n]), 'строк | берет:', {m: sorted(k for k, v in info[n].items() if v == m) for m in set(info[n].values())})
