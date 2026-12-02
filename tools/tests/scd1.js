// Удаление сцены прямо из списка: корзина в строке, подтверждение, нельзя удалить последнюю, удаление не текущей и текущей сцены.
// Запуск (нужен сервер на 8765): node tools/tests/scd1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  let asked = 0;
  p.on('dialog', d => {
    asked++;
    d.accept();
  });
  const W = (ms = 600) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.click('[data-ttab="scenes"]');
  await W(600);
  const rows = () => p.$$eval('.tb-sc', x => x.length);
  ok('в строке сцены есть корзина «Удалить сцену»', !!(await p.$('.tb-sc [data-tsrm]')));
  // последняя сцена не удаляется
  await p.click('.tb-sc [data-tsrm]');
  await W(500);
  ok('единственную сцену удалить нельзя', (await rows()) === 1);
  // две сцены: удаляем не текущую
  await p.click('[data-tsnew]');
  await W(900);
  await p.click('[data-tsback]').catch(() => {});
  await W(500);
  await W(500);
  const n2 = await rows();
  ok('создана вторая сцена', n2 === 2, String(n2));
  const cur = await p.evaluate(async () => (await import('./table-state.js')).TS.sc.name);
  const other = await p.$$eval('.tb-sc:not(.on) .tb-scgo', x => x.map(y => y.textContent.trim().split('\n')[0]));
  await p.click('.tb-sc:not(.on) [data-tsrm]');
  await W(800);
  const after = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { n: TS.store.scenes.length, cur: TS.sc.name };
  });
  ok(
    'удалена не текущая сцена, текущая осталась',
    after.n === 1 && after.cur === cur && asked >= 1,
    JSON.stringify({ after, other, asked })
  );
  // текущую сцену тоже можно удалить, если есть другая
  await p.click('[data-tsnew]');
  await W(900);
  await p.click('[data-tsback]').catch(() => {});
  await W(500);
  await W(500);
  await p.click('.tb-sc.on [data-tsrm]');
  await W(900);
  const fin = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { n: TS.store.scenes.length, has: TS.store.scenes.includes(TS.sc) };
  });
  ok('удалена текущая сцена: стол перешел на оставшуюся', fin.n === 1 && fin.has, JSON.stringify(fin));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`scd1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
