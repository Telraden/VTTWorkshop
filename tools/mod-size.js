// Длина модулей (правило 17.12.2026, просьба автора «разбивка на модули»): модуль — не длиннее 1000 строк.
// Прежние длинные модули — в tools/mod-size.json с числом строк на день записи: такой модуль не может стать длиннее,
// новый длинный не пускается. Разрезали модуль — node tools/mod-size.js --write (числа только уменьшаются,
// модуль короче предела уходит из списка). Часть npm run lint.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  LIMIT = 1000,
  F = path.join(__dirname, 'mod-size.json'),
  WRITE = process.argv.includes('--write');
const files = [
  ...fs
    .readdirSync(path.join(ROOT, 'app'))
    .filter(f => f.endsWith('.js'))
    .map(f => 'app/' + f),
  ...fs.readdirSync(ROOT).filter(f => /^(main|net|preload|book-text)[\w-]*\.js$/.test(f)),
];
const lines = f => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').length;
const old = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : {};
const now = {},
  bad = [];
for (const f of files) {
  const n = lines(f);
  if (n <= LIMIT) continue;
  if (old[f] === undefined && !WRITE) bad.push(`${f}: ${n} строк — новый модуль длиннее ${LIMIT}, разрежь его`);
  else if (old[f] !== undefined && n > old[f]) bad.push(`${f}: ${n} строк, было ${old[f]} — длинный модуль не должен расти, вынеси часть`);
  now[f] = old[f] !== undefined ? Math.min(old[f], n) : n;
}
if (WRITE) {
  const keep = Object.keys(old).length
    ? Object.fromEntries(Object.entries(now).filter(([f]) => old[f] !== undefined || !Object.keys(old).length))
    : now;
  fs.writeFileSync(F, JSON.stringify(Object.fromEntries(Object.entries(keep).sort((a, b) => b[1] - a[1])), null, 1) + '\n');
  console.log(`длина модулей: записано ${Object.keys(keep).length} длинных`);
} else if (bad.length) {
  console.log('длина модулей:\n  ' + bad.join('\n  '));
  process.exitCode = 1;
} else console.log(`длина модулей: OK, длинных (> ${LIMIT}) ${Object.keys(now).length}, список может только сокращаться`);
