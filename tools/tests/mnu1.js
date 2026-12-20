// Общее меню в духе «Ведьмака 3» (app-menu.js, решения автора 13.12.2026). Вид меню «А» — меню поверх экрана по Tab и кнопке «Меню» (по умолчанию с 14.12.2026),
// «Б» — полоса разделов; «Старый интерфейс» — отдельный флажок. Проверки: главная как открытое
// меню, меню поверх экрана, сводка персонажа, переходы подразделов, цвет «бирюза / золото», меню игрока, полоса разделов, 390 px.
// Снимки 1440 и 390 в темной и светлой теме — notes/menu-witcher/impl/.
// Запуск (нужен сервер на 8765): node tools/tests/mnu1.js
/* global VTT, api, Sys, GURPS4 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'menu-witcher', 'impl');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.mnu-h');
  await p.waitForTimeout(600);
  ok(
    'по умолчанию вид «А»: меню поверх экрана, кнопка «Меню», полосы разделов нет',
    (await p.evaluate(() => VTT.Qol.get('uiMode'))) === 'tab' &&
      !(await p.evaluate(() => document.body.classList.contains('ui-bar'))) &&
      (await p.isVisible('#menuBtn'))
  );
  // прежняя сборка сохранила полосу по умолчанию (без uiModePick) — новый вид «А»; выбравший полосу сам — остается на ней
  const pick = [];
  for (const saved of [{ uiMode: 'bar' }, { uiMode: 'bar', uiModePick: true }]) {
    await p.evaluate(v => api.kvSet('qol', v), saved);
    await p.reload();
    await p.waitForTimeout(900);
    pick.push(await p.evaluate(() => VTT.Qol.get('uiMode')));
  }
  ok('кто вид меню не выбирал — «А», кто выбрал полосу — «Б»', pick.join(',') === 'tab,bar', pick.join(','));
  // дальше — вид «А» (меню поверх экрана и строка разделов на главной), полоса — своим разделом ниже
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  await p.waitForSelector('.mnu-h');
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur());
  const menu = () => p.$('#mainMenu');
  const view = () => p.evaluate(() => VTT.state.view);

  // ---------- главная ----------
  const hs = await p.$$eval('.mnu-h .mnu-hsec', l => l.map(x => x.querySelector(':scope > span:not(.i)').textContent));
  ok(
    'главная: 6 разделов («Играть» вместо «Стол» и «Сеть»)',
    hs.join(',') === 'Персонаж,Персонажи,Играть,Мир,Компендиум,Инструменты',
    hs.join(',')
  );
  ok('выбран раздел «Персонажи»', await p.$('.mnu-hsec.on[data-mnuhsec="roster"]'));
  ok('«Персонаж» не приглушен и без открытого листа', !(await p.$('.mnu-hsec.off[data-mnuhsec="hero"]')));
  ok('под разделами вкладки кампаний как подразделы', await p.$('#hRoster > #ctabs.mnu-subs'));
  ok(
    'кнопки списка на месте',
    (await p.$('#hRoster [data-pick="new"]')) && (await p.$('#imp')) && (await p.$('#impMany')) && (await p.$('#bkMake'))
  );
  const more = await p.evaluate(() => ({
    bk: !!document.querySelector('#bkMake').offsetParent || !!document.querySelector('#bkLoad').offsetParent,
    imp: !!document.querySelector('#imp').offsetParent && !document.querySelector('#impMany').offsetParent,
  }));
  await p.click('#hRoster [data-hmore]');
  const items = await p.$$eval('#hRoster .h-menu > button', l => l.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  ok(
    '«Загрузить несколько», резервная копия и восстановление — в меню «⋯», импорт в строке',
    !more.bk && more.imp && items.join(',') === 'Загрузить несколько,Резервная копия,Восстановить из копии',
    JSON.stringify(more) + ' ' + items.join(',')
  );
  await p.keyboard.press('Escape');
  ok('блоков «Главное» и «Инструменты» нет', !(await p.$('.h-main')) && !(await p.$('#hTools')));
  await p.click('[data-mnuhsec="tools"]');
  await p.waitForTimeout(200);
  ok(
    'Инструменты на главной: плитки подразделов, список скрыт',
    (await p.$('#mmhPane .mnu-tile[data-go2="maps"]')) && (await p.$eval('#hRoster', x => x.hidden))
  );
  await p.keyboard.press('ArrowRight');
  ok(
    'стрелка → на строке разделов главной: по кругу на «Персонаж», раздел не открыт',
    (await p.evaluate(() => document.activeElement.dataset.mnuhsec)) === 'hero' && (await view()) === 'home'
  );
  await p.click('[data-mnuhsec="tools"]');
  await p.click('#mmhPane [data-go2="maps"]');
  await p.waitForTimeout(800);
  ok('плитка «Картограф» открывает Картограф', (await view()) === 'maps');
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  ok(
    'при новом приходе на главную выбраны «Персонажи», список виден',
    (await p.$('.mnu-hsec.on[data-mnuhsec="roster"]')) && !(await p.$eval('#hRoster', x => x.hidden))
  );

  // ---------- разделы со своими экранами — сразу экран, без плиток ----------
  await p.click('[data-mnuhsec="play"]');
  await p.waitForTimeout(300);
  const playT = await p.$$eval('#mmhPane .mnu-tile b', l => l.map(x => x.firstChild.textContent.trim()));
  ok(
    'главная: «Играть» — только стол, подготовка и сетевая игра (части стола — на самом столе), плитки без описаний',
    (await view()) === 'home' &&
      playT.join(',') === 'Стол,Подготовка к игре,Провести игру,Подключиться' &&
      !(await p.$('#mmhPane .mnu-tile small')),
    playT.join(',')
  );
  await p.click('#mmhPane [data-go2="table"]');
  await p.waitForTimeout(1200);
  ok('главная: плитка «Стол» открывает стол', (await view()) === 'table');
  ok('шапка стола: название кампании', /Стол.*(Без кампании|\S)/.test(await p.textContent('#crumbs')), await p.textContent('#crumbs'));
  // «Подготовка»: стол кампании без сервера, Prep.on(), событие prep-camp
  await p.evaluate(async () => {
    await VTT.Lore.ensure();
    if (!VTT.Lore.books().some(b => b.name === 'Подготовка-тест')) VTT.Lore.newCampaign('Подготовка-тест');
    await VTT.Lore.flush();
    window._prepEv = null;
    document.addEventListener('prep-camp', e => (window._prepEv = e.detail), { once: true });
    api.netHostStart = async () => {
      window._hostStarted = 1;
      return {};
    };
  });
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  await p.click('[data-mnuhsec="play"]');
  await p.click('#mmhPane [data-mnusub="play|prep"]');
  await p.waitForTimeout(500);
  if (await p.$('.prep-pick')) await p.click('.prep-pick [data-prep]:not([data-prep="-"]):not([data-prep="no"])');
  await p.waitForTimeout(1500);
  const prep = await p.evaluate(() => ({
    v: VTT.state.view,
    on: VTT.Prep.on(),
    camp: VTT.Prep.camp(),
    ev: window._prepEv,
    host: !!window._hostStarted,
    store: VTT.Table.now().store.camp,
    crumbs: document.getElementById('crumbs').textContent,
  }));
  ok(
    '«Подготовка»: стол кампании, сервер не запущен, Prep.on() и событие prep-camp, в шапке — кампания и «Подготовка»',
    prep.v === 'table' &&
      prep.on &&
      prep.camp &&
      prep.camp === prep.store &&
      prep.ev &&
      prep.ev.camp === prep.camp &&
      !prep.host &&
      /Подготовка/.test(prep.crumbs),
    JSON.stringify(prep)
  );
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  await p.click('[data-mnuhsec="world"]');
  await p.waitForTimeout(1000);
  ok('главная: «Мир» сразу открывает библиотеку лора', (await view()) === 'lore');
  // сеть: в браузере у api нет сети — подставляются заглушки «игра не идет»
  await p.evaluate(() => {
    api.netHostStart = async () => ({});
    api.netStatus = async () => ({ host: { on: false, players: [] }, client: { on: false } });
  });
  const netPart = async () =>
    p.evaluate(() => ({
      part: VTT.state.netPart,
      data: (document.querySelector('.net') || {}).dataset ? document.querySelector('.net').dataset.part : '',
      vis: [...document.querySelectorAll('.net > .net-card')].filter(x => x.offsetParent).map(x => x.dataset.netpart),
      help: !!(document.querySelector('.net-help') || {}).offsetParent,
    }));
  await p.evaluate(() => VTT.go('net', { netPart: '' }));
  await p.waitForTimeout(900);
  ok('после «Подготовки» ушли со стола — Prep.on() выключен', !(await p.evaluate(() => VTT.Prep.on())));
  let np = await netPart();
  ok(
    'экран сети целиком: «Провести игру», «Подключиться» и «Как это работает»',
    (await view()) === 'net' && !np.data && np.vis.join(',') === 'host,join' && np.help,
    JSON.stringify(np)
  );
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  ok('меню на экране сети: выбран подраздел «Провести игру»', await p.$('.mnu-sub.on[data-mnusub="play|host"]'));
  await p.click('[data-mnusub="play|join"]');
  await p.waitForTimeout(700);
  np = await netPart();
  ok('Сеть → Подключиться: только панель игрока', np.data === 'join' && np.vis.join(',') === 'join' && np.help, JSON.stringify(np));
  ok(
    'меню: отдельного подраздела «Игроки» нет (игроки за столом — в «Провести игру»)',
    !(await p.evaluate(() => VTT.MainMenu.subsOf('play').some(x => x.k === 'players')))
  );
  await p.evaluate(() => VTT.Qol.set('oldUi', true));
  await p.evaluate(() => VTT.go('net'));
  await p.waitForTimeout(700);
  np = await netPart();
  ok('старый интерфейс: экран сети целиком', !np.data && np.vis.includes('host') && np.vis.includes('join'), JSON.stringify(np));
  await p.evaluate(() => VTT.Qol.set('oldUi', false));
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');

  // ---------- персонаж АвПП ----------
  // лист с вкладками («Старый» вид, C.view = 'tabs'): текущий подраздел — «Лист»; «Новый» вид по умолчанию открывается на «Инвентаре»
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      d = GURPS4.blank(S),
      c = {
        id: 'mnu-1',
        system: 'avpp',
        name: 'Гаррошка',
        view: 'tabs',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
    d.origin = { race: 'орк' };
    d.money = 1234;
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector(`[data-open="${id}"]`);
  await p.click(`[data-open="${id}"]`);
  await p.waitForTimeout(1200);
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  ok('Tab открывает меню поверх экрана', await menu());
  ok('меню — окно с ролью и подписью', await p.$('#mainMenu[role="dialog"][aria-modal="true"][aria-label="Меню"]'));
  ok('фон под меню недоступен (inert)', await p.$eval('#view', x => !!x.closest('[inert]')));
  const top = await p.$eval('.mnu-top', x => x.textContent);
  ok(
    'сводка: имя, деньги, нагрузка, очки',
    /Гаррошка/.test(top) && (await p.$('.mnu-top .mnu-chip .wv-tb, .mnu-top .mnu-chip b')) && /Очки/i.test(top),
    top
  );
  ok('открыт раздел «Персонаж»', await p.$('.mnu-sec.on[data-mnusec="hero"]'));
  const subs = await p.$$eval('.mnu-subs .mnu-sub', l => l.map(x => x.firstChild.textContent));
  ok(
    'подразделы персонажа АвПП',
    ['Лист', 'Инвентарь', 'Магия', 'Ремесло', 'Создание', 'Экспорт'].every(x => subs.includes(x)),
    subs.join(',')
  );
  ok('строки пояснения нет: подразделы понятны по названию', (await p.$eval('.mnu-desc', x => x.textContent)) === '');
  ok('подсказки клавиш', (await p.$$('.mnu-keys span')).length === 5);
  await p.screenshot({ path: path.join(SHOTS, 'menu-1440-dark.png') });
  await p.keyboard.press('BracketRight');
  ok('] — следующий подраздел', await p.$('.mnu-sub.on[data-mnusub="hero|inv"]'));
  await p.keyboard.press('ArrowRight');
  ok('→ — следующий раздел', await p.$('.mnu-sec.on[data-mnusec="roster"]'));
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('BracketRight');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1200);
  ok('Enter на «Инвентарь»: меню закрыто, лист в виде «Инвентарь»', !(await menu()) && (await p.$('.sheet.wv')));
  // Esc закрывает, Tab в поле ввода меню не открывает
  await p.click('#menuBtn');
  await p.waitForTimeout(300);
  ok('кнопка «Меню» открывает меню', await menu());
  await p.keyboard.press('Escape');
  await p.waitForTimeout(150);
  ok(
    'Esc закрывает меню и возвращает фокус на кнопку',
    !(await menu()) && (await p.evaluate(() => document.activeElement.id)) === 'menuBtn'
  );
  await p.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'mnuProbe';
    document.body.append(i);
    i.focus();
  });
  await p.keyboard.press('Tab');
  await p.waitForTimeout(150);
  ok('Tab в поле ввода меню не открывает', !(await menu()));
  await p.evaluate(() => document.getElementById('mnuProbe').remove());
  // стол → бой
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  await p.click('[data-mnusec="play"]');
  await p.click('[data-mnusub="play|open"]');
  // у каждой кампании свои столы (решение автора 20.12.2026): «Стол» спрашивает кампанию, последняя выбранная — первой
  await p.waitForSelector('.prep-pick', { timeout: 3000 }).catch(() => {});
  const tp = await p.evaluate(() => {
    const o = document.querySelector('.prep-pick');
    return (
      o && {
        n: o.querySelectorAll('[data-prep]').length,
        h: o.querySelector('h3').textContent,
        first: o.querySelector('[data-prep]').dataset.prep,
      }
    );
  });
  const prepCamp = await p.evaluate(() => (VTT.Lore.books().find(b => b.name === 'Подготовка-тест') || {}).id);
  ok(
    '«Стол»: окно выбора кампании, последняя выбранная («Подготовка») — первой',
    tp && /Стол/.test(tp.h) && tp.n >= 3 && tp.first === prepCamp,
    JSON.stringify([tp, prepCamp])
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  ok('Esc закрывает выбор, стол не открыт', !(await p.$('.prep-pick')) && (await view()) !== 'table');
  // тот же выбор — с главной (плитка «Играть» → «Стол», data-go2) и из Ctrl+K: в 0.050b плитка главной шла на стол мимо выбора
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  await p.click('[data-mnuhsec="play"]');
  await p.click('#mmhPane [data-go2="table"]');
  const hp = await p.waitForSelector('.prep-pick', { timeout: 3000 }).then(
    () => 1,
    () => 0
  );
  ok('главная: плитка «Стол» при кампаниях спрашивает кампанию', hp && (await view()) === 'home', await view());
  ok(
    'надпись плитки по центру',
    await p.$eval(
      '#mmhPane [data-go2="table"]',
      b => getComputedStyle(b).textAlign === 'center' && getComputedStyle(b).alignItems === 'center'
    )
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  ok('Esc на главной: стол не открыт', !(await p.$('.prep-pick')) && (await view()) === 'home');
  await p.click('#mmhPane [data-go2="table"]');
  await p.waitForSelector('.prep-pick', { timeout: 3000 });
  await p.click('.prep-pick [data-prep]');
  await p.waitForTimeout(1500);
  ok('выбранная кампания — стол этой кампании', await p.evaluate(id => VTT.Table.now().store.camp === id, prepCamp));
  ok('Играть → Стол: стол со своими вкладками (бой на столе)', (await view()) === 'table' && (await p.$('[data-ttab="combat"]')));
  // мир → места (книга кампании; без книг меню открывает библиотеку лора)
  await p.evaluate(async () => {
    await VTT.Lore.ensure();
    VTT.Lore.newCampaign('Кабестан');
    await VTT.Lore.flush();
  });
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  await p.click('[data-mnusec="world"]');
  await p.click('[data-mnusub="world|places"]');
  await p.waitForTimeout(1200);
  ok('Мир → Места: лор на разделе «Места»', (await view()) === 'lore' && (await p.$('[data-lcat="Места"].on')));
  // компендиум → правила
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  await p.click('[data-mnusec="comp"]');
  await p.click('[data-mnusub="comp|spells"]');
  await p.waitForTimeout(1200);
  ok('Компендиум → Заклинания: окно компендиума (правила — строкой поиска в шапке)', await p.$('#mdl .cp'));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);

  // ---------- цвет: акцент оформления (window.uiLook), золото по умолчанию ----------
  await p.evaluate(() => VTT.MainMenu.open());
  await p.waitForSelector('#mainMenu');
  const col = await p.evaluate(() => [document.body.dataset.mnuc, getComputedStyle(document.querySelector('.mnu-sec.on')).borderTopColor]);
  ok('акцент по умолчанию — золото: золотая рамка выбранного', col[0] === 'gold' && col[1] === 'rgb(201, 165, 90)', col.join(' '));
  await p.screenshot({ path: path.join(SHOTS, 'menu-1440-dark-gold.png') });
  await p.keyboard.press('Escape');
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(600);
  const accRow = await p.evaluate(() => ({
    acc: !!document.querySelector('select[data-qacc]'),
    old: !!document.querySelector('select[data-qset="menuColor"]'),
    txt: [...document.querySelectorAll('label.f')].some(l => /Цвет меню/.test(l.textContent)),
  }));
  ok('в настройках одна строка «Акцент», «Цвета меню» нет', accRow.acc && !accRow.old && !accRow.txt, JSON.stringify(accRow));
  await p.click('select[data-qacc] ~ .qch-row [data-qch="teal"]');
  await p.evaluate(() => VTT.MainMenu.open());
  await p.waitForSelector('#mainMenu');
  const col2 = await p.evaluate(() => [
    window.uiLook.getAcc(),
    document.body.dataset.mnuc || '',
    document.body.classList.contains('acc-teal'),
  ]);
  ok('«Акцент: бирюза» — меню и оформление бирюзовые', col2[0] === 'teal' && col2[1] === '' && col2[2], col2.join(','));
  await p.keyboard.press('Escape');
  await p.evaluate(() => window.uiLook.setAcc('gold'));
  ok('смена акцента из модуля оформления доходит до меню', await p.evaluate(() => document.body.dataset.mnuc === 'gold'));
  const caps = await p.evaluate(() => {
    VTT.MainMenu.open();
    return new Promise(r =>
      setTimeout(() => {
        const e = document.querySelector('#mainMenu .mnu-sec');
        const st = getComputedStyle(e);
        r([st.textTransform, st.letterSpacing].join('|'));
      }, 300)
    );
  });
  ok('подписи разделов — обычным регистром, без разрядки', /^none\|(normal|0px)$/.test(caps), caps);
  await p.keyboard.press('Escape');
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(600);

  // вид оформления — из модуля оформления (window.uiLook), если он загружен
  const look = await p.evaluate(() => {
    const L = window.uiLook,
      sel = document.querySelector('select[data-qlook]'),
      d = document.querySelector('input[data-qlookdeco]');
    if (!L) return { has: false, sel: !!sel };
    const r = { has: true, sel: !!sel, opts: sel ? sel.options.length : 0, n: L.LOOKS.length, dOn: d && !d.disabled };
    return r;
  });
  ok(
    'вид оформления: строка есть, когда есть модуль оформления; детали доступны у «Кованого»',
    look.has ? look.sel && look.opts === look.n && look.dOn : !look.sel,
    JSON.stringify(look)
  );
  if (look.has) {
    const other = await p.evaluate(() => window.uiLook.LOOKS.map(l => l.id).find(id => id !== 'forged'));
    await p.click(`select[data-qlook] ~ .qch-row [data-qch="${other}"]`);
    const st2 = await p.evaluate(() => [window.uiLook.get(), document.querySelector('input[data-qlookdeco]').disabled]);
    ok('другой вид оформления: применен, детали выключены', st2[0] === other && st2[1], st2.join(','));
    await p.click('select[data-qlook] ~ .qch-row [data-qch="forged"]');
  }

  // ---------- вид меню и «Старый интерфейс» ----------
  const modes = await p.$$eval('select[data-qset="uiMode"] option', l => l.map(o => o.value + ':' + o.textContent));
  ok(
    'в настройках «Вид меню»: А — меню поверх экрана, Б — полоса разделов',
    modes.join(',') === 'tab:А — меню поверх экрана,bar:Б — полоса разделов',
    modes.join(',')
  );
  ok('в настройках отдельный флажок «Старый интерфейс»', await p.$('input[data-qset="oldUi"]'));
  await p.check('input[data-qset="oldUi"]');
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.home .h-main', { timeout: 5000 }).catch(() => null);
  ok(
    'старый интерфейс: прежняя главная с блоками «Главное» и «Инструменты», без разделов меню',
    (await p.$('.home .h-main')) && (await p.$('#hTools')) && !(await p.$('.mnu-h')) && (await p.$('#ctabs'))
  );
  ok('старый интерфейс: ни кнопки «Меню», ни полосы разделов', !(await p.isVisible('#menuBtn')) && !(await p.isVisible('#mnuBar')));
  await p.evaluate(() => VTT.go('char', { charId: 'mnu-1', tab: 'sheet' }));
  await p.waitForTimeout(900);
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForTimeout(200);
  ok('старый интерфейс: Tab меню не открывает', !(await menu()));
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(700);
  ok('старый интерфейс сохраняется после перезапуска', (await p.$('.home .h-main')) && !(await p.$('.mnu-h')));
  await p.evaluate(() => VTT.Qol.set('oldUi', false));
  await p.waitForSelector('.mnu-h', { timeout: 3000 }).catch(() => null);
  ok('выключение без перезапуска: снова главная-меню и кнопка «Меню»', (await p.$('.mnu-h')) && (await p.isVisible('#menuBtn')));
  // настройки прежних сборок: флажок oldUi (38b0aa3b) без вида меню и вид 'old' пробной сборки
  const leg = [];
  for (const saved of [{ oldUi: true }, { uiMode: 'old' }]) {
    await p.evaluate(v => api.kvSet('qol', v), saved);
    await p.reload();
    await p.waitForTimeout(1000);
    leg.push(await p.evaluate(() => [VTT.Qol.get('oldUi'), VTT.Qol.get('uiMode'), document.body.classList.contains('old-ui')].join('/')));
  }
  ok('сохраненный «Старый интерфейс» прежних сборок остается старым', leg.join(',') === 'true/tab/true,true/tab/true', leg.join(','));
  await p.evaluate(() => {
    VTT.Qol.set('oldUi', false);
    VTT.Qol.set('uiMode', 'tab');
  });

  // ---------- вид «А»: полоса разделов ----------
  await p.evaluate(() => VTT.Qol.set('uiMode', 'bar'));
  await p.evaluate(() => VTT.go('char', { charId: 'mnu-1', tab: 'sheet' }));
  await p.waitForTimeout(1200);
  const bs = await p.$$eval('#mnuBar .mnu-bsec', l => l.map(x => x.querySelector(':scope > span:not(.i)').textContent));
  ok('полоса: 6 разделов в шапке', bs.join(',') === 'Персонаж,Персонажи,Играть,Мир,Компендиум,Инструменты', bs.join(','));
  ok('полоса: кнопки «Меню» и пути нет', !(await p.isVisible('#menuBtn')) && !(await p.isVisible('#crumbs')));
  ok('полоса: на листе выбран «Персонаж»', await p.$('#mnuBar .mnu-bsec.on[data-mnuhsec="hero"][aria-current="page"]'));
  const bsub = await p.$$eval('.mnu-bsubs .mnu-bsub', l => l.map(x => x.firstChild.textContent));
  ok(
    'полоса: подразделы персонажа во второй строке',
    ['Лист', 'Инвентарь', 'Создание', 'Экспорт'].every(x => bsub.includes(x)),
    bsub.join(',')
  );
  ok(
    'полоса: выбран подраздел листа (вид «Инвентарь» с прошлого шага)',
    await p.$('.mnu-bsub.on[data-mnusub="hero|inv"][aria-current="page"]')
  );
  ok(
    'полоса: кнопки экрана во второй строке, вкладки листа спрятаны, «Проверка правил» видна',
    (await p.$('.mnu-row2 .mnu-bact > #topAct')) &&
      !(await p.isVisible('#topAct > .tab[data-tab="wizard"]')) &&
      (await p.isVisible('#topAct [data-act="choices"]'))
  );
  const wz = await p.evaluate(() => {
    const b = document.querySelector('#topAct [data-tab="wizard"] .badge'),
      m = document.querySelector('.mnu-bsub[data-mnusub="hero|wizard"] .mnu-cnt.bad'),
      s = document.querySelector('#mnuBar [data-mnuhsec="hero"] .mnu-cnt.bad');
    return [b ? b.textContent : '', m ? m.textContent : '', s ? s.textContent : ''];
  });
  ok('счетчик «Создания» — то же число, что на вкладке листа', wz[0] && wz[0] === wz[1] && wz[1] === wz[2], wz.join(','));
  const rc = await p.evaluate(async () => [
    (await api.charList()).length,
    (document.querySelector('#mnuBar [data-mnuhsec="roster"] .mnu-cnt') || {}).textContent,
  ]);
  ok('счетчик «Персонажей» — число персонажей', String(rc[0]) === rc[1], rc.join(','));
  const sum = await p.$eval('.mnu-bsum', x => x.textContent);
  ok('полоса: сводка персонажа справа (деньги, нагрузка, очки)', /очки/.test(sum) && /кг/.test(sum), sum);
  await p.screenshot({ path: path.join(SHOTS, 'bar-1440-dark.png') });
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  ok('полоса: меню по Tab работает', await menu());
  await p.keyboard.press('Escape');
  await p.click('#mnuBar [data-mnuhsec="play"]');
  await p.waitForTimeout(1000);
  ok('полоса: «Играть» — главная с плитками выбора', (await view()) === 'home' && (await p.$('#mmhPane [data-mnusub="play|prep"]')));
  await p.click('#mmhPane [data-go2="table"]');
  // кампании есть: сначала выбор кампании
  await p.waitForSelector('.prep-pick', { timeout: 3000 });
  await p.click('.prep-pick [data-prep]');
  await p.waitForTimeout(1500);
  ok('полоса: «Стол» открывает стол', (await view()) === 'table' && (await p.$('#mnuBar .mnu-bsec.on[data-mnuhsec="play"]')));
  ok(
    'полоса на столе: подразделы «Играть» без частей стола',
    (await p.$$eval('.mnu-bsub', l => l.map(x => x.dataset.mnusub).join(','))) === 'play|open,play|prep,play|host,play|join',
    await p.$$eval('.mnu-bsub', l => l.map(x => x.dataset.mnusub).join(','))
  );
  await p.click('#mnuBar [data-mnuhsec="tools"]');
  await p.waitForTimeout(1000);
  ok(
    'полоса: «Инструменты» — главная с плитками раздела',
    (await view()) === 'home' &&
      (await p.$('#mmhPane .mnu-tile[data-go2="maps"]')) &&
      (await p.$('#mnuBar .mnu-bsec.on[data-mnuhsec="tools"]'))
  );
  await p.evaluate(() => {
    api.netHostStart = async () => ({});
    api.netStatus = async () => ({ host: { on: false, players: [] }, client: { on: false } });
  });
  await p.evaluate(() => VTT.go('net', { netPart: '' }));
  await p.waitForTimeout(800);
  ok(
    'полоса: экран сети целиком (и «Провести игру», и «Подключиться»), подразделы «Играть» во второй строке',
    (await view()) === 'net' &&
      (await p.$('.mnu-bsub[data-mnusub="play|host"]')) &&
      (await p.isVisible('.net-card[data-netpart="host"]')) &&
      (await p.isVisible('.net-card[data-netpart="join"]'))
  );
  await p.click('.mnu-bsub[data-mnusub="play|join"]');
  await p.waitForTimeout(600);
  ok('полоса: подраздел «Подключиться» — только панель игрока', await p.$('.net[data-part="join"]'));
  await p.click('#mnuBar [data-mnuhsec="roster"]');
  await p.waitForTimeout(400);
  ok('полоса: «Персонажи» — список на главной', !(await p.$eval('#hRoster', x => x.hidden)));
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  await p.waitForTimeout(300);
  ok(
    'вид «А»: полосы нет, кнопки экрана снова в шапке, кнопка «Меню» на месте',
    !(await p.isVisible('#mnuBar')) &&
      (await p.$eval('#topAct', x => x.parentNode.classList.contains('top'))) &&
      (await p.isVisible('#menuBtn'))
  );

  // ---------- игрок ----------
  const pl = await p.evaluate(() => {
    const N = VTT.Net,
      was = N.status;
    N.status = () => ({ client: { on: true }, host: { on: false } });
    const M = VTT.MainMenu,
      r = {
        player: M.isPlayer(),
        table: M.subsOf('play').map(x => x.k),
        tools: M.subsOf('tools').map(x => x.k),
        comp: M.subsOf('comp').map(x => x.k),
      };
    N.status = was;
    return r;
  });
  ok('игрок: «Играть» — стол и подключение', pl.player && pl.table.join(',') === 'open,conn', JSON.stringify(pl));
  ok('игрок: инструменты — токены и пустой бланк', pl.tools.join(',') === 'tokens,blank', pl.tools.join(','));
  ok(
    'игрок: «Играть» — стол и подключение, без «Провести игру» и «Подготовки»',
    pl.table.includes('conn') && !pl.table.includes('host') && !pl.table.includes('prep'),
    pl.table.join(',')
  );
  ok('игрок: компендиум целиком', pl.comp.length === 4, pl.comp.join(','));

  // ---------- снимки главной и 390 ----------
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(SHOTS, 'home-1440-dark.png') });
  const shoot = async (w, h, theme) => {
    const q = await ctx.newPage();
    await q.setViewportSize({ width: w, height: h });
    q.on('pageerror', e => errs.push(e.message));
    await q.goto('http://localhost:8765/index.html');
    await q.evaluate(t => localStorage.setItem('vtt:appTheme', t), theme);
    await q.reload();
    await q.waitForTimeout(800);
    await q.evaluate(() => VTT.go('home'));
    await q.waitForSelector('.mnu-h .mnu-secs');
    await q.waitForSelector('[data-open="mnu-1"]').catch(() => null);
    await q.waitForTimeout(600);
    const sfx = `${w}-${theme}`;
    if (!(w === 1440 && theme === 'dark')) await q.screenshot({ path: path.join(SHOTS, `home-${sfx}.png`) });
    if (w === 390) {
      const cols = await q.$eval('.mnu-h .mnu-secs', x => getComputedStyle(x).gridTemplateColumns.split(' ').length);
      ok(`390 ${theme}: разделы сеткой 4 в ряд`, cols === 4, String(cols));
      const over = await q.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      ok(`390 ${theme}: главная не шире экрана`, !over);
    }
    await q.click('[data-open="mnu-1"]');
    await q.waitForTimeout(1200);
    await q.click('#menuBtn');
    await q.waitForSelector('#mainMenu');
    await q.waitForTimeout(300);
    if (!(w === 1440 && theme === 'dark')) await q.screenshot({ path: path.join(SHOTS, `menu-${sfx}.png`) });
    if (w === 390) {
      ok(
        `390 ${theme}: подсказок клавиш нет, подразделы списком`,
        (await q.$eval('.mnu-keys', x => getComputedStyle(x).display)) === 'none' &&
          (await q.$eval('.mnu .mnu-subs', x => getComputedStyle(x).flexDirection)) === 'column'
      );
      ok(`390 ${theme}: кнопка закрытия меню`, await q.$('.mnu-x:visible'));
    }
    await q.keyboard.press('Escape');
    // вид «Б»
    await q.evaluate(() => VTT.Qol.set('uiMode', 'bar'));
    await q.waitForTimeout(500);
    if (!(w === 1440 && theme === 'dark')) await q.screenshot({ path: path.join(SHOTS, `bar-${sfx}.png`) });
    // вторая строка — в одну линию во всех трех видах оформления; не влезшее — в «⋯» строки
    if (w > 700)
      for (const lk of ['forged', 'quiet', 'soft']) {
        await q.evaluate(l => window.uiLook && window.uiLook.set(l), lk);
        await q.evaluate(() => VTT.MainMenu.barSync());
        await q.waitForTimeout(400);
        const ln = await q.evaluate(() => {
          const r = document.querySelector('#mnuRow2'),
            parts = [...r.children].filter(x => x.offsetWidth > 0).map(x => x.getBoundingClientRect());
          const tops = parts.map(x => Math.round(x.top + x.height / 2));
          return {
            h: Math.round(r.getBoundingClientRect().height),
            one: Math.max(...tops) - Math.min(...tops) < 10,
            sum: !!document.querySelector('.mnu-bsum .mnu-chip'),
            subs: document.querySelector('.mnu-bsubs').scrollWidth <= document.querySelector('.mnu-bsubs').clientWidth + 1,
            more: !(document.querySelector('.mnu-bmore') || { hidden: true }).hidden,
          };
        });
        ok(
          `${w} ${theme} ${lk}: вторая строка в одну линию, сводка справа, подразделы целиком`,
          ln.one && ln.h < 60 && ln.sum && ln.subs,
          JSON.stringify(ln)
        );
        if (lk !== 'forged' || w !== 1440)
          await q.screenshot({ path: path.join(SHOTS, `bar-${sfx}${lk === 'forged' ? '' : '-' + lk}.png`) });
        if (ln.more) {
          await q.click('.mnu-bmb');
          const items = await q.$$eval('.mnu-bmenu > button', l => l.map(x => x.textContent.trim()));
          ok(
            `${w} ${theme} ${lk}: в «⋯» строки — не влезшие кнопки экрана с подписями`,
            items.length > 0 && items.every(Boolean),
            items.join(',')
          );
          await q.keyboard.press('Escape');
          ok(
            `${w} ${theme} ${lk}: Esc закрывает «⋯», фокус на кнопке`,
            await q.evaluate(() => document.querySelector('.mnu-bmenu').hidden && document.activeElement.classList.contains('mnu-bmb'))
          );
        }
      }
    if (w > 700) await q.evaluate(() => window.uiLook && window.uiLook.set('forged'));
    if (w === 390) {
      const bn = await q.$$eval('#mnuBnav .mnu-bn', l => l.map(x => x.querySelector(':scope > span:not(.i)').textContent));
      ok(
        `390 ${theme}: полоса — 5 кнопок внизу`,
        bn.join(',') === 'Персонаж,Играть,Мир,Компендиум,Еще' && (await q.isVisible('#mnuBnav')),
        bn.join(',')
      );
      ok(
        `390 ${theme}: разделов в шапке нет, подразделы прокручиваются`,
        !(await q.isVisible('#mnuBar')) && (await q.$eval('.mnu-bsubs', x => getComputedStyle(x).overflowX)) === 'auto'
      );
      ok(
        `390 ${theme}: шапка в одну строку и не шире экрана`,
        await q.evaluate(() => {
          const t = document.querySelector('#goHome').getBoundingClientRect(),
            s = document.querySelector('#appTheme').getBoundingClientRect();
          return Math.abs(t.top - s.top) < 8 && document.documentElement.scrollWidth <= innerWidth + 1;
        })
      );
      await q.click('[data-mnumore]');
      await q.waitForSelector('#mainMenu');
      ok(
        `390 ${theme}: «Еще» открывает меню, в нем «?» справки и «Настройки»`,
        (await q.isVisible('#mainMenu .mnu-help')) && (await q.isVisible('#mainMenu .mnu-set'))
      );
      await q.keyboard.press('Escape');
    }
    await q.evaluate(() => VTT.go('home'));
    await q.waitForTimeout(600);
    if (w === 390)
      ok(
        `390 ${theme}: вид «Б» на главной — сетка разделов главной, в шапке разделов нет`,
        (await q.isVisible('.mnu-h')) && !(await q.$('#mnuBar .mnu-bsec'))
      );
    await q.screenshot({ path: path.join(SHOTS, `bar-home-${sfx}.png`) });
    await q.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
    await q.close();
  };
  await shoot(1440, 900, 'dark');
  await shoot(1440, 900, 'light');
  await shoot(1280, 800, 'dark');
  await shoot(1280, 800, 'light');
  await shoot(390, 844, 'dark');
  await shoot(390, 844, 'light');

  // ---------- «Сеть»: вкладки частей на самом экране, в обоих видах меню; 1440 и 390 ----------
  for (const [w, hh] of [
    [1440, 900],
    [390, 844],
  ])
    for (const mode of ['tab', 'bar']) {
      await p.setViewportSize({ width: w, height: hh });
      await p.evaluate(m => VTT.Qol.set('uiMode', m), mode);
      await p.evaluate(() => {
        api.netHostStart = async () => ({});
        api.netStatus = async () => ({ host: { on: false, players: [] }, client: { on: false } });
      });
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(500);
      await p.click(mode === 'bar' && w > 700 ? '#mnuBar [data-mnuhsec="play"]' : '.mnu-h [data-mnuhsec="play"]');
      await p.waitForTimeout(500);
      await p.click('#mmhPane [data-mnusub="play|host"]');
      await p.waitForTimeout(500);
      await p.click('.net-parts [data-netgo=""]');
      await p.waitForTimeout(800);
      const tag = `${w} ${mode === 'tab' ? 'Б' : 'А'}`;
      // «Играть» → «Провести игру», затем вкладка «Все» на экране
      const nt = await p.evaluate(() => ({
        v: VTT.state.view,
        tabs: [...document.querySelectorAll('.net-parts [role="tab"]')].map(x => x.textContent),
        host: !!document.querySelector('.net-card[data-netpart="host"]')?.offsetParent,
        join: !!document.querySelector('.net-card[data-netpart="join"]')?.offsetParent,
      }));
      ok(
        `${tag}: «Сеть» — весь экран: «Провести игру», «Подключиться» и вкладки частей`,
        nt.v === 'net' && nt.host && nt.join && nt.tabs.join(',') === 'Все,Провести игру,Подключиться',
        JSON.stringify(nt)
      );
      await p.click('.net-parts [data-netgo="join"]');
      await p.waitForTimeout(600);
      ok(
        `${tag}: вкладка «Подключиться» — только панель подключения`,
        (await p.isVisible('.net-card[data-netpart="join"]')) &&
          !(await p.isVisible('.net-card[data-netpart="host"]')) &&
          (await p.getAttribute('.net-parts [data-netgo="join"]', 'aria-selected')) === 'true'
      );
      await p.keyboard.press('ArrowLeft');
      await p.waitForTimeout(600);
      ok(
        `${tag}: стрелка во вкладках — «Провести игру»`,
        (await p.isVisible('.net-card[data-netpart="host"]')) && !(await p.isVisible('.net-card[data-netpart="join"]'))
      );
    }
  await p.setViewportSize({ width: 1440, height: 900 });
  // меню поверх экрана: у «Сети» три подраздела, щелчок по разделу их показывает, а не уводит
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(400);
  await p.evaluate(() => VTT.MainMenu.open());
  await p.waitForSelector('#mainMenu');
  await p.click('#mainMenu [data-mnusec="play"]');
  await p.waitForTimeout(300);
  const ns = await p.$$eval('#mainMenu .mnu-sub[data-mnusub^="play|"]', l => l.map(x => x.firstChild.textContent.trim()));
  ok(
    'меню: «Играть» показывает стол и сетевую игру и не уводит с экрана',
    ns.join(',') === 'Стол,Подготовка к игре,Провести игру,Подключиться' && (await view()) === 'home' && (await p.$('#mainMenu')),
    ns.join(',')
  );
  await p.click('#mainMenu [data-mnusub="play|join"]');
  await p.waitForTimeout(600);
  ok(
    'меню: «Сеть» → «Подключиться» — панель подключения',
    (await view()) === 'net' && (await p.isVisible('.net-card[data-netpart="join"]'))
  );

  // ---------- «Персонаж» без открытого листа: последний открытый, иначе выбор ----------
  await p.evaluate(() => VTT.Qol.set('uiMode', 'bar'));
  const ids = await p.evaluate(async () => (await api.charList()).map(x => x.id));
  const lastC = await p.evaluate(() => localStorage.getItem('vtt:lastChar'));
  ok('последний открытый персонаж запоминается', !!lastC && ids.includes(lastC), lastC);
  await p.evaluate(() => {
    VTT.go('home');
    VTT.state.char = null;
    VTT.state.charId = null;
  });
  await p.waitForTimeout(600);
  ok('без открытого листа «Персонаж» не приглушен', !(await p.$('#mnuBar [data-mnuhsec="hero"].off')));
  await p.click('#mnuBar [data-mnuhsec="hero"]');
  await p.waitForTimeout(1200);
  ok(
    '«Персонаж» без открытого листа открывает последнего персонажа',
    await p.evaluate(id => VTT.state.view === 'char' && VTT.state.charId === id, lastC)
  );
  if (ids.length > 1) {
    await p.evaluate(() => {
      localStorage.removeItem('vtt:lastChar');
      VTT.go('home');
    });
    await p.waitForTimeout(400);
    await p.evaluate(() => {
      VTT.state.char = null;
      VTT.state.charId = null;
      localStorage.removeItem('vtt:lastChar');
    });
    await p.click('#mnuBar [data-mnuhsec="hero"]');
    await p.waitForSelector('.mnu-pick', { timeout: 3000 }).catch(() => null);
    const pk = await p.$$eval('.mnu-pick [data-pick]', l => l.length).catch(() => 0);
    ok('несколько персонажей и нет последнего — короткий список выбора', pk >= 3, String(pk));
    await p.click('.mnu-pick [data-pick="0"]');
    await p.waitForTimeout(1200);
    ok('выбор из списка открывает лист', (await view()) === 'char' && !(await p.$('.mnu-pick')));
  }

  // ---------- лист «Инвентарь»: стрелки ← → листают разделы, в полях — нет ----------
  await p.click('.mnu-bsub[data-mnusub="hero|inv"]');
  await p.waitForSelector('.sheet.wv .wv-cur', { timeout: 5000 }).catch(() => null);
  if (await p.$('.sheet.wv .wv-cur')) {
    await blur();
    const t0 = await p.textContent('.wv-cur');
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(500);
    const t1 = await p.textContent('.wv-cur');
    await p.keyboard.press('ArrowLeft');
    await p.waitForTimeout(500);
    const t2 = await p.textContent('.wv-cur');
    ok('лист: → и ← листают разделы', t1 !== t0 && t2 === t0, [t0, t1, t2].join(' / '));
    await p.keyboard.press('Alt+ArrowRight');
    await p.waitForTimeout(300);
    ok('лист: Alt+→ разделы не листает', (await p.textContent('.wv-cur')) === t0);
    const inp = await p.$('.sheet input[type="text"], .sheet input:not([type]), .sheet input[type="search"]');
    if (inp) {
      await inp.focus();
      await p.keyboard.press('ArrowRight');
      await p.waitForTimeout(300);
      ok('лист: в поле ввода стрелки разделы не листают', (await p.textContent('.wv-cur')) === t0);
    }
    // кнопки всех разделов сразу (отзыв игрока 15.12.2026), стрелок нет; текущий — выделен и aria-selected
    ok(
      'лист: кнопки всех разделов, текущий выделен',
      (await p.$$('.wv-nav .wv-tab')).length > 2 && (await p.getAttribute('.wv-tab.on', 'aria-selected')) === 'true'
    );
  } else ok('лист «Инвентарь» открылся', false);
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));

  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`\nmnu1: ${n} из ${res.length}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
