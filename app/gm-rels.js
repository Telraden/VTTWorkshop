import { G$, reg } from './reg.js';
import { $, HTM, esc, icon, uid, toast, askText, askOk } from './util.js';
import { Morph } from './ui-morph.js';
import { Lore } from './lore.js';
import { Bst } from './bestiary-net.js';
import { Graph } from './graph-core.js';
import { Chron } from './chron.js';
import { KN, NW, paint, hitNode, hitRel, attTxt } from './gm-rels-draw.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GmRels: () => GmRels });
// Доска связей на экране ведущего (просьба автора 20.12.2026: «делать, хранить и прописывать связи и графики отношений
// для НИП и врагов»). Ленивый модуль (lazy.js 'gmrels'): грузится, когда на экране ведущего открыта карточка «Связи».
// Своего хранилища нет: узлы и связи — те же, что в хронике кампании (B.chron: npcs, rels, pos), карта связей хроники
// показывает то же самое. Узлы: персонажи игроков (c:), НИП хроники (n:, поле nk — вид: враг, фракция, место, запись),
// команды (g:) и страницы лора кампании и ее мира (p:) — записи бестиария, фракции, места. На доске — узлы со связями
// и поставленные без связей (chron.gnodes). У связи — тип хроники (Chron.RT: направление и цвет), своя подпись,
// отношение от −3 до +3 (att), линия, заметка и «только ведущему» (gm). Новое с этой доски — «только ведущему»:
// игрокам по сети уходит, только если ведущий снимет отметку и в хронике открыт раздел «Связи» (net-lore.js).
// Управление: щелчок — выбрать (повторный и пустое место — снять), Shift + перетаскивание от узла к узлу или кнопка
// «Связать» — новая связь, перетаскивание — место узла, колесо — масштаб, пустое место — сдвиг, двойной щелчок — запись.
// Без перерисовки карточки: холст рисуется заново, боковая панель и список — сверкой Morph.html.
// VTT Workshop © Sardor Isakhodjaev

const NEW_KINDS = ['npc', 'foe', 'faction', 'place', 'other'];
const ATT = [
  [-3, 'Ненависть'],
  [-2, 'Вражда'],
  [-1, 'Неприязнь'],
  [0, 'Ровно'],
  [1, 'Симпатия'],
  [2, 'Дружба'],
  [3, 'Преданность'],
];
const STYLE = [
  ['', 'По типу'],
  ['solid', 'Сплошная'],
  ['dash', 'Пунктир'],
  ['dot', 'Точки'],
  ['bold', 'Жирная'],
];
const live = new Set();

// данные хроники кампании (те же поля, что заводит chron.js)
function chronOf(B) {
  const d = (B.chron = B.chron || {});
  for (const k of ['npcs', 'rels', 'crews', 'gnodes']) d[k] = Array.isArray(d[k]) ? d[k] : [];
  d.pos = d.pos || {};
  return d;
}
// страницы кампании и ее мира без записок партии
function pagesOf(B) {
  const par = B.parent ? Lore.book(B.parent) : null;
  return [B, par].filter(Boolean).flatMap(b => (b.pages || []).filter(p => !p.own).map(p => ({ b, p })));
}
function pageKind(p) {
  if (Bst.isEntry(p)) return Bst.kindOf(p) === 'npc' ? 'npc' : 'foe';
  if (p.cat === 'Фракции' || p.ptype === 'faction') return 'faction';
  if (p.cat === 'Места' || p.ptype === 'place') return 'place';
  return 'other';
}
const lookImg = n => {
  const L = n.looks || [];
  return (L.find(l => l.id === n.look) || L[0] || {}).img || n.img || '';
};
const kindOpts = (cur, list = NEW_KINDS) =>
  list.map(k => `<option value="${k}"${k === cur ? ' selected' : ''}>${KN[k][0]}</option>`).join('');

function mount(box, o = {}) {
  // доски, чьи карточки построены заново или закрыты: дописать и отпустить
  for (const J of live)
    if (!J.box.isConnected) {
      J.flush();
      J.ro.disconnect();
      live.delete(J);
    }
  const B = o.camp ? Lore.book(o.camp) : null;
  if (!B) {
    Morph.html(box, '<p class="muted small">Связи хранятся в хронике кампании. Выбери кампанию вверху экрана ведущего.</p>');
    return null;
  }
  const c = o.card || {},
    d = chronOf(B);
  const I = {
    B,
    d,
    c,
    box,
    pcs: [],
    em: new Map(),
    nodes: new Map(),
    view: c.view && c.view.s ? { ...c.view } : null,
    sel: null,
    kf: KN[c.kf] ? c.kf : '',
    q: '',
    link: null,
    linkMode: false,
    rub: null,
    RT: Chron.RT,
    rels: () => d.rels,
    lt: 0,
    vt: 0,
  };
  I.im = Graph.images(() => draw());
  const draw = () => paint(I);
  const saveLore = () => {
    clearTimeout(I.lt);
    I.lt = setTimeout(() => ((I.lt = 0), Lore.save()), 300);
  };
  const saveView = () => {
    clearTimeout(I.vt);
    I.vt = setTimeout(() => {
      c.view = { s: +I.view.s.toFixed(3), x: Math.round(I.view.x), y: Math.round(I.view.y) };
      if (o.save) o.save();
    }, 400);
  };
  I.flush = () => {
    if (I.lt) (clearTimeout(I.lt), (I.lt = 0), Lore.save());
  };

  // ---------- узлы ----------
  function ents() {
    const E = [];
    for (const x of I.pcs) E.push({ ref: 'c:' + x.id, name: x.name || 'Без имени', kind: 'pc', sub: '', src: 'pc', x });
    for (const n of d.npcs) {
      const k = KN[n.nk] && n.nk !== 'pc' && n.nk !== 'crew' ? n.nk : 'npc';
      E.push({
        ref: 'n:' + n.id,
        name: n.name || 'Без имени',
        kind: k,
        sub: [n.role, n.faction].filter(Boolean).join(' · '),
        img: lookImg(n),
        gm: !!n.gm,
        src: 'npc',
        x: n,
      });
    }
    for (const g of d.crews)
      E.push({ ref: 'g:' + g.id, name: g.name || 'Команда', kind: 'crew', sub: '', img: g.img || '', src: 'crew', x: g });
    for (const { b, p } of pagesOf(B))
      E.push({
        ref: 'p:' + p.id,
        name: p.title || 'Без названия',
        kind: pageKind(p),
        // раздел, который не следует из вида; у записи бестиария — ее группа
        sub: [b !== B ? 'мир' : '', Bst.isEntry(p) ? Bst.grpOf(p) : ['Фракции', 'Места'].includes(p.cat) ? '' : p.cat || 'страница']
          .filter(Boolean)
          .join(' · '),
        img: p.img || '',
        gm: !!p.gm,
        src: 'page',
        b,
        x: p,
      });
    I.em = new Map(E.map(e => [e.ref, e]));
    return E;
  }
  const relsOf = ref => d.rels.filter(r => r.a === ref || r.b === ref);
  // узлы доски: концы связей и поставленные без связей; место — общее с картой связей хроники (chron.pos)
  function build() {
    ents();
    const refs = new Set([...d.rels.flatMap(r => [r.a, r.b]), ...d.gnodes]),
      old = I.nodes,
      cx = I.view ? (I.W / 2 - I.view.x) / I.view.s : I.W / 2,
      cy = I.view ? (I.H / 2 - I.view.y) / I.view.s : I.H / 2;
    I.nodes = new Map();
    let fresh = 0;
    for (const ref of refs) {
      const e = I.em.get(ref);
      if (!e) continue;
      const n = old.get(ref),
        p = d.pos[ref];
      if (n) I.nodes.set(ref, Object.assign(n, { e, fixed: true }));
      else if (p) I.nodes.set(ref, { ref, e, x: p.x, y: p.y, fixed: true });
      else {
        fresh++;
        const near = I.sel && I.sel.n && I.nodes.get(I.sel.n);
        I.nodes.set(ref, {
          ref,
          e,
          x: (near ? near.x : cx) + (Math.random() - 0.5) * 260,
          y: (near ? near.y : cy) + (Math.random() - 0.5) * 180,
          fixed: false,
        });
      }
    }
    if (fresh) {
      const N = [...I.nodes.values()],
        E = d.rels.map(r => [I.nodes.get(r.a), I.nodes.get(r.b)]).filter(([a, b]) => a && b);
      // новые раскладываются силами вокруг прежних, прежние на месте; рамки — вокруг вида, а не всего полотна
      const W = Math.max(I.W || 800, ...N.map(n => n.x + 120)),
        H = Math.max(I.H || 500, ...N.map(n => n.y + 60));
      Graph.layout(N, E, W, H, { len: 210, rep: 14000, iters: 160, pad: [NW / 2 + 10, 30] });
      for (const n of N) if (!n.fixed) ((n.fixed = true), (d.pos[n.ref] = { x: Math.round(n.x), y: Math.round(n.y) }));
      saveLore();
      // новый узел за краем вида — вид вписывается заново
      if (I.view && out(1)) fit();
    }
  }
  // сколько узлов не видно целиком (k = 1 — хотя бы один, иначе — все)
  function out(k) {
    if (!I.view || !I.W) return false;
    const L = [...I.nodes.values()],
      off = L.filter(n => {
        const x = n.x * I.view.s + I.view.x,
          y = n.y * I.view.s + I.view.y,
          hw = (NW / 2) * I.view.s;
        return x - hw < 0 || x + hw > I.W || y - 22 * I.view.s < 0 || y + 22 * I.view.s > I.H;
      }).length;
    return k === 1 ? off > 0 : L.length > 0 && off === L.length;
  }
  const fit = () => {
    I.view = I.view || { s: 1, x: 0, y: 0 };
    Graph.fit([...I.nodes.values()], I.W, I.H, I.view, { r: () => NW / 2 - 40, below: 24, max: 1.3 });
    saveView();
  };

  // ---------- разметка ----------
  function addOpts() {
    const on = new Set(I.nodes.keys()),
      G = [
        ['Персонажи игроков', e => e.kind === 'pc'],
        ['НИП хроники', e => e.src === 'npc'],
        ['Бестиарий', e => e.src === 'page' && Bst.isEntry(e.x)],
        ['Фракции', e => e.src === 'page' && e.kind === 'faction'],
        ['Места', e => e.src === 'page' && e.kind === 'place'],
        ['Команды', e => e.kind === 'crew'],
        ['Другие страницы лора', e => e.src === 'page' && e.kind === 'other'],
      ],
      E = [...I.em.values()].filter(e => !on.has(e.ref));
    return `<option value="">${E.length ? '— поставить на доску —' : '— все уже на доске —'}</option>${G.map(([n, f]) => {
      const L = E.filter(f).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      return L.length
        ? `<optgroup label="${esc(n)}">${L.map(e => `<option value="${esc(e.ref)}">${esc(e.name)}</option>`).join('')}</optgroup>`
        : '';
    }).join('')}`;
  }
  // все, с кем можно связать узел ref (и те, кого на доске еще нет)
  function pickOpts(ref) {
    const E = [...I.em.values()].filter(e => e.ref !== ref).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return `<option value="">— связать с… —</option>${Object.keys(KN)
      .map(k => {
        const L = E.filter(e => e.kind === k);
        return L.length
          ? `<optgroup label="${esc(KN[k][0])}">${L.map(e => `<option value="${esc(e.ref)}">${esc(e.name)}</option>`).join('')}</optgroup>`
          : '';
      })
      .join('')}`;
  }
  const typeOpts = cur => {
    const cats = {};
    for (const [k, T] of Object.entries(I.RT)) (cats[T[0]] = cats[T[0]] || []).push([k, T]);
    return Object.entries(cats)
      .map(
        ([n, L]) =>
          `<optgroup label="${esc(n)}">${L.map(([k, T]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(T[1])}</option>`).join('')}</optgroup>`
      )
      .join('');
  };
  const attOpts = cur =>
    `<option value=""${cur == null || cur === '' ? ' selected' : ''}>— не задано —</option>${ATT.map(
      ([v, n]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${attTxt(v) || '0'} ${n}</option>`
    ).join('')}`;
  const nm = ref => (I.em.get(ref) || { name: '?' }).name;
  const dot = k => `<i class="gmr-dot gmr-k-${k}" aria-hidden="true"></i>`;
  const T = r => I.RT[r.type] || I.RT.knows;
  // почему игроки не увидят связь (если ведущий ее открыл)
  function whyHidden(r) {
    if (r.gm) return 'Только ведущему: игрокам по сети не уходит.';
    const E2 = [r.a, r.b].map(x => I.em.get(x)).filter(Boolean),
      h = E2.filter(e => e.gm),
      hp = E2.filter(e => e.src === 'page' && e.b !== B);
    if (h.length) return `Игроки не увидят: скрыт от игроков «${esc(h[0].name)}».`;
    if (hp.length) return `Игроки не увидят: «${esc(hp[0].name)}» — страница мира, не кампании.`;
    return 'Открыта игрокам: видна им в хронике, если там открыт раздел «Связи».';
  }

  function relRow(r, me) {
    const other = r.a === me ? r.b : r.a,
      t = T(r),
      dir = t[3] ? (r.a === me ? '→' : '←') : '—';
    return HTM`<li class="gmr-rel" data-rid="${esc(r.id)}"><div class="gmr-rl"><span class="gmr-dir" aria-hidden="true">${dir}</span>\
      <button type="button" class="lnk" data-gr="pick" data-ref="${esc(other)}">${dot((I.em.get(other) || {}).kind || 'other')}${esc(nm(other))}</button>\
      ${r.gm ? '<small class="gms-tag">ведущему</small>' : ''}<span class="sp"></span>\
      <button type="button" class="x" data-gr="rsel" data-id="${esc(r.id)}" data-tip="Подпись, заметка, линия" aria-label="Связь с ${esc(nm(other))}: подробнее">${icon('u-edit')}</button></div>\
      <div class="gmr-rl"><select data-rf="${esc(r.id)}|type" aria-label="Тип связи с ${esc(nm(other))}">${typeOpts(r.type)}</select>\
      <select data-rf="${esc(r.id)}|att" aria-label="Отношение">${attOpts(r.att)}</select></div></li>`;
  }
  function sideNone() {
    const q = I.q.toLowerCase(),
      N = [...I.nodes.values()]
        .filter(n => (!I.kf || n.e.kind === I.kf) && (!q || n.e.name.toLowerCase().includes(q)))
        .sort((a, b) => a.e.name.localeCompare(b.e.name, 'ru'));
    return HTM`<h4 class="gms-h">На доске <small class="muted">${I.nodes.size}</small> · связей <small class="muted">${d.rels.length}</small></h4>${
      N.length
        ? `<ul class="gmr-list">${N.map(
            n =>
              `<li><button type="button" class="gmr-nb" data-gr="pick" data-ref="${esc(n.ref)}">${dot(n.e.kind)}<span>${esc(n.e.name)}</span><small class="muted">${KN[n.e.kind][0]}${n.e.gm ? ' · скрыт' : ''} · ${relsOf(n.ref).length}</small></button></li>`
          ).join('')}</ul>`
        : `<p class="muted small">${I.nodes.size ? 'Под фильтр никто не подходит.' : 'Поставь на доску НИП, врагов из бестиария, фракции и места — списком «Поставить на доску» сверху или кнопкой «Новый».'}</p>`
    }<p class="muted small">Связь: Shift и перетащи от узла к узлу или «Связать» и два щелчка. Двойной щелчок по узлу открывает запись.</p>`;
  }
  function sideNode(ref) {
    const e = I.em.get(ref),
      R = relsOf(ref),
      pin = d.gnodes.includes(ref);
    if (!e) return sideNone();
    const n = e.src === 'npc' ? e.x : null;
    return HTM`<div class="gmr-sh"><button type="button" class="btn ghost sm" data-gr="unsel">${icon('u-chevron-left')}Все</button>\
      <b>${dot(e.kind)}<span data-gr-name>${esc(e.name)}</span></b></div>${
        n
          ? HTM`<label class="f">Имя<input data-gf="name" value="${esc(n.name || '')}"></label>\
            <div class="gms-row"><label class="f">Вид<select data-gf="nk">${kindOpts(e.kind)}</select></label>\
            <label class="f">Роль, титул<input data-gf="role" value="${esc(n.role || '')}"></label></div>\
            <label class="chk"><input type="checkbox" data-gf="gm"${n.gm ? ' checked' : ''}><span>Скрыт от игроков</span></label>\
            <label class="f">Заметка ведущего<textarea rows="2" data-gf="notes">${esc(n.notes || '')}</textarea></label>`
          : `<p class="muted small">${
              e.src === 'page'
                ? `Страница лора: ${esc(e.x.cat || 'без раздела')}${e.b !== B ? ' (мир)' : ''}${Bst.isEntry(e.x) ? ', бестиарий' : ''}${e.gm ? ', только ведущему' : ''}. Видимость — в самой записи.`
                : e.kind === 'pc'
                  ? 'Персонаж игрока кампании.'
                  : 'Команда из хроники.'
            }</p>`
      }<div class="gms-row"><button type="button" class="btn ghost sm" data-gr="open">${icon('u-external')}Открыть запись</button>${
        pin && !R.length ? `<button type="button" class="btn ghost sm" data-gr="unpin">${icon('u-remove')}Убрать с доски</button>` : ''
      }${n ? `<button type="button" class="x" data-gr="ndel" data-tip="Удалить НИП из хроники вместе со связями" aria-label="Удалить ${esc(e.name)}">${icon('delete')}</button>` : ''}</div>\
      <select data-gr="radd" aria-label="Новая связь: с кем">${pickOpts(ref)}</select>\
      <h4 class="gms-h">Связи <small class="muted">${R.length}</small></h4>${
        R.length ? `<ul class="gmr-rels">${R.map(r => relRow(r, ref)).join('')}</ul>` : '<p class="muted small">Связей пока нет.</p>'
      }`;
  }
  function sideRel(id) {
    const r = d.rels.find(x => x.id === id);
    if (!r) return sideNone();
    const t = T(r);
    return HTM`<div class="gmr-sh"><button type="button" class="btn ghost sm" data-gr="unsel">${icon('u-chevron-left')}Все</button><b>Связь</b></div>\
      <p class="gmr-ends"><button type="button" class="lnk" data-gr="pick" data-ref="${esc(r.a)}">${dot((I.em.get(r.a) || {}).kind || 'other')}${esc(nm(r.a))}</button>\
      <span aria-hidden="true">${t[3] ? '→' : '—'}</span><button type="button" class="lnk" data-gr="pick" data-ref="${esc(r.b)}">${dot((I.em.get(r.b) || {}).kind || 'other')}${esc(nm(r.b))}</button></p>\
      <div class="gms-row"><label class="f">Тип<select data-rf="${esc(r.id)}|type">${typeOpts(r.type)}</select></label>\
      <button type="button" class="btn ghost sm" data-gr="swap" data-id="${esc(r.id)}" data-tip="Направление связи наоборот">${icon('u-refresh')}Поменять стороны</button></div>\
      <div class="gms-row"><label class="f">Своя подпись<input data-rf="${esc(r.id)}|label" value="${esc(r.label || '')}" placeholder="${esc(t[1])}"></label>\
      <label class="f">Отношение<select data-rf="${esc(r.id)}|att">${attOpts(r.att)}</select></label>\
      <label class="f">Линия<select data-rf="${esc(r.id)}|style">${STYLE.map(([k, n]) => `<option value="${k}"${(r.style || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>\
      <label class="chk"><input type="checkbox" data-rf="${esc(r.id)}|gm"${r.gm ? ' checked' : ''}><span>Только ведущему</span></label>\
      <p class="muted small" data-gr-why>${whyHidden(r)}</p>\
      <label class="f">Заметка<textarea rows="3" data-rf="${esc(r.id)}|note">${esc(r.note || '')}</textarea></label>\
      <div class="gms-row"><button type="button" class="btn danger sm" data-gr="rdel" data-id="${esc(r.id)}">${icon('delete')}Удалить связь</button></div>`;
  }
  const side = () => $('.gmr-side', box);
  const drawSide = () => {
    const s = side();
    if (!s) return;
    Morph.html(s, I.sel && I.sel.n ? sideNode(I.sel.n) : I.sel && I.sel.r ? sideRel(I.sel.r) : sideNone());
    const a = $('[data-gr="add"]', box);
    if (a) Morph.html(a, addOpts());
    const cv = $('canvas', box);
    if (cv) cv.setAttribute('aria-label', `Доска связей: узлов ${I.nodes.size}, связей ${d.rels.length}. Список и правка — справа.`);
    const lb = $('[data-gr="link"]', box);
    if (lb) lb.setAttribute('aria-pressed', String(I.linkMode));
  };
  const update = () => (draw(), drawSide());
  const select = s => {
    I.sel = s;
    update();
  };

  Morph.html(
    box,
    HTM`<div class="gmr"><div class="frow gmr-bar"><input type="search" data-gr="q" placeholder="Найти на доске" aria-label="Найти на доске">\
      <select data-gr="kf" aria-label="Показать вид">${`<option value="">Все виды</option>${kindOpts(I.kf, Object.keys(KN))}`}</select>\
      <select data-gr="add" aria-label="Поставить на доску">${addOpts()}</select>\
      <button type="button" class="btn sm" data-gr="new" data-tip="НИП хроники: враг, фракция, место или свое; сначала скрыт от игроков">${icon('plus')}Новый</button>\
      <button type="button" class="btn ghost sm" data-gr="link" aria-pressed="false" data-tip="Щелкни два узла по очереди (или Shift и перетащи от одного к другому)">${icon('u-link')}Связать</button>\
      <button type="button" class="btn ghost sm" data-gr="fit">${icon('u-fit')}Вписать</button>\
      <button type="button" class="btn ghost sm" data-gr="lay">${icon('u-refresh')}Разложить</button>\
      <button type="button" class="btn ghost sm" data-gr="chron" data-tip="Та же карта в хронике кампании: раздел «Связи»">${icon('u-chronicle')}Хроника</button></div>\
      <div class="gmr-main"><div class="gmr-cvw"><canvas tabindex="0" role="img" aria-label="Доска связей"></canvas></div>\
      <aside class="gmr-side" aria-label="Узлы и связи"></aside></div></div>`
  );
  const cv = $('canvas', box),
    cvw = $('.gmr-cvw', box);
  I.cv = cv;
  I.g = cv.getContext('2d');
  // полотно по размеру блока; смена размера карточки — только перерисовка, без новой раскладки
  const size = () => {
    const W = Math.max(200, cvw.clientWidth),
      H = Math.max(200, cvw.clientHeight),
      dpr = window.devicePixelRatio || 1;
    if (W === I.W && H === I.H && dpr === I.dpr) return false;
    Object.assign(I, { W, H, dpr });
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    return true;
  };
  size();
  const ro = new ResizeObserver(() => {
    if (!box.isConnected) return (ro.disconnect(), live.delete(I));
    if (!size()) return;
    // окно сузили (телефон) и не видно никого — вписать
    if (out(0)) fit();
    draw();
  });
  ro.observe(cvw);
  I.ro = ro;
  live.add(I);
  // для проверок (gmr1): где узел на экране холста
  if (typeof navigator !== 'undefined' && navigator.webdriver)
    window.__gmrTest = ref => {
      const n = I.nodes.get(ref);
      return n ? [n.x * I.view.s + I.view.x, n.y * I.view.s + I.view.y] : null;
    };

  // ---------- мышь на холсте ----------
  const pt = e => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left - I.view.x) / I.view.s, (e.clientY - r.top - I.view.y) / I.view.s];
  };
  function addRel(a, b) {
    if (a === b) return;
    const r = { id: uid(), a, b, type: 'knows', label: '', note: '', gm: true };
    d.rels.push(r);
    d.gnodes = d.gnodes.filter(x => x !== a && x !== b);
    I.link = null;
    I.rub = null;
    build();
    saveLore();
    select({ r: r.id });
    const f = $(`[data-rf="${r.id}|type"]`, box);
    if (f) f.focus();
  }
  let drag = null;
  cv.onpointerdown = e => {
    if (e.button !== 0) return;
    const [x, y] = pt(e),
      n = hitNode(I, x, y);
    if (n && (e.shiftKey || I.linkMode)) {
      drag = { link: true, from: I.link && I.linkMode && I.link !== n.ref ? I.link : n.ref, at: n.ref };
      I.link = drag.from;
    } else if (n) drag = { n, ox: x - n.x, oy: y - n.y, moved: false };
    else drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: I.view.x, vy: I.view.y, moved: false, x, y };
    cv.setPointerCapture(e.pointerId);
  };
  cv.onpointermove = e => {
    const [x, y] = pt(e);
    if (!drag) {
      cv.style.cursor = hitNode(I, x, y) ? 'pointer' : hitRel(I, x, y) ? 'pointer' : I.linkMode ? 'crosshair' : '';
      if (I.linkMode && I.link) ((I.rub = [x, y]), draw());
      return;
    }
    if (drag.link) {
      I.rub = [x, y];
      return draw();
    }
    if (drag.pan) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 3) drag.moved = true;
      I.view.x = drag.vx + e.clientX - drag.sx;
      I.view.y = drag.vy + e.clientY - drag.sy;
      return draw();
    }
    const nx = x - drag.ox,
      ny = y - drag.oy;
    if (!drag.moved && Math.hypot(nx - drag.n.x, ny - drag.n.y) < 3 / I.view.s) return;
    drag.n.x = nx;
    drag.n.y = ny;
    drag.moved = true;
    draw();
  };
  cv.onpointerup = e => {
    const D = drag;
    drag = null;
    if (!D) return;
    const [x, y] = pt(e);
    if (D.link) {
      const t = hitNode(I, x, y);
      if (t && t.ref !== D.from) return addRel(D.from, t.ref);
      // щелчок без перетаскивания: первый узел выбран, связь — следующим щелчком
      if (I.linkMode) {
        I.link = D.from;
        I.rub = null;
        return select({ n: D.from });
      }
      I.link = null;
      I.rub = null;
      return draw();
    }
    if (D.n) {
      if (D.moved) {
        d.pos[D.n.ref] = { x: Math.round(D.n.x), y: Math.round(D.n.y) };
        return saveLore();
      }
      // повторный щелчок по выбранному снимает выбор
      return select(I.sel && I.sel.n === D.n.ref ? null : { n: D.n.ref });
    }
    if (D.pan) {
      if (D.moved) return saveView();
      const r = hitRel(I, D.x, D.y);
      I.link = null;
      I.rub = null;
      return select(r && !(I.sel && I.sel.r === r.id) ? { r: r.id } : null);
    }
  };
  cv.onpointerleave = () => {
    if (!drag && I.rub) ((I.rub = null), draw());
  };
  cv.ondblclick = e => {
    const n = hitNode(I, ...pt(e));
    if (n) openRec(n.ref);
  };
  cv.onwheel = e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(),
      mx = e.clientX - r.left,
      my = e.clientY - r.top,
      k = e.deltaY < 0 ? 1.1 : 1 / 1.1,
      s = Math.max(0.2, Math.min(3, I.view.s * k)),
      f = s / I.view.s;
    I.view.x = mx - (mx - I.view.x) * f;
    I.view.y = my - (my - I.view.y) * f;
    I.view.s = s;
    draw();
    saveView();
  };
  // хроника могла поменяться в другом окне: перед работой с доской узлы сверяются (без новой раскладки прежних)
  cv.onpointerenter = () => {
    if (!drag) (build(), draw());
  };
  cv.onkeydown = e => {
    if (e.key === 'Escape' && (I.sel || I.link)) {
      e.stopPropagation();
      e.preventDefault();
      I.link = null;
      I.rub = null;
      select(null);
    }
  };

  // ---------- запись узла ----------
  function openRec(ref) {
    const e = I.em.get(ref);
    if (!e) return;
    if (e.src === 'page') return G$.LoreWin && G$.LoreWin.open({ book: e.b.id, id: e.x.id });
    if (e.src === 'pc') return G$.go('char', { charId: e.x.id, tab: 'chron', char: null });
    return G$.go('chron', { chronBook: B.id, chronSec: e.src === 'crew' ? 'crews' : 'cast', chronCur: ref });
  }

  // ---------- кнопки и поля ----------
  box.onclick = async ev => {
    const b = ev.target.closest('[data-gr]');
    if (!b || !box.contains(b)) return;
    const k = b.dataset.gr;
    if (k === 'pick') return select({ n: b.dataset.ref });
    if (k === 'rsel') return select({ r: b.dataset.id });
    if (k === 'unsel') {
      select(null);
      const f = $('.gmr-side [data-gr="pick"]', box);
      return f && f.focus();
    }
    if (k === 'fit') return (fit(), draw());
    if (k === 'link') {
      I.linkMode = !I.linkMode;
      I.link = I.linkMode && I.sel && I.sel.n ? I.sel.n : null;
      I.rub = null;
      b.classList.toggle('on', I.linkMode);
      if (I.linkMode) toast(I.link ? `Щелкни, с кем связать «${nm(I.link)}»` : 'Щелкни два узла по очереди');
      return update();
    }
    if (k === 'chron') {
      I.flush();
      return G$.go('chron', { chronBook: B.id, chronSec: 'rels' });
    }
    if (k === 'lay') {
      if (!I.nodes.size || !(await askOk('Разложить доску заново? Узлы встанут по-новому, свое расположение пропадет.', 'Разложить')))
        return;
      for (const n of I.nodes.values()) {
        delete d.pos[n.ref];
        n.fixed = false;
        n.x = I.W / 2 + (Math.random() - 0.5) * I.W * 0.6;
        n.y = I.H / 2 + (Math.random() - 0.5) * I.H * 0.6;
      }
      const N = [...I.nodes.values()];
      Graph.layout(
        N,
        d.rels.map(r => [I.nodes.get(r.a), I.nodes.get(r.b)]).filter(([a, x]) => a && x),
        Math.max(I.W, 900),
        Math.max(I.H, 560),
        { len: 210, rep: 14000, pad: [NW / 2 + 10, 30] }
      );
      for (const n of N) ((n.fixed = true), (d.pos[n.ref] = { x: Math.round(n.x), y: Math.round(n.y) }));
      saveLore();
      fit();
      return draw();
    }
    if (k === 'new') {
      const kind = NEW_KINDS.includes(I.kf) ? I.kf : 'npc',
        name = ((await askText(`Новый узел: ${KN[kind][0].toLowerCase()}. Имя`, '')) || '').trim();
      if (!name) return;
      const n = { id: uid(), name, role: '', faction: '', status: 'alive', tags: [], bio: '', notes: '', gm: true, looks: [] };
      if (kind !== 'npc') n.nk = kind;
      d.npcs.push(n);
      d.gnodes.push('n:' + n.id);
      build();
      saveLore();
      select({ n: 'n:' + n.id });
      const f = $('[data-gf="nk"]', box);
      return f && f.focus();
    }
    if (k === 'open') return I.sel && I.sel.n && openRec(I.sel.n);
    if (k === 'unpin' && I.sel && I.sel.n) {
      d.gnodes = d.gnodes.filter(x => x !== I.sel.n);
      I.sel = null;
      build();
      saveLore();
      return update();
    }
    if (k === 'ndel' && I.sel && I.sel.n) {
      const ref = I.sel.n,
        R = relsOf(ref);
      if (!(await askOk(`Удалить «${nm(ref)}» из хроники кампании${R.length ? ` вместе со связями (${R.length})` : ''}?`, 'Удалить')))
        return;
      B.chron.npcs = d.npcs = d.npcs.filter(x => 'n:' + x.id !== ref);
      B.chron.rels = d.rels = d.rels.filter(r => r.a !== ref && r.b !== ref);
      B.chron.gnodes = d.gnodes = d.gnodes.filter(x => x !== ref);
      delete d.pos[ref];
      I.sel = null;
      build();
      saveLore();
      return update();
    }
    if (k === 'swap') {
      const r = d.rels.find(x => x.id === b.dataset.id);
      if (r) [r.a, r.b] = [r.b, r.a];
      saveLore();
      return update();
    }
    if (k === 'rdel') {
      const r = d.rels.find(x => x.id === b.dataset.id);
      if (!r) return;
      B.chron.rels = d.rels = d.rels.filter(x => x !== r);
      // концы без других связей остаются на доске
      for (const x of [r.a, r.b]) if (!relsOf(x).length && !d.gnodes.includes(x)) d.gnodes.push(x);
      I.sel = { n: r.a };
      build();
      saveLore();
      update();
      toast('Связь удалена');
    }
  };
  // ввод: данные и холст; панель не перерисовывается, чтобы не сбить курсор
  box.oninput = ev => {
    const t = ev.target;
    if (t.dataset.gr === 'q') {
      I.q = t.value.trim();
      return update();
    }
    if (t.dataset.gf && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.type !== 'checkbox') {
      const e = I.sel && I.sel.n && I.em.get(I.sel.n);
      if (!e || e.src !== 'npc') return;
      e.x[t.dataset.gf] = t.value;
      if (t.dataset.gf === 'name') {
        e.name = t.value || 'Без имени';
        const s = $('[data-gr-name]', box);
        if (s) s.textContent = e.name;
      }
      if (t.dataset.gf === 'role') e.sub = [e.x.role, e.x.faction].filter(Boolean).join(' · ');
      saveLore();
      return draw();
    }
    if (t.dataset.rf && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.type !== 'checkbox') {
      const [id, f] = t.dataset.rf.split('|'),
        r = d.rels.find(x => x.id === id);
      if (!r) return;
      r[f] = t.value;
      saveLore();
      return draw();
    }
  };
  box.onchange = ev => {
    const t = ev.target;
    const g = t.dataset.gr;
    if (g === 'kf') {
      I.kf = KN[t.value] ? t.value : '';
      c.kf = I.kf || undefined;
      if (o.save) o.save();
      return update();
    }
    if (g === 'add' && t.value) {
      const ref = t.value;
      if (!d.gnodes.includes(ref)) d.gnodes.push(ref);
      t.value = '';
      build();
      saveLore();
      return select({ n: ref });
    }
    if (g === 'radd' && t.value && I.sel && I.sel.n) return addRel(I.sel.n, t.value);
    if (t.dataset.gf) {
      const e = I.sel && I.sel.n && I.em.get(I.sel.n);
      if (!e || e.src !== 'npc') return;
      const f = t.dataset.gf;
      if (f === 'gm') e.x.gm = t.checked;
      else if (f === 'nk') {
        if (t.value === 'npc') delete e.x.nk;
        else e.x.nk = t.value;
      } else e.x[f] = t.value;
      build();
      saveLore();
      return update();
    }
    if (t.dataset.rf) {
      const [id, f] = t.dataset.rf.split('|'),
        r = d.rels.find(x => x.id === id);
      if (!r) return;
      if (t.type === 'checkbox') r[f] = t.checked;
      else if (f === 'att') {
        if (t.value === '') delete r.att;
        else r.att = Number(t.value);
      } else if (f === 'style' && !t.value) delete r.style;
      else r[f] = t.value;
      saveLore();
      return update();
    }
  };

  // первая отрисовка: узлы без персонажей игроков, потом — с ними (список персонажей приходит позже)
  build();
  if (!I.view) fit();
  update();
  api
    .charList()
    .then(L => {
      if (!box.isConnected) return;
      I.pcs = L.filter(x => Lore.inCamp(x, B));
      const had = I.nodes.size;
      build();
      if (!c.view && I.nodes.size !== had) fit();
      update();
    })
    .catch(() => {});
  return I;
}

// записать недописанное (закрытие экрана ведущего)
function flush() {
  for (const I of live) I.flush();
}
const GmRels = { mount, flush };
export { GmRels };
