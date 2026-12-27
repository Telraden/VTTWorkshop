// Добыча для генераторов ведущего (rgen.js). По системам (ответ автора 21.12.2026):
// D&D — таблицы волшебных предметов из файла автора (systems/dnd2024/lib/magic-tables.json, сборка tools/dnd-magic-tables.js;
// в таблицах только записи из данных SRD, прочие при броске перебрасываются); PF2e — «Party Treasure by Level»
// (GM Core, табл. 10-9, с. 59); GURPS и АвПП — свои варианты от стартовых денег по ТУ (GURPS4.startMoney: Basic Set,
// с. 27; у АвПП — стартовая сумма системы) и цен лавки (решение автора: «для гурпса и авпп — надо сделать варики самому»).
// Карманы и добыча с врага в D&D и PF2e — условные: вещи компендиума и сумма по их ценам, таблиц для них в данных нет.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';

const one = L => L[Math.floor(Math.random() * L.length)];
const d = n => 1 + Math.floor(Math.random() * n);
const dice = (k, n) => Array.from({ length: k }, () => d(n)).reduce((a, b) => a + b, 0);
const num = v => {
  const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
  return isFinite(n) ? n : 0;
};
const hasCat = (e, re) => (e.cats || []).some(c => re.test(c));
const prop = (e, k) => ((e.props || []).find(p => p[0] === k) || [])[1] || '';
const itemTxt = x => x.e.name + (prop(x.e, 'Цена') ? ` (${prop(x.e, 'Цена')})` : '');
const isMagic = x => hasCat(x.e, /^Магические предметы/);
// у АвПП — монетами, как в лавке: «60м», а не «0,6 с»
const money = (A, v) =>
  G$.GURPS4 && G$.GURPS4.mrule(A.S) ? G$.GURPS4.coins(v) : `${G$.Shop.fmt(Math.round(v * 100) / 100)} ${G$.Shop.unit(A.S)}`;
// вещи, которые бывают добычей: без денег, услуг, жилья, ездовых животных и чар
function pool(st, A) {
  return A.all.filter(x => {
    if (x.p <= 0 || isMagic(x)) return false;
    if (hasCat(x.e, /^Money|Услуги|Ездовые животные|Наложение чар|жилье/)) return false;
    if ((st.sys === 'gurps4' || st.sys === 'avpp') && x.r.tl != null && num(x.r.tl) > st.tl) return false;
    if (st.sys === 'pf2e' && num(x.r.lvl) > st.lvl) return false;
    return true;
  });
}
const band = (L, a, b) => {
  const s = [...L].sort((x, y) => x.p - y.p),
    i = Math.floor(s.length * a),
    j = Math.max(i + 1, Math.ceil(s.length * b));
  return s.slice(i, j);
};
// в пределах цены; если пусто — ближайшие по цене
const inPrice = (L, lo, hi) => {
  const r = L.filter(x => x.p >= lo && x.p <= hi);
  if (r.length) return r;
  const m = (lo + hi) / 2;
  return [...L].sort((a, b) => Math.abs(a.p - m) - Math.abs(b.p - m)).slice(0, 10);
};

export const MODES = sys =>
  sys === 'gurps4' || sys === 'avpp'
    ? [
        ['pocket', 'Карманы'],
        ['foe', 'Добыча с врага'],
        ['cache', 'Тайник'],
        ['hoard', 'Сокровищница'],
      ]
    : sys === 'pf2e'
      ? [
          ['lvl', 'Сокровища уровня'],
          ['pocket', 'Карманы (условно)'],
          ['foe', 'Добыча с врага (условно)'],
        ]
      : [
          ['magic', 'Волшебный предмет'],
          ['pocket', 'Карманы (условно)'],
          ['foe', 'Добыча с врага (условно)'],
        ];
export const NOTE = sys =>
  sys === 'gurps4' || sys === 'avpp'
    ? 'Свои варианты от стартовых денег по ТУ и цен лавки: это не правило книги.'
    : sys === 'pf2e'
      ? 'Сокровища уровня — по таблице 10-9 GM Core (с. 59): что дать отряду за уровень. Карманы и добыча с врага — условные.'
      : 'Волшебный предмет — по таблицам автора, только предметы SRD. Карманы и добыча с врага — условные.';
export const TTL = {
  pocket: 'Карманы',
  foe: 'Добыча с врага',
  cache: 'Тайник',
  hoard: 'Сокровищница',
  lvl: 'Сокровища уровня',
  magic: 'Волшебный предмет',
};

// ---------- GURPS и АвПП: свои варианты ----------
// W — стартовые деньги персонажа среднего богатства на этом ТУ (у АвПП — стартовая сумма системы)
const ARMS = /^(Melee Weapon|Missile Weapon|Body Armor|Limb Armor|Shield|Headgear)$/;
const BREW = /^(Potion|Ointment|Pastille|Alchemy|Зелья и эликсиры)/;
export const GURPS_VARIANTS = [
  ['Карманы', 'монеты W × 1d6 / 100; в половине случаев одна вещь дешевле W / 20'],
  ['Добыча с врага', 'монеты W × 2d6 / 100; одно оружие или часть доспеха дешевле W / 2'],
  ['Тайник', 'монеты W × 3d6 / 20; 1d3 вещи по цене от W / 20 до W'],
  ['Сокровищница', 'монеты W × 2d6 / 2; 1d4+1 вещей по цене от W / 4 до 5 × W; одно зелье или эликсир'],
];
function gurpsLoot(st, A) {
  const P = pool(st, A),
    W = G$.GURPS4.startMoney(A.S, { tl: st.tl }) || 1000,
    L = [];
  let c;
  if (st.loot === 'pocket') {
    c = (W * d(6)) / 100;
    if (Math.random() < 0.5) L.push(itemTxt(one(inPrice(P, 0, W / 20))));
  } else if (st.loot === 'foe') {
    c = (W * dice(2, 6)) / 100;
    const arms = P.filter(x => hasCat(x.e, ARMS));
    L.push(itemTxt(one(inPrice(arms.length ? arms : P, 0, W / 2))));
  } else if (st.loot === 'cache') {
    c = (W * dice(3, 6)) / 20;
    const Q = inPrice(P, W / 20, W);
    for (let i = d(3); i > 0; i--) L.push(itemTxt(one(Q)));
  } else {
    c = (W * dice(2, 6)) / 2;
    const Q = inPrice(P, W / 4, W * 5);
    for (let i = d(4) + 1; i > 0; i--) L.push(itemTxt(one(Q)));
    const B = P.filter(x => hasCat(x.e, BREW));
    if (B.length) L.push(itemTxt(one(B)));
  }
  L.push('монеты: ' + money(A, c));
  return L;
}

// ---------- условные карманы и добыча с врага (D&D, PF2e) ----------
function plainLoot(st, A) {
  const P = pool(st, A);
  if (!P.length) return null;
  const [Q, n, k] = st.loot === 'pocket' ? [band(P, 0, 0.3), d(3), d(6)] : [band(P, 0.25, 0.75), d(2), dice(2, 6)];
  const L = Array.from({ length: n }, () => itemTxt(one(Q)));
  // сумма: k × нижняя цена выборки, не меньше 1
  const base = [...Q].sort((a, b) => a.p - b.p)[Math.floor(Q.length * 0.1)].p || 1;
  L.push('монеты: ' + money(A, Math.max(1, Math.round(k * base))));
  return L;
}

// ---------- PF2e: GM Core, табл. 10-9 «Party Treasure by Level» (отряд из 4 персонажей) ----------
const PF_CUR = [40, 70, 120, 200, 320, 500, 720, 1000, 1400, 2000, 2800, 4000, 6000, 9000, 13000, 20000, 30000, 48000, 80000, 140000],
  PF_ADD = [10, 18, 30, 50, 80, 125, 180, 250, 350, 500, 700, 1000, 1500, 2250, 3250, 5000, 7500, 12000, 20000, 35000];
export function pfRow(L) {
  L = Math.max(1, Math.min(20, L));
  if (L === 1)
    return {
      perm: [
        [2, 2],
        [1, 2],
      ],
      cons: [
        [2, 2],
        [1, 3],
      ],
      cur: 40,
      add: 10,
    };
  if (L === 2)
    return {
      perm: [
        [3, 2],
        [2, 2],
      ],
      cons: [
        [3, 2],
        [2, 2],
        [1, 2],
      ],
      cur: 70,
      add: 18,
    };
  if (L === 20)
    return {
      perm: [[20, 4]],
      cons: [
        [20, 4],
        [19, 2],
      ],
      cur: PF_CUR[19],
      add: PF_ADD[19],
    };
  return {
    perm: [
      [L + 1, 2],
      [L, 2],
    ],
    cons: [
      [L + 1, 2],
      [L, 2],
      [L - 1, 2],
    ],
    cur: PF_CUR[L - 1],
    add: PF_ADD[L - 1],
  };
}
const pfCons = x => (x.r.traits || []).includes('consumable');
// редкие и уникальные — только по выбору ведущего, в случайную добычу не идут
function pfPick(A, lvl, cons) {
  const ok = x => x.p > 0 && !['rare', 'unique'].includes(x.r.rar) && pfCons(x) === cons;
  // постоянные 1-го уровня — по совету GM Core: доспехи, оружие и снаряжение Player Core за 10–20 зм
  if (!cons && lvl === 1) {
    const B = A.all.filter(x => ok(x) && num(x.r.lvl) <= 1 && !(x.r.traits || []).includes('magical') && x.p >= 10 && x.p <= 20);
    if (B.length) return one(B);
  }
  for (let l = lvl; l >= 0; l--) {
    const B = A.all.filter(x => ok(x) && num(x.r.lvl) === l);
    if (B.length) return one(B);
  }
  return null;
}
function pfLoot(st, A) {
  const L = Math.max(1, Math.min(20, st.lvl || 1)),
    R = pfRow(L),
    n = Math.max(1, Math.min(8, st.pcs || 4)),
    perm = R.perm.flatMap(([l, k]) => Array(k).fill(l)),
    cons = R.cons.flatMap(([l, k]) => Array(k).fill(l));
  // больше четырех: на каждого — постоянный предмет уровня отряда или на 1 выше, два расходных (уровня и на 1 выше)
  for (let i = 4; i < n; i++) {
    perm.push(L + (Math.random() < 0.5 ? 0 : 1));
    cons.push(L, Math.min(20, L + 1));
  }
  // меньше четырех: столько же убирается
  for (let i = n; i < 4; i++) {
    perm.pop();
    cons.pop();
    cons.pop();
  }
  const cur = R.cur + R.add * (n - 4);
  const lines = [];
  const add = (lv, c) => {
    const x = pfPick(A, Math.min(20, lv), c);
    if (x) lines.push(`${x.e.name} (ур. ${num(x.r.lvl)}${prop(x.e, 'Цена') ? ', ' + prop(x.e, 'Цена') : ''})`);
  };
  perm.forEach(l => add(l, false));
  const pN = lines.length;
  cons.forEach(l => add(l, true));
  return [
    `постоянные: ${lines.slice(0, pN).join('; ') || 'нет'}`,
    `расходные: ${lines.slice(pN).join('; ') || 'нет'}`,
    `монеты и ценности: ${G$.Shop.fmt(Math.max(0, cur))} зм`,
  ];
}

// ---------- D&D: таблицы волшебных предметов (файл автора) ----------
let MT = null;
const RAR_ID = {
  Common: 'common',
  Uncommon: 'uncommon',
  Rare: 'rare',
  'Very Rare': 'veryrare',
  Legendary: 'legendary',
  Artifact: 'artifact',
};
const RAR_RU = {
  common: 'обычный',
  uncommon: 'необычный',
  rare: 'редкий',
  veryrare: 'очень редкий',
  legendary: 'легендарный',
  artifact: 'артефакт',
};
const rowOf = (T, r) => (T || []).find(([lo, hi]) => r >= lo && r <= hi);
// бросок d100 по таблице; записи вне SRD перебрасываются
function rollT(T) {
  if (!T || !T.some(r => !r[2].x)) return null;
  for (let i = 0; i < 200; i++) {
    const w = rowOf(T, d(100));
    if (w && !w[2].x) return w[2];
  }
  return null;
}
const byId = async (sys, id) => (await G$.RGen._items(sys)).all.find(x => x.e.id === id) || null;
async function spellName(id) {
  const S = await G$.Sys.get('dnd2024'),
    e = (await G$.Rules.elements(S)).find(x => x.type === 'spell' && x.id === id);
  return e ? e.name : id;
}
const norm = s =>
  String(s)
    .toLowerCase()
    .replace(/armour/g, 'armor')
    .replace(/-/g, ' ')
    .trim();
// основа оружия или доспеха: первая строка описания SRD — «Weapon (Glaive, Greatsword…)», «Armor (Any Light…)»
async function baseOf(x) {
  const m = String(x.r.desc || '')
    .split('\n')[0]
    .match(/^(Weapon|Armor)\s*\((.+)\)/);
  if (!m) return '';
  const what = m[2],
    arms = m[1] === 'Weapon',
    T = MT.tables;
  let tb = arms ? T.weapons : T.armor;
  if (/^Any Ammunition|^Shield|^(Uncommon|Rare|Very Rare)$/.test(what)) return '';
  const eq = await Promise.all((tb || []).map(r => (r[2].e ? byId('dnd2024', r[2].e) : null)));
  let rows = (tb || []).map((r, i) => [r, eq[i]]).filter(([, e]) => e);
  if (/^Any Melee/.test(what)) rows = rows.filter(([, e]) => hasCat(e.e, /ближнего боя/));
  else if (/^Any Medium or Heavy/.test(what)) rows = rows.filter(([, e]) => hasCat(e.e, /Средн|Тяжел/) && !/^hide/.test(e.e.id));
  else if (!/^Any/.test(what)) {
    const want = what
      .split(/,\s*|\s+or\s+/)
      .map(s => norm(s.replace(/^or\s+/, '')))
      .filter(Boolean);
    // у автора — свои таблицы для наборов мечей
    for (const k of ['swords', 'swords2']) {
      const S = T[k] || [];
      const sn = await Promise.all(S.map(r => byId('dnd2024', r[2].e)));
      if (sn.length && sn.length === want.length && sn.every(e => e && want.includes(norm(e.r.name)))) rows = S.map((r, i) => [r, sn[i]]);
    }
    if (!rows.every(([, e]) => want.includes(norm(e.r.name)))) rows = rows.filter(([, e]) => want.includes(norm(e.r.name)));
    if (!rows.length) {
      const all = (await G$.RGen._items('dnd2024')).all.filter(e => want.includes(norm(e.r.name)) && !isMagic(e));
      return all.length ? one(all).e.name : '';
    }
  }
  if (!rows.length) return '';
  // вес строки — ее ширина на d100
  const tot = rows.reduce((a, [r]) => a + (r[1] - r[0] + 1), 0);
  let k = Math.random() * tot;
  for (const [r, e] of rows) if ((k -= r[1] - r[0] + 1) < 0) return e.e.name;
  return rows[0][1].e.name;
}
async function magicTxt(key, depth = 0) {
  MT = MT || (await api.assetJson('systems/dnd2024/lib/magic-tables.json'));
  const ref = rollT(MT.tables[key]);
  const rar = key.split('/')[0];
  if (!ref) {
    // таблицы без записей SRD (обычные постоянные) — предмет той же редкости и вида из данных SRD
    const A = await G$.RGen._items('dnd2024'),
      lab = Object.keys(RAR_ID).find(k => RAR_ID[k] === rar),
      cons = x => /Зелья|Свитки|Боеприпас/i.test((x.e.cats || []).join('|')) || /^(Potion|Spell Scroll|Ammunition|Oil|Dust)/.test(x.r.name),
      want = key.endsWith('/cons'),
      L = A.all.filter(x => isMagic(x) && String(x.r.rarity || '').startsWith(lab) && !/ or /.test(String(x.r.rarity)) && cons(x) === want);
    return L.length
      ? `${one(L).e.name} (${RAR_RU[rar]}; в таблице нет предметов SRD, взят из данных)`
      : `в данных SRD нет предметов: ${RAR_RU[rar]}, ${want ? 'расходный' : 'постоянный'}`;
  }
  if (ref.up && depth < 3) return magicTxt(ref.up, depth + 1);
  if (ref.scroll) {
    const s = rollT(MT.tables['scroll/' + ref.scroll]),
      sc = await byId('dnd2024', 'spell-scroll');
    return `${sc ? sc.e.name : 'Spell Scroll'}: ${s ? await spellName(s.s) : '—'} (${ref.scroll} круг; ${RAR_RU[rar]})`;
  }
  const x = await byId('dnd2024', ref.m);
  if (!x) return ref.m;
  const b = await baseOf(x);
  return `${x.e.name}${ref.v ? ' — ' + ref.v : ''}${b ? ' (' + b + ')' : ''} (${RAR_RU[rar]})`;
}
export const DND_KIND = [
  ['any', 'любой'],
  ['cons', 'расходный и малый'],
  ['perm', 'постоянный'],
];
export const DND_RAR = [
  ['common', 'обычный'],
  ['uncommon', 'необычный'],
  ['rare', 'редкий'],
  ['veryrare', 'очень редкий'],
  ['legendary', 'легендарный'],
];
async function dndLoot(st) {
  // у обычных постоянных предметов в данных SRD нет — только расходные
  const k = st.mr === 'common' ? 'cons' : st.mk === 'any' ? (Math.random() < 0.5 ? 'cons' : 'perm') : st.mk || 'perm';
  return [await magicTxt(`${st.mr || 'uncommon'}/${k}`)];
}

export async function genLoot(st, A) {
  const m = MODES(st.sys).some(x => x[0] === st.loot) ? st.loot : MODES(st.sys)[0][0];
  let L;
  if (st.sys === 'gurps4' || st.sys === 'avpp') L = gurpsLoot({ ...st, loot: m }, A);
  else if (m === 'lvl') L = pfLoot(st, A);
  else if (m === 'magic') L = await dndLoot(st);
  else L = plainLoot({ ...st, loot: m }, A);
  if (!L) return { text: 'В данных системы нет подходящих вещей.' };
  return { title: TTL[m], text: L.join('; ') };
}
