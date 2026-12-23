// Реестр действий (app/actions.js; аудит 8, В2): палитра Ctrl+K, клавиши, меню и стол выполняют действие по имени,
// а не нажимают кнопку за пользователя. Запуск (нужен сервер на 8765): node tools/tests/actr1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const W = ms => p.waitForTimeout(ms);
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => {
    const m = document.querySelector('#mdl');
    if (m) m.remove();
    document.querySelectorAll('.tour, .wn').forEach(x => x.remove());
  });
  const ids = await p.evaluate(() =>
    ['char.new', 'char.blank', 'trash', 'compendium', 'quick', 'gmscreen', 'find', 'help', 'theme', 'shop'].filter(k => !VTT.Act.has(k))
  );
  ok('действия объявлены', !ids.length, ids.join(','));
  const title = () => p.evaluate(() => (document.querySelector('#mdl h2') || {}).textContent || '');
  const closeM = () => p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
  // с другого экрана, без пауз: действие само переходит на главную и открывает окно
  await p.evaluate(() => VTT.go('about'));
  await p.evaluate(() => VTT.Act.run('char.new'));
  ok('«Новый персонаж» с экрана настроек: окно выбора системы', /Новый персонаж: система/.test(await title()), await title());
  await closeM();
  await p.evaluate(() => VTT.go('about'));
  await p.evaluate(() => VTT.Act.run('char.blank'));
  ok('«Редактор чарников» с экрана настроек: окно выбора системы', /Редактор чарников: система/.test(await title()), await title());
  await closeM();
  // Ctrl+N
  await p.evaluate(() => VTT.go('lore'));
  await p.keyboard.press('Control+KeyN');
  await W(700);
  ok('Ctrl+N с экрана лора: окно выбора системы', /Новый персонаж: система/.test(await title()), await title());
  await closeM();
  // палитра: действия из реестра, Enter выполняет
  await p.keyboard.press('Control+KeyK');
  await W(300);
  await p.keyboard.type('Новый персонаж');
  await W(300);
  const row = await p.evaluate(() => [...document.querySelectorAll('.jp-l > *')].map(x => x.textContent.trim()).slice(0, 3));
  await p.keyboard.press('Enter');
  await W(700);
  ok(
    'палитра Ctrl+K: «Новый персонаж» с клавишей, Enter открывает окно',
    /Ctrl\+N/.test(row[0] || '') && /Новый персонаж: система/.test(await title()),
    row[0] + ' | ' + (await title())
  );
  await closeM();
  const pal = await p.evaluate(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', key: 'k', ctrlKey: true, bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    const t = [...document.querySelectorAll('.jp-l > *')].map(x => x.textContent);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return t.join('\n');
  });
  ok(
    'палитра: общие действия на месте',
    [
      'Компендиум',
      'Быстрый лист сбоку',
      'Экран ведущего',
      'Найти на экране',
      'Сочетания клавиш и справка',
      'Светлая или темная тема',
    ].every(n => pal.includes(n)),
    pal.slice(0, 200)
  );
  // кампания: система без сеттингов — персонаж создается сразу в кампанию; GURPS — выбор между системой и АвПП
  const camp = await p.evaluate(async () => {
    await VTT.Lore.ensure();
    const a = VTT.Lore.newCampaign('Акт D&D', 'dnd2024'),
      g = VTT.Lore.newCampaign('Акт GURPS', 'gurps4');
    await VTT.go('about');
    await VTT.Act.run('char.new', { camp: 'Акт GURPS' });
    const t = (document.querySelector('#mdl h2') || {}).textContent || '',
      tiles = [...document.querySelectorAll('#mdl [data-sysgo]')].map(x => x.dataset.sysgo);
    document.querySelector('#mdl').remove();
    await VTT.Act.run('char.new', { camp: a.id || 'Акт D&D' });
    await new Promise(r => setTimeout(r, 1500));
    const c = VTT.state.char;
    return { t, tiles, view: VTT.state.view, sys: c && c.system, camp: c && c.campaign, g: !!g };
  });
  ok(
    'кампания GURPS: в окне только GURPS и его сеттинги',
    /Новый персонаж/.test(camp.t) && camp.tiles.length >= 2 && camp.tiles.includes('gurps4') && !camp.tiles.includes('dnd2024'),
    JSON.stringify(camp.tiles)
  );
  ok(
    'кампания D&D: персонаж создан сразу в кампанию',
    camp.view === 'char' && camp.sys === 'dnd2024' && camp.camp === 'Акт D&D',
    JSON.stringify(camp)
  );
  // лист: лавка и «Оформление листа»
  const sh = await p.evaluate(async () => {
    const can = VTT.Act.can('sheet.look');
    await VTT.Act.run('sheet.look');
    const look = !!document.querySelector('#chSide [data-wtheme], #chSide .chs-pal, #chSide');
    await VTT.Act.run('shop');
    await new Promise(r => setTimeout(r, 900));
    return { can, look, shop: !!document.querySelector('#cpSide') };
  });
  ok('на листе: «Оформление листа» и лавка сбоку открываются действием', sh.can && sh.look && sh.shop, JSON.stringify(sh));
  // корзина, справка, тема, поиск
  const misc = await p.evaluate(async () => {
    await VTT.go('about');
    const off = VTT.Act.can('sheet.look');
    await VTT.Act.run('trash');
    await new Promise(r => setTimeout(r, 300));
    const toast = [...document.querySelectorAll('.toast, .toasts > *')].map(x => x.textContent).join('|');
    VTT.Act.run('help');
    const help = (document.querySelector('#mdl h2') || {}).textContent;
    document.querySelector('#mdl').remove();
    const t0 = document.documentElement.dataset.theme || 'dark';
    VTT.Act.run('theme');
    const t1 = document.documentElement.dataset.theme || 'dark';
    VTT.Act.run('theme');
    VTT.Act.run('find');
    const find = !!document.querySelector('#findBar');
    const none = VTT.Act.run('нет-такого');
    return { off, view: VTT.state.view, toast, help, t0, t1, find, none };
  });
  ok('«Оформление листа» вне листа недоступно', misc.off === false);
  ok('пустая корзина: переход на главную и сообщение', misc.view === 'home' && /Корзина пуста/.test(misc.toast), misc.toast);
  ok('справка, тема, поиск', misc.help === 'Справка' && misc.t0 !== misc.t1 && misc.find, JSON.stringify(misc));
  ok('неизвестное действие — false, без ошибки', misc.none === false);
  // экран ведущего — ленивый модуль
  const gm = await p.evaluate(async () => {
    await VTT.Act.run('gmscreen');
    await new Promise(r => setTimeout(r, 600));
    const on = !!document.querySelector('.gms, #gmScreen, .gm-screen');
    await VTT.Act.run('gmscreen');
    return on;
  });
  ok('экран ведущего открывается действием (ленивый модуль)', gm);
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const good = res.filter(Boolean).length;
  console.log(`actr1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
