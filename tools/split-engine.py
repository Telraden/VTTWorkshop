#!/usr/bin/env python3
"""Разовый инструмент: вынести из замыкания движка группу объявлений в отдельный модуль.
Запуск: py tools/split-engine.py <движок.js> <Объект> <новый-модуль.js> "<комментарий>" имя1 имя2 …
Объявление (function или const верхнего уровня замыкания, вместе с комментарием над ним) переносится как есть. Имена, которых
ему не хватает, находит линтер: из util.js и других импортов движка — импортируются, остальные берутся у объекта движка
(и при необходимости добавляются в его return). Вынесенные имена дописываются объекту движка из нового модуля. Если после
переноса сам движок остался с необъявленным именем — значит, он звал вынесенное: перенос отменяется."""
import re, subprocess, json, sys, os, shutil
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
eng, obj, mod, note, *names = sys.argv[1:]
p = 'app/' + eng
orig = open(p, encoding='utf-8').read()
L = orig.split('\n')
DECL = re.compile(r'^  (?:(?:async )?function ([\w$]+)\(|(?:const|let) ([\w$]+)\b)')
TOP = re.compile(r'^  (?:(?:async )?function |const |let |// |return\b)')
def block(name):
    a = next((i for i, l in enumerate(L) if (m := DECL.match(l)) and name in (m.group(1), m.group(2))), None)
    if a is None: sys.exit('нет объявления: ' + name)
    b = a + 1
    while b < len(L) and not TOP.match(L[b]): b += 1
    while L[b - 1].strip() == '': b -= 1
    k = a
    while L[k - 1].startswith('  //'): k -= 1
    return k, b
spans = sorted({block(n) for n in names})
moved = []
for k, b in spans: moved += [l[2:] if l.startswith('  ') else l for l in L[k:b]] + ['']
keep = L[:]
for k, b in reversed(spans): del keep[k:b]
src = '\n'.join(keep)
# имена, объявленные в вынесенном тексте на верхнем уровне
own = sorted({m.group(1) or m.group(2) for l in moved if (m := re.match(r'^(?:(?:async )?function ([\w$]+)\(|(?:const|let) ([\w$]+)\b)', l))} |
             {m for l in moved for m in re.findall(r'^  ([\w$]+) = ', l)})
for n in own: src = re.sub(r'\n    ' + re.escape(n) + r',(?=\n)', '', src, count=1)
imps = {}
for m in re.finditer(r"import \{([^}]*)\} from '([^']+)';", orig):
    for n in m.group(1).split(','):
        if n.strip(): imps[n.strip()] = m.group(2)
allutil = set(x.strip() for x in re.search(r'\nexport \{([^}]*)\}', open('app/util.js', encoding='utf-8').read(), re.S).group(1).split(',') if x.strip())
def lint(f):
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', f], capture_output=True, text=True, encoding='utf-8')
    return sorted({re.search(r"'(.+?)'", m['message']).group(1) for m in json.loads(r.stdout)[0]['messages'] if m['ruleId'] == 'no-undef'})
def write(need, ext):
    by = {}
    for n in ext: by.setdefault(imps.get(n, './util.js'), []).append(n)
    body = ''.join("import { %s } from '%s';\n" % (', '.join(sorted(v)), f) for f, v in sorted(by.items()))
    body += "import { %s } from './%s';\n" % (obj, eng)
    body += '// ' + note + '\n// VTT Workshop © Sardor Isakhodjaev. Вынесено из ' + eng + ' (tools/split-engine.py); имена движка берутся у его объекта.\n'
    if need: body += 'const { %s } = %s;\n' % (', '.join(sorted(need)), obj)
    body += '\n'.join(moved) + 'Object.assign(%s, { %s });\n' % (obj, ', '.join(n for n in own if n in exported))
    open('app/' + mod, 'w', encoding='utf-8', newline='\n').write(body)
ret = re.search(r'\n  return \{\n(.*?)\n  \};\n\}\)\(\);', orig, re.S)
have = set(x.strip().rstrip(',').split(':')[0] for x in ret.group(1).split('\n'))
exported = [n for n in own if n in have or n in names]
need, ext = set(), set()
for it in range(8):
    write(need, ext)
    U = lint('app/' + mod)
    if not U: break
    for n in U: (ext if (n in imps or n in allutil) else need).add(n)
ret2 = re.search(r'\n  return \{\n(.*?)\n  \};\n\}\)\(\);', src, re.S)
have2 = set(x.strip().rstrip(',').split(':')[0] for x in ret2.group(1).split('\n'))
add = [n for n in sorted(need) if n not in have2]
src = src[:ret2.start(1)] + ret2.group(1) + ''.join('\n    %s,' % n for n in add) + src[ret2.end(1):]
open(p, 'w', encoding='utf-8', newline='\n').write(src)
bad = lint(p)
if bad:
    open(p, 'w', encoding='utf-8', newline='\n').write(orig); os.remove('app/' + mod)
    sys.exit('ОТМЕНА: движок сам использует вынесенное: %s' % bad)
h = open('app/index.html', encoding='utf-8').read()
tag = '<script type="module" src="%s"></script>' % eng
if mod not in h:
    # новый модуль встает после движка и уже вынесенных из него частей
    last = max(h.rfind('<script type="module" src="%s"></script>' % m2) for m2 in [eng] + re.findall(r'src="((?:%s)[\w-]*\.js)"' % re.escape(mod.split('-')[0] + '-'), h))
    end = h.index('\n', last)
    open('app/index.html', 'w', encoding='utf-8', newline='\n').write(h[:end] + '\n<script type="module" src="%s"></script>' % mod + h[end:])
print(mod, 'строк', len(moved), '| вынесено:', own, '| из движка:', sorted(need), '| добавлено в экспорт:', add, '| импорт:', sorted(ext))
