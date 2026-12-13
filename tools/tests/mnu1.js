// Общее меню в духе «Ведьмака 3» (app-menu.js, решение автора 13.12.2026): главная как открытое меню, меню поверх экрана
// по Tab и кнопке «Меню», сводка персонажа, переходы подразделов, цвет «бирюза / золото», меню игрока, 390 px.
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
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur());
  const menu = () => p.$('#mainMenu');
  const view = () => p.evaluate(() => VTT.state.view);

  // ---------- главная ----------
  const hs = await p.$$eval('.mnu-h .mnu-hsec', l => l.map(x => x.textContent.trim()));
  ok('главная: 7 разделов', hs.join(',') === 'Персонаж,Персонажи,Стол,Мир,Компендиум,Инструменты,Сеть', hs.join(','));
  ok('выбран раздел «Персонажи»', await p.$('.mnu-hsec.on[data-mnuhsec="roster"]'));
  ok('«Персонаж» приглушен, пока персонаж не открыт', await p.$('.mnu-hsec.off[data-mnuhsec="hero"][aria-disabled="true"]'));
  ok('под разделами вкладки кампаний как подразделы', await p.$('#hRoster > #ctabs.mnu-subs'));
  ok(
    'кнопки списка на месте',
    (await p.$('#hRoster [data-pick="new"]')) && (await p.$('#imp')) && (await p.$('#impMany')) && (await p.$('#bkMake'))
  );
  ok('блоков «Главное» и «Инструменты» нет', !(await p.$('.h-main')) && !(await p.$('#hTools')));
  await p.click('[data-mnuhsec="tools"]');
  await p.waitForTimeout(200);
  ok(
    'Инструменты на главной: плитки подразделов, список скрыт',
    (await p.$('#mmhPane .mnu-tile[data-go2="maps"]')) && (await p.$eval('#hRoster', x => x.hidden))
  );
  await p.keyboard.press('ArrowRight');
  ok('стрелка → на строке разделов главной: «Сеть»', await p.$('.mnu-hsec.on[data-mnuhsec="net"]'));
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
  const subs = await p.$$eval('.mnu-subs .mnu-sub', l => l.map(x => x.textContent));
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

  // ---------- цвет ----------
  await p.evaluate(() => VTT.Qol.set('menuColor', 'gold'));
  await p.evaluate(() => VTT.MainMenu.open());
  await p.waitForSelector('#mainMenu');
  const col = await p.evaluate(() => [document.body.dataset.mnuc, getComputedStyle(document.querySelector('.mnu-sec.on')).borderTopColor]);
  ok('«Цвет меню: золото» — золотая рамка выбранного', col[0] === 'gold' && col[1] === 'rgb(201, 165, 90)', col.join(' '));
  await p.screenshot({ path: path.join(SHOTS, 'menu-1440-dark-gold.png') });
  await p.keyboard.press('Escape');
  await p.evaluate(() => VTT.Qol.set('menuColor', 'teal'));
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(600);
  ok('в настройках есть «Цвет меню»', await p.$('select[data-qset="menuColor"]'));

  // ---------- «Старый интерфейс» ----------
  ok('в настройках есть «Старый интерфейс»', await p.$('input[data-qset="oldUi"]'));
  await p.check('input[data-qset="oldUi"]');
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.home .h-main', { timeout: 5000 }).catch(() => null);
  ok(
    'старый интерфейс: прежняя главная с блоками «Главное» и «Инструменты», без разделов меню',
    (await p.$('.home .h-main')) && (await p.$('#hTools')) && !(await p.$('.mnu-h')) && (await p.$('#ctabs'))
  );
  ok('старый интерфейс: кнопки «Меню» нет', !(await p.isVisible('#menuBtn')));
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
    await q.close();
  };
  await shoot(1440, 900, 'light');
  await shoot(390, 844, 'dark');
  await shoot(390, 844, 'light');

  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`\nmnu1: ${n} из ${res.length}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
