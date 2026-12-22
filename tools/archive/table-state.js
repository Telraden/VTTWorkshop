// Разовый инструмент: изменяемое состояние стола (сцена, выбор, вид, инструмент и т. д.) переносится из замыкания table.js
// в отдельный модуль app/table-state.js (объект TS). Ссылки находятся разбором областей видимости (eslint-scope), а не поиском по тексту:
// заменяются только обращения к переменным самого стола, одноименные локальные переменные и свойства не трогаются.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  escope = require('eslint-scope');
const APP = path.join(__dirname, '..', 'app');
const P = path.join(APP, 'table.js');
let src = fs.readFileSync(P, 'utf8');
const ast = espree.parse(src, { ecmaVersion: 2022, sourceType: 'module', range: true });
const sm = escope.analyze(ast, { ecmaVersion: 2022, sourceType: 'module' });
// замыкание стола: const Table = (() => { … })()
let fn = null;
(function find(n) {
  if (!n || typeof n.type !== 'string' || fn) return;
  if (n.type === 'VariableDeclarator' && n.id.name === 'Table') {
    fn = n.init.callee;
    return;
  }
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(find);
    else if (v && typeof v.type === 'string') find(v);
  }
})(ast);
const scope = sm.acquire(fn);
const CONSTS = ['imgs', 'chars', 'ui', 'FK'];
const decls = fn.body.body.filter(
  s => s.type === 'VariableDeclaration' && (s.kind === 'let' || s.declarations.some(d => CONSTS.includes(d.id.name)))
);
const state = [],
  edits = [];
for (const d of decls) {
  const keep = [];
  for (const v of d.declarations) {
    if (d.kind === 'let' || CONSTS.includes(v.id.name))
      state.push([v.id.name, v.init ? src.slice(v.init.range[0], v.init.range[1]) : 'undefined', d.kind]);
    else keep.push(src.slice(v.range[0], v.range[1]));
  }
  edits.push([d.range[0], d.range[1], keep.length ? `${d.kind} ${keep.join(',\n    ')};` : '']);
}
const names = new Set(state.map(s => s[0]));
// родитель узла — для сокращенной записи свойств { sc } → { sc: TS.sc }
const parent = new Map();
(function walk(n, p) {
  if (!n || typeof n.type !== 'string') return;
  parent.set(n, p);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, n));
    else if (v && typeof v.type === 'string') walk(v, n);
  }
})(ast, null);
let refs = 0;
for (const v of scope.variables) {
  if (!names.has(v.name)) continue;
  for (const r of v.references) {
    const id = r.identifier,
      p = parent.get(id);
    if (p && p.type === 'VariableDeclarator' && p.id === id) continue; // само объявление убирается целиком
    if (p && p.type === 'Property' && p.shorthand) edits.push([p.range[0], p.range[1], `${v.name}: TS.${v.name}`]);
    else edits.push([id.range[0], id.range[1], 'TS.' + v.name]);
    refs++;
  }
}
edits
  .sort((a, b) => b[0] - a[0])
  .forEach(([a, b, t]) => {
    src = src.slice(0, a) + t + src.slice(b);
  });
// геттеры и сеттеры состояния в объекте T больше не нужны
for (const n of names) {
  src = src.replace(new RegExp(`\\n    get ${n}\\(\\) \\{\\n      return TS\\.${n};\\n    \\},`, 'g'), '');
  src = src.replace(new RegExp(`\\n    set ${n}\\(v\\) \\{\\n      TS\\.${n} = v;\\n    \\},`, 'g'), '');
}
src = src.replace(
  "import { makeAttack } from './attack.js';",
  "import { TS } from './table-state.js';\nimport { makeAttack } from './attack.js';"
);
espree.parse(src, { ecmaVersion: 2022, sourceType: 'module' });
fs.writeFileSync(P, src);
fs.writeFileSync(
  path.join(APP, 'table-state.js'),
  '// Состояние стола: одна точка, откуда его читают и куда пишут table.js и его части (table-*.js, attack.js).\n' +
    '// Здесь только данные; функции стола живут в своих модулях.\nconst TS = {\n' +
    state.map(([n, init]) => `  ${n}: ${init},`).join('\n') +
    '\n};\nexport { TS };\n'
);
// части стола: T.<состояние> → TS.<состояние>, постоянные объекты берутся из TS
let mods = 0;
for (const f of fs.readdirSync(APP).filter(x => /^(table-(?!state)\w+|attack)\.js$/.test(x))) {
  const p = path.join(APP, f);
  let s = fs.readFileSync(p, 'utf8'),
    n = 0;
  for (const k of names) s = s.replace(new RegExp(`\\bT\\.${k}\\b`, 'g'), () => (n++, 'TS.' + k));
  s = s.replace(/const \{ ([\w, ]+) \} = T;/, (m, a) => (n++, `const { ${a} } = TS;`));
  if (!n) continue;
  s = "import { TS } from './table-state.js';\n" + s;
  espree.parse(s, { ecmaVersion: 2022, sourceType: 'module' });
  fs.writeFileSync(p, s);
  mods++;
}
const h = path.join(APP, 'index.html');
let html = fs.readFileSync(h, 'utf8');
if (!html.includes('table-state.js')) {
  html = html.replace(
    '<script type="module" src="combat.js"></script>',
    '<script type="module" src="combat.js"></script>\n<script type="module" src="table-state.js"></script>'
  );
  fs.writeFileSync(h, html);
}
console.log('переменных состояния:', state.length, '| ссылок в table.js:', refs, '| модулей поправлено:', mods);
