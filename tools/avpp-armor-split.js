// Комплекты доспехов АвПП → отдельные части по слотам фигуры (просьба автора 15.12.2026: «комплекты доспехов разбить
// на части», «разбивки чисто для вариативности»). Каждый комплект (avpp.json → items, СП на торс, руки, ноги, кисти, ступни)
// получает части: торс (с пахом), рукава, поножи, рукавицы, обувь — каждая со своим СП (то же, что у комплекта на этих местах),
// весом и ценой. Комплект остается в лавке строкой «Купить весь комплект» (поле set — id частей).
// Доли цены и веса — по ценам и весу вещей Basic Set (с. 283–284), из которых состоит комплект по его описанию
// (equipment.json GCS): «Латный комплект» = Стальная кираса + Латные руки + Латные ноги + Тяжелые рукавицы + Латные сапоги.
// Где нужной вещи в книге нет (тканевые поножи, рукава грубого кожаного комплекта) — взята ближайшая, это помечено в
// notes/avpp-armor-split.md. Цена части округляется вверх до медяка (сумма частей не ниже цены комплекта), вес — до 10 г,
// остаток веса — у торса (сумма веса равна весу комплекта).
// Повторный запуск ничего не меняет (части пересчитываются из комплекта). --dry — только показать, --md — таблица для заметки.
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'app', 'systems', 'avpp', 'lib', 'avpp.json');
const EQ = path.join(__dirname, '..', 'app', 'systems', 'gurps4', 'lib', 'equipment.json');
const DRY = process.argv.includes('--dry');
const MD = process.argv.includes('--md');
const J = JSON.parse(fs.readFileSync(FILE, 'utf8'));
// рисунок части по ее виду и материалу комплекта (замечание 15.12.2026: у рукавов, рукавиц, поножей и обуви стояла картинка
// всего комплекта) — из app/assets/items; где подходящего рисунка нет (тканевые и кожаные поножи, торс), остается рисунок комплекта
const MATK = {
  'avg-50': 'cloth',
  'avg-51': 'cloth',
  'avg-52': 'leather',
  'avg-53': 'leather',
  'avg-54': 'leather',
  'avg-55': 'leather',
  'avg-56': 'scale',
  'avg-57': 'scale',
  'avg-58': 'mail',
  'avg-59': 'brig',
  'avg-60': 'plate',
};
const PART_ART = {
  arm: {
    cloth: 'sleeves-cloth',
    leather: 'bracers-leather',
    scale: 'bracers-steel',
    mail: 'sleeves-mail',
    brig: 'bracers-steel',
    plate: 'bracers-steel',
  },
  hand: {
    cloth: 'gloves-cloth',
    leather: 'gloves-leather',
    scale: 'gauntlets-scale',
    mail: 'gloves-mail',
    brig: 'gloves-studded',
    plate: 'gauntlets-plate',
  },
  leg: { scale: 'legs-greaves', mail: 'legs-greaves', brig: 'legs-greaves', plate: 'legs-greaves' },
  foot: {
    cloth: 'boots-padded',
    leather: 'boots-leather',
    scale: 'boots-studded',
    mail: 'boots-mail',
    brig: 'boots-studded',
    plate: 'boots-plate',
  },
};
const partIcon = (sid, k) => {
  const n = (PART_ART[k] || {})[MATK[sid]];
  if (n && !fs.existsSync(path.join(__dirname, '..', 'app', 'assets', 'items', n + '.webp'))) throw new Error('нет рисунка ' + n);
  return n ? `assets/items/${n}.webp` : '';
};
const eqAll = JSON.parse(fs.readFileSync(EQ, 'utf8'));
const LIB = new Map();
(function walk(a) {
  for (const x of a || []) {
    if (x && x.name && !LIB.has(x.name)) LIB.set(x.name, x);
    if (x && x.children) walk(x.children);
  }
})(Array.isArray(eqAll) ? eqAll : eqAll.rows || []);

// слоты фигуры (sheet-gurps-inv.js SLOTS: «Тело», «Руки», «Кисти», «Ноги», «Ступни»): ключ, части тела СП, слово в названии,
// английское слово, тег GCS
const SLOT = {
  body: { loc: ['torso', 'vitals', 'groin'], ru: 'торс', en: 'torso', tag: 'Body Armor', where: 'торс и пах' },
  arm: { loc: ['arm'], ru: 'рукава', en: 'sleeves', tag: 'Limb Armor', where: 'руки' },
  hand: { loc: ['hand'], ru: 'рукавицы', en: 'gloves', tag: 'Gloves', where: 'кисти' },
  leg: { loc: ['leg'], ru: 'поножи', en: 'leggings', tag: 'Limb Armor', where: 'ноги' },
  foot: { loc: ['foot'], ru: 'обувь', en: 'footwear', tag: 'Footwear', where: 'ступни' },
};
const ORDER = ['body', 'arm', 'hand', 'leg', 'foot'];
// состав комплекта по его описанию: слот → вещь Basic Set (название в GCS); «*» — такой вещи в книге нет, взята ближайшая
const KIT = {
  // «Тканевый доспех, рукава, поножи, обувь, B283»
  'avg-50': { body: 'Cloth Armor', arm: 'Cloth Sleeves', leg: '*Cloth Sleeves', foot: 'Shoes' },
  'avg-51': { body: 'Cloth Armor', arm: 'Cloth Sleeves', leg: '*Cloth Sleeves', foot: 'Shoes' },
  // «Кожаная куртка, кожаные штаны, обувь, B283»: куртка закрывает торс и руки — рукава по Leather Leggings
  'avg-52': { body: 'Leather Jacket', arm: '*Leather Leggings', leg: 'Leather Pants', foot: 'Shoes' },
  // «Кожаный доспех, рукава и поножи из толстой кожи, сапоги, B283»
  'avg-53': { body: 'Leather Armor', arm: 'Heavy Leather Sleeves', leg: 'Heavy Leather Leggings', foot: 'Boots' },
  'avg-54': { body: 'Leather Armor', arm: 'Heavy Leather Sleeves', leg: 'Heavy Leather Leggings', foot: 'Boots' },
  // «Легкая чешуя, рукава из толстой кожи, юбка с заклепками, сапоги, B283»
  'avg-55': { body: 'Light Scale Armor', arm: 'Heavy Leather Sleeves', leg: 'Studded Leather Skirt', foot: 'Boots' },
  // «Как Комплект из вареной кожи (кирбули), avg-55»
  'av-r96': { body: 'Light Scale Armor', arm: 'Heavy Leather Sleeves', leg: 'Studded Leather Skirt', foot: 'Boots' },
  // «Легкая чешуя, рукава и поножи из толстой кожи, рукавицы, сапоги, B283»
  'avg-56': { body: 'Light Scale Armor', arm: 'Heavy Leather Sleeves', hand: 'Gauntlets', leg: 'Heavy Leather Leggings', foot: 'Boots' },
  // «Чешуйчатый доспех, рукава и поножи, рукавицы, сапоги, B283»
  'avg-57': { body: 'Scale Armor', arm: 'Scale Sleeves', hand: 'Gauntlets', leg: 'Scale Leggings', foot: 'Boots' },
  // «Кольчуга до колен, кольчужные рукава и поножи, рукавицы, сапоги, B283»
  'avg-58': { body: 'Mail Hauberk', arm: 'Mail Sleeves', hand: 'Gauntlets', leg: 'Mail Leggings', foot: 'Boots' },
  // «Ламинарный доспех, латные руки и ноги, рукавицы, латные сапоги, B283»
  'avg-59': { body: 'Steel Laminate Plate', arm: 'Plate Arms', hand: 'Gauntlets', leg: 'Plate Legs', foot: 'Sollerets' },
  // «Стальная кираса, латные руки и ноги, тяжелые рукавицы, латные сапоги, B283»
  'avg-60': { body: 'Steel Corselet', arm: 'Plate Arms', hand: 'Heavy Gauntlets', leg: 'Plate Legs', foot: 'Sollerets' },
};

const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
const lbOf = w => {
  const m = String(w || '').match(/([\d.,]+)\s*(kg|lb)?/i);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.'));
  return /kg/i.test(m[2] || '') ? n / 0.45359237 : n;
};
const ruNum = n => String(Math.round(n * 1000) / 1000).replace('.', ',');
const spTxt = dr => {
  const all = dr.filter(z => !z.spec).reduce((s, z) => s + (Number(z.n) || 0), 0),
    cr = dr.filter(z => z.spec).reduce((s, z) => s + (Number(z.n) || 0), 0);
  return cr ? `${all}/${all + cr}` : String(all);
};

const items = J.items;
const byId = new Map(items.map(x => [x.id, x]));
const rows = [];
let added = 0,
  changed = 0;
for (const [sid, kit] of Object.entries(KIT)) {
  const S = byId.get(sid);
  if (!S) throw new Error('нет комплекта ' + sid);
  const slots = ORDER.filter(k => kit[k]);
  // доли: цена и вес вещей Basic Set по слотам
  const base = slots.map(k => {
    const nm = kit[k].replace(/^\*/, ''),
      e = LIB.get(nm);
    if (!e) throw new Error('нет вещи Basic Set ' + nm);
    return { k, nm, star: kit[k].startsWith('*'), v: num(e.value), w: lbOf(e.weight) };
  });
  const sv = base.reduce((s, b) => s + b.v, 0),
    sw = base.reduce((s, b) => s + b.w, 0),
    setV = num(S.value),
    kg = /kg/i.test(S.weight);
  // вес в сотых долях килограмма или фунта: остаток — торсу
  const unitN = Math.round(parseFloat(S.weight) * 100);
  const wParts = base.map(b => Math.floor((unitN * b.w) / sw));
  wParts[0] += unitN - wParts.reduce((s, x) => s + x, 0);
  const ids = [];
  base.forEach((b, i) => {
    const sl = SLOT[b.k],
      id = `${sid}-${b.k}`,
      dr = (S.dr || []).map(z => ({ ...z, loc: (z.loc || []).filter(l => sl.loc.includes(l)) })).filter(z => z.loc.length),
      value = Math.ceil(((setV * b.v) / sv) * 100 - 1e-6) / 100,
      weight = `${wParts[i] / 100} ${kg ? 'kg' : 'lb'}`;
    if (!dr.length) throw new Error(`${sid}: у комплекта нет СП на ${sl.where}`);
    const o = {
      id,
      name: `${S.name}: ${sl.ru}`,
      en: `${S.en}: ${sl.en}`,
      grp: S.grp,
      value,
      cur: S.cur,
      weight,
      notes: `СП ${spTxt(dr)}; Защищает ${sl.where}; Вес ${ruNum(wParts[i] / 100)} ${kg ? 'кг' : 'фунта'}; часть комплекта «${S.name}»`,
      tags: [...new Set([...(S.tags || []).filter(t => !/Armor$/.test(t)), sl.tag])],
      tl: S.tl,
      src: S.src,
      reference: S.reference,
      kind: 'armor',
      icon: partIcon(sid, b.k) || S.icon,
      dr,
      mat: S.mat,
      part: { of: sid, k: b.k },
    };
    if (S.wowId) o.wowId = S.wowId;
    ids.push(id);
    rows.push({
      set: S.name,
      part: o.name,
      basis: (b.star ? '*' : '') + b.nm,
      bv: b.v,
      bw: b.w,
      v: value,
      w: o.weight,
      sp: spTxt(dr),
      setV,
      setW: S.weight,
    });
    const old = byId.get(id);
    if (!old) {
      items.splice(items.indexOf(byId.get(ids.length > 1 ? ids[ids.length - 2] : sid)) + 1, 0, o);
      byId.set(id, o);
      added++;
    } else if (JSON.stringify(old) !== JSON.stringify(o)) {
      Object.keys(old).forEach(k => delete old[k]);
      Object.assign(old, o);
      changed++;
    }
  });
  if (JSON.stringify(S.set) !== JSON.stringify(ids)) {
    S.set = ids;
    changed++;
  }
}

if (MD) {
  console.log('| Комплект | Часть | Основа доли (Basic Set) | Цена основы, $ | Вес основы, фунты | Цена части | Вес части | СП |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows)
    console.log(
      `| ${r.set} (${String(r.setV).replace('.', ',')}с, ${r.setW}) | ${r.part} | ${r.basis} | ${r.bv} | ${r.bw} | ${String(r.v).replace('.', ',')}с | ${r.w} | ${r.sp} |`
    );
}
console.log(`частей добавлено: ${added}, изменено записей: ${changed}`);
if (!DRY && (added || changed)) fs.writeFileSync(FILE, JSON.stringify(J));
