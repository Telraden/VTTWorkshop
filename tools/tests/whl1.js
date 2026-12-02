// Колесо мыши над кнопкой модификатора броска (шапка, панель быстрых действий): вверх +1, вниз −1, Shift — по 5, ноль убирает запись.
// Запуск (нужен сервер на 8765): node tools/tests/whl1.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1800);
  const txt = () => p.evaluate(() => document.querySelector('.hot-bsk').textContent.trim());
  const sum = () => p.evaluate(() => VTT.Basket.sum());
  ok('в начале «±0»', (await txt()) === '±0');
  await p.hover('.hot-bsk');
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(150);
  ok('колесо вверх: +1', (await sum()) === 1 && /\+1/.test(await txt()), await txt());
  await p.mouse.wheel(0, -100);
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(150);
  ok('еще два раза вверх: +3', (await sum()) === 3, String(await sum()));
  await p.keyboard.down('Shift');
  await p.mouse.wheel(0, 100);
  await p.keyboard.up('Shift');
  await p.waitForTimeout(150);
  ok('Shift + вниз: −5 → −2', (await sum()) === -2, String(await sum()));
  await p.mouse.wheel(0, 100);
  await p.mouse.wheel(0, 100);
  await p.mouse.wheel(0, -100);
  await p.mouse.wheel(0, -100);
  await p.mouse.wheel(0, -100);
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(150);
  ok(
    'возврат к нулю убирает запись, снова «±0»',
    (await sum()) === 0 && (await txt()) === '±0' && (await p.evaluate(() => VTT.Basket.items.length)) === 0,
    await txt()
  );
  // панель быстрых действий: «±0» там же, колесо не листает набор
  const set0 = await p.evaluate(async () => ((await api.kvGet('hotbar', null)) || {}).set || 0);
  await p.hover('.hot-bsk');
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(200);
  ok(
    'на панели быстрых действий: «+1», набор не переключился',
    (await sum()) === 1 && (await p.$eval('.hot-bsk', x => x.textContent.trim())) === '+1',
    await p.$eval('.hot-bsk', x => x.textContent.trim())
  );
  const set1 = await p.evaluate(() => (VTT.Hotbar.data || {}).set || 0);
  ok('набор панели прежний', set1 === set0, `${set0} → ${set1}`);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`whl1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
