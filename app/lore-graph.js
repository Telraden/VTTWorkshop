import { HTM, cvFont, esc } from './util.js';
import { Graph } from './graph-core.js';
import { Secrets } from './lore-secrets.js';
// Лор: граф ссылок (по мотивам графа Obsidian). Страницы — узлы, [[ссылки]] — ребра.
// Фильтр по книге, типу страницы и метке; страницы без единой связи выделены; щелчок по узлу открывает страницу.
// Раскладка и мышь — общие с картой связей хроники (graph-core.js).
// VTT Workshop © Sardor Isakhodjaev
// X: db, st, PT, findAny, targets, persist, openAt(книга, страница)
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
    const all = books.flatMap(bk => bk.pages.map(p => ({ b: bk, p, id: key(bk, p) }))),
      N = all
        .filter(n => !f.type || (n.p.ptype || NOTE) === f.type)
        .filter(n => !f.tag || (n.p.tags || []).includes(f.tag))
        .map(n => ({ ...n, deg: deg[n.id] || 0, orphan: !deg[n.id] })),
      ids = new Set(N.map(n => n.id));
    return { books, all, N, E: E.filter(([a, z]) => ids.has(a) && ids.has(z)) };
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
      <label class="f">Метка<select data-lgf="tag">${opts([['', 'Все метки'], ...tags.map(t => [t, t])], f.tag)}</select></label></div>
      <div class="lg-box" data-nodes="${M.N.length}" data-edges="${M.E.length}" data-orphans="${orph.length}"><canvas></canvas></div>
      <p class="muted small">Страниц: ${M.N.length}, связей: ${M.E.length}. Узлы можно таскать, колесо мыши приближает, щелчок открывает страницу.</p>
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
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.font = `500 11px ${cvFont()}`;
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
        g.fillStyle = n.orphan ? col('--c-text-2') : col('--c-text');
        const tt = n.p.title || 'Без названия',
          t = tt.length > 22 ? tt.slice(0, 21) + '…' : tt;
        g.fillText(t, n.x, n.y + r + 4);
      }
      if (!N.length) {
        g.fillStyle = col('--c-text-2');
        g.font = `500 14px ${cvFont()}`;
        g.textBaseline = 'middle';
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
    });
  }
  return { html, mount };
}
export { makeLoreGraph };
