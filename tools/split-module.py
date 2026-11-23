#!/usr/bin/env python3
"""Разовый инструмент: вынести область table.js в отдельный модуль-фабрику make<Имя>(T).
Запуск: py tools/split-module.py <файл-модуля> <ИмяФабрики> "<начало области>" "<начало следующей области>" "<комментарий>"
Имена стола, которые нужны области, находит линтер (no-undef); они идут через общий объект T (геттеры и сеттеры в table.js)."""
import re, subprocess, json, sys, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
mod, fac, start, end, note = sys.argv[1:6]
s = open('app/table.js', encoding='utf-8').read()
i, j = s.index(start), s.index(end)
region = s[i:j]
imps = {}
for m in re.finditer(r"import \{([^}]*)\} from '([^']+)';", s):
    for n in m.group(1).split(','):
        if n.strip(): imps[n.strip()] = m.group(2)
def lint(path):
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', path], capture_output=True, text=True, encoding='utf-8')
    return json.loads(r.stdout)[0]['messages']
names = [a or b for a, b in re.findall(r"^  (?:async )?function (\w+)|^  (?:const|let) (\w+)", region, re.M)]
names += re.findall(r"^    (\w+) = (?:async )?(?:\([^)]*\)|\w+) =>", region, re.M)  # продолжения объявлений через запятую (стрелочные функции)
lets = set(re.findall(r"^  let (\w+)", region, re.M))
names = list(dict.fromkeys(names))
body, used, tn = region, set(), set()
def write(ret):
    head = ''.join("import { %s } from '%s';\n" % (', '.join(sorted(n for n in used if imps[n] == m)), m) for m in dict.fromkeys(imps.values()) if any(imps[n] == m for n in used))
    open('app/' + mod, 'w', encoding='utf-8', newline='\n').write(head + "// " + note + "\n// Вынесено из table.js. T — доступ к состоянию и функциям стола.\nfunction " + fac + "(T) {\n" + body + "  return { " + ', '.join(ret) + " };\n}\nexport { " + fac + " };\n")
for it in range(8):
    write(names)
    U = sorted({re.search(r"'(.+?)'", m['message']).group(1) for m in lint('app/' + mod) if m['ruleId'] == 'no-undef'})
    if not U: break
    for n in U:
        if n in imps: used.add(n)
        elif n in ('api', 'window', 'document', 'console', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'Image', 'Path2D', 'navigator', 'localStorage', 'BroadcastChannel', 'FileReader', 'location', 'performance', 'getComputedStyle', 'ResizeObserver', 'Blob', 'URL', 'confirm', 'cancelAnimationFrame', 'setInterval', 'clearInterval'): raise SystemExit('глобальное имя вне списка линтера: ' + n)
        else:
            tn.add(n)
            body = re.sub(r"(?<![\w$])(?:(?<=\.\.\.)|(?<!\.))" + re.escape(n) + r"(?![\w$])(?!\s*:(?!:))", 'T.' + n, body)
sets = sorted(n for n in tn if re.search(r"\bT\." + re.escape(n) + r"\s*(?:[-+*/|&]?=(?!=)|\+\+|--)", body))
# table.js: область → вызов фабрики; имена в общий T
T0 = s.index('  const T = {'); T1 = s.index('\n  };\n', T0)
have = set(re.findall(r"get (\w+)\(\)", s[T0:T1])); haveset = set(re.findall(r"set (\w+)\(v\)", s[T0:T1]))
add = ''.join(f"    get {n}() {{\n      return {n};\n    }},\n" for n in sorted(tn - have)) + ''.join(f"    set {n}(v) {{\n      {n} = v;\n    }},\n" for n in sets if n not in haveset)
rest = s[:i] + "  const { @@ } = " + fac + "(T);\n" + s[j:]
T0 = rest.index('  const T = {'); T1 = rest.index('\n  };\n', T0)
rest = rest[:T1 + 1] + add + rest[T1 + 1:]
rest = rest.replace("import { makeAttack } from './attack.js';", "import { makeAttack } from './attack.js';\nimport { " + fac + " } from './" + mod + "';", 1)
open('app/table.js', 'w', encoding='utf-8', newline='\n').write(rest.replace('@@', ', '.join(names)))
ms = lint('app/table.js')
unused = {re.search(r"'(.+?)'", m['message']).group(1) for m in ms if m['ruleId'] == 'no-unused-vars'}
keep = [n for n in names if n not in unused]
bad = [n for n in keep if n in lets]
if bad: print('ВНИМАНИЕ: let из области используется снаружи:', bad)
open('app/table.js', 'w', encoding='utf-8', newline='\n').write(rest.replace('@@', ', '.join(keep)))
k = open('app/' + mod, encoding='utf-8').read(); r0 = k.rfind('  return { '); r1 = k.index('};\n', r0) + 3
open('app/' + mod, 'w', encoding='utf-8', newline='\n').write(k[:r0] + '  return { ' + ', '.join(keep) + ' };\n' + k[r1:])
h = open('app/index.html', encoding='utf-8').read()
if ('src="%s"' % mod) not in h:
    h = h.replace('<script type="module" src="table.js"></script>', '<script type="module" src="%s"></script>\n<script type="module" src="table.js"></script>' % mod); open('app/index.html', 'w', encoding='utf-8', newline='\n').write(h)
print(mod, 'строк', k.count('\n'), '| через T:', sorted(tn), '| запись:', sets, '| наружу:', keep)
