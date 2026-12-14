const { chromium } = require('playwright');
const O = __dirname + '/tb1/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    window.askText = async (t, d) => d || 'Тест';
  });
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(4000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await p.screenshot({ path: O + 't0.png' });
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 't1.png' });
  await step('addc', () => p.click('[data-taddc] >> nth=0'));
  await step('left', () => p.click('[data-tui="left"]'));
  for (const t of ['measure', 'walls', 'draw', 'light', 'ping']) {
    await step(t, () => p.click(`[data-ttool="${t}"]`));
    await p.waitForTimeout(200);
    if (t === 'measure') {
      await step('shape', () => p.selectOption('[data-tsel="shape"]', 'cone'));
      await p.screenshot({ path: O + 't2.png' });
    }
    if (t === 'draw') {
      await p.screenshot({ path: O + 't3.png' });
    }
  }
  // пробел + перетаскивание при инструменте «Стены»
  await step('walls', () => p.click('[data-ttool="walls"]'));
  const v0 = await p.evaluate(() => document.querySelector('.tb-cv').getBoundingClientRect().toJSON());
  const before = await p.evaluate(
    () => JSON.stringify((JSON.parse(localStorage.getItem('forge:kv:table') || '{}').scenes || [{}])[0].walls || []).length
  );
  await p.mouse.move(v0.x + 400, v0.y + 400);
  await p.keyboard.down('Space');
  await p.mouse.down();
  await p.mouse.move(v0.x + 520, v0.y + 460, { steps: 5 });
  await p.mouse.up();
  await p.keyboard.up('Space');
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 't4.png' });
  console.log(
    'walls unchanged:',
    before ===
      (await p.evaluate(
        () => JSON.stringify((JSON.parse(localStorage.getItem('forge:kv:table') || '{}').scenes || [{}])[0].walls || []).length
      ))
  );
  await step('right', () => p.click('[data-tui="right"]'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 't5.png' });
  console.log(errs.join('\n'));
  await b.close();
})();
