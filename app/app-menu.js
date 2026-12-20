// Общее меню в духе «Ведьмака 3» (решения автора 13.12.2026; предложение и макеты — notes/menu-witcher). Два вида (Qol uiMode):
// «А» — постоянная полоса разделов в шапке (по умолчанию, раздел «полоса разделов» ниже), «Б» — меню поверх экрана.
// Меню поверх экрана открывается клавишей Tab при обоих видах, кнопкой «Меню» — при «Б».
// Меню поверх экрана: клавиша Tab или кнопка «Меню» в шапке. Сверху сводка открытого персонажа (деньги, вес, дата, очки
// или уровень), в центре 7 разделов, под выбранным разделом подразделы и строка пояснения, снизу подсказки по клавишам.
// Каждый подраздел ведет в то, что уже есть: экран (go), вкладку персонажа (TABS), вкладку боковой панели стола,
// раздел лора, бестиарий, компендиум, таблицы, лавку, книгу заклинаний, книгу профессий. Своих функций у меню нет.
// Главная — это же меню, открытое на месте (home.js зовет MainMenu.homeHtml / homeMount): раздел «Персонажи» со списком,
// у остальных разделов — плитки подразделов. Игрок в сетевой игре видит урезанное меню (PLAYER ниже).
// Цвет выбранного — акцент оформления («Удобства» → «Акцент»: золото по умолчанию, бирюза; window.uiLook.getAcc),
// без модуля оформления и в «Старом интерфейсе» — Qol menuColor; body[data-mnuc], токены — assets/tokens/menu.css.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';
import { $, $$, esc, toast, uiIcon, h, HTM } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { gurpsy, sysCap } from './sys-ui.js';
import { Qol } from './qol.js';
import { Chars } from './data-io.js';
import { makeRow1, barIcons } from './menu-row1.js';

// разделы: ключ, название, значок
const SECS = [
  ['hero', 'Персонаж', 'character'],
  ['roster', 'Персонажи', 'u-characters'],
  // «Играть» = прежние «Стол» и «Сеть» (решение автора 14.12.2026): подразделы стола, потом сетевой игры
  ['play', 'Играть', 'u-table'],
  ['world', 'Мир', 'u-lore'],
  ['comp', 'Компендиум', 'u-compendium'],
  ['tools', 'Инструменты', 'u-builder-item'],
];
// «Старый интерфейс» в «Удобствах»: меню выключено, главная прежняя (home.js)
const oldUi = () => !!Qol.get('oldUi');
// игрок в сетевой игре (подключен к ведущему и сам игру не ведет)
const isPlayer = () => {
  const N = G$.Net && G$.Net.status && G$.Net.status();
  return !!(N && N.client && N.client.on && !(N.host && N.host.on));
};
// дождаться элемента после перехода на экран (экраны рисуются не сразу)
const waitEl = (sel, ms = 4000) =>
  new Promise(res => {
    const t0 = Date.now();
    const f = () => {
      const e = document.querySelector(sel);
      if (e) return res(e);
      if (Date.now() - t0 > ms) return res(null);
      setTimeout(f, 40);
    };
    f();
  });
const go = (view, extra) => G$.go(view, extra);
const st = () => G$.state;
// открытый персонаж: тот, что сейчас загружен в приложение (лист открыт или был открыт последним)
const curChar = () => {
  const s = st();
  return s && s.char && s.char.id ? s.char : null;
};
// последний открытый персонаж (переживает перезапуск): «Персонаж» без открытого персонажа открывает его
const LAST = 'vtt:lastChar';
const lastId = () => {
  try {
    return localStorage.getItem(LAST) || '';
  } catch (e) {
    return '';
  }
};
function keepLast() {
  const c = curChar();
  if (!c || c.id === lastId()) return;
  try {
    localStorage.setItem(LAST, c.id);
  } catch (e) {
    /* нет хранилища: последний персонаж не запоминается */
  }
}
// кого открыть по «Персонажу», если лист не открыт: последнего открытого, единственного или выбор из списка;
// персонажей нет — «Персонажи» на главной с кнопкой «Новый персонаж»
async function heroPick() {
  const c = curChar();
  if (c) return c.id;
  const L = (await loadRoster()) || [];
  if (!L.length) {
    homeSec = 'roster';
    keepSec();
    await toHome();
    if (st().view === 'home') homeShow('roster');
    toast('Персонажей пока нет: создай первого кнопкой «Новый персонаж».');
    return '';
  }
  const id = lastId();
  if (id && L.some(x => x.id === id)) return id;
  if (L.length === 1) return L[0].id;
  return pickDlg(L);
}
// короткий список выбора персонажа (сначала недавно измененные)
function pickDlg(L) {
  return new Promise(res => {
    const top = L.slice(0, 8);
    const o = h(
      HTM`<div class="mdl ask mnu-pick"><div class="mdl-b"><h3>Какого персонажа открыть?</h3><div class="mnu-pickl">${top
        .map(
          (x, i) =>
            `<button type="button" class="btn ghost" data-pick="${i}"><b>${esc(x.name || 'Без имени')}</b>${x.system ? `<small>${esc(x.sysName || x.system)}</small>` : ''}</button>`
        )
        .join(
          ''
        )}</div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-pick="all">Все персонажи</button><button type="button" class="btn ghost sm" data-pick="no">Отмена</button></div></div></div>`
    );
    document.body.appendChild(o);
    dlgOpen(o, o.firstElementChild, { label: 'Выбор персонажа' });
    const done = v => {
      document.removeEventListener('keydown', key, true);
      dlgClose(o);
      o.remove();
      res(v);
    };
    const key = e => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      done('');
    };
    document.addEventListener('keydown', key, true);
    o.addEventListener('click', async e => {
      const b = e.target.closest('[data-pick]');
      if (!b && e.target !== o) return;
      const v = b ? b.dataset.pick : 'no';
      if (v === 'all') {
        done('');
        homeSec = 'roster';
        keepSec();
        await toHome();
        if (st().view === 'home') homeShow('roster');
        return;
      }
      done(v === 'no' ? '' : top[+v].id);
    });
    const f = o.querySelector('[data-pick="0"]');
    if (f) f.focus();
  });
}
// ---------- переходы ----------
async function charTab(c, tab) {
  if (st().view !== 'char' || st().tab !== tab || st().char !== c) await go('char', { charId: c.id, tab });
}
async function tableTab(k) {
  if (st().view !== 'table') await go('table');
  const b = await waitEl(`[data-ttab="${k}"]`);
  if (!b) return;
  if (!(b.classList.contains('on') && !document.querySelector('.tb.no-r'))) b.click();
}
async function toHome() {
  if (st().view !== 'home') await go('home');
  else await G$.render();
}
async function homeCamp(k) {
  G$.homeState.camp = k;
  homeSec = 'roster';
  keepSec();
  await toHome();
}
// книга лора для раздела мира: мир кампании открытого персонажа, сама кампания, потом любой мир с таким разделом.
// Игрок видит только копии книг от ведущего (в них уже только открытые ему записи)
function worldBook(cat) {
  const L = G$.Lore;
  if (!L) return null;
  const all = (L.books() || []).map(b => L.book(b.id)).filter(Boolean),
    pool = isPlayer() ? all.filter(b => b.net) : all,
    c = curChar(),
    camp = c && c.campId && L.book(c.campId),
    cand = [];
  if (camp && (!isPlayer() || camp.net)) {
    if (camp.parent && !isPlayer()) cand.push(L.book(camp.parent));
    cand.push(camp);
  }
  cand.push(...pool.filter(b => b.kind === 'setting'), ...pool);
  return cand.find(b => b && (!cat || (b.cats || []).includes(cat))) || null;
}
async function worldCat(cat) {
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure();
  let b = worldBook(cat);
  // справочники миров по умолчанию ставятся при первом открытии лора: тогда книга появится после него
  if (!b) {
    await go('lore');
    b = worldBook(cat);
  }
  if (!b) return toast(`Раздела «${cat}» нет ни в одной книге лора. Открыта библиотека лора.`);
  await go('lore', { loreBook: b.id, lorePage: null });
  const t = await waitEl(`[data-lcat="${CSS.escape(cat)}"]`);
  if (t && !t.classList.contains('on')) t.click();
}
// ---------- подразделы ----------
// k — ключ, n — название, d — пояснение (одна строка под подразделами), run — что сделать;
// go2, foe, pick, comp — те же отметки, что у прежних плиток главной: главная обрабатывает их сама (home.js)
function subsOf(sec) {
  const P = isPlayer(),
    c = curChar(),
    S = st().sys;
  if (sec === 'hero') {
    // лист не открыт: те же вкладки, сначала откроется последний открытый персонаж (heroPick)
    if (!c)
      return [
        ['sheet', 'Лист', 'Лист персонажа'],
        ['chron', 'Хроника', 'Хроника персонажа'],
        ['wizard', 'Создание', 'Создание и проверка правил'],
        ['texts', 'Backstory', 'Биография, внешность и заметки персонажа'],
        ['layout', 'Макет', 'Макет листа и оформление'],
        ['export', 'Экспорт', 'Экспорт персонажа'],
      ].map(([k, n, d]) => ({
        k,
        n,
        d: d + ': откроется последний открытый персонаж.',
        run: async () => {
          const id = await heroPick();
          if (id) await go('char', { charId: id, tab: k });
        },
      }));
    const nm = c.name || 'без имени',
      g = gurpsy(c.system),
      T = id => (G$.TABS || []).some(t => t[0] === id);
    return [
      { k: 'sheet', n: 'Лист', d: `Откроется лист персонажа «${nm}».`, tab: 'sheet', run: () => charTab(c, 'sheet') },
      g && {
        k: 'inv',
        n: 'Инвентарь',
        d: `Манекен со слотами, сетка вещей, вес и деньги: лист «${nm}» в новом виде.`,
        // вид листа меняется без переключателя на листе (он только в «Макете»)
        run: async () => {
          if (c.view !== 'witcher' && G$.GSheet) {
            G$.GSheet.setView(c, 'witcher');
            await Chars.save(c);
          }
          await go('char', { charId: c.id, tab: 'sheet' });
        },
      },
      g && {
        k: 'magic',
        n: 'Магия',
        d: 'Книга заклинаний персонажа: школы, поиск и сотворение.',
        run: () => G$.SpellBook && G$.SpellBook.open(c.id),
      },
      sysCap(S, 'crafts') && {
        k: 'craft',
        n: 'Ремесло',
        d: 'Книга профессий: рецепты, материалы и изготовление вещей.',
        run: () => G$.ProfWin && G$.ProfWin.open({ dataset: { cid: c.id } }),
      },
      T('chron') && {
        k: 'chron',
        n: 'Хроника',
        d: 'Записи о приключениях персонажа по дням.',
        tab: 'chron',
        run: () => charTab(c, 'chron'),
      },
      {
        k: 'wizard',
        n: 'Создание',
        d: 'Пошаговое создание и развитие персонажа с проверкой правил.',
        tab: 'wizard',
        run: () => charTab(c, 'wizard'),
      },
      {
        k: 'texts',
        n: 'Backstory',
        d: 'Биография, внешность, заметки и другие тексты персонажа.',
        tab: 'texts',
        run: () => charTab(c, 'texts'),
      },
      { k: 'layout', n: 'Макет', d: 'Какие блоки стоят на листе и в каком порядке.', tab: 'layout', run: () => charTab(c, 'layout') },
      { k: 'look', n: 'Оформление', d: 'Макет → Оформление: тема, фон, шрифты и картинки листа.', run: () => charTab(c, 'look') },
      {
        k: 'export',
        n: 'Экспорт',
        d: 'Файл персонажа, PDF, печать и перенос в другие программы.',
        tab: 'export',
        run: () => charTab(c, 'export'),
      },
    ].filter(Boolean);
  }
  if (sec === 'roster') {
    const L = G$.Lore,
      camps = L ? [...new Set((L.books() || []).filter(b => b.kind === 'campaign').map(b => b.name))].filter(Boolean).sort() : [];
    return [
      { k: 'all', n: 'Все', d: 'Все персонажи на главной: поиск, сортировка, импорт и резервная копия.', run: () => homeCamp('') },
      ...camps.map(n => ({ k: 'c:' + n, n, d: `Персонажи кампании «${n}», ее стол, лор и хроника.`, run: () => homeCamp(n) })),
      camps.length && { k: '-', n: 'Без кампании', d: 'Персонажи, которые не привязаны ни к одной кампании.', run: () => homeCamp('-') },
      {
        k: 'trash',
        n: 'Корзина',
        d: 'Удаленные персонажи: вернуть или удалить навсегда.',
        run: async () => {
          await homeCamp(G$.homeState.camp || '');
          const b = await waitEl('#hTrash', 1500);
          if (b) b.click();
          else toast('Корзина пуста: удаленных персонажей нет.');
        },
      },
    ].filter(Boolean);
  }
  if (sec === 'play') {
    const part = k => () => go('net', { netPart: k });
    const tbl = [
      { k: 'open', n: 'Стол', d: 'Стол в том виде, в каком ты его оставил.', go2: 'table', run: () => go('table') },
      !P && { k: 'scenes', n: 'Сцены', d: 'Список сцен, что видят игроки, настройки сцены.', run: () => tableTab('scenes') },
      { k: 'combat', n: 'Бой', d: 'Очередь хода и инициатива.', run: () => tableTab('combat') },
      { k: 'actors', n: 'Персонажи', d: 'Окно персонажа; персонажа можно перетащить на карту.', run: () => tableTab('actors') },
      {
        k: 'journal',
        n: 'Журналы',
        d: P ? 'Записки партии.' : 'Записи кампании, хроника, нити и часы.',
        run: () => tableTab('journal'),
      },
      { k: 'music', n: 'Музыка', d: P ? 'Громкость музыки ведущего.' : 'Плейлисты и громкость.', run: () => tableTab('music') },
    ].filter(Boolean);
    // сетевая игра: каждый подраздел открывает свою часть экрана (state.netPart, net.js)
    if (P) return [...tbl, { k: 'conn', n: 'Подключение', d: 'Подключиться к ведущему или отключиться.', run: part('') }];
    return [
      ...tbl,
      { k: 'host', n: 'Провести игру', d: 'Открыть игру для игроков: пароль, кампания, туннель.', run: part('host') },
      {
        k: 'prep',
        n: 'Подготовка',
        d: 'Стол кампании без игроков и без сервера: сцены, токены, заметки до игры.',
        run: () => G$.Prep && G$.Prep.pick(),
      },
      { k: 'join', n: 'Подключиться', d: 'Подключиться к игре другого ведущего.', run: part('join') },
      { k: 'players', n: 'Игроки', d: 'Кто за столом и что им открыто.', run: part('players') },
    ];
  }
  if (sec === 'world') {
    const cat = (k, n, d) => ({ k, n, d, run: () => worldCat(k === 'beast' ? 'Существа' : n) });
    return [
      {
        k: 'lib',
        n: 'Библиотека',
        d: P ? 'Книги лора, которые открыл ведущий.' : 'Все миры и кампании.',
        go2: 'lore',
        run: () => go('lore'),
      },
      cat('places', 'Места', 'Города, области, подземелья и другие места мира.'),
      cat('folk', 'Народы', 'Расы и народы мира.'),
      cat('fac', 'Фракции', 'Союзы, гильдии, ордены и их связи.'),
      cat('gods', 'Боги и культы', 'Боги, культы и их служители.'),
      cat('hist', 'История', 'События прошлого и хронология мира.'),
      cat('items', 'Предметы', 'Особые вещи и артефакты.'),
      {
        k: 'beast',
        n: 'Бестиарий',
        d: 'Существа мира: записи лора с числами для боя.',
        run: () => (G$.Bestiary ? G$.Bestiary.open() : worldCat('Существа')),
      },
      {
        k: 'chron',
        n: 'Хроника',
        d: 'Сессии, хронология и связи кампании.',
        run: () => {
          const b = curChar() && curChar().campId;
          return go('chron', b ? { chronBook: b } : {});
        },
      },
    ];
  }
  if (sec === 'comp') {
    const R = () => G$.Rules;
    return [
      { k: 'rules', n: 'Правила', d: 'Поиск по правилам, пакетам и своим правилам (Ctrl+Q).', comp: 1, run: () => R().compendium() },
      {
        k: 'books',
        n: 'Книги',
        d: 'Книги GURPS из твоих PDF: где лежат файлы и сдвиг страниц.',
        run: async () => {
          if (st().view !== 'about') await go('about');
          const s = await waitEl('#booksSet');
          // настройки по группам (settings-ui.js): сначала показать группу и раскрыть блок
          if (s && G$.SetUi) G$.SetUi.reveal(s);
          else if (s) s.scrollIntoView({ block: 'start' });
        },
      },
      { k: 'spells', n: 'Заклинания', d: 'Заклинания системы в компендиуме.', run: () => R().compendium('', 'spell') },
      {
        k: 'shop',
        n: 'Лавка',
        d: c ? `Покупка снаряжения для персонажа «${c.name || 'без имени'}».` : 'Снаряжение системы. Открой персонажа, чтобы покупать.',
        run: async () => {
          if (!c) return R().compendium('', 'item');
          await charTab(c, 'sheet');
          const b = await waitEl('[data-shopgo]', 2500);
          return b ? b.click() : R().compendium('', 'item');
        },
      },
      {
        k: 'tables',
        n: 'Таблицы',
        d: 'Случайные таблицы ведущего: встречи, добыча, погода, слухи.',
        run: () => G$.Qol && G$.Qol.run('tables'),
      },
    ];
  }
  if (sec === 'tools') {
    const blank = {
      k: 'blank',
      n: 'Пустой бланк',
      d: 'Лист под себя для любой системы: распечатать или сохранить PDF с полями.',
      pick: 'builder',
      run: async () => {
        homeSec = 'tools';
        keepSec();
        await toHome();
        const b = await waitEl('[data-pick="builder"]');
        if (b) b.click();
      },
    };
    const tok = { k: 'tokens', n: 'Токены', d: 'Мастерская токенов: токен из любой картинки.', go2: 'tokens', run: () => go('tokens') };
    if (P) return [tok, blank];
    return [
      { k: 'maps', n: 'Картограф', d: 'Карты мира и регионов, боевые карты и подземелья.', go2: 'maps', run: () => go('maps') },
      tok,
      {
        k: 'foe',
        n: 'Враги',
        d: 'Конструктор врагов GURPS и АвПП: звери, нежить, бойцы.',
        foe: 1,
        run: () => G$.FoeMaker && G$.FoeMaker.open(),
      },
      { k: 'gurps', n: 'Мастерская GURPS', d: 'Свои черты, навыки, заклинания и снаряжение.', go2: 'gurps', run: () => go('gurps') },
      blank,
      {
        k: 'music',
        n: 'Музыка',
        d: 'Окно звука: плейлисты, обстановка и эффекты из твоих файлов.',
        snd: 1,
        run: () => G$.Sound && G$.Sound.panel && G$.Sound.panel(),
      },
      { k: 'mass', n: 'Массовый бой', d: 'Армии, отряды и раунды боя по GURPS Mass Combat.', go2: 'mass', run: () => go('mass') },
      // «Системы и пакеты» — в настройках (решение автора 14.12.2026): группа «Системы и пакеты» в settings-ui.js
    ];
  }
  return [];
}
// раздел недоступен — пояснение; «Персонаж» доступен всегда: без открытого листа он откроет последнего персонажа (heroPick)
const secOff = () => '';
// раздел и подраздел по текущему экрану
function hereOf() {
  const s = st(),
    v = s.view;
  if (v === 'char') return ['hero', s.tab === 'sheet' && curChar() && curChar().view === 'witcher' ? 'inv' : s.tab];
  if (v === 'home' && homeSec !== 'roster') return [homeSec, ''];
  if (v === 'home') return ['roster', G$.homeState.camp === '-' ? '-' : G$.homeState.camp ? 'c:' + G$.homeState.camp : 'all'];
  if (v === 'table') return ['play', 'open'];
  if (v === 'lore') return ['world', 'lib'];
  if (v === 'chron') return ['world', 'chron'];
  if (v === 'net') return ['play', s.netPart || (isPlayer() ? 'conn' : 'host')];
  if (v === 'about' || v === 'systems') return ['comp', ''];
  const T = { maps: 'maps', tokens: 'tokens', gurps: 'gurps', mass: 'mass', builder: 'blank' };
  if (T[v]) return ['tools', T[v]];
  return [curChar() ? 'hero' : 'roster', ''];
}
// ---------- сводка персонажа ----------
// числа сводки: деньги, строка нагрузки, очки (GURPS, АвПП) или уровень и опыт (D&D, PF2e), дата в игре.
// Общие для меню поверх экрана и второй строки полосы разделов
let invMod = null;
async function sumData(c) {
  const S = st().sys,
    D = c.data || {},
    r = { money: '', load: '', wt: '', pts: null, lvl: null, date: '' },
    G = G$.GURPS4;
  if (gurpsy(c.system) && G && S) {
    // те же числа, что в верхней строке вида «Инвентарь» (sheet-gurps-inv.js): деньги, вес и нагрузка, очки
    try {
      if (!invMod) invMod = await import('./sheet-gurps-inv.js').catch(() => ({}));
      const K = G.calc(D);
      r.money = invMod.wvMoney
        ? invMod.wvMoney(G, S, D)
        : G.mrule(S)
          ? G.coins(Number(D.money) || 0)
          : '$' + (Math.round(((Number(D.money) || 0) + (G.Purse ? G.Purse.sum(D) : 0)) * 100) / 100).toLocaleString('ru-RU');
      if (invMod.wvLoad) r.load = invMod.wvLoad(G, S, D, K);
      else if (K.wt != null) r.wt = G.wf(S, D, K.wt);
      if (K.pts) r.pts = { tot: K.pts.start + K.pts.earned, left: K.pts.left };
    } catch (e) {
      console.warn('меню: сводка персонажа', e);
    }
  } else {
    const lv = Array.isArray(D.hist) ? D.hist.length : Number(D.level) || 0;
    if (lv) r.lvl = { lv, xp: Number(D.xp) || 0 };
  }
  const CP = G$.Campaign;
  if (CP && c.calendar) {
    try {
      r.date = CP.dateText(CP.calendarOf(S, c.campId), c.calendar);
    } catch (e) {
      /* календарь не прочитался: без даты */
    }
  }
  return r;
}
async function topHtml() {
  const c = curChar(),
    S = st().sys;
  if (!c)
    return `<div class="mnu-who"><span class="mnu-ava">${uiIcon('u-characters')}</span><div><b>VTT Workshop</b><small>Персонаж не открыт. Выбери его в разделе «Персонажи», и здесь появятся его деньги, вес и очки.</small></div></div>`;
  const ini = esc(
      (c.name || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    ),
    sub = [S && S.name, c.campaign && `кампания «${c.campaign}»`].filter(Boolean).join(' · ');
  const h = `<div class="mnu-who"><span class="mnu-ava">${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : ini}</span><div><b>${esc(c.name || 'Без имени')}</b>${
    sub ? `<small>${esc(sub)}</small>` : ''
  }</div></div>`;
  const r = await sumData(c),
    chips = [];
  let lvl = '';
  if (r.money) chips.push(`<span class="mnu-chip" data-tip="Деньги">${uiIcon('u-coins')}<b>${esc(r.money)}</b></span>`);
  if (r.load) chips.push(`<span class="mnu-chip mnu-load">${r.load}</span>`);
  else if (r.wt) chips.push(`<span class="mnu-chip" data-tip="Вес с собой">${uiIcon('u-weight')}<b>${esc(r.wt)}</b></span>`);
  if (r.pts) {
    const { tot, left } = r.pts;
    lvl = `<div class="mnu-lvl"><span>Очки</span><big>${tot}</big><div><div class="mnu-bar" role="img" aria-label="Потрачено ${tot - left} из ${tot}"><i style="width:${
      tot ? Math.max(0, Math.min(100, ((tot - left) / tot) * 100)) : 0
    }%"></i></div><small>${left < 0 ? `перерасход ${-left}` : `осталось ${left}`}</small></div></div>`;
  } else if (r.lvl)
    lvl = `<div class="mnu-lvl"><span>Уровень</span><big>${r.lvl.lv}</big><div><small>опыт: ${r.lvl.xp}</small></div></div>`;
  if (r.date) chips.push(`<span class="mnu-chip mnu-date" data-tip="Дата в игре">${uiIcon('u-calendar')}${esc(r.date)}</span>`);
  return h + chips.join('') + '<span class="sp"></span>' + lvl;
}
// ---------- счетчики ----------
// только то, что уже считает приложение: замечания «Создания» (как значок на вкладке листа), число персонажей
// (список главной), записи раздела в книге лора
let roster = null; // список персонажей (api.charList) — обновляется при открытии меню и смене экрана
const loadRoster = () =>
  (typeof api !== 'undefined' && api.charList ? api.charList() : Promise.resolve(null))
    .then(l => (roster = Array.isArray(l) ? l : null))
    .catch(() => null);
function wizBad() {
  const c = curChar(),
    S = st().sys;
  if (!c || !S) return 0;
  // на листе число уже посчитано для значка вкладки «Создание»
  const b = st().view === 'char' && document.querySelector('#topAct [data-tab="wizard"] .badge');
  if (b) return Number(b.textContent) || 0;
  try {
    return G$.Rules ? G$.Rules.pending(S, c).bad.length : 0;
  } catch (e) {
    return 0;
  }
}
const worldCnt = cat => {
  const b = worldBook(cat);
  return b ? (b.pages || []).filter(p => p.cat === cat).length : 0;
};
const WCAT = {
  places: 'Места',
  folk: 'Народы',
  fac: 'Фракции',
  gods: 'Боги и культы',
  hist: 'История',
  items: 'Предметы',
  beast: 'Существа',
};
// { n, bad } или null
function cntOf(sec, k) {
  if (sec === 'hero' && k === 'wizard') {
    const n = wizBad();
    return n ? { n, bad: 1 } : null;
  }
  if (sec === 'roster' && roster) {
    const n =
      k === 'all'
        ? roster.length
        : k === '-'
          ? roster.filter(c => !c.campaign).length
          : k.startsWith('c:')
            ? roster.filter(c => c.campaign === k.slice(2)).length
            : 0;
    return n ? { n } : null;
  }
  if (sec === 'world' && WCAT[k]) {
    const n = worldCnt(WCAT[k]);
    return n ? { n } : null;
  }
  return null;
}
function secCnt(sec) {
  if (sec === 'hero') return cntOf('hero', 'wizard');
  if (sec === 'roster') return cntOf('roster', 'all');
  return null;
}
const cntHtml = x =>
  x ? `<small class="mnu-cnt${x.bad ? ' bad' : ''}"${x.bad ? ' data-tip="Замечаний по правилам"' : ''}>${x.n}</small>` : '';
// ---------- разметка ----------
const secBtn = (k, n, ic, on, cls, hm) => {
  const off = secOff(k);
  return `<button type="button" class="${cls}${on ? ' on' : ''}${off ? ' off' : ''}" role="tab" aria-selected="${on}" ${
    hm ? 'data-mnuhsec' : 'data-mnusec'
  }="${k}" tabindex="${on ? 0 : -1}"${off ? ` aria-disabled="true" data-tip="${esc(off)}"` : ''}>${uiIcon(ic)}<span>${n}</span>${cntHtml(secCnt(k))}</button>`;
};
const KEYS = `<div class="mnu-keys" aria-hidden="true"><span><kbd>Tab</kbd>Меню</span><span><kbd>←</kbd><kbd>→</kbd>Разделы</span><span><kbd>[</kbd><kbd>]</kbd>Подразделы</span><span><kbd>Enter</kbd>Открыть</span><span><kbd>Esc</kbd>Назад</span></div>`;
// ---------- меню поверх экрана ----------
const M = { el: null, sec: 'roster', sub: '', back: null, inert: [], main: null, key: false };
const isOpen = () => !!(M.el && M.el.isConnected);
function draw(focus) {
  if (!isOpen()) return;
  const L = subsOf(M.sec);
  if (!L.some(s => s.k === M.sub)) M.sub = L[0] ? L[0].k : '';
  const cur = L.find(s => s.k === M.sub);
  const off = secOff(M.sec);
  $('.mnu-secs', M.el).innerHTML = SECS.map(([k, n, ic]) => secBtn(k, n, ic, k === M.sec, 'mnu-sec')).join('');
  $('.mnu-subs', M.el).innerHTML = L.length
    ? L.map(
        s =>
          `<button type="button" class="mnu-sub${s.k === M.sub ? ' on' : ''}" data-mnusub="${esc(M.sec + '|' + s.k)}" aria-current="${s.k === M.sub ? 'true' : 'false'}" tabindex="${
            s.k === M.sub ? 0 : -1
          }">${esc(s.n)}${cntHtml(cntOf(M.sec, s.k))}</button>`
      ).join('')
    : '';
  $('.mnu-subs', M.el).setAttribute('aria-label', 'Подразделы: ' + (SECS.find(x => x[0] === M.sec) || [])[1]);
  $('.mnu-desc', M.el).textContent = off || (cur ? cur.d : '');
  if (focus === 'sec') {
    const b = $('.mnu-sec.on', M.el);
    if (b) b.focus();
  } else if (focus === 'sub') {
    const b = $('.mnu-sub.on', M.el);
    if (b) b.focus();
  }
}
async function open() {
  if (isOpen() || oldUi()) return;
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure().catch(() => null);
  if (!roster) await loadRoster();
  else void loadRoster().then(() => draw());
  const [s, sub] = hereOf();
  M.sec = secOff(s) ? 'roster' : s;
  M.sub = sub || '';
  M.back = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const el = document.createElement('div');
  el.className = 'mnu';
  el.id = 'mainMenu';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Меню');
  el.innerHTML = `<div class="mnu-bg" data-mnuclose="1"></div><div class="mnu-in"><div class="mnu-top">${await topHtml()}</div>\
<div class="mnu-mid"><div class="mnu-head"><h2>Меню</h2><span class="sp"></span><button type="button" class="x mnu-x mnu-help" data-mnuhelp="helpBtn" aria-label="Справка и горячие клавиши" data-tip="Справка и горячие клавиши">?</button><button type="button" class="x mnu-x mnu-set" data-mnuhelp="setBtn" aria-label="Настройки" data-tip="Настройки">${uiIcon(
    'u-settings'
  )}</button><button type="button" class="x mnu-x" data-mnuclose="1" aria-label="Закрыть меню" data-tip="Закрыть меню (Esc)">${uiIcon(
    'u-close'
  )}</button></div><div class="mnu-secs" role="tablist" aria-label="Разделы"></div><div class="mnu-subs" role="group"></div><p class="mnu-desc" aria-live="polite"></p></div>${KEYS}</div>`;
  if (isOpen()) return;
  M.el = el;
  document.body.append(el);
  M.inert = [...document.body.children].filter(x => x !== el && !x.inert && !/^(SCRIPT|STYLE|svg)$/i.test(x.tagName));
  M.inert.forEach(x => (x.inert = true));
  document.body.classList.add('mnu-open');
  const mb = $('#menuBtn');
  if (mb) mb.setAttribute('aria-expanded', 'true');
  draw('sec');
}
function close(keep) {
  if (!isOpen()) return;
  M.inert.forEach(x => (x.inert = false));
  M.inert = [];
  M.el.remove();
  M.el = null;
  document.body.classList.remove('mnu-open');
  const mb = $('#menuBtn');
  if (mb) mb.setAttribute('aria-expanded', 'false');
  if (!keep && M.back && M.back.isConnected) M.back.focus({ preventScroll: true });
  M.back = null;
}
async function runSub(sec, k) {
  const s = subsOf(sec).find(x => x.k === k);
  if (!s || secOff(sec)) return;
  close(true);
  try {
    await s.run();
  } catch (e) {
    console.error(e);
    toast('Не получилось открыть: ' + (e && e.message ? e.message : e), 'bad');
  }
  toMain();
}
// после выбора подраздела фокус — на главной области экрана (если подраздел сам не поставил фокус, например в открытое окно).
// Выбран с клавиатуры — следующий Tab идет по кнопкам экрана, а не открывает меню снова; щелчок мышью снимает эту отметку,
// дальше Tab открывает меню, как задумано
function toMain() {
  const a = document.activeElement;
  if (a && a !== document.body) return;
  const v = document.getElementById('view');
  if (!v) return;
  v.focus({ preventScroll: true });
  M.main = M.key && document.activeElement === v ? v : null;
}
addEventListener('pointerdown', () => ((M.main = null), (M.key = false)), true);
addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ' ? (M.key = true) : null), true);
const stepSec = d => {
  const L = SECS.map(x => x[0]).filter(k => !secOff(k));
  let i = L.indexOf(M.sec);
  i = (i + d + L.length) % L.length;
  M.sec = L[i];
  M.sub = '';
  draw('sec');
};
const stepSub = d => {
  const L = subsOf(M.sec);
  if (!L.length) return;
  let i = L.findIndex(s => s.k === M.sub);
  i = (i + d + L.length) % L.length;
  M.sub = L[i].k;
  draw('sub');
};
// Tab открывает меню, если фокус не в поле ввода, не в редакторе, не в окне и не идет обход кнопок клавиатурой
const editable = a => a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
function tabBlocked() {
  const a = document.activeElement;
  if (editable(a)) return true;
  if (document.querySelector('[aria-modal="true"], .mdl, .modal, #jump, #findBar, dialog[open]')) return true;
  // боковая панель стола — не окно: после щелчка по ее кнопке Tab открывает меню, а не ходит по кнопкам панели
  // (замечание автора 20.12.2026: «у игрока таб поломался и начал вкладки мотать»); обход с клавиатуры — правило ниже
  if (a && a.closest && a.closest('[role="dialog"], .qwin, .bf-win, .h-menu, [role="menu"]')) return true;
  // фокус поставлен на экран после выбора подраздела: Tab — к первой кнопке экрана
  if (a && a === M.main) return true;
  // обход кнопок с клавиатуры: Tab идет к следующей кнопке, как обычно. Прежде признаком был :focus-visible, но Chrome
  // ставит его при любом нажатии клавиши: после щелчка мышью по кнопке Tab навсегда переставал открывать меню и ходил
  // по кнопкам (замечание автора 20.12.2026). Теперь — только если до этого Tab уже ходил по кнопкам, а не мышь
  if (a && a !== document.body && kbNav) return true;
  return false;
}
// фокус пришел обходом с клавиатуры (Tab прошел к кнопке), а не щелчком мыши или касанием
let kbNav = false;
addEventListener('pointerdown', () => (kbNav = false), true);
addEventListener(
  'keydown',
  e => {
    const mod = e.ctrlKey || e.metaKey || e.altKey;
    if (isOpen()) {
      const a = document.activeElement,
        k = e.key;
      let used = true;
      // кнопки заголовка («?», «Настройки», «Закрыть») и сводки: Tab ходит по ним как обычно (попасть к ним — Shift+Tab)
      if (k === 'Tab' && !mod && a && a.closest && a.closest('.mnu-head, .mnu-top')) used = false;
      else if ((k === 'Tab' && !mod && !e.shiftKey) || k === 'Escape') close();
      else if (k === 'ArrowLeft' && !mod) stepSec(-1);
      else if (k === 'ArrowRight' && !mod) stepSec(1);
      else if ((e.code === 'BracketLeft' || k === 'ArrowUp') && !mod) stepSub(-1);
      else if ((e.code === 'BracketRight' || k === 'ArrowDown') && !mod) stepSub(1);
      else if ((k === 'Enter' || k === ' ') && a && a.dataset && a.dataset.mnusec !== undefined) runSub(M.sec, M.sub);
      else used = false;
      if (used) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    if (e.key !== 'Tab' || mod || e.shiftKey || e.defaultPrevented) return;
    // на главной меню уже открыто на месте: Tab ходит по странице как обычно (первой — «Перейти к содержимому»)
    if (oldUi() || (st() && st().view === 'home') || tabBlocked()) return void (kbNav = true);
    e.preventDefault();
    e.stopImmediatePropagation();
    open();
  },
  true
);
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-mnuclose], [data-mnuhelp], [data-mnusec], [data-mnusub], [data-mnuhsec], #menuBtn');
  if (!t) return;
  if (t.id === 'menuBtn') return void (isOpen() ? close() : open());
  if (t.dataset.mnuclose) return void close();
  // кнопки шапки, которых на узком экране в виде «А» нет: «?» (справка) и «Настройки» — в заголовке меню
  if (t.dataset.mnuhelp) {
    close(true);
    const h = document.getElementById(t.dataset.mnuhelp);
    return void (h && h.click());
  }
  if (t.dataset.mnusec !== undefined) {
    if (secOff(t.dataset.mnusec)) {
      $('.mnu-desc', M.el).textContent = secOff(t.dataset.mnusec);
      return;
    }
    M.sec = t.dataset.mnusec;
    M.sub = '';
    return void draw('sec');
  }
  // раздел полосы ведет на свой экран; раздел главной — то же, но плитки «Компендиума» и «Инструментов» открываются на месте
  if (t.dataset.mnuhsec !== undefined) return void (t.closest('#mnuBar') ? barGo(t.dataset.mnuhsec) : homeShow(t.dataset.mnuhsec, true));
  if (t.dataset.mnusub) {
    const [sec, k] = t.dataset.mnusub.split('|');
    if (isOpen()) M.sub = k;
    return void runSub(sec, k);
  }
});
// пояснение подраздела под указателем
document.addEventListener('pointerover', e => {
  const t = e.target.closest && e.target.closest('.mnu-sub[data-mnusub]');
  if (!t || !isOpen()) return;
  const [sec, k] = t.dataset.mnusub.split('|'),
    s = subsOf(sec).find(x => x.k === k);
  if (s) $('.mnu-desc', M.el).textContent = s.d;
});
// ---------- главная = открытое меню ----------
// раздел главной живет, пока главная на экране: при каждом новом приходе на главную выбраны «Персонажи»
// (homeNext — раздел для следующего прихода: «Пустой бланк» из меню открывает выбор системы в «Инструментах»)
let homeSec = 'roster',
  homeNext = '';
const keepSec = () => (homeNext = homeSec);
// разделы сверху главной; подразделы «Персонажи» — вкладки кампаний (#ctabs, рисует home.js), у других — плитки
function homeHtml() {
  // старая разметка главной еще на месте — главная перерисовывается, раздел остается; иначе — новый приход
  if (homeNext) homeSec = homeNext;
  else if (!document.querySelector('.mnu-h')) homeSec = 'roster';
  homeNext = '';
  if (!SECS.some(x => x[0] === homeSec) || secOff(homeSec)) homeSec = 'roster';
  return `<nav class="mnu-h" aria-label="Разделы"><div class="mnu-secs" role="tablist" aria-label="Разделы">${SECS.map(([k, n, ic]) =>
    secBtn(k, n, ic, k === homeSec, 'mnu-sec mnu-hsec', true)
  ).join(
    ''
  )}</div></nav><div class="mnu-hpane" id="mmhPane" role="tabpanel"${homeSec === 'roster' ? ' hidden' : ''}>${homeSec === 'roster' ? '' : tilesHtml(homeSec)}</div>`;
}
const tileAttr = s =>
  s.go2
    ? `data-go2="${s.go2}"`
    : s.foe
      ? 'data-foe="1"'
      : s.snd
        ? 'data-sndopen="1"'
        : s.pick
          ? `data-pick="${s.pick}"`
          : s.comp
            ? 'id="hComp"'
            : '';
function tilesHtml(sec) {
  const L = subsOf(sec),
    nm = (SECS.find(x => x[0] === sec) || [])[1];
  return `<h2 class="sr-only">${esc(nm)}</h2><div class="mnu-tiles">${L.map(
    s =>
      `<button type="button" class="mnu-tile" ${tileAttr(s) || `data-mnusub="${esc(sec + '|' + s.k)}"`}><b>${esc(s.n)}${cntHtml(cntOf(sec, s.k))}</b><small>${esc(s.d)}</small></button>`
  ).join('')}</div>`;
}
// у разделов со своими экранами (Персонаж, Стол, Мир, Сеть) плиток-посредников нет: щелчок сразу открывает первый
// подраздел, дальше подразделы переключаются в меню (Tab) или во второй строке полосы (решение автора 13.12.2026).
// Плитки остаются у «Компендиума» и «Инструментов»: их подразделы — отдельные окна и инструменты без общего экрана
// «Играть» — плитки выбора (стол, подготовка, сетевая игра): решение автора 14.12.2026
const DIRECT = ['hero', 'world'];
function homeShow(sec, focus) {
  if (secOff(sec)) {
    toast(secOff(sec));
    return;
  }
  if (DIRECT.includes(sec)) {
    const L = subsOf(sec);
    if (L[0]) return void runSub(sec, L[0].k);
  }
  homeSec = sec;
  const nav = $('.mnu-h');
  if (!nav) return;
  $$('.mnu-hsec', nav).forEach(b => {
    const on = b.dataset.mnuhsec === sec;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  });
  const P = $('#mmhPane'),
    R = $('#hRoster');
  if (P) {
    P.hidden = sec === 'roster';
    P.innerHTML = sec === 'roster' ? '' : tilesHtml(sec);
  }
  if (R) R.hidden = sec !== 'roster';
  barSync();
}
// стрелки по разделам главной (фокус в строке разделов)
document.addEventListener('keydown', e => {
  const t = e.target;
  if (isOpen() || !t || !t.classList || !t.classList.contains('mnu-hsec')) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  // стрелки только переводят фокус (раздел открывается Enter или щелчком): «Стол» и «Мир» уводят с главной
  const B = $$('.mnu-h .mnu-hsec:not(.off)'),
    i = (B.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1) + B.length) % B.length;
  B.forEach(b => (b.tabIndex = b === B[i] ? 0 : -1));
  B[i].focus();
});
// ---------- вид «А»: полоса разделов (по умолчанию, решения автора 13.12.2026; образец — notes/menu-witcher/menu.html?v=b) ----------
// «Удобства» → «Вид меню» → «А — полоса разделов» (body.ui-bar). Первая строка шапки: логотип, 7 разделов, справа
// прежние кнопки (±0, Кубы, Чат, Экран ведущего, ?, Настройки, тема). Вторая строка: подразделы текущего раздела,
// кнопки действий экрана (#topAct переносится сюда целиком, вкладки листа в нем прячутся — их заменяют подразделы)
// и сводка персонажа. На узком экране разделы уходят в панель из 5 кнопок внизу, «Еще» открывает меню целиком.
// Меню поверх экрана по Tab работает и здесь. Щелчок по разделу ведет на его главный экран; у «Компендиума» и «Инструментов»
// своего экрана нет — главная с плитками этого раздела.
const barOn = () => !oldUi() && Qol.get('uiMode') !== 'tab';
const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches;
const BN = [
  ['hero', 'Персонаж', 'character'],
  ['play', 'Играть', 'u-table'],
  ['world', 'Мир', 'u-lore'],
  ['comp', 'Компендиум', 'u-compendium'],
];
const Bar = { secs: null, row2: null, subs: null, act: null, sum: null, bnav: null, q: null, more: null, sumKey: '' };
// строка поиска в шапке (оба вида меню, 14.12.2026): Enter, кнопка-лупа рядом (#compBtn) или Ctrl+Q — компендиум с набранным текстом;
// на узком экране строки нет, остается лупа
function qMount(top) {
  const cb = $('#compBtn', top);
  if (!cb) return;
  Bar.q = document.createElement('form');
  Bar.q.className = 'mnu-q';
  Bar.q.id = 'hdrSearch';
  Bar.q.setAttribute('role', 'search');
  Bar.q.innerHTML =
    '<input type="search" id="hdrQ" placeholder="Поиск по правилам и справочнику…" aria-label="Поиск по правилам и справочнику" aria-keyshortcuts="Control+Q" autocomplete="off" spellcheck="false" enterkeyhint="search"><kbd aria-hidden="true">Ctrl+Q</kbd>';
  cb.before(Bar.q);
  Bar.q.addEventListener('submit', e => {
    e.preventDefault();
    if (G$.Rules) G$.Rules.compendium(hdrQ());
  });
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(qFitSoon);
    ro.observe(top);
    ro.observe(Bar.q);
    const ta = $('#topAct');
    if (ta) {
      ro.observe(ta);
      new MutationObserver(qFitSoon).observe(ta, { childList: true });
    }
  }
  Bar.q.addEventListener('keydown', e => {
    if (e.key === 'Escape' && e.target.id === 'hdrQ' && e.target.value === '') e.target.blur();
  });
}
// кнопкам экрана в шапке (#topAct) место нужнее: не помещаются — строка сжимается до лупы, освободилось — снова строка
function qFit() {
  const q = Bar.q,
    ta = $('#topAct');
  if (!q || q.hidden) return;
  if (!ta || !ta.isConnected || ta.parentNode !== q.parentNode) q.classList.remove('ic');
  else {
    const kids = [...ta.children].filter(x => x.getClientRects().length),
      gap = parseFloat(getComputedStyle(ta).columnGap) || 0,
      need = kids.reduce((n, x) => n + x.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1),
      have = ta.clientWidth;
    if (!q.classList.contains('ic') && have + 1 < need) q.classList.add('ic');
    else if (q.classList.contains('ic') && have - need > 330 && !ta.querySelector(':scope > .mnu-ovh')) q.classList.remove('ic');
  }
  // подпись по ширине строки: целиком, короче, совсем коротко
  const w = q.getBoundingClientRect().width,
    i = $('input', q);
  q.classList.toggle('sm', w < 300);
  const ph = w >= 300 ? 'Поиск по правилам и справочнику…' : w >= 190 ? 'Поиск по правилам…' : 'Поиск…';
  if (i && i.placeholder !== ph) i.placeholder = ph;
}
let qFitT = 0;
const qFitSoon = () => {
  cancelAnimationFrame(qFitT);
  qFitT = requestAnimationFrame(() => barFit());
};
// набранное в строке поиска шапки; забирается (строка очищается), когда открывается компендиум
function hdrQ() {
  const i = $('#hdrQ');
  if (!i || i.closest('[hidden]')) return '';
  const v = i.value.trim();
  i.value = '';
  if (document.activeElement === i) i.blur();
  return v;
}
function barMount() {
  const top = $('.top');
  if (Bar.secs || !top) return;
  Bar.secs = document.createElement('nav');
  Bar.secs.className = 'mnu-bsecs';
  Bar.secs.id = 'mnuBar';
  Bar.secs.setAttribute('aria-label', 'Разделы');
  const after = $('.nav-hist', top) || $('#goHome');
  if (after) after.after(Bar.secs);
  else top.prepend(Bar.secs);
  Bar.row2 = document.createElement('div');
  Bar.row2.className = 'mnu-row2';
  Bar.row2.id = 'mnuRow2';
  Bar.row2.innerHTML =
    '<nav class="mnu-bsubs" aria-label="Подразделы"></nav><div class="mnu-bact"></div><div class="mnu-bsum" aria-label="Сводка персонажа"></div>';
  top.append(Bar.row2);
  qMount(top);
  Bar.subs = $('.mnu-bsubs', Bar.row2);
  Bar.act = $('.mnu-bact', Bar.row2);
  Bar.sum = $('.mnu-bsum', Bar.row2);
  Bar.bnav = document.createElement('nav');
  Bar.bnav.className = 'mnu-bnav';
  Bar.bnav.id = 'mnuBnav';
  Bar.bnav.setAttribute('aria-label', 'Разделы');
  document.body.append(Bar.bnav);
}
// кнопки экрана: в полосе — во второй строке, иначе — на прежнем месте в шапке
function barAct(on) {
  const t = $('#topAct');
  if (!t || !Bar.act) return;
  if (on && t.parentNode !== Bar.act) Bar.act.append(t);
  if (!on && t.parentNode === Bar.act) {
    // перед строкой поиска (лупа может быть внутри нее)
    const ref = Bar.q || $('#compBtn');
    if (ref) ref.before(t);
    else $('.top').append(t);
  }
}
let barT = 0,
  barView = '',
  barChar = '';
function barSync() {
  keepLast();
  if (barT) return;
  barT = requestAnimationFrame(() => {
    barT = 0;
    barPaint();
  });
}
async function barPaint() {
  barMount();
  const on = barOn();
  barAct(on);
  // строка поиска — в обоих видах меню; в «Старом интерфейсе» и на узком экране — только лупа. Строка занимает
  // только свободное место шапки: где его мало, остается лупа в рамке (ux-menu.css, @container)
  if (Bar.q) {
    Bar.q.hidden = oldUi() || narrow();
    // лупа #compBtn — частью строки, пока строка видна; иначе — снова отдельной кнопкой на прежнем месте
    const cb = $('#compBtn');
    if (cb && !Bar.q.hidden && cb.parentNode !== Bar.q) Bar.q.append(cb);
    if (cb && Bar.q.hidden && cb.parentNode === Bar.q) Bar.q.after(cb);
    qFitSoon();
  }
  if (!Bar.secs) return;

  // в другом виде полосы нет совсем: разделы с отметками data-mnuhsec остаются только на главной
  if (!on) {
    Bar.secs.innerHTML = Bar.subs.innerHTML = Bar.bnav.innerHTML = Bar.sum.innerHTML = Bar.sumKey = '';
    return barFit();
  }
  const s = st();
  if (!s) return;
  // список персонажей для счетчиков — заново при смене экрана или персонажа
  const cid = (curChar() && curChar().id) || '';
  if (s.view !== barView || cid !== barChar) {
    barView = s.view;
    barChar = cid;
    void loadRoster().then(() => barPaint());
  }
  const [sec, sub] = hereOf();
  // на узком экране разделы — в нижней панели: в шапке их нет совсем (не только скрыты), отметки data-mnuhsec
  // тогда остаются только у строки разделов главной
  Bar.secs.innerHTML = narrow()
    ? ''
    : SECS.map(([k, n, ic]) => {
        const off = secOff(k),
          cur = k === sec;
        return `<button type="button" class="mnu-bsec${cur ? ' on' : ''}${off ? ' off' : ''}" data-mnuhsec="${k}" aria-label="${n}"${cur ? ' aria-current="page"' : ''}${
          off ? ` aria-disabled="true" data-tip="${esc(off)}"` : ''
        }>${uiIcon(ic)}<span>${n}</span>${cntHtml(secCnt(k))}</button>`;
      }).join('');
  // на главной у «Персонажей» подразделы — вкладки кампаний прямо под шапкой (#ctabs): здесь не повторяются
  // на Home подразделы раздела уже стоят плитками с описанием (Компендиум, Инструменты, Мир…): второй ряд их не повторяет
  // (решение автора 14.12.2026: без дублей); у «Персонажей» на Home вкладки кампаний рисует home.js
  const L = s.view === 'home' ? [] : subsOf(sec);
  Bar.subs.innerHTML = L.map(
    x =>
      // у вкладок листа — и data-tab, как у прежних вкладок в шапке (они в «А» спрятаны): щелчок по [data-tab=…] попадает сюда
      `<button type="button" class="mnu-bsub${x.k === sub ? ' on' : ''}" data-mnusub="${esc(sec + '|' + x.k)}"${x.tab ? ` data-tab="${x.tab}"` : ''} data-tip="${esc(x.d)}"${
        x.k === sub ? ' aria-current="page"' : ''
      }>${esc(x.n)}${cntHtml(cntOf(sec, x.k))}</button>`
  ).join('');
  Bar.subs.hidden = !L.length;
  Bar.subs.setAttribute('aria-label', 'Подразделы: ' + (SECS.find(x => x[0] === sec) || [])[1]);
  const c = curChar(),
    first = c || (roster && roster.length) ? BN[0] : ['roster', 'Персонажи', 'u-characters'];
  Bar.bnav.innerHTML =
    [first, ...BN.slice(1)]
      .map(
        ([k, n, ic]) =>
          `<button type="button" class="mnu-bn${k === sec ? ' on' : ''}" data-mnubar="${k}"${k === sec ? ' aria-current="page"' : ''}>${uiIcon(ic)}<span>${n}</span>${cntHtml(
            secCnt(k)
          )}</button>`
      )
      .join('') +
    `<button type="button" class="mnu-bn" data-mnumore="1" aria-haspopup="dialog" data-tip="Все разделы (Tab)" aria-label="Все разделы (Tab)">${uiIcon('u-menu')}<span>Еще</span></button>`;
  // сводка: деньги, нагрузка, очки или уровень (перерисовка только при смене чисел — строка не мигает)
  let sumH = '';
  if (c) {
    const r = await sumData(c);
    sumH =
      (r.money ? `<span class="mnu-chip" data-tip="Деньги">${uiIcon('u-coins')}<b>${esc(r.money)}</b></span>` : '') +
      (r.load
        ? `<span class="mnu-chip mnu-load">${r.load}</span>`
        : r.wt
          ? `<span class="mnu-chip" data-tip="Вес с собой">${uiIcon('u-weight')}<b>${esc(r.wt)}</b></span>`
          : '') +
      (r.pts
        ? `<span class="mnu-chip" data-tip="${r.pts.left < 0 ? 'Перерасход очков: ' + -r.pts.left : 'Не потрачено очков: ' + r.pts.left}">${uiIcon('u-points')}<span class="mnu-wd">очки </span><b>${
            r.pts.tot
          }</b></span>`
        : r.lvl
          ? `<span class="mnu-chip" data-tip="Уровень (опыт: ${r.lvl.xp})"><span class="mnu-wd">уровень </span><b>${r.lvl.lv}</b></span>`
          : '');
  }
  if (sumH !== Bar.sumKey) {
    Bar.sumKey = sumH;
    Bar.sum.innerHTML = sumH;
  }
  Bar.sum.hidden = !sumH;
  barFit();
}
// вторая строка — в одну линию: кнопки экрана, которым не хватило места, уходят в «⋯» этой строки (с конца);
// в меню «⋯» — их копии-ссылки, щелчок нажимает настоящую кнопку (обработчики экрана остаются на #topAct)
// Так же — шапка экрана в виде «А» (меню поверх экрана, 14.12.2026): кнопки экрана в первой строке шапки в одну линию,
// не влезшие — в «⋯» сразу за ними (body.ui-fit); строка поиска уступает им место первой (qFit).
// шапка узкого экрана в один ряд — menu-row1.js (кнопки шапки и экрана, «⋯»)
const { hdrBtns, moreEl, row1Fit } = makeRow1({ Bar, $, qFit: () => qFit(), barMenu: o => barMenu(o) });
function barFit() {
  const t = $('#topAct');
  if (!Bar.act || !t) return;
  let more = Bar.more;
  const kids = [...t.children],
    fit = !oldUi() && !narrow();
  kids.forEach(k => k.classList.remove('mnu-ovh'));
  t.classList.remove('ta-ic');
  document.body.classList.toggle('ui-fit', fit);
  // кнопки экрана в шапке — значками всегда (решение автора 15.12.2026): подпись уходит в aria-label и подсказку ui-tip;
  // в «Старом интерфейсе» и на узком экране подпись видна — подсказка ее не повторяет
  barIcons(kids, fit);
  if (fit) t.classList.add('ta-ic');
  // узкий экран (решение автора 17.12.2026, аудит 6): шапка — одним рядом, лишнее в «⋯» в конце ряда
  if (!oldUi() && narrow()) return row1Fit(t, kids);
  document.body.classList.remove('ui-row1');
  hdrBtns().forEach(k => k.classList.remove('mnu-ovh'));
  if (!fit) {
    if (more) more.hidden = true;
    qFit();
    return barMenu(false);
  }
  more = moreEl();
  // «⋯» — сразу за кнопками экрана, где бы они ни стояли (вторая строка полосы или шапка)
  if (t.nextElementSibling !== more) t.after(more);
  more.hidden = true;
  // строка поиска сжимается до лупы раньше, чем кнопки уходят в «⋯»
  qFit();
  const vis = kids.filter(k => k.offsetWidth > 0);
  const over = () => t.scrollWidth > t.clientWidth + 1;
  // сначала сводка сокращается до значков с числами, потом лишние кнопки уходят в «⋯»
  Bar.sum.classList.remove('mnu-bsum-c');
  if (barOn() && over()) Bar.sum.classList.add('mnu-bsum-c');
  // место для «⋯» оставляется, только когда что-то уже не влезло
  if (over()) {
    more.hidden = false;
    for (let i = vis.length - 1; i > 0 && t.scrollWidth > t.clientWidth + 1; i--) vis[i].classList.add('mnu-ovh');
  }
  if (more.hidden) barMenu(false);
}
function barMenu(open) {
  const more = Bar.more;
  if (!more) return;
  const b = $('.mnu-bmb', more),
    m = $('.mnu-bmenu', more);
  if (open) {
    const hid = [...$('#topAct').children, ...hdrBtns()].filter(k => k.classList.contains('mnu-ovh'));
    m.innerHTML = hid
      .map((k, i) => {
        const lab = (k.getAttribute('aria-label') || k.getAttribute('title') || k.textContent || '').trim().split('\n')[0];
        const ic = k.querySelector('svg, .i');
        return `<button type="button" role="menuitem" data-mnuovi="${i}">${ic ? ic.outerHTML : ''}<span>${esc(lab)}</span></button>`;
      })
      .join('');
    m._src = hid;
  }
  m.hidden = !open;
  b.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    const f = $('button', m);
    if (f) f.focus();
  }
}
// щелчок по разделу полосы: главный экран раздела
async function barGo(sec) {
  if (secOff(sec)) return toast(secOff(sec));
  const c = curChar();
  if (sec === 'hero') {
    if (c) return charTab(c, st().view === 'char' ? st().tab : 'sheet');
    const id = await heroPick();
    return id && go('char', { charId: id, tab: 'sheet' });
  }
  if (sec === 'world') return go('lore');
  // «Персонажи», «Играть», «Компендиум», «Инструменты» — главная с этим разделом (у «Играть» — плитки выбора)
  if (st().view === 'home') return homeShow(sec);
  homeSec = sec;
  keepSec();
  await toHome();
}
document.addEventListener('click', e => {
  const o = e.target.closest && e.target.closest('[data-mnuovf], [data-mnuovi]');
  const m = Bar.more && $('.mnu-bmenu', Bar.more);
  if (!o) {
    if (m && !m.hidden && !e.target.closest('.mnu-bmore')) barMenu(false);
  } else if (o.dataset.mnuovf) return void barMenu(m.hidden);
  else {
    const src = (m._src || [])[+o.dataset.mnuovi];
    barMenu(false);
    $('.mnu-bmb', Bar.more).focus();
    return void (src && src.click());
  }
  const t = e.target.closest && e.target.closest('[data-mnubar], [data-mnumore]');
  if (!t) return;
  if (t.dataset.mnumore) return void open();
  void barGo(t.dataset.mnubar);
});
// полоса следит за экраном: путь в шапке, кнопки экрана и data-view меняются при каждом переходе
{
  const mo = new MutationObserver(() => barSync());
  const watch = () => {
    const cr = $('#crumbs'),
      ta = $('#topAct');
    if (cr) mo.observe(cr, { childList: true, subtree: true, characterData: true });
    if (ta) mo.observe(ta, { childList: true, subtree: true });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  };
  watch();
  addEventListener('resize', () => barSync());
  // Esc и стрелки в меню «⋯» второй строки
  document.addEventListener(
    'keydown',
    e => {
      const m = Bar.more && $('.mnu-bmenu', Bar.more);
      if (!m || m.hidden || (!m.contains(document.activeElement) && document.activeElement !== $('.mnu-bmb', Bar.more))) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        barMenu(false);
        $('.mnu-bmb', Bar.more).focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const l = [...m.querySelectorAll('button')],
          i = l.indexOf(document.activeElement);
        const n = l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length];
        if (n) n.focus();
      }
    },
    true
  );
  // после правки персонажа — новые деньги, вес и очки во второй строке
  bus.on('charSave', () => void barSync());
  barSync();
}
const MainMenu = {
  open,
  close,
  isOpen,
  // кого открыть, если лист не открыт (горячие клавиши I K J Y P — hotkeys.js)
  heroPick,
  hdrQ,
  // после новой разметки кнопок экрана (topAct в app.js): сверка снимает подписи, которые расставил barIcons, — расставить снова
  fit: barFit,
  homeHtml,
  homeShow,
  get homeSec() {
    return homeSec;
  },
  subsOf,
  isPlayer,
  barSync,
};
// переключение «Старого интерфейса» без перезапуска: меню закрывается, главная перерисовывается
Qol.onChange(k => {
  if (k !== 'oldUi' && k !== 'uiMode') return;
  close();
  barSync();
  if (st() && st().view === 'home') G$.render();
});
reg({ MainMenu: () => MainMenu });
export { MainMenu };
