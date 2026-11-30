const { chromium } = require('playwright');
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
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(4000);
      await fn();
      await p.waitForTimeout(450);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="avpp"]'));
  await p.waitForTimeout(2500);
  await step('wiz', () => p.click('[data-tab="wizard"]'));
  await step('origin', () => p.click('.wz-s[data-step="name"]'));
  await step('race', () => p.click('[data-avrace] >> text=Орк'));
  await step('ctab', () => p.click('[data-wotab="class"]'));
  await step('cls', () => p.click('[data-avcls] >> text=Шаман'));
  const sp = () =>
    p.evaluate(() =>
      JSON.stringify(state.char.data.spells.map(s => [s.name, String(s.college), s.points, (s.local_notes || '').slice(0, 50)]))
    );
  console.log('до выбора:', await sp());
  console.log('выборов:', await p.$$eval('[data-avpick]', x => x.map(s => s.options.length)));
  await step('totem', () => p.selectOption('[data-avpick="0"]', 'Тотем каменной кожи'));
  await step('spell', () => p.selectOption('[data-avpick="1"]', { index: 5 }));
  console.log('после:', await sp());
  console.log('очки:', await p.evaluate(() => JSON.stringify(GURPS4.calc(state.char.data).pts)));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
