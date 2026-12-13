// Общее меню в духе «Ведьмака 3» (вариант А, решение автора 13.12.2026; предложение и макеты — notes/menu-witcher).
// Меню поверх экрана: клавиша Tab или кнопка «Меню» в шапке. Сверху сводка открытого персонажа (деньги, вес, дата, очки
// или уровень), в центре 7 разделов, под выбранным разделом подразделы и строка пояснения, снизу подсказки по клавишам.
// Каждый подраздел ведет в то, что уже есть: экран (go), вкладку персонажа (TABS), вкладку боковой панели стола,
// раздел лора, бестиарий, компендиум, таблицы, лавку, книгу заклинаний, книгу профессий. Своих функций у меню нет.
// Главная — это же меню, открытое на месте (home.js зовет MainMenu.homeHtml / homeMount): раздел «Персонажи» со списком,
// у остальных разделов — плитки подразделов. Игрок в сетевой игре видит урезанное меню (PLAYER ниже).
// Цвет выбранного: «Удобства» → «Цвет меню» (бирюза по умолчанию, золото по выбору), body[data-mnuc], токены — assets/tokens/menu.css.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { $, $$, esc, toast, uiIcon } from './util.js';
import { gurpsy, sysCap } from './sys-ui.js';
import { Qol } from './qol.js';

// разделы: ключ, название, значок
const SECS = [
  ['hero', 'Персонаж', 'character'],
  ['roster', 'Персонажи', 'u-characters'],
  ['table', 'Стол', 'u-table'],
  ['world', 'Мир', 'u-lore'],
  ['comp', 'Компендиум', 'u-compendium'],
  ['tools', 'Инструменты', 'u-builder-item'],
  ['net', 'Сеть', 'u-party'],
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
async function netCard(re) {
  if (st().view !== 'net') await go('net');
  await waitEl('.net-card');
  const h = $$('.net-card h2').find(x => re.test(x.textContent));
  if (h) {
    h.scrollIntoView({ block: 'start' });
    const f = h.closest('.net-card').querySelector('button, input, select');
    if (f) f.focus({ preventScroll: true });
  }
}
// ---------- подразделы ----------
// k — ключ, n — название, d — пояснение (одна строка под подразделами), run — что сделать;
// go2, foe, pick, comp — те же отметки, что у прежних плиток главной: главная обрабатывает их сама (home.js)
function subsOf(sec) {
  const P = isPlayer(),
    c = curChar(),
    S = st().sys;
  if (sec === 'hero') {
    if (!c) return [];
    const nm = c.name || 'без имени',
      g = gurpsy(c.system),
      T = id => (G$.TABS || []).some(t => t[0] === id);
    return [
      { k: 'sheet', n: 'Лист', d: `Откроется лист персонажа «${nm}».`, run: () => charTab(c, 'sheet') },
      g && {
        k: 'inv',
        n: 'Инвентарь',
        d: `Манекен со слотами, сетка вещей, вес и деньги: лист «${nm}» в виде «Инвентарь».`,
        run: async () => {
          await charTab(c, 'sheet');
          const b = await waitEl('[data-wview="witcher"]');
          if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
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
      T('chron') && { k: 'chron', n: 'Хроника', d: 'Записи о приключениях персонажа по дням.', run: () => charTab(c, 'chron') },
      { k: 'wizard', n: 'Создание', d: 'Пошаговое создание и развитие персонажа с проверкой правил.', run: () => charTab(c, 'wizard') },
      { k: 'texts', n: 'Тексты', d: 'Биография, внешность, заметки и другие тексты персонажа.', run: () => charTab(c, 'texts') },
      { k: 'layout', n: 'Макет', d: 'Какие блоки стоят на листе и в каком порядке.', run: () => charTab(c, 'layout') },
      { k: 'look', n: 'Оформление', d: 'Тема, фон, шрифты и картинки листа.', run: () => charTab(c, 'look') },
      { k: 'export', n: 'Экспорт', d: 'Файл персонажа, PDF, печать и перенос в другие программы.', run: () => charTab(c, 'export') },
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
  if (sec === 'table') {
    return [
      { k: 'open', n: 'Открыть стол', d: 'Стол в том виде, в каком ты его оставил.', go2: 'table', run: () => go('table') },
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
          if (s) s.scrollIntoView({ block: 'start' });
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
      {
        k: 'systems',
        n: 'Системы и пакеты',
        d: 'Установленные системы, пакеты и папка своих правил.',
        go2: 'systems',
        run: () => go('systems'),
      },
    ];
  }
  if (sec === 'net') {
    if (P) return [{ k: 'conn', n: 'Подключение', d: 'Подключиться к ведущему или отключиться.', run: () => go('net') }];
    return [
      {
        k: 'host',
        n: 'Провести игру',
        d: 'Открыть игру для игроков: пароль, кампания, туннель.',
        run: () => netCard(/Провести игру|Игра идет/),
      },
      { k: 'join', n: 'Подключиться', d: 'Подключиться к игре другого ведущего.', run: () => netCard(/Подключиться|В игре/) },
      { k: 'players', n: 'Игроки', d: 'Кто за столом и что им открыто.', run: () => netCard(/За столом|Журнал партии/) },
    ];
  }
  return [];
}
const secOff = k => (k === 'hero' && !curChar() ? 'Персонаж не открыт: выбери его в разделе «Персонажи».' : '');
// раздел и подраздел по текущему экрану
function hereOf() {
  const s = st(),
    v = s.view;
  if (v === 'char') return ['hero', s.tab === 'sheet' && curChar() && curChar().view === 'witcher' ? 'inv' : s.tab];
  if (v === 'home') return ['roster', G$.homeState.camp === '-' ? '-' : G$.homeState.camp ? 'c:' + G$.homeState.camp : 'all'];
  if (v === 'table') return ['table', 'open'];
  if (v === 'lore') return ['world', 'lib'];
  if (v === 'chron') return ['world', 'chron'];
  if (v === 'net') return ['net', ''];
  if (v === 'about') return ['comp', ''];
  const T = { maps: 'maps', tokens: 'tokens', gurps: 'gurps', mass: 'mass', systems: 'systems', builder: 'blank' };
  if (T[v]) return ['tools', T[v]];
  return [curChar() ? 'hero' : 'roster', ''];
}
// ---------- сводка персонажа ----------
let invMod = null;
async function topHtml() {
  const c = curChar(),
    S = st().sys;
  if (!c)
    return `<div class="mnu-who"><span class="mnu-ava">${uiIcon('u-characters')}</span><div><b>VTT Workshop</b><small>Персонаж не открыт. Выбери его в разделе «Персонажи», и здесь появятся его деньги, вес и очки.</small></div></div>`;
  const D = c.data || {},
    ini = esc(
      (c.name || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    ),
    sub = [S && S.name, c.campaign && `кампания «${c.campaign}»`].filter(Boolean).join(' · ');
  let h = `<div class="mnu-who"><span class="mnu-ava">${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : ini}</span><div><b>${esc(c.name || 'Без имени')}</b>${
    sub ? `<small>${esc(sub)}</small>` : ''
  }</div></div>`;
  const chips = [];
  let lvl = '';
  const G = G$.GURPS4;
  if (gurpsy(c.system) && G && S) {
    // те же числа, что в верхней строке вида «Инвентарь» (sheet-gurps-inv.js): деньги, вес и нагрузка, очки
    try {
      if (!invMod) invMod = await import('./sheet-gurps-inv.js').catch(() => ({}));
      const K = G.calc(D),
        money = invMod.wvMoney
          ? invMod.wvMoney(G, S, D)
          : G.mrule(S)
            ? G.coins(Number(D.money) || 0)
            : '$' + (Math.round(((Number(D.money) || 0) + (G.Purse ? G.Purse.sum(D) : 0)) * 100) / 100).toLocaleString('ru-RU');
      chips.push(`<span class="mnu-chip" title="Деньги">${uiIcon('u-coins')}<b>${esc(money)}</b></span>`);
      if (invMod.wvLoad) chips.push(`<span class="mnu-chip mnu-load">${invMod.wvLoad(G, S, D, K)}</span>`);
      else if (K.wt != null)
        chips.push(`<span class="mnu-chip" title="Вес с собой">${uiIcon('u-weight')}<b>${esc(G.wf(S, D, K.wt))}</b></span>`);
      if (K.pts) {
        const tot = K.pts.start + K.pts.earned;
        lvl = `<div class="mnu-lvl"><span>Очки</span><big>${tot}</big><div><div class="mnu-bar" role="img" aria-label="Потрачено ${
          tot - K.pts.left
        } из ${tot}"><i style="width:${tot ? Math.max(0, Math.min(100, ((tot - K.pts.left) / tot) * 100)) : 0}%"></i></div><small>${
          K.pts.left < 0 ? `перерасход ${-K.pts.left}` : `осталось ${K.pts.left}`
        }</small></div></div>`;
      }
    } catch (e) {
      console.warn('меню: сводка персонажа', e);
    }
  } else {
    const lv = Array.isArray(D.hist) ? D.hist.length : Number(D.level) || 0;
    if (lv) lvl = `<div class="mnu-lvl"><span>Уровень</span><big>${lv}</big><div><small>опыт: ${Number(D.xp) || 0}</small></div></div>`;
  }
  const CP = G$.Campaign;
  if (CP && c.calendar) {
    try {
      chips.push(
        `<span class="mnu-chip mnu-date" title="Дата в игре">${uiIcon('u-calendar')}${esc(CP.dateText(CP.calendarOf(S, c.campId), c.calendar))}</span>`
      );
    } catch (e) {
      /* календарь не прочитался: без даты */
    }
  }
  return h + chips.join('') + '<span class="sp"></span>' + lvl;
}
// ---------- разметка ----------
const secBtn = (k, n, ic, on, cls, hm) => {
  const off = secOff(k);
  return `<button type="button" class="${cls}${on ? ' on' : ''}${off ? ' off' : ''}" role="tab" aria-selected="${on}" ${
    hm ? 'data-mnuhsec' : 'data-mnusec'
  }="${k}" tabindex="${on ? 0 : -1}"${off ? ` aria-disabled="true" title="${esc(off)}"` : ''}>${uiIcon(ic)}<span>${n}</span></button>`;
};
const KEYS = `<div class="mnu-keys" aria-hidden="true"><span><kbd>Tab</kbd>Меню</span><span><kbd>←</kbd><kbd>→</kbd>Разделы</span><span><kbd>[</kbd><kbd>]</kbd>Подразделы</span><span><kbd>Enter</kbd>Открыть</span><span><kbd>Esc</kbd>Назад</span></div>`;
// ---------- меню поверх экрана ----------
const M = { el: null, sec: 'roster', sub: '', back: null, inert: [] };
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
          }">${esc(s.n)}</button>`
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
<div class="mnu-mid"><div class="mnu-head"><h2>Меню</h2><button type="button" class="x mnu-x" data-mnuclose="1" aria-label="Закрыть меню" title="Закрыть меню (Esc)">${uiIcon(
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
}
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
  if (a && a.closest && a.closest('[role="dialog"], .qwin, .bf-win, .tb-side, .h-menu, [role="menu"]')) return true;
  // обход кнопок с клавиатуры (видимый фокус): Tab идет к следующей кнопке, как обычно
  try {
    if (a && a !== document.body && a.matches(':focus-visible')) return true;
  } catch (e) {
    /* старый движок без :focus-visible */
  }
  return false;
}
addEventListener(
  'keydown',
  e => {
    const mod = e.ctrlKey || e.metaKey || e.altKey;
    if (isOpen()) {
      const a = document.activeElement,
        k = e.key;
      let used = true;
      if ((k === 'Tab' && !mod && !e.shiftKey) || k === 'Escape') close();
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
    if (oldUi() || (st() && st().view === 'home') || tabBlocked()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open();
  },
  true
);
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-mnuclose], [data-mnusec], [data-mnusub], [data-mnuhsec], #menuBtn');
  if (!t) return;
  if (t.id === 'menuBtn') return void (isOpen() ? close() : open());
  if (t.dataset.mnuclose) return void close();
  if (t.dataset.mnusec !== undefined) {
    if (secOff(t.dataset.mnusec)) {
      $('.mnu-desc', M.el).textContent = secOff(t.dataset.mnusec);
      return;
    }
    M.sec = t.dataset.mnusec;
    M.sub = '';
    return void draw('sec');
  }
  if (t.dataset.mnuhsec !== undefined) return void homeShow(t.dataset.mnuhsec, true);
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
      `<button type="button" class="mnu-tile" ${tileAttr(s) || `data-mnusub="${esc(sec + '|' + s.k)}"`}><b>${esc(s.n)}</b><small>${esc(s.d)}</small></button>`
  ).join('')}</div>`;
}
function homeShow(sec, focus) {
  if (secOff(sec)) {
    toast(secOff(sec));
    return;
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
}
// стрелки по разделам главной (фокус в строке разделов)
document.addEventListener('keydown', e => {
  const t = e.target;
  if (isOpen() || !t || !t.classList || !t.classList.contains('mnu-hsec')) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  const L = SECS.map(x => x[0]).filter(k => !secOff(k));
  const i = (L.indexOf(homeSec) + (e.key === 'ArrowRight' ? 1 : -1) + L.length) % L.length;
  homeShow(L[i], true);
});
const MainMenu = {
  open,
  close,
  isOpen,
  homeHtml,
  homeShow,
  get homeSec() {
    return homeSec;
  },
  subsOf,
  isPlayer,
};
// переключение «Старого интерфейса» без перезапуска: меню закрывается, главная перерисовывается
Qol.onChange(k => {
  if (k !== 'oldUi') return;
  close();
  if (st() && st().view === 'home') G$.render();
});
reg({ MainMenu: () => MainMenu });
export { MainMenu };
