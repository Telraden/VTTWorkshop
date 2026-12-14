import { reg } from './reg.js';
import { esc, icon, uiIcon } from './util.js';
// Стол: компактное окно рядом с кнопкой или токеном вместо большого окна поверх всего экрана.
// Открывается у места нажатия, не выходит за край окна и не выше его (внутри — прокрутка), закрывается по Esc и щелчку мимо.
// На узком экране (до 480 px) становится листом у нижнего края. Длинное содержимое прячется под «Подробнее» (more()).
// VTT Workshop © Sardor Isakhodjaev
reg({ TablePop: () => Pop });
let cur = null;
const M = 8;
const clamp = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
// место привязки: элемент, прямоугольник или точка экрана
function rectOf(a) {
  if (a && a.getBoundingClientRect) {
    // кнопку могла убрать перерисовка панели: тогда остается ее прежнее место
    if (a.isConnected) return a.getBoundingClientRect();
    return null;
  }
  if (a && a.right !== undefined) return a;
  const x = (a && a.x) || innerWidth / 2,
    y = (a && a.y) || innerHeight / 2;
  return { left: x, right: x, top: y, bottom: y };
}
function place() {
  if (!cur) return;
  const { el } = cur,
    vw = innerWidth,
    vh = innerHeight;
  const sheet = vw <= 480;
  el.classList.toggle('sheet', sheet);
  if (sheet) {
    el.style.left = el.style.top = '';
    el.style.maxHeight = Math.round(vh * 0.82) + 'px';
    return;
  }
  el.style.maxHeight = vh - 2 * M + 'px';
  // окно перетащили за заголовок — остается там, где его оставили (только не выходит за край)
  if (cur.moved) {
    el.style.left = Math.round(clamp(parseFloat(el.style.left) || 0, M, vw - M - el.offsetWidth)) + 'px';
    el.style.top = Math.round(clamp(parseFloat(el.style.top) || 0, M, vh - M - el.offsetHeight)) + 'px';
    return;
  }
  const r = (cur.rect = rectOf(cur.anchor) || cur.rect || rectOf(null)),
    w = el.offsetWidth,
    h = el.offsetHeight;
  // справа от места, иначе слева, иначе под ним или над ним
  let x = r.right + M,
    y = r.top;
  if (x + w > vw - M) x = r.left - M - w;
  if (x < M) {
    x = clamp(r.left, M, vw - M - w);
    y = r.bottom + M;
    if (y + h > vh - M) y = r.top - M - h;
  }
  el.style.left = Math.round(clamp(x, M, vw - M - w)) + 'px';
  el.style.top = Math.round(clamp(y, M, vh - M - h)) + 'px';
}
const onDown = e => {
  if (!cur) return;
  const a = cur.anchor;
  if (cur.el.contains(e.target) || (a && a.contains && a.contains(e.target))) return;
  // окно выбора поверх (общее окно ввода, подтверждение) не закрывает окно под собой
  if (e.target.closest && e.target.closest('#mdl, .mdl, .toast')) return;
  close();
};
const onKey = e => {
  if (e.key !== 'Escape' || !cur || document.querySelector('#mdl')) return;
  e.preventDefault();
  e.stopPropagation();
  close();
};
function close() {
  if (!cur) return;
  const c = cur;
  cur = null;
  document.removeEventListener('pointerdown', onDown, true);
  document.removeEventListener('keydown', onKey, true);
  removeEventListener('resize', place);
  if (c.ro) c.ro.disconnect();
  c.el.remove();
  // фокус возвращается на кнопку, с которой открывали
  if (c.anchor && c.anchor.focus && c.anchor.isConnected) c.anchor.focus({ preventScroll: true });
  if (c.opt.onClose) c.opt.onClose();
}
// anchor — кнопка, прямоугольник { left, top, right, bottom } или точка { x, y }; html — содержимое;
// opt: title — заголовок, id — имя окна (повторное открытие того же окна с той же кнопки закрывает его), cls, onClose
function open(anchor, html, opt = {}) {
  const same = cur && opt.id && cur.opt.id === opt.id && cur.anchor === anchor && anchor && anchor.getBoundingClientRect,
    // место кнопки запоминается до закрытия прежнего окна: кнопка могла быть в нем самом
    r0 = rectOf(anchor);
  close();
  if (same) return null;
  const el = document.createElement('div');
  el.className = 'tb-pop' + (opt.cls ? ' ' + opt.cls : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', opt.title || 'Окно');
  if (opt.id) el.dataset.pop = opt.id;
  el.innerHTML = `<div class="tb-pop-h"><b>${esc(opt.title || '')}</b><button type="button" class="x" data-popx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">×</button></div><div class="tb-pop-b">${html}</div>`;
  document.body.appendChild(el);
  cur = { el, anchor, opt, rect: r0 };
  el.addEventListener('click', e => e.target.closest('[data-popx]') && close());
  // перетаскивание за заголовок
  el.querySelector('.tb-pop-h').addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button') || el.classList.contains('sheet')) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(),
      dx = e.clientX - r.left,
      dy = e.clientY - r.top;
    const mv = ev => {
      if (!cur || cur.el !== el) return;
      cur.moved = true;
      el.style.left = ev.clientX - dx + 'px';
      el.style.top = ev.clientY - dy + 'px';
      place();
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  // раскрыли «Подробнее»: окно стало выше — место пересчитывается
  el.addEventListener('toggle', place, true);
  if (typeof ResizeObserver !== 'undefined') {
    cur.ro = new ResizeObserver(place);
    cur.ro.observe(el);
  }
  place();
  setTimeout(() => {
    if (!cur || cur.el !== el) return;
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', place);
  }, 0);
  const f = el.querySelector('.tb-pop-b input:not([type=hidden]), .tb-pop-b select, .tb-pop-b button');
  if (f) f.focus({ preventScroll: true });
  return el.querySelector('.tb-pop-b');
}
// заменить содержимое открытого окна (место пересчитается само)
function fill(html) {
  if (!cur) return null;
  const b = cur.el.querySelector('.tb-pop-b'),
    was = new Set([...b.querySelectorAll('details[open] > summary')].map(x => x.textContent));
  b.innerHTML = html;
  b.querySelectorAll('details > summary').forEach(x => was.has(x.textContent) && (x.parentElement.open = true));
  place();
  return b;
}
// редкие поля под «Подробнее»
const more = (html, open = false) =>
  html ? `<details class="tb-pop-more"${open ? ' open' : ''}><summary>Подробнее</summary><div>${html}</div></details>` : '';
// значок-маска стола (assets/ui) по имени из UI_AS; пока масок нет — обычный значок fb
const tbIcon = (id, fb) => {
  const h = uiIcon(id);
  return h.includes('ui-ic') ? h : icon(fb || id);
};
const Pop = {
  open,
  close,
  fill,
  more,
  place,
  get el() {
    return cur ? cur.el : null;
  },
  get id() {
    return cur ? cur.opt.id || '' : '';
  },
};
export { Pop, tbIcon };
