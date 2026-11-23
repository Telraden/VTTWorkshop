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
  for (const sys of ['gurps4', 'dnd2024', 'pf2e']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(2200);
    await step('equip', () => p.click('[data-step="equip"]'));
    await p.waitForTimeout(500);
    const n = await p.$$eval('[data-wcat] option', o => o.length - 1).catch(() => -1);
    const all = await p.$$eval('.g-lib li', l => l.length);
    await step('cat', () => p.selectOption('[data-wcat]', { index: 3 }));
    await p.waitForTimeout(400);
    console.log(
      sys,
      'создание, снаряжение: категорий',
      n,
      '| строк',
      all,
      '->',
      await p.$$eval('.g-lib li', l => l.length),
      '|',
      await p.$eval('[data-wcat]', s => s.selectedOptions[0].textContent)
    );
    if (sys !== 'gurps4') {
      // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
      await p.evaluate(async () => {
        delete state.char.wiz;
        await api.charSave(state.char);
      });
      await step('sheet', () => p.click('[data-tab="sheet"]'));
      const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
      const k = sys === 'dnd2024' ? 'dadd' : 'padd';
      for (const t of tabs) {
        await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
        await p.waitForTimeout(200);
        if (await p.$(`[data-${k}="spell"]`)) break;
      }
      await step('sp', () => p.click(`[data-${k}="spell"]`));
      await p.waitForTimeout(700);
      const n0 = await p.evaluate(() => (state.char.data.spells || []).length);
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('Enter');
      await p.waitForTimeout(600);
      console.log(
        ' заклинаний',
        n0,
        '->',
        await p.evaluate(() => (state.char.data.spells || []).length),
        '| отметка «есть»:',
        await p.$$eval('.cp-have', x => x.length),
        '| тип',
        await p.$eval('.cp-t', x => x.value)
      );
      await p.keyboard.press('Escape');
      await p.waitForTimeout(300);
      console.log(' Esc закрыл:', !(await p.$('#cpSide')));
    }
  }
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
