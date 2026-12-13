#!/usr/bin/env node
// Разовый инструмент: вынести диапазон строк изнутри большой функции модуля CommonJS (главный процесс: main.js, net-main.js)
// в модуль-фабрику make<Имя>(X) — то же, что tools/split-inner.js для ES-модулей app/.
// Запуск: node tools/split-inner-cjs.js <модуль.js> <перваяСтрока> <последняяСтрока> <новый-модуль.js> <ИмяФабрики> "<комментарий>"
// Что делает:
//  — вырезает строки (объявления функций и констант) и кладет их в фабрику;
//  — имена, которых вырезанному не хватает, делит на три вида: импорт исходного модуля → такой же импорт; имя, объявленное
//    в исходном модуле (переменные замыкания) → обращение X.имя (разбор областей видимости, а не поиск по тексту);
//    остальное — глобальное (document, api) — остается как есть;
//  — в исходном модуле на месте вырезанного создает объект X с геттерами (и сеттерами для присваиваемых имен) и берет
//    из фабрики объявленные в ней имена, которые нужны остальному коду.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  scopeMan = require('eslint-scope'),
  { spawnSync } = require('child_process');
const [file, a0, b0, mod, fac, note] = process.argv.slice(2);
const P = path.join(__dirname, '..', file),
  src = fs.readFileSync(P, 'utf8'),
  L = src.split('\n'),
  a = Number(a0) - 1,
  b = Number(b0);
const opt = { ecmaVersion: 2022, sourceType: 'script', range: true };
const cut = L.slice(a, b),
  ind = cut[0].match(/^\s*/)[0].length,
  body = cut.map(l => (l.startsWith(' '.repeat(ind)) ? l.slice(ind) : l)).join('\n');
// имена исходного модуля: импорты и все объявленные где-либо переменные
const astO = espree.parse(src, opt),
  smO = scopeMan.analyze(astO, { ecmaVersion: 2022, sourceType: 'script' }),
  imps = {},
  declared = new Set();
// require верхнего уровня: const x = require('…') и const { a, b } = require('…') — повторяются в новом модуле
astO.body
  .filter(n => n.type === 'VariableDeclaration')
  .forEach(n =>
    n.declarations.forEach(d => {
      const r = d.init;
      if (!r || r.type !== 'CallExpression' || r.callee.name !== 'require') return;
      const from = r.arguments[0].value;
      if (d.id.type === 'Identifier') imps[d.id.name] = [from, ''];
      else if (d.id.type === 'ObjectPattern') d.id.properties.forEach(p => (imps[p.value.name] = [from, p.key.name]));
    })
  );
smO.scopes.forEach(sc => sc.variables.forEach(v => declared.add(v.name)));
// свободные имена вырезанного
const wrap = 'function __f(X) {\n' + body + '\n}',
  astW = espree.parse(wrap, opt),
  smW = scopeMan.analyze(astW, { ecmaVersion: 2022, sourceType: 'script' }),
  thru = smW.globalScope.through,
  own =
    smW.scopes[1] && smW.acquire(astW.body[0])
      ? smW
          .acquire(astW.body[0])
          .variables.map(v => v.name)
          .filter(n => n !== 'X' && n !== 'arguments')
      : [];
// свое имя X внутри вырезанного (const X, параметр, разбор [g, X]) закрыло бы доступ к переменным модуля: X.имя
// попало бы в локальную X (так сломался блок «Навыки», 13.12.2026) — такие куски не режем
{
  const own = smW.scopes.flatMap(sc => sc.variables.filter(v => v.name === 'X').flatMap(v => v.defs.map(d => d.type)));
  if (own.filter(t => t !== 'Parameter').length || own.length > 1)
    throw new Error('в вырезанном куске есть своя переменная X — переименуй ее перед резкой');
}
const useImp = new Set(),
  viaX = new Set(),
  writes = new Set(),
  edits = [];
// сокращенные свойства { имя } нужно развернуть в { имя: X.имя }
const short = new Set();
(function walk(n) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) return n.forEach(walk);
  if (n.type === 'Property' && n.shorthand && n.value.type === 'Identifier') short.add(n.value.range[0]);
  for (const k in n) if (k !== 'range') walk(n[k]);
})(astW);
for (const r of thru) {
  const n = r.identifier.name;
  if (imps[n]) useImp.add(n);
  else if (declared.has(n)) {
    viaX.add(n);
    if (r.isWrite()) writes.add(n);
    edits.push([r.identifier.range[0], r.identifier.range[1], short.has(r.identifier.range[0]) ? `${n}: X.${n}` : `X.${n}`]);
  }
}
let out = wrap;
edits.sort((p, q) => q[0] - p[0]).forEach(([s, e, t]) => (out = out.slice(0, s) + t + out.slice(e)));
out = out.slice('function __f(X) {\n'.length, -2);
// что из объявленного в фабрике нужно остальному коду
const rest = L.slice(0, a).concat(L.slice(b)).join('\n'),
  need = own.filter(n => new RegExp('(?<![\\w$.])' + n.replace(/\$/g, '\\$') + '(?![\\w$])').test(rest));
const by = {};
useImp.forEach(n => {
  const [f, k] = imps[n];
  if (!k) by['=' + n] = f;
  else (by[f] = by[f] || []).push(k === n ? n : `${k}: ${n}`);
});
const head =
  Object.entries(by)
    .map(([f, v]) => (f[0] === '=' ? `const ${f.slice(1)} = require('${v}');\n` : `const { ${v.sort().join(', ')} } = require('${f}');\n`))
    .join('') +
  `// ${note}\n// VTT Workshop © Sardor Isakhodjaev. Вынесено из ${file} (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.\n`;
fs.writeFileSync(
  path.join(__dirname, '..', mod),
  head +
    `function make${fac}(X) {\n` +
    out
      .split('\n')
      .map(l => (l ? '  ' + l : l))
      .join('\n') +
    `\n  return { ${need.join(', ')} };\n}\nmodule.exports = { make${fac} };\n`
);
const sp = ' '.repeat(ind),
  xn = '$' + fac,
  acc = [...viaX]
    .sort()
    .map(
      n =>
        `${sp}  get ${n}() {\n${sp}    return ${n};\n${sp}  },` +
        (writes.has(n) ? `\n${sp}  set ${n}(v) {\n${sp}    ${n} = v;\n${sp}  },` : '')
    )
    .join('\n');
const repl = [
  `${sp}// ${note} — в ${mod}`,
  `${sp}const ${xn} = {`,
  acc,
  `${sp}};`,
  need.length ? `${sp}const { ${need.join(', ')} } = make${fac}(${xn});` : `${sp}make${fac}(${xn});`,
];
let res = L.slice(0, a).concat(repl, L.slice(b)).join('\n');
// require фабрики — после последнего require верхнего уровня (по разбору исходного модуля; строки до вырезанного не сдвигаются)
const lastReq = astO.body
    .filter(
      n =>
        n.type === 'VariableDeclaration' &&
        n.declarations.some(d => d.init && d.init.type === 'CallExpression' && d.init.callee.name === 'require')
    )
    .pop(),
  le = res.indexOf('\n', lastReq.range[1]);
res = res.slice(0, le) + `\nconst { make${fac} } = require('./${mod.replace(/\.js$/, '')}');` + res.slice(le);
fs.writeFileSync(P, res);
console.log(
  mod,
  'строк',
  cut.length,
  '| через X:',
  [...viaX].sort().join(', '),
  '| присваиваются:',
  [...writes].join(', ') || '—',
  '| импорт:',
  [...useImp].sort().join(', '),
  '| наружу:',
  need.join(', ')
);
