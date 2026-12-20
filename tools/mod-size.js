// Длина модулей (правило 17.12.2026, просьба автора «разбивка на модули»): модуль — не длиннее 1000 строк.
// Прежние длинные модули — в tools/mod-size.json с числом строк на день записи: такой модуль не может стать длиннее,
// новый длинный не пускается. Разрезали модуль — node tools/mod-size.js --write (числа только уменьшаются,
// модуль короче предела уходит из списка). Часть npm run lint.
// Второй предел — по объему, 80 КБ (аудит 7, п. 5: длинные строки шаблонов обходят предел в строках): прежние крупные —
// в tools/mod-kb.json, так же только уменьшаются.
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
const KB_LIMIT = 80,
  FK = path.join(__dirname, 'mod-kb.json'),
  kb = f => Math.ceil(fs.statSync(path.join(ROOT, f)).size / 1024),
  oldK = fs.existsSync(FK) ? JSON.parse(fs.readFileSync(FK, 'utf8')) : {},
  nowK = {};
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
for (const f of files) {
  const n = kb(f);
  if (n <= KB_LIMIT) continue;
  if (oldK[f] === undefined && !WRITE) bad.push(`${f}: ${n} КБ — новый модуль больше ${KB_LIMIT} КБ, разрежь его`);
  else if (oldK[f] !== undefined && n > oldK[f]) bad.push(`${f}: ${n} КБ, было ${oldK[f]} — крупный модуль не должен расти, вынеси часть`);
  nowK[f] = oldK[f] !== undefined ? Math.min(oldK[f], n) : n;
}
if (WRITE) {
  const keepK = Object.fromEntries(Object.entries(nowK).filter(([f]) => oldK[f] !== undefined || !Object.keys(oldK).length));
  fs.writeFileSync(FK, JSON.stringify(Object.fromEntries(Object.entries(keepK).sort((a, b) => b[1] - a[1])), null, 1) + '\n');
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
} else
  console.log(
    `длина модулей: OK, длинных (> ${LIMIT} строк) ${Object.keys(now).length}, крупных (> ${KB_LIMIT} КБ) ${Object.keys(nowK).length}; списки могут только сокращаться`
  );
