import { G$ } from './reg.js';
import { WinDock } from './win-dock.js';
// Адаптеры окон для WinDock (см. win-dock.js): какое окно во что превращается во вкладке и обратно.
// Окна журнала и справочника мира регистрируют себя сами: WinDock.register({ name, sel, head, snap, close, fits, win }).
// VTT Workshop © Sardor Isakhodjaev
// быстрый лист персонажа (quick.js): вкладка — полный лист этого персонажа
WinDock.register({
  name: 'qwin',
  sel: '.qwin',
  head: '.qw-h',
  snap: el => (el.dataset.qcid ? { view: 'char', charId: el.dataset.qcid, tab: 'sheet' } : null),
  close: el => G$.Quick && G$.Quick.winClose(el.dataset.qcid),
  fits: s => s.view === 'char' && !!s.charId,
  win: async (s, at) => G$.Quick && G$.Quick.win(s.charId, at ? [at.x, at.y] : undefined),
});
