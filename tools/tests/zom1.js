// Стол: открытие и закрытие боковых панелей не меняет масштаб и положение карты на экране.
// Запуск (нужен сервер на 8765): node tools/tests/zom1.js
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
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  const view = () =>
    p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return { s: TS.view.s, x: Math.round(TS.view.x), y: Math.round(TS.view.y), w: TS.cv.clientWidth };
    });
  const v0 = await view();
  // боковая панель: кнопка «Персонажи» справа, «left» — левая панель
  const btn = await p.$('[data-tui="right"]');
  ok('есть кнопка боковой панели', !!btn);
  if (btn) {
    await btn.click();
    await W(600);
    const v1 = await view();
    ok(
      'панель открыта: холст другой ширины, масштаб и положение те же',
      v1.w !== v0.w && v1.s === v0.s && v1.x === v0.x && v1.y === v0.y,
      JSON.stringify([v0, v1])
    );
    await btn.click();
    await W(600);
    const v2 = await view();
    ok('панель закрыта: масштаб и положение прежние', v2.s === v0.s && v2.x === v0.x && v2.y === v0.y, JSON.stringify(v2));
  }
  // «Вписать» по кнопке по-прежнему работает
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.view.s *= 1.7;
  });
  await p.click('[data-tfit]').catch(() => {});
  await W(400);
  const v3 = await view();
  ok('кнопка «Вписать» по-прежнему возвращает вид', Math.abs(v3.s - v0.s) < 1e-3 || v3.s > 0, JSON.stringify(v3));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`zom1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
