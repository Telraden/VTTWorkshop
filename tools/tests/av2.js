const { chromium } = require('playwright');
const O = __dirname + '/av2/';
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
  await step('g', () => p.click('[data-sysgo="avpp"]'));
  await p.waitForTimeout(1800);
  await step('origin', () => p.click('.wz-s[data-step="name"]'));
  await step('race', () => p.click('[data-avrace="орк"]'));
  await step('ctab', () => p.click('[data-wotab="class"]'));
  await step('cls', () => p.click('[data-avcls="шаман"]'));
  await p.waitForTimeout(400);
  await step('equip', () => p.click('[data-step="equip"] >> nth=0'));
  await p.waitForTimeout(500);
  console.log(
    await p.evaluate(() => {
      const S = state.sys,
        d = state.char.data;
      const a = S.lib.equipment[0],
        b = S.lib.equipment.find(x => x.name === 'Broadsword' || x.en === 'Broadsword');
      return JSON.stringify({
        money: d.money,
        wallet: Shop.wallet(S, d),
        a: [a.name, GURPS4.pf(S, a), Shop.price(S, a)],
        b: [b.name, b.value, GURPS4.pf(S, b), Shop.price(S, b)],
        pay: Shop.pay(S, d, Shop.price(S, b)),
        after: Shop.wallet(S, d),
      });
    })
  );
  await p.screenshot({ path: O + 'equip.png' });
  await step('buy', () => p.click('[data-ebuy] >> nth=0'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 'buy.png' });
  await step('ok', () => p.click('[data-buy]'));
  await p.waitForTimeout(400);
  await step('comp', () => p.keyboard.press('Control+q'));
  await step('q', () => p.fill('.cp-q', 'шаман'));
  await p.waitForTimeout(500);
  console.log(await p.textContent('.cp-n'));
  await step('esc', () => p.keyboard.press('Escape'));
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await p.waitForTimeout(600);
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
  for (const t of tabs) {
    await step('t ' + t, () => p.click(`.stabs >> text=${t}`));
  }
  await p.screenshot({ path: O + 'sheet.png', fullPage: true });
  await step('home', () => p.click('#goHome'));
  await p.waitForTimeout(400);
  console.log(
    await p.$$eval('.citem small', x =>
      x
        .map(y => y.textContent)
        .join(' | ')
        .slice(0, 200)
    )
  );
  console.log(errs.join('\n'));
  await b.close();
})();
