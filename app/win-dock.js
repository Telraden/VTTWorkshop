import { G$, reg } from './reg.js';
import { $, icon, toast } from './util.js';
// Окна ↔ вкладки: плавающее окно (быстрый лист персонажа, журнал и др.) тащат за шапку к строке вкладок — строка подсвечивается,
// отпущенное окно закрывается и открывается вкладкой с тем же содержимым. Обратно: вкладку вытаскивают вниз со строки (или меню «В окно
// поверх») — открывается плавающее окно. У каждого вида окна свой адаптер:
//   WinDock.register({
//     name: 'qwin',                       // для отладки
//     sel: '.qwin', head: '.qw-h',        // окно и его шапка (за нее тащат)
//     snap: el => ({ view: 'char', charId, tab: 'sheet' }) | null,   // место для вкладки (как Tabs.open)
//     close: el => …,                     // закрыть окно после превращения (по умолчанию el.remove())
//     fits: snap => bool,                 // вкладку с таким местом можно открыть этим окном
//     win: (snap, at) => …,               // открыть окно по месту вкладки; at = { x, y } в пикселях окна приложения
//     btn: true                           // добавить кнопку «Сделать вкладкой» в шапку (по умолчанию да)
//   });
// VTT Workshop © Sardor Isakhodjaev
const A = []; // адаптеры
const MOVE = 6; // сдвиг мыши в пикселях, с которого шапка считается перетаскиваемой
const adapterOf = el => A.find(a => el.matches && el.matches(a.sel));
const bar = () => $('#tabs');
// точка над строкой вкладок или чуть ниже нее
const overBar = (x, y) => {
  const b = bar();
  if (!b) return false;
  const r = b.getBoundingClientRect();
  return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 10 && y <= r.bottom + 24;
};
let hint = null;
function hot(on, text = 'Отпусти — окно станет вкладкой') {
  const b = bar();
  if (b) b.classList.toggle('wd-hot', !!on);
  if (on && !hint) {
    hint = document.createElement('div');
    hint.className = 'wd-hint';
    hint.textContent = text;
    hint.setAttribute('role', 'status');
    document.body.appendChild(hint);
    const r = b ? b.getBoundingClientRect() : { bottom: 40, left: 8 };
    hint.style.top = Math.round(r.bottom + 6) + 'px';
    hint.style.left = Math.round(r.left + 12) + 'px';
  }
  if (!on && hint) {
    hint.remove();
    hint = null;
  }
}
// превратить окно во вкладку; true — получилось
async function dock(el) {
  const a = adapterOf(el);
  if (!a || !G$.Tabs) return false;
  const s = a.snap(el);
  if (!s) {
    toast('Это окно нельзя открыть вкладкой', 'bad');
    return false;
  }
  if (G$.flushAll) await G$.flushAll({ final: false }).catch(() => {});
  if (a.close) a.close(el);
  else el.remove();
  // вкладка встает рядом с текущей и открывается в фоне, пока пользователь сам не перейдет (настройка «Открывать вкладки в фоне»)
  await (G$.Tabs.openBg ? G$.Tabs.openBg(s, { title: s.title }) : G$.Tabs.open(s));
  return true;
}
// вкладка → плавающее окно: true, если для такого места есть окно (тогда вкладку закрывает вызывающий)
async function undock(snap, at) {
  const a = A.find(x => x.win && x.fits && x.fits(snap));
  if (!a) return false;
  await a.win(snap, at);
  return true;
}
const canUndock = snap => !!snap && A.some(a => a.win && a.fits && a.fits(snap));
// перетаскивание шапки
let d = null; // { a, el, x, y, moved }
document.addEventListener(
  'pointerdown',
  e => {
    if (e.button !== 0 || !A.length) return;
    if (e.target.closest('button, input, select, textarea, a')) return;
    for (const a of A) {
      const h = e.target.closest(a.head),
        el = h && h.closest(a.sel);
      if (el && el.dataset.nodock) return;
      if (el) return void (d = { a, el, x: e.clientX, y: e.clientY, moved: false });
    }
  },
  true
);
document.addEventListener('pointermove', e => {
  if (!d) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVE) d.moved = true;
  if (d.moved) hot(overBar(e.clientX, e.clientY));
});
const end = async e => {
  const x = d;
  d = null;
  const was = !!hint;
  hot(false);
  if (!x || !x.moved || !was || e.type === 'pointercancel') return;
  if (overBar(e.clientX, e.clientY) && x.el.isConnected) await dock(x.el);
};
document.addEventListener('pointerup', end);
document.addEventListener('pointercancel', end);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && d) {
    d = null;
    hot(false);
  }
});
// кнопка «Сделать вкладкой» в шапке окон, у которых ее нет: добавляется при появлении окна
function decorate(root) {
  for (const a of A) {
    if (a.btn === false) continue;
    const list = root.matches && root.matches(a.sel) ? [root] : root.querySelectorAll ? [...root.querySelectorAll(a.sel)] : [];
    for (const el of list) {
      const h = el.querySelector(a.head);
      // окно без вкладки (шпаргалка: data-nodock) — без кнопки
      if (!h || el.dataset.nodock || h.querySelector('[data-wdtab]')) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'x';
      b.dataset.wdtab = '1';
      b.title = 'Сделать вкладкой (или перетащи окно за шапку к строке вкладок)';
      b.setAttribute('aria-label', 'Сделать вкладкой');
      b.innerHTML = icon('u-tab-new');
      const x = h.querySelector('[data-qwx], .x:last-child');
      h.insertBefore(b, x || null);
    }
  }
}
const mo = new MutationObserver(ms => {
  for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) decorate(n);
});
mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wdtab]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const a = A.find(x => b.closest(x.sel));
  if (a) dock(b.closest(a.sel));
});
function register(a) {
  if (!A.some(x => x.name === a.name)) A.push(a);
  decorate(document.body);
}
const WinDock = { register, dock, undock, canUndock, hot, adapters: () => A.map(a => a.name) };
reg({ WinDock: () => WinDock });
export { WinDock };
