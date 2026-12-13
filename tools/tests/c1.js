const { chromium } = require('playwright');
const O = __dirname + '/c1/';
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
  // set campaign on first char
  const cname = await p.evaluate(async () => {
    const l = await api.charList();
    const c = await api.charLoad(l[0].id);
    c.campaign = 'Тест';
    await api.charSave(c);
    return c.name;
  });
  await step('lore', () => p.click('[data-mnuhsec="world"]').then(() => p.click('[data-go2="lore"]')));
  await step('nb', () => p.click('[data-lnb="campaign"]'));
  await step('name', () => p.fill('[data-lb="name"]', 'Тест'));
  await p.locator('[data-lb="name"]').dispatchEvent('change');
  await p.waitForTimeout(400);
  await step('chron', () => p.click('[data-lchron]'));
  await p.waitForTimeout(800);
  await p.screenshot({ path: O + 'over.png' });
  await step('cast', () => p.click('[data-cs="cast"]'));
  await step('nnew', () => p.click('[data-nnew]'));
  await step('nname', () => p.fill('[data-nf="name"]', 'Валерия Зиновьевна'));
  await step('nrole', () => p.fill('[data-nf="role"]', 'Барыня'));
  await step('ndone', () => p.click('[data-ndone]'));
  await step('rnew', () => p.click('[data-rnew]:not([data-rnew="1"])'));
  await step('rt', () => p.selectOption('[data-rf$="|type"]', 'lord'));
  await step('rdone', () => p.click('[data-rdone]'));
  await p.screenshot({ path: O + 'npc.png' });
  await step('cback', () => p.click('[data-cback]'));
  await step('nnew2', () => p.click('[data-nnew]'));
  await step('nname2', () => p.fill('[data-nf="name"]', 'Дементий'));
  await step('ndone2', () => p.click('[data-ndone]'));
  await step('rnew2', () => p.click('[data-rnew]:not([data-rnew="1"])'));
  await step('rt2', () => p.selectOption('[data-rf$="|type"]', 'enemy'));
  await step('rdone2', () => p.click('[data-rdone]'));
  await step('rels', () => p.click('[data-cs="rels"]'));
  await p.waitForTimeout(600);
  await p.screenshot({ path: O + 'rels.png' });
  await step('sess', () => p.click('[data-cs="sess"]'));
  await step('snew', () => p.click('[data-snew]'));
  await step('ed', async () => {
    await p.click('.ch-ed');
    await p.keyboard.type('Барыня Валерия зарядила ' + 'Дементий' + ' на поиски. ' + (await Promise.resolve('')));
  });
  await step('start', () => p.click('[data-sstart]'));
  await step('stop', () => p.click('[data-sstop]'));
  await p.screenshot({ path: O + 'sess.png' });
  await step('time', () => p.click('[data-cs="time"]'));
  await step('enew', () => p.click('[data-enew]'));
  await step('etitle', () => p.fill('[data-ef$="|title"]', 'Падение Красной горы'));
  await step('eref', () => p.selectOption('[data-eref]', { index: 1 }));
  await step('edone', () => p.click('[data-edone]'));
  await p.screenshot({ path: O + 'time.png' });
  await step('hier', () => p.click('[data-cs="hier"]'));
  await step('onew', () => p.click('[data-onew]'));
  await step('okid', () => p.locator('[data-okid]').nth(1).click());
  await p.screenshot({ path: O + 'hier.png' });
  await step('crews', () => p.click('[data-cs="crews"]'));
  await step('gnew', () => p.click('[data-gnew]'));
  await step('gm', () => p.selectOption('[data-gmadd]', { index: 1 }));
  await p.screenshot({ path: O + 'crew.png' });
  await step('favs', () => p.click('[data-cs="favs"]'));
  await step('fnew', () => p.click('[data-fnew]'));
  await step('fdone', () => p.click('[data-fdone]'));
  await p.screenshot({ path: O + 'favs.png' });
  await step('over', () => p.click('[data-cs="over"]'));
  await p.screenshot({ path: O + 'over2.png', fullPage: true });
  // char tab
  await step('pc', () => p.locator('.ch-card').first().click());
  await p.waitForTimeout(800);
  await p.screenshot({ path: O + 'char.png', fullPage: true });
  await step('lf', () => p.click('[data-lfnew]'));
  await step('lfd', () => p.click('[data-lfdone]'));
  console.log(errs.join('\n'));
  await b.close();
})();
