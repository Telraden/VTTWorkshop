// «Подготовка» (решение автора 14.12.2026): ведущий открывает стол кампании без игроков и без сервера — расставить сцены,
// токены и заметки до игры. Тот же стол, что в игре: у каждой кампании свои сцены (сцена хранит s.camp, table.js useCamp).
// Вход — «Играть» → «Подготовка» и кнопка «Подготовка» в «Провести игру» (net.js).
// Для других модулей: G$.Prep.camp() — кампания подготовки (id, '' — без кампании) или null, G$.Prep.on() — идет ли подготовка
// (стол открыт из «Подготовки» и игра по сети не запущена); событие document 'prep-camp' (detail { camp }) при входе.
// G$.Prep.table() — «Стол» из меню с выбором кампании, G$.Prep.choose(заголовок, пояснение) — само окно выбора.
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
// последняя выбранная кампания стола и подготовки (localStorage): в окне выбора стоит первой и в фокусе
const LAST = 'vtt:lastCamp';
const lastGet = () => {
  try {
    return localStorage.getItem(LAST);
  } catch (e) {
    return null;
  }
};
const lastSet = id => {
  try {
    localStorage.setItem(LAST, id);
  } catch (e) {
    /* хранилище недоступно — просто не запомнится */
  }
};
// окно «какая кампания?» (решение автора 20.12.2026: у каждой кампании свои столы, выбор — при каждом входе):
// id кампании, '' — без кампании, null — отмена. Кампаний нет — сразу ''.
async function choose(title, note) {
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure();
  const L = campBooks();
  if (!L.length) return '';
  // открытый в этом окне стол — первым (вернуться к нему одним нажатием), иначе последняя выбранная
  let now = null;
  try {
    const st = G$.Table && G$.Table.now && G$.Table.now().store;
    if (st) now = st.camp || '';
  } catch (e) {
    /* стол еще не загружен */
  }
  const last = now !== null ? now : lastGet(),
    K = L.slice().sort((x, y) => (y.id === last) - (x.id === last));
  const id = await new Promise(res => {
    const o = h(
      `<div class="mdl ask prep-pick"><div class="mdl-b"><h3>${esc(title)}</h3><p class="muted small">${esc(note)}</p><div class="mnu-pickl">${K.map(
        b =>
          `<button type="button" class="btn ghost" data-prep="${esc(b.id)}"><b>${esc(b.name)}</b>${b.id === last ? ' <small class="muted">последняя</small>' : ''}</button>`
      ).join(
        ''
      )}<button type="button" class="btn ghost" data-prep="-"><b>Без кампании</b>${last === '' ? ' <small class="muted">последний</small>' : ''}</button></div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-prep="no">Отмена</button></div></div></div>`
    );
    document.body.appendChild(o);
    dlgOpen(o, o.firstElementChild, { label: title });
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
    const f = (last === '' && o.querySelector('[data-prep="-"]')) || o.querySelector('[data-prep]');
    if (f) f.focus();
  });
  if (id !== null) lastSet(id);
  return id;
}
// «Играть» → «Подготовка к игре»
async function pick() {
  const id = await choose('Подготовка: какая кампания?', 'Откроется стол кампании без игроков и без сервера.');
  if (id !== null) return start(id);
}
// «Играть» → «Стол»: идет своя игра по сети — стол этой игры; иначе выбор кампании
async function table() {
  const N = G$.Net && G$.Net.status && G$.Net.status();
  if (N && N.host && N.host.on) return G$.go('table', N.host.campId ? { tableCamp: N.host.campId } : {});
  if (N && N.client && N.client.on) return G$.go('table');
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure();
  // кампаний нет — общий стол, как прежде
  if (!campBooks().length) return G$.go('table');
  const id = await choose('Стол: какая кампания?', 'У каждой кампании свои сцены, токены и заготовки.');
  if (id !== null) return G$.go('table', { tableCamp: id });
}
const Prep = {
  camp: () => (Prep.on() ? cur : null),
  on: () => cur !== null && view() === 'table' && !hosting(),
  start,
  pick,
  table,
  choose,
  // ушли со стола — подготовка закончена (app.js render)
  end: () => (cur = null),
};
reg({ Prep: () => Prep });
export { Prep };
