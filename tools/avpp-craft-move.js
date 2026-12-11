// Перенос рецептов АвПП из текста описаний предметов («Профессия: …, ступень …. Выход: … Ингредиенты: …»)
// в структурный список avpp.json → crafts (записи с main: 1). Решение автора 11.12.2026 (аудит интерфейса, «Средне» 11).
// Разбор — тот же, что был в app/avpp-craft.js (catalog): ключи рецептов (id вещи, id|v1 у вариантов) не меняются,
// поэтому выученные рецепты сохраненных персонажей остаются на месте. Из описания служебная часть убирается.
// Сбор сырья («Профессия: Горное дело» без ингредиентов) и покупные материалы профессии (без ступени и ингредиентов) —
// не рецепты: их текст остается в описании.
// Запуск: node tools/avpp-craft-move.js [--dry]
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const DRY = process.argv.includes('--dry');
const TIERS = ['Ученик', 'Подмастерье', 'Умелец', 'Искусник', 'Мастер', 'Магистр'];
const PROF_ALIAS = { Распыление: 'Наложение чар' };
const GATHER = new Set(['Горное дело', 'Травничество', 'Снятие шкур', 'Распыление']);

const src = fs.readFileSync(FILE, 'utf8');
const J = JSON.parse(src);
const tiersApp = /const TIERS = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(__dirname, '..', 'app', 'avpp-craft.js'), 'utf8'))[1];
const TL = [...tiersApp.matchAll(/\['([^']+)'/g)].map(m => m[1]);
if (TL.length) TIERS.splice(0, TIERS.length, ...TL);
const tierIdx = n => TIERS.findIndex(x => x.toLowerCase() === String(n || '').toLowerCase());

const moved = [],
  kept = [];
for (const it of J.items || []) {
  const notes = it.notes || '';
  const m = /Профессия:\s*([^,.(]+?)\s*(?:\([^)]*\))?\s*(?:,\s*ступень\s*([А-Яа-яё]+))?\s*(?:[.,]|$)/.exec(notes);
  if (!m) continue;
  const ing = /Ингредиенты:\s*(.+?)\.?$/.exec(notes);
  if (GATHER.has(m[1].trim()) && !ing) continue;
  if (!ing && !m[2]) continue;
  const parts = ing ? ing[1].split(/\.\s/)[0].split(';') : [''],
    names = it.name.split(' / ');
  const out = /Выход:\s*(\d+)/.exec(notes);
  parts.forEach((part, i) => {
    const v = parts.length > 1 ? /^\s*([^:]{1,20}):/.exec(part) : null;
    moved.push({
      main: 1,
      item: it.id,
      name: v && names.length === parts.length ? names[i].trim() : it.name,
      ...(v ? { vname: v[1].trim() } : {}),
      ...(v && i ? { key: it.id + '|v' + i } : {}),
      out: out ? Number(out[1]) : 1,
      prof: PROF_ALIAS[m[1].trim()] || m[1].trim(),
      tier: Math.max(0, tierIdx(m[2])),
      ings: part
        .replace(/^[^:]{1,20}:\s*/, '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const q = /\((\d+)\)\s*$/.exec(s);
          return [s.replace(/\s*\(\d+\)\s*$/, ''), q ? Number(q[1]) : 1];
        }),
    });
  });
  // служебная часть описания — с «Профессия:» до конца; остальное описание остается
  const i = notes.search(/\s*Профессия:/);
  // текст после списка ингредиентов разбор рецепта отбрасывал: такой предмет — в отчет
  if (ing && ing[1].split(/\.\s/).length > 1) kept.push(it.id);
  // текст после списка ингредиентов (av-65: откуда цена) остается в описании
  const tail = ing ? ing[1].split(/\.\s/).slice(1).join('. ').trim() : '';
  const left = (notes.slice(0, i).trim() + (tail ? ' ' + tail + '.' : '')).trim();
  if (left) it.notes = left;
  else delete it.notes;
}
J.crafts = moved.concat((J.crafts || []).filter(c => !c.main));
console.log(
  `рецептов из описаний: ${moved.length} (предметов ${new Set(moved.map(x => x.item)).size}); всего в crafts: ${J.crafts.length}`
);
if (kept.length) console.log('описание после рецепта было не пустым (проверить):', kept.join(', '));
if (!DRY) {
  // тот же вид файла, что был: одна строка или с отступами
  const pretty = /^\{\s*\n/.test(src);
  fs.writeFileSync(FILE, (pretty ? JSON.stringify(J, null, 2) : JSON.stringify(J)) + (src.endsWith('\n') ? '\n' : ''));
  console.log('записано:', FILE);
}
