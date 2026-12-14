const { chromium } = require('playwright');
const O = __dirname + '/b7/';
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
  await step('g', () => p.click('[data-sysgo="pf2e"]'));
  await p.waitForTimeout(1800);
  await p.evaluate(async () => {
    const S = await Sys.get('pf2e');
    const it = S.lib.equipment.find(x => (x.traits || []).includes('invested'));
    PF2.take(S, state.char, { raw: it, type: 'item' });
    await api.charSave(state.char);
  });
  // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await p.waitForTimeout(800);
  const per0 = await p.evaluate(() => PF2.calc(state.sys, state.char.data).per.v);
  // поля бонуса — в окне (askForm)
  await step('badd', () => p.click('[data-pbadd]'));
  await step('bn', () => p.fill('.ask-form [data-askf="name"]', 'Благословение'));
  await step('bs', () => p.selectOption('.ask-form [data-askf="sel"]', 'perception'));
  await step('bt', () => p.selectOption('.ask-form [data-askf="type"]', 'status'));
  await step('bok', () => p.click('.ask-form [data-ask="1"]'));
  console.log(
    'per',
    per0,
    '->',
    await p.evaluate(() => PF2.calc(state.sys, state.char.data).per.v),
    'buffs',
    await p.$$eval('.pbf li', x => x.length)
  );
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
  console.log(tabs.join());
  for (const t of tabs) {
    await p.click(`.stabs >> text=${t}`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.$('[data-pinv]')) {
      await p.click('[data-pinv]');
      await p.waitForTimeout(300);
      console.log('inv:', await p.evaluate(() => state.char.data.equip.filter(e => e.invested).length));
      break;
    }
  }
  await step('comp', () => p.keyboard.press('Control+q'));
  await p.waitForTimeout(700);
  // число полей фильтра (уровень — в общей строке, остальное — под «Еще фильтры»)
  console.log('f2:', await p.$$eval('.cp-f2 select, .cp-lmin, .cp-lmax', x => x.length));
  await step('lmin', () => p.fill('.cp-lmin', '5'));
  await p.locator('.cp-lmin').dispatchEvent('change');
  await step('lmax', () => p.fill('.cp-lmax', '5'));
  await p.locator('.cp-lmax').dispatchEvent('change');
  await step('more', () => p.click('.cp-more > summary'));
  await step('tr', () => p.selectOption('.cp-tr', 'fire'));
  await p.waitForTimeout(300);
  console.log(
    await p.textContent('.cp-n'),
    '|',
    await p.$$eval('.cp-list b', x =>
      x
        .slice(0, 4)
        .map(y => y.textContent)
        .join('; ')
    )
  );
  await p.screenshot({ path: O + 'comp.png' });
  await step('esc', () => p.keyboard.press('Escape'));
  // roll links in lore
  await step('home', () => p.click('#goHome'));
  await step('lore', () => p.click('[data-mnuhsec="world"]'));
  await step('nb', () => p.click('[data-lnb="campaign"]'));
  await step('np', () => p.click('[data-lnp]'));
  await step('ed', async () => {
    await p.click('.lr-ed');
    await p.keyboard.type('Ловушка: [[/r 2d6+3|Урон]] и [[/r 3d6 против 12|Зрение]] и [[Страница]]');
  });
  await step('view', () => p.click('[data-ledit="0"]'));
  await p.waitForTimeout(500);
  console.log('rl:', await p.$$eval('.rl', x => x.map(y => y.textContent).join()), 'lk:', await p.$$eval('.lr-v .lk', x => x.length));
  await step('rl', () => p.click('.rl >> nth=1'));
  console.log(await p.textContent('#dTotal'));
  console.log(errs.join('\n'));
  await b.close();
})();
