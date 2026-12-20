const { chromium } = require('playwright');
const O = __dirname + '/hm1/';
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
  await step('cnew', () => p.click('[data-cnew]'));
  await p.waitForTimeout(600);
  // новая кампания сразу предлагает дату в игре; окно можно закрыть и задать дату позже
  console.log('date dialog:', !!(await p.$('[data-cdok]')));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  await p.screenshot({ path: O + 'h1.png' });
  console.log('tabs:', await p.$$eval('.ctab', x => x.map(y => y.textContent.trim()).join(' | ')));
  // перетаскивание персонажа на вкладку
  await step('all', () => p.click('[data-ctab=""]'));
  await p.waitForTimeout(300);
  await step('drag', () => p.dragAndDrop('.citem >> nth=0', '[data-ctab="Тест"]'));
  await p.waitForTimeout(900);
  console.log(
    await p.evaluate(async () => {
      const l = await api.charList();
      const b = Lore.byName('Тест');
      return JSON.stringify(l.map(c => [c.name, c.campaign, !!c.campId])) + ' sys:' + Lore.book(b.id).sys;
    })
  );
  await step('tab', () => p.click('[data-ctab="Тест"]'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 'h2.png' });
  // «Новый персонаж» на вкладке кампании — кнопка строки «Персонажи» (берет кампанию вкладки)
  await step('hnew', async () => p.click((await p.$('[data-hnew]')) ? '[data-hnew]' : '#hRoster .h-newb'));
  await p.waitForTimeout(1500);
  console.log('new char:', await p.evaluate(() => state.char && [state.char.system, state.char.campaign].join()));
  // правка в «Создании» (возраст): нетронутый пустой черновик главная удаляет сама (отметка Fresh в util-base.js, вне файла персонажа), а этот должен остаться
  const touch = () =>
    p.evaluate(async () => {
      state.char.facts[0].v = '30';
      await api.charSave(state.char);
    });
  await touch();
  await step('home', () => p.click('#goHome'));
  // чужая система: «Новый персонаж» на вкладке кампании сразу берет систему кампании — выбор системы со вкладки «Все»
  await step('all0', () => p.click('[data-ctab=""]'));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="pf2e"]'));
  await p.waitForTimeout(1500);
  await touch();
  await step('home', () => p.click('#goHome'));
  await p.waitForTimeout(400);
  await step('all', () => p.click('[data-ctab=""]'));
  const pf = await p.evaluate(async () => (await api.charList()).find(c => c.system === 'pf2e').id);
  await step('drag2', () => p.dragAndDrop(`[data-cdrag="${pf}"]`, '[data-ctab="Тест"]'));
  await p.waitForTimeout(700);
  console.log(
    'pf2 in camp:',
    await p.evaluate(async id => (await api.charLoad(id)).campaign || 'нет', pf),
    '| toast:',
    await p.textContent('#toast')
  );
  await step('tab', () => p.click('[data-ctab="Тест"]'));
  await step('table', () => p.click('[data-htable]'));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 't.png' });
  console.log(
    'table camp:',
    await p.$eval('[data-tcamp]', x => x.selectedOptions[0].textContent),
    'chars:',
    await p.$$eval('[data-taddc]', x => x.length),
    'scenes:',
    await p.$$eval('[data-tscene]', x => x.length)
  );
  console.log(errs.join('\n'));
  await b.close();
})();
