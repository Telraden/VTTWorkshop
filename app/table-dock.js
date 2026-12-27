import { TS } from './table-state.js';
import { bus } from './reg.js';
// Стол: общая раскладка нижних блоков карты (замечание автора 26.12.2026: часы календаря закрывали панель быстрых действий).
// Прежде каждый блок ставил себя сам и знал не всех соседей. Теперь место считается здесь, по порядку важности: панель
// быстрых действий, масштаб вложенных карт, «3D», часы, ряд сумок, «В игре», всплывающее сообщение. Блок встает как можно
// ниже, но не на те, что уже стоят, не на колонку инструментов и не на нижнюю шторку (телефон).
// Место — переменные --dk-… на body (сверка Morph их не снимает), правила — в css/ux-table.css. VTT Workshop © Sardor Isakhodjaev
const GAP = 6,
  BASE = 8,
  LEFT = 46; // правее колонки инструментов
const BLOCKS = {
  hot: '.tb-c .tb-hot', // в бою ячейки — в рамке боевой панели и отдельным блоком не считаются
  arg: '.tb-arg',
  nest: '.tb-nest',
  d3: '.tb-c > .tb-3d',
  clock: '.tb-clock',
  bags: '.bbar',
  users: '.tb-users',
  toast: '.toast',
  rail: '.tb-rail',
  side: '.tb-side',
};
const rect = e => {
  if (!e || !e.getClientRects().length) return null;
  const r = e.getBoundingClientRect();
  return r.width && r.height ? r : null;
};
function place() {
  const host = TS.root && TS.root.querySelector('.tb-c'),
    H = rect(host);
  if (!H) return;
  const $ = k => document.querySelector(BLOCKS[k]),
    css = document.body.style,
    set = (k, v) => css.getPropertyValue(k) !== v && css.setProperty(k, v),
    busy = []; // занятые места: [слева, сверху, справа, снизу]
  // нижний край блока w×h с левым краем x: ниже всего, где он ни на что не попадает
  const low = (x, w, h, L = busy) => {
    let b = H.bottom - BASE;
    for (let i = 0; i <= L.length; i++) {
      const o = L.filter(q => q[0] < x + w + GAP && q[2] > x - GAP && q[1] < b + GAP && q[3] > b - h - GAP);
      if (!o.length) break;
      b = Math.min(...o.map(q => q[1])) - GAP;
    }
    return b;
  };
  // узкая карта рядом с открытой панелью: ячейки уже, а совсем узкая — в два ряда; у часов — без кнопок времени
  const wide = innerWidth > 760;
  document.body.classList.toggle('dk-slim', wide && H.width < 730);
  document.body.classList.toggle('dk-clk', wide && H.width < 620);
  document.body.classList.toggle('dk-two', wide && H.width < 520);
  const put = (x, w, b, h) => busy.push([x, b - h, x + w, b]);
  const up = b => Math.round(H.bottom - b) + 'px';
  // нижняя шторка телефона лежит поверх карты; на широком экране панель — рядом с картой
  const S = rect($('side')),
    over = S && S.left < H.right - 8 && S.right > H.left + 8;
  if (over) busy.push([S.left, S.top, S.right, S.bottom]);
  // панель быстрых действий: по центру карты, на телефоне — над шторкой
  const hot = rect($('hot'));
  if (hot) {
    const b = low(hot.left, hot.width, hot.height);
    set('--dk-hot', up(b));
    put(hot.left, hot.width, b, hot.height);
  }
  // боевая панель (table-argon.js): по центру карты над быстрыми действиями, не шире карты без колонки инструментов
  const arg = rect($('arg')),
    pad = wide ? LEFT + 8 : 8;
  set('--dk-arg-w', Math.round(H.width - pad * 2) + 'px');
  if (arg) {
    const w = Math.min(arg.width, H.width - pad * 2),
      x = (H.left + H.right - w) / 2,
      b = low(x, w, arg.height);
    set('--dk-arg', Math.round(innerHeight - b) + 'px');
    set('--dk-arg-x', Math.round(x) + 'px');
    put(x, w, b, arg.height);
  }
  // колонка инструментов кончается над тем, что под ней, лишнее прокручивается
  const R = rect($('rail'));
  let rail = null;
  if (R) {
    const end = Math.min(H.bottom, ...busy.filter(q => q[0] < R.right + GAP && q[2] > R.left).map(q => q[1])) - BASE;
    set('--dk-rail', Math.max(120, Math.round(end - R.top)) + 'px');
    rail = [R.left, R.top, R.right, Math.min(end, R.top + $('rail').scrollHeight + 2)];
    busy.push(rail);
  }
  // масштаб вложенных карт: полоса — по наибольшей ширине, чтобы блок не прыгал, когда список раскрывают
  const nest = rect($('nest'));
  if (nest) {
    const x = H.right - 12 - nest.width,
      wide = Math.max(nest.width, Math.min(innerWidth * 0.46, 420, H.width - LEFT - 24)),
      b = low(H.right - 12 - wide, wide, 40);
    set('--dk-nest', up(b));
    put(x, nest.width, b, nest.height);
  }
  // «3D»: в углу, а если туда доходит колонка инструментов — правее нее. На узком экране — справа сверху (map-3d-table.js)
  const d3 = rect($('d3')),
    phone = innerWidth <= 600;
  let cx = H.left + LEFT;
  if (d3 && phone) busy.push([d3.left, d3.top, d3.right, d3.bottom]);
  else if (d3) {
    const L = [H.left + 8, H.left + LEFT].map(x => [low(x, d3.width, d3.height), x]),
      [b, x] = L[0][0] >= L[1][0] ? L[0] : L[1];
    set('--dk-d3', up(b));
    set('--dk-d3-x', Math.round(x - H.left) + 'px');
    put(x, d3.width, b, d3.height);
    cx = Math.max(cx, x + d3.width + GAP);
  }
  // часы: рядом с «3D», а если там тесно — над ним
  const clock = rect($('clock'));
  if (clock) {
    const L = [cx, H.left + LEFT].map(x => [x + clock.width > H.right - 8 ? -1e9 : low(x, clock.width, clock.height), x]),
      [b, x] = L[0][0] >= L[1][0] ? L[0] : [low(L[1][1], clock.width, clock.height), L[1][1]];
    set('--dk-clock', up(b));
    set('--dk-clock-x', Math.round(x - H.left) + 'px');
    put(x, clock.width, b, clock.height);
  }
  // окно «Добавить на сцену» и «Кубы» — над «3D» и часами
  const left = busy.filter(q => q !== rail && q[0] < H.left + 330 && q[2] > H.left + 50 && q[3] > H.bottom - 160).map(q => q[1]);
  set('--dk-left', Math.max(84, Math.round(H.bottom - Math.min(H.bottom, ...left)) + GAP) + 'px');
  // ряд сумок (bag-bar.js) — fixed, от низа окна
  const bags = rect($('bags'));
  if (bags) {
    const x = H.right - 12 - bags.width,
      b = low(x, bags.width, bags.height);
    set('--dk-bags', Math.round(innerHeight - b) + 'px');
    put(x, bags.width, b, bags.height);
  }
  // «В игре»: целиком, если помещается под шапкой стола; иначе короче, с прокруткой; совсем нет места — не показан
  const users = rect($('users'));
  let full = false;
  if (users) {
    const x = H.left + LEFT + GAP,
      w = users.width,
      h = $('users').scrollHeight + 2,
      msg = 54, // место для сообщения над списком
      // выше этого список не поднимается: шапка стола и блоки над ним
      roof = b =>
        Math.max(H.top + 52, ...busy.filter(q => q[0] < x + w + GAP && q[2] > x - GAP && q[3] <= b - 60).map(q => q[3] + GAP)) + msg;
    let b = low(x, w, h),
      room = h;
    if (b - h < roof(b)) {
      b = low(x, w, 60);
      room = Math.min(h, Math.max(60, b - roof(b)));
      full = b - room < roof(b) - 1;
    }
    set('--dk-users', up(b));
    set('--dk-users-h', Math.round(room) + 'px');
    if (!full) put(x, w, b, room);
  }
  document.body.classList.toggle('dk-full', full);
  // сообщение — по центру карты, а не окна: не лежит на правой панели
  set('--dk-tl', Math.round(H.left) + 'px');
  set('--dk-tr', Math.round(innerWidth - H.right) + 'px');
  const t = $('toast');
  if (t && t.offsetWidth) {
    // места не осталось (низкое окно телефона) — под шапкой стола
    const b = Math.max(H.top + 52 + t.offsetHeight, low((H.left + H.right - t.offsetWidth) / 2, t.offsetWidth, t.offsetHeight));
    set('--dk-toast', Math.round(innerHeight - b) + 'px');
  }
}
let raf = 0,
  late = 0;
const soon = () => {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      place();
    });
  // и еще раз, когда все улеглось: блок могли застать на полпути (панель слотов наполняется не сразу)
  clearTimeout(late);
  late = setTimeout(place, 250);
};
// следить за размером каждого блока: он меняется и без перерисовки стола (набор слотов, раскрытый ряд «3D», новое сообщение)
let ro = null;
const seen = new WeakSet();
function watch() {
  if (!TS.root || !TS.root.isConnected) return;
  let fresh = false;
  for (const s of ['.tb-c', ...Object.values(BLOCKS)]) {
    const e = document.querySelector(s);
    if (!e || seen.has(e)) continue;
    seen.add(e);
    ro.observe(e);
    fresh = true;
  }
  if (fresh) soon();
}
if (typeof ResizeObserver !== 'undefined') {
  ro = new ResizeObserver(soon);
  // новый блок или новое содержимое блока (кроме правой панели: ее размер ловит ResizeObserver)
  const inner = Object.values(BLOCKS)
    .filter(q => q !== BLOCKS.side)
    .join();
  bus.on('dom', recs => {
    watch();
    if (TS.root && TS.root.isConnected && (recs || []).some(r => r.target.closest && r.target.closest(inner))) soon();
  });
  addEventListener('resize', soon);
}
const Dock = { place, soon };
export { Dock };
