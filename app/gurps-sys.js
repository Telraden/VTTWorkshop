import { GURPS4, WT_VER } from './gurps-core.js';
import { HTM, clone, esc, icon, uid } from './util.js';
import { sysCap } from './sys-ui.js';
import { G$ } from './reg.js';
import { Schema } from './char-schema.js';
import * as GNames from './gurps-names.js';
// GURPS: общий интерфейс систем — полоски токена, деньги, «взять», переименования и переносы данных АвПП, проверки, быстрый лист
// VTT Workshop © Sardor Isakhodjaev. Вынесено из gurps-core.js (tools/split-tail.js).
// --- общий интерфейс систем (см. systems.js): полоски токена, книга для компендиума, «взять», деньги ---
// цвета запасов сил: у каждого запаса свой, чтобы на токене и в листе они не сливались с ЕУ и друг с другом
const RES_COL = {
  Мана: '#4a8fe7',
  Ярость: '#e0603a',
  'Сила Света': '#f1c75b',
  Концентрация: '#5cc9a7',
  Кураж: '#e6c84a',
  Водоворот: '#38bdf8',
  'Осколки души': '#a98bff',
  'Украденная мана': '#b48cff',
};
GURPS4.resColor = n => RES_COL[String(n || '').trim()] || '#7aa7ff';
GURPS4.bars = (S, d) => {
  const K = GURPS4.calc(d);
  return [
    { v: K.hp - (d.hpLost || 0), max: K.hp, color: '#ef4a5f', n: 'ЕЖ', k: 'hp' },
    { v: K.fp - (d.fpLost || 0), max: K.fp, color: '#4cc98a', n: 'ЕУ', k: 'fp' },
    // запасы сил и свои ресурсы с отметкой «на токене» (лист → «Ресурсы»): отдельные полосы, не часть ЕУ
    ...(d.res || [])
      .filter(r => r.bar && Number(r.max) > 0)
      .map(r => ({ v: Number(r.v) || 0, max: Number(r.max), color: GURPS4.resColor(r.name), n: r.name, k: 'res:' + r.name })),
  ];
};
GURPS4.moneyFor = S => {
  const r = GURPS4.mrule(S);
  if (!r) return GURPS4.money;
  return {
    unit: r.unit,
    price: it => GURPS4.priceOf(S, it),
    wallet: d => GURPS4.coins(d.money),
    pay(d, cost0) {
      // платят целыми медяками: покупка дешевле 1м стоит 1м (5 льняных материалов — 1м, один — тоже 1м)
      const cost = cost0 > 0 ? Math.max(0.01, Math.ceil(cost0 * 100 - 1e-6) / 100) : 0,
        have = Number(d.money) || 0;
      if (have < cost) return { ok: false, text: `Не хватает ${GURPS4.coins(cost - have)}` };
      d.money = Math.round((have - cost) * 100) / 100;
      return { ok: true, text: GURPS4.coins(cost) };
    },
  };
};
GURPS4.money = {
  unit: '$',
  price: it => Number(String(it.value ?? '').replace(/[^\d.]/g, '')) || 0,
  wallet: d => '$' + (Number(d.money) || 0),
  pay(d, cost) {
    const have = Number(d.money) || 0;
    if (have < cost) return { ok: false, text: `Не хватает $${Math.round((cost - have) * 100) / 100}` };
    d.money = Math.round((have - cost) * 100) / 100;
    return { ok: true, text: `$${cost}` };
  },
};
GURPS4.take = (S, c, e) => {
  if (!e.raw) return false;
  const d = c.data;
  const o = clone(e.raw);
  delete o.src;
  o.id = uid();
  const k = e.type === 'trait' ? 'traits' : e.type === 'item' ? 'equip' : e.type === 'spell' ? 'spells' : 'skills';
  if (k === 'traits' && (o.can_level || o.points_per_level)) o.levels = 1;
  // та же уровневая черта уже есть (в том числе из шаблона класса): уровни складываются в одну запись, второй записи нет
  if (k === 'traits' && GURPS4.mergeLeveled && GURPS4.mergeLeveled(d, o)) return true;
  if (k === 'equip') {
    o.qty = 1;
    o.equipped = true;
  }
  if (k === 'skills' || k === 'spells') o.points = 1;
  (d[k] = d[k] || []).push(o);
  GURPS4.applyReplace(d, k, o);
  return true;
};
// Устаревшие русские названия предметов АвПП (setting.renames: id → прежние названия). По id записи — всегда; без id библиотеки — по названию,
// только если оно однозначное: не совпадает с нынешним названием другого предмета («Слабое лечебное зелье» и «Толстая кожа» без id не трогаются).
const REN_SKIP = ['Сумка'];
const renIdx = S => {
  const X = (S.lib || {}).setting,
    R = (X && X.renames) || null;
  if (!R) return null;
  if (S._renIdx && S._renIdx.R === R) return S._renIdx;
  const cur = new Map(((S.lib || {}).equipment || []).map(e => [e.id, e.name])),
    now = new Set(cur.values()),
    cnt = new Map();
  Object.values(R).forEach(L => L.forEach(n => cnt.set(n, (cnt.get(n) || 0) + 1)));
  const byName = new Map();
  for (const [id, L] of Object.entries(R))
    for (const n of L) if (cnt.get(n) === 1 && !now.has(n) && !REN_SKIP.includes(n) && cur.has(id)) byName.set(n, id);
  return (S._renIdx = { R, cur, byName });
};
// новое название для записи (или '' — менять не надо)
GURPS4.renamed = (S, it) => {
  const I = renIdx(S);
  // записи из файлов GCS и gmentor (gcs) не трогаются: их название должно совпадать с файлом
  if (!I || !it || it.gcs || typeof it.name !== 'string') return '';
  if (it.id && I.cur.has(it.id)) return (I.R[it.id] || []).includes(it.name) ? I.cur.get(it.id) : '';
  const id = I.byName.get(it.name);
  return id ? I.cur.get(id) : '';
};
GURPS4.renameList = (S, L) => {
  let n = 0;
  for (const it of L || []) {
    const nm = GURPS4.renamed(S, it);
    if (nm) {
      it.name = nm;
      n++;
    }
  }
  return n;
};
// вес вещей, исправленный в данных АвПП: английское название → [прежние значения, новое]. Вес, который правили вручную, остается
// 1 — «Камень возвращения» 0,5 кг; 2 — нитки, тотемы, кольца, подвески, перчатки, пыль и субстанция (решение автора 14.12.2026,
// вес по аналогии — notes/avpp-zero-weight.md). Номер растет — прежние персонажи проверяются еще раз
const Z = ['', '0', '0 kg', '0 lb'];
const WT_FIX = {
  Hearthstone: [Z, '0.5 kg'],
  'Coarse Thread': [Z, '0.05 kg'],
  'Fine Thread': [Z, '0.05 kg'],
  'Silken Thread': [Z, '0.05 kg'],
  'Heavy Silken Thread': [Z, '0.05 kg'],
  'Rune Thread': [Z, '0.05 kg'],
  'Strange Dust': [Z, '0.1 kg'],
  'Lesser Magic Essence': [Z, '0.1 kg'],
  'Braided Copper Ring': [Z, '0.05 kg'],
  'Earth Totem': [Z, '0.5 kg'],
  'Fire Totem': [Z, '0.5 kg'],
  'Water Totem': [Z, '0.5 kg'],
  'Air Totem': [Z, '0.5 kg'],
  'Malachite Pendant': [Z, '0.1 kg'],
  'Tigerseye Band': [Z, '0.05 kg'],
  'Ring of Silver Might': [Z, '0.05 kg'],
  'Pendant of the Agate Shield': [Z, '0.1 kg'],
  'Heavy Jade Ring': [Z, '0.05 kg'],
  'Golden Dragon Ring': [Z, '0.05 kg'],
  'Engraved Truesilver Ring': [Z, '0.05 kg'],
  'Ruby Pendant of Fire': [Z, '0.1 kg'],
  'Simple Opal Ring': [Z, '0.05 kg'],
  "Hillman's Leather Gloves": [Z, '0.1 kg'],
  'Heavy Linen Gloves': [Z, '0.1 kg'],
};
GURPS4.migrateWeights = d => {
  d.wtMig = WT_VER;
  let n = 0;
  for (const it of d.equip || []) {
    const f = it && !it.gcs && WT_FIX[it.en];
    if (f && f[0].includes(it.weight == null ? '' : String(it.weight).trim())) {
      it.weight = f[1];
      n++;
    }
  }
  return n;
};
// разовая замена названий в снаряжении (контейнеры — тоже записи снаряжения) и в сохраненных рецептах персонажа
GURPS4.migrateNames = (S, d) => {
  if (!renIdx(S)) return 0;
  d.nameMig = 1;
  let n = GURPS4.renameList(S, d.equip);
  for (const r of d.recipes || []) {
    const nm = GURPS4.renamed(S, { id: r.item, name: r.name });
    if (nm) {
      r.name = nm;
      n++;
    }
    (r.ings || []).forEach(g => {
      const x = GURPS4.renamed(S, { name: g[0] });
      if (x) {
        g[0] = x;
        n++;
      }
    });
  }
  return n;
};
// Деньги АвПП разделены на 10 (0.042g): у прежнего персонажа кошелек и цены вещей в снаряжении делятся на 10 один раз,
// вещь из библиотеки берет нынешнюю цену. Новый персонаж (деньги еще не считались) только помечается.
GURPS4.coinDiv = (S, it) => {
  if (!it || !it.cur || it.gcs) return false;
  const lib = (S._coinLib && S._coinLib.L === S.lib.equipment && S._coinLib.M) || new Map((S.lib.equipment || []).map(e => [e.id, e]));
  S._coinLib = { L: S.lib.equipment, M: lib };
  const e0 = it.id && lib.get(it.id),
    g = it.grade || {},
    // вещь с качеством или материалом: нынешняя цена записи библиотеки с тем же множителем (зеленый палаш, медный клеймор)
    e = e0 && (g.q || g.m) && GURPS4.Grade ? GURPS4.Grade.make(S, e0, g.q || '', g.m || '') : e0,
    v = Number(String(it.value ?? '').replace(/[^\d.]/g, '')) || 0;
  it.value = e && e.cur ? e.value : v ? Math.max(0.01, Math.round(v * 10) / 100) : 0;
  return true;
};
GURPS4.migrateCoins = (S, d) => {
  if (!sysCap(S, 'coins') || !S.lib) return 0;
  d.coinMig = 1;
  if (d.moneyStart === undefined) return 0;
  const r = v => Math.round((Number(v) || 0) * 10) / 100;
  d.money = r(d.money);
  d.moneyStart = r(d.moneyStart);
  let n = 0;
  for (const it of d.equip || []) if (GURPS4.coinDiv(S, it)) n++;
  return n;
};
// Запись мастерской заменяет другую (поле replaces): если прежняя есть у персонажа, она убирается, очки переходят
GURPS4.applyReplace = (d, k, e) => {
  const R = (e.replaces || []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
  if (!R.length) return '';
  const L = d[k] || [],
    i = L.findIndex(x => x !== e && (R.includes(String(x.name || '').toLowerCase()) || R.includes(String(x.en || '').toLowerCase())));
  if (i < 0) return '';
  const old = L.splice(i, 1)[0];
  if ((k === 'skills' || k === 'spells') && Number(old.points) > 0) e.points = Number(old.points);
  if (k === 'equip') e.qty = old.qty ?? e.qty;
  if (k === 'traits' && old.levels != null && e.can_level) e.levels = old.levels;
  return old.name;
};
GURPS4.checks = (S, d) => {
  const K = GURPS4.calc(d);
  return [
    ['СЛ', K.st],
    ['ЛВ', K.dx],
    ['ИН', K.iq],
    ['ЗД', K.ht],
    ['Воля', K.will],
    ['Восприятие', K.per],
    ['Уклонение', K.dodge],
  ].map(([name, v]) => ({ name, kind: 'gurps', v }));
};
// предмет со стола (сундук, торговец): простая запись в снаряжение
GURPS4.addItem = (S, c, it) => {
  (c.data.equip = c.data.equip || []).push({
    id: uid(),
    name: it.name,
    qty: it.qty || 1,
    value: it.price || 0,
    weight: '0',
    equipped: true,
    ...(GURPS4.mrule(S) ? { cur: GURPS4.mrule(S).unit } : {}),
  });
};
// быстрый лист (боковая панель): возвращает разметку; кнопки обрабатывает quick.js по data-атрибутам
GURPS4.quick = (S, c, head) => {
  const D = c.data,
    G = GURPS4,
    K = G.calc(D),
    // en — английское название навыка: подсказкой, если на кнопке русское
    R = (t, n0, k = '', a = '', en = '') => {
      const n = n0 + G$.Conds.gurps(D, k, a);
      return `<button type="button" data-qg="${esc(t)}|${n}"${en && en !== t ? ` data-tip="${esc(en)}"` : ''}><span>${esc(t)}</span><b>${n}</b></button>`;
    };
  // названия навыков — по русским книгам (names.json, как в листе), без перевода — английское
  const sk = (D.skills || [])
    .map(s => {
      const r = G.skillLevel(D, s, K),
        en = G.sName(s);
      return [s.ru || (G.ruName && G.ruName(S, 's', en)) || en, r.lvl, String(r.attr || '').toLowerCase(), en];
    })
    .filter(x => x[1] != null)
    .sort((a, b) => b[1] - a[1]);
  return (
    head +
    HTM`<div class="q-body"><div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b></div>
        <h4>ЕЖ и ЕУ</h4>\
      <div class="q-tr"><span>ЕЖ</span><span class="stepper"><button type="button" data-qhp="hpLost|1">−</button><b>${K.hp - (D.hpLost || 0)}</b>\
      <small>/ ${K.hp}</small><button type="button" data-qhp="hpLost|-1">+</button></span></div><div class="q-tr"><span>ЕУ</span>\
      <span class="stepper"><button type="button" data-qhp="fpLost|1">−</button><b>${K.fp - (D.fpLost || 0)}</b><small>/ ${K.fp}</small>\
      <button type="button" data-qhp="fpLost|-1">+</button></span></div>
        <h4>Атрибуты и защита</h4><div class="q-sk">${R('СЛ', K.st, 'attr', 'st')}\
      ${R('ЛВ', K.dx, 'attr', 'dx')}${R('ИН', K.iq, 'attr', 'iq')}${R('ЗД', K.ht, 'attr', 'ht')}${R('Воля', K.will)}${R('Восприятие', K.per)}${R('Уклонение', K.dodge, 'def')}\
      </div>
        \
      <h4>Навыки</h4>\
      <div class="q-sk">${sk.map(([n, l, a, en]) => R(n, l, 'skill', a, en)).join('') || '<span class="muted">Нет</span>'}</div>
        <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`
  );
};

// названия для показа (gurps-names.js): типы урона, коды урона в тексте, режимы атаки, пол
Object.assign(GURPS4, GNames);
// режим атаки с названием навыка («Broadsword Swing» у оружия АвПП): с системой S навык тоже по-русски — «Палаш замах»;
// item — название оружия рядом: одинаковый с ним навык не повторяется («Палаш», «замах»)
GURPS4.usageRu = (s, S, item) => {
  const t = GNames.usageRu(s);
  if (!S || !/[A-Za-z]{3}/.test(t)) return t;
  return t
    .replace(/[A-Z][A-Za-z'-]*(?: [A-Z][A-Za-z'-]*)*/g, w => {
      const ru = GURPS4.ruName(S, 's', w) || w;
      return item && ru === item ? '' : ru;
    })
    .trim();
};
// «Палаш <small>замах</small>» — оружие и его режим одной строкой («Инвентарь», «Оружие в руках»)
GURPS4.atkName = (w, S) => {
  const n = GURPS4.ruName(S, 'e', { name: w.item }) || w.item;
  return esc(n) + (w.usage ? ` <small>${esc(GURPS4.usageRu(w.usage, S, n))}</small>` : '');
};

// заголовок броска атаки: «Длинный лук: Лук», а не «Длинный лук: Bow»; навык с именем оружия не повторяется
GURPS4.atkTitle = (w, S) => {
  const n = GURPS4.ruName(S, 'e', { name: w.item }) || w.item,
    s = w.skillName ? GURPS4.ruName(S, 's', w.skillName) || w.skillName : 'атака';
  return s === n ? n : `${n}: ${s}`;
};

// ---------- переносы прежних данных персонажа GURPS и АвПП (char-schema.js, документ 'gurps', номер — d.schema) ----------
// Порядок шагов не меняется, новый шаг — в конец. Расчет знает только последнюю загруженную систему (GURPS4._S), а не
// систему персонажа, поэтому шаг сеттинга ждет (ready), пока загружена система без нужного признака: у персонажа GURPS
// перенос остается на первом таком шаге — проверка дешевая, а персонаж АвПП не будет помечен пройденным по чужой системе.
{
  const lib = S => !!(S && S.lib),
    cap = k => S => lib(S) && sysCap(S, k);
  Schema.add('gurps', { id: 'tplTraits', legacy: d => d.tplMig === 3, ready: lib, run: (d, S) => GURPS4.migrateTpl(S, d) });
  Schema.add('gurps', {
    id: 'tplMark',
    legacy: d => d.tplMark === 1,
    ready: cap('classes'),
    skip: (S, d) => !d.origin,
    run: (d, S) => GURPS4.markOrigin(S, d),
  });
  Schema.add('gurps', { id: 'classSkills', legacy: d => d.skMig === 1, ready: cap('classes'), run: (d, S) => GURPS4.fixClassSkills(S, d) });
  Schema.add('gurps', { id: 'names', legacy: d => d.nameMig === 1, ready: cap('renames'), run: (d, S) => GURPS4.migrateNames(S, d) });
  Schema.add('gurps', { id: 'coins10', legacy: d => d.coinMig === 1, ready: cap('coins'), run: (d, S) => GURPS4.migrateCoins(S, d) });
  Schema.add('gurps', { id: 'weights2', legacy: d => (d.wtMig || 0) >= WT_VER, ready: cap('classes'), run: d => GURPS4.migrateWeights(d) });
  // прежде это делал шаг classSkills, но только у навыков с пометкой шаблона и без учета расы
  Schema.add('gurps', { id: 'bowRace', ready: cap('classes'), run: (d, S) => GURPS4.fixBowRace(S, d) });
  Schema.add('gurps', { id: 'skillSyn', ready: cap('classes'), run: (d, S) => GURPS4.fixSkillSyn(S, d) });
}
