// Плавающие окна — один общий механизм (решения автора 14.12.2026): перетаскивание за заголовок, изменение размера за любой
// край и угол (курсоры как у окон Windows: n/s/e/w/ne/nw/se/sw; окно, прижатое к низу, растет вверх за верхний край), видимая
// ручка в правом нижнем углу, минимальный размер, окно не заходит под шапку (и нижнюю панель на узком экране) и не вылезает за
// экран — и после смены размера окна приложения или вида меню; место и размер помнятся (у окон стола — для каждой кампании),
// двойной щелчок по заголовку — размер по умолчанию; с клавиатуры: Alt+стрелки — сдвинуть, Alt+Shift+стрелки — размер.
// Окна подключаются описанием, без правки их модулей (как WinDock, win-dock.js) — win-float-adapters.js:
//   WinFloat.register({
//     name: 'quick',                 // имя для отладки и ключа памяти
//     sel: '.qwin[data-qcid]',       // окно
//     head: '.qw-h' | el => el,      // заголовок (за него тащат); без head — окно не тащится, только размер
//     key: 'quick' | el => '…',      // ключ памяти места и размера (нет — не помнится)
//     camp: true,                    // окно стола: память своя у каждой кампании
//     min: [280, 200],               // наименьший размер
//     modal: true,                   // окно внутри затемнения (.mdl): поверх других не поднимается
//     edges: 'w',                    // какие края тянутся (по умолчанию все); 'w' — только левый (боковая панель)
//     dock: 'right',                 // боковая панель у правого края: двигается только ширина, место сбоку не меняется
//     match: el => bool,             // дополнительная проверка (окно-модаль по содержимому)
//     onBox: el => …,                // размер или место поменялись (боковая панель сдвигает страницу)
//   });
// Своего кода перетаскивания у окон нет (убран по аудиту 6, 17.12.2026): заголовок и края ловятся здесь раньше всех
// (pointerdown на document в фазе захвата). После перетаскивания рукой окно получает событие 'wf-end' ({ mode: 'move' | 'size' }). Экран ведущего и чат подключают другие треды тем же register.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';

const R = []; // описания окон
const EDGE = 7; // ширина края, за который тянут размер (внутри окна)
const MOVE = 3; // сдвиг мыши, с которого начинается перетаскивание
const STEP = 20; // шаг Alt+стрелок
const ZMAX = 89; // выше — только окна подтверждения (.mdl.ask, 90)
const LS = 'vtt:wf:';

const regOf = el => el && el._wf;
const camp = () => {
  const T = G$.TableStore;
  const c = T && T.curCamp ? T.curCamp() : G$.state && G$.state.tableCamp;
  return c || '';
};
const keyOf = (el, r) => {
  const k = typeof r.key === 'function' ? r.key(el) : r.key;
  if (!k) return '';
  return LS + k + (r.camp ? ':' + (camp() || '-') : '');
};
const load = k => {
  try {
    return k ? JSON.parse(localStorage.getItem(k) || 'null') : null;
  } catch {
    return null;
  }
};
const store = (k, v) => {
  try {
    if (!k) return;
    if (v) localStorage.setItem(k, JSON.stringify(v));
    else localStorage.removeItem(k);
  } catch {
    /* память переполнена — место просто не запомнится */
  }
};
// видимая область для окон: ниже шапки (и вкладок), выше нижней панели разделов на узком экране
function area() {
  const top = document.querySelector('header.top'),
    bn = document.getElementById('mnuBnav');
  let t = 0,
    b = innerHeight;
  if (top && top.getClientRects().length) t = Math.max(0, Math.round(top.getBoundingClientRect().bottom));
  if (bn && bn.getClientRects().length && bn.offsetHeight) b = Math.min(b, Math.round(bn.getBoundingClientRect().top));
  // окна в затемнении (модальные) — по всему экрану ниже шапки так же: шапку не закрывают
  return { l: 0, t, r: innerWidth, b: Math.max(t + 80, b) };
}
const headOf = (el, r) => (!r.head ? null : typeof r.head === 'function' ? r.head(el) : el.querySelector(r.head));
const interactive = t =>
  t.closest(
    'button, input, select, textarea, a, label, [contenteditable=""], [contenteditable="true"], [role="slider"], [draggable="true"]'
  );
const visible = el => el.isConnected && !el.hidden && el.getClientRects().length > 0;

// ---------- размеры и место ----------
// перевести окно на left/top/width/height в точках (а не right/bottom/transform из его стилей): дальше двигаем только их
function pin(el) {
  if (el._wfPinned) return;
  const r = el.getBoundingClientRect();
  const s = el.style;
  s.position = 'fixed';
  s.left = Math.round(r.left) + 'px';
  s.top = Math.round(r.top) + 'px';
  // размер, заданный через right/bottom (или растянутый по экрану), держим как был: иначе после снятия right/bottom
  // окно сожмется по содержимому
  const m = (el._wf && el._wf.min) || [0, 0];
  s.width = Math.round(Math.max(m[0], Math.min(r.width, innerWidth))) + 'px';
  s.height = Math.round(Math.max(m[1], Math.min(r.height, innerHeight))) + 'px';
  s.right = 'auto';
  s.bottom = 'auto';
  s.margin = '0';
  s.transform = 'none';
  el._wfPinned = true;
}
function setBox(el, x, y, w, h) {
  const s = el.style;
  if (w != null) {
    s.width = Math.round(w) + 'px';
    s.maxWidth = 'none';
  }
  if (h != null) {
    s.height = Math.round(h) + 'px';
    s.maxHeight = 'none';
  }
  if (x != null) s.left = Math.round(x) + 'px';
  if (y != null) s.top = Math.round(y) + 'px';
  grip(el);
  const r0 = regOf(el);
  if (r0 && r0.onBox) r0.onBox(el);
}
// окно целиком в видимой области: сначала размер не больше области, потом место
function clamp(el) {
  const r0 = regOf(el);
  if (!r0 || !visible(el)) return;
  const A = area(),
    r = el.getBoundingClientRect();
  if (r0.dock === 'right') {
    const w = Math.min(r.width, A.r - 40);
    if (w < r.width) setBox(el, null, null, w, null);
    return;
  }
  const out = r.top < A.t - 0.5 || r.left < A.l - 0.5 || r.right > A.r + 0.5 || r.bottom > A.b + 0.5;
  if (!out) return grip(el);
  pin(el);
  const w = Math.min(r.width, A.r - A.l),
    h = Math.min(r.height, A.b - A.t),
    x = Math.max(A.l, Math.min(A.r - w, r.left)),
    y = Math.max(A.t, Math.min(A.b - h, r.top));
  setBox(el, x, y, w < r.width - 0.5 ? w : null, h < r.height - 0.5 ? h : null);
}
const clampAll = () => {
  for (const el of document.querySelectorAll('.wf')) clamp(el);
};
function save(el) {
  const r0 = regOf(el),
    k = r0 && keyOf(el, r0);
  if (!k || !visible(el)) return;
  const r = el.getBoundingClientRect(),
    v = { w: Math.round(r.width), h: Math.round(r.height) };
  if (r0.dock !== 'right') {
    v.x = Math.round(r.left);
    v.y = Math.round(r.top);
  }
  if (el.style.width === '' && el.style.height === '') v.def = 1;
  store(k, v);
}
function restore(el) {
  const r0 = regOf(el);
  if (!r0) return; // окно закрыли раньше, чем дошла очередь до его места (журнал ошибок 27.12.2026: reading 'key')
  const v = load(keyOf(el, r0));
  if (!v) return clamp(el);
  if (r0.dock === 'right') {
    if (!v.def && v.w) setBox(el, null, null, v.w, null);
    return clamp(el);
  }
  pin(el);
  if (v.def) setBox(el, v.x, v.y, null, null);
  else setBox(el, v.x, v.y, v.w, v.h);
  clamp(el);
}
// размер по умолчанию (двойной щелчок по заголовку): размер из стилей окна, место остается (но в видимой области)
function reset(el) {
  const s = el.style;
  s.width = s.height = s.maxWidth = s.maxHeight = '';
  clamp(el);
  save(el);
}
// поднять окно над другими плавающими (у модальных — свое затемнение)
function raise(el) {
  const r0 = regOf(el);
  if (!r0 || r0.modal) return;
  let z = 0;
  for (const o of document.querySelectorAll('.wf:not(.wf-modal)'))
    if (o !== el) z = Math.max(z, parseInt(getComputedStyle(o).zIndex, 10) || 0);
  const mine = parseInt(getComputedStyle(el).zIndex, 10) || 0;
  if (mine <= z) el.style.zIndex = String(Math.min(ZMAX, z + 1));
}

// ---------- видимая ручка в правом нижнем углу: отдельный элемент поверх угла (окно может прокручиваться) ----------
function grip(el) {
  const r0 = regOf(el);
  if (!r0) return;
  let g = el._wfGrip;
  const can = /se/.test(r0.edgeSet) || (r0.edgeSet.includes('s') && r0.edgeSet.includes('e'));
  if (!can || !visible(el)) {
    if (g) g.hidden = true;
    return;
  }
  if (!g) {
    g = el._wfGrip = document.createElement('span');
    g.className = 'wf-grip';
    g.setAttribute('aria-hidden', 'true');
    g._wfFor = el;
    document.body.appendChild(g);
  }
  const r = el.getBoundingClientRect(),
    z = getComputedStyle(el).zIndex;
  g.hidden = false;
  g.style.left = Math.round(r.right - 14) + 'px';
  g.style.top = Math.round(r.bottom - 14) + 'px';
  g.style.zIndex = z === 'auto' ? '1' : String(+z + (r0.modal ? 1 : 0));
}
const gripsSync = () => {
  for (const g of document.querySelectorAll('.wf-grip')) {
    const el = g._wfFor;
    if (!el || !el.isConnected) g.remove();
    else grip(el);
  }
};

// ---------- подключение ----------
function attach(el, r) {
  if (el._wf) return;
  el._wf = r;
  el.classList.add('wf');
  if (r.modal) el.classList.add('wf-modal');
  if (r.dock === 'right') el.classList.add('wf-dock');
  if (typeof ResizeObserver === 'function') {
    let t = 0;
    new ResizeObserver(() => {
      gripsSync();
      clearTimeout(t);
      t = setTimeout(() => clamp(el), 60);
    }).observe(el);
  }
  // окно могли создать скрытым (hidden) и показать позже: место — когда появится
  const go = () => (visible(el) ? restore(el) : setTimeout(() => visible(el) && restore(el), 120));
  requestAnimationFrame(go);
}
function scan(root) {
  if (!root || root.nodeType !== 1) return;
  for (const r of R) {
    const list = [];
    if (root.matches(r.sel)) list.push(root);
    const up = root.parentElement && root.parentElement.closest(r.sel);
    if (up) list.push(up);
    list.push(...root.querySelectorAll(r.sel));
    for (const el of list) if (!el._wf && (!r.match || r.match(el))) attach(el, r);
  }
}
const mo = new MutationObserver(ms => {
  let gone = false;
  for (const m of ms) {
    for (const n of m.addedNodes) scan(n);
    if (m.removedNodes.length) gone = true;
    // показали скрытое окно (hidden снят)
    if (m.type === 'attributes' && m.target._wf && !m.target.hidden) requestAnimationFrame(() => restore(m.target));
  }
  if (gone) gripsSync();
});
mo.observe(document.body || document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });

// ---------- мышь: край — размер, заголовок — место ----------
// какой край под точкой: '', 'n', 'se'…
// t — что под точкой: кнопка у края (крестик) остается кнопкой, край под ней размер не тянет (замечание автора 27.12.2026)
function edgeAt(el, x, y, t) {
  const r0 = regOf(el);
  if (!r0 || !r0.edgeSet) return '';
  if (t && t.closest && t.closest('button, a[href]')) return '';
  const r = el.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return '';
  let v = '',
    h = '';
  if (y - r.top <= EDGE) v = 'n';
  else if (r.bottom - y <= EDGE) v = 's';
  if (x - r.left <= EDGE) h = 'w';
  else if (r.right - x <= EDGE) h = 'e';
  // угол — зона пошире: в него проще попасть
  if (!v && !h && r.right - x <= 16 && r.bottom - y <= 16) return r0.edgeSet.includes('se') ? 'se' : '';
  const d = v + h;
  if (!d) return '';
  if (d.length === 2 && !r0.edgeSet.includes(d)) return r0.edgeSet.includes(v) ? v : r0.edgeSet.includes(h) ? h : '';
  return r0.edgeSet.includes(d) ? d : '';
}
const winAt = t => {
  const el = t && t.closest && t.closest('.wf');
  return el && el._wf ? el : null;
};
let drag = null; // { el, mode: 'move'|'size', d, x, y, r, moved }
let curDir = '';
function setCursor(d) {
  if (d === curDir) return;
  const h = document.documentElement;
  if (curDir) h.classList.remove('wf-cur-' + curDir);
  curDir = d;
  if (d) h.classList.add('wf-cur-' + d);
}
document.addEventListener(
  'pointerdown',
  e => {
    if (e.button !== 0) return;
    // ручка угла
    const g = e.target.closest && e.target.closest('.wf-grip');
    let el = g ? g._wfFor : winAt(e.target);
    if (!el) return;
    const r0 = regOf(el);
    const d = g ? 'se' : edgeAt(el, e.clientX, e.clientY, e.target);
    let mode = '';
    if (d) mode = 'size';
    else {
      const hd = headOf(el, r0);
      // заголовок — и поле окна над ним и рядом (отступ окна до строки заголовка)
      const inHead = hd && (hd.contains(e.target) || (e.target === el && e.clientY <= hd.getBoundingClientRect().bottom));
      if (r0.drag !== false && r0.dock !== 'right' && inHead && !interactive(e.target)) mode = 'move';
    }
    if (!mode) return void requestAnimationFrame(() => raise(el));
    // дальше — наше: свой код окна (перетаскивание, «поднять») не нужен
    e.stopPropagation();
    e.preventDefault();
    raise(el);
    if (mode === 'size' && r0.dock !== 'right') pin(el);
    drag = { el, mode, d, x: e.clientX, y: e.clientY, r: el.getBoundingClientRect(), moved: mode === 'size' };
    if (mode === 'size') document.documentElement.classList.add('wf-busy');
  },
  true
);
document.addEventListener(
  'pointermove',
  e => {
    if (!drag) {
      // курсор над краем окна
      if (e.buttons) return;
      const el = winAt(e.target);
      return setCursor(el ? edgeAt(el, e.clientX, e.clientY, e.target) : e.target.closest && e.target.closest('.wf-grip') ? 'se' : '');
    }
    const { el, r } = drag,
      r0 = regOf(el),
      dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < MOVE) return;
      drag.moved = true;
      pin(el);
      document.documentElement.classList.add('wf-busy');
    }
    const A = area(),
      [mw, mh] = r0.min || [240, 160];
    if (drag.mode === 'move') {
      const x = Math.max(A.l, Math.min(A.r - r.width, r.left + dx)),
        y = Math.max(A.t, Math.min(A.b - Math.min(r.height, A.b - A.t), r.top + dy));
      return setBox(el, x, y, null, null);
    }
    let { left: x, top: y, width: w, height: h } = r;
    const d = drag.d;
    if (d.includes('e')) w = Math.max(mw, Math.min(A.r - r.left, r.width + dx));
    if (d.includes('s')) h = Math.max(mh, Math.min(A.b - r.top, r.height + dy));
    if (d.includes('w')) {
      const nx = Math.max(A.l, Math.min(r.right - mw, r.left + dx));
      w = r.right - nx;
      x = nx;
    }
    if (d.includes('n')) {
      const ny = Math.max(A.t, Math.min(r.bottom - mh, r.top + dy));
      h = r.bottom - ny;
      y = ny;
    }
    if (r0.dock === 'right') return setBox(el, null, null, w, null);
    setBox(el, x, y, d.includes('e') || d.includes('w') ? w : null, d.includes('n') || d.includes('s') ? h : null);
  },
  true
);
const endDrag = () => {
  if (!drag) return;
  const { el, moved, mode } = drag;
  drag = null;
  document.documentElement.classList.remove('wf-busy');
  if (moved) {
    clamp(el);
    save(el);
    // окну — что его сдвинули или растянули рукой (мини-лист после этого не прыгает к токену)
    el.dispatchEvent(new CustomEvent('wf-end', { detail: { mode } }));
    // поглотить щелчок, который браузер пошлет после перетаскивания
    const eat = ev => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true), 0);
  }
};
document.addEventListener('pointerup', endDrag, true);
document.addEventListener('pointercancel', endDrag, true);
document.addEventListener(
  'dblclick',
  e => {
    const el = winAt(e.target);
    if (!el) return;
    const hd = headOf(el, regOf(el));
    if (!hd || !hd.contains(e.target) || interactive(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    reset(el);
  },
  true
);
// ---------- клавиатура: Alt+стрелки — сдвиг, Alt+Shift+стрелки — размер (фокус внутри окна) ----------
document.addEventListener(
  'keydown',
  e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || !/^Arrow/.test(e.key)) return;
    const el = winAt(document.activeElement);
    if (!el) return;
    const r0 = regOf(el);
    e.preventDefault();
    e.stopPropagation();
    const k = e.key.slice(5),
      dx = k === 'Left' ? -STEP : k === 'Right' ? STEP : 0,
      dy = k === 'Up' ? -STEP : k === 'Down' ? STEP : 0,
      r = el.getBoundingClientRect(),
      [mw, mh] = r0.min || [240, 160];
    if (e.shiftKey || r0.dock === 'right' || r0.drag === false) {
      if (!r0.edgeSet) return;
      if (r0.dock !== 'right') pin(el);
      // у боковой панели ширина растет влево
      const w = Math.max(mw, r.width + (r0.dock === 'right' ? -dx : dx)),
        h = Math.max(mh, r.height + dy);
      setBox(el, null, null, w, r0.dock === 'right' ? null : h);
    } else {
      pin(el);
      setBox(el, r.left + dx, r.top + dy, null, null);
    }
    clamp(el);
    save(el);
  },
  true
);
// окно приложения или шапка поменяли размер (вид меню, вторая строка) — окна снова в видимой области
addEventListener('resize', () => requestAnimationFrame(clampAll));
{
  const top = () => document.querySelector('header.top');
  const watch = () => {
    const t = top();
    if (t && typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(clampAll)).observe(t);
    else setTimeout(watch, 300);
  };
  watch();
}
document.addEventListener('ui-look', () => requestAnimationFrame(clampAll));
// другая кампания стола — у окон стола свое место
document.addEventListener('table-camp', () =>
  requestAnimationFrame(() => {
    for (const el of document.querySelectorAll('.wf')) if (regOf(el).camp) restore(el);
  })
);

function register(r) {
  if (R.some(x => x.name === r.name)) return;
  const all = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
  r.edgeSet = r.edges ? all.filter(d => [...d].every(c => r.edges.includes(c))) : all;
  R.push(r);
  scan(document.body);
}
// окно больше не плавает (чат ушел во вкладку стола): снять механизм, ручку угла и свои стили места и размера.
// Снова плавать оно начнет, когда его опять вставят на страницу и подойдет match
function detach(el) {
  if (!el || !el._wf) return;
  if (el._wfGrip) el._wfGrip.remove();
  delete el._wfGrip;
  delete el._wf;
  delete el._wfPinned;
  el.classList.remove('wf', 'wf-modal', 'wf-dock');
  for (const k of [
    'position',
    'left',
    'top',
    'right',
    'bottom',
    'width',
    'height',
    'maxWidth',
    'maxHeight',
    'margin',
    'transform',
    'zIndex',
  ])
    el.style[k] = '';
}
const WinFloat = {
  register,
  detach,
  clamp,
  clampAll,
  reset,
  area,
  names: () => R.map(r => r.name),
  // для проверок: описание окна
  of: el => (regOf(el) ? regOf(el).name : ''),
};
reg({ WinFloat: () => WinFloat });
export { WinFloat };
