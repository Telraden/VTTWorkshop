// Окно выбора с превью (решение автора 14.12.2026): одна кнопка с текущим выбором, по щелчку — окно с карточками-превью
// по группам и поиском, вместо выпадающего списка. Общий компонент для схем листа, раскрасок, оформления и макетов.
//
// Разметка (собирает вызывающий, например sheetThemeMenu в util-themes.js, или PickWin.html ниже):
//   <div class="pkw" data-pkw-title="Тема листа">
//     <button type="button" class="pkw-btn" aria-haspopup="dialog">…текущее…</button>
//     <div class="pkw-src" hidden><div class="pkw-g" data-pkw-group="Основные"><b>Основные</b><div class="chs-cards">…карточки…</div></div>…</div>
//   </div>
// Карточки в .pkw-src — настоящие кнопки выбора со своими data-атрибутами (data-wtheme, data-theme-pick…): обработчики у
// экранов прежние. Окно показывает их копии; щелчок по копии закрывает окно и нажимает настоящую карточку (или ее часть:
// «×» своей темы) — так ничего в обработчиках экранов менять не нужно.
// PickWin.open({ title, groups: [{ name, items: [{ html }] }], onPick }) — то же окно для выбора из кода (без разметки на странице).
// Проверка pkw1. VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';

const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
// путь узла от корня (номера среди детей) — найти ту же часть у настоящей карточки
const pathOf = (n, root) => {
  const p = [];
  for (; n && n !== root; n = n.parentElement) p.unshift([...n.parentElement.children].indexOf(n));
  return n === root ? p : null;
};
const byPath = (root, p) => p.reduce((n, i) => (n ? n.children[i] : null), root);

// окно: src — узел с группами карточек (из .pkw-src или собранный из groups); pick(node) — что сделать с выбранной частью
function show(title, src, pick) {
  const R = G$.Rules;
  if (!R || !R.modal) return null;
  const box = R.modal(
    `<h2>${esc(title)}</h2><input type="search" class="pkw-q" placeholder="Найти по названию" aria-label="Найти по названию" autocomplete="off" spellcheck="false"><div class="pkw-body"></div><p class="pkw-none muted" hidden>Ничего не нашлось. Попробуй другое слово.</p>`,
    'pkw-win wide'
  );
  const body = box.querySelector('.pkw-body'),
    copy = src.cloneNode(true);
  copy.hidden = false;
  copy.classList.remove('pkw-src');
  copy.classList.add('pkw-list');
  body.append(copy);
  // щелчок по копии: свой обработчик раньше общих (у копии те же data-атрибуты — общий обработчик не должен сработать дважды)
  body.addEventListener('click', e => {
    const t = e.target.closest('button, [data-utdel], .x');
    if (!t || !copy.contains(t)) return;
    e.preventDefault();
    e.stopPropagation();
    const p = pathOf(t, copy),
      orig = p && byPath(src, p);
    R.close();
    if (orig) pick(orig);
  });
  // поиск: карточки по подписи, пустые группы прячутся
  const q = box.querySelector('.pkw-q'),
    none = box.querySelector('.pkw-none');
  q.addEventListener('input', () => {
    const s = q.value.trim().toLowerCase();
    let n = 0;
    for (const c of copy.querySelectorAll('.chs-card, .pkw-it')) {
      const vis = !s || c.textContent.toLowerCase().includes(s);
      c.hidden = !vis;
      if (vis) n++;
    }
    for (const g of copy.querySelectorAll('.pkw-g')) g.hidden = !g.querySelector('.chs-card:not([hidden]), .pkw-it:not([hidden])');
    none.hidden = n > 0;
  });
  // мало карточек — поиск не нужен
  if (copy.querySelectorAll('.chs-card, .pkw-it').length <= 6) q.hidden = true;
  // фокус — на выбранной карточке (или на поиске)
  const on = copy.querySelector('.chs-card.on, .pkw-it.on');
  (on || q).focus({ preventScroll: true });
  if (on) on.scrollIntoView({ block: 'nearest' });
  return box;
}
// окно по разметке на странице (.pkw)
function openWrap(wrap) {
  const src = wrap.querySelector('.pkw-src');
  if (!src) return null;
  return show(wrap.dataset.pkwTitle || 'Выбор', src, orig => orig.click());
}
// окно из кода: groups — [{ name, items: [{ html, id }] }], onPick(id)
function open({ title = 'Выбор', groups = [], onPick }) {
  const src = document.createElement('div');
  src.innerHTML = groups
    .map(
      g =>
        `<div class="pkw-g"${g.name ? ` data-pkw-group="${esc(g.name)}"` : ''}>${g.name ? `<b>${esc(g.name)}</b>` : ''}<div class="chs-cards">${g.items
          .map(it => it.html)
          .join('')}</div></div>`
    )
    .join('');
  const ids = groups.flatMap(g => g.items.map(it => it.id));
  return show(title, src, orig => {
    const card = orig.closest('.chs-card, .pkw-it') || orig,
      i = [...src.querySelectorAll('.chs-card, .pkw-it')].indexOf(card);
    if (i >= 0 && onPick) onPick(ids[i]);
  });
}
// разметка кнопки с окном: cur — разметка текущего (превью и подпись), groups — как у open, карточки со своими data-атрибутами
function html({ title, cur, groups }) {
  return `<div class="pkw" data-pkw-title="${esc(title)}"><button type="button" class="pkw-btn" aria-haspopup="dialog" data-tip="${esc(
    title
  )}: выбрать с превью">${cur}<span class="thm-caret" aria-hidden="true">▾</span></button><div class="pkw-src" hidden>${groups
    .map(
      g =>
        `<div class="pkw-g" data-pkw-group="${esc(g.name)}"><b>${esc(g.name)}</b><div class="chs-cards${g.cls ? ' ' + esc(g.cls) : ''}">${g.items.join('')}</div></div>`
    )
    .join('')}</div></div>`;
}
if (typeof document !== 'undefined')
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.pkw-btn');
    if (!b) return;
    const w = b.closest('.pkw');
    if (!w) return;
    e.preventDefault();
    openWrap(w);
  });

const PickWin = { open, openWrap, html };
reg({ PickWin: () => PickWin });
export { PickWin };
