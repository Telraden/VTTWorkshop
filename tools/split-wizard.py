#!/usr/bin/env python3
"""Разовый инструмент: вынести мастер создания из движка системы в отдельный модуль.
Запуск: py tools/split-wizard.py <движок.js> <Объект> <новый-модуль.js> "<комментарий>"
Функция wizard вырезается из замыкания движка; имена, которых ей не хватает, находит линтер (no-undef):
имена из util.js импортируются, остальные берутся у объекта движка и при необходимости добавляются в его экспорт."""
import re, subprocess, json, sys, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
eng, obj, mod, note = sys.argv[1:5]
p = 'app/' + eng
L = open(p, encoding='utf-8').read().split('\n')
a = next(i for i, l in enumerate(L) if re.match(r'  (async )?function wizard\(', l))
b = next(i for i in range(a + 1, len(L)) if L[i] == '  }')
wiz = [l[2:] if l.startswith('  ') else l for l in L[a:b + 1]]
head = []; k = a - 1
while L[k].strip().startswith('//'):
    head.insert(0, L[k][2:]); k -= 1
src = '\n'.join(L[:k + 1] + L[b + 1:])
src = re.sub(r'\n    wizard,', '', src, count=1)
imps = {}
for m in re.finditer(r"import \{([^}]*)\} from '([^']+)';", src):
    for n in m.group(1).split(','):
        if n.strip(): imps[n.strip()] = m.group(2)
allutil = set(x.strip() for x in re.search(r'\nexport \{([^}]*)\}', open('app/util.js', encoding='utf-8').read(), re.S).group(1).split(',') if x.strip())
def write(names, ext):
    by = {}
    for n in ext: by.setdefault(imps.get(n, './util.js'), []).append(n)
    body = ''.join("import { %s } from '%s';\n" % (', '.join(sorted(v)), f) for f, v in by.items())
    body += "import { %s } from './%s';\n" % (obj, eng)
    body += '// ' + note + '\n// Вынесено из ' + eng + ': правила и расчеты остаются в движке, здесь только экран создания.\n'
    if names: body += 'const { %s } = %s;\n' % (', '.join(sorted(names)), obj)
    body += '\n'.join(head + wiz) + '\n%s.wizard = wizard;\n' % obj
    open('app/' + mod, 'w', encoding='utf-8', newline='\n').write(body)
names, ext = set(), set()
for it in range(8):
    write(names, ext)
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', 'app/' + mod], capture_output=True, text=True, encoding='utf-8')
    U = sorted({re.search(r"'(.+?)'", m['message']).group(1) for m in json.loads(r.stdout)[0]['messages'] if m['ruleId'] == 'no-undef'})
    if not U: break
    for n in U: (ext if (n in imps or n in allutil) else names).add(n)
ret = re.search(r'\n  return \{\n(.*?)\n  \};\n\}\)\(\);', src, re.S)
have = set(x.strip().rstrip(',').split(':')[0] for x in ret.group(1).split('\n'))
add = [n for n in sorted(names) if n not in have]
src = src[:ret.start(1)] + ret.group(1) + ''.join('\n    %s,' % n for n in add) + src[ret.end(1):]
open(p, 'w', encoding='utf-8', newline='\n').write(src)
h = open('app/index.html', encoding='utf-8').read()
tag = '<script type="module" src="%s"></script>' % eng
if mod not in h: open('app/index.html', 'w', encoding='utf-8', newline='\n').write(h.replace(tag, tag + '\n<script type="module" src="%s"></script>' % mod, 1))
over = [n for n in sorted(names) if re.search(r'^%s\.%s = ' % (obj, re.escape(n)), src, re.M)]
if over: print('ВНИМАНИЕ: после замыкания переопределяются', over, '— мастер получит другую функцию; переименуйте внутреннюю в экспорте')
print(mod, 'строк', len(wiz), '| из движка:', sorted(names), '| добавлено в экспорт:', add, '| импорт:', sorted(ext))
