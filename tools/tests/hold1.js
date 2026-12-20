// Метка зажатием левой кнопки на месте (table-hold-ping.js, решение автора 20.12.2026): кнопки «Метка» на полосе нет,
// зажатие 0,6 с без движения ставит метку; движение — это перетаскивание (рамка), метки нет; короткий щелчок — метки нет.
// Запуск: сервер на 8765 (node tools/tests/serve.js), затем node tools/tests/hold1.js. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(async () => await go('table'));
  await p.waitForTimeout(2000);
  ok('на полосе нет кнопки «Метка»', !(await p.$('.tb-rail [data-ttool="ping"]')));
  const ping = () => p.evaluate(() => VTT.Table._dbg().ts.pingAt || null);
  const box = await p.$eval('.tb-cv', c => {
    const r = c.getBoundingClientRect();
    return [r.left + r.width * 0.6, r.top + r.height * 0.3];
  });
  await p.mouse.move(...box);
  await p.mouse.down();
  await p.waitForTimeout(150);
  await p.mouse.up();
  await p.waitForTimeout(700);
  ok('короткий щелчок — без метки', !(await ping()));
  await p.mouse.down();
  await p.mouse.move(box[0] + 60, box[1] + 40, { steps: 4 });
  await p.waitForTimeout(800);
  await p.mouse.up();
  ok('зажал и повел — рамка, без метки', !(await ping()));
  await p.mouse.move(...box);
  await p.mouse.down();
  await p.waitForTimeout(800);
  await p.mouse.up();
  const pg = await ping();
  ok('зажатие 0,6 с на месте — метка', !!pg && pg.x > 0 && pg.y > 0, pg);
  await p.keyboard.press('g');
  ok('G — по-прежнему инструмент «Метка»', (await p.evaluate(() => VTT.Table._dbg().ts.tool)) === 'ping');
  ok('без ошибок', !errs.length, errs);
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
