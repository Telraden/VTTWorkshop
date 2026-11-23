// Перенос длинной разметки. Шаблонная строка длиннее LIMIT режется на части по границе тегов «><» и склеивается через «+»:
// результат строки тот же знак в знак, а форматтер после этого разносит части по строкам. Запуск: node tools/wrap-templates.js && npm run format
const fs = require('fs'),
  path = require('path'),
  espree = require('espree');
const APP = path.join(__dirname, '..', 'app'),
  LIMIT = 110,
  TEXT = 150;
const walk = (n, p, f) => {
  if (!n || typeof n.type !== 'string') return;
  f(n, p);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, n, f));
    else if (v && typeof v.type === 'string') walk(v, n, f);
  }
};
let total = 0;
for (const f of fs.readdirSync(APP).filter(x => x.endsWith('.js'))) {
  const p = path.join(APP, f),
    src = fs.readFileSync(p, 'utf8'),
    ast = espree.parse(src, { ecmaVersion: 2022, sourceType: 'module', range: true }),
    ins = [];
  walk(ast, null, (n, par) => {
    if (n.type !== 'TemplateLiteral' || (par && par.type === 'TaggedTemplateExpression')) return;
    if (
      src
        .slice(n.range[0], n.range[1])
        .split('\n')
        .every(l => l.length < LIMIT)
    )
      return;
    const cuts = [];
    let last = n.range[0];
    for (const q of n.quasis) {
      const s = q.range[0] + 1,
        text = src.slice(s, q.range[1]);
      let i = -1;
      // между двумя подстановками («}${») тоже можно резать: это начало очередного куска текста
      if (q !== n.quasis[0] && s - last >= TEXT) {
        cuts.push(s);
        last = s;
      }
      // резать можно между тегами («><») и, если тегов нет, после пробела в длинном тексте
      for (i = 0; i < text.length - 1; i++) {
        if (text[i] === '>' && text[i + 1] === '<') {
          const pos = s + i + 1;
          if (pos - last >= LIMIT) {
            cuts.push(pos);
            last = pos;
          }
        } else if (text[i] === ' ' && text[i + 1] !== ' ') {
          const pos = s + i + 1;
          if (pos - last >= TEXT) {
            cuts.push(pos);
            last = pos;
          }
        }
      }
    }
    // длинное выражение внутри ${…}: перевод строки сразу после «${» разрешает форматтеру разнести его по строкам (в выражении пробелы ничего не значат)
    n.expressions.forEach(e => {
      if (e.range[1] - e.range[0] > 60 && !src.slice(e.range[0] - 3, e.range[0]).includes('\n')) ins.push([e.range[0], '\n']);
    });
    if (!cuts.length) return;
    ins.push([n.range[0], '('], [n.range[1], ')']);
    cuts.forEach(c => ins.push([c, '` + `']));
    total += cuts.length;
  });
  // длинные обычные строки в кавычках: режутся после пробела
  walk(ast, null, (n, par) => {
    if (n.type !== 'Literal' || typeof n.value !== 'string' || n.range[1] - n.range[0] < 200) return;
    if (par && (/Import|Export/.test(par.type) || (par.type === 'Property' && par.key === n) || par.type === 'ExpressionStatement')) return;
    const raw = src.slice(n.range[0], n.range[1]),
      q = raw[0],
      cuts = [];
    let last = n.range[0];
    for (let i = 1; i < raw.length - 2; i++)
      if (raw[i] === ' ' && raw[i - 1] !== '\\' && raw[i + 1] !== ' ' && n.range[0] + i + 1 - last >= TEXT) {
        cuts.push(n.range[0] + i + 1);
        last = n.range[0] + i + 1;
      }
    if (!cuts.length) return;
    ins.push([n.range[0], '('], [n.range[1], ')']);
    cuts.forEach(c => ins.push([c, q + ' + ' + q]));
    total += cuts.length;
  });
  if (!ins.length) continue;
  let s = src;
  ins
    .sort((a, b) => b[0] - a[0] || (a[1] === ')' ? 1 : -1))
    .forEach(([pos, t]) => {
      s = s.slice(0, pos) + t + s.slice(pos);
    });
  espree.parse(s, { ecmaVersion: 2022, sourceType: 'module' });
  fs.writeFileSync(p, s);
}
// длинные строки-комментарии переносятся по словам
let cm = 0;
for (const f of fs.readdirSync(APP).filter(x => x.endsWith('.js'))) {
  const p = path.join(APP, f),
    L = fs.readFileSync(p, 'utf8').split('\n'),
    out = [];
  for (const l of L) {
    const m = l.match(/^(\s*)\/\/ (.*)$/);
    if (!m || l.length <= 160) {
      out.push(l);
      continue;
    }
    let cur = '';
    for (const w of m[2].split(' ')) {
      if (cur && (m[1] + '// ' + cur + ' ' + w).length > 140) {
        out.push(m[1] + '// ' + cur);
        cur = w;
        cm++;
      } else cur = cur ? cur + ' ' + w : w;
    }
    out.push(m[1] + '// ' + cur);
  }
  fs.writeFileSync(p, out.join('\n'));
}
console.log('разрезов:', total, '| переносов комментариев:', cm);
