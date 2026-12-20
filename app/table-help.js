import { TS, keysText } from './table-state.js';
import { escLayer } from './util.js';
// Стол: подсказка «Мышь и клавиши» — кнопка «?» последней на левой полосе инструментов (под слоями), окно по нажатию.
// Прежде «?» с короткой строкой стоял внизу слева и открывался наведением; там теперь часы календаря (table-clock.js).
// «?» в подпанелях инструментов убран («не нужен нигде», 20.12.2026): пояснение инструмента — первым в этом окне.
// Решение автора 20.12.2026: «знак вопроса можно сюда», «нажимаемым, а не наводимым». Выключатель — настройка стола hint.
// VTT Workshop © Sardor Isakhodjaev

// кнопка на полосу инструментов (выключена в настройках стола — скрыта классом no-hint стола, ux-table.css)
const helpBtn = () =>
  '<span class="tb-rsep tb-hsep"></span><button type="button" class="tb-ib tb-hbtn" data-thelp="1" aria-expanded="false" aria-controls="tbHintFull" data-tip="Мышь и клавиши" aria-label="Подсказка по мыши и клавишам">?</button>';
// само окно (лежит в карте стола, скрыто до нажатия)
const helpBox = GM =>
  `<div class="tb-hf" id="tbHintFull" role="dialog" aria-label="Мышь и клавиши" hidden><div class="tb-hf-tool" hidden></div><b>Мышь и клавиши</b><ul>\
<li>${GM ? 'Левая кнопка по пустому месту — рамка выбора (с Shift — добавить).' : 'Левая кнопка по своему токену — выбрать и вести, по чужому — посмотреть.'}</li>\
<li>Правая кнопка с движением или пробел + мышь — двигать карту, правый щелчок по ${GM ? 'токену' : 'своему токену'} — его меню.</li>\
<li>Колесо — масштаб. ${keysText()}</li></ul></div>`;

const parts = () => {
  const r = TS.root;
  return r ? { b: r.querySelector('[data-thelp]'), box: r.querySelector('#tbHintFull') } : {};
};
function show(on) {
  const { b, box } = parts();
  if (!box) return;
  box.hidden = !on;
  if (b) {
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    b.classList.toggle('on', on);
  }
  if (!on || !b) return;
  // пояснение текущего инструмента (прежде — «?» в его подпанели): из подпанели, если там оно есть
  const r = TS.root,
    tx = r.querySelector('.tb-sub [data-ttxt]'),
    cur = r.querySelector('.tb-rail [data-ttool].on'),
    tool = box.querySelector('.tb-hf-tool');
  tool.hidden = !tx;
  tool.innerHTML = '';
  if (tx) {
    const h = document.createElement('b'),
      p = document.createElement('p');
    h.textContent = 'Инструмент' + (cur ? ' «' + cur.getAttribute('aria-label') + '»' : '');
    p.textContent = tx.textContent;
    tool.append(h, p);
  }
  // окно справа от кнопки, низом на уровне кнопки и в пределах карты
  const host = box.offsetParent || box.parentElement,
    H = host.getBoundingClientRect(),
    R = b.getBoundingClientRect(),
    h = box.offsetHeight;
  box.style.left = Math.round(R.right - H.left + 8) + 'px';
  box.style.top = Math.round(Math.max(8, Math.min(H.height - h - 8, R.bottom - H.top - h))) + 'px';
}
const isOpen = () => {
  const { box } = parts();
  return !!(box && !box.hidden);
};
// нажатие по «?» — открыть или закрыть; нажатие мимо окна — закрыть
document.addEventListener('click', e => {
  const t = e.target && e.target.closest ? e.target : null;
  if (!t || !TS.root || !TS.root.contains(t)) return isOpen() && show(false);
  if (t.closest('[data-thelp]')) return show(!isOpen());
  if (!t.closest('#tbHintFull') && isOpen()) show(false);
});
escLayer(
  () => (isOpen() ? parts().box : null),
  () => show(false)
);
export { helpBtn, helpBox };
