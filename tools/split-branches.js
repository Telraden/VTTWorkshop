#!/usr/bin/env node
// НЕ ИСПОЛЬЗОВАТЬ для новых правок (аудит 8, В1, 22.12.2026): нумерованные части без смысла в имени заменены таблицей правил
// app/click-table.js (стол, лист GURPS) и таблицей видов сообщений (net-msg.js). Длинный обработчик делить так же: правило на ключ.
// Разовый инструмент: разрезать длинный обработчик-цепочку («if (b.dataset.x) { …; return }» подряд) на части.
// Запуск: node tools/split-branches.js <модуль.js> <функция> <строк в части, по умолчанию 220> [--dry]
// Верхние операторы тела функции идут подряд в части-функции <функция>_1, <функция>_2… рядом с ней (в той же внешней
// функции), на их месте — вызов: { const r = часть(аргументы, местные); if (r !== NEXT) return r; }.
// Что переносится: ветка «if (условие) тело», тело которой всегда кончается return или throw, а в условии нет await
// (если в теле есть await — тело становится async-стрелкой и сразу вызывается: часть до первого await идет без
// задержки, как раньше); любой другой оператор без await и без своих объявлений. Объявления (const, function) и
// операторы с await вне таких веток остаются на месте и разрывают части. Местные переменные функции и ее параметры
// часть получает аргументами; если перенесенный код им присваивает — оператор остается на месте.
// Часть возвращает NEXT, если ни одна ветка не сработала, — значит, обработчик идет дальше, как раньше.
// Потом части можно вынести в другой модуль: node tools/split-inner.js (диапазон строк частей).
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  scopeMan = require('eslint-scope');
const [file, fname, per0] = process.argv.slice(2),
  DRY = process.argv.includes('--dry'),
  PER = Number(per0) > 0 ? Number(per0) : 220;
const P = fs.existsSync(path.join(__dirname, '..', file)) ? path.join(__dirname, '..', file) : path.join(__dirname, '..', 'app', file),
  src = fs.readFileSync(P, 'utf8');
const opt = { ecmaVersion: 2022, sourceType: 'module', range: true, loc: true };
const ast = espree.parse(src, opt),
  sm = scopeMan.analyze(ast, { ecmaVersion: 2022, sourceType: 'module' });
let fn = null;
(function walk(n) {
  if (!n || typeof n.type !== 'string' || fn) return;
  if (n.type === 'FunctionDeclaration' && n.id && n.id.name === fname) return void (fn = n);
  if (n.type === 'VariableDeclarator' && n.id.name === fname && n.init && /Function/.test(n.init.type)) return void (fn = n.init);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v.type === 'string' && k !== 'parent') walk(v);
  }
})(ast);
if (!fn) throw new Error('нет функции ' + fname);
const fsc = sm.acquire(fn),
  locals = new Set(fsc.variables.map(v => v.name).filter(n => n !== 'arguments'));
// есть ли await вне вложенных функций
const hasAwait = n => {
  let f = false;
  (function w(x, top) {
    if (!x || typeof x.type !== 'string' || f) return;
    if (!top && /Function/.test(x.type)) return;
    if (x.type === 'AwaitExpression' || (x.type === 'ForOfStatement' && x.await)) return void (f = true);
    for (const k in x) {
      const v = x[k];
      if (Array.isArray(v)) v.forEach(c => w(c));
      else if (v && typeof v.type === 'string') w(v);
    }
  })(n, true);
  return f;
};
const term = s =>
  !!s &&
  (s.type === 'ReturnStatement' ||
    s.type === 'ThrowStatement' ||
    (s.type === 'BlockStatement' && term(s.body[s.body.length - 1])) ||
    (s.type === 'IfStatement' && !!s.alternate && term(s.consequent) && term(s.alternate)));
// какие местные имена оператор читает и пишет (через разбор областей видимости функции)
const refsOf = s => {
  const rd = new Set(),
    wr = new Set();
  for (const sc of sm.scopes) {
    let b = sc.block;
    if (b.range[0] < s.range[0] || b.range[1] > s.range[1]) {
      if (sc !== fsc && !(sc.type === 'block' && sc.upper === fsc && b === fn.body)) continue;
    }
    for (const r of sc.references) {
      const id = r.identifier;
      if (id.range[0] < s.range[0] || id.range[1] > s.range[1]) continue;
      if (!r.resolved || r.resolved.scope !== fsc) continue;
      rd.add(id.name);
      if (r.isWrite()) wr.add(id.name);
    }
  }
  return { rd, wr };
};
const body = fn.body.body,
  kind = s => {
    if (s.type === 'IfStatement' && !s.alternate && term(s.consequent) && !hasAwait(s.test)) return 'br';
    if (/Declaration/.test(s.type)) return '';
    if (hasAwait(s)) return '';
    return 'st';
  };
const info = body.map(s => {
  const k = kind(s),
    r = k ? refsOf(s) : null;
  return { s, k: r && r.wr.size ? '' : k, rd: r ? r.rd : new Set() };
});
// части: подряд идущие переносимые операторы, не длиннее PER строк
const parts = [];
let cur = null;
for (const x of info) {
  const n = x.s.loc.end.line - x.s.loc.start.line + 1;
  if (!x.k) {
    cur = null;
    continue;
  }
  if (!cur || cur.lines + n > PER) parts.push((cur = { list: [], lines: 0 }));
  cur.list.push(x);
  cur.lines += n;
}
const big = parts.filter(p => p.lines >= 40);
if (!big.length) throw new Error('нечего резать');
const ind = src.slice(src.lastIndexOf('\n', fn.range[0]) + 1).match(/^ */)[0],
  params = fn.params.map(p => src.slice(p.range[0], p.range[1]));
if (fn.params.some(p => p.type !== 'Identifier')) throw new Error('параметры функции — только простые имена');
// текст оператора: с комментариями над ним (от конца предыдущего оператора)
const prevEnd = s => {
  const i = body.indexOf(s);
  return i ? body[i - 1].range[1] : fn.body.range[0] + 1;
};
const textOf = x => {
  let t = src.slice(prevEnd(x.s), x.s.range[1]);
  if (x.k === 'br' && hasAwait(x.s.consequent)) {
    const c = x.s.consequent,
      a = c.range[0] - prevEnd(x.s),
      e = c.range[1] - prevEnd(x.s),
      inner = c.type === 'BlockStatement' ? t.slice(a, e) : '{ ' + t.slice(a, e) + ' }';
    t = t.slice(0, a) + 'return (async () => ' + inner + ')();' + t.slice(e);
  }
  return t;
};
const edits = [],
  funcs = [];
big.forEach((p, i) => {
  const name = `${fname}_${i + 1}`,
    used = [...new Set(p.list.flatMap(x => [...x.rd]))].filter(n => locals.has(n) && !params.includes(n)).sort(),
    args = [...params, ...used],
    async = false,
    first = p.list[0].s,
    last = p.list[p.list.length - 1].s;
  const inner = p.list.map(textOf).join('');
  funcs.push(
    `${ind}// часть обработчика ${fname} (tools/split-branches.js): NEXT — ни одна ветка не сработала\n` +
      `${ind}${async ? 'async ' : ''}function ${name}(${args.join(', ')}) {${inner.replace(/^\n?/, '\n')}\n${ind}  return NEXT;\n${ind}}\n`
  );
  edits.push([
    prevEnd(first),
    last.range[1],
    `\n${ind}  {\n${ind}    const r = ${name}(${args.join(', ')});\n${ind}    if (r !== NEXT) return r;\n${ind}  }`,
  ]);
  console.log(`${name}: строк ${p.lines}, операторов ${p.list.length}, местные: ${used.join(', ') || '—'}`);
});
if (DRY) process.exit(0);
// части — сразу после функции, NEXT — перед ней (правки с конца, чтобы места не съезжали)
const fLine = src.lastIndexOf('\n', fn.range[0]) + 1;
const fAfter = fn.range[1] + (src[fn.range[1]] === ';' ? 1 : 0);
edits.push([fAfter, fAfter, '\n' + funcs.join('').replace(/\n$/, '')]);
edits.push([fLine, fLine, `${ind}const NEXT = {}; // знак «обработчик идет дальше» для частей ${fname}_N\n`]);
let out = src;
edits.sort((a, b) => b[0] - a[0]).forEach(([s, e, t]) => (out = out.slice(0, s) + t + out.slice(e)));
fs.writeFileSync(P, out);
