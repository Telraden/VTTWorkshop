import { reg } from './reg.js';
import { $, h, icon } from './util.js';
import { dlgOpen, dlgClose, dlgBack } from './util-base.js';
// Общее окно программы: большое посреди экрана (Modal.open) и малое у кнопки (Modal.pop). Одно на экране: новое сменяет открытое.
// До 22.12.2026 жило в модуле правил (Rules.modal, Rules.close, Rules.pop) — аудит 8, С3.
// VTT Workshop © Sardor Isakhodjaev
reg({ Modal: () => Modal });
// открытое окно (узел #mdl) или null: «окно открыто?» спрашивать здесь, а не искать узел по id
const cur = () => $('#mdl');
// окно: роль dialog и aria-modal, имя по заголовку, Tab внутри окна, фон недоступен, после закрытия фокус — туда,
// где он был при открытии (dlgOpen в util-base.js). Новое окно вместо открытого возвращает фокус туда же, куда вернуло бы прежнее
function modal(html, cls = '') {
  const old = $('#mdl'),
    back = old ? dlgBack(old) : undefined;
  close(true);
  const m = h('<div class="mdl" id="mdl"></div>');
  m.innerHTML = `<div class="mdl-b ${cls}"><button type="button" class="x mdl-x" data-mclose="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button>${html}</div>`;
  document.body.appendChild(m);
  const box = m.firstElementChild;
  dlgOpen(m, box, back ? { back } : {});
  // фокус — в окно (читалка объявит его по заголовку); поле или кнопку окна потом фокусирует тот, кто его открыл
  box.tabIndex = -1;
  box.focus({ preventScroll: true });
  m.addEventListener('pointerdown', e => {
    if (e.target === m) close();
  });
  return m.firstElementChild;
}
// quiet — окно сменяется другим: фокус никуда не переносится
function close(quiet) {
  const m = $('#mdl');
  if (!m) return;
  const a = m._anchor;
  m.remove();
  // малое окно возвращает фокус кнопке, которая его открыла: с клавиатуры можно продолжать с того же места
  dlgClose(m, quiet === true ? false : a && a.isConnected ? a : null);
}
// ---------- малое окно у кнопки ----------
// Вместо большого окна посреди экрана: без затемнения, рядом с кнопкой, которая его открыла. Закрывается по Esc и
// щелчку мимо, не выше экрана (прокрутка внутри), на узком экране — лист снизу. Редкие настройки — в <details class="pop-more">.
let lastPt = null;
const PT_SEL = 'button, a, summary, input, select, textarea, [tabindex], [role="button"]';
document.addEventListener(
  'pointerdown',
  e => {
    if (e.target.closest && !e.target.closest('#mdl'))
      lastPt = { el: e.target.closest(PT_SEL) || e.target, x: e.clientX, y: e.clientY, t: Date.now() };
  },
  true
);
document.addEventListener(
  'keydown',
  e => {
    const el = document.activeElement;
    if ((e.key === 'Enter' || e.key === ' ') && el && el !== document.body && !el.closest('#mdl')) {
      const r = el.getBoundingClientRect();
      lastPt = { el, x: r.left, y: r.bottom, t: Date.now() };
    }
  },
  true
);
// место кнопки, от которой откроется малое окно; запоминается сразу: после перерисовки самой кнопки уже может не быть
function popRect(anchor) {
  const fresh = lastPt && Date.now() - lastPt.t < 5000 ? lastPt : null,
    a = anchor || (fresh && fresh.el) || null;
  let R = a && a.isConnected ? a.getBoundingClientRect() : null;
  if (!R || (!R.width && !R.height)) {
    const x = fresh ? fresh.x : innerWidth / 2,
      y = fresh ? fresh.y : innerHeight / 3;
    R = { left: x, right: x, top: y, bottom: y };
  }
  return { left: R.left, right: R.right, top: R.top, bottom: R.bottom, el: a && a.focus ? a : null };
}
// ставит окно под кнопкой (или над ней, если снизу не влезает), не выпуская за края экрана; на узком экране место задает CSS
function popPlace(box, R) {
  if (!box || !box.isConnected) return;
  if (innerWidth <= 600) {
    box.style.left = box.style.top = '';
    return;
  }
  const w = box.offsetWidth,
    hh = box.offsetHeight,
    M = 8,
    x = Math.max(M, Math.min(R.left, innerWidth - w - M));
  let y = R.bottom + 6;
  if (y + hh > innerHeight - M) y = R.top - 6 - hh >= M ? R.top - 6 - hh : Math.max(M, innerHeight - hh - M);
  box.style.left = Math.round(x) + 'px';
  box.style.top = Math.round(y) + 'px';
}
function pop(html, cls = '', anchor) {
  const R = popRect(anchor),
    box = modal(html, ('pop ' + cls).trim()),
    m = box.parentNode;
  m.classList.add('mdl-pop');
  m._anchor = R.el;
  const place = () => popPlace(box, R);
  place();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(place).observe(box);
  box.addEventListener('toggle', place, true);
  // Enter в поле — то же, что главная кнопка окна
  box.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox' || e.target.type === 'search') return;
    const ok = box.querySelector('.pop-act .btn:not(.ghost)');
    if (ok) {
      e.preventDefault();
      e.target.dispatchEvent(new Event('change', { bubbles: true }));
      ok.click();
    }
  });
  const first = box.querySelector('[autofocus]') || box.querySelector('input:not([type=hidden]), select, textarea, button:not(.mdl-x)');
  if (first) {
    first.focus({ preventScroll: true });
    if (first.select && first.type !== 'checkbox') first.select();
  }
  return box;
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && cur()) close();
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-mclose]')) close();
});
// закрыть окно, в котором лежит box: если его уже сменило другое окно, ничего не делает
const shut = box => {
  const m = box && box.closest && box.closest('#mdl');
  if (m && m === cur()) close();
};
const Modal = { open: modal, close, shut, pop, rect: popRect, place: popPlace, cur, on: () => !!cur() };
export { Modal };
