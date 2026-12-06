// Модель цен ремесла АвПП. Запуск: node design/avpp-prices/model.js  -> prices.json, table.md, missing.json
// Только чтение avpp.json. Единицы: серебро (с). Цены предметов вне крафт-цепочек не трогаются.
const fs = require('fs'), path = require('path');
const D = __dirname;
const J = JSON.parse(fs.readFileSync(path.join(D, '../../app/systems/avpp/lib/avpp.json'), 'utf8'));
const items = J.items, byName = new Map(items.map(x => [x.name.toLowerCase(), x]));
const SHARE = 0.45; // сумма ингредиентов не больше 45% цены вещи (цель ~40%)
const NICE = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
const nice = v => { let k = 0.1; for (;;) { for (const n of NICE) { const c = +(n * k).toFixed(4); if (c >= v - 1e-9) return c; } k *= 10; } };

// Новые цены ингредиентов (id -> цена). Якоря гайда (av-117..av-148) не меняются.
const ING = {
  'av-ing1': 0.2, 'av-ing2': 0.5, 'av-ing3': 25, 'av-ing4': 0.2,
  // травы: ступень Ученик 2-5, Подмастерье 8-15, Умелец 20-40, Искусник 50-90
  'av-ing5': 4, 'av-ing6': 8, 'av-ing7': 25, 'av-ing8': 60, 'av-ing9': 60, 'av-ing10': 90, 'av-ing11': 12,
  'av-ing12': 55, 'av-ing13': 80, 'av-ing14': 40, 'av-ing15': 25, 'av-ing16': 30, 'av-ing17': 25, 'av-ing18': 60,
  // слитки = руда x1.2; детали и взрывчатка ступенями
  'av-ing19': 0.05, 'av-ing20': 30, 'av-ing21': 8, 'av-ing22': 500, 'av-ing23': 240, 'av-ing24': 60,
  'av-ing25': 45, 'av-ing26': 120, 'av-ing27': 130, 'av-ing28': 200, 'av-ing29': 80, 'av-ing30': 50, 'av-ing31': 30,
  'av-ing32': 150, 'av-ing33': 400, 'av-ing34': 300, 'av-ing35': 300, 'av-ing36': 0.1, 'av-ing37': 5, 'av-ing38': 5,
  // пыль: Странная 40 (якорь) -> духа 80 -> иллюзий 200
  'av-ing39': 200, 'av-ing40': 60, 'av-ing41': 80, 'av-ing42': 200, 'av-ing43': 600, 'av-ing44': 2500, 'av-ing45': 200,
  'av-ing46': 1500, 'av-ing47': 3000,
};
// Ингредиенты без записи в avpp.json: предлагаемые цены (в prices.json не входят)
const MISSING = {
  'Рулон шерстяной ткани': 1.25, 'Пыль тления': 3, 'Смерть-трава': 10, 'Субстанция боли': 6,
  'Нестабильное пусковое устройство': 100, 'Черные сапоги из магической ткани': 60, 'Гоблинское ракетное топливо': 120,
  'Настой колдунства': 80, 'Преобразователь истинного серебра': 400, 'Ядро земли': 300, 'Магическая сфера воды': 300,
  'Инкрустированный мифриловый цилиндр': 400,
};
const price = new Map(); // имя -> новая цена ингредиента/ресурса/снаряжения
const oldV = x => Number(x.value) || 0;
for (const x of items) price.set(x.name.toLowerCase(), ING[x.id] ?? oldV(x));
for (const [n, v] of Object.entries(MISSING)) price.set(n.toLowerCase(), v);

const parse = notes => {
  const m = (notes || '').match(/Ингредиенты:\s*(.*)$/); if (!m) return null;
  return m[1].split(/[,;]/).map(s => s.trim().replace(/\.$/, '').replace(/^[а-яё]+:\s*/, '')).filter(Boolean).map(p => {
    const q = p.match(/^(.*?)\s*\((\d+)\)$/); return [(q ? q[1] : p).trim(), q ? Number(q[2]) : 1];
  });
};
const recipes = items.filter(x => parse(x.notes) && !/Услуга|Рулон луноткани/.test('') ).map(x => ({ x, ing: parse(x.notes) }));
const rmap = new Map(recipes.map(r => [r.x.name.toLowerCase(), r]));
const newPrice = new Map(); // имя рецепта -> цена
const raw = name => { // сырьевая стоимость (промежуточные крафты разворачиваются)
  const r = rmap.get(name.toLowerCase());
  if (r) return r.ing.reduce((s, [n, q]) => s + q * raw(n), 0);
  return price.get(name.toLowerCase()) ?? 0;
};
const rows = [];
const out = {};
for (const r of recipes) {
  const c = r.ing.reduce((s, [n, q]) => s + q * raw(n), 0), old = oldV(r.x);
  let nv = old;
  if (c / old > SHARE) nv = nice(c / SHARE);
  newPrice.set(r.x.name.toLowerCase(), nv);
  if (nv !== old) out[r.x.id] = { value: nv, cur: r.x.cur || 'с' };
  rows.push({ id: r.x.id, name: r.x.name, old, nv, c, oldC: r.ing.reduce((s, [n, q]) => { const it = byName.get(n.toLowerCase()); return s + q * (it ? oldV(it) : NaN); }, 0) });
}
for (const [id, v] of Object.entries(ING)) { const it = items.find(x => x.id === id); if (it && oldV(it) !== v) out[id] = { value: v, cur: it.cur || 'с' }; }
fs.writeFileSync(path.join(D, 'prices.json'), JSON.stringify(out, null, 1) + '\n');
fs.writeFileSync(path.join(D, 'missing.json'), JSON.stringify(MISSING, null, 1) + '\n');
const f = n => (Number.isFinite(n) ? +n.toFixed(2) : '?');
let t = '| id | Рецепт | Было, с | Стало, с | Сумма ингр. (сырье), с | Доля было | Доля стало |\n|---|---|---|---|---|---|---|\n';
for (const r of rows) t += `| ${r.id} | ${r.name} | ${f(r.old)} | ${f(r.nv)} | ${f(r.c)} | ${f(r.oldC / r.old * 100)}% (старые ингр.: ${f(r.oldC)}) | ${f(r.c / r.nv * 100)}% |\n`;
fs.writeFileSync(path.join(D, 'table.md'), t);
console.log(t); console.log(Object.keys(out).length, 'изменений');
