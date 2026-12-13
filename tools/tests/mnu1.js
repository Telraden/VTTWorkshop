// Общее меню в духе «Ведьмака 3» (app-menu.js, решения автора 13.12.2026). Вид меню «А» — полоса разделов (по умолчанию),
// «Б» — меню поверх экрана по Tab и кнопке «Меню»; «Старый интерфейс» — отдельный флажок. Проверки: главная как открытое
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
  await p.waitForSelector('#mnuBar .mnu-bsec');
  await p.waitForTimeout(600);
  ok(
    'по умолчанию вид «А»: полоса разделов в шапке, кнопки «Меню» нет',
    (await p.evaluate(() => VTT.Qol.get('uiMode'))) === 'bar' &&
      (await p.evaluate(() => document.body.classList.contains('ui-bar'))) &&
      !(await p.isVisible('#menuBtn')) &&
      !(await p.isVisible('.mnu-h'))
  );
  // дальше — вид «Б» (меню поверх экрана и строка разделов на главной), полоса — своим разделом ниже
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  await p.waitForSelector('.mnu-h');
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur());
  const menu = () => p.$('#mainMenu');
  const view = () => p.evaluate(() => VTT.state.view);

  // ---------- главная ----------
  const hs = await p.$$eval('.mnu-h .mnu-hsec', l => l.map(x => x.querySelector(':scope > span:not(.i)').textContent));
  ok('главная: 7 разделов', hs.join(',') === 'Персонаж,Персонажи,Стол,Мир,Компендиум,Инструменты,Сеть', hs.join(','));
  ok('выбран раздел «Персонажи»', await p.$('.mnu-hsec.on[data-mnuhsec="roster"]'));
  ok('«Персонаж» приглушен, пока персонаж не открыт', await p.$('.mnu-hsec.off[data-mnuhsec="hero"][aria-disabled="true"]'));
  ok('под разделами вкладки кампаний как подразделы', await p.$('#hRoster > #ctabs.mnu-subs'));
  ok(
    'кнопки списка на месте',
    (await p.$('#hRoster [data-pick="new"]')) && (await p.$('#imp')) && (await p.$('#impMany')) && (await p.$('#bkMake'))
  );
  const more = await p.evaluate(() => ({
    bk: !!document.querySelector('#bkMake').offsetParent || !!document.querySelector('#bkLoad').offsetParent,
    imp: !!document.querySelector('#imp').offsetParent && !!document.querySelector('#impMany').offsetParent,
  }));
  await p.click('#hRoster [data-hmore]');
  const items = await p.$$eval('#hRoster .h-menu > button', l => l.filter(x => x.offsetParent).map(x => x.textContent.trim()));
  ok(
    'резервная копия и восстановление — в меню «⋯», импорт в строке',
    !more.bk && more.imp && items.join(',') === 'Резервная копия,Восстановить из копии',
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
    'стрелка → на строке разделов главной: фокус на «Сети», раздел не открыт',
    (await p.evaluate(() => document.activeElement.dataset.mnuhsec)) === 'net' && (await view()) === 'home'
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
  await p.click('[data-mnuhsec="table"]');
  await p.waitForTimeout(1200);
  ok('главная: «Стол» сразу открывает стол', (await view()) === 'table');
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
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.mnu-h');
  await p.click('[data-mnuhsec="net"]');
  await p.waitForTimeout(900);
  let np = await netPart();
  ok(
    'главная: «Сеть» сразу открывает только «Провести игру» и «Как это работает»',
    (await view()) === 'net' && np.data === 'host' && np.vis.join(',') === 'host' && np.help,
    JSON.stringify(np)
  );
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  ok('меню на экране сети: выбран подраздел «Провести игру»', await p.$('.mnu-sub.on[data-mnusub="net|host"]'));
  await p.click('[data-mnusub="net|join"]');
  await p.waitForTimeout(700);
  np = await netPart();
  ok('Сеть → Подключиться: только панель игрока', np.data === 'join' && np.vis.join(',') === 'join' && np.help, JSON.stringify(np));
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu');
  await p.click('[data-mnusub="net|players"]');
  await p.waitForTimeout(700);
  np = await netPart();
  ok(
    'Сеть → Игроки: только список игроков (без игры — пояснение)',
    np.data === 'players' && np.vis.join(',') === 'players' && !np.help,
    JSON.stringify(np)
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
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      d = GURPS4.blank(S),
      c = { id: 'mnu-1', system: 'avpp', name: 'Гаррошка', data: d, texts: [], facts: [], items: [], attacks: [], journal: [], fields: {} };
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
  ok('строка пояснения', (await p.$eval('.mnu-desc', x => x.textContent)).length > 10);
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
  await p.click('[data-mnusec="table"]');
  await p.click('[data-mnusub="table|combat"]');
  await p.waitForTimeout(1500);
  ok('Стол → Бой: стол с открытой вкладкой «Бой»', (await view()) === 'table' && (await p.$('[data-ttab="combat"].on')));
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
  await p.click('[data-mnusub="comp|rules"]');
  await p.waitForTimeout(1200);
  ok('Компендиум → Правила: окно компендиума', await p.$('#mdl .cp'));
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
  await p.selectOption('select[data-qacc]', 'teal');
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
    await p.selectOption('select[data-qlook]', other);
    const st2 = await p.evaluate(() => [window.uiLook.get(), document.querySelector('input[data-qlookdeco]').disabled]);
    ok('другой вид оформления: применен, детали выключены', st2[0] === other && st2[1], st2.join(','));
    await p.selectOption('select[data-qlook]', 'forged');
  }

  // ---------- вид меню и «Старый интерфейс» ----------
  const modes = await p.$$eval('select[data-qset="uiMode"] option', l => l.map(o => o.value + ':' + o.textContent));
  ok(
    'в настройках «Вид меню»: А — полоса разделов, Б — меню поверх экрана',
    modes.join(',') === 'bar:А — полоса разделов,tab:Б — меню поверх экрана',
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
  ok('сохраненный «Старый интерфейс» прежних сборок остается старым', leg.join(',') === 'true/bar/true,true/bar/true', leg.join(','));
  await p.evaluate(() => {
    VTT.Qol.set('oldUi', false);
    VTT.Qol.set('uiMode', 'tab');
  });

  // ---------- вид «А»: полоса разделов ----------
  await p.evaluate(() => VTT.Qol.set('uiMode', 'bar'));
  await p.evaluate(() => VTT.go('char', { charId: 'mnu-1', tab: 'sheet' }));
  await p.waitForTimeout(1200);
  const bs = await p.$$eval('#mnuBar .mnu-bsec', l => l.map(x => x.querySelector(':scope > span:not(.i)').textContent));
  ok('полоса: 7 разделов в шапке', bs.join(',') === 'Персонаж,Персонажи,Стол,Мир,Компендиум,Инструменты,Сеть', bs.join(','));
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
  await p.click('#mnuBar [data-mnuhsec="table"]');
  await p.waitForTimeout(1500);
  ok('полоса: «Стол» открывает стол', (await view()) === 'table' && (await p.$('#mnuBar .mnu-bsec.on[data-mnuhsec="table"]')));
  await p.click('.mnu-bsub[data-mnusub="table|combat"]');
  await p.waitForTimeout(700);
  ok('полоса: подраздел «Бой» открывает вкладку «Бой»', await p.$('[data-ttab="combat"].on'));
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
  await p.click('#mnuBar [data-mnuhsec="net"]');
  await p.waitForTimeout(800);
  ok(
    'полоса: «Сеть» — «Провести игру», подразделы во второй строке',
    (await view()) === 'net' && (await p.$('.mnu-bsub.on[data-mnusub="net|host"]')) && (await p.$('.net[data-part="host"]'))
  );
  await p.click('.mnu-bsub[data-mnusub="net|join"]');
  await p.waitForTimeout(600);
  ok('полоса: подраздел «Подключиться» — только панель игрока', await p.$('.net[data-part="join"]'));
  await p.click('#mnuBar [data-mnuhsec="roster"]');
  await p.waitForTimeout(400);
  ok('полоса: «Персонажи» — список на главной', !(await p.$eval('#hRoster', x => x.hidden)));
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  await p.waitForTimeout(300);
  ok(
    'вид «Б»: полосы нет, кнопки экрана снова в шапке, кнопка «Меню» на месте',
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
        table: M.subsOf('table').map(x => x.k),
        tools: M.subsOf('tools').map(x => x.k),
        net: M.subsOf('net').map(x => x.k),
        comp: M.subsOf('comp').map(x => x.k),
      };
    N.status = was;
    return r;
  });
  ok('игрок: стол без «Сцен»', pl.player && !pl.table.includes('scenes') && pl.table.includes('combat'), JSON.stringify(pl));
  ok('игрок: инструменты — токены и пустой бланк', pl.tools.join(',') === 'tokens,blank', pl.tools.join(','));
  ok('игрок: сеть — подключение', pl.net.join(',') === 'conn');
  ok('игрок: компендиум целиком', pl.comp.length === 5);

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
    // вид «А»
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
        bn.join(',') === 'Персонаж,Стол,Мир,Компендиум,Еще' && (await q.isVisible('#mnuBnav')),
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
        `390 ${theme}: вид «А» на главной — сетка разделов главной, в шапке разделов нет`,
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

  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`\nmnu1: ${n} из ${res.length}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
