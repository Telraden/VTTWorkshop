// Список модулей интерфейса в app/index.html (аудит 4, п. 23): теги <script type="module"> пишет этот скрипт, а не человек.
// Порядок — по import (модуль идет после всех, кого он импортирует), при прочих равных — как было: устоявшийся порядок
// не меняется, новый модуль встает прямо перед первым, кто его импортирует (или после своих зависимостей, если его
// никто не импортирует; совсем независимый — перед app.js). Удаленные файлы из списка уходят.
// Ленивые модули (app/lazy.js, LAZY → f) и их части, которые импортируют только ленивые модули, в список не входят:
// они грузятся import() при первом вызове. plan().lazy — их порядок по import (для tools/deps.js).
// Обычные (не модульные) скрипты <script src="…"> без type="module" (theme-boot.js) и reg.js (только для import) не трогаются.
// Запуск: node tools/modules.js — переписать список; node tools/modules.js --check — проверка (код 1, если список устарел;
// ее зовет tools/deps.js, то есть npm run deps).
const fs = require('fs'),
  path = require('path'),
  espree = require('espree');
const APP = path.join(__dirname, '..', 'app'),
  HTML = path.join(APP, 'index.html'),
  CHECK = process.argv.includes('--check');
const SKIP = new Set(['reg.js']);

function plan() {
  const html = fs.readFileSync(HTML, 'utf8'),
    nl = html.includes('\r\n') ? '\r\n' : '\n',
    lines = html.split(nl),
    tag = /^(\s*)<script type="module" src="([^"]+\.js)"><\/script>\s*$/,
    idx = lines.map((l, i) => (tag.test(l) ? i : -1)).filter(i => i >= 0);
  if (!idx.length) throw new Error('в index.html нет тегов <script type="module">');
  // теги должны идти одним блоком: так их можно переписать целиком
  for (let k = 1; k < idx.length; k++)
    if (idx[k] !== idx[k - 1] + 1) throw new Error(`теги модулей в index.html не одним блоком (строка ${idx[k] + 1})`);
  const ind = tag.exec(lines[idx[0]])[1],
    cur = idx.map(i => tag.exec(lines[i])[2]);
  // обычные скрипты — не модули
  const classic = new Set([...html.matchAll(/<script src="([^"]+\.js)"><\/script>/g)].map(m => m[1]));
  const files = fs
    .readdirSync(APP)
    .filter(f => f.endsWith('.js') && !SKIP.has(f) && !classic.has(f))
    .sort();
  const deps = {};
  for (const f of files) {
    const ast = espree.parse(fs.readFileSync(path.join(APP, f), 'utf8'), { ecmaVersion: 2022, sourceType: 'module' });
    deps[f] = ast.body
      .filter(n => n.type === 'ImportDeclaration' || (n.type === 'ExportNamedDeclaration' && n.source) || n.type === 'ExportAllDeclaration')
      .map(n => n.source.value.replace(/^\.\//, ''))
      .filter(x => !SKIP.has(x) && files.includes(x));
  }
  // ленивые: записи LAZY в lazy.js и всё, что импортируют только ленивые модули
  const lazySrc = fs.existsSync(path.join(APP, 'lazy.js')) ? fs.readFileSync(path.join(APP, 'lazy.js'), 'utf8') : '';
  const lazyBlock = (lazySrc.match(/export const LAZY = \{[\s\S]*?\n\};/) || [''])[0];
  const lazy = new Set([...lazyBlock.matchAll(/'\.\/([\w.-]+\.js)'/g)].map(m => m[1]).filter(f => files.includes(f)));
  for (let grew = true; grew;) {
    grew = false;
    for (const f of files) {
      if (lazy.has(f)) continue;
      const by = files.filter(g => deps[g].includes(f));
      if (by.length && by.every(g => lazy.has(g))) (lazy.add(f), (grew = true));
    }
  }
  // приоритет: место в нынешнем списке; новому — перед первым, кто его импортирует, иначе после его зависимостей
  const pos = {};
  cur.forEach((f, i) => files.includes(f) && pos[f] === undefined && (pos[f] = i));
  const appAt = pos['app.js'] !== undefined ? pos['app.js'] : cur.length;
  for (const f of files) {
    if (pos[f] !== undefined) continue;
    const by = files.filter(g => deps[g].includes(f) && pos[g] !== undefined).map(g => pos[g]),
      on = deps[f].filter(g => pos[g] !== undefined).map(g => pos[g]);
    pos[f] = by.length ? Math.min(...by) - 0.5 : on.length ? Math.max(...on) + 0.5 : appAt - 0.5;
  }
  // топологическая сортировка с выбором самого раннего по приоритету среди готовых
  const left = new Set(files),
    all = [];
  while (left.size) {
    const ready = [...left].filter(f => deps[f].every(d => !left.has(d)));
    if (!ready.length) throw new Error('цикл в import: ' + [...left].join(', '));
    ready.sort((a, b) => pos[a] - pos[b] || a.localeCompare(b));
    all.push(ready[0]);
    left.delete(ready[0]);
  }
  const out = all.filter(f => !lazy.has(f)),
    lazyOrder = all.filter(f => lazy.has(f));
  const block = out.map(f => `${ind}<script type="module" src="${f}"></script>`);
  const next = [...lines.slice(0, idx[0]), ...block, ...lines.slice(idx[idx.length - 1] + 1)].join(nl);
  const added = out.filter(f => !cur.includes(f)),
    gone = cur.filter(f => !out.includes(f)),
    moved = out.filter(
      (f, i) => cur.includes(f) && cur.filter(g => out.includes(g)).indexOf(f) !== out.filter(g => cur.includes(g)).indexOf(f) && i >= 0
    );
  return { html, next, out, added, gone, moved, lazy: lazyOrder };
}

if (require.main === module) {
  const P = plan();
  if (P.next === P.html) {
    console.log(`модули: OK, ${P.out.length} в index.html`);
  } else if (CHECK) {
    console.log(
      'модули: список в index.html устарел — запустите node tools/modules.js' +
        (P.added.length ? `\n  новые: ${P.added.join(', ')}` : '') +
        (P.gone.length ? `\n  нет файла: ${P.gone.join(', ')}` : '') +
        (P.moved.length ? `\n  не на месте: ${P.moved.slice(0, 12).join(', ')}` : '')
    );
    process.exitCode = 1;
  } else {
    fs.writeFileSync(HTML, P.next);
    console.log(
      `модули: index.html переписан, ${P.out.length}` +
        (P.added.length ? `; новые: ${P.added.join(', ')}` : '') +
        (P.gone.length ? `; убраны: ${P.gone.join(', ')}` : '')
    );
  }
}
module.exports = { plan };
