const { chromium } = require('playwright');
const O = __dirname + '/b5/';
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
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    const S = await Sys.get('gurps4');
    const t = S.lib.traits.find(x => x.name === 'Absent-Mindedness');
    GURPS4.take(S, state.char, { raw: t, type: 'trait' });
    await api.charSave(state.char);
  });
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await p.waitForTimeout(800);
  await step('tr', () => p.click('.stabs >> text=Черты'));
  console.log(
    await p.evaluate(
      () =>
        JSON.stringify(state.char.data.traits.map(t => [t.name, t.features])) +
        ' ' +
        document.querySelectorAll('.g-tr').length +
        ' tabs:' +
        [...document.querySelectorAll('.stabs button')].map(x => x.textContent).join()
    )
  );
  console.log('cmods:', await p.$$eval('.cmods li', x => x.map(y => y.textContent).join(';')));
  await step('cm', () => p.click('.cmods button'));
  console.log('btn:', await p.textContent('#bskBtn'));
  await p.screenshot({ path: O + 'g.png', fullPage: true });
  console.log(errs.join('\n'));
  await b.close();
})();
