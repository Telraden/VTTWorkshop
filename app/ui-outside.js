// Щелчок в пустое или другое место закрывает окно — одно правило для всего приложения (решение автора 15.12.2026, замечание
// 27.12.2026: «не везде работает закрытие окон и тд через нажатие в пустое или другое место»).
//   Плавающие окна — те же, что объявлены для Esc (escLayer в util-base.js): по щелчку мимо закрывается верхнее. В объявлении:
//     out: false — щелчком мимо не закрывается; out: fn — закрыть иначе, чем по Esc;
//     map: true  — щелчок по карте стола окно оставляет: с ним играют (бросок с листа, потом цель на карте).
//   Окна посреди экрана (слой .mdl, .gx-ov): щелчок по затемнению — то же, что Esc. Если в полях что-то набрано, окно остается;
//     окно записи GURPS и АвПП спрашивает само.
// «Мимо» — это щелчок без сдвига (не перетаскивание карты) и не по кнопке, полю, ссылке или другому окну: кнопка листа рядом с
// открытой шпаргалкой делает свое дело, шпаргалка остается. Меню и выпадающие списки закрывает любой щелчок мимо — их модули сами;
// такой щелчок окно под ними не трогает. Проверка out1. VTT Workshop © Sardor Isakhodjaev
import { ESC, escLayer } from './util-base.js';
import { TS } from './table-state.js';

const CTL =
  'button, a, input, select, textarea, label, summary, option, [role="button"], [role="tab"], [role="menuitem"], [contenteditable="true"], [draggable="true"]';
// окна и панели, щелчок внутри которых — не «мимо»
const WIN =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .qwin, .mns, .tkc, .tcal, .chat, .quick, .bsk, .rc, #rcWin, #tray, #dice, #gmscreen, .cp-side, .ch-side, .mdl, .gx-ov, .gx-menu, .rx-menu, .toast, .ipop, .wn-card, .yt-chip, .use-bar, .bgw, header.top, #mnuBar, #mnuBnav';
// открытое меню или малое окно: щелчок закрывает только его
const POP =
  '.tb-pop, .tb-hud, .h-menu:not([hidden]), .mnu-bmenu:not([hidden]), .ipop, .gx-menu, .rx-menu, .tab-menu, .hot-menu, body > [role="menu"], .tkm, .mdl, .gx-ov, #jump, #mainMenu';
const elOf = r => {
  try {
    const x = r.el();
    return x && x.isConnected && !x.hidden && x.getClientRects().length ? x : null;
  } catch {
    return null;
  }
};
const dirty = o =>
  [...o.querySelectorAll('input, textarea')].some(x =>
    /^(checkbox|radio)$/.test(x.type)
      ? x.checked !== x.defaultChecked
      : !/^(search|range|color|hidden|button)$/.test(x.type) && x.value !== x.defaultValue
  );
const empty = t => !t.closest(CTL) && !t.closest(WIN) && (t.tagName === 'CANVAS' || getComputedStyle(t).cursor !== 'pointer');
// итог броска, лоток кубов и окно броска: Esc у них свой (util-dice.js), здесь — только щелчок мимо
for (const [id, off] of [
  ['#dice', x => (x.hidden = true)],
  ['#tray', x => (x.hidden = true)],
  ['#rcWin', x => x.remove()],
])
  escLayer(
    () => document.querySelector(id),
    () => false,
    { out: () => off(document.querySelector(id)), map: true }
  );
let down = null;
addEventListener(
  'pointerdown',
  e => {
    down = null;
    const t = e.target;
    if (e.button || !t || !t.closest) return;
    const over = t.matches('.mdl, .gx-ov') ? t : null,
      L = over || document.querySelector(POP) || !empty(t) ? [] : ESC.filter(r => !r.opt.low && r.opt.out !== false && elOf(r));
    if (over || L.length) down = { over, L, x: e.clientX, y: e.clientY, map: !!TS.cv && t === TS.cv };
  },
  true
);
addEventListener(
  'click',
  e => {
    const d = down;
    down = null;
    if (!d || e.shiftKey || e.ctrlKey || e.metaKey || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    if (d.over && e.target !== d.over) return;
    // после обработчиков самого места: окно могли закрыть или сменить они
    setTimeout(() => {
      if (d.over) {
        if (!d.over.isConnected || (d.over.matches('.mdl') && dirty(d.over))) return;
        const a = document.activeElement;
        (a && d.over.contains(a) ? a : d.over.firstElementChild || d.over).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })
        );
        return;
      }
      if (document.querySelector('.mdl, .gx-ov.gx-full')) return;
      for (const r of d.L.sort((a, b) => b.seq - a.seq)) {
        if (!elOf(r) || (d.map && r.opt.map)) continue;
        const f = typeof r.opt.out === 'function' ? r.opt.out : r.fn;
        if (f({ target: document.body, preventDefault() {}, stopPropagation() {} }) !== false) return;
      }
    }, 0);
  },
  true
);
