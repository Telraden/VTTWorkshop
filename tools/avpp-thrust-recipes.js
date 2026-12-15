// Рецепты колющих мечей АвПП (задача автора 15.12.2026: «надо бы, но чтобы рассинхрона не было названий»).
// Колющие варианты уже есть в лавке АвПП — это вещи Basic Set (с. 271) из библиотеки GURPS (rules.gurpsEquip.keep):
// «Колющий палаш» (Thrusting Broadsword), «Колющий полуторный меч» (Thrusting Bastard Sword), «Колющий клеймор» (Thrusting Greatsword).
// Рецептов у них не было. Допущение: колющий вариант делается из тех же материалов, что и обычный меч того же металла
// (Палаш avg-19, Клеймор avg-6), той же профессией и ступенью; цена готовой вещи и время работы — по цене колющего варианта.
// У «Полуторного меча» (Bastard Sword) рецептов нет — у колющего тоже нет.
// Запуск: node tools/avpp-thrust-recipes.js [--dry]. Повторный запуск ничего не меняет.
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const DRY = process.argv.includes('--dry');
const J = JSON.parse(fs.readFileSync(FILE, 'utf8'));
// основа → колющий вариант (id вещи GURPS в библиотеке), русское и английское имя
const PAIRS = [
  { base: 'avg-19', item: 'eK1y_K-KcOfjA2InY', ru: 'Колющий палаш', en: 'Thrusting Broadsword' },
  { base: 'avg-6', item: 'eGaFQRUGwwvKMAC7r', ru: 'Колющий клеймор', en: 'Thrusting Greatsword' },
];
const EN = {
  '': 'Iron',
  copper: 'Copper',
  bronze: 'Bronze',
  steel: 'Steel',
  mithril: 'Mithril',
  thorium: 'Thorium',
  truesilver: 'Truesilver',
  darkiron: 'Dark Iron',
  arcanite: 'Arcanite',
};
const mats = (J.rules.grades || {}).materials || [];
const matRu = m => ((mats.find(x => (x.id || '') === (m || '')) || {}).name || '').toLowerCase();
const keep = (J.rules.gurpsEquip || {}).keep || {};
let added = 0;
for (const P of PAIRS) {
  if (!(P.item in keep)) throw new Error('нет в лавке АвПП: ' + P.en);
  // по одному рецепту на металл: сначала рецепт «по логике» (Палаш (сталь)), иначе первый из WoW
  const by = new Map();
  for (const c of J.crafts.filter(c => c.item === P.base)) {
    const m = c.mat || '';
    if (!by.has(m) || (c.logic && !by.get(m).logic)) by.set(m, c);
  }
  for (const [m, c] of by) {
    if (J.crafts.some(x => x.item === P.item && (x.mat || '') === m)) continue;
    J.crafts.push({
      name: `${P.ru} (${matRu(m)})`,
      en: `${P.en} (${EN[m] || m})`,
      item: P.item,
      prof: c.prof,
      tier: c.tier,
      mat: m,
      ings: c.ings.map(x => [...x]),
      logic: true,
      auto: true,
      note: `Колющий вариант: материалы и ступень — как в рецепте «${c.name}».`,
    });
    added++;
  }
}
// металл: у основы в описании «Металл» (материал меняет цену и свойства) — у колющего варианта так же (rules.gurpsEquip.metal)
const GE = J.rules.gurpsEquip;
let metal = 0;
for (const P of PAIRS) {
  const base = J.items.find(x => x.id === P.base);
  if (!/Металл/.test(base.notes || '')) continue;
  GE.metal = GE.metal || [];
  if (!GE.metal.includes(P.item)) (GE.metal.push(P.item), metal++);
}
console.log(`рецептов колющих мечей добавлено: ${added}; металлическое оружие: +${metal}`);
if (!DRY && (added || metal)) fs.writeFileSync(FILE, JSON.stringify(J));
