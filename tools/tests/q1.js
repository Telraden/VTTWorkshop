const { chromium } = require('playwright');
const O = __dirname + '/q1/';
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
  await step('lore', () => p.click('[data-mnuhsec="world"]').then(() => p.click('[data-go2="lore"]')));
  await step('nb', () => p.click('[data-lnb="campaign"]'));
  await step('chron', () => p.click('[data-lchron]'));
  await p.waitForTimeout(500);
  await step('plan', () => p.click('[data-cs="plan"]'));
  await step('tnew', () => p.click('[data-tnew]'));
  await step('goals', () => p.fill('[data-thf$="|goalsTxt"]', 'Найти ключ\nОткрыть склеп'));
  await p.locator('[data-thf$="|goalsTxt"]').dispatchEvent('change');
  await step('rw', () => p.fill('[data-thf$="|reward"]', '200 септимов'));
  await step('done', () => p.click('[data-thdone]'));
  await step('g', () => p.click('[data-thgoal] >> nth=0'));
  await p.waitForTimeout(300);
  console.log(await p.textContent('.ch-th'));
  await p.screenshot({ path: O + 'q.png' });
  console.log(errs.join('\n'));
  await b.close();
})();
