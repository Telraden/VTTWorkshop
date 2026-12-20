// Подсказки значков без текста (решение автора 14.12.2026): своя подсказка вместо нативной title — появляется только
// после 1 с наведения (мышь задержалась) или сразу при фокусе с клавиатуры; уходит при уходе курсора, щелчке, прокрутке и Esc.
// Как подключить: у элемента data-tip="Текст подсказки" (и aria-label для читалки). Кнопки-значки с title (без подписи или
// с одним-тремя знаками) переводятся на data-tip сами: title снимается, чтобы не было двух подсказок, имя остается в aria-label.
// Подсказки вариантов выбора (настройки, qol.js choice) показываются строкой без задержки — это не здесь.
// Чья подсказка (14.12.2026, замечание автора «зачем два при наведении описания?»): у элемента с data-tip одна плашка.
// Значки и элементы управления (owns: кнопки, ссылки, role=button|img, summary, поля) — здесь, через 1 с; описания
// (название записи, ячейка, строка) — своя плашка ui-common.js сразу, без этой. В строках записей ([data-grec], [data-gatk])
// системных title нет: у частей строки title → data-tip (плашка описания), у самой строки title снимается (aria-description).
// Вид — .kb-tip (ux-common.css). Проверка tip1, dsc1.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';

const DELAY = 1000; // 1 с (просьба автора 15.12.2026 «для кнопок до 1 секунды»; прежде 2 с)
// кнопка-значок: текста нет или он короче 4 знаков («?», «×», «+»)
const iconOnly = b => (b.textContent || '').trim().length <= 3;
const SEL = 'button[title], a[title], [role="button"][title], [role="img"][title]';
// элементы, чью подсказку показывает этот модуль (остальные data-tip — своя плашка описания в ui-common.js)
const OWN = 'button, a, [role="button"], [role="img"], summary, input, select, textarea';
const owns = el => !!(el && el.matches && el.matches(OWN));
const ROWS = '[data-grec], [data-gatk]';
// строки записей: системные title убираются (у частей — в data-tip, у строки — в aria-description)
function rowTitles(root) {
  const L = [];
  if (root.matches && root.matches(`${ROWS}, :is(${ROWS}) [title]`)) L.push(root);
  if (root.querySelectorAll) L.push(...root.querySelectorAll(`:is(${ROWS})[title], :is(${ROWS}) [title]`));
  for (const x of L) {
    const t = (x.getAttribute('title') || '').trim();
    if (!x.hasAttribute('title')) continue;
    x.removeAttribute('title');
    if (!t) continue;
    if (x.matches(ROWS)) {
      if (!x.hasAttribute('aria-description')) x.setAttribute('aria-description', t);
    } else if (!x.dataset.tip) {
      x.dataset.tip = t;
      if (owns(x) && !x.hasAttribute('aria-label') && !(x.textContent || '').trim()) x.setAttribute('aria-label', t);
    }
  }
}
// title → data-tip у кнопок-значков; имя для читалки — та же надпись без сочетания клавиш, если своего нет
function adopt(root) {
  const L = root.matches && root.matches(SEL) ? [root] : [];
  if (root.querySelectorAll) L.push(...root.querySelectorAll(SEL));
  for (const b of L) {
    if (!iconOnly(b) || b.dataset.tipKeep !== undefined) continue;
    const t = (b.getAttribute('title') || '').trim();
    if (!t) continue;
    b.dataset.tip = t;
    b.removeAttribute('title');
    if (!b.hasAttribute('aria-label') && !b.hasAttribute('aria-labelledby'))
      b.setAttribute('aria-label', t.replace(/\s*\((?:Ctrl|Alt|Shift|Esc|Enter|F\d)[^()]*\)\s*$/, '').trim());
  }
}
let tip = null,
  timer = 0,
  cur = null,
  px = null,
  py = null;
function hide() {
  clearTimeout(timer);
  timer = 0;
  cur = null;
  if (tip) tip.remove();
  tip = null;
}
function show(el) {
  const txt = (el.dataset.tip || '').trim();
  if (!txt || !el.isConnected) return;
  if (tip) tip.remove();
  tip = document.createElement('div');
  tip.className = 'kb-tip ui-tip';
  tip.setAttribute('role', 'tooltip');
  tip.textContent = txt;
  document.body.appendChild(tip);
  const r = el.getBoundingClientRect(),
    w = tip.offsetWidth,
    h = tip.offsetHeight;
  let y = r.bottom + 6;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
  tip.style.left = Math.round(Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))) + 'px';
  tip.style.top = Math.round(y) + 'px';
}
const tipOf = t => {
  const el = t && t.closest ? t.closest('[data-tip]') : null;
  return owns(el) ? el : null;
};
if (typeof document !== 'undefined') {
  document.addEventListener('mouseover', e => {
    px = e.clientX;
    py = e.clientY;
    const el = tipOf(e.target);
    if (el === cur) return;
    hide();
    if (!el) return;
    cur = el;
    timer = setTimeout(() => cur === el && show(el), DELAY);
  });
  document.addEventListener('mouseout', e => {
    if (!e.relatedTarget) px = py = null; // мышь ушла из окна
    const el = tipOf(e.target);
    if (el && el === cur && !(e.relatedTarget && el.contains(e.relatedTarget))) hide();
  });
  document.addEventListener('focusin', e => {
    const el = tipOf(e.target);
    if (!el || el !== e.target) return;
    let kb = false;
    try {
      kb = el.matches(':focus-visible');
    } catch (err) {
      kb = false;
    }
    if (!kb) return;
    hide();
    cur = el;
    show(el);
  });
  document.addEventListener('focusout', e => tipOf(e.target) === cur && hide());
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', e => e.key === 'Escape' && tip && hide(), true);
  // прокрутка уводит подсказку, только если прокрутилось то, в чем стоит кнопка (прокрутка списка рядом — нет)
  addEventListener(
    'scroll',
    e => {
      const t = e.target;
      if (cur && (t === document || t === document.documentElement || (t && t.contains && t.contains(cur)))) hide();
    },
    true
  );
  const start = () => {
    adopt(document.body);
    rowTitles(document.body);
    let t = 0;
    new MutationObserver(R => {
      if (t) return;
      t = setTimeout(() => {
        t = 0;
        adopt(document.body);
        rowTitles(document.body);
      }, 80);
      // узел подсказки убрали вместе с кнопкой — подсказка уходит; кнопку под мышью построили заново (шапка после
      // перерисовки) — подсказка переходит на новую: мышь не двигалась, своего mouseover у новой кнопки не будет
      if (cur && !cur.isConnected) {
        const was = !!tip;
        hide();
        const el = px === null ? null : tipOf(document.elementFromPoint(px, py));
        if (el) {
          cur = el;
          if (was) show(el);
          else timer = setTimeout(() => cur === el && show(el), DELAY);
        }
      }
      void R;
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}
const UiTip = { adopt, rowTitles, owns, show, hide, DELAY };
reg({ UiTip: () => UiTip });
export { UiTip };
