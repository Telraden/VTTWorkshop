// Русские названия записей библиотеки D&D (SRD 5.2) по каталогам dndvault.ru (перевод D&D 2024).
// Вход: design/dndvault-names.json — { spells: [[slug, ru, источник]], feats, backgrounds, "magic-items" }.
// Выход: app/systems/dnd2024/lib/names.json — { spells|feats|backgrounds|magic: { "<наш id>": "Русское имя" } } и отчет: найдено, не найдено, неоднозначно.
// Перевод берется только при совпадении по id или английскому имени; для остальных записей имя остается английским.
// Запуск: node tools/dnd-ru-names.js
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  LIB = path.join(ROOT, 'app/systems/dnd2024/lib'),
  SRC = path.join(ROOT, 'design/dndvault-names.json');
// наша библиотека → раздел каталога
const CATS = { spells: 'spells', feats: 'feats', backgrounds: 'backgrounds', magic: 'magic-items' };
// источники по приоритету: основные книги 2024 года
const PRIO = ['PHB2024', 'DMG2024'];
// приведение к общему виду: нижний регистр, без апострофов и знаков, «'s» → «s», пробелы → дефисы
const norm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const ruFix = s => String(s).replace(/ё/g, 'е').replace(/Ё/g, 'Е').trim();
const src = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const out = {},
  report = [];
for (const [ours, theirs] of Object.entries(CATS)) {
  const list = JSON.parse(fs.readFileSync(path.join(LIB, ours + '.json'), 'utf8'));
  // каталог: нормальное имя → варианты; вторичный ключ — без имени волшебника в начале («melfs-acid-arrow» → «acid-arrow»)
  // и без «of <имя>» в конце («iron-bands-of-bilarro» → «iron-bands»). Такие пары берутся, только если русское имя
  // кончается именем собственным (слово с большой буквы): «Боеприпас альпиниста» для «Ammunition» не подходит.
  // Имя собственное из русского названия убирается, как SRD убирает его из английского.
  // Варианты «+1, +2, +3» одной записью каталога раскладываются на наши «x-1», «x-2», «x-3» и общую запись «x».
  const exact = {},
    stripped = {};
  const add = (M, k, row) => (M[k] = M[k] || []).push(row);
  const proper = ru => / [А-ЯЕ][^ ]*$/.test(ruFix(ru)) && !/[+]/.test(ru);
  for (const row of src[theirs] || []) {
    const k = norm(row[0]);
    add(exact, k, row);
    const m = k.match(/^[a-z]+s-(.+)$/) || k.match(/^(.+)-of-[a-z]+$/);
    if (m && proper(row[1])) add(stripped, m[1], [row[0], ruFix(row[1]).replace(/ [А-ЯЕ][^ ]*$/, ''), row[2]]);
    const v = k.match(/^(.+)-1-2-(?:or-)?3$/),
      base = ruFix(row[1]).match(/^(.*?) \+1, \+2,? \+3$/);
    if (v && base) {
      add(exact, v[1], [row[0], base[1], row[2]]);
      for (const n of [1, 2, 3]) add(exact, v[1] + '-' + n, [row[0], base[1] + ' +' + n, row[2]]);
    }
  }
  // из нескольких вариантов: основные книги впереди; разные переводы одного имени — неоднозначность
  const pick = rows => {
    const best = rows.filter(r => PRIO.includes(r[2]));
    const use = best.length ? best : rows;
    const names = [...new Set(use.map(r => ruFix(r[1])))];
    return { ru: names[0], alt: names.length > 1 ? names : null, rows: use };
  };
  let hit = 0;
  const miss = [],
    amb = [];
  for (const e of list) {
    // «Potions of Healing» — общая запись; в каталоге «potion-of-healing»
    const keys = [norm(e.id), norm(e.name)].filter(Boolean);
    const plural = keys.map(k => k.replace(/^([a-z]+)s-of-/, '$1-of-')).filter(k => !keys.includes(k));
    let rows = null,
      how = '';
    for (const k of keys)
      if (exact[k]) {
        rows = exact[k];
        how = 'точно';
        break;
      }
    if (!rows)
      for (const k of keys)
        if (stripped[k]) {
          rows = stripped[k];
          how = 'без имени автора';
          break;
        }
    if (!rows)
      for (const k of plural)
        if (exact[k]) {
          rows = exact[k];
          how = 'единственное число';
          break;
        }
    if (!rows) {
      miss.push(`${e.id} (${e.name})`);
      continue;
    }
    const p = pick(rows);
    if (p.alt) {
      amb.push(`${e.id}: ${p.alt.join(' | ')} — взято «${p.ru}»`);
    }
    if (how !== 'точно') amb.push(`${e.id}: ${how} — ${p.rows.map(r => r[0]).join(', ')} → «${p.ru}»`);
    (out[ours] = out[ours] || {})[e.id] = p.ru;
    hit++;
  }
  report.push({ cat: ours, total: list.length, hit, miss, amb });
}
// по разделам: одинаковый id в разных разделах (заклинание «slow» и свойство оружия «slow») не путается
// свой перевод записей без пары в каталоге (см. NAMES-SOURCE.md) сохраняется из прежнего файла
try {
  const prev = JSON.parse(fs.readFileSync(path.join(LIB, 'names.json'), 'utf8'));
  for (const c of Object.keys(prev)) for (const [k, v] of Object.entries(prev[c])) if (!(out[c] || {})[k]) (out[c] = out[c] || {})[k] = v;
} catch (e) {
  /* прежнего файла нет */
}
const sorted = {};
let count = 0;
for (const c of Object.keys(CATS)) {
  sorted[c] = {};
  for (const k of Object.keys(out[c] || {}).sort()) ((sorted[c][k] = out[c][k]), count++);
}
fs.writeFileSync(path.join(LIB, 'names.json'), JSON.stringify(sorted, null, 1) + '\n');
for (const r of report) {
  console.log(`\n== ${r.cat}: найдено ${r.hit} из ${r.total}, без перевода ${r.miss.length}`);
  if (r.amb.length) console.log('  неоднозначно или с оговоркой:\n   ' + r.amb.join('\n   '));
  if (r.miss.length) console.log('  без перевода:\n   ' + r.miss.join('\n   '));
}
console.log(`\nзаписано: ${count} названий → app/systems/dnd2024/lib/names.json`);
