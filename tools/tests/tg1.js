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
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(2200);
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  // эффект «−2 к защите» и «+1 к любому»
  await step('bsk', () => p.click('#bskBtn'));
  await step('nm', () => p.fill('#bskName', 'Скользко'));
  await step('v', () => p.fill('#bskVal', '-2'));
  await step('tag', () => p.selectOption('#bskTag', 'def'));
  await step('fadd', () => p.click('[data-bsk="fadd"]'));
  await step('nm2', () => p.fill('#bskName', 'Благословение'));
  await step('v2', () => p.fill('#bskVal', '1'));
  await step('tag2', () => p.selectOption('#bskTag', ''));
  await step('fadd2', () => p.click('[data-bsk="fadd"]'));
  await step('close', () => p.click('[data-bsk="close"]'));
  console.log('кнопка:', await p.textContent('#bskBtn'));
  const rollBy = async title => {
    const r = await p.evaluate(t => {
      const b = [...document.querySelectorAll('[data-wroll]')].find(x => JSON.parse(x.dataset.wroll).title === t);
      if (!b) return null;
      const s = JSON.parse(b.dataset.wroll);
      b.click();
      return s;
    }, title);
    await p.waitForTimeout(400);
    return [r && r.target, r && r.tags, await p.evaluate(() => JSON.stringify([Dice.cur.spec.target, Dice.cur.notes]))];
  };
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.evaluate(() => [...document.querySelectorAll('[data-wroll]')].some(x => JSON.parse(x.dataset.wroll).title === 'Уклонение')))
      break;
  }
  console.log('уклонение:', JSON.stringify(await rollBy('Уклонение')));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.evaluate(() => [...document.querySelectorAll('[data-wroll]')].some(x => JSON.parse(x.dataset.wroll).title === 'Воля')))
      break;
  }
  console.log('воля:', JSON.stringify(await rollBy('Воля')));
  await p.reload();
  await p.waitForTimeout(1500);
  console.log('после перезапуска эффектов:', await p.evaluate(() => Basket.effects.length), await p.textContent('#bskBtn'));
  // опыт в шапке FoM2 (после перезапуска вкладка возвращает на прежний экран — сначала на главную)
  await step('home', () => p.click('#goHome'));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="fom2"]'));
  await p.waitForTimeout(1500);
  await step('xp', async () => {
    await p.fill('[data-cxp]', '7');
    await p.dispatchEvent('[data-cxp]', 'change');
  });
  await p.waitForTimeout(400);
  console.log('опыт FoM2:', await p.evaluate(() => state.char.xp), '|', await p.textContent('#toast'));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
