// «Справочник» на столе: справочник мира (лор кампании и комплектный справочник системы сцены) папками по темам — «Боги»,
// «Фракции», «Регионы» и т. д. (раздел страницы лора = папка), с поиском и числом страниц; страница читается в окне на столе,
// не выходя из игры. Игроку не показываются страницы и заметки только для ведущего.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, cleanHTML, esc, icon } from './util.js';
import { TS } from './table-state.js';

// комплектный справочник по системе сцены
const STD = { avpp: 'avpp', dnd2024: 'dnd', pf2e: 'pf', fom2: 'tes' };
const st = { book: '', q: '', fold: {}, ready: false, busy: false };
const who = () => (TS.player ? 'players' : 'gm');
async function load(rerender) {
  if (st.busy) return;
  st.busy = true;
  try {
    const L = G$.Lore;
    await L.ensure();
    const sys = (TS.sc && TS.sc.csys) || '',
      b = await L.stdBook(STD[sys] || '');
    if (!st.book || !L.book(st.book)) {
      const camp = TS.store && TS.store.camp && L.book(TS.store.camp);
      st.book = (camp && camp.id) || (b && b.id) || (L.books()[0] || {}).id || '';
    }
    st.ready = true;
  } catch (e) {
    st.ready = true;
  }
  st.busy = false;
  if (rerender) rerender();
}
// книги, из которых можно читать: кампания стола, комплект системы и остальные ведущего
function books() {
  const L = G$.Lore;
  return L ? L.books().filter(b => TS.player || true) : [];
}
function html(rerender) {
  st.rr = rerender;
  if (!G$.Lore) return '';
  if (!st.ready) {
    load(rerender);
    return '<p class="muted small">Загрузка справочника мира…</p>';
  }
  const L = G$.Lore,
    B = st.book && L.book(st.book);
  if (!B) return '<p class="muted small">Книг пока нет: создай книгу кампании в «Лоре».</p>';
  const q = st.q.trim().toLowerCase(),
    pg = (B.pages || []).filter(
      p => (who() === 'gm' || !p.gm) && (!q || (p.title + ' ' + (p.cat || '') + ' ' + (p.tags || []).join(' ')).toLowerCase().includes(q))
    ),
    by = new Map();
  for (const p of pg) {
    const c = p.cat || 'Без раздела';
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(p);
  }
  const order = [...(B.cats || []).map(x => (typeof x === 'string' ? x : x && x.name)).filter(Boolean), ...by.keys()],
    cats = [...new Set(order)].filter(c => by.has(c));
  return HTM`<h4>Справочник мира</h4>\
    <div class="row gap trf-top"><select data-trfb aria-label="Книга">${books()
      .map(b => `<option value="${esc(b.id)}"${b.id === st.book ? ' selected' : ''}>${esc(b.name)}</option>`)
      .join('')}</select></div>\
    <input type="search" data-trfq value="${esc(st.q)}" placeholder="Найти страницу, раздел или метку" aria-label="Поиск по справочнику мира">\
    <p class="small muted">Страниц: ${pg.length}${q ? '' : ' · папки — разделы книги'}</p>\
    <div class="trf-tree">${
      cats.length
        ? cats
            .map(
              c =>
                `<details class="trf-f" data-trfc="${esc(c)}"${st.fold[c] === false ? '' : q || st.fold[c] ? ' open' : ''}><summary><b>${esc(c)}</b> <small class="muted">${by.get(c).length}</small></summary><ul>${by
                  .get(c)
                  .sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru'))
                  .map(
                    p =>
                      `<li><button type="button" class="trf-p" data-trfp="${esc(p.id)}"${p.gm ? ' title="Только для ведущего"' : ''}>${esc(p.title)}${p.gm ? ' ' + icon('u-hidden') : ''}</button></li>`
                  )
                  .join('')}</ul></details>`
            )
            .join('')
        : '<p class="muted small">Ничего не найдено.</p>'
    }</div>`;
}
// окно чтения страницы на столе
function read(pid) {
  const L = G$.Lore,
    r = L && L.read(st.book, pid, who());
  if (!r) return;
  document.querySelectorAll('.trf-win').forEach(w => w.remove());
  const w = document.createElement('section');
  w.className = 'qwin trf-win';
  w.setAttribute('role', 'dialog');
  w.style.cssText = `left:70px;top:110px;z-index:70`;
  w.innerHTML = `<header class="qw-h"><b class="qw-nm">${esc(r.title)}</b><small class="muted">${esc(r.cat)}</small><span class="sp"></span>${
    TS.player ? '' : `<button type="button" class="x" data-trfgo="${esc(pid)}" title="Открыть в «Лоре»">${icon('u-lore')}</button>`
  }<button type="button" class="x" data-trfx="1" title="Закрыть (Esc)">${icon('close')}</button></header><div class="qw-b q-body trf-body">${cleanHTML(
    String(r.html).replace(/<a [^>]*>([^<]*)<\/a>/g, '$1')
  )}</div>`;
  document.body.appendChild(w);
}
document.addEventListener('click', e => {
  const p = e.target.closest('[data-trfp]');
  if (p) return read(p.dataset.trfp);
  if (e.target.closest('[data-trfx]')) return document.querySelectorAll('.trf-win').forEach(w => w.remove());
  const g = e.target.closest('[data-trfgo]');
  if (g) {
    document.querySelectorAll('.trf-win').forEach(w => w.remove());
    return G$.go('lore', { loreBook: st.book, lorePage: g.dataset.trfgo });
  }
});
document.addEventListener(
  'toggle',
  e => {
    const f = e.target.closest && e.target.closest('[data-trfc]');
    if (f) st.fold[f.dataset.trfc] = f.open;
  },
  true
);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.trf-win').forEach(w => w.remove());
});
// поиск и выбор книги: панель перерисовывается, фокус и положение курсора возвращаются в поле
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('[data-trfq]');
  if (!f || !st.rr) return;
  st.q = f.value;
  const pos = f.selectionStart;
  st.rr();
  setTimeout(() => {
    const n = document.querySelector('[data-trfq]');
    if (n) {
      n.focus();
      n.setSelectionRange(pos, pos);
    }
  }, 0);
});
document.addEventListener('change', e => {
  const s = e.target.closest && e.target.closest('[data-trfb]');
  if (!s || !st.rr) return;
  st.book = s.value;
  st.rr();
});
const TableRef = {
  html,
  read,
  state: st,
  onInput: (v, rerender) => {
    st.q = v;
    rerender();
  },
  onBook: (v, rerender) => {
    st.book = v;
    rerender();
  },
};
reg({ TableRef: () => TableRef });
export { TableRef };
