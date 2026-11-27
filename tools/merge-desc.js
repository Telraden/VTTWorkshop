// Слияние заплатки с описаниями или названиями GURPS: добавляет только отсутствующие ключи, ничего не перезаписывает.
// Запуск: node tools/merge-desc.js <заплатка.json> <цель.json> [--dry]
//   desc.json:  заплатка { "ключ": "описание" }
//   names.json: заплатка { "раздел": { "англ.": "рус." } } (разделы t, s, x, p, e, pre)
// --dry — только показать, что будет добавлено, файл не менять.
const fs = require('fs');
const [patchPath, targetPath] = process.argv.slice(2).filter(a => !a.startsWith('--')),
  dry = process.argv.includes('--dry');
if (!patchPath || !targetPath) {
  console.error('Запуск: node tools/merge-desc.js <заплатка.json> <цель.json> [--dry]');
  process.exit(1);
}
const raw = fs.readFileSync(targetPath, 'utf8'),
  target = JSON.parse(raw),
  patch = JSON.parse(fs.readFileSync(patchPath, 'utf8'));
let added = 0,
  skipped = 0;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const mergeInto = (dst, src, where) => {
  for (const [k, v] of Object.entries(src)) {
    if (isObj(v)) {
      if (dst[k] === undefined) dst[k] = {};
      if (!isObj(dst[k])) {
        console.warn(`пропуск ${where}${k}: в цели не раздел`);
        skipped++;
        continue;
      }
      mergeInto(dst[k], v, `${where}${k}.`);
    } else if (dst[k] === undefined) {
      dst[k] = v;
      added++;
    } else skipped++;
  }
};
mergeInto(target, patch, '');
console.log(`${targetPath}: добавлено ${added}, уже было ${skipped}`);
if (!dry && added) {
  // сохранить вид файла: однострочный JSON остается однострочным, конечный перевод строки — как был
  const oneLine = !raw.trimEnd().includes('\n'),
    out = oneLine ? JSON.stringify(target) : JSON.stringify(target, null, 2);
  fs.writeFileSync(targetPath, out + (raw.endsWith('\n') ? '\n' : ''));
}
