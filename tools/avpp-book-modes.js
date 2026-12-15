// Режимы оружия АвПП по Basic Set, которых не хватало (найдено сверкой АвПП ↔ GURPS, 15.12.2026; добавлено по просьбе автора «оставшиеся штуки добить», сверка — unit.js):
// «Копье» (avg-22, B273) — бросок; щиты (B287) — удар щитом (Shield Bash). Числа и навыки — из той же вещи
// библиотеки GURPS (app/systems/gurps4/lib/equipment.json, из GCS Basic Set), из которой взяты числа вещи АвПП: копье — Spear, щиты — по размеру в описании
// («Легкий щит, B287» → Light Shield и т. д.). Запуск: node tools/avpp-book-modes.js [--dry]. Повторный запуск ничего не меняет.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const DRY = process.argv.includes('--dry');
const J = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const GL = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'systems', 'gurps4', 'lib', 'equipment.json'), 'utf8'));
const gcs = n => GL.find(x => x.name === n);
// режим копируется как есть (библиотека уже в виде записей приложения); имя режима ставится свое (у баклеров GCS его нет)
const mode = (w, usage) => ({ ...JSON.parse(JSON.stringify(w)), usage });
const want = [
  { id: 'avg-22', from: 'Spear', usage: 'Thrown', note: 'бросок thr+3 imp (Точн 2, дальность ×1/×1,5)' },
  { id: 'avg-72', from: 'Light Shield', usage: 'Shield Bash', note: 'удар щитом thr cr, досягаемость 1' },
  { id: 'avg-70', from: 'Small Shield', usage: 'Shield Bash', note: 'удар щитом thr cr, досягаемость 1' },
  { id: 'avg-75', from: 'Medium Shield', usage: 'Shield Bash', note: 'удар щитом thr cr, досягаемость 1' },
  { id: 'avg-73', from: 'Large Shield', usage: 'Shield Bash', note: 'удар щитом thr cr, досягаемость 1' },
];
let n = 0;
for (const W of want) {
  const it = J.items.find(x => x.id === W.id),
    g = gcs(W.from);
  if (!it || !g) throw new Error('нет вещи: ' + W.id + ' / ' + W.from);
  if ((it.weapons || []).some(w => w.usage === W.usage)) continue;
  const src = (g.weapons || []).find(w => (W.usage === 'Thrown' ? w.usage === 'Thrown' : w.block != null));
  if (!src) throw new Error('нет режима ' + W.usage + ' у ' + W.from);
  it.weapons = [...(it.weapons || []), mode(src, W.usage)];
  // описание — короткая строка чисел (как у других вещей): режим дописывается в конец перед ссылкой на книгу
  if (!it.notes.includes(W.note)) it.notes = it.notes.replace(/; ([^;]*B2\d\d)/, `; ${W.note}; $1`);
  n++;
  console.log(`${it.name}: + ${W.usage} (${W.from})`);
}
console.log('добавлено режимов: ' + n);
if (!DRY && n) fs.writeFileSync(FILE, JSON.stringify(J));
