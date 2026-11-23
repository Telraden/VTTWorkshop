const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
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
  await p.waitForTimeout(2200);
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.$('[data-gadd="skill"]')) break;
  }
  await step('add', () => p.click('[data-gadd="skill"]'));
  await p.waitForTimeout(900);
  console.log(
    'панель:',
    !!(await p.$('#cpSide')),
    'модального окна нет:',
    !(await p.$('#mdl')),
    '| тип:',
    await p.$eval('.cp-t', x => x.value),
    '| категорий:',
    await p.$$eval('.cp-cat option', o => o.length - 1)
  );
  await step('q', () => p.fill('.cp-q', 'Broadsword'));
  const n0 = await p.evaluate(() => state.char.data.skills.length);
  await step('plus', () => p.click('.cp-add >> nth=0'));
  console.log(
    'навыков',
    n0,
    '->',
    await p.evaluate(() => state.char.data.skills.length),
    '| панель осталась:',
    !!(await p.$('#cpSide')),
    '|',
    await p.textContent('#toast')
  );
  await step('row', () => p.click('.cp-list [data-cpe] >> nth=0'));
  console.log(
    'карточка навыка:',
    (
      await p.$$eval('.cp-props tr', x =>
        x.map(y => y.querySelector('th').textContent + ': ' + y.querySelector('td').textContent).join(' | ')
      )
    ).slice(0, 260)
  );
  await p.screenshot({ path: __dirname + '/cp2.png' });
  // лист кликабелен при открытой панели
  await step('sheetclick', () => p.click('.stabs button >> nth=0'));
  console.log('лист доступен:', !errs.some(e => /sheetclick/.test(e)));
  await step('x', () => p.click('[data-cpx]'));
  console.log('закрыта:', !(await p.$('#cpSide')));
  // смена экрана закрывает панель?
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.$('[data-gadd="item"]')) break;
  }
  await step('add2', () => p.click('[data-gadd="item"]'));
  await p.waitForTimeout(600);
  await step('home', () => p.click('#goHome'));
  await p.waitForTimeout(400);
  console.log('после ухода на главную панель:', !!(await p.$('#cpSide')));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
