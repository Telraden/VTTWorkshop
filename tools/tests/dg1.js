const { chromium } = require('playwright');
const O = __dirname + '/dg1/';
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
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="dnd2024"]'));
  await p.waitForTimeout(1800);
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await step('comp', () => p.keyboard.press('Control+q'));
  await p.waitForTimeout(600);
  await step('q', () => p.fill('.cp-q', 'Longsword'));
  await p.waitForTimeout(500);
  const n0 = await p.evaluate(() => state.char.data.equip.length);
  await step('drag', () => p.dragAndDrop('.cp-list [data-cpe] >> nth=0', '#view', { force: true, targetPosition: { x: 60, y: 300 } }));
  await p.waitForTimeout(600);
  console.log(
    'equip',
    n0,
    '->',
    await p.evaluate(() => state.char.data.equip.map(e => e.name).join()),
    '| toast:',
    await p.textContent('#toast'),
    '| modal dragging:',
    await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').className)
  );
  console.log(errs.join('\n'));
  await b.close();
})();
