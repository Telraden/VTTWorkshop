// Горячие клавиши персонажа (решение автора 14.12.2026): везде — в листе, на столе, на главной (кроме Картографа и
// мастерской токенов, у них свои буквы):
//   I — лист персонажа в виде «Инвентарь» (повторное нажатие — обратно, где был);
//   K — книга профессий (prof-win.js); у кого нет ремесла — короткая подсказка;
//   J — журнал: на столе — вкладка «Журналы» боковой панели, вне стола — «Хроника» персонажа;
//   Y — раздел «Навыки» листа;
//   P — книга заклинаний (spellbook.js); у кого нет заклинаний — подсказка. Метка на столе — теперь G.
//   B — сумки (bag-bar.js, просьба автора 16.12.2026): открыть или закрыть все окна сумок; у ведущего на столе B — «Разрушение».
//   Ctrl+1 — раздел «Спутники» листа (pets.js; решение автора 15.12.2026: вкладки приложения — с Ctrl+2).
// Клавиша — по физической кнопке (e.code), поэтому на русской раскладке это Ш, Л, О, Н, З.
// Без Ctrl, Alt, Meta и Shift; не в полях ввода, select, contenteditable, не поверх окон и не при открытом меню.
// Персонаж: на столе — выбранный токен с листом, иначе свой персонаж игрока сетевой игры, иначе открытый лист,
// иначе последний открытый (как у кнопки «Персонаж», MainMenu.heroPick).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { toast } from './util.js';
import { Chars } from './data-io.js';
import { gurpsy, SysMeta } from './sys-ui.js';

const KEYS = { KeyI: 'inv', KeyK: 'craft', KeyJ: 'journal', KeyY: 'skills', KeyP: 'spells', KeyB: 'bags' };
const SKIP_VIEWS = ['maps', 'tokens'];
const st = () => G$.state || {};
let back = null;

const waitEl = (sel, ms = 3000) =>
  new Promise(res => {
    const t0 = Date.now(),
      tick = () => {
        const el = document.querySelector(sel);
        if (el || Date.now() - t0 > ms) return res(el || null);
        setTimeout(tick, 60);
      };
    tick();
  });
// поле ввода, открытое окно или меню — клавиша не наша
function busy(e) {
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]')) return true;
  if (document.querySelector('#mdl:not([hidden]), .mdl, [aria-modal="true"]:not([hidden]), #findBar:not([hidden])')) return true;
  if (G$.MainMenu && G$.MainMenu.isOpen && G$.MainMenu.isOpen()) return true;
  return false;
}
// id персонажа для клавиши
async function charId() {
  const s = st();
  if (s.view === 'table' && G$.Table && G$.Table.now) {
    const T = G$.Table.now(),
      sel = T.ts && T.ts.sel;
    if (sel && sel.charId) return sel.charId;
    const N = G$.Net && G$.Net.status && G$.Net.status();
    if (N && N.client && N.client.on && N.client.charId) return N.client.charId;
  }
  if (s.view === 'char' && s.char && s.char.id) return s.char.id;
  return G$.MainMenu && G$.MainMenu.heroPick ? G$.MainMenu.heroPick() : '';
}
// персонаж: открытый лист — он сам (без второй копии), иначе с диска
const loadC = async id => {
  const c = st().char;
  if (c && c.id === id) return c;
  return typeof api !== 'undefined' && api.charLoad ? api.charLoad(id).catch(() => null) : null;
};
const where = () => {
  const s = st();
  return { view: s.view, charId: s.char && s.char.id, tab: s.tab, tableCamp: s.tableCamp };
};
async function goBack() {
  const b = back;
  back = null;
  if (b.cView !== undefined && G$.GSheet && st().char) {
    G$.GSheet.setView(st().char, b.cView);
    await Chars.save(st().char);
  }
  if (b.view === 'char' && b.charId) return G$.go('char', { charId: b.charId, tab: b.tab || 'sheet' });
  return G$.go(b.view || 'home', b.view === 'table' && b.tableCamp !== undefined ? { tableCamp: b.tableCamp } : {});
}
// открыть лист и вкладку листа, подпись которой подходит под re
async function sheetPage(id, re) {
  if (st().view !== 'char' || !st().char || st().char.id !== id || st().tab !== 'sheet') await G$.go('char', { charId: id, tab: 'sheet' });
  await waitEl('[data-ptab]', 2500);
  const tabs = [...document.querySelectorAll('.stab[data-ptab], .wv-tab[data-ptab]')],
    b = tabs.find(x => re.test(x.textContent.trim()));
  if (b) {
    if (!b.classList.contains('on')) b.click();
    return true;
  }
  return false;
}
// книга (профессий, заклинаний) этого персонажа уже открыта: та же клавиша ее закрывает (просьба автора 15.12.2026)
const bookShut = (book, id) => {
  const B = G$.BookFrame;
  if (!B || !B.win() || B.cur().id !== book || B.cur().cid !== id) return false;
  B.close();
  return true;
};
const ACT = {
  async inv(id) {
    const s = st();
    // повторное нажатие: обратно, где был
    if (back && back.inv === id && s.view === 'char' && s.char && s.char.id === id) return goBack();
    const from = { ...where(), inv: id };
    const c = await loadC(id);
    if (!c) return;
    if (gurpsy(c.system) && G$.GSheet) {
      if (c.view !== 'witcher') {
        from.cView = c.view || '';
        G$.GSheet.setView(c, 'witcher');
        await Chars.save(c);
      }
      await G$.go('char', { charId: id, tab: 'sheet' });
    } else if (!(await sheetPage(id, /инвентар|снаряж/i))) toast('На листе нет вкладки со снаряжением.');
    back = from;
  },
  async craft(id) {
    const c = await loadC(id),
      M = c && SysMeta.get(c.system);
    if (!M || !M.caps.includes('crafts') || !G$.ProfWin)
      return toast(`У ${c && c.name ? '«' + c.name + '»' : 'этого персонажа'} нет ремесла: книга профессий есть у персонажей АвПП.`);
    if (bookShut('prof', id)) return;
    return G$.ProfWin.open({ dataset: { cid: id } });
  },
  async journal(id) {
    const s = st();
    if (s.view === 'table') {
      const b = document.querySelector('[data-ttab="journal"]');
      if (b && !(b.classList.contains('on') && !document.querySelector('.tb.no-r'))) b.click();
      return;
    }
    const T = id => (G$.TABS || []).some(t => t[0] === id);
    if (!T('chron')) return toast('У персонажа нет хроники.');
    return G$.go('char', { charId: id, tab: 'chron' });
  },
  async skills(id) {
    if (!(await sheetPage(id, /навык/i))) toast('На листе нет вкладки «Навыки»: она убрана в «Макете».');
  },
  async bags(id) {
    return G$.BagBar && G$.BagBar.toggleAll(id);
  },
  async spells(id) {
    const c = await loadC(id);
    if (!c) return;
    if (gurpsy(c.system)) {
      const n = ((c.data && c.data.spells) || []).length;
      if (!n) return toast(`У «${c.name || 'персонажа'}» нет заклинаний.`);
      if (bookShut('spells', id)) return;
      return G$.SpellBook && G$.SpellBook.open(id);
    }
    // D&D и PF2e: заклинания — на листе
    if (!(await sheetPage(id, /заклин/i))) toast(`У «${c.name || 'персонажа'}» нет заклинаний.`);
  },
};
document.addEventListener('keydown', async e => {
  const k = KEYS[e.code];
  if (!k || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
  if (SKIP_VIEWS.includes(st().view) || busy(e)) return;
  // B у ведущего на столе — инструмент «Разрушение» (table-input.js)
  if (k === 'bags' && G$.BagBar && !G$.BagBar.keyOk()) return;
  e.preventDefault();
  const id = await charId();
  if (!id) return;
  await ACT[k](id);
});
// Ctrl+1 — «Спутники» персонажа (у спутника — раздел его хозяина); в полях ввода и поверх окон не срабатывает
ACT.pets = async id => G$.Pets && G$.Pets.hotkey(id);
document.addEventListener(
  'keydown',
  async e => {
    if (e.code !== 'Digit1' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
    if (SKIP_VIEWS.includes(st().view) || busy(e)) return;
    e.preventDefault();
    const id = await charId();
    if (!id) return toast('Открой персонажа: «Спутники» — раздел его листа.');
    await ACT.pets(id);
  },
  true
);
const Hotkeys = { KEYS, run: async k => ACT[k] && ACT[k](await charId()) };
reg({ Hotkeys: () => Hotkeys });
export { Hotkeys };
