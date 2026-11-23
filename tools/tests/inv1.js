const { chromium } = require('playwright');
const O = __dirname + '/inv1/';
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
  for (const sys of ['gurps4', 'dnd2024', 'pf2e']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(1800);
    await p.evaluate(async () => {
      const S = state.sys,
        E = Sys.eng(S),
        L = S.lib.equipment;
      const pick = re => L.find(x => re.test(x.name));
      for (const it of [pick(/backpack/i), pick(/sword|Sword/), pick(/rope|Rope/), pick(/armor|Armor|Mail/)].filter(Boolean))
        E.take(S, state.char, { raw: it, type: 'item' });
      delete state.char.wiz; // персонаж считается созданным: проверяется инвентарь на листе
      await api.charSave(state.char);
    });
    await step('sheet', () => p.click('[data-tab="sheet"]'));
    await p.waitForTimeout(500);
    const tab = sys === 'gurps4' ? 'Снаряжение' : 'Снаряжение';
    await step('eq', () => p.click(`.stabs >> text=${tab}`));
    await p.waitForTimeout(300);
    if (sys === 'gurps4') {
      await step('edit', () => p.click('[data-act="edit"]'));
      await step('eq', () => p.click('.stabs >> text=Снаряжение'));
    }
    const selA = sys === 'gurps4' ? '[data-gein="2"]' : sys === 'dnd2024' ? '[data-din="2"]' : '[data-pin="2"]';
    const w0 = await p.evaluate(() => {
      const S = state.sys,
        d = state.char.data;
      return S.engine === 'gurps4' ? GURPS4.calc(d).wt : S.engine === 'pf2e' ? PF2.calc(S, d).bulk : d.equip.length;
    });
    await step('put', () => p.selectOption(selA, { index: 1 }));
    await p.waitForTimeout(500);
    if (sys === 'gurps4') {
      await step('save', () => p.click('[data-act="editsave"]'));
      await p.waitForTimeout(400);
    }
    console.log(
      sys,
      'boxes:',
      await p.$$eval('.inv-box summary b', x => x.map(y => y.textContent).join()),
      '| items:',
      await p.evaluate(() => state.char.data.equip.map(e => e.name + (e.inside ? '*' : '')).join(', '))
    );
    const dropSel = sys === 'gurps4' ? '[data-gdrop]' : sys === 'dnd2024' ? '[data-ddrop]' : '[data-pdrop]';
    await step('drop', () => p.click(dropSel));
    await p.waitForTimeout(400);
    console.log(
      '  load before/after drop:',
      w0,
      '->',
      await p.evaluate(() => {
        const S = state.sys,
          d = state.char.data;
        return S.engine === 'gurps4'
          ? GURPS4.calc(d).wt
          : S.engine === 'pf2e'
            ? PF2.calc(S, d).bulk
            : d.equip.filter(e => Inv.carried(d.equip, e)).length;
      })
    );
    await p.screenshot({ path: O + sys + '.png', fullPage: true });
  }
  // черты GURPS: уровни, группа, самоконтроль
  await step('home', () => p.click('#goHome'));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    const S = state.sys,
      T = S.lib.traits;
    for (const n of ['Acute Hearing', 'Absent-Mindedness', 'Bad Temper'])
      GURPS4.take(S, state.char, { raw: T.find(x => x.name === n), type: 'trait' });
    const bt = state.char.data.traits.find(t => t.name === 'Bad Temper');
    if (bt) bt.cr = 12;
    delete state.char.wiz; // персонаж считается созданным: проверяется инвентарь на листе
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await step('tr', () => p.click('.stabs >> text=Черты'));
  await step('lv', () => p.click('[data-gtl$="|1"]'));
  await p.waitForTimeout(300);
  await step('edit', () => p.click('[data-act="edit"]'));
  await step('tr', () => p.click('.stabs >> text=Черты'));
  await step('grp', () => p.fill('[data-gtg] >> nth=0', 'Чувства'));
  await p.locator('[data-gtg] >> nth=0').dispatchEvent('change');
  await step('save', () => p.click('[data-act="editsave"]'));
  await p.waitForTimeout(400);
  await step('tr', () => p.click('.stabs >> text=Черты'));
  console.log(
    'traits:',
    await p.evaluate(() => JSON.stringify(state.char.data.traits.map(t => [t.name, t.levels, t.group, t.cr]))),
    'groups:',
    await p.$$eval('.g-grp', x => x.map(y => y.textContent).join()),
    'cr rolls:',
    await p.$$eval('.g-tr .roll', x => x.length)
  );
  await p.screenshot({ path: O + 'traits.png' });
  console.log(errs.join('\n'));
  await b.close();
})();
