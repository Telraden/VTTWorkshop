// Дерево разделов вещей АвПП (avpp.json → items[].grp), аудит 4, решение автора 12.12.2026 «делаем как лучше»:
// оружие, доспехи и щиты — под «Оружие и доспехи / …» (как метки вещей и «Усиления оружия»), боеприпасы — свой раздел,
// «Ездовые животные / Ездовые животные» — один уровень, «Рецепты и чертежи» (2 вещи) — к «Ингредиентам рецептов».
// У вещи раздела «Оружие и доспехи» — и метка «Оружие и доспехи». Повторный запуск ничего не меняет.
// Запуск: node tools/avpp-grp-tree.js [--check]
const fs = require('fs'),
  path = require('path');
const FILE = path.join(__dirname, '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const CHECK = process.argv.includes('--check');
const raw = fs.readFileSync(FILE, 'utf8'),
  A = JSON.parse(raw);
const WA = 'Оружие и доспехи';
const MOVE = {
  'Оружие ближнего боя': WA + ' / Оружие ближнего боя',
  'Оружие дальнего боя': WA + ' / Оружие дальнего боя',
  Доспехи: WA + ' / Доспехи',
  Щиты: WA + ' / Щиты',
  'Ездовые животные / Ездовые животные': 'Ездовые животные',
  'Сырье и ремесло / Рецепты и чертежи': 'Сырье и ремесло / Ингредиенты рецептов',
};
let n = 0;
const isAmmo = it => (it.tags || []).includes('Ammunition') && !(it.weapons || []).length;
for (const it of A.items || []) {
  const was = it.grp;
  if (MOVE[it.grp]) it.grp = MOVE[it.grp];
  if (isAmmo(it) && /^Оружие и доспехи \/ Оружие дальнего боя$/.test(it.grp)) it.grp = WA + ' / Боеприпасы';
  if (String(it.grp || '').startsWith(WA + ' /') && Array.isArray(it.tags) && !it.tags.includes(WA)) {
    const i = it.tags.indexOf('АвПП');
    it.tags.splice(i >= 0 ? i + 1 : 0, 0, WA);
    n++;
  }
  // метка второго уровня «Рецепты и чертежи» — как раздел
  if (was === 'Сырье и ремесло / Рецепты и чертежи' && Array.isArray(it.tags))
    it.tags = it.tags.map(t => (t === 'Рецепты и чертежи' ? 'Ингредиенты рецептов' : t));
  if (was !== it.grp) n++;
}
if (CHECK) {
  console.log(n ? `avpp-grp-tree: нужно изменить ${n}` : 'avpp-grp-tree: OK');
  process.exit(n ? 1 : 0);
}
if (!n) {
  console.log('avpp-grp-tree: изменений нет');
  process.exit(0);
}
// тот же вид файла: одна строка без отступов, как сейчас
fs.writeFileSync(FILE, raw.includes('\n  ') ? JSON.stringify(A, null, 1) : JSON.stringify(A));
console.log('avpp-grp-tree: изменено', n);
