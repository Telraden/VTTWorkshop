// Вид листа GURPS и АвПП, которому нужна страница: фон листа по классу и народу, чтение монет из полей.
// Вынесено из engine-gurps.js (11.12.2026): движок правил не касается разметки и проверяется без страницы.
import { bgColdFile } from './util.js';
import { GURPS4 } from './engine-gurps.js';

// значение из трех полей монет рядом с измененным полем — в серебре
function coinsRead(el) {
  const box = el.closest('.g-coins'),
    n = k => Math.max(0, Math.floor(Number((box.querySelector(`[data-gcoin="${k}"]`) || {}).value) || 0));
  return Math.round((n('g') * 100 + n('s') + n('m') / 100) * 100) / 100;
}
// ставит первый найденный фон на корень листа (картинка под затемнением цвета темы, текст остается читаемым)
function sheetBg(root, c) {
  const list0 = c && (c.bgOff || c.bg) ? [] : GURPS4.sheetBgList(c),
    // «Холодная» палитра: холодные варианты тех фонов, у которых они есть (bgColdFile); у класса без холодного
    // варианта берется холодный фон народа, если и его нет — оригиналы
    coldL = c && c.bgPal === 'cold' ? list0.map(bgColdFile).filter(Boolean) : [],
    list = coldL.length ? coldL : list0,
    key = list.join('|');
  if (root._bgKey === key) return;
  root._bgKey = key;
  root.classList.remove('has-sheet-bg');
  root.style.removeProperty('--sheet-bg');
  const next = i => {
    if (i >= list.length || root._bgKey !== key || typeof Image === 'undefined') return;
    const im = new Image();
    im.onload = () => {
      if (root._bgKey !== key) return;
      root.style.setProperty('--sheet-bg', `url("${list[i]}")`);
      // картинка — и на всю страницу (поля вокруг листа): переменная нужна на body
      document.body.style.setProperty('--sheet-bg', `url("${list[i]}")`);
      root.classList.add('has-sheet-bg');
      // картинка-полоса (шире 3:1) — шапкой сверху, не на весь экран
      document.body.classList.toggle('bg-strip', im.naturalWidth / im.naturalHeight > 3);
    };
    im.onerror = () => next(i + 1);
    im.src = list[i];
  };
  next(0);
}
// прежние имена у объекта правил — для проверок (gur3, pal1) и модулей, которые зовут их через GURPS4
GURPS4.sheetBg = sheetBg;
GURPS4.coinsRead = coinsRead;
export { sheetBg, coinsRead };
