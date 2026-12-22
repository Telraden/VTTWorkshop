// Проверки по областям (аудит 8, С6): node tools/tests/area.js <область> [область…] | all | list.
// Области и их проверки — tools/tests/areas.json. Нужен сервер на 8765 (node tools/tests/serve.js).
// На каждую проверку — строка «имя: итог»; код выхода 1, если хоть одна упала. Вывод упавшей — tools/tests/out/<имя>.txt.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const A = JSON.parse(fs.readFileSync(path.join(__dirname, 'areas.json'), 'utf8'));
const names = Object.keys(A).filter(k => k !== '_');
const args = process.argv.slice(2);
if (!args.length || args[0] === 'list') {
  for (const k of names) console.log(`${k} (${A[k].length}): ${A[k].join(' ')}`);
  process.exit(0);
}
const want = args[0] === 'all' ? names : args;
const bad = want.filter(k => !A[k]);
if (bad.length) {
  console.log('нет области: ' + bad.join(', ') + '. Есть: ' + names.join(', '));
  process.exit(1);
}
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const FAIL = /(^|\n)\s*(FAIL|ОШИБКА|НЕ ПРОШ)|TimeoutError|page\.\w+: |Node\.js v\d/;
let fails = 0,
  n = 0;
for (const k of want)
  for (const t of [...new Set(A[k])]) {
    const f = path.join(__dirname, t + '.js');
    if (!fs.existsSync(f)) {
      console.log(`${t}: нет файла`);
      fails++;
      continue;
    }
    const r = spawnSync(process.execPath, [f], { encoding: 'utf8', timeout: 600000 });
    const out = (r.stdout || '') + (r.stderr || ''),
      last = out.trim().split('\n').pop().slice(0, 100),
      ok = r.status === 0 && !FAIL.test(out);
    n++;
    if (!ok) {
      fails++;
      fs.writeFileSync(path.join(OUT, t + '.txt'), out);
    }
    console.log(`${ok ? 'ok    ' : 'УПАЛА '} ${t}: ${last}`);
  }
console.log(`${want.join(', ')}: проверок ${n}, упало ${fails}`);
process.exit(fails ? 1 : 0);
