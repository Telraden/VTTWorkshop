#!/usr/bin/env node
// Разовый инструмент: вынести верхние строки ES-модуля (то, что стоит вне замыкания: «Объект.метод = …», константы)
// в отдельную часть. Запуск: node tools/split-tail.js <модуль.js> <откуда-куда>[,<откуда-куда>…] <новый.js> "<комментарий>"
// Имена, которых части не хватает: импорт исходного модуля — такой же импорт; объявленное в исходном модуле на верхнем
// уровне — import { имя } from исходного (имя должно быть в его export); остальное — глобальное. Если оставшийся
// код исходного модуля берет имя, объявленное в вынесенном, — отказ (значит, резать здесь нельзя).
// Часть подключает фасад (см. ARCHITECTURE.md, «Части больших модулей»): import './новый.js' — сам он не добавляет.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  scopeMan = require('eslint-scope');
const [file, spans0, mod, note] = process.argv.slice(2);
const APP = path.join(__dirname, '..', 'app'),
  src = fs.readFileSync(path.join(APP, file), 'utf8'),
  L = src.split('\n');
const spans = spans0.split(',').map(s => s.split('-').map(Number));
const inCut = i => spans.some(([a, b]) => i + 1 >= a && i + 1 <= b);
const cut = L.filter((_, i) => inCut(i)).join('\n'),
  rest = L.filter((_, i) => !inCut(i)).join('\n');
const opt = { ecmaVersion: 2022, sourceType: 'module', range: true };
const parse = t => {
  const a = espree.parse(t, opt);
  return { a, s: scopeMan.analyze(a, { ecmaVersion: 2022, sourceType: 'module' }) };
};
const O = parse(src),
  imps = {},
  top = new Set();
O.a.body
  .filter(n => n.type === 'ImportDeclaration')
  .forEach(n =>
    n.specifiers.forEach(
      s => (imps[s.local.name] = { from: n.source.value, ns: s.type === 'ImportNamespaceSpecifier', name: s.imported && s.imported.name })
    )
  );
const modScope = O.s.scopes.find(x => x.type === 'module');
modScope.variables.forEach(v => !imps[v.name] && top.add(v.name));
const exported = new Set();
O.a.body.filter(n => n.type === 'ExportNamedDeclaration').forEach(n => (n.specifiers || []).forEach(s => exported.add(s.local.name)));
const C = parse(cut),
  cMod = C.s.scopes.find(x => x.type === 'module'),
  own = new Set(cMod.variables.map(v => v.name));
const free = new Set(C.s.globalScope.through.map(r => r.identifier.name).concat(cMod.through.map(r => r.identifier.name)));
// оставшийся код не должен брать вынесенное
const R = parse(rest),
  rMod = R.s.scopes.find(x => x.type === 'module'),
  lost = [...new Set(rMod.through.map(r => r.identifier.name))].filter(n => own.has(n));
if (lost.length) throw new Error('оставшийся код берет вынесенное: ' + lost.join(', '));
const by = {},
  nsImp = [];
for (const n of free) {
  if (imps[n]) {
    if (imps[n].ns) nsImp.push(`import * as ${n} from '${imps[n].from}';`);
    else (by[imps[n].from] = by[imps[n].from] || []).push(imps[n].name === n ? n : `${imps[n].name} as ${n}`);
  } else if (top.has(n)) {
    if (!exported.has(n)) throw new Error(`имя ${n} не экспортируется из ${file}`);
    (by['./' + file] = by['./' + file] || []).push(n);
  }
}
const head =
  Object.entries(by)
    .map(([f, v]) => `import { ${v.sort().join(', ')} } from '${f}';`)
    .concat(nsImp)
    .join('\n') + `\n// ${note}\n// VTT Workshop © Sardor Isakhodjaev. Вынесено из ${file} (tools/split-tail.js).\n`;
fs.writeFileSync(path.join(APP, mod), head + cut.replace(/^\n+/, '') + '\n');
fs.writeFileSync(path.join(APP, file), rest.replace(/\n{3,}/g, '\n\n'));
// неиспользуемые теперь импорты исходного модуля
const R2 = parse(fs.readFileSync(path.join(APP, file), 'utf8')),
  unused = R2.s.scopes
    .find(x => x.type === 'module')
    .variables.filter(v => imps[v.name] && v.references.length === 0)
    .map(v => v.name);
console.log(
  `${mod}: строк ${cut.split('\n').length}; импорт: ${Object.values(by).flat().concat(nsImp).join(', ')}` +
    (unused.length ? `; в ${file} больше не нужны: ${unused.join(', ')}` : '')
);
