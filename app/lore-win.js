import { G$, reg } from './reg.js';
import { HTM, esc, icon, toast, escLayer } from './util.js';
import { Secrets } from './lore-secrets.js';
import { RichEdit } from './rich-edit.js';
import { LoreHist } from './lore-hist.js';
// Окно записи лора поверх любого экрана (стол, чат, хроника): то, что раньше уводило со стола на экран «Лор»
// (новая запись, открыть запись), теперь открывается окном с редактором, а стол остается на месте.
// Lore.openWindow({ book, id }) — открыть запись; Lore.openWindow({ book, new: { title, cat, text, gm } }) — создать и открыть.
// Поля: название, раздел, «Показывать игрокам», текст с секретами (как в «Лоре»). Сохраняется сразу при вводе.
// Положение и размер окна помнятся (kv «lore-win»). «В Лоре» открывает экран «Лор» отдельным окном приложения.
// VTT Workshop © Sardor Isakhodjaev

let geo = null;
if (window.api && api.kvGet)
  api
    .kvGet('lore-win', null)
    .then(g => g && (geo = g))
    .catch(() => {});
const win = () => document.querySelector('.lw-win');
const saveGeo = () => {
  const w = win();
  if (!w) return;
  const r = w.getBoundingClientRect();
  geo = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  if (window.api && api.kvSet) api.kvSet('lore-win', geo);
};
let geoT = 0;
// откуда открыли окно: после закрытия фокус возвращается туда (кнопка «Новая запись», строка журнала), а не на body
let opener = null;
function close() {
  const w = win();
  if (!w) return;
  saveGeo();
  const back = w.contains(document.activeElement) || document.activeElement === document.body ? opener : null;
  w.remove();
  opener = null;
  if (back && back.isConnected && back.focus) back.focus();
}
function draw(w, B, p) {
  const cats = [
    ...new Set([
      ...(B.cats || []).map(x => (typeof x === 'string' ? x : x && x.name)).filter(Boolean),
      ...(B.pages || []).map(x => x.cat).filter(Boolean),
    ]),
  ];
  w.dataset.book = B.id;
  w.dataset.page = p.id;
  w.querySelector('.qw-nm').textContent = p.title || 'Запись';
  w.querySelector('.lw-b').innerHTML =
    HTM`<div class="row gap lw-top"><label class="f grow">Название<input data-lwt value="${esc(p.title || '')}"></label>\
      <label class="f">Раздел<input data-lwc list="lw-cats" value="${esc(p.cat || '')}" placeholder="например, Журнал"></label></div>\
      <datalist id="lw-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>\
      <label class="chk small"><input type="checkbox" data-lwp${p.gm ? '' : ' checked'}><span>Показывать игрокам (иначе только ведущему)</span></label>\
      ${RichEdit.bar({ link: 1, sec: 1, keys: ['ol', 'chk', 'table', 'tog', 'call'] })}<div class="lr-ed tx-ed lw-ed rx" data-rx="sec img link at" data-rx-book="${esc(B.id)}" contenteditable="true" spellcheck="true" lang="ru" data-lwe>${Secrets.expand(p, 'edit') || '<p></p>'}</div>\
      <p class="muted small">Ссылка на страницу: <code>[[Название]]</code> или <code>[[Название|текст]]</code>. ${RichEdit.HINT} Сохраняется сразу.</p>`;
  const ed = w.querySelector('[data-lwe]');
  ed.addEventListener('input', () => {
    LoreHist.before(p);
    Secrets.store(p, ed);
    stamp(p);
  });
  ed.focus();
}
const stamp = p => {
  p.updated = new Date().toISOString();
  G$.Lore.persist();
  const s = win() && win().querySelector('.lw-st');
  if (s) s.textContent = 'Сохранено';
};
async function open(o = {}) {
  const L = G$.Lore;
  if (!L) return null;
  await L.ensure();
  let B = L.book(o.book),
    p = null;
  if (!B && !o.book) B = (L.books().find(b => b.kind === 'campaign') || {}).id && L.book(L.books().find(b => b.kind === 'campaign').id);
  if (!B) return toast('Книга не найдена: создай книгу кампании в «Лоре»', 'bad');
  if (o.new) {
    p = L.addPage(B.id, o.new);
  } else {
    p = (B.pages || []).find(x => x.id === o.id);
    if (!p) return toast('Запись не найдена', 'bad');
  }
  let w = win();
  const ae = document.activeElement;
  if (ae && ae !== document.body && !(w && w.contains(ae))) opener = ae;
  if (!w) {
    w = document.createElement('section');
    w.className = 'qwin lw-win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Запись лора');
    const g = geo || {},
      W = Math.min(g.w || 640, innerWidth - 16),
      H = Math.min(g.h || 560, innerHeight - 16),
      X = Math.max(0, Math.min(innerWidth - Math.min(W, 120), g.x != null ? g.x : Math.round((innerWidth - W) / 2))),
      Y = Math.max(0, Math.min(innerHeight - 60, g.y != null ? g.y : 80));
    w.style.cssText = `left:${X}px;top:${Y}px;width:${W}px;height:${H}px;z-index:75`;
    w.innerHTML = `<header class="qw-h"><b class="qw-nm"></b><small class="muted lw-st"></small><span class="sp"></span><button type="button" class="x" data-lwgo="1" data-tip="Открыть в «Лоре» (отдельное окно)" aria-label="Открыть в «Лоре» (отдельное окно)">${icon('u-lore')}</button><button type="button" class="x" data-lwx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header><div class="qw-b q-body lw-b"></div>`;
    document.body.appendChild(w);
    w.addEventListener('pointerdown', () => (w.style.zIndex = '76'));
    w.querySelector('.qw-h').addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = w.getBoundingClientRect(),
        ox = e.clientX - r.left,
        oy = e.clientY - r.top;
      const mv = ev => {
        w.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px';
        w.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px';
      };
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        saveGeo();
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
    if (window.ResizeObserver) {
      let first = true;
      new ResizeObserver(() => {
        if (first) return (first = false);
        clearTimeout(geoT);
        geoT = setTimeout(saveGeo, 250);
      }).observe(w);
    }
  }
  draw(w, B, p);
  return p;
}
document.addEventListener('click', e => {
  const w = e.target.closest && e.target.closest('.lw-win');
  if (!w) return;
  if (e.target.closest('[data-lwx]')) return close();
  if (e.target.closest('[data-lwgo]')) {
    const b = w.dataset.book,
      id = w.dataset.page;
    if (G$.flushAll) G$.flushAll({ final: false });
    const s = { view: 'lore', loreBook: b, lorePage: id, title: 'Лор' };
    return G$.Tabs ? G$.Tabs.openBg(s) : api.winOpen(s);
  }
});
document.addEventListener('input', e => {
  const w = e.target.closest && e.target.closest('.lw-win');
  if (!w || !G$.Lore) return;
  const B = G$.Lore.book(w.dataset.book),
    p = B && (B.pages || []).find(x => x.id === w.dataset.page);
  if (!p) return;
  if (e.target.matches('[data-lwt]')) {
    p.title = e.target.value;
    w.querySelector('.qw-nm').textContent = p.title || 'Запись';
    return stamp(p);
  }
  if (e.target.matches('[data-lwc]')) {
    p.cat = e.target.value.trim();
    return stamp(p);
  }
});
document.addEventListener('change', e => {
  const w = e.target.closest && e.target.closest('.lw-win');
  if (!w || !e.target.matches('[data-lwp]') || !G$.Lore) return;
  const B = G$.Lore.book(w.dataset.book),
    p = B && (B.pages || []).find(x => x.id === w.dataset.page);
  if (!p) return;
  p.gm = !e.target.checked;
  stamp(p);
});
// Esc — общий разбор окон (escLayer в util-base.js): закрывает запись, если она верхняя (справочник под мышью — не трогаем)
escLayer(win, () => {
  if (document.querySelector('.trf-win:hover')) return false;
  close();
});
const LoreWin = { open, close, win };
reg({ LoreWin: () => LoreWin });
export { LoreWin };
