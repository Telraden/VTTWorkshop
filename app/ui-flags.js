// Классы-флаги вместо :has() в стилях (0.043). Правило с :has() у html, body, main или у часто встречающегося блока
// заставляет браузер после любой вставки узла пересчитывать стили всего документа (21 мс на вставку при 5 тыс. узлов).
// Здесь те же условия проверяются один раз после изменения DOM (MutationObserver, до отрисовки кадра) и ставятся классами:
//   html — зеркало классов body (стол, печать, свой фон);
//   body и main — что сейчас на экране (лист, шапка листа, стол, мастер, «О программе»);
//   сами блоки — что у них внутри (значок в кнопке, раскрытые <details>, число плиток и т. п.).
// Наведение и фокус (интерфейс стола гаснет без наведения, подсказка стола) — по событиям мыши и фокуса.
// Здесь же --sb-gap на html — место под полосу прокрутки страницы, пока самой полосы нет (gap()).
// Стили — style.css и css/*.css (классы f-* и h-*). scan(root) — разметить готовое поддерево сразу (файл листа).
// VTT Workshop © Sardor Isakhodjaev

const H = document.documentElement;
// классы body → классы html
const MIRROR = [
  ['tb-on', 'h-tb'],
  ['pcolor', 'h-pcolor'],
  ['mmprint', 'h-mmprint'],
  ['has-bg', 'h-bg'],
];
// флаги экрана: [на ком (body | main), класс, условие]
const q = s => !!document.querySelector(s);
const PAGE = [
  ['b', 'f-quick', () => !!document.getElementById('quick')],
  ['b', 'f-shead', () => q('.shead')],
  ['b', 'f-dmark', () => q('.d-mark')],
  ['b', 'f-pmark', () => q('.p-mark')],
  ['b', 'f-shbg', () => q('.has-sheet-bg')],
  // раздел «Инвентарь» нового вида листа: лист шире от 1340 px (макет notes/inventory-status-mockups, вариант 4)
  ['b', 'f-wvinv', () => q('.wv-page .wv-main')],
  ['b', 'f-nohot', () => q('.tb2.no-hot')],
  ['b', 'f-tbr', () => q('.tb2:not(.no-r)')],
  ['b', 'f-nor', () => q('.tb2.no-r')],
  ['m', 'f-wide', m => !!m.querySelector('.cv.wide')],
  // вкладка листа с признаком «На всю ширину» (Макет → Вкладка, 14.12.2026)
  ['b', 'f-pgwide', () => q('main .tg[data-wide]:not(.editing)')],
  ['m', 'f-tbw', m => !!m.querySelector('.tbwrap')],
  ['m', 'f-home', m => !!m.querySelector('.home')],
  ['m', 'f-about', m => !!m.querySelector(':scope > section.blk.about')],
  ['m', 'f-g2', m => !!m.querySelector('.wz .g-two')],
  ['m', 'f-ex', m => !!m.querySelector('.ex-tab')],
];
// флаги блоков: [какой блок, класс, что должно быть внутри]
const NODE = [
  ['#topAct .btn', 'f-ic', 'svg'],
  ['.row.gap', 'f-gq', ':scope > .gq'],
  ['.mdl-b.wide', 'f-cp', '.cp'],
  ['.list', 'f-card', ':scope > details.card'],
  ['.bsk .row', 'f-bskn', '#bskName'],
  ['.g-inv-t tr', 'f-ws', '.inv-ws'],
  ['.g-inv-t tr', 'f-th', ':scope > th'],
  ['.tb-sub', 'f-ico', ':scope > .tb-ib.ico'],
  ['.tb-pane .f, .tb-pop-b .f', 'f-out', ':scope > output'],
  ['.aspect', 'f-act', ':scope > .asp-act'],
  ['.dpick', 'f-emb', ':scope > .emb'],
  ['.wz-or .sys', 'f-embd', '.emb'],
  ['.wz-body .sgrid', 'f-n10', ':scope > .dpick:nth-child(10)'],
  ['.wz-body .sgrid', 'f-n16', ':scope > .dpick:nth-child(16)'],
  ['.inv-cols', 'f-arm', ':scope > .inv-armor'],
  ['.clist', 'f-c9', ':scope > .citem:nth-of-type(9)'],
  ['.dir-i', 'f-act', ':scope > .tb-actor'],
  ['.w', 'f-te', ':scope > .w-in > .blk.g-tech-empty'],
  ['#view > section.blk', 'f-hk', '.hk'],
  ['.tb-ib.tg', 'f-on', ':scope > input:checked'],
  ['.top', 'f-ch', "#topAct [data-act='choices']"],
  // раскрытые <details>
  ['.citem', 'f-open', '.camp-m[open]'],
  ['span[data-tip]', 'f-open', ':scope > .g-td[open]'],
  ['.cs-act td', 'f-open', ':scope > .cs-more[open]'],
];
const CAND = [...new Set(NODE.map(x => x[0]))].join(', ');

function mirror() {
  const B = document.body;
  for (const [b, h] of MIRROR) H.classList.toggle(h, B.classList.contains(b));
}
function page() {
  const B = document.body,
    M = document.getElementById('view');
  for (const [w, cls, f] of PAGE) {
    if (w === 'b') B.classList.toggle(cls, f());
    else if (M) M.classList.toggle(cls, f(M));
  }
}
function node(el) {
  for (const [c, cls, t] of NODE) if (el.matches(c)) el.classList.toggle(cls, !!el.querySelector(t));
}
// разметить поддерево сразу (например, перед сохранением листа в файл, когда наблюдатель еще не успел)
function scan(root) {
  if (!root || root.nodeType !== 1) return;
  if (root.matches(CAND)) node(root);
  for (const el of root.querySelectorAll(CAND)) node(el);
}
// блоки над узлом (и он сам): их флаг мог измениться, когда внутри что-то добавилось или убралось
function up(el, todo) {
  for (let a = el; a && a.nodeType === 1; a = a.parentElement) if (a.matches(CAND)) todo.add(a);
}

function onMut(recs) {
  let pg = false;
  const todo = new Set(),
    tops = new Set();
  for (const r of recs) {
    const t = r.target;
    if (r.type === 'childList') {
      pg = true;
      tops.add(t);
      for (const n of r.addedNodes) if (n.nodeType === 1) scan(n);
    } else if (r.attributeName === 'open') up(t.parentElement, todo);
    else if (t === document.body) {
      mirror();
      pg = true;
    } else if (
      t.id === 'cv' ||
      t.classList.contains('tb2') ||
      t.classList.contains('has-sheet-bg') ||
      (r.oldValue || '').includes('has-sheet-bg')
    )
      pg = true;
  }
  for (const t of tops) if (t.isConnected) up(t, todo);
  for (const el of todo) node(el);
  if (pg) page();
}

// Место под полосу прокрутки страницы: ее ширина, пока полосы нет, и 0, когда она видна. Поля берут его из --gut-r
// (ux-common.css), поэтому содержимое стоит, а фон и шапка доходят до края окна. Наблюдатель размера срабатывает
// в том же кадре, до отрисовки. Ширина полосы меряется заново при resize: от масштаба она в CSS-пикселях разная.
function gap() {
  let w = 0;
  const meas = () => {
    const e = document.createElement('div');
    e.style.cssText = 'position:absolute;top:-99px;width:50px;height:50px;overflow:scroll;visibility:hidden';
    // ширина дробная (масштаб Windows 125%, масштаб окна): по вложенному блоку, а не по целому clientWidth; округление
    // вверх — рамка шапки отбрасывает неполный пиксель экрана
    H.append(e);
    w = Math.ceil((50 - e.appendChild(document.createElement('div')).getBoundingClientRect().width) * 1000) / 1000;
    e.remove();
  };
  const set = () => H.style.setProperty('--sb-gap', (innerWidth - H.clientWidth > 2 ? 0 : w) + 'px');
  meas();
  set();
  new ResizeObserver(set).observe(H);
  addEventListener('resize', () => (meas(), set()));
}

function start() {
  const B = document.body;
  mirror();
  gap();
  scan(B);
  page();
  new MutationObserver(onMut).observe(B, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'open'],
    attributeOldValue: true,
  });
  // переключатель-флажок стола: состояние флажка меняется без изменения разметки
  document.addEventListener(
    'change',
    e => {
      const l = e.target && e.target.closest && e.target.closest('.tb-ib.tg');
      if (l) node(l);
    },
    true
  );
  // фокус с клавиатуры внутри панели (вместо :has(:focus-visible))
  document.addEventListener('focusin', e => {
    const fv = !!(e.target && e.target.matches && e.target.matches(':focus-visible'));
    H.classList.toggle('f-fv', fv);
    hq(fv && e.target.closest('.tb-hq'));
  });
  document.addEventListener('focusout', () => {
    H.classList.remove('f-fv');
    hq(null);
  });
  // наведение: на полосу инструментов стола или ее подменю, на кнопку «?» подсказки стола
  let rs = null;
  document.addEventListener('pointerover', e => {
    const t = e.target && e.target.closest ? e.target : null,
      on = t && t.closest('.tb-rail, .tb-sub'),
      tb = on && t.closest('.tb2');
    if (rs && rs !== tb) rs.classList.remove('f-rs');
    if (tb) tb.classList.add('f-rs');
    rs = tb || null;
    hov(t && t.closest('.tb-hq'));
  });
  document.addEventListener('pointerout', e => {
    if (e.relatedTarget) return;
    if (rs) rs.classList.remove('f-rs');
    rs = null;
    hov(null);
  });
}
// подсказка стола поднимается над панелями, пока мышь или фокус с клавиатуры на кнопке «?»
let hqHov = null,
  hqFoc = null;
const hqSet = () => {
  const b = hqHov || hqFoc,
    w = b && b.closest('.tb-hint');
  for (const x of document.querySelectorAll('.tb-hint.f-hq')) if (x !== w) x.classList.remove('f-hq');
  if (w) w.classList.add('f-hq');
};
function hov(b) {
  if (b === hqHov) return;
  hqHov = b || null;
  hqSet();
}
function hq(b) {
  if ((b || null) === hqFoc) return;
  hqFoc = b || null;
  hqSet();
}

if (document.body) start();
else document.addEventListener('DOMContentLoaded', start, { once: true });

export const Flags = { scan, page };
