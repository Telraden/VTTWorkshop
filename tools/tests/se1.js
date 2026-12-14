const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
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
  await step('g', () => p.click('[data-sysgo="fom2"]'));
  await p.waitForTimeout(1500);
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
  for (const t of tabs) {
    await p.click(`.stabs >> text=${t}`).catch(() => {});
    await p.waitForTimeout(150);
    if (await p.$('summary:has-text("События и луны")')) break;
  }
  await step('open', () => p.click('summary:has-text("События и луны")'));
  // поля времени года — в окне (askForm)
  await step('add', () => p.click('[data-calsadd]'));
  await step('n', () => p.fill('.ask-form [data-askf="name"]', 'Лето'));
  await step('ok', () => p.click('.ask-form [data-ask="1"]'));
  await p.waitForTimeout(400);
  console.log(
    await p.evaluate(() => JSON.stringify(state.char.calendar.seasons)),
    '|',
    await p.$$eval('p.small', x =>
      x
        .map(y => y.textContent)
        .filter(t => t.includes('восход'))
        .join('')
    )
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
