// Общий каркас окна-книги (как книги заклинаний и профессий в WoW): окно поверх любого экрана, двигается за шапку,
// меняет размер, место помнится (kv «book-frame»), Esc закрывает и возвращает фокус туда, откуда открыли.
// Внутри: содержимое книги, справа закладки (школы, разделы), внизу закладки-переключатели между книгами,
// которые подходят персонажу («Заклинания | Профессии»). Книга регистрирует себя:
//   BookFrame.register({
//     id: 'spells', label: 'Заклинания', icon: 'u-spellbook', title: 'Книга заклинаний',
//     can: ch => bool,                          // книга подходит персонажу (показывать нижнюю закладку)
//     tabs: ctx => [{ k, label, ic, n }],       // закладки справа (необязательно); выбранная — ctx.st.tab
//     view: ctx => html,                        // содержимое
//     mount: ctx => …,                          // после вставки содержимого (необязательно)
//     click: (ev, ctx) => bool,                 // щелчок внутри содержимого; true — обработано
//     input: (ev, ctx) => …, key: (ev, ctx) => bool, dbl: (ev, ctx) => …, menu: (ev, ctx) => …
//   });
//   BookFrame.open('spells', { cid, ch, opener })  — открыть книгу персонажа; BookFrame.redraw() — перерисовать.
// ctx = { ch, S, D, st, win, view, redraw, pager }; st — свое состояние книги у этого персонажа (в памяти до перезапуска).
// Страницы: ctx.pager(items, cell, opt) — сетка значков на страницу по размеру окна и подвал «Страница 1 из N» со стрелками;
// листать можно стрелками, колесом и клавишами PageUp/PageDown.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { esc, escLayer, icon } from './util.js';

const BOOKS = [];
const ST = new Map(); // `${книга}|${персонаж}` → состояние
let cur = { id: '', cid: '', ch: null, S: null },
  geo = null,
  opener = null;
if (window.api && api.kvGet)
  api
    .kvGet('book-frame', null)
    .then(g => g && (geo = g))
    .catch(() => {});
const win = () => document.querySelector('.bf-win');
const bookOf = id => BOOKS.find(b => b.id === id);
const narrow = () => innerWidth <= 560;
const saveGeo = () => {
  const w = win();
  if (!w || narrow()) return;
  const r = w.getBoundingClientRect();
  geo = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  if (window.api && api.kvSet) api.kvSet('book-frame', geo);
};
function register(b) {
  const i = BOOKS.findIndex(x => x.id === b.id);
  if (i >= 0) BOOKS[i] = b;
  else BOOKS.push(b);
}
// персонаж: открытый в листе (тот же объект, что правит лист), окно персонажа, корзина стола, иначе — с диска
async function charOf(cid, ch) {
  if (ch) return ch;
  const st = G$.state;
  if (st && st.char && st.char.id === cid) return st.char;
  const b = G$.Basket && G$.Basket.charFor && G$.Basket.charFor(cid);
  if (b) return b;
  if (G$.Quick && G$.Quick.charOf) {
    const q = await G$.Quick.charOf(cid);
    if (q) return q;
  }
  return window.api && api.charLoad ? api.charLoad(cid) : null;
}
const stOf = () => {
  const k = cur.id + '|' + cur.cid;
  if (!ST.has(k)) ST.set(k, { tab: '', page: 0 });
  return ST.get(k);
};
function ctx() {
  const w = win();
  return {
    ch: cur.ch,
    S: cur.S,
    D: (cur.ch && cur.ch.data) || {},
    st: stOf(),
    win: w,
    view: w && w.querySelector('.bf-view'),
    redraw,
    pager,
  };
}
// ---------- страницы ----------
// Сетка: колонок 2 (узкое окно — 1), строк — сколько влезает по высоте; ячейка — opt.h пикселей (по умолчанию 58).
function pager(items, cell, opt = {}) {
  const w = win(),
    st = stOf(),
    box = w && (w.querySelector('.bf-gw') || w.querySelector('.bf-view')),
    bw = box ? box.clientWidth : 600,
    bh = box ? box.clientHeight : 420,
    ch = opt.h || 58,
    cols = bw >= 470 ? 2 : 1,
    rows = Math.max(2, Math.floor((bh - 40) / (ch + 6))),
    per = cols * rows,
    pages = Math.max(1, Math.ceil(items.length / per));
  if (opt.at != null && opt.at >= 0) st.page = Math.floor(opt.at / per);
  st.page = Math.max(0, Math.min(pages - 1, st.page || 0));
  st.pages = pages;
  const L = items.slice(st.page * per, st.page * per + per);
  return (
    `<div class="bf-gw"><div class="bf-grid" style="--bf-cols:${cols};--bf-h:${ch}px">${L.map((x, i) => cell(x, st.page * per + i)).join('')}</div>` +
    (pages > 1
      ? `<div class="bf-pg"><span>Страница ${st.page + 1} из ${pages}</span><button type="button" class="bf-pgb" data-bfpg="-1"${
          st.page ? '' : ' disabled'
        } data-tip="Предыдущая (PageUp)" aria-label="Предыдущая страница">${icon('u-chevron-left')}</button><button type="button" class="bf-pgb" data-bfpg="1"${
          st.page < pages - 1 ? '' : ' disabled'
        } data-tip="Следующая (PageDown)" aria-label="Следующая страница">${icon('u-chevron-right')}</button></div>`
      : '') +
    '</div>'
  );
}
function turn(d) {
  const st = stOf();
  const n = Math.max(0, Math.min((st.pages || 1) - 1, (st.page || 0) + d));
  if (n === st.page) return false;
  st.page = n;
  redraw();
  return true;
}
// ---------- отрисовка ----------
function redraw() {
  const w = win(),
    B = bookOf(cur.id);
  if (!w || !B) return;
  const c = ctx(),
    T = B.tabs ? B.tabs(c) || [] : [];
  if (T.length && !T.some(t => t.k === c.st.tab)) c.st.tab = T[0].k;
  w.dataset.book = B.id;
  w.setAttribute('aria-label', B.title || B.label);
  w.querySelector('.bf-nm').innerHTML = `${icon(B.icon || 'u-spellbook')}<span>${esc(B.title || B.label)}</span>${
    cur.ch ? ` <small class="muted">${esc(cur.ch.name || '')}</small>` : ''
  }`;
  // закладки справа
  const side = w.querySelector('.bf-side');
  side.hidden = !T.length;
  side.innerHTML = T.map(
    t =>
      `<button type="button" class="bf-tab${t.k === c.st.tab ? ' on' : ''}" data-bft="${esc(t.k)}" aria-pressed="${t.k === c.st.tab}" data-tip="${esc(t.label)}${
        t.n != null ? ' · ' + t.n : ''
      }">${t.ic || ''}<span class="bf-tl">${esc(t.label)}</span>${t.n != null ? `<small>${t.n}</small>` : ''}</button>`
  ).join('');
  // книги внизу: только подходящие персонажу
  const L = BOOKS.filter(b => !cur.ch || !b.can || b.can(cur.ch));
  const nav = w.querySelector('.bf-books');
  nav.hidden = L.length < 2;
  nav.innerHTML = L.map(
    b =>
      `<button type="button" class="bf-bk${b.id === B.id ? ' on' : ''}" data-bfb="${esc(b.id)}" aria-pressed="${b.id === B.id}">${icon(b.icon || 'u-spellbook')}<span>${esc(b.label)}</span></button>`
  ).join('');
  // содержимое: дважды, если сетке нужен размер (первая отрисовка — под размер окна)
  const v = w.querySelector('.bf-view'),
    keepScroll = v.scrollTop,
    foc = document.activeElement && w.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  const sized = !!v.querySelector('.bf-gw');
  Morph.html(v, B.view(c)); // точечно (ui-morph.js)
  // сетке нужен размер своего места: в первый раз его еще нет — нарисовать второй раз уже по месту
  if (!sized && v.querySelector('.bf-gw')) Morph.html(v, B.view(c));
  if (B.mount) B.mount(c);
  v.scrollTop = keepScroll;
  if (foc) refocus(v, foc);
}
// фокус после перерисовки: поле ввода (с курсором) или кнопка с теми же данными
const focusKey = el => {
  const d = Object.entries(el.dataset || {})[0];
  return { tag: el.tagName, d, cls: el.className, pos: el.selectionStart };
};
function refocus(v, f) {
  const sel = f.d ? `${f.tag.toLowerCase()}[data-${f.d[0].replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(f.d[1])}"]` : '';
  const el = sel ? v.querySelector(sel) || win().querySelector(sel) : null;
  if (!el) return;
  el.focus({ preventScroll: true });
  if (f.pos != null && el.setSelectionRange && /^(text|search)$/.test(el.type)) el.setSelectionRange(f.pos, f.pos);
}
function mkWin() {
  let w = win();
  if (w) return w;
  w = document.createElement('section');
  w.className = 'qwin bf-win';
  w.dataset.nodock = '1';
  w.setAttribute('role', 'dialog');
  const g = narrow() ? {} : geo || {},
    Wd = Math.min(g.w || 720, innerWidth - 16),
    H = Math.min(g.h || Math.round(innerHeight * 0.8), innerHeight - 16),
    X = Math.max(0, Math.min(innerWidth - Math.min(Wd, 120), g.x != null ? g.x : Math.round((innerWidth - Wd) / 2))),
    Y = Math.max(0, Math.min(innerHeight - 60, g.y != null ? g.y : 56));
  w.style.cssText = `left:${X}px;top:${Y}px;width:${Wd}px;height:${H}px;z-index:75`;
  w.innerHTML =
    `<header class="qw-h"><b class="qw-nm bf-nm"></b><span class="sp"></span>` +
    `<button type="button" class="x" data-bfx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>` +
    `<div class="bf-main"><div class="bf-page"><div class="bf-view"></div></div><nav class="bf-side" aria-label="Разделы"></nav></div>` +
    `<nav class="bf-books" aria-label="Книги"></nav>`;
  document.body.appendChild(w);
  w.addEventListener('pointerdown', () => (w.style.zIndex = '76'));
  w.querySelector('.qw-h').addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button, select, input') || narrow()) return;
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
    let first = true,
      tm = 0,
      tr = 0;
    new ResizeObserver(() => {
      if (first) return (first = false);
      clearTimeout(tm);
      tm = setTimeout(saveGeo, 250);
      // сетка страниц зависит от размера окна
      cancelAnimationFrame(tr);
      tr = requestAnimationFrame(redraw);
    }).observe(w);
  }
  w.addEventListener('click', e => {
    const B = bookOf(cur.id);
    if (e.target.closest('[data-bfx]')) return close();
    const t = e.target.closest('[data-bft]');
    if (t) {
      const st = stOf();
      st.tab = t.dataset.bft;
      st.page = 0;
      return redraw();
    }
    const bk = e.target.closest('[data-bfb]');
    if (bk) return void open(bk.dataset.bfb, { cid: cur.cid, ch: cur.ch });
    const pg = e.target.closest('[data-bfpg]');
    if (pg) return void turn(Number(pg.dataset.bfpg));
    if (B && B.click && e.target.closest('.bf-view')) B.click(e, ctx());
  });
  w.addEventListener('dblclick', e => {
    const B = bookOf(cur.id);
    if (B && B.dbl && e.target.closest('.bf-view')) B.dbl(e, ctx());
  });
  w.addEventListener('contextmenu', e => {
    const B = bookOf(cur.id);
    if (B && B.menu && e.target.closest('.bf-view')) B.menu(e, ctx());
  });
  w.addEventListener('input', e => {
    const B = bookOf(cur.id);
    if (B && B.input) B.input(e, ctx());
  });
  w.addEventListener('change', e => {
    const B = bookOf(cur.id);
    if (B && B.change) B.change(e, ctx());
  });
  w.addEventListener(
    'wheel',
    e => {
      // колесо листает страницы, если сетка не прокручивается сама
      if (!e.target.closest('.bf-grid') || Math.abs(e.deltaY) < 4) return;
      if (turn(e.deltaY > 0 ? 1 : -1)) e.preventDefault();
    },
    { passive: false }
  );
  w.addEventListener('keydown', e => {
    const B = bookOf(cur.id);
    if (B && B.key && B.key(e, ctx())) return;
    if ((e.key === 'PageDown' || e.key === 'PageUp') && !e.target.matches('input, textarea, select')) {
      if (turn(e.key === 'PageDown' ? 1 : -1)) e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && !document.querySelector('#mdl')) {
      e.stopPropagation();
      // сначала закрывается открытое меню записи (правая кнопка), окно — следующим Esc
      const m = document.querySelector('.gx-menu');
      if (m) return m.remove();
      close();
    }
  });
  return w;
}
// Esc и когда фокус вне книги (после щелчка по столу или листу): книга закрывается, если она верхнее окно
// (общий разбор окон, escLayer в util-base.js); внутри книги Esc разбирает обработчик самого окна
escLayer(win, e => {
  if (win().contains(e.target)) return false;
  const m = document.querySelector('.gx-menu');
  if (m) return void m.remove();
  close();
});
const refind = el => {
  const d = Object.entries(el.dataset || {})[0];
  // открыто не кнопкой (меню, горячая клавиша K: { dataset: { cid } }) — возвращать фокус некуда
  if (!d || !el.tagName) return null;
  // та же кнопка может быть в двух местах (вкладка «Магия» и боковая колонка листа): сначала с тем же классом, потом видимая
  const L = [
      ...document.querySelectorAll(
        `${el.tagName.toLowerCase()}[data-${d[0].replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(d[1])}"]`
      ),
    ],
    vis = x => x.getClientRects().length > 0;
  return L.find(x => x.className === el.className && vis(x)) || L.find(vis) || L[0] || null;
};
function close() {
  const w = win();
  if (!w) return;
  saveGeo();
  let back = w.contains(document.activeElement) || document.activeElement === document.body ? opener : null;
  w.remove();
  // лист мог перерисоваться (бросок, правка): тогда кнопка та же по своим данным, но уже другой элемент
  if (back && !back.isConnected) back = refind(back);
  opener = null;
  cur = { id: '', cid: '', ch: null, S: null };
  if (back && back.isConnected && back.focus) back.focus();
}
async function open(id, o = {}) {
  const B = bookOf(id);
  if (!B) return null;
  // opener — только узел страницы (клавиши K и P передают вместо кнопки { dataset: { cid } }: contains на нем падал, 15.12.2026)
  const ae = o.opener instanceof Node ? o.opener : document.activeElement,
    had = win();
  if (ae && ae !== document.body && !(had && had.contains(ae))) opener = ae;
  const cid = o.cid || (o.ch && o.ch.id) || cur.cid;
  const ch = await charOf(cid, o.ch);
  const S = ch && window.api && api.sysGet ? await api.sysGet(ch.system) : null;
  cur = { id, cid: ch ? ch.id : cid || '', ch, S };
  const w = mkWin();
  redraw();
  if (!had) {
    const f = w.querySelector('.bf-view input, .bf-view button, .bf-tab');
    (f || w).focus({ preventScroll: true });
  }
  return w;
}
// персонаж изменился (бросок списал ресурс, правка в листе, сеть): перерисовать, если это он
document.addEventListener('vtt-char', e => {
  const d = e.detail || {};
  if (!win() || !cur.ch || d.id !== cur.cid) return;
  if (d.char) cur.ch = d.char;
  redraw();
});
const BookFrame = { register, open, close, redraw, win, cur: () => cur, ctx };
reg({ BookFrame: () => BookFrame });
export { BookFrame };
