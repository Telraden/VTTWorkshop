// Сумки в духе World of Warcraft и аддона Bagnon (просьба автора 16.12.2026): ряд значков сумок у правого нижнего края экрана,
// по щелчку — небольшое окно-сетка с вещами этой сумки; кнопка «Весь инвентарь» — одно окно со всеми вещами персонажа, кроме
// надетого (в шапке «Инвентарь <имя>», сверху значки мест, внизу вес с нагрузкой и деньги). Окна — на общем механизме
// плавающих окон (win-float.js): перетаскивание за заголовок, размер за край и ручку, место помнится.
// Где видно: в листе персонажа GURPS и АвПП и на столе (у игрока — его персонаж; у ведущего — персонаж выбранного токена).
// Клавиша B (hotkeys.js) открывает или закрывает все сумки; у ведущего на столе B — по-прежнему «Разрушение».
// Новых данных у вещей нет: сумки и места — те же поля, что у вида «Инвентарь» (sheet-gurps-inv.js): inside, worn, equipped,
// stored, box. Свое у модуля — только настройки вида окон в localStorage (vtt:bags).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';
import { Inv, esc, icon, toast, toastUndo, askText, escLayer } from './util.js';
import { Morph } from './ui-morph.js';
import { Sel } from './ui-select.js';
import { WinFloat } from './win-float.js';
import { icoSrc } from './icons.js';
import { Chars } from './data-io.js';
import { gurpsy, sheetNew, sheetView, sysEngine } from './sys-ui.js';
import { wvMoney, wvLoad } from './gurps-wv-sum.js';
import './wv-icons.js';

const LS = 'vtt:bags';
const ALL = 'all';
const SELF = 'self';
const AWAY = 'away';
const CELL = 40; // ячейка сетки, px (вместе с css/bag-bar.css: --bb-cell)
const GAP = 4;
// настройки вида: порядок вещей, пустые ячейки, вещи не с собой во «Весь инвентарь», ряд сумок на экране, что открывает B,
// какие места скрыты во «Весь инвентарь»
const DEF = { sort: 'sheet', empty: true, away: false, bar: true, key: 'bags', hide: [] };
const st = () => G$.state || {};
let O = load();
function load() {
  try {
    return { ...DEF, ...(JSON.parse(localStorage.getItem(LS) || 'null') || {}) };
  } catch {
    return { ...DEF };
  }
}
const keep = () => {
  try {
    localStorage.setItem(LS, JSON.stringify(O));
  } catch {
    /* память переполнена — настройка не запомнится */
  }
};

// у кого есть сумки: GURPS и АвПП, с 22.12.2026 — D&D и PF2e (решение автора «все делаем»): список вещей один (D.equip, Inv.*),
// отличия систем — в model(): поле «не с собой» (equipped === false или dropped), что считать надетым, вес и подвал окна
const D20 = ['dnd2024', 'pf2e'];
const bagSys = id => gurpsy(id) || D20.includes(sysEngine(id));

// ---------- чей инвентарь ----------
const tbl = () => (st().view === 'table' && G$.Table && G$.Table.now ? G$.Table.now() : null);
// персонаж: в листе — открытый; на столе — у игрока его персонаж (или выбранный свой токен), у ведущего — выбранный токен
function cidNow() {
  const s = st();
  if (s.view === 'char') return s.char && s.char.id && bagSys(s.char.system) ? s.char.id : '';
  const T = tbl();
  if (!T || !T.ts) return '';
  const TS = T.ts,
    sel = TS.sel && TS.sel.charId;
  if (TS.netp) return (sel && sel === TS.netChar ? sel : TS.netChar) || '';
  return sel || '';
}
const cache = new Map();
function charOf(cid) {
  if (!cid) return null;
  const s = st(),
    T = tbl();
  if (T && T.chars && T.chars[cid]) return T.chars[cid];
  if (s.char && s.char.id === cid) return s.char;
  return cache.get(cid) || null;
}
async function charGet(cid) {
  const c = charOf(cid);
  if (c) return c;
  if (typeof api === 'undefined' || !api.charLoad) return null;
  const x = await api.charLoad(cid).catch(() => null);
  if (x) cache.set(cid, x);
  return x;
}
const sysOf = new Map();
async function sysGet(id) {
  if (!sysOf.has(id)) sysOf.set(id, G$.Sys && G$.Sys.get ? await G$.Sys.get(id) : null);
  return sysOf.get(id);
}

// ---------- места и вещи ----------
// m(c, S): сумки (контейнеры, что не лежат в другом), «при себе» (не надето и не в сумке), вещи каждого места
function model(c, S) {
  const eng = sysEngine(c.system),
    d20 = D20.includes(eng),
    G = d20 ? null : G$.GURPS4,
    E = d20 && G$.Sys && G$.Sys.eng ? G$.Sys.eng(S) : null,
    D = c.data || (c.data = {}),
    L = (D.equip = D.equip || []);
  const nm = e => (G && G.ruName && G.ruName(S, 'e', e)) || (E && E.nmItem && E.nmItem(S, e)) || e.name || 'предмет',
    att = e => Inv.isAtt(L, e),
    isBox = e => Inv.isBox(L, e) && !att(e),
    carried = e => Inv.carried(L, e, d20 ? 'dropped' : 'equipped') && !e.stored,
    // надетое: GURPS — отметка «надето»; D&D — доспех, щит и оружие с галочкой «Надето»; PF2e — отметка «надето / в руках»
    worn = e =>
      !Inv.inBox(L, e) &&
      !isBox(e) &&
      (eng === 'dnd2024' ? !!(e.ac || e.dmg) && e.equipped !== false : eng === 'pf2e' ? !!e.worn : Inv.worn(L, e)),
    bags = L.filter(e => isBox(e) && !Inv.inBox(L, e)),
    top = e => {
      let x = e;
      for (let n = 0; x && Inv.parent(L, x) && n < 8; n++) x = Inv.parent(L, x);
      return x;
    };
  const sort = A => (O.sort === 'name' ? [...A].sort((a, b) => nm(a).localeCompare(nm(b), 'ru')) : A);
  // свое место вещи: id сумки верхнего уровня, «при себе» или «не с собой»
  const placeOf = e => {
    if (!Inv.inBox(L, e)) return carried(e) ? SELF : AWAY;
    const b = top(e);
    return carried(b) ? Inv.id(b) : AWAY;
  };
  const inBag = b => sort(Inv.kids(L, b).filter(k => !k.att));
  // весь инвентарь: все, кроме надетого и самих сумок верхнего уровня (они — значки сверху); скрытые места не показываются
  const all = () =>
    sort(
      L.filter(e => {
        if (att(e) || worn(e) || (isBox(e) && !Inv.inBox(L, e))) return false;
        const p = placeOf(e);
        if (p === AWAY && !O.away) return false;
        return !O.hide.includes(p);
      })
    );
  // вес: GURPS — фунты книги в единицах персонажа; D&D — фунты (wt); PF2e — массивность (L = 0,1)
  const w1 = e =>
    eng === 'pf2e'
      ? e.bulk === 'L' || e.bulk === 0.1
        ? 0.1
        : Number(e.bulk) || 0
      : eng === 'dnd2024'
        ? Number(e.wt) || 0
        : G && G.lbs
          ? G.lbs(e.weight)
          : Number(e.weight) || 0;
  const wOf = e => w1(e) * Inv.qty(e);
  const wIn = b => Inv.kids(L, b).reduce((n, k) => n + wOf(k) + wIn(k), 0);
  const r1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const wf = v => (eng === 'pf2e' ? `массивность ${r1(v)}` : eng === 'dnd2024' ? `${r1(v)} фнт.` : G && G.wf ? G.wf(S, D, v) : String(v));
  // сбросить и поднять сумку
  const setOff = (b, off) => {
    if (d20) b.dropped = !!off;
    else b.equipped = !off;
    if (!off) delete b.stored;
  };
  // подвал «Весь инвентарь» D&D и PF2e: вес или массивность того, что с собой, и монеты
  const foot20 = () => {
    const tot = L.filter(e => !att(e) && carried(e)).reduce((n, e) => n + wOf(e), 0),
      m = D.coins || {},
      coins = [
        ['pp', 'пм'],
        ['gp', 'зм'],
        ['ep', 'эм'],
        ['sp', 'см'],
        ['cp', 'мм'],
      ]
        .filter(([k]) => Number(m[k]) > 0)
        .map(([k, n]) => `${m[k]} ${n}`)
        .join(' ');
    return `<span class="bgw-w">${icon('u-weight')}${esc(wf(tot))}</span><span class="wv-tb bgw-money">${icon('u-coins')}<b>${esc(coins || '0')}</b></span>`;
  };
  const selfN = L.filter(e => !att(e) && !Inv.inBox(L, e) && !isBox(e) && !worn(e) && carried(e)).length;
  return { c, S, D, L, G, d20, eng, nm, isBox, carried, worn, bags, inBag, all, placeOf, wIn, wOf, wf, selfN, setOff, foot20 };
}
// качество вещи АвПП (rules.grades.quality) — цвет рамки ячейки, как в виде «Инвентарь»
const qId = (M, e) => {
  const T = (((M.S.lib || {}).setting || {}).rules || {}).grades,
    q = (e.grade || {}).q;
  return T && q && /^[a-z]+$/.test(q) && (T.quality || []).some(x => x.id === q) ? q : '';
};
const pic = (M, e) =>
  e.icon && !/\.svg$/i.test(e.icon) && !/^systems\//.test(e.icon)
    ? `<img class="g-ic g-art" src="${icoSrc(e.icon)}" alt="">`
    : (M.G && M.G.iconOf && M.G.iconOf(M.S, 'e', e)) ||
      (M.d20 && G$.GURPS4 && G$.GURPS4.artOf && G$.GURPS4.artOf(e, M.nm(e))) ||
      icon('u-inventory');
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
const things = n => `${n} ${plural(n, 'вещь', 'вещи', 'вещей')}`;

// ---------- состояние ----------
const W = new Map(); // открытые окна: ключ (id сумки или 'all') → элемент
let cid = ''; // чьи сумки показаны
let sel = null; // выбранная вещь: { k: окно, e: вещь }
let menuK = ''; // окно с открытым меню настроек
let drag = null; // перетаскиваемая вещь: { cid, e }
let bar = null;

// ---------- разметка ----------
function cellHtml(M, k, e, tab) {
  const q = Inv.qty(e),
    qq = qId(M, e),
    s = M.G && M.G.objState ? M.G.objState(e) : { k: 'ok' },
    on = sel && sel.k === k && sel.e === e,
    away = M.placeOf(e) === AWAY,
    box = M.isBox(e),
    n = box ? Inv.kids(M.L, e).filter(x => !x.att).length : 0,
    lab = M.nm(e) + (q !== 1 ? `, ${q} шт.` : '') + (box ? `, внутри ${things(n)}` : '') + (away ? ', не с собой' : '');
  return `<span class="bgw-c${qq ? ' bb-qf q-' + qq : ''}${on ? ' sel' : ''}${away ? ' away' : ''}${s.k !== 'ok' ? ' brk' : ''}" role="option" tabindex="${
    tab ? 0 : -1
  }" aria-selected="${on}" data-bi="${M.L.indexOf(e)}" draggable="true" aria-label="${esc(lab)}" data-tip="${esc(lab)}">${pic(M, e)}${
    q !== 1 ? `<b class="bgw-q">${q}</b>` : ''
  }</span>`;
}
// сетка: вещи, потом пустые ячейки до конца ряда и не меньше двух рядов (темные квадраты, как в Bagnon)
function gridHtml(M, k, items, cols) {
  const total = O.empty ? Math.max(Math.ceil((items.length + 1) / cols) * cols, cols * 2) : items.length,
    ti = Math.max(
      0,
      items.findIndex(e => sel && sel.k === k && sel.e === e)
    );
  let h = items.length
    ? items.map((e, i) => cellHtml(M, k, e, i === ti)).join('')
    : `<p class="bgw-none">${k === ALL ? 'Кроме надетого, вещей нет.' : 'Сумка пуста: перетащи сюда вещь.'}</p>`;
  for (let i = items.length; i < total; i++) h += '<span class="bgw-c empty" aria-hidden="true"></span>';
  return `<div class="bgw-grid" role="listbox" aria-label="Вещи" data-bgdrop="${esc(k)}">${h}</div>`;
}
const chk = (on, k, v, t) =>
  `<button type="button" class="bgw-mi" role="menuitemcheckbox" aria-checked="${on}" data-bgm="${k}"${v != null ? ` data-v="${esc(v)}"` : ''}><span aria-hidden="true">${
    on ? '✓' : ''
  }</span><span>${esc(t)}</span></button>`;
const rad = (on, k, v, t) =>
  `<button type="button" class="bgw-mi" role="menuitemradio" aria-checked="${on}" data-bgm="${k}" data-v="${esc(v)}"><span aria-hidden="true">${on ? '●' : ''}</span><span>${esc(
    t
  )}</span></button>`;
const act = (k, t) => `<button type="button" class="bgw-mi" role="menuitem" data-bgm="${k}"><span></span><span>${esc(t)}</span></button>`;
// меню настроек: у сумки — название, сбросить или поднять, порядок, пустые ячейки, открыть в листе;
// у «Весь инвентарь» — то же без сумки, плюс вещи не с собой, ряд сумок на экране и что открывает клавиша B
function menuHtml(M, k, b) {
  const L = [];
  if (b) {
    L.push(act('ren', 'Переименовать…'), act('drop', M.carried(b) ? 'Сбросить сумку' : 'Поднять сумку'), '<hr>');
  }
  L.push(
    '<small class="bgw-ml">Порядок вещей</small>',
    rad(O.sort === 'sheet', 'sort', 'sheet', 'Как в листе'),
    rad(O.sort === 'name', 'sort', 'name', 'По названию'),
    '<hr>',
    chk(O.empty, 'empty', null, 'Пустые ячейки')
  );
  if (!b) {
    L.push(
      chk(O.away, 'away', null, 'Вещи не с собой'),
      chk(O.bar, 'bar', null, 'Ряд сумок на экране'),
      '<hr><small class="bgw-ml">Клавиша B открывает</small>',
      rad(O.key === 'bags', 'key', 'bags', 'Все сумки'),
      rad(O.key === 'all', 'key', 'all', 'Весь инвентарь')
    );
  }
  L.push('<hr>', act('sheet', 'Открыть «Инвентарь» листа'));
  return `<div class="bgw-menu" role="menu" aria-label="${b ? 'Настройки сумки' : 'Настройки окна'}">${L.join('')}</div>`;
}
// места во «Весь инвентарь»: при себе, каждая сумка, не с собой — значки сверху; щелчок прячет или показывает
function rowHtml(M) {
  const P = [{ k: SELF, n: 'При себе', ic: icon('u-inventory'), cnt: M.selfN }];
  M.bags.forEach(b =>
    P.push({ k: Inv.id(b), n: M.nm(b), ic: pic(M, b), cnt: Inv.kids(M.L, b).filter(x => !x.att).length, off: !M.carried(b) })
  );
  if (O.away) P.push({ k: AWAY, n: 'Не с собой', ic: icon('u-invisible'), cnt: 0 });
  return `<div class="bgw-row" role="toolbar" aria-label="Какие места показывать">${P.map(p => {
    const on = !O.hide.includes(p.k) && !(p.off && !O.away),
      lab = `${p.n}${p.k === AWAY ? '' : ': ' + things(p.cnt)}${p.off ? ', сброшена' : ''}. ${on ? 'Показано' : 'Скрыто'}`;
    return `<button type="button" class="bgw-p${on ? ' on' : ''}${p.off ? ' off' : ''}" data-bgp="${esc(p.k)}" aria-pressed="${on}" aria-label="${esc(
      lab
    )}" data-tip="${esc(lab)}"${p.off && !O.away ? ' disabled' : ''}>${p.ic}</button>`;
  }).join('')}</div>`;
}
function winHtml(M, k, cols) {
  const b = k === ALL ? null : M.L.find(e => Inv.id(e) === k);
  if (k !== ALL && !b) return '';
  const items = b ? M.inBag(b) : M.all(),
    title = b ? M.nm(b) : `Инвентарь ${M.c.name || 'персонажа'}`;
  let foot = '';
  if (b) {
    foot = `<span>${esc(things(items.length))}</span><span class="bgw-w">${icon('u-weight')}${esc(M.wf(M.wIn(b)))}</span>${
      M.carried(b) ? '' : '<span class="bgw-off">сброшена</span>'
    }`;
  } else {
    try {
      foot = M.d20
        ? M.foot20()
        : `${wvLoad(M.G, M.S, M.D, M.G.calc(M.D))}<span class="wv-tb bgw-money">${icon('u-coins')}<b>${esc(wvMoney(M.G, M.S, M.D))}</b></span>`;
    } catch (err) {
      console.error(err);
      foot = `<span>${esc(things(items.length))}</span>`;
    }
  }
  const mOpen = menuK === k;
  return `<header class="bgw-h"><span class="bgw-hi" aria-hidden="true">${b ? pic(M, b) : icon('wv-bag')}</span><h2 class="bgw-t">${esc(title)}</h2>${
    b
      ? `<button type="button" class="bgw-hb" data-bgall aria-label="Весь инвентарь" data-tip="Весь инвентарь: все вещи, кроме надетого">${icon('wv-bag')}</button>`
      : ''
  }<button type="button" class="bgw-hb${mOpen ? ' on' : ''}" data-bgset aria-haspopup="menu" aria-expanded="${mOpen}" aria-label="${
    b ? 'Настройки сумки' : 'Настройки окна'
  }" data-tip="${b ? 'Настройки сумки' : 'Настройки окна'}">${icon('u-settings')}</button><button type="button" class="bgw-hb" data-bgx aria-label="Закрыть" data-tip="Закрыть (Esc)">${icon(
    'u-close'
  )}</button></header>${b ? '' : rowHtml(M)}${gridHtml(M, k, items, cols)}<footer class="bgw-f">${foot}</footer>${mOpen ? menuHtml(M, k, b) : ''}`;
}
function barHtml(M) {
  const btn = (k, ic, lab, n, cls = '') => {
    const on = W.has(k);
    return `<button type="button" class="bb-b${cls}${on ? ' on' : ''}" data-bbag="${esc(k)}" aria-pressed="${on}" aria-label="${esc(lab)}" data-tip="${esc(
      lab
    )}"${k === ALL || O.key === 'bags' ? ' aria-keyshortcuts="B"' : ''}>${ic}${n != null ? `<b class="bb-n">${n}</b>` : ''}</button>`;
  };
  const bags = M.bags.map(b => {
      const n = Inv.kids(M.L, b).filter(x => !x.att).length,
        off = !M.carried(b);
      return btn(Inv.id(b), pic(M, b), `${M.nm(b)}: ${things(n)}${off ? ', сброшена' : ''}`, null, off ? ' off' : '');
    }),
    nAll = M.all().length;
  return `${bags.join('')}<span class="bb-sep" aria-hidden="true"></span>${btn(
    ALL,
    icon('wv-bag'),
    `Весь инвентарь: ${things(nAll)}, кроме надетого (B)`,
    nAll,
    ' bb-all'
  )}`;
}

// ---------- отрисовка ----------
let drawT = 0;
const soon = () => {
  clearTimeout(drawT);
  drawT = setTimeout(draw, 60);
};
function colsOf(el) {
  const g = el && el.querySelector('.bgw-grid');
  const w = g ? g.clientWidth : 0;
  return Math.max(2, Math.floor((w + GAP) / (CELL + GAP)) || (el && el.dataset.bag === ALL ? 10 : 6));
}
async function draw() {
  const id = cidNow();
  const c = id ? await charGet(id) : null;
  if (id !== cidNow()) return; // пока грузили, персонаж сменился — нарисует следующий вызов
  if (!c || !bagSys(c.system)) return hideAll();
  if (id !== cid) {
    closeAll(true);
    cid = id;
  }
  const S = await sysGet(c.system);
  if (!S) return hideAll();
  const M = model(c, S);
  // ряд сумок
  if (!bar) {
    bar = document.createElement('nav');
    bar.id = 'bagBar';
    bar.className = 'bbar';
    document.body.appendChild(bar);
  }
  bar.setAttribute('aria-label', `Сумки: ${c.name || 'персонаж'}`);
  bar.hidden = !O.bar;
  Morph.html(bar, barHtml(M));
  place();
  // окна: сумка, которой больше нет (удалили, переложили в другую), закрывается
  for (const [k, el] of [...W]) {
    const h = winHtml(M, k, colsOf(el));
    if (!h) {
      shut(k);
      continue;
    }
    Morph.html(el, h);
    el.setAttribute('aria-label', (el.querySelector('.bgw-t') || {}).textContent || 'Сумка');
  }
}
function hideAll() {
  if (bar) bar.hidden = true;
  room();
  closeAll(true);
  cid = '';
}
// место ряда: над нижней панелью разделов (узкий экран), на столе — в правом нижнем углу карты
function place() {
  if (!bar) return;
  const A = WinFloat.area ? WinFloat.area() : { r: innerWidth, b: innerHeight };
  let r = 12,
    b = innerHeight - A.b + 12;
  const cv = st().view === 'table' && document.querySelector('#cv');
  if (cv && cv.getClientRects().length) {
    // карта — секция с холстом (холст бывает шире видимой части: правая панель стола лежит поверх)
    const R = (cv.querySelector('section.tb-c') || cv).getBoundingClientRect();
    r = Math.max(12, Math.round(innerWidth - R.right + 12));
    b = Math.max(b, Math.round(innerHeight - R.bottom + 12));
    // телефон: правая панель стола — шторка снизу; ряд сумок над ней, а не поверх ее вкладок (26.12.2026)
    const side = innerWidth <= 760 && document.querySelector('.tb-side'),
      q = side && side.getBoundingClientRect();
    if (q && q.height && q.width > innerWidth * 0.6) b = Math.max(b, Math.round(innerHeight - q.top + 8));
  }
  bar.style.right = r + 'px';
  bar.style.bottom = b + 'px';
  room();
}
// место под рядом внизу страницы (аудит 6, 17.12.2026): конец листа прокручивается выше ряда сумок, а не прячется под ним
function room() {
  const on = !!bar && !bar.hidden && st().view !== 'table' && bar.getClientRects().length > 0;
  document.body.classList.toggle('bb-on', on);
  if (on) document.body.style.setProperty('--bb-room', Math.ceil(innerHeight - bar.getBoundingClientRect().top + 8) + 'px');
}

// ---------- окна ----------
async function open(k, o = {}) {
  const c = await charGet(cid || cidNow());
  if (!c) return null;
  if (!cid) cid = c.id;
  if (W.has(k)) {
    const el = W.get(k);
    if (o.focus !== false) el.focus({ preventScroll: true });
    return el;
  }
  const el = document.createElement('section');
  el.className = 'bgw' + (k === ALL ? ' bgw-all' : '');
  el.dataset.bag = k;
  el.setAttribute('role', 'dialog');
  el.tabIndex = -1;
  W.set(k, el);
  el.style.visibility = 'hidden';
  document.body.appendChild(el);
  const S = await sysGet(c.system),
    M = model(c, S);
  el.innerHTML = winHtml(M, k, k === ALL ? 10 : 6);
  el.setAttribute('aria-label', (el.querySelector('.bgw-t') || {}).textContent || 'Сумка');
  // число столбцов — по ширине сетки; меняется с размером окна
  if (typeof ResizeObserver === 'function') {
    let n = colsOf(el);
    new ResizeObserver(() => {
      const m = colsOf(el);
      if (m !== n) {
        n = m;
        soon();
      }
    }).observe(el);
  }
  if (!o.noPlace) spot([el]);
  el.style.visibility = '';
  soon();
  // фокус — на само окно: подсказка первой вещи не всплывает сразу, Tab ведет к вещам
  if (o.focus !== false) el.focus({ preventScroll: true });
  return el;
}
// место нового окна, у которого нет запомненного: снизу справа над рядом сумок, следующие — выше, потом левее
function spot(list) {
  const A = WinFloat.area ? WinFloat.area() : { t: 0, r: innerWidth, b: innerHeight };
  const br = bar && !bar.hidden ? bar.getBoundingClientRect() : { top: A.b, right: innerWidth - 12 };
  // занятое место: уже открытые окна сумок (и те, что поставлены в этом вызове)
  const busy = [...W.values()].filter(w => !list.includes(w) && w.getClientRects().length).map(w => w.getBoundingClientRect());
  for (const el of list) {
    let saved = null;
    try {
      saved = localStorage.getItem('vtt:wf:bag:' + el.dataset.bag);
    } catch {
      saved = null;
    }
    const r = el.getBoundingClientRect();
    if (saved) {
      busy.push(r);
      continue;
    }
    const w = r.width,
      h = r.height,
      free = (l, t) =>
        t >= A.t + 8 && l >= 8 && !busy.some(o => l < o.right + 4 && l + w > o.left - 4 && t < o.bottom + 4 && t + h > o.top - 4);
    // столбцы справа налево (у ряда сумок, левее каждого открытого окна), в столбце — снизу вверх (над рядом, над каждым окном)
    const xs = [br.right, ...busy.map(o => o.left - 8)].sort((a, b) => b - a),
      ys = [br.top - 8, ...busy.map(o => o.top - 8)].sort((a, b) => b - a);
    let pos = null;
    for (const x of xs) {
      for (const y of ys) if (!pos && free(x - w, y - h)) pos = [x - w, y - h];
      if (pos) break;
    }
    if (!pos) pos = [Math.max(8, br.right - w), Math.max(A.t + 8, br.top - 8 - h)];
    el.style.left = Math.round(pos[0]) + 'px';
    el.style.top = Math.round(pos[1]) + 'px';
    busy.push({ left: pos[0], top: pos[1], right: pos[0] + w, bottom: pos[1] + h });
  }
}
function shut(k) {
  const el = W.get(k);
  W.delete(k);
  if (sel && sel.k === k) sel = null;
  if (menuK === k) menuK = '';
  if (el) {
    const back = el.contains(document.activeElement);
    el.remove();
    if (back && bar) {
      const b = bar.querySelector(`[data-bbag="${CSS.escape(k)}"]`);
      if (b) b.focus({ preventScroll: true });
    }
  }
  soon();
}
function closeAll(quiet) {
  for (const k of [...W.keys()]) {
    const el = W.get(k);
    W.delete(k);
    if (el) el.remove();
  }
  sel = null;
  menuK = '';
  if (!quiet) soon();
}
async function toggle(k) {
  if (W.has(k)) return shut(k);
  await open(k);
  soon();
}
// клавиша B: открыто хоть одно окно — закрыть все; иначе открыть все сумки (или «Весь инвентарь», если так выбрано
// или сумок нет)
async function toggleAll(id) {
  if (W.size) return closeAll();
  const c = await charGet(id || cidNow());
  if (!c) return;
  if (!bagSys(c.system)) return toast(`У системы персонажа «${c.name || 'персонаж'}» нет снаряжения списком: сумок нет.`);
  if (cid !== c.id) {
    closeAll(true);
    cid = c.id;
  }
  await draw();
  const M = model(c, await sysGet(c.system)),
    keys = O.key === 'all' || !M.bags.length ? [ALL] : M.bags.filter(b => M.carried(b)).map(b => Inv.id(b));
  if (!keys.length) keys.push(ALL);
  const L = [];
  for (const k of keys) L.push(await open(k, { focus: false, noPlace: true }));
  spot(L.filter(Boolean));
  if (L[0]) L[0].focus({ preventScroll: true });
  soon();
}

// ---------- изменения ----------
function persist(c) {
  Chars.commit(c, 'bags');
  soon();
}
// положить вещь: в сумку (id) или «при себе» (SELF); сумку — не в саму себя и не в то, что лежит в ней
function moveTo(M, e, to) {
  const L = M.L;
  if (!L.includes(e)) return false;
  if (to === SELF || to === ALL) {
    if (!Inv.inBox(L, e)) return false;
    e.inside = '';
    // из сумки — «при себе», а не сразу надето
    if (M.eng === 'dnd2024') (e.ac || e.dmg) && (e.equipped = false);
    else e.worn = false;
    toast(`При себе: ${M.nm(e)}`);
    return true;
  }
  const b = L.find(x => Inv.id(x) === to),
    r = b ? Inv.into(L, e, b) : 'same';
  if (r === 'loop') return (toast('Нельзя положить сумку в саму себя', 'bad'), false);
  if (r !== 'ok') return false;
  toast(`В «${M.nm(b)}»: ${M.nm(e)}`);
  return true;
}
// Delete: убрать выбранную вещь; «Вернуть» в сообщении или Ctrl+Z возвращает инвентарь как был.
// Обвесы уходят с вещью, содержимое сумки остается там, где лежала сумка (как в виде «Инвентарь»)
async function delSel() {
  if (!sel) return false;
  const c = await charGet(cid);
  if (!c) return false;
  const M = model(c, await sysGet(c.system)),
    L = M.L,
    e = sel.e;
  if (!L.includes(e)) return ((sel = null), false);
  const before = JSON.stringify(L),
    nm = M.nm(e),
    k = sel.k;
  Inv.remove(L, e);
  sel = null;
  persist(c);
  const el = W.get(k);
  if (el) setTimeout(() => (el.querySelector('.bgw-c[data-bi]') || el.querySelector('[data-bgx]')).focus({ preventScroll: true }), 90);
  toastUndo(`Удален: ${nm}`, async () => {
    const x = await charGet(c.id);
    if (!x) return;
    x.data = x.data || {};
    x.data.equip = JSON.parse(before);
    persist(x);
    toast(`Возвращен: ${nm}`);
  });
  return true;
}
async function menuAct(k, a, v) {
  const c = await charGet(cid);
  if (!c) return;
  const M = model(c, await sysGet(c.system)),
    b = k === ALL ? null : M.L.find(e => Inv.id(e) === k);
  if (a === 'sort' || a === 'key') O[a] = v;
  else if (a === 'empty' || a === 'away' || a === 'bar') O[a] = !O[a];
  if (['sort', 'key', 'empty', 'away', 'bar'].includes(a)) {
    keep();
    if (a === 'bar' && !O.bar) toast('Ряд сумок скрыт: сумки открывает клавиша B, вернуть ряд — в настройках «Весь инвентарь».');
    return soon();
  }
  menuK = '';
  if (a === 'ren' && b) {
    const dict = (M.G && M.G.ruName(M.S, 'e', { ...b, ru: '' })) || b.name;
    const val = await askText('Название сумки', M.nm(b));
    if (val == null) return soon();
    const t = String(val).trim();
    if (!t || t === dict) delete b.ru;
    else b.ru = t;
    toast('Название: ' + (t || dict));
    return persist(c);
  }
  if (a === 'drop' && b) {
    if (M.carried(b)) {
      M.setOff(b, true);
      toast(`Сброшено: ${M.nm(b)} — вещи в ней не идут в нагрузку`);
    } else {
      M.setOff(b, false);
      toast('Поднято: ' + M.nm(b));
    }
    return persist(c);
  }
  if (a === 'sheet') {
    closeAll();
    // D&D и PF2e: вкладка листа со снаряжением — то же действие, что у клавиши I
    if (M.d20) return G$.Hotkeys && G$.Hotkeys.act('inv', c.id);
    if (!sheetNew(c)) {
      sheetView(c, 'new');
      await Chars.save(c, 'bags');
    }
    return G$.go('char', { charId: c.id, tab: 'sheet' });
  }
  soon();
}

// ---------- события ----------
const winOf = t => t && t.closest && t.closest('.bgw');
document.addEventListener('click', async ev => {
  const t = ev.target;
  if (!t || !t.closest) return;
  const bb = t.closest('#bagBar [data-bbag]');
  if (bb) return toggle(bb.dataset.bbag);
  const w = winOf(t);
  if (!w) {
    if (menuK) {
      menuK = '';
      soon();
    }
    return;
  }
  const k = w.dataset.bag;
  if (t.closest('[data-bgx]')) return shut(k);
  if (t.closest('[data-bgall]')) return toggle(ALL);
  if (t.closest('[data-bgset]')) {
    menuK = menuK === k ? '' : k;
    await draw();
    if (menuK) {
      const f = w.querySelector('.bgw-menu .bgw-mi');
      if (f) f.focus({ preventScroll: true });
    }
    return;
  }
  const m = t.closest('[data-bgm]');
  if (m) return menuAct(k, m.dataset.bgm, m.dataset.v);
  if (menuK === k && !t.closest('.bgw-menu')) {
    menuK = '';
    soon();
  }
  const p = t.closest('[data-bgp]');
  if (p) {
    const id = p.dataset.bgp,
      i = O.hide.indexOf(id);
    if (i >= 0) O.hide.splice(i, 1);
    else O.hide.push(id);
    keep();
    return soon();
  }
  const cell = t.closest('.bgw-c[data-bi]');
  if (cell) {
    const c = charOf(cid),
      e = c && ((c.data || {}).equip || [])[Number(cell.dataset.bi)];
    if (!e) return;
    // повторное нажатие на выбранное снимает выбор (правило проекта, ui-select.js)
    sel = sel && sel.k === k && sel.e === e ? null : { k, e };
    return draw();
  }
});
// выбор снимается щелчком по пустому месту окна и Esc (Esc окна — раньше: сначала меню, потом выбор, потом окно)
Sel.on({
  root: () => [...W.values()].find(el => sel && el.dataset.bag === sel.k) || null,
  item: '.bgw-c[data-bi]',
  has: () => !!sel,
  clear: () => {
    sel = null;
    draw();
  },
  esc: false,
});
escLayer(
  () => {
    const L = [...W.values()];
    return L.find(el => el.contains(document.activeElement)) || L[L.length - 1] || null;
  },
  e => {
    const el = winOf(e.target) || [...W.values()].pop();
    if (!el) return false;
    const k = el.dataset.bag;
    if (menuK === k) {
      menuK = '';
      draw().then(() => {
        const b = el.querySelector('[data-bgset]');
        if (b) b.focus({ preventScroll: true });
      });
      return;
    }
    if (sel && sel.k === k) {
      sel = null;
      return void draw();
    }
    shut(k);
  }
);
document.addEventListener('keydown', e => {
  const w = winOf(e.target);
  if (!w || e.ctrlKey || e.altKey || e.metaKey) return;
  const a = e.target;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable) return;
  if (e.key === 'Delete' && sel && !e.defaultPrevented) {
    e.preventDefault();
    e.stopPropagation();
    return void delSel();
  }
  // стрелки — по ячейкам сетки, Enter и пробел — выбрать
  const cell = a.closest && a.closest('.bgw-c[data-bi]');
  // фокус на самом окне: стрелка ведет к первой вещи
  if (!cell && a === w && /^Arrow/.test(e.key)) {
    const f = w.querySelector('.bgw-c[tabindex="0"]');
    if (f) {
      e.preventDefault();
      f.focus({ preventScroll: true });
    }
    return;
  }
  if (!cell) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    return void cell.click();
  }
  const C = [...w.querySelectorAll('.bgw-c[data-bi]')],
    i = C.indexOf(cell),
    n = colsOf(w),
    d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: n, ArrowUp: -n, Home: -i, End: C.length - 1 - i }[e.key];
  if (d === undefined) return;
  e.preventDefault();
  e.stopPropagation();
  const j = Math.max(0, Math.min(C.length - 1, i + d));
  C.forEach((x, q) => (x.tabIndex = q === j ? 0 : -1));
  C[j].focus({ preventScroll: true });
});
// перетаскивание вещи: в другое окно сумки, на значок сумки в ряду или на место в «Весь инвентарь»
document.addEventListener('dragstart', e => {
  const cell = e.target && e.target.closest && e.target.closest('.bgw-c[data-bi]');
  if (!cell) return;
  const c = charOf(cid),
    x = c && ((c.data || {}).equip || [])[Number(cell.dataset.bi)];
  if (!x) return;
  drag = { cid, e: x };
  e.dataTransfer.effectAllowed = 'move';
  try {
    e.dataTransfer.setData('text/plain', x.name || '');
  } catch {
    /* без данных — перетаскивание все равно идет */
  }
});
const dropAt = t => t && t.closest && (t.closest('#bagBar [data-bbag], .bgw [data-bgp]') || t.closest('.bgw'));
const dropKey = z => ((z.dataset.bbag || z.dataset.bgp || z.dataset.bag) === AWAY ? '' : z.dataset.bbag || z.dataset.bgp || z.dataset.bag);
document.addEventListener('dragover', e => {
  if (!drag) return;
  const z = dropAt(e.target);
  if (!z || !dropKey(z)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.bb-drop').forEach(x => x !== z && x.classList.remove('bb-drop'));
  z.classList.add('bb-drop');
});
document.addEventListener('dragend', () => {
  drag = null;
  document.querySelectorAll('.bb-drop').forEach(x => x.classList.remove('bb-drop'));
});
document.addEventListener('drop', async e => {
  if (!drag) return;
  const z = dropAt(e.target),
    d = drag;
  drag = null;
  document.querySelectorAll('.bb-drop').forEach(x => x.classList.remove('bb-drop'));
  if (!z || d.cid !== cid) return;
  const k = dropKey(z);
  if (!k) return;
  e.preventDefault();
  const c = await charGet(cid);
  if (!c) return;
  const M = model(c, await sysGet(c.system));
  if (moveTo(M, d.e, k)) persist(c);
});

// ---------- когда перерисовать ----------
// смена экрана (body[data-view]), правка персонажа, сохранение, выбор токена на столе (щелчок, клавиши), размер окна
if (typeof document !== 'undefined') {
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  bus.on('char', ({ id, c }) => {
    if (cache.has(id)) cache.set(id, c);
    soon();
  });
  document.addEventListener('pointerup', ev => !winOf(ev.target) && soon(), true);
  document.addEventListener(
    'keyup',
    ev => {
      const a = ev.target || {};
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || '') && !a.isContentEditable) soon();
    },
    true
  );
  addEventListener('resize', () => {
    place();
    soon();
  });
  bus.on('table-side', place);
  document.addEventListener('vtt-ready', soon);
  setTimeout(soon, 500);
  // стол игрока открывается без смены экрана и без щелчка (сеть): раз в секунду сверить, чей персонаж, — дешево, без отрисовки
  let seen = '';
  setInterval(() => {
    const id = cidNow();
    if (id !== seen) {
      seen = id;
      soon();
    }
  }, 1000);
}
WinFloat.register({ name: 'bags', sel: '.bgw', head: '.bgw-h', key: el => 'bag:' + el.dataset.bag, min: [180, 150] });

// клавиша B (hotkeys.js): у ведущего на столе она — инструмент «Разрушение», сумки — кнопкой ряда
const keyOk = () => {
  const T = tbl();
  return !(T && T.ts && !T.ts.player && !T.ts.netp);
};
const BagBar = {
  toggleAll,
  open: k => open(k || ALL),
  close: closeAll,
  keyOk,
  isOpen: k => (k ? W.has(k) : W.size > 0),
  // для проверок
  _st: () => ({ cid, open: [...W.keys()], sel: sel ? { k: sel.k, name: sel.e.name } : null, O: { ...O } }),
};
reg({ BagBar: () => BagBar });
export { BagBar };
