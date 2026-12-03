// Окна ↔ вкладки: быстрый лист персонажа тащат за шапку к строке вкладок → вкладка с полным листом; кнопка «Сделать вкладкой» в шапке;
// вкладку вытаскивают вниз или выбирают «В окно поверх приложения» → плавающее окно. Запуск (нужен сервер на 8765): node tools/tests/wdk1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const w of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    await p.evaluate(async () => {
      for (const [id, name] of [
        ['wdk-a', 'Окно Первый'],
        ['wdk-b', 'Окно Второй'],
      ])
        await api.charSave({
          id,
          name,
          system: 'gurps4',
          data: { total: 100, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
        });
      VTT.go('table');
    });
    await W(1200);
    const titles = () => p.$$eval('#tabs .tab-b', l => l.map(x => x.textContent));
    const open = id => p.evaluate(id => VTT.Quick.win(id), id);
    await open('wdk-a');
    await W(700);
    ok(`[${w}] быстрый лист открыт`, !!(await p.$('.qwin[data-qcid="wdk-a"]')));
    ok(`[${w}] в шапке окна есть кнопка «Сделать вкладкой»`, !!(await p.$('.qwin [data-wdtab]')));
    ok(`[${w}] адаптер окна зарегистрирован`, (await p.evaluate(() => VTT.WinDock.adapters())).includes('qwin'));
    if (w > 600) {
      // перетащить шапку на строку вкладок
      const h = await p.$eval('.qwin .qw-h', x => {
        const r = x.getBoundingClientRect();
        return { x: r.left + 40, y: r.top + 10 };
      });
      const tb = await p.$eval('#tabs', x => {
        const r = x.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await p.mouse.move(h.x, h.y);
      await p.mouse.down();
      await p.mouse.move((h.x + tb.x) / 2, (h.y + tb.y) / 2, { steps: 6 });
      await p.mouse.move(tb.x, tb.y, { steps: 6 });
      await W(150);
      ok(
        `[${w}] у строки вкладок подсветка и подсказка`,
        (await p.$eval('#tabs', x => x.classList.contains('wd-hot'))) && !!(await p.$('.wd-hint'))
      );
      await p.mouse.up();
      await W(1200);
      ok(
        `[${w}] окно закрылось, открылась вкладка с листом`,
        !(await p.$('.qwin')) && (await titles()).includes('Окно Первый'),
        (await titles()).join(' | ')
      );
      // вкладка открывается в фоне: экран остается прежним (стол), на лист переходят щелчком по вкладке
      ok(`[${w}] вкладка в фоне: экран остался столом`, (await p.evaluate(() => VTT.state.view)) === 'table');
      await p.click('#tabs .tab-b:has-text("Окно Первый")');
      await W(1000);
      ok(`[${w}] вкладка — полный лист персонажа`, (await p.evaluate(() => VTT.state.view + ':' + VTT.state.charId)) === 'char:wdk-a');
      ok(`[${w}] подсветка снята`, !(await p.$('.wd-hint')) && !(await p.$eval('#tabs', x => x.classList.contains('wd-hot'))));
      // обычное перетаскивание окна по экрану вкладку не открывает
      await p.evaluate(() => VTT.go('table'));
      await W(900);
      await open('wdk-b');
      await W(600);
      const n0 = (await titles()).length,
        h2 = await p.$eval('.qwin .qw-h', x => {
          const r = x.getBoundingClientRect();
          return { x: r.left + 40, y: r.top + 10 };
        });
      await p.mouse.move(h2.x, h2.y);
      await p.mouse.down();
      await p.mouse.move(h2.x + 120, h2.y + 80, { steps: 5 });
      await p.mouse.up();
      await W(400);
      ok(`[${w}] перенос окна по экрану вкладок не добавляет`, (await titles()).length === n0 && !!(await p.$('.qwin')));
      await p.evaluate(() => VTT.Quick.winClose('wdk-b'));
    }
    // кнопка «Сделать вкладкой»
    await p.evaluate(() => VTT.Quick.wins().forEach(i => VTT.Quick.winClose(i)));
    await p.evaluate(() => VTT.go('table'));
    await W(900);
    await open('wdk-b');
    await W(600);
    const n1 = (await titles()).length;
    await p.click('.qwin [data-wdtab]');
    await W(1200);
    // вкладка пришла в фоне; открываем ее, чтобы дальше работать с ее меню
    await p.click('#tabs .tab-b:has-text("Окно Второй")').catch(() => {});
    await W(900);
    ok(
      `[${w}] кнопка: окно закрыто, вкладка добавлена`,
      !(await p.$('.qwin')) && (await titles()).length === n1 + 1 && (await titles()).includes('Окно Второй'),
      (await titles()).join(' | ')
    );
    // обратно: меню вкладки → «В окно поверх приложения»
    const id = await p.evaluate(() => VTT.Tabs.active());
    const tabN = (await titles()).length;
    await p.click(`#tabs [data-tabid="${id}"]`, { button: 'right' });
    await W(300);
    const item = await p.$('.tab-menu [data-k="float"], .tab-menu button:has-text("В окно поверх")');
    ok(`[${w}] в меню вкладки есть «В окно поверх приложения»`, !!item);
    if (item) await item.click();
    await W(1200);
    ok(
      `[${w}] вкладка стала окном: окно открыто, вкладок на одну меньше`,
      !!(await p.$('.qwin[data-qcid="wdk-b"]')) && (await titles()).length === tabN - 1,
      (await titles()).join(' | ')
    );
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`wdk1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
