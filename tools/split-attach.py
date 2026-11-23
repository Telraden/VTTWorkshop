#!/usr/bin/env python3
"""Разовый инструмент: вынести в отдельный модуль методы, дописанные объекту движка после замыкания (строки «Объект.имя = …»).
Запуск: py tools/split-attach.py <движок.js> <Объект> <новый-модуль.js> "<комментарий>" имя1 имя2 …
Метод переносится вместе с комментарием над ним. Импорты новому модулю подбирает линтер из импортов движка."""
import re, subprocess, json, sys, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
eng, obj, mod, note, *names = sys.argv[1:]
p = 'app/' + eng
orig = open(p, encoding='utf-8').read()
L = orig.split('\n')
TOP = re.compile(r'^(?:[\w$]+\.[\w$]+ = |const |let |function |async function |// |export |import )')
spans = []
for n in names:
    a = next((i for i, l in enumerate(L) if l.startswith('%s.%s = ' % (obj, n))), None)
    if a is None: sys.exit('нет метода: ' + n)
    b = a + 1
    while b < len(L) and not TOP.match(L[b]): b += 1
    while L[b - 1].strip() == '': b -= 1
    k = a
    while L[k - 1].startswith('//'): k -= 1
    spans.append((k, b))
spans.sort()
moved = []
for k, b in spans: moved += L[k:b] + ['']
keep = L[:]
for k, b in reversed(spans): del keep[k:b]
imps = {}
for m in re.finditer(r"import \{([^}]*)\} from '([^']+)';", orig):
    for n in m.group(1).split(','):
        if n.strip(): imps[n.strip()] = m.group(2)
def lint(f, rule='no-undef'):
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', f], capture_output=True, text=True, encoding='utf-8')
    return sorted({re.search(r"'(.+?)'", m['message']).group(1) for m in json.loads(r.stdout)[0]['messages'] if m['ruleId'] == rule})
ext = set()
for it in range(6):
    by = {}
    for n in ext: by.setdefault(imps[n], []).append(n)
    body = ''.join("import { %s } from '%s';\n" % (', '.join(sorted(v)), f) for f, v in sorted(by.items()))
    body += "import { %s } from './%s';\n// %s\n// VTT Workshop © Sardor Isakhodjaev. Вынесено из %s (tools/split-attach.py): методы дописываются объекту движка.\n" % (obj, eng, note, eng)
    open('app/' + mod, 'w', encoding='utf-8', newline='\n').write(body + '\n'.join(moved))
    U = lint('app/' + mod)
    if not U: break
    miss = [n for n in U if n not in imps]
    if miss: open(p, 'w', encoding='utf-8', newline='\n').write(orig); os.remove('app/' + mod); sys.exit('ОТМЕНА: нет источника для имен %s' % miss)
    ext |= set(U)
src = '\n'.join(keep)
open(p, 'w', encoding='utf-8', newline='\n').write(src)
# импорты движка, ставшие ненужными
un = lint(p, 'no-unused-vars')
def fix(m):
    ns = [n.strip() for n in m.group(1).split(',') if n.strip()]
    kp = [n for n in ns if n not in un]
    return m.group(0) if len(kp) == len(ns) else ("import { %s } from '%s';" % (', '.join(kp), m.group(2)) if kp else '')
open(p, 'w', encoding='utf-8', newline='\n').write(re.sub(r"import \{([^}]*)\} from '([^']+)';", fix, src))
h = open('app/index.html', encoding='utf-8').read()
if mod not in h:
    pre = mod.split('-')[0] + '-'
    cands = [eng] + [x for x in re.findall(r'src="([\w-]+\.js)"', h) if x.startswith(pre) and x != mod]
    last = max(h.rfind('<script type="module" src="%s"></script>' % c) for c in cands)
    end = h.index('\n', last)
    open('app/index.html', 'w', encoding='utf-8', newline='\n').write(h[:end] + '\n<script type="module" src="%s"></script>' % mod + h[end:])
print(mod, 'строк', len(moved), '| методы:', names, '| импорт:', sorted(ext), '| убраны импорты движка:', un)
