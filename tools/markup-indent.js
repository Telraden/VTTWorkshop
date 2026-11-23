// Отступы внутри разметки HTM`…`. Форматтер не трогает текст шаблонных строк, поэтому строки-продолжения (после «\» в конце строки)
// выравнивает этот инструмент: отступ строки, где начинается шаблон, плюс два пробела. Отступ в текст не попадает (см. HTM в app/util.js),
// так что на результат это не влияет. Запускается из `npm run format` после форматтера; повторный запуск ничего не меняет.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree');
const APP = path.join(__dirname, '..', 'app');
const walk = (n, f) => {
  if (!n || typeof n.type !== 'string') return;
  f(n);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, f));
    else if (v && typeof v.type === 'string') walk(v, f);
  }
};
let files = 0,
  lines = 0;
for (const f of fs.readdirSync(APP).filter(x => x.endsWith('.js'))) {
  const p = path.join(APP, f),
    src = fs.readFileSync(p, 'utf8'),
    ins = [];
  walk(espree.parse(src, { ecmaVersion: 2022, sourceType: 'module', range: true }), n => {
    if (n.type !== 'TaggedTemplateExpression' || n.tag.name !== 'HTM') return;
    const ls = src.lastIndexOf('\n', n.range[0]) + 1,
      want = src.slice(ls).match(/^[ \t]*/)[0] + '  ';
    for (const q of n.quasi.quasis) {
      const s = q.range[0] + 1,
        text = src.slice(s, q.range[1]);
      const re = /\\\n([ \t]*)/g;
      let m;
      while ((m = re.exec(text))) {
        // «\\» перед переносом — это экранированная черта, а не продолжение строки
        let b = 0;
        for (let i = m.index - 1; i >= 0 && text[i] === '\\'; i--) b++;
        if (b % 2) continue;
        if (m[1] !== want) ins.push([s + m.index + 2, m[1].length, want]);
      }
    }
  });
  if (!ins.length) continue;
  let out = src;
  ins
    .sort((a, b) => b[0] - a[0])
    .forEach(([pos, len, w]) => {
      out = out.slice(0, pos) + w + out.slice(pos + len);
    });
  espree.parse(out, { ecmaVersion: 2022, sourceType: 'module' });
  if (!process.argv.includes('--check')) fs.writeFileSync(p, out);
  files++;
  lines += ins.length;
}
console.log('выровнено строк разметки:', lines, 'в файлах:', files);
