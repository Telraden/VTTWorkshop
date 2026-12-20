import { G$, reg } from './reg.js';
import { Flags } from './ui-flags.js'; // классы-флаги вместо :has() в стилях
import {
  HTM,
  $,
  $$,
  Dice,
  sheetThemeMenu,
  applyFont,
  cleanChar,
  extLoad,
  extForeign,
  clone,
  esc,
  h,
  icon,
  setBg,
  setTheme,
  syncMark,
  toast,
  toastAct,
  uid,
  askOk,
} from './util.js';
import { Icons } from './icons.js';
import { Morph } from './ui-morph.js';
import { Tpl } from './sheet-layout.js';
import { Sheet } from './sheet.js';
import { headFoldWatch, headFoldOpen, foldSync } from './sheet-head-fold.js'; // сжатие шапки листа при прокрутке (телефон)
import './engine-gurps.js';
import { charOwn } from './table-state.js';
import { Sys } from './systems.js';
import { Rules } from './rules.js';
import { Quick } from './quick.js';
import { Lore } from './lore.js';
// звук и случайные таблицы — при запуске: их зовут сеть, стол и команды чата (экран ведущего, где они собраны, — ленивый)
import './sound.js';
import './rtables.js';
import { Net } from './net.js';
import { about, helpHTML, hotkeysHTML } from './settings.js';
import { initUi } from './ui-common.js';
import { initSide } from './side-panel.js';
import { home } from './home.js';
import './jump.js';
import './keys.js';
import { Tabs } from './tabs.js';
import { Chars } from './data-io.js';
import { SysUi, gurpsy, sheetNew, sheetView } from './sys-ui.js';
import './ui-tip.js';
import './prep.js';
import './table-copy.js';
import './hotkeys.js';
import './win-float-adapters.js';
import { Pets } from './pets.js';
import { need, needIn, needSheet, lazyInit } from './lazy.js'; // редкие функции и большие экраны (стол) — при первом вызове
import './pets-add.js';
// Вид интерфейса: плотность, скрытые вкладки персонажа, скрытые вкладки листа и свернутые блоки (по персонажам). Хранится в kv «ui-view»,
// файл персонажа не меняется.
const UI = { dense: true, hideTabs: [], sheetTabs: {}, fold: {}, pins: {}, cid: null };
G$.UI = UI;
const uiSave = () =>
  api.kvSet('ui-view', { dense: UI.dense, hideTabs: UI.hideTabs, sheetTabs: UI.sheetTabs, fold: UI.fold, pins: UI.pins });
G$.uiSave = uiSave;
const uiApply = () => document.body.classList.toggle('dense', !!UI.dense);
const uiFlip = (map, key, id) => {
  const l = (map[key] = map[key] || []),
    i = l.indexOf(id);
  if (i < 0) l.push(id);
  else l.splice(i, 1);
  if (!l.length) delete map[key];
  uiSave();
};
// свои имена для обратных ссылок из модулей, подключенных раньше
reg(
  {
    APP: () => APP,
    homeBtn: () => homeBtn,
    calKeyOf: () => calKeyOf,
    ENGINES: () => ENGINES,
    SH: () => SH,
    blankToken: () => blankToken,
    DEFAULT_FACTS: () => DEFAULT_FACTS,
    DEFAULT_TEXTS: () => DEFAULT_TEXTS,
    state: () => state,
    saveT: () => saveT,
    crumbs: () => crumbs,
    topAct: () => topAct,
    go: () => go,
    render: () => render,
    saved: () => saved,
    snapJ: () => snapJ,
    snap: () => snap,
    undoChar: () => undoChar,
    sysTpl: () => sysTpl,
    tplCopy: () => tplCopy,
    defaultTpl: () => defaultTpl,
    ensureTpl: () => ensureTpl,
    library: () => library,
    factsEditor: () => factsEditor,
    bindFacts: () => bindFacts,
    homeState: () => homeState,
    home: () => home,
    newChar: () => newChar,
    TABS: () => TABS,
    charView: () => charView,
    layoutTab: () => layoutTab,
    exportTab: () => exportTab,
    blankChar: () => blankChar,
    openBuilder: () => openBuilder,
    builder: () => builder,
    sheetPdf: () => sheetPdf,
    printSheet: () => printSheet,
    about: () => about,
    hotkeysHTML: () => hotkeysHTML,
    systems: () => systems,
    flushAll: () => flushAll,
  },
  { saveT: v => (saveT = v) }
);
// VTT Workshop — оболочка: персонажи, конструктор бланков, системы, вкладки персонажа
// © Sardor Isakhodjaev. Все права защищены.
const APP = { name: 'VTT Workshop', version: '0.050b', author: 'Sardor Isakhodjaev' };

// Реестр движков: каждая система подключается пакетом system.json и своим движком.
// Движок отвечает за расчеты (автоматизация), проверку правил и мастер создания.
const calKeyOf = c => 'cal:' + (c.campId || c.campaign || '');
const ENGINES = Sys.ENG;
const SH = S => SysUi.of(S).sheet || Sheet; // лист по движку системы: листы регистрируют себя в SysUi

// Заготовка под будущий стол (VTT): у каждого персонажа есть токен,
// у стола будут сцены, карты, бой и зрение. Сейчас — только модель данных.
function blankToken() {
  return { img: '', size: 1, vision: { on: true, bright: 0, dim: 0, dark: 0 }, light: { bright: 0, dim: 0 }, bars: ['phys', 'mana'] };
}
const DEFAULT_FACTS = () => [
  { k: 'Возраст', v: '' },
  { k: 'Рост', v: '' },
  { k: 'Родина', v: '' },
  { k: 'Живет', v: '' },
];
const DEFAULT_TEXTS = () => [
  { id: uid(), title: 'Биография', html: '' },
  { id: uid(), title: 'История', html: '' },
  { id: uid(), title: 'Близкие', html: '' },
];

// layPart: часть вкладки «Макет» — '' (блоки листа, вид по tplKind) или 'look' («Оформление», прежде отдельная вкладка; 14.12.2026)
const state = { view: 'home', charId: null, tab: 'sheet', sys: null, char: null, tplKind: 'screen', layPart: '', bt: null, btSaved: false };
let saveT;

// шапка не переписывается, если ее разметка та же: иначе при каждом «+» на листе она мигает
function crumbs(items) {
  const el = $('#crumbs'),
    html = items.map(x => `<span>${esc(x)}</span>`).join('<i>›</i>');
  if (el._h === html && el.childNodes.length) return;
  el._h = html;
  Morph.html(el, html);
}
// опыт до следующего уровня и готовность кнопки «Уровень» (xp-level.js; у D&D пороги в lib/xp.json)
const xpTail = (S, c) => {
  const i = G$.XpLevel && G$.XpLevel.info(S, c);
  return i && i.next
    ? ` <small class="${i.ready ? 'ok' : 'muted'}" data-tip="Опыта на следующий уровень: ${i.next}">${i.ready ? 'хватает на уровень' : 'до уровня ' + i.need}</small>`
    : '';
};
const xpReady = (S, c) => !!(G$.XpLevel && (G$.XpLevel.info(S, c) || {}).ready);
function topAct(html) {
  const t = $('#topAct');
  // та же разметка на листе — кнопки остаются на месте (не мигают, не теряют фокус); мастер и другие экраны пишутся заново
  if (t._h === html && t.childNodes.length && state.view === 'char' && state.tab === 'sheet') return;
  t._h = html;
  // сверкой, а не innerHTML: кнопки, которые остались (вкладки «Лист», «Создание», «Макет»…), не пересоздаются — не мигают
  Morph.html(t, html);
  // сверка приводит атрибуты к новой разметке и снимает aria-label и подсказку, которые кнопкам-значкам ставит barIcons
  // (app-menu.js), — без них кнопка экрана в шапке без названия (проверка icd1)
  // классы-флаги (f-ic у кнопок со значком, ui-flags.js) сверка тоже снимает — сначала вернуть их, потом подписи
  Flags.scan(t);
  if (G$.MainMenu && G$.MainMenu.fit) G$.MainMenu.fit();
  // на узком экране у кнопок остается только значок (подпись видна лишь у открытой вкладки): подпись — в aria-label
  // и подсказке ui-tip через 1 с (замечание автора 15.12.2026 «при наведении спустя секунды 2 можно и название кнопки
  // показать»; системный title — раньше и другим видом); у открытой вкладки подсказка подпись не повторяет
  if (innerWidth <= 1180)
    for (const b of t.querySelectorAll('button')) {
      const lab = [...b.childNodes]
        .filter(n => n.nodeType === 3)
        .map(n => n.textContent)
        .join(' ')
        .trim()
        .replace(/\s+/g, ' ');
      if (!b.querySelector('svg') || !lab || b.matches('.tab.on')) continue;
      if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', lab);
      if (!b.dataset.tip) b.dataset.tip = lab;
    }
}

// История переходов, как в браузере: назад, вперед, вверх (к разделу выше), обновить.
// Запоминаются экран и то, что его задает (персонаж, вкладка, книга лора, хроника, стол); правки на экране сюда не входят.
const NAV = { back: [], fwd: [], busy: false };
let Side = null; // боковая панель листа (side-panel.js), создается в конце файла
const NAV_KEYS = ['view', 'charId', 'tab', 'sys', 'tokChar', 'loreBook', 'lorePage', 'chronBook', 'chronSec', 'chronCur', 'tableCamp'];
// кампания открытого стола: вкладка и история запоминают ее, чтобы при возврате открылся тот же стол, а не общий
let lastTableCamp;
const tableCampNow = () => {
  try {
    const st = G$.Table && G$.Table.now && G$.Table.now().store;
    return st ? st.camp || '' : undefined;
  } catch (e) {
    return undefined;
  }
};
// система запоминается только номером (sys.id): весь объект системы с библиотекой раздувал сохраненные вкладки до мегабайт
const sysId = s => (s && typeof s === 'object' ? s.id || null : s || null);
const navSnap = () => {
  const o = Object.fromEntries(NAV_KEYS.map(k => [k, state[k] ?? null]));
  o.sys = sysId(o.sys);
  if (o.view === 'table') {
    const c = tableCampNow();
    if (c !== undefined) o.tableCamp = lastTableCamp = c;
  }
  return o;
};
const navSame = (a, b) => NAV_KEYS.every(k => (a[k] ?? null) === (b[k] ?? null));
// запомнить текущее место перед переходом
function navPush() {
  if (NAV.busy) return;
  const s = navSnap(),
    last = NAV.back[NAV.back.length - 1];
  if (!last || !navSame(last, s)) NAV.back.push(s);
  if (NAV.back.length > 60) NAV.back.shift();
  NAV.fwd.length = 0;
}
// куда ведет «вверх»: с листа и из мастерских — к списку персонажей, из мастерской токенов, открытой с листа, — на лист
const navUp = () =>
  state.view === 'home'
    ? null
    : state.view === 'tokens' && state.tokChar
      ? { view: 'char', charId: state.tokChar, tab: 'sheet' }
      : { view: 'home' };
function navPaint() {
  const set = (id, on) => {
    const b = $(id);
    if (b) b.disabled = !on;
  };
  set('#navBack', NAV.back.length);
  set('#navFwd', NAV.fwd.length);
  set('#navUp', !!navUp());
}
async function navTo(s) {
  NAV.busy = true;
  try {
    // система — по номеру (прежние вкладки хранили весь объект): та же, что открыта, иначе из общего кеша; лист берет ее сам по персонажу
    const x = { ...s },
      sid = sysId(s.sys);
    delete x.sys;
    if (sid && state.sys && state.sys.id === sid) x.sys = state.sys;
    else if (sid && s.view === 'builder') x.sys = await Sys.get(sid);
    // персонаж всегда перечитывается по id: пока лист был закрыт, его могли поменять хроника или мастерская токенов
    await go(s.view, { ...x, tokFor: s.view === 'tokens' ? s.tokChar : null, char: null });
  } finally {
    NAV.busy = false;
    navPaint();
  }
}
async function navStep(dir) {
  const from = dir < 0 ? NAV.back : NAV.fwd,
    to = dir < 0 ? NAV.fwd : NAV.back,
    cur = navSnap();
  let s = from.pop();
  while (s && navSame(s, cur)) s = from.pop();
  if (!s) return navPaint();
  to.push(cur);
  await navTo(s);
}
async function go(view, extra = {}) {
  if (Sheet.editing()) {
    Sheet.edit(false);
    state.editSnap = null;
    if (state.char) {
      await Chars.save(state.char);
      syncMark('ok', 'Изменения сохранены');
    }
  }
  // уход с листа: отложенное сохранение пишется сразу, иначе перечитанный потом файл был бы без последних правок
  // (и при любом переходе, после которого лист перечитается: «назад», вкладки, «Открыть лист» того же персонажа)
  if (
    state.view === 'char' &&
    state.char &&
    saveT &&
    (view !== 'char' || 'char' in extra || (extra.charId && extra.charId !== state.char.id))
  ) {
    clearTimeout(saveT);
    saveT = null;
    await Chars.save(state.char);
  }
  // боковая панель добавления живет только рядом с листом персонажа
  if (view !== 'char') {
    const sp = $('#cpSide');
    if (sp) sp.remove();
    document.body.classList.remove('has-cpside');
  }
  // окна у токена (мини-лист, настройки токена) живут только на столе
  if (view !== 'table') {
    if (G$.MiniSheet) G$.MiniSheet.close();
    if (G$.TokCfg) G$.TokCfg.close();
    if (G$.TableCal) G$.TableCal.close();
  }
  navPush();
  Object.assign(state, { view }, extra);
  // неизвестная вкладка персонажа (старая ссылка, опечатка) — лист, а не пустой экран
  // прежняя вкладка «Оформление» — теперь часть «Макета» (14.12.2026)
  if (state.view === 'char' && state.tab === 'look') {
    state.tab = 'layout';
    state.layPart = 'look';
  }
  if (state.view === 'char' && !TABS.some(([id]) => id === state.tab)) state.tab = 'sheet';
  await render();
  if (Side) Side.sync();
  navPaint();
  Tabs.sync();
}
async function render() {
  document.body.dataset.view = state.view; // по экрану решается, что показывать в шапке и по краям (корзина поправок — только на листе и столе)
  Dice.fate = null;
  Dice.aspects = null;
  const v = $('#view');
  v.onclick = v.oninput = v.onchange = v.onpointerdown = null;
  // метка вида листа «Новый» (ставит charView0) — только на листе
  if (state.view !== 'char') v.classList.remove('sh-wv');
  if (state.view === 'home') return home(v);
  if (state.view === 'systems') return systems(v);
  if (state.view === 'about') return about(v);
  if (state.view === 'char') return charView(v);
  if (state.view === 'builder') return builder(v);
  if (state.view !== 'table' && G$.Prep) G$.Prep.end();
  if (state.view === 'table') {
    setTheme(null);
    crumbs(['Стол']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv wide tbwrap" id="cv"></div>';
    // игрок в сетевой игре: стол ведущего с правами игрока (свои сцены вернутся, когда он отключится)
    const ns = G$.Net && G$.Net.status && G$.Net.status();
    // какой стол открыть: заданная кампания, иначе та, что была открыта в этой вкладке, иначе кампания идущей игры
    let tc = state.tableCamp ?? undefined;
    if (tc === undefined) tc = lastTableCamp;
    if (tc === undefined && ns && ns.host && ns.host.on && ns.host.campId) tc = ns.host.campId;
    state.tableCamp = undefined;
    if (tc !== undefined) lastTableCamp = tc;
    // стол — ленивый модуль (lazy.js, запись table): грузится при первом открытии вместе со своими частями
    const cv = $('#cv');
    return needIn(cv, 'table', ({ Table }) =>
      ns && ns.client && ns.client.on && !(ns.host && ns.host.on) && Table.openNet
        ? Table.openNet(cv)
        : Table.open(cv, tc).then(r => (tableCrumbs(), r))
    );
  }
  if (state.view === 'lore') {
    setTheme(null);
    crumbs(['Лор']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const o = { book: state.loreBook, page: state.lorePage };
    state.loreBook = state.lorePage = null;
    return Lore.open($('#cv'), o);
  }
  if (state.view === 'chron') {
    setTheme(null);
    crumbs(['Лор', 'Хроника']);
    topAct('<button type="button" class="btn ghost" data-go="lore">Лор</button>' + homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const cur = state.chronCur;
    state.chronCur = null;
    return needIn($('#cv'), 'chron', ({ Chron }) => Chron.open($('#cv'), state.chronBook, state.chronSec, cur));
  }
  if (state.view === 'net') {
    setTheme(null);
    crumbs(['Сетевая игра']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv" id="cv"></div>';
    return Net.open($('#cv'));
  }
  if (state.view === 'mass') {
    setTheme(null);
    crumbs(['Массовый бой']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const cv = $('#cv');
    return needIn(cv, 'mass', ({ Mass }) => Mass.open(cv));
  }
  if (state.view === 'tokens') {
    setTheme(null);
    crumbs(['Мастерская токенов']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const tf = state.tokFor;
    state.tokFor = null;
    state.tokChar = tf || null; // для кнопок «назад» и «вверх»
    const cv = $('#cv');
    return needIn(cv, 'tokens', ({ Tokens }) => Tokens.open(cv, { charId: tf }));
  }
  if (state.view === 'maps') {
    setTheme(null);
    crumbs(['Картограф']);
    topAct('<button type="button" class="btn ghost" data-go="table">Стол</button>' + homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const cv = $('#cv');
    return needIn(cv, 'maps', ({ Maps }) => Maps.open(cv));
  }
  if (state.view === 'gurps') {
    setTheme(null);
    crumbs(['Мастерская GURPS']);
    topAct(homeBtn());
    v.innerHTML = '<div class="cv wide" id="cv"></div>';
    const cv = $('#cv');
    return needIn(cv, 'gurpsShop', ({ Gurps }) => Gurps.open(cv));
  }
}

// запись листа: значок синхронизации в левом верхнем углу (util-base.js syncMark), а не надпись посреди экрана
function saved(t) {
  syncMark(t === '…' ? 'busy' : 'ok', t === '…' ? '' : 'Лист сохранен');
}
// отмена на листе: снимки персонажа после каждого изменения
const snapJ = c => JSON.stringify({ ...c, updated: undefined });
const UNDO_CAP = 8e6, // знаков во всех снимках отмены (около 8 МБ текста)
  UNDO_MIN = 10;
function snap(c) {
  const H = state.hist;
  if (!H || H.id !== c.id) return;
  const j = snapJ(c);
  if (j === H.last) return;
  H.stack.push(H.last);
  if (H.stack.length > 60) H.stack.shift();
  // и по общему объему: у огромного персонажа 60 полных копий занимали бы сотни мегабайт; не меньше 10 шагов отмены всегда
  let tot = H.stack.reduce((a, x) => a + x.length, 0);
  while (H.stack.length > UNDO_MIN && tot > UNDO_CAP) tot -= H.stack.shift().length;
  H.last = j;
  H.redo = [];
}
function undoChar(dir) {
  const H = state.hist,
    c = state.char;
  if (!H || !c || H.id !== c.id) return;
  snap(c);
  const from = dir < 0 ? H.stack : H.redo,
    to = dir < 0 ? H.redo : H.stack;
  if (!from.length) return toast(dir < 0 ? 'Отменять нечего' : 'Повторять нечего');
  to.push(H.last);
  H.last = from.pop();
  const o = JSON.parse(H.last);
  // номер версии остается из снимка: отмена к состоянию до правки с другой стороны сетевой игры — старая копия
  // (ведущий главнее: у игрока она уходит в историю, у ведущего — с предупреждением, net-main.js beforeSave)
  for (const k of Object.keys(c)) delete c[k];
  Object.assign(c, o);
  Chars.save(c);
  toast(dir < 0 ? 'Отменено' : 'Повторено');
  render();
}
document.addEventListener('keydown', e => {
  if (state.view !== 'char' || !['sheet', 'wizard', 'export'].includes(state.tab)) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
  const k = e.code;
  if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') {
    e.preventDefault();
    undoChar(e.shiftKey ? 1 : -1);
  }
  if ((e.ctrlKey || e.metaKey) && k === 'KeyY') {
    e.preventDefault();
    undoChar(1);
  }
});
// ---------- шаблоны ----------
const sysTpl = (S, kind) => (S.templates || []).filter(t => t.kind === kind);
function tplCopy(t) {
  const n = clone(t);
  delete n.builtin;
  delete n.old;
  n.id = uid();
  return n;
}
function defaultTpl(S, kind) {
  const id = (S.defaultTemplates || {})[kind];
  const t = (S.templates || []).find(x => x.id === id) || sysTpl(S, kind)[0];
  return t ? tplCopy(t) : Tpl.blank(kind, S.id);
}
// подпись раскладки макета: вкладки и блоки с местом и свойствами (id блоков и оформление в подпись не входят)
const tplSig = t =>
  JSON.stringify(
    ((t && t.pages) || []).map(p => [
      p.title || '',
      p.bg || '',
      p.bgImg ? 1 : 0,
      [...(p.items || [])]
        .sort((a, b) => a.y * 100 + a.x - (b.y * 100 + b.x))
        .map(i => [
          i.type,
          i.x,
          i.y,
          i.w,
          i.h,
          Object.keys(i.p || {})
            .sort()
            .map(k => k + '=' + JSON.stringify(i.p[k]))
            .join('&'),
        ]),
    ])
  );
// новый макет по умолчанию вместо прежнего: тема и шрифт макета остаются, вкладки и блоки сохраняют свои id
// (по названию вкладки и виду блока) — свернутые блоки, скрытые вкладки и последняя открытая вкладка не теряются
function freshTpl(S, old, src) {
  const n = src ? tplCopy(src) : defaultTpl(S, 'screen');
  if (!old) return n;
  for (const k of ['theme', 'font']) if (old[k] != null) n[k] = old[k];
  const ids = {};
  (old.pages || []).forEach(p => (p.items || []).forEach(i => (ids[i.type] = ids[i.type] || i.id)));
  n.pages.forEach(p => {
    const o = (old.pages || []).find(x => x.title === p.title);
    if (o) p.id = o.id;
    p.items.forEach(i => {
      if (ids[i.type]) i.id = ids[i.type];
    });
  });
  return n;
}
// Разовый перенос макета листа: у персонажа своя копия макета. Если она совпадает с прежним макетом по умолчанию
// (подписи прежних — S.prevTemplates), ставится новый; если пользователь менял раскладку — она остается как есть.
// Версия макета — поле v: проверка делается один раз.
function tplMigrate(c, S) {
  const t = c.tpl.screen,
    def = (S.templates || []).find(x => x.id === (S.defaultTemplates || {}).screen),
    ver = (def && def.v) || 1;
  if (!t || !def || (t.v || 1) >= ver) return;
  if (((S.prevTemplates || {}).screen || []).includes(tplSig(t))) c.tpl.screen = freshTpl(S, t);
  else t.v = ver;
}
// Остальные встроенные макеты (экран и печать): подписи прежних видов — S.prevTemplates.byId[id макета].
// Нетронутая копия прежнего вида у персонажа получает новый вид того же макета (тема, шрифт и id блоков остаются);
// измененная пользователем копия и макеты из «Моих» не трогаются. Сверка — раз на значение S.tplRev (у персонажа c.tplRev).
function tplMigrateBuiltin(c, S) {
  const by = (S.prevTemplates || {}).byId,
    rev = Number(S.tplRev) || 0;
  if (!by || !rev || (Number(c.tplRev) || 0) >= rev) return;
  for (const k of ['screen', 'print']) {
    const t = c.tpl[k];
    if (!t) continue;
    const sig = tplSig(t),
      id = Object.keys(by).find(i => (by[i] || []).includes(sig)),
      src = id && (S.templates || []).find(x => x.id === id);
    if (src) c.tpl[k] = freshTpl(S, t, src);
  }
  c.tplRev = rev;
}
const PAGE_RENAME = { Основа: 'Карточка', 'Журнал и время': 'Журнал' };
// Блок «Очки» GURPS и АвПП — сразу под атрибутами, а не в самом низу листа (решение автора 14.12.2026). Разово: в своем
// экранном макете персонажа блок, стоящий последним на вкладке (так он встает, когда его добавляют или он остался от прежнего
// вида), переносится под атрибуты; блок, который поставили выше конца вкладки, остается на месте. Нетронутые встроенные макеты
// обновляет tplMigrateBuiltin (system.json, tplRev 3).
function ptsMigrate(c) {
  const t = c.tpl && c.tpl.screen;
  if (c.migPts || !t || t.mode !== 'grid') return;
  c.migPts = true;
  for (const pg of t.pages || []) {
    const L = pg.items || [],
      a = L.find(i => i.type === 'gurps.attrs'),
      pt = L.find(i => i.type === 'gurps.points');
    if (!a || !pt) continue;
    const y = a.y + a.h;
    if (pt.y <= y || L.some(i => i !== pt && i.y >= pt.y)) continue;
    L.forEach(i => {
      if (i !== pt && i.y >= y) i.y += pt.h;
    });
    Object.assign(pt, { x: 0, y, w: t.cols || 12 });
  }
}
function ensureTpl(c, S) {
  c.tpl = c.tpl || {};
  for (const k of ['screen', 'print']) if (!c.tpl[k]) c.tpl[k] = defaultTpl(S, k);
  delete c.layout;
  tplMigrate(c, S);
  tplMigrateBuiltin(c, S);
  // названия разделов листа (решение автора 14.12.2026): «Основа» → «Карточка», «Журнал и время» → «Журнал».
  // После сверки с прежними макетами — подписи прежних видов (S.prevTemplates) остаются со старыми названиями
  for (const k of ['screen', 'print']) for (const p of (c.tpl[k] && c.tpl[k].pages) || []) p.title = PAGE_RENAME[p.title] || p.title;
  ptsMigrate(c);
  // страница «Спутники» у прежних персонажей (разово), у самого спутника ее нет (pets.js)
  Pets.tplFix(c, S);
  // 0.04: журнал в экранном шаблоне становится книгой, рядом календарь
  const t = c.tpl.screen;
  if (t && !c.mig04) {
    c.mig04 = true;
    const has = t.pages.some(p => p.items.some(i => i.type === 'calendar'));
    for (const p of t.pages)
      for (const it of p.items)
        if (it.type === 'fom2.journal') {
          it.type = 'journalBook';
          it.p = it.p || {};
          if (!has && t.mode === 'grid') {
            p.items.forEach(x => {
              if (x !== it && x.y >= it.y) x.y += 4;
            });
            it.y += 4;
            p.items.push({ id: uid(), type: 'calendar', x: it.x, y: it.y - 4, w: it.w, h: 4, p: {} });
          }
        }
  }
}
function library(S, kind, onApply, afterSave) {
  return {
    list: async () => [
      ...sysTpl(S, kind).map(t => ({ ...t, builtin: true })),
      ...(await api.tplList()).filter(t => t.system === S.id && t.kind === kind),
    ],
    apply: async x => {
      const t = tplCopy(x);
      if (!x.builtin) t.from = x.id;
      onApply(t);
      return t;
    },
    saveAs: async t => {
      const n = tplCopy(t);
      n.kind = kind;
      n.system = S.id;
      await api.tplSave(n);
      afterSave && afterSave(n);
      return n;
    },
    exportT: t => api.tplExport(t),
    importT: async () => {
      const j = await api.tplImport();
      if (!j) return null;
      const n = tplCopy(j);
      n.system = j.system || S.id;
      await api.tplSave(n);
      return n;
    },
    remove: id => api.tplDelete(id),
    // «Сбросить макет к новому виду»: текущий макет по умолчанию этой системы (для экрана — с сохранением темы и id)
    reset: async old => {
      const t = kind === 'screen' ? freshTpl(S, old) : defaultTpl(S, kind);
      onApply(t);
      return t;
    },
  };
}
function factsEditor(c, it) {
  if (!['fom2.facts', 'fom2.hero'].includes(it.type)) return '';
  return HTM`<details class="pickbox" open><summary>Поля шапки</summary>${c.facts
    .map(
      (f, i) =>
        HTM`<div class="row gap fact-ed"><input data-fk="${i}" value="${esc(f.k)}" placeholder="Поле"><button type="button" class="x" data-fdel="${i}">×</button>\
          </div>`
    )
    .join('')}\
    <button \
    type="button" class="btn ghost" data-fadd="1">Добавить поле</button>\
    </details>`;
}
function bindFacts(root, c, redraw) {
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.fadd) {
      c.facts.push({ k: 'Поле', v: '' });
      redraw();
    }
    if (b.dataset.fdel) {
      c.facts.splice(Number(b.dataset.fdel), 1);
      redraw();
    }
  });
  root.addEventListener('change', e => {
    if (e.target.dataset.fk) {
      c.facts[e.target.dataset.fk].k = e.target.value;
      redraw();
    }
  });
}

// ---------- главная ----------
const homeState = { q: '', sort: 'date', camp: '' };
async function newChar(sysId, camp, init) {
  const sys = await api.sysGet(sysId),
    E = ENGINES[sys.engine];
  if (!E) return toast('Эта система не поддерживается в приложении', 'bad');
  const c = {
    id: uid(),
    system: sys.id,
    name: '',
    facts: DEFAULT_FACTS(),
    portrait: '',
    theme: 'sea-night',
    data: E.blank(sys),
    // в создании: лист откроется только без нарушений правил (см. charView)
    wiz: true,
    items: [],
    attacks: [],
    texts: DEFAULT_TEXTS(),
    journal: [],
    fields: {},
    token: blankToken(),
  };
  if (camp) {
    c.campaign = camp.name;
    c.campId = camp.id;
  }
  ensureTpl(c, sys);
  if (init) await init(c, sys);
  await Chars.save(c);
  state.step = 'name';
  state.hist = null;
  go('char', { charId: c.id, tab: 'wizard', char: null });
}

// ---------- эмблемы сбоку от листа (широкий экран): класс, раса, знак — что есть у системы ----------
// Картинки берутся из данных системы: АвПП — эмблемы расы и класса, FoM2 — народ и знак рождения,
// D&D и PF2e — эмблемы класса и народа (assets/emblems). Нет картинки — места не занимает.
// народ персонажа — в единственном числе (в данных системы названия народов во множественном)
const ONE = {
  Бретоны: 'Бретон',
  Имперцы: 'Имперец',
  Норды: 'Норд',
  Редгарды: 'Редгард',
  Альтмеры: 'Альтмер',
  Босмеры: 'Босмер',
  Данмеры: 'Данмер',
  Орсимеры: 'Орсимер',
  Хаджиты: 'Хаджит',
  Аргониане: 'Аргонианин',
};
// блок макета «Эмблемы класса и расы» (группа «Текст и картинки»): те же картинки, что в поле слева, но там, где их поставили
Tpl.reg('emblems', {
  group: 'Текст и картинки',
  name: 'Эмблемы класса и расы',
  size: { w: 3, h: 6 },
  csize: { w: 40, h: 80 },
  frame: false,
  props: [
    {
      k: 'which',
      l: 'Какие',
      t: 'select',
      o: [
        ['', 'Все'],
        ['0', 'Первая (класс или народ)'],
        ['1', 'Вторая (раса или знак)'],
      ],
      d: '',
    },
    {
      k: 'dir',
      l: 'Расположение',
      t: 'select',
      o: [
        ['col', 'Столбиком'],
        ['row', 'В ряд'],
      ],
      d: 'col',
    },
    { k: 'cap', l: 'Подписи под картинками', t: 'check', d: true },
  ],
  render: (it, ctx) => {
    const p = it.p || {},
      L = ctx && ctx.c && ctx.sys ? emblemsOf(ctx.c, ctx.sys) : [],
      pick = p.which === '0' || p.which === '1' ? L.filter((x, i) => i === Number(p.which)) : L;
    if (!pick.length) return ctx && ctx.blank ? '<div class="w-empty">Эмблемы класса и расы</div>' : '';
    return `<div class="w-emb${p.dir === 'row' ? ' row' : ''}">${pick
      .map(
        ([src, kind, name]) =>
          `<figure><img src="${esc(src)}" alt="${esc(kind + ': ' + name)}">${
            p.cap === false ? '' : `<figcaption><small>${esc(kind)}</small>${esc(name)}</figcaption>`
          }</figure>`
      )
      .join('')}</div>`;
  },
});
// картинки эмблемы нет на диске — фигура убирается (встроенный onerror запрещен CSP)
document.addEventListener(
  'error',
  e => {
    const f = e.target && e.target.tagName === 'IMG' && e.target.closest('.w-emb figure');
    if (f) f.remove();
  },
  true
);
// эмблемы класса и расы (знака, народа) персонажа: [картинка, подпись, название] — для поля сбоку листа и блока макета
function emblemsOf(c, S) {
  const d = c.data || {},
    L = S.lib || {},
    by = (a, id) => (Array.isArray(a) ? a : []).find(x => x.id === id),
    items = [];
  const add = (src, kind, name) => src && items.push([src, kind, name || '']);
  if (S.signs && S.races) {
    const r = by(S.races, d.race),
      g = by(S.signs, d.sign);
    if (r) add(`systems/fom2/races/${r.id}.webp`, 'Народ', ONE[r.name] || r.name);
    if (g) add(`systems/fom2/signs/${g.id}.webp`, 'Знак', g.name);
  } else if (L.setting && d.origin) {
    const r = by(L.setting.races, d.origin.race),
      k = by(L.setting.classes, d.origin.cls);
    // в колонке рядом с листом — эмблемы без своего квадратного фона (tools/avpp-icon-cutout.py: classes-cut, races-cut)
    const cut = src => String(src || '').replace(/^(systems\/avpp\/art\/)(classes|races)\//, '$1$2-cut/');
    if (k) add(cut(k.icon), 'Класс', k.name);
    if (r) add(cut(r.icon), 'Раса', r.name);
  } else if (S.engine === 'dnd' || S.engine === 'dnd2024') {
    const cls = ((d.hist || [])[0] || {}).cls,
      k = by(L.classes, cls),
      r = by(L.species, d.species);
    if (k) add(`assets/emblems/class-${k.id}.webp`, 'Класс', (ENGINES[S.engine].ru && ENGINES[S.engine].ru(k.id, '')) || k.name);
    if (r) add(`assets/emblems/race-${r.id}.webp`, 'Вид', (ENGINES[S.engine].ru && ENGINES[S.engine].ru(r.id, '')) || r.name);
  } else if (S.engine === 'pf2' || S.engine === 'pf2e') {
    const k = by(L.classes, d.cls),
      r = by(L.ancestries, d.anc),
      ru = ENGINES[S.engine].ru1;
    if (k) add(`assets/emblems/class-${k.id}.webp`, 'Класс', ru ? ru(k.id, k.name) : k.name);
    if (r) add(`assets/emblems/race-${r.id}.webp`, 'Народ', ru ? ru(r.id, r.name) : r.name);
  }
  return items;
}
// Эмблемы в поле слева от листа. Макет решает, где они (решение автора 14.12.2026): блок «Эмблемы класса и расы» на листе —
// тогда в поле их нет; «Эмблемы в поле слева» снято в «Настройках макета» — их нет нигде. Прежние макеты — как было (в поле).
function sideArt(v, c, S) {
  const items = emblemsOf(c, S),
    t = c.tpl && c.tpl.screen,
    inTpl = t && (t.pages || []).some(p => (p.items || []).some(i => i.type === 'emblems'));
  // эмблемы класса и расы — только на «Листе» и в «Хронике» (решение автора 14.12.2026)
  // экран листа больше не очищается целиком (сверка на месте, правило «без мигания»): ненужный блок убирается сам
  if (!items.length || !['sheet', 'chron'].includes(state.tab) || inTpl || (t && t.sideArt === false)) {
    if (v._sideBox) v._sideBox.remove();
    return;
  }
  // те же эмблемы — прежний блок остается (или возвращается) на месте, картинки не перезагружаются
  const key = JSON.stringify(items);
  if (v._sideBox && v._sideKey === key) {
    if (v._sideBox.parentNode !== v || v.lastElementChild !== v._sideBox) v.appendChild(v._sideBox);
    return;
  }
  if (v._sideBox) v._sideBox.remove();
  const box = document.createElement('aside');
  v._sideKey = key;
  v._sideBox = box;
  box.className = 'side-art';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = items
    .map(
      ([src, kind, name]) =>
        `<figure><img src="${esc(src)}" alt=""><figcaption><small>${esc(kind)}</small>${esc(name)}</figcaption></figure>`
    )
    .join('');
  // картинки нет на диске — фигура убирается
  box.addEventListener(
    'error',
    e => {
      if (e.target.tagName === 'IMG') e.target.closest('figure').remove();
    },
    true
  );
  v.appendChild(box);
  // эмблемы — только в свободном поле слева от листа: открытая справа панель («Добавить», компендиум) сдвигает лист
  // влево, и тогда эмблемы легли бы поверх таблиц — в этом случае они прячутся
  const fit = () => {
    if (!box.isConnected) return (ro.disconnect(), document.removeEventListener('transitionend', late));
    const xs = [...v.children].filter(e => e !== box && e.offsetWidth > 200).map(e => e.getBoundingClientRect().left);
    // правый край эмблем меряется без скрытия (в том же кадре, без отрисовки) и сравнивается с левым краем листа
    box.classList.remove('no-room');
    const r = box.getBoundingClientRect();
    box.classList.toggle('no-room', !xs.length || r.left < 0 || r.right + 12 > Math.min(...xs));
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(fit));
  ro.observe(v);
  ro.observe(document.body);
  for (const e of v.children) if (e !== box) ro.observe(e);
  // боковая панель выезжает с анимацией и сдвигает лист без смены размеров — проверка и после нее
  const late = () => setTimeout(fit, 350);
  document.addEventListener('transitionend', late);
  new MutationObserver((_, mo) => (box.isConnected ? late() : mo.disconnect())).observe(document.body, { childList: true });
  requestAnimationFrame(fit);
}

// ---------- персонаж ----------
const TABS = [
  ['sheet', 'Лист', 'sheet'],
  ['wizard', 'Создание', 'wizard'],
  ['texts', 'Backstory', 'texts'],
  ['chron', 'Хроника', 'journal'],
  ['layout', 'Макет', 'template'],
  ['export', 'Экспорт', 'export'],
];
// имена для модулей, подключенных раньше (settings.js)
for (const [k, f] of Object.entries({
  TABS,
  crumbs,
  topAct,
  uiApply,
  uiSave,
  DEFAULT_TEXTS,
  ENGINES,
  blankToken,
  ensureTpl,
  go,
  homeState,
  newChar,
  openBuilder,
  render,
  state,
  sheetPdf,
  snap,
}))
  if (!(k in G$)) G$[k] = f;
// Картинки (портрет, значки класса и расы) при перерисовке не создаются заново: прежние, уже показанные, возвращаются на место.
// Иначе на каждое нажатие «+» они на кадр пропадают и лист мигает.
// шапка листа на узком экране (телефон): свернута, пока пользователь ее не развернул (замечание аудита 3); на широком — всегда полная
const HEAD_MIN = 'vtt:headMin';
const headMin = () => {
  try {
    return matchMedia('(max-width: 760px)').matches && localStorage.getItem(HEAD_MIN) !== '0';
  } catch (e) {
    return false;
  }
};
async function charView(v) {
  if (charView._busy) return charView0(v);
  const old = [...v.querySelectorAll('img')].filter(x => x.complete && x.naturalWidth);
  try {
    return await charView0(v);
  } finally {
    const used = new Set();
    for (const n of v.querySelectorAll('img')) {
      const o = old.find(
        // только отсоединенные: морф уже мог вернуть прежнюю картинку на ее место (портрет в шапке), ее нельзя уводить оттуда
        x =>
          !used.has(x) &&
          !x.isConnected &&
          x !== n &&
          x.getAttribute('src') === n.getAttribute('src') &&
          x.className === n.className &&
          x.alt === n.alt
      );
      if (o) {
        used.add(o);
        n.replaceWith(o);
      }
    }
  }
}
async function charView0(v) {
  // имя персонажа — в название вкладки (новый персонаж получает имя на шаге «Концепция»)
  setTimeout(() => Tabs.paint && Tabs.paint(), 0);
  if (charView._busy) {
    setTimeout(() => charView(v), 0);
    return;
  } // вызов из blur во время перерисовки — откладываем
  // «Оформление» — часть «Макета» (решение автора 14.12.2026): прежняя вкладка 'look' (история, меню, сохраненные вкладки) ведет туда
  if (state.tab === 'look') {
    state.tab = 'layout';
    state.layPart = 'look';
  }
  if (!state.char || state.char.id !== state.charId) {
    state.char = cleanChar(await api.charLoad(state.charId));
    if (!state.char) return go('home');
    // система с загруженной библиотекой — из общего кеша (одна загрузка на запуск); запасной путь — прямое чтение
    state.sys = (await Sys.get(state.char.system)) || (await api.sysGet(state.char.system));
    // свой персонаж с картинкой по ссылке: скачать один раз и хранить файлом (чужой — по кнопке «Загрузить по ссылке»).
    // После системы: перерисовка по окончании загрузки не должна застать лист без state.sys
    if (!extForeign(state.char) && state.char.extImg && state.char.extImg.length) {
      const c0 = state.char;
      extLoad(c0).then(n => n && c0 === state.char && (Chars.save(c0, 'картинка по ссылке'), render()));
    }
  }
  const c = state.char,
    S = state.sys,
    E = ENGINES[S.engine];
  if (E && typeof E.lib === 'function' && !S.lib) await E.lib(S);
  // лист системы — ленивый модуль (lazy.js, поле sheet): грузится при первом листе этой системы
  await needSheet(S);
  // токен, поставленный из мастерской, может быть только с картинкой: недостающие зрение и свет — по умолчанию
  {
    const B = blankToken(),
      T = c.token || {};
    c.token = { ...B, ...T, vision: { ...B.vision, ...(T.vision || {}) }, light: { ...B.light, ...(T.light || {}) } };
  }
  c.fields = c.fields || {};
  ensureTpl(c, S);
  // история версий: изменился уровень или опыт — прежнее состояние уходит в снимок (versions.js)
  if (G$.Versions) G$.Versions.touch(c);
  // общий календарь кампании: у персонажа кампании он включен, пока его не выключили на листе (calShared === false)
  if (c.calShared !== false && (c.campaign || c.campId)) {
    const sh = await api.kvGet(calKeyOf(c), null);
    if (sh && (sh.stamp || 0) > ((c.calendar || {}).stamp || 0)) {
      c.calendar = sh;
      c.calShared = true;
    }
  }
  // Персонаж в создании (c.wiz): лист открывается только без нарушений правил — очки, пределы, специализации, требования.
  // Иначе остается мастер на первом шаге с нарушением. Первый выход на лист снимает признак; дальше проверка не мешает.
  if (c.wiz && state.tab === 'sheet') {
    const fails = G$.Soft
      ? G$.Soft.filter(
          c,
          E.validate(S, c.data, c).filter(x => !x.ok)
        )
      : E.validate(S, c.data, c).filter(x => !x.ok);
    // правила предупреждают, но не запрещают: лист открывается всегда; в строгом режиме перед этим спрашивается «Открыть все равно?»
    const stay =
      fails.length &&
      G$.Soft &&
      G$.Soft.mode(c) === 'strict' &&
      !(await askOk(`Персонаж собран не по правилам (замечаний: ${fails.length}). Открыть лист все равно?`, 'Открыть лист'));
    if (stay) {
      state.tab = 'wizard';
      const st = (fails.find(x => x.step && x.step !== 'done') || fails[0]).step;
      if (st) state.step = st;
    } else {
      // число замечаний видно в значке «Проверка правил» шапки (всплывающее сообщение закрывало закрепленную строку листа)
      // лист открылся в первый раз: этап остается «создание» (стартовые лимиты), пока автор сам не нажмет «Начать игру»
      if (S.engine === 'gurps4' && !c.data.phase) c.data.phase = 'create';
      delete c.wiz;
      await Chars.save(c);
    }
  }
  // создание — в схеме, выбранной на первом шаге (замечание автора 14.12.2026: «должна совпадать с выбранной при создании»)
  setTheme(['sheet', 'layout'].includes(state.tab) || (state.tab === 'wizard' && c.themeSet) ? c.theme : null, c.colors);
  setBg(state.tab === 'sheet' ? c.bg : null, c.bgDim, c.bgPal);
  crumbs(['Home', c.name || 'Без имени']);
  const P = Rules.pending(S, c),
    bad = P.bad.length,
    todo = P.bad.length + P.open.length,
    // игра (GURPS, АвПП): замечания тихие — без тревожной подсветки кнопки, окно открывается только щелчком
    quiet = S.engine === 'gurps4' && E.phaseOf(c.data, c) === 'play',
    // этап персонажа (GURPS, АвПП): всегда виден в шапке листа; щелчок объясняет и переключает.
    // значок (15.12.2026: кнопки шапки — значками): игра — «пуск», создание — человечек с карандашом (у вкладки «Создание» — палочка, у «Изменить» — карандаш: разным действиям разные значки, замечание автора 15.12.2026); этап — в aria-label и подсказке
    phaseChip =
      S.engine === 'gurps4'
        ? HTM`<button type="button" class="g-phase ${quiet ? 'play' : 'create'}" data-act="phase" data-tip="${
            quiet
              ? 'Этап: игра. Стартовые лимиты не действуют, повышения тратят заработанные очки. Щелчок — подробнее'
              : 'Этап: создание. Действуют стартовые лимиты. Щелчок — подробнее и «Начать игру»'
          }" aria-label="Этап: ${quiet ? 'игра' : 'создание'}">${icon(quiet ? 'u-play' : 'u-builder-character')}</button>`
        : '';
  Quick.follow(c);
  UI.cid = c.id;
  UI.shop = S.engine !== 'fate-fom2'; // у FoM2 нет лавки: предметы там вписываются от руки
  // порядок кнопок по смыслу (замечание автора 20.12.2026 «сортировку по тематике и логике, типа импорт и экспорт рядом»):
  // вкладки → правка и правила → отмена и версии → справка и профессии → файлы (Экспорт, Импорт, PDF)
  const tabBtn = ([id, t, ic]) =>
    HTM`<button type="button" class="tab${state.tab === id ? ' on' : ''}" data-tab="${id}">${icon(ic)}${t}${
      id === 'wizard' && bad ? ` <span class="badge bad">${bad}</span>` : ''
    }</button>`;
  const tabsOn = TABS.filter(([id]) => id === state.tab || !UI.hideTabs.includes(id));
  topAct(
    tabsOn
      .filter(([id]) => id !== 'export')
      .map(tabBtn)
      .join('') +
      (state.tab === 'sheet' && ['fate-fom2', 'gurps4'].includes(S.engine)
        ? Sheet.editing()
          ? HTM`<button type="button" class="btn" data-act="editsave">${icon('check')}Сохранить</button>\
            <button type="button" class="btn ghost" data-act="editcancel">Отмена</button>`
          : `<button type="button" class="btn ghost" data-act="edit">${icon('u-edit')}Изменить</button>`
        : '') +
      // счетчик опыта у систем, где его нет на листе (FoM2, PF2e); в GURPS опыт — очки персонажа, в D&D — поле листа
      ((['fate-fom2', 'pf2e'].includes(S.engine)
        ? HTM`<label class="xp-chip">Опыт<input type="number" data-cxp="1" value="${Number(c.xp) || 0}\
          ">${xpTail(S, c)}\
          </label>`
        : '') +
        HTM`${phaseChip}<button type="button" class="btn ghost${(P.bad.length || bad) && !quiet ? ' warn' : ''}" data-act="choices" data-tip="Что осталось доделать по правилам, элементы из пакетов и домашние правила">${icon('u-find-in-page')}\
          Проверка правил${todo ? ` <span class="badge bad">${todo}</span>` : ''}</button>${
            S.engine === 'fate-fom2'
              ? `<button type="button" class="x" data-act="grow" data-tip="Развитие персонажа: вехи и прорывы" aria-label="Развитие персонажа: вехи и прорывы">${icon('levelup')}</button>`
              : ''
          }\
          ${
            ['dnd2024', 'pf2e'].includes(S.engine)
              ? HTM`<button type="button" class="btn ghost" data-act="dlevel" data-ready="${xpReady(S, c) ? 1 : 0}" data-tip="Новый уровень, мультикласс, подкласс, увеличение характеристик или черта; отмена последнего \
                уровня">${icon('levelup')}Уровень</button>`
              : ''
          }\
          ${todo ? `<button type="button" class="x" data-act="next" data-tip="К следующему невыполненному выбору" aria-label="К следующему невыполненному выбору">${icon('chevron')}</button>` : ''}`) +
      HTM`<button type="button" class="x" data-act="undo" data-tip="Отменить (Ctrl+Z)" aria-label="Отменить">${icon('undo')}</button>\
        <button type="button" class="x" data-act="redo" data-tip="Повторить (Ctrl+Y)" aria-label="Повторить">${icon('redo')}</button>` +
      `<button type="button" class="x" data-qol="versions" data-tip="История версий персонажа: сохранить, посмотреть, вернуть" aria-label="История версий персонажа: сохранить, посмотреть, вернуть">${icon('u-history')}</button>` +
      `<button type="button" class="x" data-qol="cheat" data-tip="Шпаргалка боя по системе персонажа" aria-label="Шпаргалка боя по системе персонажа">${icon('shield')}</button>` +
      // окно профессий АвПП (prof-win.js): кнопка, только если у персонажа есть профессия
      (state.tab === 'sheet' &&
      S.engine === 'gurps4' &&
      G$.Craft &&
      S.lib &&
      ((S.lib.setting || {}).profs || []).length &&
      G$.Craft.profsOf(S, c.data).length
        ? `<button type="button" class="x" data-qol="profs" data-tip="Профессии: рецепты и изготовление" aria-label="Профессии: рецепты и изготовление">${icon('u-alchemy')}</button>`
        : '') +
      tabsOn
        .filter(([id]) => id === 'export')
        .map(tabBtn)
        .join('') +
      (charOwn(c)
        ? `<button type="button" class="x" data-act="charimp" data-tip="Импорт: обновить персонажа из файла (.gcs, .xml GMentor, .json, Pathbuilder). Раны, состояния и траты остаются" aria-label="Импорт из файла">${icon('u-import')}</button>`
        : '') +
      `<button type="button" class="btn ghost" data-act="print">${icon('pdf')}PDF</button>`
  );
  arrangeTop(c);
  // перерисовка той же вкладки и того же шага не сбрасывает прокрутку: ни страницы, ни списков библиотеки
  const scrKey = c.id + '|' + state.tab,
    oldCv = $('#cv', v),
    lists = () => $$('.g-lib, .g-mine, .cp-list, .wz-body .sgrid', v);
  const keep = {
    y: window.scrollY,
    l: lists().map(x => x.scrollTop),
    same: charView._scr === scrKey && !!oldCv && (state.tab !== 'wizard' || oldCv.dataset.step === (state.step || 'name')),
  };
  charView._scr = scrKey;
  // пока лист собирается заново, высота страницы держится: иначе страница схлопывается, прокрутка уходит в начало и экран мигает
  if (keep.same) v.style.minHeight = v.offsetHeight + 'px';
  // прежний лист и шапка: после сборки неизменившиеся куски возвращаются на место (ui-morph.js), экран не мигает
  const prev = keep.same && state.tab === 'sheet' ? { cv: oldCv, head: $('.shead', v) } : null;
  // фокус и выделение в поле: прежний узел уходит из документа на время сборки (фокус теряется), после сверки он на месте
  const fa = prev && document.activeElement && document.activeElement !== document.body ? document.activeElement : null,
    sel =
      fa && 'selectionStart' in fa
        ? (() => {
            try {
              return [fa.selectionStart, fa.selectionEnd];
            } catch (e) {
              return null;
            }
          })()
        : null;
  // Тот же лист (смена раздела, правка): корень листа и шапка остаются в документе, новая разметка сверяется с ними на месте
  // (ui-morph.js). Прежде экран очищался (v.innerHTML) и прежние узлы возвращались в новый корень — каждый узел листа
  // покидал документ и вставлялся заново: перезапускались анимации появления, заново раскладывалась и рисовалась вся
  // страница — лист мигал при каждой смене раздела. Проверка flk1.
  charView._busy = true;
  try {
    if (prev) {
      Morph.clearL(oldCv);
      // корень — как только что созданный: только id и класс (стили и метки, которые модули ставили прошлой сборке, снимаются)
      for (const a of [...oldCv.attributes]) if (a.name !== 'id') oldCv.removeAttribute(a.name);
      oldCv.className = `cv${state.tab === 'layout' ? ' wide' : ''}`;
      // сборка листа пишет root.innerHTML — на живом корне это сверка, а не замена
      Object.defineProperty(oldCv, 'innerHTML', {
        configurable: true,
        get() {
          return Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML').get.call(this);
        },
        set(html) {
          Morph.html(this, html);
        },
      });
    } else v.innerHTML = `<div class="cv${state.tab === 'layout' ? ' wide' : ''}" id="cv"></div>`;
  } finally {
    charView._busy = false;
  }
  const root = $('#cv');
  // лист спутника: полоса «← к хозяину» (pets.js)
  if (c.pet) Pets.strip(v, c);
  sideArt(v, c, S);
  applyFont(root, ['sheet', 'layout'].includes(state.tab) ? c.font : null, state.tab === 'sheet');
  if (!state.hist || state.hist.id !== c.id) state.hist = { id: c.id, stack: [], redo: [], last: snapJ(c) };
  const persist = () => {
    if (Sheet.editing()) return;
    if (G$.Versions) G$.Versions.changed(c).catch(() => {});
    clearTimeout(saveT);
    saved('…');
    saveT = setTimeout(async () => {
      snap(c);
      try {
        // «Сохранено» ставит сам Chars.save, когда кончатся все идущие записи (data-io.js)
        await Chars.save(c);
      } catch (e) {
        syncMark('bad', 'Лист не сохранен: ' + ((e && e.message) || 'ошибка записи'));
      }
    }, 400);
  };
  // перерисовка откладывается на следующий такт: иначе потеря фокуса (blur → change) во время перерисовки ломает DOM
  const save = re => {
    if (re) snap(c);
    persist();
    if (re && !charView._t)
      charView._t = setTimeout(() => {
        charView._t = null;
        if (state.view === 'char' && state.char === c) charView(v);
      }, 0);
  };
  // шапка листа — на всех его вкладках: портрет, ресурсы и основные броски (в режиме правки не показывается)
  $$('.shead').forEach(x => x !== (prev && prev.head) && x.remove());
  // вид листа «Новый» (sheetNew — по умолчанию, GURPS и АвПП): шапка и «Избранное» в том же оформлении, что и тело листа
  // (css/sheet-witcher.css, #view.sh-wv); в «Старом» виде и в режиме правки класса нет — шапка прежняя
  v.classList.toggle('sh-wv', state.tab === 'sheet' && S.engine === 'gurps4' && sheetNew(c) && !Sheet.editing());
  if (state.tab === 'sheet') {
    try {
      SH(S).render(root, S, c, save, () => charView(v));
    } finally {
      if (prev) delete root.innerHTML;
    }
    const hd = Sheet.editing() ? '' : Quick.head(S, c);
    if (!hd && prev && prev.head) prev.head.remove();
    if (hd) {
      const el = h(hd);
      // свои ярлыки: кнопку листа можно перетащить в шапку; ярлык помнит вкладку и подпись, а нажимает живую кнопку листа
      const pins = UI.pins[c.id] || [];
      el.insertAdjacentHTML(
        'beforeend',
        `<span class="sh-pins" data-tip="Сюда можно перетащить любую кнопку листа">${pins
          .map(
            (x, i) =>
              `<button type="button" draggable="true" data-pin="${i}" data-tip="${esc(x.label)} — ярлык. Правый щелчок или перетаскивание из шапки убирает его"><span>${esc(x.text)}</span>${x.val ? `<b>${esc(x.val)}</b>` : ''}</button>`
          )
          .join('')}${pins.length ? '' : '<small class="muted">+ ярлык: перетащи кнопку листа</small>'}</span>`
      );
      // узкий экран: шапка свернута до портрета, имени и очков (по умолчанию); «▾» разворачивает, выбор помнится
      const nm = el.querySelector('.sh-nm');
      if (nm)
        nm.insertAdjacentHTML(
          'afterend',
          `<button type="button" class="sh-fold" aria-expanded="${!headMin()}" data-tip="${headMin() ? 'Показать ресурсы и броски' : 'Свернуть шапку'}">${headMin() ? '▾' : '▴'}</button>`
        );
      el.classList.toggle('sh-min', headMin());
      // полоса очков GURPS и АвПП — в шапке, на всех вкладках листа
      if (SH(S).ptsHead) SH(S).ptsHead(el);
      $$('.sheet button.roll, .sheet button.btn', root).forEach(b => (b.draggable = true));
      el.addEventListener('click', ev => {
        // шапка — та, на которой нажали (при сверке обработчик переходит на прежнюю шапку, ui-morph.js)
        const el = ev.currentTarget;
        // кнопка листа, вынесенная в шапку: нажатие отдается обработчику самого листа
        const fold = ev.target.closest('.sh-fold');
        if (fold) {
          // сжатая при прокрутке шапка раскрывается полностью; иначе — обычное «свернуть / развернуть»
          const m = el.classList.contains('sh-auto') ? false : !el.classList.contains('sh-min');
          if (el.classList.contains('sh-auto')) headFoldOpen(el);
          try {
            localStorage.setItem(HEAD_MIN, m ? '1' : '0');
          } catch (e) {
            /* не запомнилось — вид останется до перерисовки */
          }
          el.classList.toggle('sh-min', m);
          foldSync(el);
          return;
        }
        const fw = ev.target.closest('[data-fw]');
        if (!fw) return Quick.headClick(ev);
        const t = document.createElement('button');
        Object.assign(t.dataset, fw.dataset);
        delete t.dataset.fw;
        t.hidden = true;
        root.append(t);
        t.click();
        t.remove();
      });
      // прежняя шапка остается на месте и принимает новую (портрет, ЕЖ, полоса очков не мигают)
      if (prev && prev.head && prev.head.isConnected) {
        Morph.adopt(prev.head, el);
        if (prev.head.nextElementSibling !== root) root.before(prev.head);
        headFoldWatch(prev.head);
      } else {
        root.before(el);
        headFoldWatch(el);
      }
    }
  }
  if (state.tab === 'chron')
    return needIn(root, 'chron', ({ Chron }) =>
      Chron.charTab(root, c, () => {
        snap(c);
        persist();
      })
    );
  if (state.tab === 'wizard') {
    root.dataset.step = state.step || 'name';
    SysUi.of(S).wizard(
      root,
      S,
      c,
      re => {
        state.step = root.dataset.step;
        save(re);
      },
      () => {
        state.step = root.dataset.step;
        charView(v);
      }
    );
    // Нарушения правил создания на самих шагах (одинаково для всех систем): число невыполненного у каждого шага
    // и список нарушений текущего шага над его содержимым. Мастер перерисовывается и сам, поэтому отметки
    // обновляются после каждой замены содержимого корня.
    const wzMarks = () => {
      let fails = [];
      try {
        fails = E.validate(S, c.data, c).filter(x => !x.ok);
      } catch (e) {
        fails = [];
      }
      $$('.wz-s[data-step]', root).forEach(b => {
        const old = b.querySelector('.wz-cnt');
        if (old) old.remove();
        const n = fails.filter(x => x.step === b.dataset.step).length;
        if (n) b.insertAdjacentHTML('beforeend', `<b class="wz-cnt" data-tip="Не выполнено: ${n}">${n}</b>`);
      });
      const body = $('.wz-body', root),
        on = $('.wz-s.on', root),
        mine = fails.filter(x => x.step === ((on && on.dataset.step) || root.dataset.step || 'name'));
      if (!body) return;
      const was = body.querySelector('.wz-fails');
      if (was) was.remove();
      if (mine.length && !body.querySelector('.wz-bad'))
        body.insertAdjacentHTML(
          'afterbegin',
          `<ul class="wz-fails"><li class="wz-fh">Проверки не пройдены:</li>${mine.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>`
        );
    };
    // Шаги с библиотекой: списки листаются внутри своих панелей. У заголовка «У персонажа» — сколько взято (сводка всегда
    // на виду), выбранная плитка (класс, народ, предыстория) при первом показе шага прокручивается в видимую часть списка.
    const wzPanes = () => {
      $$('.g-two > section:first-child > h3', root).forEach(h3 => {
        const ul = h3.parentNode.querySelector('.g-mine'),
          n = ul ? ul.children.length : 0;
        let b = h3.querySelector('.g-sum');
        if (!b) {
          h3.insertAdjacentHTML('beforeend', ' <small class="g-sum badge"></small>');
          b = h3.querySelector('.g-sum');
        }
        b.textContent = n;
        b.title = 'Взято записей: ' + n;
      });
      if (!keep.same && !wzPanes.done)
        $$('.wz-body .sgrid', root).forEach(g => {
          const on = g.querySelector('.on');
          if (on && g.scrollHeight > g.clientHeight + 4) g.scrollTop = Math.max(0, on.offsetTop - g.offsetTop - 8);
        });
      wzPanes.done = true;
    };
    Flags.scan(root); // флаги числа плиток (ui-flags.js) — до замера прокрутки списков
    wzMarks();
    wzPanes();
    if (root._wzObs) root._wzObs.disconnect();
    root._wzObs = new MutationObserver(() => {
      wzMarks();
      wzPanes();
    });
    root._wzObs.observe(root, { childList: true });
    // на первом шаге создания — быстрый выбор цветовой схемы листа (полная настройка остается во вкладке «Экспорт»)
    $$('.wz-theme', root.parentNode).forEach(x => x.remove());
    if ((state.step || 'name') === 'name')
      root.after(
        h(
          HTM`<details class="blk wz-theme"><summary><h3>Цветовая схема листа</h3></summary>${sheetThemeMenu(c.theme, 'wtheme')}<p class="muted small">Схему можно поменять потом, а цвета настроить по одному во вкладке «Экспорт».</p></details>`
        )
      );
  }
  if (prev) {
    if (fa && fa.isConnected && document.activeElement !== fa) {
      fa.focus({ preventScroll: true });
      if (sel && sel[0] != null)
        try {
          fa.setSelectionRange(sel[0], sel[1]);
        } catch (e) {
          /* у поля нет выделения (число, флажок) */
        }
    }
  }
  if (keep.same) {
    lists().forEach((x, i) => (x.scrollTop = keep.l[i] || 0));
    window.scrollTo(0, keep.y);
    requestAnimationFrame(() => {
      window.scrollTo(0, keep.y); // высота страницы устанавливается после отрисовки
      v.style.minHeight = '';
    });
  } else v.style.minHeight = '';
  if (state.tab === 'texts') await needIn(root, 'texts', ({ Texts }) => Texts.render(root, c, () => save(false)));
  if (state.tab === 'layout') {
    if (state.layPart === 'look') lookPart(root, c, S, E, save, v);
    else layoutTab(root, c, S, persist, v);
  }
  if (state.tab === 'export') await needIn(root, 'exportSheet', m => m.exportTab(root, c, S, E, save, 'export'));
}
// переключатель частей «Макета»: Экран, Печать, Оформление (общий с редактором, sheet-layout-editor.js .ted-seg)
function layoutSwitch(k, v) {
  if (k === 'look') state.layPart = 'look';
  else {
    state.layPart = '';
    state.tplKind = k;
  }
  charView(v);
}
// «Макет» → «Оформление»: тема, свои цвета, шрифты и картинки листа (разметка — exportTab в режиме 'look')
function lookPart(root, c, S, E, save, v) {
  root.innerHTML = HTML_LOOK;
  const seg = root.querySelector('.ted-seg');
  seg.onclick = e => {
    const b = e.target.closest('[data-kind]');
    if (b && b.dataset.kind !== 'look') layoutSwitch(b.dataset.kind, v);
  };
  const box = root.querySelector('.ted-look-c');
  needIn(box, 'exportSheet', m => m.exportTab(box, c, S, E, save, 'look'));
}
const HTML_LOOK = `<div class="ted ted-look"><aside class="ted-l"><div class="ted-seg" role="group" aria-label="Часть макета">\
<button type="button" data-kind="screen">Экран</button><button type="button" data-kind="print">Печать</button>\
<button type="button" class="on" data-kind="look" aria-pressed="true">Оформление</button></div>\
<p class="muted small">Тема листа, свои цвета, шрифты и картинки. Блоки и вкладки листа — в «Экран», бумажный лист — в «Печать».</p></aside>\
<section class="ted-c ted-look-c"></section></div>`;
// ---- кнопки шапки персонажа: свой порядок и скрытые (c.tpl.screen.ui = { order: [ключи], hide: [ключи] }) ----
// ключ кнопки — по ее действию; вкладка «Макет» и открытая вкладка не прячутся (иначе не вернуться к настройке)
const topKey = el =>
  el.dataset.tab
    ? 'tab:' + el.dataset.tab
    : el.dataset.act
      ? 'act:' + el.dataset.act
      : el.dataset.qol
        ? 'qol:' + el.dataset.qol
        : el.classList.contains('xp-chip')
          ? 'xp'
          : '';
const topFixed = k => k === 'tab:layout' || k === 'tab:' + state.tab;
function arrangeTop(c) {
  const box = $('#topAct'),
    u = c && c.tpl && c.tpl.screen && c.tpl.screen.ui;
  if (!box) return;
  const els = [...box.children];
  els.forEach(e => e.classList.remove('ui-off'));
  if (!u) return;
  const ord = u.order || [],
    pos = e => {
      const i = ord.indexOf(topKey(e));
      return i < 0 ? ord.length + els.indexOf(e) : i;
    };
  [...els].sort((a, b) => pos(a) - pos(b)).forEach(e => box.appendChild(e));
  for (const e of els) if ((u.hide || []).includes(topKey(e)) && !topFixed(topKey(e))) e.classList.add('ui-off');
}
const topName = e =>
  (e.dataset.tip || e.getAttribute('aria-label') || e.title || e.textContent || '')
    .replace(/\s*\((?:Ctrl|Alt)[^()]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
const TED_TOP = { open: false };
function topUiPanel(c) {
  const box = $('#topAct');
  if (!box) return '';
  const u = (c.tpl.screen && c.tpl.screen.ui) || {},
    L = [...box.children].filter(e => topKey(e));
  return HTM`<details data-topui="1"${TED_TOP.open ? ' open' : ''}><summary>Кнопки шапки персонажа</summary>\
    <p class="muted small">Порядок и видимость кнопок над листом. «Макет» и открытая вкладка не прячутся.</p><ol class="ted-top">${L.map(
      (e, i) => {
        const k = topKey(e),
          n = topName(e);
        return HTM`<li><label class="chk"><input type="checkbox" data-tbv="${k}"${(u.hide || []).includes(k) ? '' : ' checked'}${topFixed(k) ? ' disabled' : ''}>\
          <span>${esc(n)}</span></label><button type="button" class="x" data-tbm="${k}" data-d="-1" aria-label="${esc('Выше: ' + n)}"${i ? '' : ' disabled'}>↑</button>\
          <button type="button" class="x" data-tbm="${k}" data-d="1" aria-label="${esc('Ниже: ' + n)}"${i < L.length - 1 ? '' : ' disabled'}>↓</button></li>`;
      }
    ).join(
      ''
    )}</ol><button type="button" class="btn ghost sm" data-tbreset="1"${c.tpl.screen.ui ? '' : ' disabled'}>Сбросить к стандартному</button></details>`;
}
function topUiAct(c, b, persist, v) {
  const t = c.tpl.screen,
    box = $('#topAct');
  if (b.dataset.tbreset) delete t.ui;
  else if (b.dataset.tbm || b.dataset.tbv) {
    const u = (t.ui = t.ui || { order: [], hide: [] });
    u.order = [...box.children].map(topKey).filter(Boolean);
    u.hide = u.hide || [];
    if (b.dataset.tbm) {
      const i = u.order.indexOf(b.dataset.tbm),
        j = i + Number(b.dataset.d);
      if (i < 0 || j < 0 || j >= u.order.length) return;
      [u.order[i], u.order[j]] = [u.order[j], u.order[i]];
    } else {
      const k = b.dataset.tbv;
      u.hide = u.hide.filter(x => x !== k).concat(b.checked ? [] : [k]);
    }
  } else return;
  TED_TOP.open = true;
  persist();
  charView(v);
}
function layoutTab(root, c, S, persist, v) {
  const kind = state.tplKind;
  SH(S).bind(
    S,
    c,
    () => {},
    () => {},
    false
  );
  const ctx = SH(S).ctx();
  Tpl.editor(
    root,
    ctx,
    () => c.tpl[kind],
    t => {
      c.tpl[kind] = t;
      persist();
    },
    {
      kind,
      switchKind: k => layoutSwitch(k, v),
      look: true,
      onTheme: th => {
        if (th) setTheme(th, c.colors);
        else setTheme(c.theme, c.colors);
      },
      library: library(S, kind, t => {
        c.tpl[kind] = t;
        persist();
      }),
      extraProps: it => factsEditor(c, it),
      // кнопки шапки персонажа: порядок и видимость (решение автора 14.12.2026) — только в экранном макете
      ...(kind === 'screen'
        ? {
            leftExtra: () => topUiPanel(c),
            onLeft: (e, b) => topUiAct(c, b, persist, v),
          }
        : {}),
      // вид листа GURPS и АвПП «Старый / Новый» — в «Готовых макетах» (решение автора 14.12.2026): переключает лист целиком
      view:
        kind === 'screen' && gurpsy(c.system)
          ? {
              get: () => (sheetNew(c) ? 'witcher' : ''),
              set: w => {
                (G$.GSheet ? G$.GSheet.setView : sheetView)(c, w);
                persist();
              },
            }
          : null,
    }
  );
  bindFacts(root, c, () => {
    persist();
    charView(v);
  });
}

// ---------- конструктор бланков ----------
function blankChar(S) {
  const E = ENGINES[S.engine];
  return {
    id: 'blank',
    system: S.id,
    name: '',
    facts: DEFAULT_FACTS(),
    portrait: '',
    data: E.blank(S),
    items: [],
    attacks: [],
    texts: DEFAULT_TEXTS(),
    journal: [],
    fields: {},
  };
}
async function openBuilder(sysId) {
  const S = await api.sysGet(sysId);
  const E0 = ENGINES[S.engine];
  if (E0 && typeof E0.lib === 'function') await E0.lib(S);
  state.sys = S;
  state.bchar = blankChar(S);
  state.bt = (S.defaultTemplates || {}).blank ? tplCopy(S.templates.find(x => x.id === S.defaultTemplates.blank)) : defaultTpl(S, 'print');
  state.tplKind = 'print';
  state.btSaved = false;
  go('builder');
}
async function builder(v) {
  const S = state.sys;
  setTheme(state.bt.theme || 'light');
  crumbs(['Пустой бланк', S.name]);
  topAct(
    HTM`<span class="muted bstat">${state.btSaved ? 'Сохраняется в «Мои» автоматически' : 'Не сохранен'}</span>\
      <button type="button" class="btn ghost" data-bsave="1">${state.btSaved ? 'Сохранить копию' : 'Сохранить в «Мои»'}</button>\
      <button type="button" class="btn" data-bpdf="1">PDF с полями</button><button type="button" class="btn ghost" data-bpaper="1">Печать</button>`
  );
  v.innerHTML = `<div class="cv wide" id="cv"></div>`;
  const root = $('#cv'),
    c = state.bchar;
  await needSheet(S);
  SH(S).bind(
    S,
    c,
    () => {},
    () => {},
    true
  );
  const ctx = SH(S).ctx();
  let autosave;
  Tpl.editor(
    root,
    ctx,
    () => state.bt,
    t => {
      state.bt = t;
      if (state.btSaved) {
        clearTimeout(autosave);
        autosave = setTimeout(() => api.tplSave(state.bt), 500);
      }
    },
    {
      kind: state.tplKind,
      switchKind: k => {
        state.tplKind = k;
        state.bt = defaultTpl(S, k);
        state.btSaved = false;
        builder(v);
      },
      onTheme: th => setTheme(th || 'light'),
      library: library(
        S,
        state.tplKind,
        t => {
          state.bt = t;
          state.btSaved = !!t.from;
          if (t.from) t.id = t.from;
          topBar();
        },
        n => {
          state.bt = n;
          state.btSaved = true;
          topBar();
        }
      ),
      extraProps: it => factsEditor(c, it),
    }
  );
  bindFacts(root, c, () => builder(v));
  function topBar() {
    $('.bstat') && ($('.bstat').textContent = state.btSaved ? 'Сохраняется в «Мои» автоматически' : 'Не сохранен');
  }
}

// ---------- печать и PDF с полями ----------
// печать и вкладка «Экспорт» — ленивый модуль exportSheet (export-tab.js и sheet-export.js, app/lazy.js)
const printSheet = o => need('exportSheet').then(m => m.printSheet(o));
const exportTab = (...a) => need('exportSheet').then(m => m.exportTab(...a));
// PDF листа: все вкладки экранного шаблона подряд, в цветах листа или светлый для принтера
function sheetPdf(c, S, paper = false, land = false) {
  return printSheet({
    c,
    S,
    t: c.tpl.screen,
    name: (c.name || 'персонаж') + (land ? ' (альбомный)' : ''),
    paper,
    land: land && c.tpl.screen.mode === 'grid',
    color: !paper && c.printColor !== 'light',
  });
}

document.addEventListener('keydown', e => {
  if (e.key === 'F1') {
    e.preventDefault();
    Rules.modal(`<h2>Справка</h2>${helpHTML()}`, 'wide');
  }
});
async function systems(v) {
  setTheme(null);
  crumbs(['Системы и пакеты']);
  topAct(homeBtn());
  const l = await api.sysList();
  v.innerHTML = HTM`<section class="blk"><h2>Системы</h2><div class="clist">${l
    .map(
      s =>
        HTM`<article class="citem"><div class="copen"><b>${esc(s.name)}</b><small data-tip="${esc(`Системное имя: ${s.id} · версия ${s.version} · правила: ${s.engine}`)}">${s.base ? 'сеттинг для ' + esc((l.find(y => y.id === s.base) || {}).name || s.base) + ' · ' : ''}${s.builtin ? 'встроенная' : 'установлена из пакета'}${ENGINES[s.engine] ? '' : ' · не работает в этой версии'}</small>\
          </div>${s.builtin ? '' : `<button type="button" class="x" data-rm="${s.id}" data-tip="Удалить систему" aria-label="Удалить систему">×</button>`}</article>`
    )
    .join('')}\
    </div>
    \
    <button type="button" class="btn" id="inst">Установить систему из файла</button>\
    <p class="muted">Пакет системы — файл system.json с навыками, народами, трюками, снаряжением, правилами создания и макетами листа.</p>\
    </section>`;
  const pk = h('<div id="packs"></div>');
  v.appendChild(pk);
  Rules.packsUI(pk);
  v.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'inst') {
      const r = await api.sysInstall();
      if (r) {
        toast('Установлено: ' + r.name);
        render();
      }
    }
    if (b.dataset.rm) {
      if (!(await askOk('Удалить пакет системы? Персонажи останутся, но не откроются без него.'))) return;
      await api.sysRemove(b.dataset.rm);
      render();
    }
  };
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'helpBtn') return void Rules.modal(`<h2>Справка</h2>${helpHTML()}`, 'wide');
  if (b.id === 'navBack') return navStep(-1);
  if (b.id === 'navFwd') return navStep(1);
  if (b.id === 'navUp') {
    const u = navUp();
    return u ? go(u.view, { ...u, char: null }) : null;
  }
  if (b.id === 'navRe') return render();
  // «Настройки» — значок в верхней строке на всех экранах
  if (b.id === 'goHome' || b.id === 'setBtn') {
    if (b.id === 'setBtn' && state.view === 'about') return;
    if (Sheet.editing() && state.char) {
      Sheet.edit(false);
      await Chars.save(state.char);
    }
    state.char = null;
    return go(b.id === 'setBtn' ? 'about' : 'home');
  }
  if (b.closest('#topAct')) {
    if (b.dataset.go) {
      if (Sheet.editing() && state.char) {
        Sheet.edit(false);
        await Chars.save(state.char);
      }
      state.char = null;
      return go(b.dataset.go);
    }
    // пустой блок листа ведет прямо на нужный шаг «Создания» (кнопка с data-wzgo)
    if (b.dataset.wzgo && state.char) {
      navPush();
      state.tab = 'wizard';
      state.step = b.dataset.wzgo;
      await render();
      return navPaint();
    }
    if (b.dataset.tab) {
      if (Sheet.editing()) {
        Sheet.edit(false);
        state.editSnap = null;
        snap(state.char);
        await Chars.save(state.char);
        syncMark('ok', 'Изменения сохранены');
      }
      navPush();
      state.tab = b.dataset.tab;
      await render();
      return navPaint();
    }
    if (b.dataset.act === 'edit') {
      state.editSnap = JSON.stringify(state.char);
      Sheet.edit(true);
      return render();
    }
    if (b.dataset.act === 'editsave') {
      Sheet.edit(false);
      state.editSnap = null;
      snap(state.char);
      await Chars.save(state.char);
      syncMark('ok', 'Изменения сохранены');
      return render();
    }
    if (b.dataset.act === 'editcancel') {
      Sheet.edit(false);
      if (state.editSnap) {
        state.char = JSON.parse(state.editSnap);
        state.editSnap = null;
      }
      toast('Изменения отменены');
      return render();
    }
    if (b.dataset.act === 'dlevel')
      return ENGINES[state.sys.engine].levelUp(state.char, state.sys, () => {
        snap(state.char);
        Chars.save(state.char);
        render();
      });
    if (b.dataset.act === 'grow')
      return need('fom2Grow').then(({ Grow }) =>
        Grow.open(state.char, state.sys, () => {
          snap(state.char);
          Chars.save(state.char);
          render();
        })
      );
    // этап персонажа: пояснение и переключение «Создание ↔ Игра» (с подтверждением)
    if (b.dataset.act === 'phase') {
      const ch = state.char,
        EN = ENGINES[state.sys.engine],
        play = EN.phaseOf(ch.data, ch) === 'play',
        box = Rules.modal(
          HTM`<h2>Этап: ${play ? 'игра' : 'создание'}</h2>${
            play
              ? HTM`<p>Стартовые лимиты не действуют. Повышение навыков и черт тратит <b>заработанные очки</b> (кнопка «+ очки» на листе; Basic Set, с. 290). Если очков не хватает, лист предложит добавить их. Новые недостатки, полученные в игре, очков не дают (с. 291).</p>
                <p class="muted small">Ошибся при создании или хочешь поправить старт? Верни персонажа в создание: заработанные очки останутся в журнале.</p>
                <div class="row gap"><button type="button" class="btn ghost" data-phgo="create">Вернуть в создание</button></div>`
              : HTM`<p>Действуют <b>стартовые лимиты</b>: недостатки не ниже −75, причуды не ниже −5, у АвПП — не больше 4 очков в одном навыке. Очки тратятся из стартовых.</p>
                <p class="muted small">Когда персонаж готов, начни игру: лимиты старта перестанут проверяться, а прокачка будет тратить заработанные очки.</p>
                <div class="row gap"><button type="button" class="btn" data-phgo="play">Начать игру</button></div>`
          }`
        );
      box.addEventListener('click', async ev => {
        const g = ev.target.closest('[data-phgo]');
        if (!g) return;
        const to = g.dataset.phgo;
        if (
          !(await askOk(
            to === 'play'
              ? 'Начать игру? Стартовые лимиты перестанут проверяться, очки дальше тратятся из заработанных.'
              : 'Вернуть в создание? Снова будут действовать стартовые лимиты.',
            to === 'play' ? 'Начать игру' : 'Вернуть в создание'
          ))
        )
          return;
        EN.setPhase(ch.data, to);
        snap(ch);
        await Chars.save(ch);
        Rules.close();
        toast(to === 'play' ? 'Этап: игра' : 'Этап: создание');
        render();
      });
      return;
    }
    // импорт поверх персонажа: после него и после «Вернуть» лист открывается заново из записанного
    if (b.dataset.act === 'charimp') {
      const cid = state.char && state.char.id;
      if (!cid || !G$.importOver || !charOwn(state.char)) return;
      await flushAll();
      await G$.importOver(cid, async c => {
        if (state.view === 'char' && state.char && state.char.id === c.id) await go('char', { charId: c.id, tab: state.tab, char: null });
      });
      return;
    }
    if (b.dataset.act === 'choices' || b.dataset.act === 'next') {
      // окно «Проверка правил» открывается только живым щелчком или с клавиатуры по кнопке в фокусе; программные клики его не вызывают
      if (e.detail === 0 && !b.matches(':focus-visible')) return;
      const sv = () => {
        snap(state.char);
        Chars.save(state.char);
        render();
      };
      return b.dataset.act === 'next' ? Rules.next(state.char, state.sys, sv) : Rules.choices(state.char, state.sys, sv);
    }
    if (b.dataset.act === 'undo') return undoChar(-1);
    if (b.dataset.act === 'redo') return undoChar(1);
    if (b.dataset.act === 'print') return sheetPdf(state.char, state.sys);
    if (b.dataset.bpdf) return printSheet({ c: state.bchar, S: state.sys, t: state.bt, blank: true, name: 'Бланк ' + state.sys.name });
    if (b.dataset.bpaper) return printSheet({ c: state.bchar, S: state.sys, t: state.bt, blank: true, paper: true });
    if (b.dataset.bsave) {
      const n = tplCopy(state.bt);
      n.kind = state.tplKind;
      n.system = state.sys.id;
      if (!state.btSaved && /^Печать A4/.test(n.name)) n.name = 'Мой бланк';
      await api.tplSave(n);
      state.bt = n;
      state.btSaved = true;
      toast('Сохранено в «Мои»');
      return render();
    }
  }
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyP' && state.view === 'char') {
    e.preventDefault();
    sheetPdf(state.char, state.sys);
  }
});
document.title = APP.name;
if (new URLSearchParams(location.search).get('player')) {
  document.title = APP.name + ' — стол для игроков';
  needIn($('#view'), 'table', ({ Table }) => Table.openPlayer($('#view')));
} else
  Promise.all([
    Rules.load(),
    Lore.load(),
    Icons.load(),
    Sys.boot(),
    api.kvGet('sheet-themes', []).then(l => {
      G$.USER_THEMES = l || [];
    }),
    api.kvGet('ui-themes', []).then(l => {
      G$.UI_THEMES = l || [];
    }),
    api.kvGet('ui-view', null).then(v => {
      if (v)
        Object.assign(UI, {
          dense: v.dense !== false,
          hideTabs: v.hideTabs || [],
          sheetTabs: v.sheetTabs || {},
          fold: v.fold || {},
          pins: v.pins || {},
        });
      uiApply();
    }),
  ])
    .catch(() => {})
    .finally(async () => {
      await go('home');
      // вкладки: восстановить прошлые или открыть место, с которым пришло вынесенное окно
      await Tabs.initTabs({
        state,
        NAV,
        navSnap,
        navTo,
        loreWhere: Lore.where,
        chronWhere: () => (G$.Chron ? G$.Chron.where() : {}),
        book: id => Lore.book(id),
      });
      // приложение готово: тур, «Что нового» и другие удобства показываются после первого экрана
      document.dispatchEvent(new CustomEvent('vtt-ready'));
    });

// ?nodbg=1 выключает это и в браузере: так обход кнопок проверяет страницу в том же виде, что у пользователя.
// Для проверок (страница в браузере без приложения или запуск с ?dbg=1) имена модулей доступны как глобальные: сценарии обращаются к state, Table, Sys и т. д.
if (
  (!(window.api && window.api.desktop) && !new URLSearchParams(location.search).has('nodbg')) ||
  new URLSearchParams(location.search).has('dbg')
)
  for (const k of Object.keys(G$))
    if (!(k in window)) Object.defineProperty(window, k, { get: () => G$[k], set: v => (G$[k] = v), configurable: true });
// Подсказки у кнопок без подписи (−, +, ×, ‹, ›, ячейки запаса): у кнопки-значка всегда есть title и aria-label.
// Кнопки рисуют разные модули, поэтому подпись ставится в одном месте — после любой перерисовки.
{
  const NAMES = {
    '−': 'Меньше',
    '-': 'Меньше',
    '–': 'Меньше',
    '+': 'Больше',
    '×': 'Убрать',
    '‹': 'Назад',
    '›': 'Вперед',
    Ж: 'Жирный',
    К: 'Курсив',
  };
  const label = b => {
    const t = b.textContent.trim();
    if (NAMES[t]) return NAMES[t];
    if (!t && b.classList.contains('x')) return 'Убрать';
    if (b.classList.contains('pip')) return t ? 'Ячейка ' + t : 'Ячейка: отметить или снять';
    return '';
  };
  let timer = 0;
  // кнопка-значок (без подписи или с одним знаком) с подсказкой title: имя для читалки — та же подсказка без сочетания клавиш
  const short = b => b.textContent.trim().length <= 3;
  const sweep = () => {
    timer = 0;
    document.querySelectorAll('button:not([title]):not([aria-label])').forEach(b => {
      const n = label(b);
      if (!n) return;
      b.setAttribute('aria-label', n);
      // у «−» и «+» — только имя для читалки (всплывающее «Меньше» не нужно, решение автора 14.12.2026); у остальных значков —
      // подсказка ui-tip.js
      if (n !== 'Меньше' && n !== 'Больше' && !b.dataset.tip) b.dataset.tip = n;
    });
    document.querySelectorAll('button[title]:not([aria-label]):not([aria-labelledby])').forEach(b => {
      if (!short(b)) return;
      const n = b.title.replace(/\s*\((?:Ctrl|Alt|Shift|Esc|Enter|F\d)[^()]*\)\s*$/, '').trim();
      if (n) b.setAttribute('aria-label', n);
    });
  };
  // подсказка при фокусе с клавиатуры — общая ui-tip.js (значки с data-tip; title значков она переводит в data-tip сама)
  if (typeof MutationObserver !== 'undefined')
    new MutationObserver(() => {
      if (!timer) timer = setTimeout(sweep, 120);
    }).observe(document.body, { childList: true, subtree: true });
}
window.VTT = G$;
lazyInit();
// окно игроков: экрана ведущего нет (gmscreen.js ленивый и в этом окне не грузится)
if (/[?&]player=/.test(location.search)) $('#gmsBtn') && $('#gmsBtn').remove();

// шапка стола: название открытой кампании и «Подготовка» (столы у кампаний свои: сцены хранят s.camp)
function tableCrumbs() {
  const T = G$.Table;
  if (state.view !== 'table' || !T || !T.now) return;
  const st0 = T.now().store || {},
    B = st0.camp && G$.Lore && G$.Lore.book(st0.camp);
  crumbs(['Стол', B ? B.name : 'Без кампании', ...(G$.Prep && G$.Prep.on() ? ['Подготовка'] : [])]);
}
// кампания сменилась на самом столе (список «Кампания» во вкладке «Сцены»)
document.addEventListener('change', e => e.target.matches && e.target.matches('[data-tcamp]') && setTimeout(tableCrumbs, 50));
// кнопка «Home» справа в шапке экранов — только в «Старом интерфейсе»: в новом на Home ведут логотип и меню (решение автора 14.12.2026: без дублей)
function homeBtn() {
  return G$.Qol && G$.Qol.get('oldUi') ? '<button type="button" class="btn ghost" data-go="home">Home</button>' : '';
}
// счетчик опыта в шапке персонажа (FoM2, PF2e)
document.addEventListener('change', async e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.cxp || !state.char) return;
  state.char.xp = Number(t.value) || 0;
  await Chars.save(state.char);
  toast('Опыт: ' + state.char.xp);
});
// общие обработчики интерфейса (ui-common.js)
initUi({ UI, go, render, state, uiFlip, uiSave });
Side = initSide({ state, go, render, TABS });

// «назад» и «вперед»: Alt+← и Alt+→, боковые кнопки мыши
document.addEventListener('keydown', e => {
  if (!e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '') || (e.target || {}).isContentEditable) return;
  e.preventDefault();
  navStep(e.key === 'ArrowLeft' ? -1 : 1);
});
document.addEventListener('mouseup', e => {
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    navStep(e.button === 3 ? -1 : 1);
  }
});
navPaint();

// Несколько окон (вкладки, вынесенные в окна) работают с одними файлами. Уходя из окна, оно сразу пишет
// все отложенные сохранения; возвращаясь — перечитывает данные, если за это время их поменяло другое окно.
// final — окно уходит совсем (закрытие, перезагрузка, вынос вкладки): поле с фокусом теряет его (его change успевает
// записаться), правка листа («Править») завершается с сохранением, как при переходе на другой экран.
// Все записи запускаются сразу, без ожидания друг друга: при beforeunload успевают уйти только начатые синхронно.
async function flushAll({ final = false } = {}) {
  const jobs = [];
  let edited = false;
  if (final) {
    const a = document.activeElement;
    if (a && a !== document.body && typeof a.blur === 'function') a.blur();
    if (Sheet.editing()) {
      Sheet.edit(false);
      state.editSnap = null;
      edited = true;
      if (state.char) {
        clearTimeout(saveT);
        saveT = null;
        snap(state.char);
        jobs.push(Chars.save(state.char));
      }
    }
  }
  if (state.view === 'char' && state.char && saveT) {
    clearTimeout(saveT);
    saveT = null;
    jobs.push(Chars.save(state.char));
  }
  for (const m of [G$.Table, G$.Maps, Lore, G$.Sound, G$.GmScreen, G$.Gurps, G$.RTables, G$.Chat])
    try {
      if (m && m.flush) jobs.push(m.flush());
    } catch (e) {
      /* сбой одного модуля не мешает записи остальных */
    }
  await Promise.all(jobs.map(p => Promise.resolve(p).catch(() => {})));
  if (edited) await render();
}
// подсказка с кнопкой действия; висит дольше обычной
const inField = () => {
  const a = document.activeElement;
  return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
};
// данные поменяли в другом окне, а здесь идет правка: перечитывание ждет кнопки «Перечитать» или следующего фокуса
let staleWait = false,
  staleBusy = false;
async function staleReload() {
  staleWait = false;
  // отложенное сохранение листа держит старую копию: после перечитывания оно затерло бы правки другого окна
  clearTimeout(saveT);
  saveT = null;
  // «Перечитать» во время правки листа — правка отменяется (иначе go() сохранил бы старую копию)
  if (Sheet.editing()) {
    Sheet.edit(false);
    state.editSnap = null;
  }
  await Lore.reload();
  if (G$.RTables && G$.RTables.reload) G$.RTables.reload();
  // партия и история версий тоже держат копию в памяти окна: иначе прежняя записалась бы поверх (аудит сохранения, пп. 1 и 6)
  if (G$.Party && G$.Party.reload) await G$.Party.reload().catch(() => {});
  if (G$.Versions && G$.Versions.forget) G$.Versions.forget();
  // экран перечитывается на том же месте (персонаж, стол, карты — с диска)
  await navTo(Tabs.here() || navSnap());
  toast('Данные обновлены: их поменяли в другом окне');
}
if (!new URLSearchParams(location.search).get('player')) {
  addEventListener('blur', () => void flushAll());
  // оболочка просит дописать все перед закрытием окна или для проверки свежести в другом окне
  api.onFlush &&
    // why: 'close' — окно закрывается (правка листа сохраняется); 'stale' — другое окно хочет свежие данные
    api.onFlush(async why => {
      Tabs.keep();
      await flushAll({ final: why === 'close' });
    });
  addEventListener('focus', async () => {
    if (staleBusy) return;
    staleBusy = true;
    try {
      // оболочка сначала дожидается, пока остальные окна допишут свои сохранения
      const stale = await api.dataStale().catch(() => false);
      if (!stale && !staleWait) return;
      if (Sheet.editing() || inField()) {
        staleWait = true;
        return toastAct('Данные поменяли в другом окне, а здесь идет правка', 'Перечитать', () => void staleReload());
      }
      await staleReload();
    } finally {
      staleBusy = false;
    }
  });
}
