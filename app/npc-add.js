import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { HTM, esc, icon, toast, uid, clone, escLayer } from './util.js';
import { Morph } from './ui-morph.js';
import { Chars, CharKind } from './data-io.js';
import { Lore } from './lore.js';
import { RTables } from './rtables.js';
import { WinFloat } from './win-float.js';
import { need } from './lazy.js';
// Окно «Добавить НИП или тварь» (замечания автора 27.12.2026: «неудобно там вытаскивать тварь на стол», «как и нпц»,
// «в персонажах должна быть кнопка «добавить нпц»», «и там уже выбрать как нип что готов, так и через рандомайзер/таблицу»).
// Одно окно для вкладки «Персонажи» стола, списка персонажей на главной и экрана ведущего:
//   Готовые — листы НИП кампании, бестиарий, заготовки стола, шаблоны конструктора врагов (GURPS, АвПП), листы вне кампании;
//   Случайный — генераторы «НИП» и «Враг» (rgen.js); По таблице — бросок по своей таблице (rtables.js): если выпавшее
//   есть среди готовых, на стол идет готовое, иначе токен с этим именем.
// «На стол» ставит в центр видимой карты, строку можно и перетащить на клетку; закрытый стол открывается сам.
// Игрокам окно недоступно. VTT Workshop © Sardor Isakhodjaev
if (!document.querySelector('link[href="css/npc-add.css"]')) {
  const l = document.createElement('link'),
    look = document.querySelector('link[href="css/ux-look.css"]');
  l.rel = 'stylesheet';
  l.href = 'css/npc-add.css';
  if (look) look.before(l);
  else document.head.appendChild(l);
}
WinFloat.register({ name: 'npcadd', sel: '.npa-win', head: '.qw-h', key: 'npcadd', min: [300, 260] });
const TABS = [
  ['ready', 'Готовые'],
  ['rand', 'Случайный'],
  ['table', 'По таблице'],
];
const st = { tab: 'ready', q: '', camp: '', g: 'npc', tb: '', out: '', name: '', n: 1, hid: false, shut: { tpl: 1, far: 1 } };
let L = [], // готовые: { k, id, name, sub, g }
  done = null, // список персонажей, из которого открыли окно, — перерисовать
  gen = 0;
const W = () => document.querySelector('.npa-win');
const live = () => !!(TS.sc && TS.root && TS.root.isConnected && !TS.player && !TS.netp && G$.Table && G$.Table.kit);
const isPlayer = () => TS.netp || /[?&]player=/.test(location.search) || !!(((G$.Net && G$.Net.status()) || {}).client || {}).on;
const book = () => (st.camp ? Lore.book(st.camp) : null);
const sysNow = () => {
  const B = book();
  return (B && Lore.sysOf(B)) || (live() && TS.sc.csys) || 'gurps4';
};
const sysName = id => ((G$.SYSLIST || []).find(x => x.id === id) || {}).name || id || '';

// ---------- готовые ----------
async function collect() {
  const out = [],
    B = book(),
    chars = (await api.charList().catch(() => [])) || [];
  for (const c of chars) {
    if (CharKind.of(c) !== 'npc' || c.petOf) continue;
    const mine = B ? Lore.inCamp(c, B) : !c.campId && !c.campaign;
    out.push({ k: 'char', id: c.id, name: c.name || 'Без имени', sub: sysName(c.system) + (mine || !c.campaign ? '' : ' · ' + c.campaign), g: mine ? 'char' : 'far', far: !mine }); // prettier-ignore
  }
  if (st.camp) {
    const { Bestiary: Bs } = await need('bestiary');
    Object.assign(Bs.st, { camp: st.camp, mode: 'gm' });
    for (const e of Bs.entries()) out.push({ k: 'bst', id: e.id, npc: e.kind === 'npc', name: e.title, sub: e.kind === 'npc' ? 'НИП' : e.grp || 'Существо', img: e.img, g: 'bst' }); // prettier-ignore
  }
  if (G$.TableStore)
    for (const m of await G$.TableStore.mooksGet(st.camp))
      out.push({
        k: 'mook',
        id: m.id,
        m,
        name: m.name,
        sub: m.tok && m.tok.hp ? `хиты ${m.tok.hp.max}` : '',
        img: (m.tok || {}).img,
        g: 'mook',
      });
  const sys = sysNow();
  if (sys === 'gurps4' || sys === 'avpp') {
    const { FoeMaker: F } = await need('foes');
    for (const t of F.TPL) if (!t.ally) out.push({ k: 'tpl', id: t.id, sys, name: t.name, sub: t.g, g: 'tpl' });
  }
  L = out;
}
const GROUPS = [
  ['char', 'НИП кампании'],
  ['bst', 'Бестиарий'],
  ['mook', 'Заготовки стола'],
  ['tpl', 'Шаблоны существ'],
  ['far', 'Листы вне этой кампании'],
];

// ---------- на стол ----------
async function table() {
  if (live()) return true;
  await G$.go('table', { tableCamp: st.camp });
  for (let i = 0; i < 80 && !live(); i++) await new Promise(r => setTimeout(r, 100));
  if (!live()) return (toast('Стол не открылся: попробуй еще раз с открытого стола', 'bad'), false);
  await new Promise(r => setTimeout(r, 400));
  return true;
}
// токены ставятся сразу скрытыми: иначе игроки успели бы их увидеть
async function put(f) {
  if (!(await table())) return false;
  TS.addHid = st.hid;
  try {
    await f(G$.Table.kit);
    return true;
  } finally {
    TS.addHid = false;
  }
}
const tplFoe = async it => {
  const { FoeMaker: F } = await need('foes'),
    r = await F.buildWith({ sys: it.sys, tpl: it.id, pow: it.pow || 'norm' });
  return { r, tok: F.tokOf(r) };
};
async function placeChar(T, id, at) {
  const here = TS.sc.tokens.find(t => t.charId === id);
  if (!here) return T.multi.dropAdd(id, '', ...(at || T.viewCenter()));
  TS.sel = here;
  if (T.centerOn) T.centerOn(here);
  T.panel();
  T.draw();
  toast(`«${here.name}» уже на этой сцене`);
}
async function place(it, at) {
  const n = Math.max(1, Math.min(20, Math.round(Number(st.n) || 1)));
  return put(async T => {
    if (it.k === 'char') return placeChar(T, it.id, at);
    if (it.k === 'bst') {
      const { Bestiary: B } = await need('bestiary');
      Object.assign(B.st, { camp: TS.store.camp || st.camp, mode: 'gm' });
      for (let i = 0; i < (it.npc ? 1 : n); i++) await B.spawn(it.id, at);
      return;
    }
    if (it.k === 'mook') return T.multi.addMooks(n, at, it.m);
    if (it.k === 'tpl') {
      const { r, tok } = await tplFoe(it);
      return T.multi.addMooks(n, at, { id: 'tpl:' + it.id, name: r.name, tok });
    }
    return T.multi.addMooks(n, at, {
      id: 'name:' + it.name,
      name: it.name,
      tok: { size: 1, side: it.side || 'neutral', ...(it.tok || {}) },
    });
  });
}

// ---------- лист в «Персонажи» ----------
async function keep(c) {
  const B = book();
  delete c.campId;
  delete c.campaign;
  if (B) Object.assign(c, { campId: B.id, campaign: B.name });
  await Chars.save(c, 'npc');
  if (TS.roster && !TS.roster.some(x => x.id === c.id))
    TS.roster.push({ id: c.id, name: c.name, system: c.system, campId: c.campId, campaign: c.campaign });
  if (done) await done();
  toast(`«${c.name}» в списке персонажей${B ? ` кампании «${B.name}»` : ''}`);
  await collect();
  await draw();
  return c;
}
// новый лист НИП: o — { name, sys, data, bio, tags }
async function sheet(o) {
  if (o.camp !== undefined) st.camp = o.camp;
  const sys = o.sys || sysNow(),
    S = await G$.Sys.get(sys),
    E = G$.Sys.eng(S);
  const c = {
    id: uid(),
    system: sys,
    name: o.name || 'НИП',
    npc: true,
    facts: G$.DEFAULT_FACTS(),
    portrait: '',
    theme: 'sea-night',
    data: o.data || (E && E.blank ? E.blank(S) : {}),
    items: [],
    attacks: [],
    texts: G$.DEFAULT_TEXTS(),
    journal: [],
    fields: {},
    token: G$.blankToken ? G$.blankToken() : {},
    ...(o.tags && o.tags.length ? { tags: o.tags } : {}),
  };
  if (o.bio && c.texts[0]) c.texts[0].html = `<p>${esc(o.bio)}</p>`;
  if (E === G$.GURPS4 && c.data && !c.data.phase) c.data.phase = 'play';
  if (G$.ensureTpl) G$.ensureTpl(c, S);
  return keep(c);
}
async function toSheet(it) {
  if (it.k === 'tpl') {
    const { r } = await tplFoe(it);
    return sheet({ name: r.name, sys: it.sys, data: r.d, tags: ['Враг', r.T.tag].filter(Boolean) });
  }
  // лист другой кампании — копией: сам он остается на месте
  const c = clone(await api.charLoad(it.id));
  for (const k of ['netHost', 'netBy', 'netByKey', 'netAccess', 'netMine', 'netRun', 'netDirty', 'rev', 'petIds', 'updated']) delete c[k];
  const B = book(),
    s = B && Lore.sysOf(B);
  if (s && s !== c.system) return toast(`Кампания идет по системе «${sysName(s)}», а лист — «${sysName(c.system)}»`, 'bad');
  c.id = uid();
  c.npc = true;
  return keep(c);
}

// ---------- окно ----------
const row = (it, i) => HTM`<li class="npa-i"${live() && !it.far ? ` draggable="true" data-npad="${i}"` : ''}>\
  <span class="npa-pic">${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : icon(it.k === 'char' || it.npc ? 'u-characters' : 'u-token-npc')}</span>\
  <span class="npa-n"><b>${esc(it.name)}</b><small class="muted">${esc(it.sub || '')}</small></span>\
  <span class="npa-a">${
    it.far
      ? `<button type="button" class="btn ghost sm" data-npa="sheet" data-i="${i}" data-tip="Копия листа в этой кампании, сам лист остается на месте">Взять</button>`
      : `${it.k === 'tpl' ? `<button type="button" class="btn ghost sm" data-npa="sheet" data-i="${i}" data-tip="Полный лист в списке персонажей">Лист</button>` : ''}<button type="button" class="btn ghost sm" data-npa="place" data-i="${i}">На стол</button>`
  }</span></li>`;
function readyHtml() {
  const q = st.q.trim().toLowerCase(),
    hit = L.map((it, i) => [it, i]).filter(([it]) => !q || (it.name + ' ' + it.sub).toLowerCase().includes(q));
  const body = GROUPS.map(([g, n]) => {
    const X = hit.filter(([it]) => it.g === g);
    return X.length
      ? `<details class="npa-g" data-npag="${g}"${q || !st.shut[g] ? ' open' : ''}><summary>${n} <small class="muted">${X.length}</small></summary><ul class="npa-l">${X.map(([it, i]) => row(it, i)).join('')}</ul></details>`
      : '';
  }).join('');
  return HTM`<input type="search" data-npaq="1" value="${esc(st.q)}" placeholder="Найти по имени" aria-label="Найти по имени">${
    body ||
    `<p class="muted">${q ? 'Ничего не нашлось. Попробуй другое слово.' : 'Готовых пока нет: возьми случайного или брось по таблице.'}</p>`
  }`;
}
// выпавшее по таблице: имя — до тире, скобки или точки; есть такое среди готовых — берется готовое
const nameOf = s =>
  String(s || '')
    .split(/\s[—–-]\s|[(.;:,]/)[0]
    .trim()
    .slice(0, 60);
const match = s => {
  const t = String(s || '').toLowerCase();
  return L.filter(it => !it.far && it.name.length > 2 && t.includes(it.name.toLowerCase())).sort(
    (a, b) => b.name.length - a.name.length
  )[0];
};
function tableHtml() {
  const T = RTables.data.tables;
  if (!T.length)
    return `<p class="muted">Своих таблиц пока нет.</p><p><button type="button" class="btn sm" data-npa="tables">${icon('plus')}Создать таблицу</button></p>`;
  if (!T.some(t => t.id === st.tb)) st.tb = T[0].id;
  const m = st.out && match(st.name || st.out);
  return HTM`<div class="frow npa-t"><label class="f">Таблица<select data-npaf="tb">${T.map(t => `<option value="${esc(t.id)}"${t.id === st.tb ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>\
    <button type="button" class="btn" data-npa="roll">${icon('dice')}Бросить</button></div>${
      st.out
        ? HTM`<p class="npa-out" aria-live="polite">${esc(st.out)}</p><label class="f">Имя<input data-npaf="name" value="${esc(st.name)}" maxlength="60"></label>\
          <p class="small muted npa-m">${m ? `Есть готовое: «${esc(m.name)}»${m.sub ? ', ' + esc(m.sub) : ''}. На стол встанет оно.` : 'Среди готовых такого нет: на стол встанет токен с этим именем.'}</p>\
          <div class="row gap wrap"><button type="button" class="btn ghost sm" data-npa="tplace">${icon('u-table')}На стол</button><button type="button" class="btn ghost sm" data-npa="tsheet">${icon('u-characters')}В персонажи</button></div>`
        : ''
    }`;
}
function html() {
  return HTM`<div class="npa-tabs" role="tablist" aria-label="Откуда взять">${TABS.map(
    ([k, n]) =>
      `<button type="button" role="tab" class="btn ghost sm${st.tab === k ? ' on' : ''}" aria-selected="${st.tab === k}" data-npa="tab" data-k="${k}">${n}</button>`
  ).join('')}</div><div class="npa-body">${
    st.tab === 'ready'
      ? readyHtml()
      : st.tab === 'table'
        ? tableHtml()
        : HTM`<div class="npa-tabs" role="group" aria-label="Кого создать">${[
            ['npc', 'НИП'],
            ['foe', 'Враг'],
          ]
            .map(
              ([k, n]) =>
                `<button type="button" class="btn ghost sm${st.g === k ? ' on' : ''}" aria-pressed="${st.g === k}" data-npa="gen" data-k="${k}">${n}</button>`
            )
            .join('')}</div><div class="npa-gen" data-mkeep></div>`
  }</div><div class="npa-f"><label class="npa-c">Сколько<input type="number" min="1" max="20" data-npaf="n" value="${st.n}"></label>\
    <label class="chk small"><input type="checkbox" data-npaf="hid"${st.hid ? ' checked' : ''}><span>Скрыть от игроков</span></label></div>`;
}
async function draw() {
  const w = W();
  if (!w) return;
  const b = w.querySelector('.npa-b');
  Morph.html(b, html());
  const g = b.querySelector('.npa-gen');
  if (g && (g._g !== st.g || !g.firstChild)) {
    g._g = st.g;
    const { RGen } = await need('rgen');
    if (g.isConnected) await RGen.mount(g, { g: st.g, noTabs: true, camp: st.camp });
  }
}
async function onClick(e) {
  const b = e.target.closest('[data-npa]');
  if (!b) return;
  const k = b.dataset.npa,
    it = L[Number(b.dataset.i)];
  try {
    if (k === 'close') return close();
    if (k === 'tab') st.tab = b.dataset.k;
    if (k === 'gen') st.g = b.dataset.k;
    if (k === 'place' && it) return void (await place(it));
    if (k === 'sheet' && it) return void (await toSheet(it));
    if (k === 'tables') return RTables.open();
    if (k === 'roll') {
      const out = await RTables.roll(st.tb, 1, false);
      st.out = (out || []).join('; ');
      st.name = nameOf(st.out);
    }
    if (k === 'tplace') return void (await place(match(st.name || st.out) || { k: 'name', name: st.name || 'НИП' }));
    if (k === 'tsheet') return void (await sheet({ name: st.name, bio: st.out }));
    await draw();
  } catch (err) {
    console.error(err);
    toast('Не получилось: ' + ((err && err.message) || err), 'bad');
  }
}
function onInput(e) {
  const t = e.target,
    f = t.dataset.npaf;
  if (t.dataset.npaq) {
    st.q = t.value;
    return void draw();
  }
  if (!f) return;
  st[f] = t.type === 'checkbox' ? t.checked : t.value;
  if (f === 'tb') st.out = st.name = '';
  if (f === 'tb' || f === 'name') draw();
}
async function open(o = {}) {
  if (isPlayer()) return;
  const my = ++gen;
  await Lore.ensure();
  await RTables.load();
  st.camp = live() ? TS.store.camp || '' : o.camp || '';
  done = o.done || null;
  if (o.tab) st.tab = o.tab;
  await collect();
  if (my !== gen) return;
  let w = W();
  if (!w) {
    w = document.createElement('section');
    w.className = 'qwin npa-win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Добавить НИП или тварь');
    // сбоку от карты: центр, куда встает токен, открыт; на узком экране — нижняя часть
    const sm = innerWidth < 700,
      ww = sm ? innerWidth - 8 : 400,
      top = sm ? Math.round(innerHeight * 0.42) : 110;
    w.style.cssText = `left:${sm ? 4 : 70}px;top:${top}px;width:${ww}px;height:${Math.min(640, innerHeight - top - (sm ? 60 : 16))}px;z-index:74`;
    w.innerHTML = `<header class="qw-h"><b class="qw-nm">${icon('u-token-npc')}Добавить НИП или тварь</b><span class="sp"></span><button type="button" class="x" data-npa="close" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header><div class="qw-b npa-b"></div>`;
    document.body.appendChild(w);
    w.addEventListener('click', onClick);
    w.addEventListener('input', onInput);
    w.addEventListener('dragstart', e => {
      const r = e.target.closest && e.target.closest('[data-npad]');
      if (!r || !e.dataTransfer) return;
      e.dataTransfer.setData('text/vtt-npa', r.dataset.npad);
      e.dataTransfer.effectAllowed = 'copy';
    });
    w.addEventListener(
      'toggle',
      e => {
        const g = e.target.dataset && e.target.dataset.npag;
        if (g && !st.q) st.shut[g] = e.target.open ? 0 : 1;
      },
      true
    );
  }
  await draw();
}
function close() {
  const w = W();
  if (w) w.remove();
  done = null;
}
const over = e =>
  e.dataTransfer && [...e.dataTransfer.types].includes('text/vtt-npa') && e.target.closest && e.target.closest('.tb-cv') && live();
document.addEventListener('dragover', e => over(e) && e.preventDefault(), true);
document.addEventListener(
  'drop',
  e => {
    if (!over(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const it = L[Number(e.dataTransfer.getData('text/vtt-npa'))];
    if (it) place(it, G$.Table.kit.toWorld(e));
  },
  true
);
escLayer(W, close, { map: true });
const NpcAdd = { open, close, sheet, place: (it, o = {}) => (o.camp !== undefined && !live() && (st.camp = o.camp), place(it, o.at)), st };
reg({ NpcAdd: () => NpcAdd });
export { NpcAdd };
