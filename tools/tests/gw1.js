const { chromium } = require('playwright');
const O = __dirname + '/gw1/';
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
  await step('traits', () => p.click('[data-step="traits"]'));
  await p.waitForTimeout(400);
  console.log('money0', await p.evaluate(() => state.char.data.money));
  await step('w', () => p.selectOption('[data-gwealth]', 'wealthy'));
  await p.waitForTimeout(400);
  console.log('wealthy', await p.evaluate(() => [state.char.data.money, GURPS4.calc(state.char.data).pts.adv].join()));
  // описание — правым щелчком по строке библиотеки (кнопки «i» больше нет)
  await step('info', () => p.click('.g-lib .g-buyrow >> nth=1', { button: 'right' }));
  await p.waitForTimeout(300);
  // описание — попап рядом с курсором
  console.log('info:', (await p.textContent('.ipop')).replace(/\s+/g, ' ').slice(0, 160));
  await step('esc', () => p.keyboard.press('Escape'));
  await p.screenshot({ path: O + 'traits.png' });
  await step('equip', () => p.click('[data-step="equip"] >> nth=0'));
  await p.waitForTimeout(400);
  await p.setViewportSize({ width: 1000, height: 800 });
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 'equip.png' });
  await step('buy', () => p.click('[data-ebuy] >> nth=3'));
  await step('ok', () => p.click('[data-buy]'));
  await p.waitForTimeout(300);
  await step('name', () => p.click('[data-step="name"]'));
  await step('tl', () => p.fill('[data-gd="tl"]', '8'));
  await p.locator('[data-gd="tl"]').dispatchEvent('change');
  await p.waitForTimeout(500);
  await step('traits', () => p.click('[data-step="traits"]'));
  await p.waitForTimeout(300);
  console.log('after buy + TL8:', await p.evaluate(() => JSON.stringify([state.char.data.money, state.char.data.moneyStart])));
  await p.setViewportSize({ width: 1440, height: 900 });
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await step('eq', () => p.click('.stabs >> text=Снаряжение'));
  await step('add', () => p.click('[data-gadd="item"]'));
  await p.waitForTimeout(700);
  console.log('comp type:', await p.$eval('.cp-t', x => x.value), await p.textContent('.cp-n'));
  await p.screenshot({ path: O + 'add.png' });
  console.log(errs.join('\n'));
  await b.close();
})();
