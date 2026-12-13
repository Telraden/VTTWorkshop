// «Справочник» на столе: справочник мира (лор кампании и комплектный справочник системы сцены) папками по темам — «Боги»,
// «Фракции», «Регионы» и т. д. (раздел страницы лора = папка), с поиском и числом страниц; страница читается в окне на столе,
// не выходя из игры. Игроку не показываются страницы и заметки только для ведущего.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, cleanHTML, esc, icon, escLayer } from './util.js';
import { TS } from './table-state.js';
import { SysMeta } from './sys-ui.js';

// комплектный справочник по системе сцены — loreRef в system.json
const st = { book: '', q: '', fold: {}, ready: false, busy: false };
const who = () => (TS.player ? 'players' : 'gm');
async function load(rerender) {
  if (st.busy) return;
  st.busy = true;
  try {
    const L = G$.Lore;
    await L.ensure();
    const sys = (TS.sc && TS.sc.csys) || '',
      b = await L.stdBook((SysMeta.get(sys) || {}).loreRef || '');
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
      p =>
        (who() === 'gm' || (!p.gm && !p.own)) &&
        (!q || (p.title + ' ' + (p.cat || '') + ' ' + (p.tags || []).join(' ')).toLowerCase().includes(q))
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
      .join(
        ''
      )}</select><button type="button" class="btn ghost sm" data-trfj="1" title="Справочник целиком: папки слева, страница справа">${icon('u-lore')}Журнал</button></div>\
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
// ---------- журнал мира: одно окно, как журнал Foundry ----------
// Слева книга, поиск и папки со страницами, справа текст. Шапка: назад/вперед по прочитанному, закрыть; низ: предыдущая и
// следующая страница списка. Ссылки [[…]] в тексте ведут на страницы справочника. Окно двигается за шапку, тянется за угол,
// размер и место помнятся (kv «journal-win»). На узком экране — одна колонка: список или страница.
const jr = { q: '', pid: '', hist: [], hi: -1, list: true, geo: null, fold: {} };
const jwin = () => document.querySelector('.trf-win');
const saveGeo = () => {
  const w = jwin();
  if (!w || !w.isConnected) return;
  const r = w.getBoundingClientRect();
  jr.geo = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  if (window.api && api.kvSet) api.kvSet('journal-win', jr.geo);
};
let geoT = 0;
const saveGeoSoon = () => {
  clearTimeout(geoT);
  geoT = setTimeout(saveGeo, 250);
};
// видимые страницы книги по папкам (порядок книги, внутри — по названию)
function layout(B, q) {
  const t = (q || '').trim().toLowerCase(),
    pg = (B.pages || []).filter(
      p =>
        (who() === 'gm' || (!p.gm && !p.own)) &&
        (!t || (p.title + ' ' + (p.cat || '') + ' ' + (p.tags || []).join(' ')).toLowerCase().includes(t))
    ),
    by = new Map();
  for (const p of pg) {
    const c = p.cat || 'Без раздела';
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(p);
  }
  const order = [...(B.cats || []).map(x => (typeof x === 'string' ? x : x && x.name)).filter(Boolean), ...by.keys()],
    cats = [...new Set(order)].filter(c => by.has(c));
  cats.forEach(c => by.get(c).sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru')));
  return { cats, by, flat: cats.flatMap(c => by.get(c)), n: pg.length };
}
function jrTree(w) {
  const L = G$.Lore,
    B = L.book(st.book);
  if (!B) return;
  const M = layout(B, jr.q),
    cur = (M.flat.find(p => p.id === jr.pid) || {}).cat || '';
  w.querySelector('.jr-tree').innerHTML = M.cats.length
    ? M.cats
        .map(
          c =>
            `<details class="trf-f" data-jrc="${esc(c)}"${jr.q.trim() || c === cur || jr.fold[c] ? ' open' : ''}><summary><b>${esc(c)}</b> <small class="muted">${M.by.get(c).length}</small></summary><ul>${M.by
              .get(c)
              .map(
                p =>
                  `<li><button type="button" class="trf-p jr-p${p.id === jr.pid ? ' on' : ''}" data-jrp="${esc(p.id)}"${p.gm ? ' title="Только для ведущего"' : ''}>${esc(p.title)}${p.gm ? ' ' + icon('u-hidden') : ''}</button></li>`
              )
              .join('')}</ul></details>`
        )
        .join('')
    : '<p class="muted small">Ничего не найдено.</p>';
  w.querySelector('.jr-n').textContent = `Страниц: ${M.n}`;
  return M;
}
function jrPage(w) {
  const L = G$.Lore,
    r = jr.pid && L.read(st.book, jr.pid, who()),
    B = L.book(st.book),
    M = B ? layout(B, jr.q) : { flat: [] },
    i = M.flat.findIndex(p => p.id === jr.pid);
  w.querySelector('.qw-nm').textContent = r ? r.title : 'Журнал мира';
  w.querySelector('.jr-cat').textContent = r ? r.cat : '';
  w.querySelector('.trf-body').innerHTML = r
    ? cleanHTML(String(r.html))
    : '<p class="muted">Выбери страницу слева. Поиск — по названию, папке и меткам.</p>';
  w.querySelector('.trf-body').scrollTop = 0;
  w.querySelector('[data-jrprev]').disabled = i <= 0;
  w.querySelector('[data-jrnext]').disabled = i < 0 || i >= M.flat.length - 1;
  w.querySelector('.jr-pos').textContent = i >= 0 ? `${i + 1} из ${M.flat.length}` : '';
  w.querySelector('[data-jrback]').disabled = jr.hi <= 0;
  w.querySelector('[data-jrfwd]').disabled = jr.hi >= jr.hist.length - 1;
  const go = w.querySelector('[data-trfgo]');
  if (go) go.dataset.trfgo = jr.pid;
  w.classList.toggle('jr-one-r', !jr.list);
  w.querySelectorAll('.jr-p').forEach(b => b.classList.toggle('on', b.dataset.jrp === jr.pid));
}
// открыть страницу (book — если ссылка ведет в книгу сеттинга); push — записать в историю прочитанного
function jrOpen(pid, book, push = true) {
  const w = jwin();
  if (!w) return;
  if (book && book !== st.book) {
    st.book = book;
    const sel = w.querySelector('[data-jrb]');
    if (sel) sel.value = book;
  }
  jr.pid = pid;
  jr.list = false;
  if (push) {
    jr.hist = jr.hist.slice(0, jr.hi + 1);
    const last = jr.hist[jr.hist.length - 1];
    if (!last || last.pid !== pid || last.book !== st.book) jr.hist.push({ book: st.book, pid });
    jr.hi = jr.hist.length - 1;
  }
  jrTree(w);
  jrPage(w);
}
function read(pid) {
  const L = G$.Lore;
  if (!L || !st.book) return;
  let w = jwin();
  if (!w) {
    w = document.createElement('section');
    w.className = 'qwin trf-win jr-win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Журнал мира');
    const g = jr.geo || {},
      W = Math.min(g.w || 920, innerWidth - 16),
      H = Math.min(g.h || 640, innerHeight - 16),
      X = Math.max(0, Math.min(innerWidth - Math.min(W, 120), g.x != null ? g.x : Math.round((innerWidth - W) / 2))),
      Y = Math.max(0, Math.min(innerHeight - 60, g.y != null ? g.y : 70));
    w.style.cssText = `left:${X}px;top:${Y}px;width:${W}px;height:${H}px;z-index:70`;
    w.innerHTML = `<header class="qw-h"><button type="button" class="x" data-jrback title="Назад к прочитанному" aria-label="Назад">‹</button><button type="button" class="x" data-jrfwd title="Вперед" aria-label="Вперед">›</button><b class="qw-nm"></b><small class="muted jr-cat"></small><span class="sp"></span><button type="button" class="x jr-tg" data-jrlist="1" title="Список страниц" aria-label="Список страниц">${icon('u-compendium')}</button>${
      TS.player ? '' : `<button type="button" class="x" data-trfgo="" title="Открыть в «Лоре»">${icon('u-lore')}</button>`
    }<button type="button" class="x" data-trfx="1" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header><div class="jr-g"><aside class="jr-l"><select data-jrb aria-label="Книга">${books()
      .map(b => `<option value="${esc(b.id)}"${b.id === st.book ? ' selected' : ''}>${esc(b.name)}</option>`)
      .join(
        ''
      )}</select><input type="search" data-jrq placeholder="Найти страницу, папку или метку" aria-label="Поиск по журналу" value="${esc(jr.q)}"><p class="small muted jr-n"></p><div class="trf-tree jr-tree"></div></aside><div class="jr-r"><div class="qw-b q-body trf-body"></div><footer class="jr-f"><button type="button" class="btn ghost sm" data-jrprev>‹ Предыдущая</button><span class="small muted jr-pos"></span><button type="button" class="btn ghost sm" data-jrnext>Следующая ›</button></footer></div></div>`;
    document.body.appendChild(w);
    jr.hist = [];
    jr.hi = -1;
    jr.pid = '';
    w.addEventListener('pointerdown', () => (w.style.zIndex = '71'));
    // перетаскивание за шапку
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
      new ResizeObserver(() => (first ? (first = false) : saveGeoSoon())).observe(w);
    }
    jr.list = true;
    jrTree(w);
    jrPage(w);
  }
  if (pid) jrOpen(pid);
  else jrPage(w);
}
// положение и размер окна прошлого раза
if (window.api && api.kvGet)
  api
    .kvGet('journal-win', null)
    .then(g => g && (jr.geo = g))
    .catch(() => {});
document.addEventListener('click', e => {
  const w = e.target.closest && e.target.closest('.jr-win');
  if (w) {
    const j = e.target.closest('[data-jrp]');
    if (j) return jrOpen(j.dataset.jrp);
    if (e.target.closest('[data-jrlist]')) {
      jr.list = !jr.list;
      return jrPage(w);
    }
    const mv = d => {
      const B = G$.Lore.book(st.book),
        M = B && layout(B, jr.q),
        i = M ? M.flat.findIndex(p => p.id === jr.pid) : -1;
      if (M && M.flat[i + d]) jrOpen(M.flat[i + d].id);
    };
    if (e.target.closest('[data-jrprev]')) return mv(-1);
    if (e.target.closest('[data-jrnext]')) return mv(1);
    const hb = d => {
      const h = jr.hist[jr.hi + d];
      if (!h) return;
      jr.hi += d;
      jrOpen(h.pid, h.book, false);
    };
    if (e.target.closest('[data-jrback]')) return hb(-1);
    if (e.target.closest('[data-jrfwd]')) return hb(1);
    const lk = e.target.closest('a[data-lk]');
    if (lk) {
      e.preventDefault();
      const f = G$.Lore.resolve && G$.Lore.resolve(st.book, lk.dataset.lk, who());
      if (f) return jrOpen(f.id, f.book);
      return;
    }
  }
  if (e.target.closest('[data-trfj]')) return read(jr.pid || '');
  const p = e.target.closest('[data-trfp]');
  if (p) return read(p.dataset.trfp);
  if (e.target.closest('[data-trfx]')) {
    saveGeo();
    return document.querySelectorAll('.trf-win').forEach(w => w.remove());
  }
  const g = e.target.closest('[data-trfgo]');
  if (g) {
    saveGeo();
    if (!TS.player && G$.Lore.openWindow) return G$.Lore.openWindow({ book: st.book, id: g.dataset.trfgo });
  }
});
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('[data-jrq]');
  if (!f) return;
  jr.q = f.value;
  const w = jwin();
  if (w) jrTree(w);
});
document.addEventListener('change', e => {
  const s = e.target.closest && e.target.closest('[data-jrb]');
  if (!s) return;
  const w = jwin();
  st.book = s.value;
  jr.pid = '';
  jr.hist = [];
  jr.hi = -1;
  jr.list = true;
  if (w) {
    jrTree(w);
    jrPage(w);
  }
});
document.addEventListener(
  'toggle',
  e => {
    const f = e.target.closest && e.target.closest('[data-jrc]');
    if (f) jr.fold[f.dataset.jrc] = f.open;
  },
  true
);
document.addEventListener(
  'toggle',
  e => {
    const f = e.target.closest && e.target.closest('[data-trfc]');
    if (f) st.fold[f.dataset.trfc] = f.open;
  },
  true
);
// Esc закрывает справочник, когда он верхний (общий разбор окон, escLayer)
escLayer(
  () => {
    const L = document.querySelectorAll('.trf-win');
    return L.length ? L[L.length - 1] : null;
  },
  () => {
    saveGeo();
    document.querySelectorAll('.trf-win').forEach(w => w.remove());
  }
);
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
