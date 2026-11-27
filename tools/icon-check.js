// Проверка ответов генератора по пакетам значков: все ли имена на месте, нет ли повторов имен и одинаковых контуров.
// Запуск: node tools/icon-check.js <файл или папка с batch-NNN.svg.txt или part-NNN.svg.txt>
// Имена сверяет с design/icons-v2/batches/batch-NNN.txt или design/icons-v2/gpt/parts/part-NNN.txt (номер — из имени файла ответа). VTT Workshop © Sardor Isakhodjaev.
const fs = require('fs'),
  path = require('path');
const BATCH = path.join(__dirname, '..', 'design', 'icons-v2', 'batches');
const PARTS = path.join(__dirname, '..', 'design', 'icons-v2', 'gpt', 'parts');
// имена — строки после заголовка «NAME | что это | подсказка»
const names = t => {
  const l = t.replace(/\r/g, '').split('\n'),
    h = l.findIndex(x => /^NAME \|/.test(x));
  return l
    .slice(h + 1)
    .map(x => x.split(' | ')[0].trim())
    .filter(Boolean);
};
const arg = process.argv[2];
if (!arg) {
  console.log('node tools/icon-check.js <файл или папка>');
  process.exit(1);
}
const files = fs.statSync(arg).isDirectory()
  ? fs
      .readdirSync(arg)
      .filter(f => /\.txt$/.test(f) && !/^(batch|part)-\d+\.txt$/.test(f))
      .sort()
      .map(f => path.join(arg, f))
  : [arg];
const shape = b =>
  (b.match(
    /<(path|circle|rect|ellipse|polygon|polyline)\b[^>]*?(d="[^"]*"|cx="[^"]*"\s+cy="[^"]*"\s+r="[^"]*"|points="[^"]*"|x="[^"]*"\s+y="[^"]*"\s+width="[^"]*"\s+height="[^"]*")/
  ) || [])[0] || '';
let bad = 0;
const allShapes = {};
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8'),
    sy = [...t.matchAll(/<symbol\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map(m => ({ id: m[1], b: m[2] }));
  const m = path.basename(f).match(/(batch|part)-(\d+)/) || [],
    src = m[2] && (m[1] === 'part' ? path.join(PARTS, `part-${m[2]}.txt`) : path.join(BATCH, `batch-${m[2]}.txt`));
  const want = src && fs.existsSync(src) ? names(fs.readFileSync(src, 'utf8')) : null;
  const ids = sy.map(x => x.id),
    dup = ids.filter((x, i) => ids.indexOf(x) !== i),
    miss = want ? want.filter(x => !ids.includes(x)) : [],
    extra = want ? ids.filter(x => !want.includes(x)) : [];
  const g = {};
  for (const x of sy) (g[shape(x.b)] = g[shape(x.b)] || []).push(x.id);
  for (const [k, v] of Object.entries(g)) (allShapes[k] = allShapes[k] || []).push(...v);
  const same = Object.values(g).filter(v => v.length > 1),
    noFill = sy.filter(x => !/--icon-accent/.test(x.b)).map(x => x.id),
    banned = sy.filter(x => /<text|<image|Gradient|<filter|#[0-9a-f]{3,6}\b/i.test(x.b)).map(x => x.id);
  const errs = [];
  if (want && sy.length !== want.length) errs.push(`значков ${sy.length}, а в пакете ${want.length}`);
  if (miss.length) errs.push('нет: ' + miss.join(', '));
  if (extra.length) errs.push('лишние имена: ' + extra.join(', '));
  if (dup.length) errs.push('повтор имен: ' + [...new Set(dup)].join(', '));
  if (same.length) errs.push('одинаковый контур: ' + same.map(v => v.join(' = ')).join('; '));
  if (noFill.length) errs.push('без заливки акцентом: ' + noFill.join(', '));
  if (banned.length) errs.push('текст, картинки, градиенты или свои цвета: ' + banned.join(', '));
  bad += errs.length ? 1 : 0;
  console.log(`${path.basename(f)}: ${sy.length} знач. — ${errs.length ? 'ОШИБКИ\n  ' + errs.join('\n  ') : 'OK'}`);
}
const cross = Object.values(allShapes).filter(v => v.length > 1);
if (files.length > 1 && cross.length) {
  console.log(`\nОдинаковый контур в разных пакетах: ${cross.length} групп, например:`);
  for (const v of cross.sort((a, b) => b.length - a.length).slice(0, 10))
    console.log(`  ${v.length}: ${v.slice(0, 8).join(', ')}${v.length > 8 ? '…' : ''}`);
}
console.log(`\nразных контуров: ${Object.keys(allShapes).length}; пакетов с ошибками: ${bad} из ${files.length}`);
process.exit(bad || cross.length ? 1 : 0);
