// Разовый перевод модулей интерфейса с глобальных скриптов на ES-модули. Запуск: node tools/esm.js (уже выполнен; оставлен как запись о том, как сделан перевод).
// Правило: имя из модуля, подключенного раньше, — обычный import; имя из модуля, подключенного позже (обратная ссылка, нужна только во время работы),
// и запись в чужую переменную — через общий реестр G$ (app/reg.js), куда каждый модуль кладет свои имена геттерами.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  escope = require('eslint-scope'),
  globals = require('globals');
const APP = path.join(__dirname, '..', 'app'),
  html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const order = [...html.matchAll(/<script src="([^"]+\.js)"><\/script>/g)].map(m => m[1]);
const BROWSER = new Set([...Object.keys(globals.browser), ...Object.keys(globals.es2021), 'api']);
const F = {};
const setParent = (n, p) => {
  if (!n || typeof n.type !== 'string') return;
  n.parent = p;
  for (const k in n) {
    if (k === 'parent') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => setParent(c, n));
    else if (v && typeof v.type === 'string') setParent(v, n);
  }
};
const walk = (n, f) => {
  if (!n || typeof n.type !== 'string') return;
  f(n);
  for (const k in n) {
    if (k === 'parent') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, f));
    else if (v && typeof v.type === 'string') walk(v, f);
  }
};
for (const f of order) {
  const src = fs.readFileSync(path.join(APP, f), 'utf8').replace(/^\/\* global [^*]*\*\/\n/m, '');
  const ast = espree.parse(src, { ecmaVersion: 2022, range: true }),
    sm = escope.analyze(ast, { ecmaVersion: 2022, sourceType: 'script' }),
    g = sm.globalScope;
  setParent(ast, null);
  const decl = new Map();
  g.variables.forEach(v => {
    const d = v.defs[0];
    decl.set(v.name, d.type === 'Variable' ? d.parent.kind : d.type === 'FunctionName' ? 'function' : 'class');
  });
  const win = [],
    implicit = new Set();
  walk(ast, n => {
    if (
      n.type === 'MemberExpression' &&
      !n.computed &&
      n.object.type === 'Identifier' &&
      n.object.name === 'window' &&
      n.property.type === 'Identifier'
    )
      win.push(n);
  });
  g.through.forEach(r => {
    if (r.isWrite()) implicit.add(r.identifier.name);
  });
  F[f] = { src, ast, g, decl, win, implicit };
}
const owner = {},
  kind = {};
for (const f of order)
  for (const [n, k] of F[f].decl)
    if (!(n in owner)) {
      owner[n] = f;
      kind[n] = k;
    }
// имена без объявления: создаются присваиванием (X = … или window.X = …)
const loose = new Set();
for (const f of order) {
  for (const n of F[f].implicit) if (!(n in owner) && !BROWSER.has(n)) loose.add(n);
  for (const m of F[f].win) {
    const n = m.property.name,
      p = m.parent;
    if (p.type === 'AssignmentExpression' && p.left === m && !(n in owner) && !BROWSER.has(n)) loose.add(n);
  }
}
// чтение window.X, где X — имя, которого нет ни в приложении, ни в браузере: тоже через реестр (проверка «есть ли такое»)
const setter = new Set(),
  imported = {};
let problems = 0;
const plan = {};
for (const f of order) {
  const I = F[f],
    edits = [],
    imps = {},
    oi = order.indexOf(f);
  const refEdit = (node, name, write, isMember) => {
    const own = owner[name],
      shorthand = !isMember && node.parent && node.parent.type === 'Property' && node.parent.shorthand && node.parent.value === node;
    const put = t => edits.push([node.range[0], node.range[1], shorthand ? `${name}: ${t}` : t]);
    if (loose.has(name)) return put('G$.' + name);
    if (!own) return isMember && !BROWSER.has(name) ? put('G$.' + name) : null;
    if (own === f) {
      if (isMember) put(name);
      return;
    }
    if (write) {
      setter.add(name);
      if (kind[name] === 'const' || kind[name] === 'class') {
        problems++;
        console.log(`ЗАПИСЬ В CONST: ${f} пишет в ${name} из ${own}`);
      }
      return put('G$.' + name);
    }
    if (order.indexOf(own) < oi) {
      (imps[own] = imps[own] || new Set()).add(name);
      (imported[own] = imported[own] || new Set()).add(name);
      if (isMember) put(name);
      return;
    }
    put('G$.' + name);
  };
  const seen = new Set();
  for (const m of I.win) {
    const n = m.property.name;
    if (BROWSER.has(n) && !(n in owner) && !loose.has(n)) continue;
    const p = m.parent;
    refEdit(m, n, (p.type === 'AssignmentExpression' && p.left === m) || p.type === 'UpdateExpression', true);
    seen.add(m.object);
  }
  I.g.through.forEach(r => {
    const id = r.identifier,
      n = id.name;
    if (I.decl.has(n) || seen.has(id)) return;
    if (id.parent && id.parent.type === 'MemberExpression' && id.parent.object === id && n === 'window') return;
    refEdit(id, n, r.isWrite(), false);
  });
  plan[f] = { edits, imps };
}
if (problems) process.exit(1);
for (const f of order) {
  const I = F[f],
    { edits, imps } = plan[f];
  let s = I.src;
  const uniq = new Map();
  edits.forEach(e => uniq.set(e[0] + ':' + e[1], e));
  [...uniq.values()]
    .sort((a, b) => b[0] - a[0])
    .forEach(([a, b, t]) => {
      s = s.slice(0, a) + t + s.slice(b);
    });
  const names = [...I.decl.keys()],
    exp = [...(imported[f] || [])].sort();
  const reg = names
    .map(
      n =>
        `  ${n}: { get: () => { try { return ${n}; } catch (e) { return undefined; } }${['let', 'var', 'function'].includes(I.decl.get(n)) ? `, set: v => { ${n} = v; }` : ''}, configurable: true, enumerable: true },`
    )
    .join('\n');
  const head =
    `import { G$ } from './reg.js';\n` +
    Object.entries(imps)
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([m, set]) => `import { ${[...set].sort().join(', ')} } from './${m}';\n`)
      .join('') +
    (names.length ? `// свои имена для обратных ссылок из модулей, подключенных раньше\nObject.defineProperties(G$, {\n${reg}\n});\n` : '');
  fs.writeFileSync(path.join(APP, f), head + s + (exp.length ? `\nexport { ${exp.join(', ')} };\n` : ''));
}
fs.writeFileSync(
  path.join(APP, 'reg.js'),
  `// Общий реестр имен модулей. Нужен для обратных ссылок: модуль, подключенный раньше, обращается к более позднему только во время работы — через G$.\n// Прямые зависимости (на модули, подключенные раньше) идут обычным import.\nexport const G$ = {};\n`
);
fs.writeFileSync(
  path.join(APP, 'index.html'),
  html.replace(/<script src="([^"]+\.js)"><\/script>/g, '<script type="module" src="$1"></script>')
);
console.log('готово: модулей', order.length, '| имен без объявления:', [...loose].join(', '), '| с записью извне:', [...setter].join(', '));
