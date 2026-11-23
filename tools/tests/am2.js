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
  for (const sys of ['dnd2024', 'pf2e']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(2000);
    await p.evaluate(async () => {
      const S = state.sys,
        E = Sys.eng(S),
        x = S.lib.equipment.find(e => e.name === 'Longbow');
      E.take(S, state.char, { raw: x, type: 'item' });
      state.char.data.equip.forEach(e => {
        e.equipped = true;
      });
      await api.charSave(state.char);
    });
    await step('wiz', () => p.click('[data-tab="wizard"]'));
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
      if (await p.$('[data-am-box]')) break;
    }
    if (!(await p.$('[data-am-box]'))) {
      console.log(sys, 'блока боезапаса нет');
      continue;
    }
    if (!(await p.$('[data-am-box][open]'))) await p.click('[data-am-box] summary');
    await step('newmag', () => p.click('[data-am^="newmag|"]'));
    await p.waitForTimeout(300);
    if (!(await p.$('[data-am-box][open]'))) await p.click('[data-am-box] summary');
    await step('shot', () => p.click('[data-am^="shot|"]'));
    console.log(
      sys,
      '|',
      await p.textContent('#toast'),
      '|',
      await p.evaluate(() => JSON.stringify(state.char.data.equip.map(e => [e.name, e.mag && [e.mag.cur, e.mag.cap], !!e.loaded])))
    );
  }
  // GURPS: окно урона подставляет СП с листа
  await step('home', () => p.click('#goHome'));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(2200);
  await p.evaluate(async () => {
    const S = state.sys;
    ['Mail Shirt', 'Pot-Helm'].forEach(n => GURPS4.take(S, state.char, { raw: S.lib.equipment.find(e => e.name === n), type: 'item' }));
    await api.charSave(state.char);
  });
  await step('wiz', () => p.click('[data-tab="wizard"]'));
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
    if (await p.$('[data-ginj]')) break;
  }
  await step('inj', () => p.click('[data-ginj]'));
  const dr = async () => p.$eval('[data-ij="dr"]', x => x.value);
  const a = await dr();
  await step('type', () => p.selectOption('[data-ij="type"]', 'cr'));
  const c = await dr();
  await step('loc', () => p.selectOption('[data-ij="loc"]', 'skull'));
  const s = await dr();
  await step('loc2', () => p.selectOption('[data-ij="loc"]', 'face'));
  console.log('СП в окне урона: торс', a, '| торс от дробящего', c, '| череп', s, '| лицо', await dr());
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
