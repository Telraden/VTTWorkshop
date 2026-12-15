// Вкладки: новая, переключение с сохранением места, закрытие, порядок, восстановление после перезапуска,
// «Открыть в новом окне» из меню по правой кнопке.
// Запуск (нужен сервер на 8765): node tools/tests/tab1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const view = () => p.evaluate(() => VTT.state.view);
  const titles = () => p.$$eval('#tabs .tab-b', l => l.map(x => x.textContent));
  try {
    ok('строка вкладок есть, одна вкладка «Home»', JSON.stringify(await titles()) === '["Home"]', JSON.stringify(await titles()));
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(800);
    ok('переход меняет название вкладки', (await titles())[0] === 'Стол');
    await p.keyboard.press('Control+t');
    await p.waitForTimeout(800);
    ok('Ctrl+T — новая вкладка со списком персонажей', (await titles()).length === 2 && (await view()) === 'home');
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.click('#tabs [data-tabgo] >> nth=0');
    await p.waitForTimeout(900);
    ok('первая вкладка снова открывает стол', (await view()) === 'table');
    await p.keyboard.press('Control+Tab');
    await p.waitForTimeout(900);
    ok('Ctrl+Tab — вторая вкладка, Картограф', (await view()) === 'maps');
    // Ctrl+1 — «Спутники» персонажа (решение автора 15.12.2026): к первой вкладке — Ctrl+Shift+Tab, Ctrl+2 — вторая
    await p.keyboard.press('Control+Shift+Tab');
    await p.waitForTimeout(900);
    ok('Ctrl+Shift+Tab — первая вкладка', (await view()) === 'table');
    await p.keyboard.press('Control+2');
    await p.waitForTimeout(900);
    ok('Ctrl+2 — вторая вкладка', (await view()) === 'maps');
    await p.keyboard.press('Control+Shift+Tab');
    await p.waitForTimeout(900);
    // история «назад» своя у вкладки
    await p.evaluate(() => VTT.go('lore'));
    await p.waitForTimeout(800);
    await p.keyboard.press('Alt+ArrowLeft');
    await p.waitForTimeout(900);
    ok('«Назад» внутри вкладки возвращает на стол', (await view()) === 'table');
    // восстановление после перезагрузки
    await p.reload();
    await p.waitForTimeout(2200);
    ok('после перезапуска вкладки на месте', JSON.stringify(await titles()) === '["Стол","Картограф"]', JSON.stringify(await titles()));
    // меню по правой кнопке: открыть в новом окне
    const pop = p.waitForEvent('popup', { timeout: 5000 });
    await p.click('#tabs .tab >> nth=1', { button: 'right' });
    await p.waitForTimeout(200);
    ok('меню вкладки открылось', await p.$('.tab-menu [data-tabm="win"]'));
    await p.click('.tab-menu [data-tabm="win"]');
    const w = await pop;
    await w.waitForTimeout(2500);
    ok('новое окно открыто на Картографе', (await w.evaluate(() => VTT.state.view)) === 'maps');
    ok('в старом окне вкладка ушла', (await titles()).length === 1);
    await w.close();
    // закрытие средней кнопкой и последняя вкладка не исчезает
    await p.keyboard.press('Control+t');
    await p.waitForTimeout(800);
    await p.click('#tabs .tab >> nth=1', { button: 'middle' });
    await p.waitForTimeout(800);
    ok('средняя кнопка закрывает вкладку', (await titles()).length === 1);
    await p.click('#tabs [data-tabx]');
    await p.waitForTimeout(900);
    ok('последняя вкладка не закрывается, а уходит к списку персонажей', (await titles()).length === 1 && (await view()) === 'home');
    // ---------- перетаскивание и группы ----------
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(600);
    for (const v of ['maps', 'lore']) {
      await p.keyboard.press('Control+t');
      await p.waitForTimeout(600);
      await p.evaluate(x => VTT.go(x), v);
      await p.waitForTimeout(600);
    }
    ok(
      'три вкладки: стол, Картограф, лор',
      JSON.stringify(await titles()) === '["Стол","Картограф","Лор"]',
      JSON.stringify(await titles())
    );
    await p.dragAndDrop('#tabs .tab >> nth=2', '#tabs .tab >> nth=0', { targetPosition: { x: 5, y: 10 } });
    await p.waitForTimeout(400);
    ok('перетаскивание меняет порядок', (await titles())[0] === 'Лор', JSON.stringify(await titles()));
    // новая группа из первой вкладки и название
    await p.click('#tabs .tab >> nth=0', { button: 'right' });
    await p.click('.tab-menu [data-tabm="gnew"]');
    await p.waitForTimeout(200);
    await p.fill('.tab-gin', 'Подготовка');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    ok('группа создана и названа', (await p.textContent('#tabs .tab-g')) === 'Подготовка');
    // вторую вкладку — в ту же группу из меню
    await p.click('#tabs .tab >> nth=1', { button: 'right' });
    await p.click('.tab-menu [data-tabm^="gto|"]');
    await p.waitForTimeout(200);
    ok('в группе две вкладки', (await p.$$('#tabs .tab.in-g')).length === 2);
    // свернуть: видна только активная вкладка группы
    await p.click('#tabs .tab >> nth=2');
    await p.waitForTimeout(800);
    await p.click('#tabs .tab-g');
    await p.waitForTimeout(200);
    ok('свернутая группа прячет свои вкладки', (await p.$$('#tabs .tab')).length === 1 && /2/.test(await p.textContent('#tabs .tab-g')));
    await p.click('#tabs .tab-g');
    await p.waitForTimeout(200);
    // группа запоминается после перезапуска
    await p.reload();
    await p.waitForTimeout(2200);
    ok(
      'группа на месте после перезапуска',
      (await p.textContent('#tabs .tab-g')) === 'Подготовка' && (await p.$$('#tabs .tab.in-g')).length === 2
    );
    // группа в новое окно
    const pop2 = p.waitForEvent('popup', { timeout: 5000 });
    await p.click('#tabs .tab-g', { button: 'right' });
    await p.click('.tab-menu [data-tabm="win"]');
    const w2 = await pop2;
    await w2.waitForTimeout(2500);
    ok(
      'группа открылась в новом окне с двумя вкладками',
      (await w2.$$('#tabs .tab.in-g')).length === 2,
      String((await w2.$$('#tabs .tab')).length)
    );
    ok('в старом окне группы больше нет', !(await p.$('#tabs .tab-g')) && (await titles()).length === 1);
    await w2.close();
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: 'tools/tests/tab1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
