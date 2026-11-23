// Собирает точные ожидания сценариев. Каждый сценарий запускается дважды с постоянным зерном случайных чисел (nodbg.js);
// строки вывода, совпавшие в обоих прогонах дословно (время и даты заменены метками), записываются в expect.json как exact.
// Запуск: node tools/tests/expect-gen.js [имена сценариев]. Перезапускать после намеренной смены поведения или текста.
const { spawnSync } = require('child_process');
const fs = require('fs'),
  path = require('path');
const P = path.join(__dirname, 'expect.json'),
  EXP = JSON.parse(fs.readFileSync(P, 'utf8'));
const norm = l =>
  l
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '<t>')
    .replace(/\b\d{2}\.\d{2}\.\d{4}\b/g, '<d>')
    .trimEnd();
const run = n => {
  const r = spawnSync(process.execPath, ['-r', path.join(__dirname, 'nodbg.js'), path.join(__dirname, n + '.js')], {
    encoding: 'utf8',
    timeout: 240000,
    env: process.env,
  });
  return ((r.stdout || '') + (r.stderr || '')).split('\n').map(norm);
};
const only = process.argv.slice(2);
let total = 0;
for (const name of Object.keys(EXP)) {
  if (only.length && !only.includes(name)) continue;
  const a = run(name),
    b = new Set(run(name));
  const keep = [...new Set(a.filter(l => l.trim().length > 3 && b.has(l) && !/^(CE|PE|STEP) |^\s+at |node:internal|Node\.js v/.test(l)))];
  EXP[name].exact = keep;
  total += keep.length;
  console.log(name, 'строк в выводе', a.filter(l => l.trim()).length, '→ точных', keep.length);
  fs.writeFileSync(P, JSON.stringify(EXP, null, 1));
}
console.log('точных строк всего:', total);
