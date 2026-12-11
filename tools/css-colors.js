// Цвета в стилях — через переменные (решение автора 11.12.2026, аудит интерфейса, архитектура п. 7).
// Считает цвета, записанные числом (#rgb, #rrggbb, #rrggbbaa), в стилях app/style.css и app/css/*.css; токены
// (app/assets/tokens) — место, где числа и должны быть. Прежние числа записаны в tools/css-colors.json: lint не пускает
// новые (файл, где чисел стало больше, или новый файл с числами). Перенес цвета на переменные — обнови список:
// node tools/css-colors.js --write
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'app');
const BASE = path.join(__dirname, 'css-colors.json');
const files = [
  'style.css',
  ...fs
    .readdirSync(path.join(ROOT, 'css'))
    .filter(f => f.endsWith('.css'))
    .map(f => 'css/' + f),
];
const RE = /#[0-9a-fA-F]{3,8}\b/g;
const now = {};
for (const f of files) {
  // комментарии не считаются
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const n = (s.match(RE) || []).filter(x => [4, 5, 7, 9].includes(x.length)).length;
  if (n) now[f] = n;
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(BASE, JSON.stringify(now, null, 2) + '\n');
  console.log(
    'css-colors: записано',
    Object.values(now).reduce((a, b) => a + b, 0),
    'чисел в',
    Object.keys(now).length,
    'файлах'
  );
  process.exit(0);
}
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
const bad = Object.entries(now).filter(([f, n]) => n > (base[f] || 0));
for (const [f, n] of bad)
  console.log(
    `css-colors: app/${f} — цветов числом ${n}, было ${base[f] || 0}. Возьми переменную (--c-*, --ac, --tx…) из app/assets/tokens/colors.css`
  );
const less = Object.entries(base).filter(([f, n]) => (now[f] || 0) < n);
if (less.length && !bad.length) console.log('css-colors: чисел стало меньше — обнови список: node tools/css-colors.js --write');
if (bad.length) process.exit(1);
console.log(
  'css-colors: OK, цветов числом',
  Object.values(now).reduce((a, b) => a + b, 0)
);
