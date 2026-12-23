import { Morph } from './ui-morph.js';
import { G$, reg } from './reg.js';
import { $, esc, toast } from './util.js';
import { Chars } from './data-io.js';
// Вкладки, как в браузере: несколько персонажей и инструментов открыты одновременно.
// Вкладка помнит свое место (экран, персонаж и вкладка листа, книга и страница лора, раздел хроники) и свою историю «назад/вперед».
// Вкладки перетаскиваются по строке и собираются в группы (название, цвет, свернуть), как в Chrome.
// Вынести в отдельное окно: правая кнопка по вкладке или группе → «Открыть в новом окне», или просто вытащить за пределы строки.
// Клавиши: Ctrl+T — новая, Ctrl+W — закрыть, Ctrl+Tab / Ctrl+Shift+Tab и Ctrl+PgDn / Ctrl+PgUp — соседняя, Ctrl+2…8 — по номеру, Ctrl+9 — последняя (Ctrl+1 — «Спутники» персонажа, hotkeys.js).
// Средняя кнопка мыши закрывает вкладку. Вкладки главного окна сохраняются до следующего запуска.
// VTT Workshop © Sardor Isakhodjaev.
const KEY = 'vtt:tabs';
// свои номера вместо uid(): uid берет Math.random, а проверки бросают кубы с заданным зерном — вкладки не должны сдвигать броски
let seq = 0;
const uid = () => 't' + Date.now().toString(36) + (seq++).toString(36);
let A = null, // { state, NAV, navSnap, navTo }
  tabs = [], // { id, snap, title, g?, back, fwd }
  act = null,
  bar = null,
  menu = null,
  own = false; // окно, открытое из вкладки: свои вкладки не сохраняет, чтобы не спорить с главным окном
const cur = () => tabs.find(t => t.id === act);
// место на экране: для лора и хроники берется то, что сейчас открыто внутри них
function snap() {
  const s = A.navSnap();
  if (s.view === 'lore') {
    const w = A.loreWhere();
    s.loreBook = w.book;
    s.lorePage = w.page;
  }
  if (s.view === 'chron') {
    const w = A.chronWhere();
    s.chronBook = w.book;
    s.chronSec = w.sec;
    s.chronCur = w.cur;
  }
  return s;
}
// названия экранов — одни для вкладок и быстрого перехода (jump.js)
export const NAMES = {
  home: 'Home',
  table: 'Стол',
  lore: 'Лор',
  chron: 'Хроника',
  maps: 'Картограф',
  tokens: 'Мастерская токенов',
  mass: 'Массовый бой',
  net: 'Сетевая игра',
  gurps: 'Мастерская GURPS',
  systems: 'Системы и пакеты',
  about: 'Настройки',
  builder: 'Редактор чарников',
};
function titleOf(s) {
  const st = A.state;
  if (s.view === 'char') return (st.char && st.char.id === s.charId && (st.char.name || 'Новый персонаж')) || s.title || 'Персонаж';
  if (s.view === 'lore' && s.loreBook) {
    const b = A.book(s.loreBook),
      p = b && s.lorePage && (b.pages || []).find(x => x.id === s.lorePage);
    return (p && p.title) || (b && b.name) || 'Лор';
  }
  if (s.view === 'chron' && s.chronBook) {
    const b = A.book(s.chronBook);
    return b ? 'Хроника: ' + b.name : 'Хроника';
  }
  return NAMES[s.view] || 'Вкладка';
}
// ---------- группы вкладок (как в Chrome): название, цвет, свернуть; вкладки группы всегда стоят подряд ----------
const GCOL = ['#5fd4e6', '#4a8fe7', '#7ad1ff', '#34b3c8', '#8fa8ff', '#9fb3bf'];
let groups = []; // { id, name, color, fold }
const grp = id => groups.find(g => g.id === id);
// цвет из чужих данных (localStorage, адрес окна) пропускается только из палитры
const okCol = c => (GCOL.includes(c) ? c : GCOL[0]);
// вкладки одной группы — подряд, на месте первой из них; пустые группы исчезают
function normalize() {
  const out = [],
    seen = new Set();
  for (const t of tabs) {
    if (t.g && !grp(t.g)) delete t.g;
    if (!t.g) out.push(t);
    else if (!seen.has(t.g)) {
      seen.add(t.g);
      out.push(...tabs.filter(x => x.g === t.g));
    }
  }
  tabs = out;
  groups = groups.filter(g => seen.has(g.id));
}
function persist() {
  if (own) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ tabs: tabs.map(({ id, snap, title, g }) => ({ id, snap, title, g })), groups, act }));
  } catch (e) {
    /* хранилище недоступно — вкладки просто не запомнятся */
  }
}
function paint() {
  if (!bar || bar.querySelector('.tab-gin')) return;
  normalize();
  // вкладка персонажа называется по его имени: имя подтягивается, когда персонаж загружен (и после переименования)
  const st = A && A.state;
  if (st && st.char)
    for (const t of tabs) if (t.snap && t.snap.view === 'char' && t.snap.charId === st.char.id) t.title = st.char.name || 'Новый персонаж';
  let h = '',
    lastG = null;
  for (const t of tabs) {
    const g = t.g && grp(t.g);
    if (g && g.id !== lastG)
      h += `<button type="button" class="tab-g${g.fold ? ' fold' : ''}" draggable="true" data-tabg="${g.id}" style="--g:${g.color}" data-tip="«${esc(g.name || 'Группа')}». ${g.fold ? 'Развернуть' : 'Свернуть'} группу. Двойной щелчок — переименовать">${esc(g.name || 'Группа')}${
        g.fold ? ` <small>${tabs.filter(x => x.g === g.id).length}</small>` : ''
      }</button>`;
    lastG = g ? g.id : null;
    if (g && g.fold && t.id !== act) continue;
    h += `<div class="tab${t.id === act ? ' on' : ''}${g ? ' in-g' : ''}" draggable="true" data-tabid="${t.id}" data-tip="${esc(t.title)}"${
      g ? ` style="--g:${g.color}"` : ''
    }><button type="button" class="tab-b" data-tabgo="${t.id}">${esc(t.title)}</button>\
<button type="button" class="tab-x" data-tabx="${t.id}" data-tip="Закрыть вкладку (Ctrl+W)" aria-label="Закрыть вкладку">✕</button></div>`;
  }
  h += '<button type="button" class="tab-add" data-tabnew="1" data-tip="Новая вкладка (Ctrl+T)" aria-label="Новая вкладка">+</button>';
  // те же вкладки — строка не переписывается (не мигает при каждой перерисовке листа)
  if (bar._h === h && bar.childNodes.length) return;
  bar._h = h;
  // сверкой: вкладки, которые остались, не пересоздаются (не мигают при каждом переходе)
  Morph.html(bar, h);
  reportRect();
  // активная вкладка всегда видна: строка прокручивается к ней
  const on = bar.querySelector('.tab.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// записать текущее место в активную вкладку (зовется после каждого перехода)
function sync() {
  if (!A) return;
  const t = cur();
  if (!t) return;
  t.snap = snap();
  t.title = titleOf(t.snap);
  paint();
  persist();
}
// переключения идут по очереди: зажатый Ctrl+Tab не запускает два перехода сразу
let queue = Promise.resolve();
function show(id) {
  return (queue = queue.then(() => showNow(id)).catch(() => {}));
}
async function showNow(id) {
  const t = tabs.find(x => x.id === id);
  if (!t) return;
  // та же вкладка: перечитывать экран незачем
  if (id === act && A.state.view === (t.snap || {}).view) return paint();
  const was = cur();
  if (was && was.id !== id) {
    was.snap = snap();
    was.back = A.NAV.back.slice();
    was.fwd = A.NAV.fwd.slice();
  }
  act = id;
  A.NAV.back.length = 0;
  A.NAV.back.push(...(t.back || []));
  A.NAV.fwd.length = 0;
  A.NAV.fwd.push(...(t.fwd || []));
  paint();
  // место записывает sync() в конце go()
  await A.navTo(t.snap);
}
// Ctrl+Shift+щелчок и Ctrl+Enter — «открыть и перейти»: действие, которое сразу следом открывает вкладку, не остается в фоне
const lastGo = { t: 0, go: false };
document.addEventListener('click', e => ((lastGo.t = Date.now()), (lastGo.go = !!(e.ctrlKey && e.shiftKey))), true);
document.addEventListener('keydown', e => e.key === 'Enter' && ((lastGo.t = Date.now()), (lastGo.go = !!e.ctrlKey)), true);
// два места — один и тот же экран (персонаж, страница лора, хроника)
const same = (a, b) =>
  !!a &&
  !!b &&
  a.view === b.view &&
  (a.charId || '') === (b.charId || '') &&
  (a.loreBook || '') === (b.loreBook || '') &&
  (a.lorePage || '') === (b.lorePage || '') &&
  (a.chronBook || '') === (b.chronBook || '') &&
  (a.mapId || '') === (b.mapId || '');
// сообщение с кнопкой «Перейти»: вкладка открыта в фоне, текущий экран на месте
function toastGo(msg, id) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg + ' ';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-undo';
  b.dataset.tabgoto = id;
  b.textContent = 'Перейти';
  b.onclick = () => {
    t.className = 'toast';
    show(id);
  };
  t.appendChild(b);
  t.className = 'toast show has-undo';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = 'toast'), 7000);
}
// вкладка, открытая приложением (не самим пользователем на панели): появляется рядом с текущей и НЕ перехватывает экран; ev с Ctrl+Shift
// или o.go открывает и переходит. Вкладка того же экрана не дублируется. Без панели вкладок (окно игроков) — отдельное окно.
async function openBg(s = { view: 'home' }, o = {}) {
  if (!A || !bar) return api.winOpen(s);
  const ev = o.ev || null,
    go = !!o.go || !!(ev && ev.ctrlKey && ev.shiftKey) || (lastGo.go && Date.now() - lastGo.t < 700),
    here = cur(),
    lone = tabs.length === 1 && here && (A.state.view === 'home' || !A.state.view),
    ex = tabs.find(t => same(t.snap, s) || (t.id === act && same(snap(), s)));
  if (ex) {
    if (go) return show(ex.id);
    return toastGo('Уже открыто во вкладке «' + ex.title + '»', ex.id);
  }
  // вкладка персонажа называется по его имени (персонаж фоном не загружается: имя берется с диска)
  if (s.view === 'char' && s.charId && !(A.state.char && A.state.char.id === s.charId)) {
    try {
      const c = await api.charLoad(s.charId);
      if (c && c.name) o = { ...o, title: c.name };
    } catch (e) {
      /* без имени вкладка называется по месту */
    }
  }
  // сдвиг вкладок: рядом с текущей (и в ее группе)
  const at = here ? tabs.indexOf(here) + 1 : tabs.length,
    g = here && here.g,
    q = { id: uid(), snap: s, title: o.title || titleOf(s), back: [], fwd: [], ...(g ? { g } : {}) };
  tabs.splice(at, 0, q);
  if (go || lone || (G$.Qol && G$.Qol.get('bgTabs') === false)) return show(q.id);
  paint();
  persist();
  toastGo('Открыто во вкладке «' + q.title + '»', q.id);
  return q.id;
}
// окно, вернувшееся на панель: все его вкладки встают рядом с текущей, первая (активная в том окне) открывается
async function dockIn(list) {
  if (!Array.isArray(list) || !list.length || !bar) return;
  let first = null;
  for (const it of list) {
    const s = it && (it.snap || it);
    if (!s || !s.view) continue;
    const id = await openBg(s, { title: it.title, go: false });
    if (!first && typeof id === 'string') first = id;
  }
  const act0 = list.findIndex(x => x && x.active);
  const target = tabs.find(t => same(t.snap, (list[act0 >= 0 ? act0 : 0] || {}).snap || list[0]));
  const id = (target && target.id) || first;
  if (id) await show(id);
}
// чем занята панель: окно, перетаскиваемое над ней, подсвечивает ее (оболочка присылает tabs:hot)
function reportRect() {
  if (!bar || !api.tabsRect) return;
  const r = bar.getBoundingClientRect();
  api.tabsRect({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
}
// новая вкладка; рядом с вкладкой из группы она попадает в ту же группу
function open(s = { view: 'home' }, at = tabs.length, g = null) {
  const t = { id: uid(), snap: s, title: titleOf(s), back: [], fwd: [], ...(g ? { g } : {}) };
  tabs.splice(at, 0, t);
  return show(t.id);
}
// вкладка → плавающее окно поверх приложения (WinDock): вкладка закрывается, ее место занимает окно
async function floatTab(id, at) {
  const t = tabs.find(z => z.id === id);
  if (!t || !G$.WinDock) return;
  const s = id === act ? snap() : t.snap;
  if (!G$.WinDock.canUndock(s)) return;
  if (tabs.length === 1) {
    // единственная вкладка: окно открывается, а вкладка уходит к списку персонажей
    await G$.WinDock.undock(s, at);
    return close(id);
  }
  await close(id);
  await G$.WinDock.undock(s, at);
}
function close(id = act) {
  const i = tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  if (tabs.length === 1) {
    // последняя вкладка не закрывается, а возвращается к списку персонажей
    tabs[0].back = [];
    tabs[0].fwd = [];
    tabs[0].snap = { view: 'home' };
    act = null;
    return show(tabs[0].id);
  }
  tabs.splice(i, 1);
  if (id === act) return show(tabs[Math.min(i, tabs.length - 1)].id);
  paint();
  persist();
}
// все несохраненное (лист, стол, лор, звук и др.) пишется до того, как новое окно прочитает данные с диска.
// Выносится активная вкладка — правка листа завершается с сохранением, как при переходе
async function flush(id = act) {
  if (G$.flushAll) await G$.flushAll({ final: id === act });
  else if (A.state.view === 'char' && A.state.char) await Chars.save(A.state.char);
  const t = cur();
  if (t) t.snap = snap();
}
// записать место активной вкладки и все вкладки (перед закрытием окна)
function keep() {
  if (!A || !bar) return;
  const t = cur();
  if (t) t.snap = snap();
  persist();
}
// вынести вкладку в отдельное окно; из окна она уходит, если там остаются другие
async function detach(id = act, pos = null) {
  const t = tabs.find(x => x.id === id);
  if (!t) return;
  await flush(id);
  await api.winOpen({ ...t.snap, title: t.title }, pos);
  close(id);
  if (tabs.length === 1 && tabs[0].id === id) toast('Вкладка открыта в новом окне');
}
// вынести всю группу: новое окно открывается с теми же вкладками и той же группой
async function detachGroup(gid, pos = null) {
  const g = grp(gid),
    L = tabs.filter(t => t.g === gid);
  if (!g || !L.length) return;
  await flush(L.some(t => t.id === act) ? act : null);
  await api.winOpen({ multi: L.map(t => ({ ...t.snap, title: t.title })), group: { name: g.name, color: g.color } }, pos);
  if (L.length === tabs.length) return toast('Группа открыта в новом окне');
  const wasAct = L.some(t => t.id === act),
    i = tabs.findIndex(t => t.g === gid);
  tabs = tabs.filter(t => t.g !== gid);
  groups = groups.filter(x => x.id !== gid);
  if (wasAct) return show(tabs[Math.min(i, tabs.length - 1)].id);
  paint();
  persist();
}
function step(d) {
  // свернутые группы при переключении пропускаются (кроме активной вкладки)
  const vis = tabs.filter(t => t.id === act || !(t.g && grp(t.g) && grp(t.g).fold)),
    i = vis.findIndex(t => t.id === act);
  if (vis.length > 1) show(vis[(i + d + vis.length) % vis.length].id);
}
function newGroup(ids) {
  const g = { id: uid(), name: 'Группа ' + (groups.length + 1), color: GCOL[groups.length % GCOL.length], fold: false };
  groups.push(g);
  for (const t of tabs) if (ids.includes(t.id)) t.g = g.id;
  paint();
  persist();
  rename(g.id);
  return g;
}
// название группы правится прямо на ее ярлыке
function rename(gid) {
  const el = bar.querySelector(`[data-tabg="${gid}"]`),
    g = grp(gid);
  if (!el || !g) return;
  const inp = document.createElement('input');
  inp.className = 'tab-gin';
  inp.value = g.name;
  inp.setAttribute('aria-label', 'Название группы');
  inp.style.setProperty('--g', g.color);
  el.replaceWith(inp);
  inp.focus();
  inp.select();
  const done = keep => {
    if (keep) g.name = inp.value.trim() || g.name;
    inp.onblur = null;
    // поле убирается до перерисовки: пока оно в строке, paint() ее не трогает
    inp.remove();
    paint();
    persist();
  };
  inp.onkeydown = e => {
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') {
      e.stopPropagation();
      done(false);
    }
  };
  inp.onblur = () => done(true);
}
function popMenu(items, x, y, onPick) {
  if (menu) menu.remove();
  menu = document.createElement('div');
  menu.className = 'tab-menu';
  menu.setAttribute('role', 'menu');
  menu.morphHTML = items
    .map(([k, n]) =>
      k === '-'
        ? '<hr>'
        : k === 'colors'
          ? `<div class="tab-cols">${GCOL.map(c => `<button type="button" data-tabm="col|${c}" style="--g:${c}" aria-label="Цвет группы"></button>`).join('')}</div>`
          : `<button type="button" role="menuitem" data-tabm="${esc(k)}">${esc(n)}</button>`
    )
    .join('');
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  menu.onclick = e => {
    const b = e.target.closest('[data-tabm]');
    if (!b) return;
    menu.remove();
    menu = null;
    onPick(b.dataset.tabm);
  };
}
// переставить вкладку t на место at (индекс в массиве без нее)
function moveTo(t, at) {
  tabs.splice(tabs.indexOf(t), 1);
  tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, t);
}
function tabMenu(id, x, y) {
  const t = tabs.find(z => z.id === id);
  if (!t) return;
  popMenu(
    [
      ['new', 'Новая вкладка рядом'],
      ['dup', 'Дублировать'],
      ['win', 'Открыть в новом окне'],
      ...(G$.WinDock && G$.WinDock.canUndock(t.snap) ? [['float', 'В окно поверх приложения']] : []),
      ['-'],
      ['gnew', 'Добавить в новую группу'],
      ...groups.filter(g => g.id !== t.g).map(g => ['gto|' + g.id, 'В группу «' + g.name + '»']),
      ...(t.g ? [['gout', 'Убрать из группы']] : []),
      ['-'],
      ['close', 'Закрыть'],
      ['others', 'Закрыть остальные'],
      ['right', 'Закрыть вкладки справа'],
    ],
    x,
    y,
    k => {
      const i = tabs.indexOf(t);
      if (k === 'new') return open({ view: 'home' }, i + 1, t.g);
      if (k === 'dup') return open(id === act ? snap() : { ...t.snap }, i + 1, t.g);
      if (k === 'win') return detach(id);
      if (k === 'float') return floatTab(id);
      if (k === 'gnew') {
        // в новую группу: вкладка встает отдельно, если была в другой группе
        if (t.g) {
          const L = tabs.filter(z => z.g === t.g);
          moveTo(t, tabs.indexOf(L[L.length - 1]));
        }
        return newGroup([id]);
      }
      if (k.startsWith('gto|')) {
        const gid = k.slice(4),
          L = tabs.filter(z => z.g === gid);
        t.g = gid;
        moveTo(t, tabs.indexOf(L[L.length - 1]) + (tabs.indexOf(L[L.length - 1]) < i ? 1 : 0));
        paint();
        return persist();
      }
      if (k === 'gout') {
        // вкладка встает сразу за своей группой
        const L = tabs.filter(z => z.g === t.g);
        delete t.g;
        moveTo(t, tabs.indexOf(L[L.length - 1]));
        paint();
        return persist();
      }
      if (k === 'close') return close(id);
      if (k === 'others' || k === 'right') {
        tabs = k === 'others' ? [t] : tabs.slice(0, i + 1);
        persist();
        return show(tabs.some(z => z.id === act) ? act : id).then(() => {
          paint();
          persist();
        });
      }
    }
  );
}
function groupMenu(gid, x, y) {
  const g = grp(gid);
  if (!g) return;
  popMenu(
    [
      ['ren', 'Переименовать'],
      ['colors'],
      ['fold', g.fold ? 'Развернуть' : 'Свернуть'],
      ['add', 'Новая вкладка в группе'],
      ['-'],
      ['win', 'Открыть группу в новом окне'],
      ['ungroup', 'Разгруппировать'],
      ['close', 'Закрыть группу'],
    ],
    x,
    y,
    k => {
      if (k === 'ren') return rename(gid);
      if (k.startsWith('col|')) g.color = k.slice(4);
      if (k === 'fold') g.fold = !g.fold;
      if (k === 'add') {
        const L = tabs.filter(t => t.g === gid);
        g.fold = false;
        return open({ view: 'home' }, tabs.indexOf(L[L.length - 1]) + 1, gid);
      }
      if (k === 'win') return detachGroup(gid);
      if (k === 'ungroup') {
        tabs.forEach(t => t.g === gid && delete t.g);
        groups = groups.filter(z => z.id !== gid);
      }
      if (k === 'close') {
        const rest = tabs.filter(t => t.g !== gid),
          wasAct = cur() && cur().g === gid;
        groups = groups.filter(z => z.id !== gid);
        if (!rest.length) {
          // закрыть все — остается одна вкладка со списком персонажей
          tabs = [tabs[0]];
          delete tabs[0].g;
          return close(tabs[0].id);
        }
        const from = tabs.findIndex(t => t.g === gid);
        tabs = rest;
        if (wasAct) return show(tabs[Math.min(from, tabs.length - 1)].id);
      }
      paint();
      persist();
    }
  );
}
function bind() {
  bar.addEventListener('click', e => {
    const x = e.target.closest('[data-tabx]');
    if (x) return close(x.dataset.tabx);
    const go = e.target.closest('[data-tabgo]');
    if (go) return show(go.dataset.tabgo);
    const gc = e.target.closest('[data-tabg]');
    if (gc) {
      const g = grp(gc.dataset.tabg);
      if (g) g.fold = !g.fold;
      paint();
      return persist();
    }
    if (e.target.closest('[data-tabnew]')) return open();
  });
  bar.addEventListener('dblclick', e => {
    const gc = e.target.closest('[data-tabg]');
    if (gc) return rename(gc.dataset.tabg);
    // двойной щелчок по пустому месту строки — новая вкладка
    if (e.target === bar) open();
  });
  // средняя кнопка закрывает
  // (auxclick приходит не везде: у перетаскиваемой вкладки Chromium его не шлет — нажатие и отпускание на одной вкладке)
  let midDown = null;
  bar.addEventListener('mousedown', e => {
    if (e.button !== 1) return;
    const t = e.target.closest('[data-tabid]');
    midDown = t ? t.dataset.tabid : null;
    // без автопрокрутки средней кнопкой
    if (t) e.preventDefault();
  });
  bar.addEventListener('mouseup', e => {
    if (e.button !== 1) return;
    const t = e.target.closest('[data-tabid]'),
      id = t && t.dataset.tabid === midDown ? midDown : null;
    midDown = null;
    if (id) {
      e.preventDefault();
      close(id);
    }
  });
  bar.addEventListener('contextmenu', e => {
    const t = e.target.closest('[data-tabid]'),
      g = e.target.closest('[data-tabg]');
    if (!t && !g) return;
    e.preventDefault();
    if (t) tabMenu(t.dataset.tabid, e.clientX, e.clientY);
    else groupMenu(g.dataset.tabg, e.clientX, e.clientY);
  });
  // перетаскивание вкладки или группы по строке. Вкладка, отпущенная между вкладками группы или на ярлык группы, входит в нее;
  // вытащенная к краю группы — выходит. За пределы строки или окна — в новое окно.
  let drag = null, // { tab } | { group }
    dropped = false,
    orig = null; // порядок и группы до перетаскивания: отмена (Esc) их возвращает
  bar.addEventListener('dragstart', e => {
    const t = e.target.closest('[data-tabid]'),
      g = e.target.closest('[data-tabg]');
    if (!t && !g) return;
    drag = t ? { tab: t.dataset.tabid } : { group: g.dataset.tabg };
    dropped = false;
    orig = { tabs: tabs.slice(), g: tabs.map(x => x.g) };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/vtt-tab', t ? t.dataset.tabid : g.dataset.tabg);
  });
  bar.addEventListener('dragover', e => {
    if (!drag) return;
    e.preventDefault();
    const over = e.target.closest('[data-tabid]'),
      overG = e.target.closest('[data-tabg]'),
      before = tabs.slice(),
      gBefore = tabs.map(t => t.g);
    if (drag.tab) {
      const m = tabs.find(t => t.id === drag.tab);
      if (!m) return;
      if (overG) {
        // на ярлык группы — первой вкладкой этой группы
        m.g = overG.dataset.tabg;
        const at = tabs.filter(t => t !== m).findIndex(t => t.g === m.g);
        // группа из одной этой вкладки: двигать некуда
        if (at >= 0) moveTo(m, at);
      } else if (over && over.dataset.tabid !== drag.tab) {
        const o = tabs.find(t => t.id === over.dataset.tabid),
          r = over.getBoundingClientRect(),
          after = e.clientX > r.left + r.width / 2;
        moveTo(m, tabs.filter(t => t !== m).indexOf(o) + (after ? 1 : 0));
        // группа по соседям: между двумя вкладками одной группы — в ней; у края своей группы — остается в ней;
        // среди обычных вкладок — выходит из группы
        const i = tabs.indexOf(m),
          L = tabs[i - 1],
          R = tabs[i + 1];
        if (L && R && L.g && L.g === R.g) m.g = L.g;
        else if (!(m.g && ((L && L.g === m.g) || (R && R.g === m.g)))) delete m.g;
      } else return;
    } else if (drag.group && over) {
      const o = tabs.find(t => t.id === over.dataset.tabid);
      if (!o || o.g === drag.group) return;
      const L = tabs.filter(t => t.g === drag.group),
        rest = tabs.filter(t => t.g !== drag.group),
        r = over.getBoundingClientRect(),
        after = e.clientX > r.left + r.width / 2;
      // группу нельзя вставить внутрь чужой группы: встает перед ней или после нее
      let at = rest.indexOf(o) + (after ? 1 : 0);
      if (o.g) {
        const og = rest.filter(t => t.g === o.g);
        at = after ? rest.indexOf(og[og.length - 1]) + 1 : rest.indexOf(og[0]);
      }
      rest.splice(at, 0, ...L);
      tabs = rest;
    } else return;
    if (before.some((t, k) => t !== tabs[k]) || before.some((t, k) => t.g !== gBefore[k])) paint();
  });
  bar.addEventListener('drop', e => {
    if (!drag) return;
    e.preventDefault();
    dropped = true;
    paint();
    persist();
  });
  bar.addEventListener('dragend', e => {
    const d = drag,
      o = orig;
    drag = null;
    orig = null;
    if (dropped || !d) return;
    // перетаскивание не закончилось сбросом на строку (Esc или отпущено мимо): порядок и группы — как были
    const undo = () => {
      if (!o) return;
      tabs = o.tabs.filter(t => tabs.includes(t));
      tabs.forEach(t => {
        const k = o.tabs.indexOf(t);
        if (o.g[k]) t.g = o.g[k];
        else delete t.g;
      });
    };
    const br = bar.getBoundingClientRect(),
      outWin = e.screenX < screenX || e.screenX > screenX + outerWidth || e.screenY < screenY || e.screenY > screenY + outerHeight,
      farFromBar = e.clientY > br.bottom + 60 || e.clientY < br.top - 40,
      pos = { x: Math.max(0, e.screenX - 120), y: Math.max(0, e.screenY - 20) };
    // отпустили за пределами строки вкладок (координаты 0,0 бывают, когда окно потеряло мышь — тоже считаем «снаружи»)
    // вкладку с местом, для которого есть плавающее окно (лист персонажа и др.), опустили в само приложение — окно поверх, а не новое окно ОС
    if (d.tab && !outWin && farFromBar && e.clientY > br.bottom && !(e.screenX === 0 && e.screenY === 0)) {
      const t = tabs.find(z => z.id === d.tab);
      if (t && G$.WinDock && G$.WinDock.canUndock(t.snap)) {
        undo();
        return floatTab(d.tab, { x: Math.max(8, e.clientX - 120), y: Math.max(48, e.clientY - 20) });
      }
    }
    if (outWin || farFromBar || (e.screenX === 0 && e.screenY === 0)) {
      undo();
      return d.tab ? detach(d.tab, pos) : detachGroup(d.group, pos);
    }
    if (e.dataTransfer && e.dataTransfer.dropEffect === 'none') undo();
    paint();
    persist();
  });
  document.addEventListener('pointerdown', e => {
    if (menu && !menu.contains(e.target)) {
      menu.remove();
      menu = null;
    }
  });
  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && menu) {
        e.stopImmediatePropagation();
        menu.remove();
        menu = null;
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      if (e.code === 'KeyT' && !e.shiftKey) {
        e.preventDefault();
        const t = cur();
        return open({ view: 'home' }, tabs.indexOf(t) + 1, t && t.g);
      }
      if (e.key === 'Tab' || e.code === 'PageDown' || e.code === 'PageUp') {
        e.preventDefault();
        return step(e.code === 'PageUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1);
      }
      // Ctrl+1 — раздел «Спутники» открытого персонажа (hotkeys.js, решение автора 15.12.2026); вкладки — Ctrl+2…8 и Ctrl+9
      const n = /^Digit([2-9])$/.exec(e.code);
      if (n) {
        e.preventDefault();
        const k = Number(n[1]),
          t = k === 9 ? tabs[tabs.length - 1] : tabs[k - 1];
        if (t) show(t.id);
      }
    },
    true
  );
  // Ctrl+W в приложении присылает оболочка (в браузере его перехватить нельзя)
  if (api.onAppKey) api.onAppKey(k => k === 'closeTab' && close());
  addEventListener('beforeunload', () => {
    keep();
    // и отложенные сохранения — то, что успеет уйти. После восстановления из копии (home.js ставит vtt:afterReload)
    // не пишется ничего: старые данные в памяти затерли бы восстановленные
    let restored = false;
    try {
      restored = !!sessionStorage.getItem('vtt:afterReload');
    } catch (e) {
      /* хранилище недоступно */
    }
    if (!restored && G$.flushAll) void G$.flushAll({ final: true });
  });
}
// a: { state, NAV, navSnap, navTo, loreWhere, chronWhere, book }
async function initTabs(a) {
  A = a;
  const q = new URLSearchParams(location.search);
  if (q.get('player')) return;
  bar = document.createElement('nav');
  bar.className = 'tabs';
  bar.id = 'tabs';
  bar.setAttribute('aria-label', 'Вкладки');
  $('.top').appendChild(bar);
  bind();
  addEventListener('resize', reportRect);
  // оболочка: окно приложения перетаскивают над панелью (подсветка) и отпускают на ней (вкладки окна приходят сюда)
  if (api.onTabsHot)
    api.onTabsHot(on =>
      G$.WinDock && G$.WinDock.hot ? G$.WinDock.hot(on, 'Отпусти — окно вернется вкладкой') : bar.classList.toggle('wd-hot', !!on)
    );
  if (api.onTabsDock) api.onTabsDock(list => dockIn(list));
  // оболочка просит вкладки этого окна (чтобы унести их в главное окно)
  if (api.onTabsCollect)
    api.onTabsCollect(() => {
      keep();
      return tabs.map(t => ({ snap: t.id === act ? snap() : t.snap, title: t.title, active: t.id === act }));
    });
  // окно, вынесенное из другого: одна вкладка или целая группа
  if (q.get('tab')) {
    own = true;
    let start = null;
    try {
      start = JSON.parse(q.get('tab'));
    } catch (e) {
      start = null;
    }
    const L = start && Array.isArray(start.multi) ? start.multi : [start || { view: 'home' }];
    let gid = null;
    if (start && start.group) {
      gid = uid();
      groups = [{ id: gid, name: String(start.group.name || 'Группа'), color: okCol(start.group.color), fold: false }];
    }
    tabs = L.map(s => ({ id: uid(), snap: s, title: titleOf(s), back: [], fwd: [], ...(gid ? { g: gid } : {}) }));
    act = tabs[0].id;
    paint();
    await A.navTo(tabs[0].snap);
    return sync();
  }
  try {
    const sv = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (sv && Array.isArray(sv.tabs) && sv.tabs.length) {
      // прежние вкладки хранили весь объект системы (мегабайты): остается только ее номер
      tabs = sv.tabs.map(t => ({
        ...t,
        snap: t.snap && t.snap.sys && typeof t.snap.sys === 'object' ? { ...t.snap, sys: t.snap.sys.id || null } : t.snap,
        back: [],
        fwd: [],
      }));
      groups = (Array.isArray(sv.groups) ? sv.groups : []).map(g => ({ ...g, color: okCol(g.color) }));
      act = tabs.some(t => t.id === sv.act) ? sv.act : tabs[0].id;
    }
  } catch (e) {
    tabs = [];
  }
  if (!tabs.length) {
    tabs = [{ id: uid(), snap: A.navSnap(), title: 'Home', back: [], fwd: [] }];
    act = tabs[0].id;
  }
  paint();
  const t = cur();
  if (t && t.snap && t.snap.view && t.snap.view !== A.state.view) await A.navTo(t.snap);
  sync();
}
export const Tabs = {
  initTabs,
  paint,
  rect: reportRect,
  sync,
  keep,
  open,
  openBg,
  dockIn,
  close,
  detach,
  detachGroup,
  show,
  newGroup,
  // где сейчас открыто окно (с уточнением для лора и хроники)
  here: () => (A && bar ? snap() : null),
  list: () => tabs,
  groups: () => groups,
  active: () => act,
};
reg({ Tabs: () => Tabs });
