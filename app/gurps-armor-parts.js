import { GURPS4 } from './engine-gurps.js';
import { clone } from './util.js';
// Части доспеха GURPS и АвПП (просьба автора 15.12.2026: «комплекты доспехов разбить на части», «левую и правую руку и ногу
// тоже на отдельные части», «можно оставить возможность брать сразу оба рукава и ботинка … будет занимать оба слота»,
// «разбивки я хочу чисто для вариативности»).
// 1) Комплект (запись библиотеки с полем set — id частей, данные собирает tools/avpp-armor-split.js) у персонажа
//    разворачивается в части: торс, рукава, рукавицы, поножи, обувь. Цена и вес делятся в тех же долях, что у частей
//    в библиотеке, СП — из самой вещи персонажа (с качеством и материалом), прочие поля (надето, с собой, в сумке, количество,
//    заметки, качество) — как у комплекта. Развертывание одно и то же на любой стороне сети: id частей — id комплекта + слот.
// 2) Парная вещь (рукава, рукавицы, поножи, обувь: СП только на руки, кисти, ноги или ступни) — одна вещь на обе стороны,
//    занимает оба места сразу. Можно взять и одну сторону: половина цены и веса, СП только на правую или левую часть.
// Новых правил нет: СП каждой стороны считает движок (engine-gurps.js, drGcs и SIDE_OF).
// VTT Workshop © Sardor Isakhodjaev

const PAIRED = ['arm', 'hand', 'leg', 'foot'];
const SIDE = { r: 'правая сторона', l: 'левая сторона' };
const SIDE_EN = { r: 'right', l: 'left' };
const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
// цена в прежнем виде записи: число остается числом, строка — строкой
const sameType = (old, v) => (typeof old === 'string' ? String(v) : v);
// вес «12.5 kg» → [12.5, 'kg']
const wParse = w => {
  const m = String(w || '').match(/^\s*([\d.,]+)\s*(.*)$/);
  return m ? [parseFloat(m[1].replace(',', '.')) || 0, (m[2] || 'lb').trim() || 'lb'] : [0, 'lb'];
};
const up2 = v => Math.ceil(v * 100 - 1e-6) / 100;

// парная вещь: есть СП и все ее части тела — руки, кисти, ноги или ступни без стороны
function isPair(it) {
  const dr = (it && it.dr) || [];
  if (!dr.length || it.side || (it.set || []).length) return false;
  return dr.every(z => (z.loc || []).length && (z.loc || []).every(l => PAIRED.includes(l)));
}
// одна сторона парной вещи: половина цены (вверх до сотой) и веса, СП — только на свою сторону
function sideOf(it, s) {
  const o = clone(it),
    [w, u] = wParse(it.weight),
    K = s === 'l' ? 'l' : 'r';
  o.name = `${it.name} — ${SIDE[K]}`;
  if (it.en) o.en = `${it.en} (${SIDE_EN[K]})`;
  o.value = sameType(it.value, up2(num(it.value) / 2));
  o.weight = `${Math.round((w / 2) * 1000) / 1000} ${u}`;
  o.dr = (it.dr || []).map(z => ({ ...z, loc: (z.loc || []).map(l => (PAIRED.includes(l) ? K + l : l)) }));
  o.side = K;
  o.pairOf = it.id || it.en || it.name;
  if (o.notes) o.notes = `${o.notes}; только ${SIDE[K]}`;
  return o;
}

// комплекты библиотеки: id, английское и русское название → запись комплекта и его части
function index(S) {
  const L = (S && S.lib && S.lib.equipment) || [];
  if (S._setIdx && S._setIdx.L === L) return S._setIdx;
  const byId = new Map(L.map(e => [e.id, e])),
    sets = new Map();
  for (const e of L)
    if ((e.set || []).length) {
      const P = e.set.map(id => byId.get(id)).filter(Boolean);
      if (P.length !== e.set.length) continue;
      const v = { set: e, parts: P };
      [e.id, e.en, e.name].filter(Boolean).forEach(k => sets.has(k) || sets.set(k, v));
    }
  return (S._setIdx = { L, sets });
}
// комплект ли вещь персонажа: по полю set (купленное после разбивки), иначе по английскому, потом по русскому названию
const setOf = (S, it) => {
  if (!it || it.part || it.side) return null;
  const I = index(S);
  if (!I.sets.size) return null;
  return (
    I.sets.get(it.libId) ||
    I.sets.get(it.en) ||
    I.sets.get(it.name) ||
    ((it.set || []).length ? I.sets.get(it.set[0].replace(/-[a-z]+$/, '')) : null)
  );
};
// части одной вещи-комплекта персонажа (сама вещь не меняется)
function partsOf(S, it, v = setOf(S, it)) {
  if (!v) return [];
  const T = v.parts,
    sv = T.reduce((s, p) => s + num(p.value), 0) || 1,
    tw = T.map(p => wParse(p.weight)[0]),
    sw = tw.reduce((s, x) => s + x, 0) || 1,
    [W, U] = wParse(it.weight),
    V = num(it.value),
    // вес в сотых долях: остаток — первой части (торс), сумма равна весу комплекта
    wn = Math.round(W * 100),
    wp = tw.map(x => Math.floor((wn * x) / sw));
  wp[0] += wn - wp.reduce((s, x) => s + x, 0);
  const named = it.name === v.set.name;
  return T.map((p, i) => {
    const o = clone(it),
      locs = new Set((p.dr || []).flatMap(z => z.loc || []).flatMap(l => [l, ...((GURPS4.PAIR && GURPS4.PAIR[l]) || [])])),
      k = (p.part && p.part.k) || String(i);
    o.id = `${it.id || 'set'}~${k}`;
    if (it.uid) o.uid = `${it.uid}~${k}`;
    o.name = named ? p.name : `${it.name}: ${String(p.name).split(': ').pop()}`;
    if (p.en) o.en = p.en;
    o.libId = p.id;
    o.value = sameType(it.value, up2((V * num(p.value)) / sv));
    o.weight = `${wp[i] / 100} ${U}`;
    o.dr = (it.dr || []).map(z => ({ ...z, loc: (z.loc || []).filter(l => locs.has(l)) })).filter(z => z.loc.length);
    o.notes = it.notes === v.set.notes || !it.notes ? p.notes : `${p.notes}; ${it.notes}`;
    if (p.icon) o.icon = p.icon;
    if (p.tags) o.tags = clone(p.tags);
    o.part = { of: v.set.id, k };
    delete o.set;
    // запись из файла GCS принадлежала комплекту: части выгружаются заново
    delete o.gcs;
    delete o.dr0;
    delete o.feat0;
    return o;
  });
}
// у персонажа все комплекты — частями (повторный вызов ничего не меняет); вещи в комплекте-контейнере переходят к торсу.
// Возвращает число развернутых комплектов
function splitAll(S, d) {
  const L = d && d.equip;
  if (!L || !L.length || !index(S).sets.size) return 0;
  let n = 0;
  for (let i = 0; i < L.length; i++) {
    const it = L[i],
      P = partsOf(S, it);
    if (!P.length) continue;
    const was = [it.uid, it.id].filter(Boolean),
      to = P[0].uid || P[0].id;
    L.splice(i, 1, ...P);
    L.forEach(x => x.inside && was.includes(x.inside) && (x.inside = to));
    i += P.length - 1;
    n++;
  }
  return n;
}

const Parts = { isPair, sideOf, setOf, partsOf, splitAll, index, SIDE };
GURPS4.Parts = Parts;
export { Parts };
