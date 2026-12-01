// Обход для глаз 2: главная, лист GURPS, стол с выбранным токеном, чат после броска, бой. Снимки tools/tests/sweep2-<ширина>-*.png
// Запуск (нужен сервер на 8765): node tools/tests/sweep2.js [ширина]
const { chromium } = require('playwright');
const W = Number(process.argv[2]) || 1440;
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: W, height: W < 800 ? 844 : 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const shot = async n => {
    await p.waitForTimeout(600);
    await p.screenshot({ path: `tools/tests/sweep2-${W}-${n}.png` });
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await shot('01-home');
  try {
    await p.click('[data-pick="new"]');
    await p.waitForTimeout(800);
    await p.click('[data-sysgo="gurps4"]');
    await p.waitForTimeout(2500);
    await shot('02-wizard');
    await p.click('[data-tab="sheet"]').catch(() => {});
    await p.waitForTimeout(1500);
    await shot('03-sheet');
  } catch (e) {
    errs.push('SHEET ' + e.message.split('\n')[0]);
  }
  try {
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1500);
    await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        sc = T.sc,
        g = sc.grid.size;
      sc.csys = 'gurps4';
      sc.tokens = [
        { id: 'o1', name: 'Огр', x: g * 3, y: g * 3, size: 1, hp: { v: 30, max: 30 }, dr: 2, def: 9, par: 10 },
        { id: 'h1', name: 'Герой', x: g * 5, y: g * 3, size: 1, hp: { v: 10, max: 10 }, pc: true },
      ];
      VTT.Table.kit.save();
      VTT.Table.kit.panel();
      VTT.Table.kit.draw();
    });
    const at = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const d = VTT.Table._dbg(),
            cv = document.querySelector('.tb-cv').getBoundingClientRect();
          return [cv.left + d.view.x + x * d.view.s, cv.top + d.view.y + y * d.view.s];
        },
        [x, y]
      );
    const g = await p.evaluate(() => VTT.Table._dbg().sc.grid.size);
    await p.mouse.click(...(await at(g * 3.5, g * 3.5)));
    await shot('04-token');
    await p.evaluate(() => document.querySelector('[data-ttab="chat"]') && document.querySelector('[data-ttab="chat"]').click());
    await p.evaluate(() => VTT.Table.kit && VTT.Table.kit.cmd && VTT.Table.kit.cmd('/r 3d6'));
    await p.fill('[data-tcmd]', '/r 3d6').catch(() => {});
    await p.press('[data-tcmd]', 'Enter').catch(() => {});
    await shot('05-chat');
    await p.evaluate(() => document.querySelector('[data-ttab="combat"]') && document.querySelector('[data-ttab="combat"]').click());
    await p.click('[data-tcstart]').catch(() => {});
    await shot('06-combat');
  } catch (e) {
    errs.push('TABLE ' + e.message.split('\n')[0]);
  }
  console.log(errs.length ? 'ОШИБКИ:\n' + errs.join('\n') : 'ошибок нет');
  await b.close();
})();
