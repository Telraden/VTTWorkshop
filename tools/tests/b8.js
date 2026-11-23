const { chromium } = require('playwright');
const O = __dirname + '/b8/';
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
    GURPS4.take(S, state.char, { raw: S.lib.traits[3], type: 'trait' });
    GURPS4.take(S, state.char, { raw: S.lib.skills[5], type: 'skill' });
    GURPS4.take(S, state.char, { raw: S.lib.equipment[5], type: 'item' });
    await api.charSave(state.char);
  });
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await p.waitForTimeout(600);
  console.log(
    await p.evaluate(() => {
      const r = [];
      const t = (o, hp) => {
        /*via dialog not exposed*/
      };
      return 'ok';
    })
  );
  await step('inj', () => p.click('[data-ginj]'));
  await step('d', () => p.fill('[data-ij="dmg"]', '9'));
  await step('t', () => p.selectOption('[data-ij="type"]', 'cut'));
  await step('dr', () => p.fill('[data-ij="dr"]', '2'));
  await p.waitForTimeout(200);
  console.log(await p.textContent('.ij-r'));
  await p.screenshot({ path: O + 'inj.png' });
  await step('loc', () => p.selectOption('[data-ij="loc"]', 'limb'));
  console.log(await p.textContent('.ij-r'));
  await step('loc', () => p.selectOption('[data-ij="loc"]', 'skull'));
  console.log(await p.textContent('.ij-r'));
  await step('ok', () => p.click('[data-ijok]'));
  await p.waitForTimeout(400);
  console.log(await p.evaluate(() => JSON.stringify([state.char.data.hpLost, state.char.data.conds])));
  await step('edit', () => p.click('[data-act="edit"]'));
  await p.waitForTimeout(400);
  await step('name', () => p.fill('[data-gen]', 'Грок'));
  await step('st', () => p.click('[data-gea="st|1"]'));
  await p.waitForTimeout(300);
  for (const t of ['Черты', 'Навыки', 'Снаряжение']) {
    await step(t, () => p.click(`.stabs >> text=${t}`));
    await p.waitForTimeout(200);
    console.log(t, await p.$$eval('[data-ges],[data-geq],[data-gedel]', x => x.length));
  }
  await p.screenshot({ path: O + 'edit.png' });
  await step('save', () => p.click('[data-act="editsave"]'));
  await p.waitForTimeout(500);
  console.log(await p.evaluate(() => state.char.name + ' st ' + state.char.data.attrs.st));
  console.log(errs.join('\n'));
  await b.close();
})();
