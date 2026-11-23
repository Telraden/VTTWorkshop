#!/usr/bin/env python3
"""Убрать из модулей импорты, которые линтер считает неиспользуемыми. Запуск: py tools/unused-imports.py app/a.js app/b.js …"""
import re, subprocess, json, sys, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
for f in sys.argv[1:]:
    r = subprocess.run(['npx.cmd' if os.name == 'nt' else 'npx', 'eslint', '-c', 'tools/tests/eslintrc.json', '--no-eslintrc', '-f', 'json', f], capture_output=True, text=True, encoding='utf-8')
    U = [re.search(r"'(.+?)'", m['message']).group(1) for m in json.loads(r.stdout)[0]['messages'] if m['ruleId'] == 'no-unused-vars' and m['line'] < 40]
    if not U: continue
    s = open(f, encoding='utf-8').read()
    def fix(m):
        ns = [n.strip() for n in m.group(1).split(',') if n.strip()]
        kp = [n for n in ns if n not in U]
        if len(kp) == len(ns): return m.group(0)
        return "import { %s } from '%s';" % (', '.join(kp), m.group(2)) if kp else ''
    open(f, 'w', encoding='utf-8', newline='\n').write(re.sub(r"import \{([^}]*)\} from '([^']+)';", fix, s, flags=re.S))
    print(f, 'убрано:', U)
