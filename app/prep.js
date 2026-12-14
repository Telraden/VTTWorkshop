// «Подготовка» (решение автора 14.12.2026): ведущий открывает стол кампании без игроков и без сервера — расставить сцены,
// токены и заметки до игры. Тот же стол, что в игре: у каждой кампании свои сцены (сцена хранит s.camp, table.js useCamp).
// Вход — «Играть» → «Подготовка» и кнопка «Подготовка» в «Провести игру» (net.js).
// Для других модулей: G$.Prep.camp() — кампания подготовки (id, '' — без кампании) или null, G$.Prep.on() — идет ли подготовка
// (стол открыт из «Подготовки» и игра по сети не запущена); событие document 'prep-camp' (detail { camp }) при входе.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, h } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';

let cur = null;
const campBooks = () => (G$.Lore ? G$.Lore.books().filter(b => b.kind === 'campaign') : []);
const hosting = () => {
  const N = G$.Net && G$.Net.status && G$.Net.status();
  return !!(N && N.host && N.host.on);
};
const view = () => (G$.state && G$.state.view) || '';
// войти в подготовку кампании: стол этой кампании, сервер не запускается
async function start(camp) {
  cur = camp || '';
  document.dispatchEvent(new CustomEvent('prep-camp', { detail: { camp: cur } }));
  await G$.go('table', { tableCamp: cur });
}
// выбор кампании: одна — сразу она; несколько — короткий список; нет — стол без кампании
async function pick() {
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure();
  const L = campBooks();
  if (!L.length) return start('');
  if (L.length === 1) return start(L[0].id);
  const id = await new Promise(res => {
    const o = h(
      `<div class="mdl ask prep-pick"><div class="mdl-b"><h3>Подготовка: какая кампания?</h3><p class="muted small">Откроется стол кампании без игроков и без сервера.</p><div class="mnu-pickl">${L.map(
        b => `<button type="button" class="btn ghost" data-prep="${esc(b.id)}"><b>${esc(b.name)}</b></button>`
      ).join(
        ''
      )}<button type="button" class="btn ghost" data-prep="-"><b>Без кампании</b></button></div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-prep="no">Отмена</button></div></div></div>`
    );
    document.body.appendChild(o);
    dlgOpen(o, o.firstElementChild, { label: 'Подготовка' });
    const done = v => {
      document.removeEventListener('keydown', key, true);
      dlgClose(o);
      o.remove();
      res(v);
    };
    const key = e => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      done(null);
    };
    document.addEventListener('keydown', key, true);
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-prep]');
      if (!b && e.target !== o) return;
      const v = b ? b.dataset.prep : 'no';
      done(v === 'no' ? null : v === '-' ? '' : v);
    });
    const f = o.querySelector('[data-prep]');
    if (f) f.focus();
  });
  if (id !== null) return start(id);
}
const Prep = {
  camp: () => (Prep.on() ? cur : null),
  on: () => cur !== null && view() === 'table' && !hosting(),
  start,
  pick,
  // ушли со стола — подготовка закончена (app.js render)
  end: () => (cur = null),
};
reg({ Prep: () => Prep });
export { Prep };
