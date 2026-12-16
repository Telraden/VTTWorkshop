// Зависимости модулей интерфейса (ES-модули).
// Проверяет: 1) import идет только в модули, подключенные раньше (значит, циклов нет и порядок <script> верен);
//            2) каждое имя, взятое через реестр G$ (обратная ссылка на более поздний модуль), кем-то объявлено;
//            3) таблица «кто от кого зависит» в ARCHITECTURE.md актуальна.
// Список модулей в index.html пишет tools/modules.js (здесь — проверка, что он не устарел).
// Запуск: node tools/deps.js — проверка (код 1 при расхождении); node tools/deps.js --write — обновить таблицу.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree');
const ROOT = path.join(__dirname, '..'),
  APP = path.join(ROOT, 'app'),
  WRITE = process.argv.includes('--write');
// модули запуска (index.html), за ними — ленивые (app/lazy.js, грузятся import() при первом вызове): ленивый модуль
// может импортировать модули запуска, а модуль запуска ленивый — нет (иначе тот грузится при запуске)
const startup = [
  ...fs.readFileSync(path.join(APP, 'index.html'), 'utf8').matchAll(/<script type="module" src="([^"]+\.js)"><\/script>/g),
].map(m => m[1]);
const LAZY_ORDER = require('./modules.js').plan().lazy;
const order = [...startup, ...LAZY_ORDER];
const walk = (n, f) => {
  if (!n || typeof n.type !== 'string') return;
  f(n);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, f));
    else if (v && typeof v.type === 'string') walk(v, f);
  }
};
const info = {},
  reg = {};
let bad = 0;
// список тегов в index.html пишет tools/modules.js (аудит 4, п. 23): здесь — что он не устарел
{
  const M = require('./modules.js').plan();
  if (M.next !== M.html) {
    console.log(
      'модули: список в index.html устарел — node tools/modules.js' + (M.added.length ? ' (новые: ' + M.added.join(', ') + ')' : '')
    );
    bad++;
  }
}
for (const f of order) {
  const ast = espree.parse(fs.readFileSync(path.join(APP, f), 'utf8'), { ecmaVersion: 2022, sourceType: 'module' }),
    imports = [],
    uses = new Set();
  walk(ast, n => {
    if (n.type === 'ImportDeclaration') imports.push(n.source.value.replace('./', ''));
    if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'G$') uses.add(n.property.name);
    // объявление своих имен: Object.defineProperties(G$, { … }) и присваивание G$.X = …
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'MemberExpression' &&
      n.callee.property.name === 'defineProperties' &&
      n.arguments[0] &&
      n.arguments[0].name === 'G$'
    )
      n.arguments[1].properties.forEach(p => {
        reg[p.key.name] = reg[p.key.name] || f;
      });
    // короткая запись: reg({ имя: () => имя, … })
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'Identifier' &&
      n.callee.name === 'reg' &&
      n.arguments[0] &&
      n.arguments[0].type === 'ObjectExpression'
    )
      n.arguments[0].properties.forEach(p => {
        const k = p.key.name || p.key.value;
        reg[k] = reg[k] || f;
      });
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && n.left.object.name === 'G$' && !n.left.computed)
      reg[n.left.property.name] = reg[n.left.property.name] || f;
  });
  info[f] = { imports: imports.filter(x => x !== 'reg.js'), uses };
}
const table = [];
for (const f of order) {
  const I = info[f],
    i = order.indexOf(f),
    back = new Set();
  for (const m of I.imports)
    if (order.indexOf(m) < 0 || order.indexOf(m) >= i) {
      bad++;
      console.log(
        LAZY_ORDER.includes(m) && !LAZY_ORDER.includes(f)
          ? `ЛЕНИВЫЙ: ${f} (модуль запуска) импортирует ленивый ${m} — нужно await need(…) из lazy.js`
          : `ПОРЯДОК: ${f} импортирует ${m}, который подключен не раньше него`
      );
    }
  for (const n of I.uses) {
    if (!reg[n]) {
      bad++;
      console.log(`НЕИЗВЕСТНОЕ ИМЯ: ${f} берет G$.${n}, но его никто не объявляет`);
    } else if (reg[n] !== f) back.add(reg[n]);
  }
  const fmt = L =>
    [...L]
      .sort((a, b) => order.indexOf(a) - order.indexOf(b))
      .map(m => '`' + m + '`')
      .join(', ') || '—';
  table.push(`| \`${f}\` | ${fmt(I.imports)} | ${fmt(back)} |`);
}
const A = path.join(ROOT, 'ARCHITECTURE.md'),
  md = fs.readFileSync(A, 'utf8'),
  block = `<!-- deps:start -->\n| Модуль | Импортирует (подключены раньше) | Через реестр G$ (обратные ссылки) |\n| --- | --- | --- |\n${table.join('\n')}\n<!-- deps:end -->`;
if (/<!-- deps:start -->[\s\S]*<!-- deps:end -->/.test(md)) {
  const nx = md.replace(/<!-- deps:start -->[\s\S]*<!-- deps:end -->/, () => block);
  if (nx !== md) {
    if (WRITE) fs.writeFileSync(A, nx);
    else {
      bad++;
      console.log('УСТАРЕЛО: таблица зависимостей в ARCHITECTURE.md (node tools/deps.js --write)');
    }
  }
}
console.log(
  bad ? `deps: расхождений ${bad}` : `deps: OK, модулей ${order.length} (при запуске ${startup.length}, ленивых ${LAZY_ORDER.length})`
);
process.exit(bad ? 1 : 0);
