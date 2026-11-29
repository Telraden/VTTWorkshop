import { HTM, cvFont, esc } from './util.js';
import { Graph } from './graph-core.js';
import { Secrets } from './lore-secrets.js';
import { normQ } from './u-base.js';
// Лор: граф ссылок (по мотивам графа Obsidian). Страницы — узлы, [[ссылки]] — ребра.
// Фильтр по книге, типу страницы и метке; страницы без единой связи выделены; щелчок по узлу открывает страницу.
// Раскладка и мышь — общие с картой связей хроники (graph-core.js).
// VTT Workshop © Sardor Isakhodjaev
// Поиск по книге (поле над списком) действует и на граф; «только соседи» оставляет открытую страницу и ее прямые связи.
// Подписи: у открытой страницы, наведенной и их соседей — всегда; у остальных — пока не налезают друг на друга
// (при приближении их становится больше).
// X: db, st, PT, findAny, targets, persist, openAt(книга, страница), plain(html)
function makeLoreGraph(X) {
  const key = (b, p) => b.id + '|' + p.id;
  // у простой заметки тип пустой, а пустое значение фильтра — «все типы»
  const NOTE = '~';
  // все ребра лора: страница → страница по [[ссылке]] (с учетом сеттинга кампании), без повторов и петель
  function allEdges() {
    const E = new Map();
    for (const b of X.db.books)
      for (const p of b.pages)
        for (const t of X.targets(Secrets.expand(p, 'edit'))) {
          const f = X.findAny(b, t);
          if (!f || f.p === p) continue;
          const a = key(b, p),
            z = key(f.b, f.p),
            k = a < z ? a + '>' + z : z + '>' + a;
          if (!E.has(k)) E.set(k, [a, z]);
        }
    return [...E.values()];
  }
  // что показать: книги по фильтру, страницы по типу и метке; сироты — страницы без связей вообще
  function model(b) {
    const f = X.st.gf,
      books = f.book === '*' ? X.db.books : [X.db.books.find(x => x.id === (f.book || b.id)) || b],
      E = allEdges(),
      deg = {};
    E.forEach(([a, z]) => {
      deg[a] = (deg[a] || 0) + 1;
      deg[z] = (deg[z] || 0) + 1;
    });
    const q = normQ((X.st.q || '').trim()),
      cur = X.st.page && b.pages.some(p => p.id === X.st.page) ? key(b, { id: X.st.page }) : '',
      near = f.near && cur ? new Set([cur, ...E.filter(([a, z]) => a === cur || z === cur).flat()]) : null;
    const all = books.flatMap(bk => bk.pages.map(p => ({ b: bk, p, id: key(bk, p) }))),
      N = all
        .filter(n => !f.type || (n.p.ptype || NOTE) === f.type)
        .filter(n => !f.tag || (n.p.tags || []).includes(f.tag))
        .filter(n => !near || near.has(n.id))
        .filter(n => !q || n.id === cur || normQ(n.p.title + ' ' + X.plain(n.p.html) + ' ' + (n.p.tags || []).join(' ')).includes(q))
        .map(n => ({ ...n, deg: deg[n.id] || 0, orphan: !deg[n.id] })),
      ids = new Set(N.map(n => n.id));
    return { books, all, N, E: E.filter(([a, z]) => ids.has(a) && ids.has(z)), cur, q };
  }
  const opts = (L, cur) => L.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  // разметка: фильтры, холст и список сирот ссылками
  function html(b) {
    const f = X.st.gf,
      M = model(b),
      tags = [...new Set(M.all.flatMap(n => n.p.tags || []))].sort((x, y) => x.localeCompare(y, 'ru')),
      orph = M.N.filter(n => n.orphan);
    return HTM`<div class="row between"><h2>Граф ссылок</h2><button type="button" class="btn ghost sm" data-lgraph="0">← К странице</button></div>
      <div class="row gap lg-f"><label class="f">Книга<select data-lgf="book">${opts(
        [['', 'Эта книга'], ['*', 'Все книги'], ...X.db.books.filter(x => x.id !== b.id).map(x => [x.id, x.name])],
        f.book
      )}</select></label>\
      <label class="f">Тип<select data-lgf="type">${opts([['', 'Все типы'], ...Object.entries(X.PT).map(([k, v]) => [k || NOTE, v[0]])], f.type)}</select></label>\
      <label class="f">Метка<select data-lgf="tag">${opts([['', 'Все метки'], ...tags.map(t => [t, t])], f.tag)}</select></label>      <label class="lg-near"${M.cur ? '' : ' title="Сначала открой страницу: граф покажет ее и страницы, связанные с ней"'}><input type="checkbox" data-lgf="near"${
        f.near && M.cur ? ' checked' : ''
      }${M.cur ? '' : ' disabled'}> Только соседи открытой страницы</label>      <button type="button" class="btn ghost sm" data-lgfit="1" title="Вписать весь граф в окно">Показать весь граф</button></div>
      ${M.q ? HTM`<p class="small muted">Поиск «${esc(X.st.q.trim())}»: на графе только найденные страницы.</p>` : ''}
      <div class="lg-box" data-nodes="${M.N.length}" data-edges="${M.E.length}" data-orphans="${orph.length}"><canvas></canvas></div>
      <p class="muted small">Страниц: ${M.N.length}, связей: ${M.E.length}. Узлы можно таскать, колесо мыши приближает (подписей становится больше),       наведение показывает название, щелчок открывает страницу.</p>
      ${
        orph.length
          ? HTM`<p class="small lg-orph"><b>Без связей (${orph.length}):</b> ${orph
              .map(n => `<a href="#" class="lk" data-lgp="${esc(n.id)}">${esc(n.p.title)}</a>`)
              .join(', ')}</p>`
          : '<p class="small muted">Страниц без связей нет.</p>'
      }`;
  }
  // холст: узлы-кружки (больше связей — крупнее), сироты — пунктирным кольцом, текущая страница — бирюзой
  function mount(box, b) {
    if (!box) return;
    const M = model(b),
      S = Graph.stage(box, 420, 0.55),
      { cv, g, W, H, col } = S,
      posOf = n => (n.b.gpos || {})[n.p.id],
      N = M.N.map(n => ({ ...n, ...Graph.seed(posOf(n), W, H) })),
      by = Object.fromEntries(N.map(n => [n.id, n])),
      E = M.E.map(([a, z]) => [by[a], by[z]]),
      view = { s: 1, x: 0, y: 0 },
      rad = n => 7 + 2.2 * Math.sqrt(n.deg);
    Graph.layout(N, E, W, H, { rep: 7000, len: 160, pad: [40, 24] });
    // места после первой раскладки запоминаются: в следующий раз граф не перемешается
    const keep = list => list.forEach(n => ((n.b.gpos = n.b.gpos || {})[n.p.id] = { x: Math.round(n.x), y: Math.round(n.y) }));
    if (N.some(n => !n.fixed)) {
      keep(N.filter(n => !n.fixed));
      X.persist();
    }
    const fit = () => Graph.fit(N, W, H, view, { r: rad, pad: 24 });
    fit();
    // для автопроверок: вид и узлы (вписан ли граф в полотно)
    box._g = { view, N, W, H };
    // соседи: подписи у открытой и наведенной страницы и у связанных с ними — всегда
    const nb = {};
    E.forEach(([a, z]) => {
      (nb[a.id] = nb[a.id] || new Set()).add(z.id);
      (nb[z.id] = nb[z.id] || new Set()).add(a.id);
    });
    let hov = null;
    function paint() {
      Graph.frame(S, view, col('--c-panel-1'));
      g.strokeStyle = col('--c-line-strong');
      g.lineWidth = 1.2;
      for (const [a, z] of E) {
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(z.x, z.y);
        g.stroke();
      }
      for (const n of N) {
        const r = rad(n),
          on = n.p.id === X.st.page;
        g.beginPath();
        g.arc(n.x, n.y, r, 0, Math.PI * 2);
        g.fillStyle = n.orphan ? col('--c-panel-2') : on ? col('--c-turquoise') : col('--c-sea');
        g.fill();
        g.setLineDash(n.orphan ? [3, 3] : []);
        g.strokeStyle = n.orphan ? col('--c-text-2') : col('--c-turquoise');
        g.lineWidth = on ? 2.5 : 1.2;
        g.stroke();
        g.setLineDash([]);
      }
      // подписи постоянного размера на экране; по порядку важности, налезающие пропускаются
      const k = 1 / view.s,
        fs = 11 * k,
        must = new Set([M.cur, hov && hov.id, ...(nb[M.cur] || []), ...((hov && nb[hov.id]) || [])].filter(Boolean)),
        order = [...N].sort(
          (a, z) => (hov === z) - (hov === a) || (z.id === M.cur) - (a.id === M.cur) || must.has(z.id) - must.has(a.id) || z.deg - a.deg
        ),
        boxes = [];
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.font = `500 ${fs}px ${cvFont()}`;
      for (const n of order) {
        const tt = n.p.title || 'Без названия',
          full = n === hov || n.id === M.cur,
          t = !full && tt.length > 22 ? tt.slice(0, 21) + '…' : tt,
          w = g.measureText(t).width,
          y = n.y + rad(n) + 4 * k,
          bx = [n.x - w / 2 - 3 * k, y - 1 * k, n.x + w / 2 + 3 * k, y + fs + 2 * k];
        if (!must.has(n.id) && boxes.some(o => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1])) continue;
        boxes.push(bx);
        if (must.has(n.id)) {
          // подложка, чтобы важная подпись читалась поверх ребер
          g.fillStyle = col('--c-panel-1');
          g.globalAlpha = 0.85;
          g.fillRect(bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]);
          g.globalAlpha = 1;
        }
        g.fillStyle = n.orphan ? col('--c-text-2') : col('--c-text');
        g.fillText(t, n.x, y);
      }
      box.dataset.labels = boxes.length;
      if (!N.length) {
        g.fillStyle = col('--c-text-2');
        g.font = `500 14px ${cvFont()}`;
        g.textBaseline = 'middle';
        g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
        g.fillText('Страниц под фильтр нет.', W / 2, H / 2);
      }
    }
    paint();
    Graph.interact(cv, view, {
      hit: (x, y) => N.find(n => Math.hypot(n.x - x, n.y - y) < rad(n) + 5),
      paint,
      onMoved: () => {
        keep(N);
        X.persist();
      },
      onPick: n => X.openAt(n.b.id, n.p.id),
      onHover: n => {
        hov = n;
        cv.title = n ? n.p.title || '' : '';
        paint();
      },
    });
    const fb = box.parentElement && box.parentElement.querySelector('[data-lgfit]');
    if (fb)
      fb.onclick = e => {
        e.stopPropagation();
        fit();
        paint();
      };
  }
  return { html, mount };
}
export { makeLoreGraph };
