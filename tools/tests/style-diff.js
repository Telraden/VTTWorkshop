// Сверка вычисленных стилей двух прогонов обходчика (правка CSS без смены вида).
// 1) прежняя версия: git archive HEAD app | tar -x -C <папка>, сервер на другом порту (node tools/tests/serve.js 8766 из нее);
//    VTT_URL=http://localhost:8766/index.html SCW_STYLES=<a> SCW_LOOKS=forged,quiet,soft node tools/tests/scw1.js 1440 --no-shots
// 2) новая версия: SCW_STYLES=<b> … node tools/tests/scw1.js 1440 --no-shots
// 3) node tools/tests/style-diff.js <a> <b> [--all] — отличия по «родитель > элемент { свойство }» с числом мест и примером;
//    код выхода 1, если отличия есть. Без --all шум (порядок узлов разный) пропускается.
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const [A, B] = process.argv.slice(2);
if (!A || !B) {
  console.log('Запуск: node tools/tests/style-diff.js <папка прежней версии> <папка новой версии>');
  process.exit(2);
}
const agg = new Map();
let files = 0,
  skew = 0;
for (const f of fs.readdirSync(A)) {
  if (!f.endsWith('.json') || !fs.existsSync(path.join(B, f))) continue;
  files++;
  const a = JSON.parse(fs.readFileSync(path.join(A, f), 'utf8')),
    b = JSON.parse(fs.readFileSync(path.join(B, f), 'utf8')),
    P = a.P;
  if (a.els.length !== b.els.length) skew++;
  const one = (x, y, k, par, ps) => {
    if (x < 0 || y < 0) return;
    const sx = a.dict[x],
      sy = b.dict[y];
    if (sx === sy) return;
    const vx = sx.split('\u0001'),
      vy = sy.split('\u0001');
    for (let i = 0; i < P.length; i++)
      if (vx[i] !== vy[i]) {
        const key = `${par} > ${k}${ps} { ${P[i]} }`,
          e = agg.get(key) || { n: 0, ex: `${vx[i]}  →  ${vy[i]}`, where: new Set() };
        e.n++;
        e.where.add(f.replace(/\.json$/, ''));
        agg.set(key, e);
      }
  };
  // узлы сопоставляются по порядку; при расхождении ключа — поиск того же ключа на 60 узлов вперед
  let j = 0;
  for (let i = 0; i < a.els.length && j < b.els.length; i++) {
    const x = a.els[i];
    if (x[0] !== b.els[j][0] || x[1] !== b.els[j][1]) {
      let q = -1;
      for (let t = j; t < Math.min(b.els.length, j + 60); t++)
        if (b.els[t][0] === x[0] && b.els[t][1] === x[1]) {
          q = t;
          break;
        }
      if (q < 0) continue;
      j = q;
    }
    const y = b.els[j++];
    one(x[2], y[2], x[0], x[1], '');
    one(x[3], y[3], x[0], x[1], '::before');
    one(x[4], y[4], x[0], x[1], '::after');
  }
}
const rows = [...agg.entries()].sort((p, q) => q[1].n - p[1].n);
for (const [k, e] of rows) console.log(`${e.n}\t${k}\n\t${e.ex.slice(0, 300)}\n\t${[...e.where].slice(0, 5).join(' ')}`);
console.log(`\nэкранов: ${files} (с разным числом узлов: ${skew}); отличий (элемент и свойство): ${rows.length}`);
process.exit(rows.length ? 1 : 0);
