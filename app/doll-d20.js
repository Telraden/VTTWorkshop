import { G$ } from './reg.js';
import { HTM, esc, icon, toast } from './util.js';
import { icoSrc } from './icons.js';
import { Inv } from './util-inv.js';
import { Pop } from './table-pop.js';
import { Kind } from './item-kind.js';
// Кукла персонажа D&D 5.5e и PF2e (решение автора 26.12.2026 по Paper Doll): фигура со слотами над списком «Снаряжение», как
// в «Инвентаре» GURPS и АвПП (те же классы wv-…, css/sheet-new.css). Строку списка можно перетащить на фигуру, щелчок по слоту —
// что надеть и снять, правый щелчок — снять. Правил сама не считает: ставит те же отметки, что галочка «Надето»
// (D&D — equipped, PF2e — worn), слот вещи — ее вид и название; рука, которую выбрал игрок, — e.hand.
// Часть листов sheet-dnd.js и sheet-pf2.js. VTT Workshop © Sardor Isakhodjaev
const SLOTS = [
  ['rh', 'Правая рука', 'l', 'wv-sword'],
  ['lh', 'Левая рука', 'l', 'wv-shield'],
  ['rng', 'Дальний бой', 'l', 'wv-bow'],
  ['neck', 'Шея', 'l', 'wv-neck'],
  ['cloak', 'Плащ', 'l', 'wv-cloak'],
  ['ring1', 'Кольцо 1', 'l', 'wv-ring'],
  ['head', 'Голова', 'r', 'wv-head'],
  ['body', 'Тело', 'r', 'wv-body'],
  ['arms', 'Запястья', 'r', 'wv-arms'],
  ['hands', 'Кисти', 'r', 'wv-hands'],
  ['belt', 'Пояс', 'r', 'wv-belt'],
  ['feet', 'Ступни', 'r', 'wv-feet'],
  ['ring2', 'Кольцо 2', 'r', 'wv-ring'],
];
const NAME = [
  [
    'head',
    /\b(helm|helmet|hat|cap|circlet|headband|crown|goggles|eyes of|lenses|mask|tiara|hood)\b|шлем|шляп|обруч|корон|очки|маск|капюшон/i,
  ],
  ['hands', /\b(gloves?|gauntlets?|mitts?)\b|перчат|рукавиц/i],
  ['arms', /\b(bracers?|bracelets?|armbands?|wrist)\b|наруч|браслет/i],
  ['feet', /\b(boots?|slippers|shoes|sandals|horseshoes)\b|сапог|ботин|туфл|башмак/i],
  ['belt', /\b(belt|girdle|sash)\b|(^|[^а-я])пояс|кушак/i],
  ['body', /\b(robes?|vest|vestments?|clothes|clothing|shirt)\b|(^|[^а-я])роба|одежд|рубах|мантия/i],
];
const isPf = c => c.system === 'pf2e';
// у D&D дальность есть и у меча (5 футов) — смотрим раздел; у PF2e — дистанция без метки thrown
const rangedW = e =>
  (e.cats || []).length ? e.cats.includes('ranged-weapons') : !!e.range && !(e.traits || []).some(t => /^thrown/i.test(t));
// куда вещь ложится: 'hand' | 'rng' | 'shield' | 'ring' | слот | ''
function place(e) {
  const cats = e.cats || [],
    t = String(e.type || ''),
    n = `${e.name || ''} ${e.ru || ''} ${e.en || ''}`;
  if (cats.includes('shields') || t === 'shield') return 'shield';
  if (e.ac && !cats.includes('shields')) return 'body';
  if (t === 'armor' || cats.includes('armor')) return 'body';
  if (e.dmg || t === 'weapon' || cats.includes('weapons')) return rangedW(e) ? 'rng' : 'hand';
  if (Kind.consumable(e) || ['consumable', 'ammo', 'backpack', 'kit'].includes(t)) return '';
  if (Kind.ring(e)) return 'ring';
  if (Kind.neck(e)) return 'neck';
  if (Kind.cloak(e)) return 'cloak';
  return (NAME.find(([, re]) => re.test(n)) || [''])[0];
}
const fits = (k, e) => {
  const p = place(e);
  return p === k || (p === 'hand' && (k === 'rh' || k === 'lh')) || (p === 'shield' && k === 'lh') || (p === 'ring' && /^ring/.test(k));
};
const isOn = (c, L, e) =>
  !Inv.inBox(L, e) &&
  Inv.carried(L, e) &&
  (isPf(c) ? (e.type === 'weapon' ? e.worn !== false : !!(e.worn || e.invested)) : e.equipped !== false);
// что где: сначала то, чему место выбрал игрок, потом по порядку списка; кому места не хватило — more
function fill(c, L) {
  const F = {},
    more = [],
    on = L.filter(e => isOn(c, L, e) && place(e)),
    put = (k, e) => (F[k] ? false : ((F[k] = e), true));
  for (const e of on.filter(e => e.hand)) if (!put(e.hand === 'l' ? 'lh' : 'rh', e)) more.push(e);
  for (const e of on.filter(e => !e.hand)) {
    const p = place(e),
      ks = p === 'hand' ? ['rh'] : p === 'shield' ? ['lh'] : p === 'ring' ? ['ring1', 'ring2'] : [p];
    if (!ks.some(k => put(k, e))) more.push(e);
  }
  return { F, more };
}
const set = (c, e, v) => {
  e[isPf(c) ? 'worn' : 'equipped'] = v;
  if (!v) delete e.hand;
};
// надеть в слот k: прежняя вещь слота снимается, доспех и щит — по одному (SRD, Player Core)
function wear(c, L, k, e) {
  const { F } = fill(c, L),
    p = place(e),
    off = [];
  if (F[k] && F[k] !== e) off.push(F[k]);
  if (e.ac || p === 'shield' || e.type === 'armor')
    off.push(
      ...L.filter(x => x !== e && isOn(c, L, x) && (x.ac || ['armor', 'shield'].includes(x.type)) && place(x) === p && !off.includes(x))
    );
  off.forEach(x => set(c, x, false));
  e.inside = '';
  delete e.dropped;
  set(c, e, true);
  if (k === 'lh' && p === 'hand') e.hand = 'l';
  else if (k === 'rh') e.hand = 'r';
  else delete e.hand;
  return off;
}
const pic = e => (e.icon ? `<img class="ico" src="${icoSrc(e.icon)}" alt="">` : (G$.GURPS4 && G$.GURPS4.artOf(e)) || icon('u-inventory'));
const RACE = [[/half-elf|полуэльф/, 'half-elf'], [/drow|дроу/, 'night-elf'], [/elf|эльф/, 'high-elf'], [/dwarf|дварф|дворф/, 'dwarf'], [/gnome|гном/, 'gnome'], [/orc|орк/, 'orc'], [/goblin|гоблин/, 'goblin']]; // prettier-ignore
function art(c) {
  const D = c.data,
    s = [D.species, D.ancestry, D.heritage, D.raceName].filter(x => typeof x === 'string').join(' ').toLowerCase(), // prettier-ignore
    g = G$.GURPS4 ? G$.GURPS4.genderOf(c) : 'm';
  return `assets/doll/${(RACE.find(([re]) => re.test(s)) || ['', 'human'])[1]}-${g}.webp`;
}
const FOLD = 'vtt:doll20';
function html(c, L, nm = e => e.name) {
  const { F, more } = fill(c, L),
    own = c.fullArt && !/^https?:/i.test(c.fullArt),
    side = sd =>
      SLOTS.filter(s => s[2] === sd)
        .map(([k, n, , ic]) => {
          const e = F[k];
          return `<div class="wv-slot${e ? ' on' : ''}" data-dlslot="${k}"><button type="button" class="wv-cell${e ? ' on' : ' empty'}" data-dlopen="${k}" aria-haspopup="menu" aria-label="${esc(`${n}: ${e ? nm(e) : 'пусто'}`)}"${e ? ` data-tip="${esc(nm(e))}"` : ''}>${e ? pic(e) : icon(ic)}</button><span class="wv-sl">${n}</span></div>`;
        })
        .join('');
  let shut = false;
  try {
    shut = localStorage.getItem(FOLD) === '1';
  } catch {
    /* без памяти — раскрыта */
  }
  return HTM`<details class="dl20"${shut ? '' : ' open'} data-dlfold="1"><summary>Кукла персонажа</summary><div class="wv-hero">\
    <div class="wv-col l">${side('l')}</div>\
    <figure class="wv-doll${own ? ' own' : ''}"><img class="wv-pic" src="${esc(own ? c.fullArt : art(c))}" alt="${own ? 'Арт персонажа' : 'Манекен'}" draggable="false">\
    <figcaption>${more.length ? `<small data-tip="${esc(more.map(nm).join(', '))}">Еще с собой наготове: ${more.length}</small>` : ''}\
    <button type="button" class="btn ghost sm" data-qol="invSets">Комплекты…</button></figcaption></figure>\
    <div class="wv-col r">${side('r')}</div></div></details>`;
}
// ---------- действия: корень листа со списком вещей — тот, что связал Inv.bind ----------
function rootOf(el) {
  for (let r = el; r; r = r.parentElement) if (r._inv) return r;
  return null;
}
const at = el => {
  const r = rootOf(el),
    c = G$.state && G$.state.char;
  return r && c ? { c, L: r._inv.get(), save: r._inv.save } : null;
};
const nmOf = (c, e) => (c.system === 'dnd2024' && G$.DND ? G$.DND.nmItem(G$.state.sys, e) : e.name);
function put(X, k, e) {
  const s = SLOTS.find(x => x[0] === k);
  if (!fits(k, e)) return toast(`${nmOf(X.c, e)}: в слот «${s[1]}» не подходит`, 'bad');
  const off = wear(X.c, X.L, k, e);
  X.save();
  toast(`${s[1]}: ${nmOf(X.c, e)}${off.length ? `. Снято: ${off.map(x => nmOf(X.c, x)).join(', ')}` : ''}`);
}
function menu(b, k) {
  const X = at(b);
  if (!X) return;
  const cur = fill(X.c, X.L).F[k],
    cand = X.L.filter(e => e !== cur && fits(k, e) && Inv.carried(X.L, e)),
    row = (attr, e, t) => `<button type="button" role="menuitem" class="btn ghost sm" ${attr}>${pic(e)}<span>${t}: ${esc(nmOf(X.c, e))}</span></button>`; // prettier-ignore
  const box = Pop.open(
    b,
    `<div class="dl20-m" role="menu">${cur ? row('data-dloff="1"', cur, 'Снять') : ''}${cand.map(e => row(`data-dlon="${X.L.indexOf(e)}"`, e, cur ? 'Заменить на' : 'Надеть')).join('')}${cur || cand.length ? '' : '<p class="muted small">В снаряжении нет ничего для этого места.</p>'}</div>`,
    { title: SLOTS.find(s => s[0] === k)[1], id: 'dl20-' + k, cls: 'dl20-pop' }
  );
  if (!box) return;
  box.addEventListener('click', e => {
    const q = e.target.closest('button');
    if (!q) return;
    Pop.close();
    if (q.dataset.dloff) {
      set(X.c, cur, false);
      return X.save();
    }
    put(X, k, X.L[Number(q.dataset.dlon)]);
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-dlopen]');
  if (b) menu(b, b.dataset.dlopen);
});
document.addEventListener('contextmenu', e => {
  const b = e.target.closest && e.target.closest('[data-dlopen]'),
    X = b && at(b),
    cur = X && fill(X.c, X.L).F[b.dataset.dlopen];
  if (!b) return;
  e.preventDefault();
  if (!cur) return;
  set(X.c, cur, false);
  X.save();
});
document.addEventListener(
  'toggle',
  e => {
    if (!e.target.dataset || !e.target.dataset.dlfold) return;
    try {
      localStorage.setItem(FOLD, e.target.open ? '' : '1');
    } catch {
      /* без памяти */
    }
  },
  true
);
// перетаскивание строки списка (Inv.render, data-invdrag) на слот или на саму фигуру
let from = -1;
const lit = e => {
  for (const s of document.querySelectorAll('[data-dlslot]')) s.classList.toggle('dl20-ok', !!e && fits(s.dataset.dlslot, e));
};
document.addEventListener('dragstart', e => {
  const tr = e.target.closest && e.target.closest('[data-invdrag]'),
    X = tr && at(tr);
  from = X ? Number(tr.dataset.invdrag) : -1;
  if (X) lit(X.L[from]);
});
document.addEventListener('dragend', () => ((from = -1), lit()));
document.addEventListener('dragover', e => from >= 0 && e.target.closest && e.target.closest('.dl20') && e.preventDefault());
document.addEventListener('drop', e => {
  const d = from >= 0 && e.target.closest && e.target.closest('.dl20'),
    X = d && at(d),
    it = X && X.L[from];
  if (!it) return;
  e.preventDefault();
  const s = e.target.closest('[data-dlslot]'),
    { F } = fill(X.c, X.L),
    ks = SLOTS.map(x => x[0]).filter(k => fits(k, it)),
    k = s ? s.dataset.dlslot : ks.find(x => !F[x]) || ks[0];
  lit();
  if (!k) return toast(`${nmOf(X.c, it)}: на фигуре для этой вещи нет места`, 'bad');
  put(X, k, it);
});
const DollD20 = { html, fill, place, wear, isOn, SLOTS };
export { DollD20 };
