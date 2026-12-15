// Снятие выбора — одно правило для всего приложения (решение автора 15.12.2026: «повторное нажатие или нажатие в пустое
// место — снимает выбор», «и не только в инвентаре»): выбор снимается повторным нажатием на выбранное, щелчком по пустому
// месту списка или холста и клавишей Esc, если у Esc здесь нет другой роли (открытое окно, меню, поле ввода — их Esc
// раньше: Esc выбора стоит последним в общей стопке escLayer).
// Не для полей ввода, переключателей «один из» (radio, вкладки) и мест, где без выбора экран пуст (книга профессий,
// бестиарий — там всегда показана одна запись).
//
//   Sel.again(cur, id)            — id, а если он уже выбран — null (повторное нажатие)
//   Sel.blank(e, item)            — щелчок пришелся на пустое место: не на запись (селектор item) и не на кнопку, поле, ссылку
//   Sel.on({ root, item, has, clear, blank, esc }) — подключить место: root — элемент или () => элемент (видимый, когда открыт),
//       item — селектор записи, has() — есть ли выбор, clear() — снять; blank: false — без пустого места, esc: false — без Esc.
//       Возвращает функцию отключения.
//   Sel.soon(fn) / Sel.wait() — снять выбор чуть позже, если за это время не пришел второй щелчок (двойной щелчок по
//       выбранному — свое действие: сотворить, добавить точку); wait() — отменить ожидание, вернет true, если оно было.
// VTT Workshop © Sardor Isakhodjaev
import { escLayer } from './util.js';

const CTL =
  'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [contenteditable], [draggable="true"]';
const REG = [];
const rootOf = r => {
  let el = null;
  try {
    el = typeof r.root === 'function' ? r.root() : r.root;
  } catch (e) {
    el = null;
  }
  return el && el.isConnected && el.getClientRects().length ? el : null;
};
const again = (cur, id) => (cur != null && cur === id ? null : id);
// повторный щелчок, который может оказаться первым из двойного: ждать, как система ждет второй щелчок
let soonT = 0;
const wait = () => {
  const had = !!soonT;
  clearTimeout(soonT);
  soonT = 0;
  return had;
};
const soon = (fn, ms = 400) => {
  wait();
  soonT = setTimeout(() => {
    soonT = 0;
    fn();
  }, ms);
};
const blank = (e, item) => {
  const t = e.target;
  if (!t || !t.closest) return false;
  return !(item && t.closest(item)) && !t.closest(CTL);
};
// Esc свободен: фокус не в поле ввода и обработчик раньше его не забрал
const inField = () => {
  const a = document.activeElement;
  return !!(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
};
const live = () => REG.filter(r => rootOf(r) && r.has());
// слушатели ставятся при первом подключении места (не при загрузке модуля: util.js может быть еще не готов при цикле импортов)
let bound = false;
function bind() {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  // щелчок по пустому месту: после обработчиков экранов (всплытие), только основной кнопкой и без Shift/Ctrl (рамка, добавить)
  document.addEventListener('click', e => {
    if (e.button || e.shiftKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    for (const r of live()) {
      if (r.blank === false) continue;
      const el = rootOf(r);
      if (el && el.contains(e.target) && blank(e, r.item)) r.clear(e);
    }
  });
  escLayer(
    () => {
      const L = live().filter(r => r.esc !== false);
      return L.length ? rootOf(L[0]) : null;
    },
    e => {
      if (e.defaultPrevented || inField()) return false;
      const L = live().filter(r => r.esc !== false);
      if (!L.length) return false;
      L.forEach(r => r.clear(e));
    },
    { low: true }
  );
}
function on(r) {
  bind();
  REG.push(r);
  return () => REG.splice(REG.indexOf(r) >>> 0, 1);
}
const Sel = { again, blank, on, soon, wait };
export { Sel };
