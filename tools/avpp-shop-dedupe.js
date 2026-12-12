// Лавка АвПП: сведение дублей оружия и брони и тип материала доспехов (просьба автора 12.12.2026).
// Каталог лавки АвПП = свои вещи avpp.json → items + вещи GURPS из rules.gurpsEquip.keep. Дублем считается вещь GURPS
// с теми же числами (урон, досягаемость, СЛ, парирование, вес), что и вещь АвПП с той же строкой таблицы Basic Set
// (по путеводителю: «Абордажная сабля — B273», «Метательный нож — Малый нож»), и две записи GCS одной строки книги.
// Дубль уходит из keep, а его английское имя — в alias (вещь GURPS → вещь лавки): так готовые наборы врагов
// (foe-maker.js) и прочие ссылки по имени находят замену. У персонажей ничего не ломается: купленная вещь — копия
// записи в листе со своими числами, библиотека ей не нужна.
// Тип материала доспехов (ткань, кожа, кольчуга, латы — как в WoW): у вещей АвПП поле mat, у вещей GURPS —
// rules.gurpsEquip.mat (id → тип). Где тип не ясен из названия и описания, mat не ставится: такие вещи — в отчете
// notes/avpp-shop-dedupe.md, решает автор.
// Запуск: node tools/avpp-shop-dedupe.js [--dry]
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const EQ = path.join(__dirname, '..', 'app', 'systems', 'gurps4', 'lib', 'equipment.json');
const DRY = process.argv.includes('--dry');
const src = fs.readFileSync(FILE, 'utf8');
const J = JSON.parse(src);
const GE = J.rules.gurpsEquip;
const eqAll = JSON.parse(fs.readFileSync(EQ, 'utf8'));
const RU = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'systems', 'gurps4', 'lib', 'names.json'), 'utf8')).e || {};
const byId = new Map((Array.isArray(eqAll) ? eqAll : eqAll.rows || []).map(e => [e.id, e]));

// дубли: id записи GURPS → английское имя вещи, которая остается в лавке (alias)
const DUP = {
  // Shortsword (B273) — та же строка, что «Абордажная сабля» (путеводитель: «Абордажная сабля, B273»; sw cut / thr imp, СЛ 8)
  e9G9wK59iIiHleYFE: ['Shortsword', 'Абордажная сабля'],
  // Small Knife — «Метательный нож» (avg-46, base Small Knife; те же урон, СЛ 5 и вес 0,25 кг)
  eeQgU7KaAJKcO9rBW: ['Small Knife', 'Метательный нож'],
  // Bolas: в GCS две записи одной вещи (B275 и MA227); остается запись MA — в ней и бросок, и удар как цепом
  'eDvvL2vHAu58RLS-W': ['Bolas', 'Bolas'],
  // Blackjack и Sap — одна строка B271 «Blackjack or Sap» (thr cr, СЛ 7, 1 фунт); остается Blackjack
  eVyHEXKevO0LgeoW8: ['Sap', 'Blackjack'],
  // решения 12.12.2026 (notes/avpp-shop-dedupe.md, «Решения»): баклеры GCS — те же легкий, малый и средний щит B287
  // (те же цена, вес и БЗ), что щиты АвПП; варианты с шипом остаются — у АвПП таких нет
  'e8R7Aeyi-XLcBxRRR': ['Light Buckler', 'Металлический баклер'],
  'eH5da5Z6GVXJV-w6e': ['Small Buckler', 'Укрепленный тарч'],
  ebMHdVg1_8w2gfYk9: ['Medium Buckler', 'Гербовый щит'],
};
const removed = [];
for (const [id, [en, to]] of Object.entries(DUP)) {
  if (id in GE.keep) {
    removed.push({ id, en, ru: to, price: GE.keep[id] });
    delete GE.keep[id];
    if (GE.icon) delete GE.icon[id];
  }
  // alias — замена вещи GURPS по имени; запись MA у Bolas осталась с тем же именем, alias не нужен
  if (en !== to) GE.alias[en] = to;
}

// поправки данных по описанию самой вещи (числа из notes, без новых цифр)
const FIX = [];
const it = id => J.items.find(x => x.id === id);
{
  // «Одеяние из луноткани»: в описании «Тканевый доспех и рукава: СП 1, торс, пах и руки (B283)», а СП в данных не было
  const m = it('av-r105');
  if (m && !m.dr) {
    m.dr = [
      { loc: ['groin', 'torso', 'vitals'], n: 1 },
      { loc: ['arm'], n: 1 },
    ];
    FIX.push('av-r105 Одеяние из луноткани: СП 1 на торс, пах и руки (как в описании и как у «Черного одеяния из магической ткани»)');
  }
  if (m && !m.kind) {
    m.kind = 'armor';
    FIX.push('av-r105 Одеяние из луноткани: вид «доспех» (был пустой)');
  }
  const b = it('av-r97');
  if (b && !b.kind) {
    b.kind = 'armor';
    FIX.push('av-r97 Коричневое льняное одеяние: вид «доспех» (был пустой; СП 0, как Вязаная туника)');
  }
}

// решения 12.12.2026: одинаковые по числам вещи под разными именами WoW остаются вариантами (так в путеводителе),
// но с одной ценой — по более дорогой; «Каменный молот» не металл (в путеводителе без пометки «Металл») и остается дешевле
const PRICE = [
  ['avg-6', 'avg-14'], // Клеймор = Эспадон
  ['avg-34', 'avg-35'], // Старый мушкет = Мушкет дворфов
  ['avg-64', 'avg-65'], // Кирбули-жилет = Чешуйчатый жилет
];
for (const L of PRICE) {
  const xs = L.map(it).filter(Boolean),
    top = Math.max(...xs.map(x => x.value));
  for (const x of xs)
    if (x.value !== top) {
      FIX.push(`${x.id} ${x.name}: цена ${x.value} → ${top} (как у одинаковой по числам вещи)`);
      x.value = top;
    }
}
{
  // «Боевой посох» — числа шеста B273 (решение автора 12.12.2026): все режимы «Шеста», и запасной «Двуручный меч»
  const st = it('avg-7'),
    bp = it('avg-21');
  if (st && bp && JSON.stringify(st.weapons) !== JSON.stringify(bp.weapons)) {
    bp.weapons = JSON.parse(JSON.stringify(st.weapons));
    FIX.push('avg-21 Боевой посох: режимы атаки как у «Шеста» (с запасным «Двуручный меч», B273)');
  }
}
// русское имя вещи GURPS только в АвПП (GURPS4.ruName берет поле ru): двуручный меч здесь — «Клеймор»
GE.ru = Object.assign(GE.ru || {}, { eGaFQRUGwwvKMAC7r: 'Колющий клеймор' });
// тип материала по английскому названию (и описанию у вещей АвПП); порядок важен: «Platemail» — латы, а не кольчуга
// материал там, где по названию не понять (решения 12.12.2026): по составу и свойствам из данных, иначе по WoW
const MAT_SET = {
  'avg-59': 'plate', // Бригантинный комплект: «Ламинарный доспех, латные руки и ноги… B283», металл
  'avg-67': 'plate', // Бригантинный шлем: «Шлем-горшок, B284», металл
  e9Fm7uCmJf4sIInt2: 'plate', // Маска для лица: СП 4, жесткая (не Flexible), ТУ3
  'e2aCum4Em-phMWpWS': 'leather', // Сапоги: как «Темные кожаные сапоги» АвПП («Сапоги: СП 2, B284»)
  eVW6oMjhnZJN7WlQ_: 'leather', // Башмаки
  'eCTWgE9-NyG_jpylR': 'leather', // Сандалии
  eE9YDq0au3FVMOGn_: 'leather', // Меховая туника: шкура — кожевничество, как в WoW
  eViRaPM_yneZYM1ka: 'leather', // Меховая набедренная повязка
};
const MAT = [
  ['plate', /plate|corselet|breastplate|gauntlet|sollerets|barrel helm|bronze|greaves|armbands/i],
  ['mail', /mail|chain|scale|hauberk|coif/i],
  ['leather', /leather|cuirboulli|buff coat/i],
  ['cloth', /cloth|weave|knitted|linen|wool|mageweave|mooncloth|shirt/i],
];
// вещи, где тип читается только из описания АвПП
const BY_NOTE = [
  ['leather', /вареная кожа|кирбули|кожаный доспех|кожан/i],
  ['cloth', /тканев|одежда заклинателя/i],
];
const isArmor = e =>
  (e.dr && e.dr.length) || e.kind === 'armor' || (e.tags || []).some(t => /Body Armor|Limb Armor|Headgear|Gloves|Footwear/.test(t));
const matOf = (en, notes) => {
  // мех — не ткань и не выделанная кожа: решает автор
  if (/\bfur\b/i.test(en)) return '';
  for (const [k, re] of MAT) if (re.test(en)) return k;
  for (const [k, re] of BY_NOTE) if (re.test(notes || '')) return k;
  return '';
};
const open = [];
for (const x of J.items) {
  if (!isArmor(x) || x.kind === 'shield') continue;
  // материал, поставленный вручную (правилом не определяется), при повторном запуске сохраняется
  const m = MAT_SET[x.id] || matOf(x.en || '', x.notes) || x.mat || '';
  if (m) x.mat = m;
  else delete x.mat;
  if (process.argv.includes('--list')) console.log('  ', x.id, x.en, x.name, '→', m || '?');
  if (!m) open.push({ id: x.id, name: x.name, en: x.en });
}
const matWas = GE.mat || {};
GE.mat = {};
for (const id of Object.keys(GE.keep)) {
  const e = byId.get(id);
  if (!e || !isArmor(e) || (e.tags || []).includes('Shield')) continue;
  const m = MAT_SET[id] || matOf(e.name, '') || matWas[id] || '';
  if (m) GE.mat[id] = m;
  if (process.argv.includes('--list')) console.log('  ', id, e.name, RU[e.name] || '', '→', m || '?');
  if (!m) open.push({ id, name: RU[e.name] || '', en: e.name });
}

console.log('убрано из лавки:', removed.length);
removed.forEach(r => console.log('  ', r.id, r.en, '→', r.ru));
console.log('поправки:', FIX.length);
FIX.forEach(f => console.log('  ', f));
const cnt = {};
J.items.forEach(x => x.mat && (cnt[x.mat] = (cnt[x.mat] || 0) + 1));
Object.values(GE.mat).forEach(m => (cnt[m] = (cnt[m] || 0) + 1));
console.log('материал:', JSON.stringify(cnt));
console.log('без типа материала:', open.length);
open.forEach(o => console.log('  ', o.id, o.en, o.name));
if (!DRY) {
  const pretty = /^\{\s*\n/.test(src);
  fs.writeFileSync(FILE, (pretty ? JSON.stringify(J, null, 2) : JSON.stringify(J)) + (src.endsWith('\n') ? '\n' : ''));
  console.log('записано:', FILE);
}
