const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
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
  await p.evaluate(async () => {
    const mk = (n, sk, units) => ({ id: n, name: n, skill: sk, units });
    const u = (n, ts, qty, x = {}) => ({
      n,
      ts,
      qty,
      tl: 3,
      tlNow: 3,
      cls: [],
      neu: [],
      raise: 100000,
      maint: 20000,
      qe: 'basic',
      qt: 'avg',
      ...x,
    });
    await api.kvSet('mass', {
      armies: [
        mk('А', 12, [u('Пехота', 4, 10), u('Ополчение', 2, 10, { qe: 'poor' })]),
        mk('Б', 10, [u('Лучники', 3, 10, { f: { herm: true } })]),
        mk('В', 14, [u('Гвардия', 5, 20)]),
      ],
    });
  });
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(900);
  await step('a', () => p.selectOption('[data-mb="a"]', { label: 'А' }));
  await step('b', () => p.selectOption('[data-mb="b"]', { label: 'В' }));
  const so = async () => (await p.$$eval('p', x => x.map(y => y.textContent).find(t => t.startsWith('СО:')) || '')).slice(0, 90);
  console.log('без союзника:', await so());
  await step('a2', () => p.selectOption('[data-mb="a2"]', { label: 'Б' }));
  console.log(
    'с союзником:',
    await so(),
    '|',
    await p.$$eval('.ms-side h3', x => x.map(y => y.textContent).join(' / ')),
    '|',
    await p.$$eval('.ms-side p.small.muted', x =>
      x
        .map(y => y.textContent)
        .filter(t => t.startsWith('Союзники'))
        .join('')
    )
  );
  await step('round', () => p.click('[data-mround]'));
  console.log('раунд:', (await p.$eval('.ms-log', x => x.innerText)).replace(/\n+/g, ' / ').slice(0, 230));
  // химическая атака по стороне А (ТУ атакующего 7): все ТУ3 без герметичных теряют 40%
  await step('wopen', () => p.click('summary:has-text("Оружие массового поражения")'));
  await step('chem', () => p.click('[data-mwmd="chem|a"]'));
  console.log(
    'после химии:',
    await p.evaluate(() => JSON.stringify(Mass._db().armies.map(a => [a.name, a.units.map(u => u.qty)]))),
    '| chem',
    await p.evaluate(() => JSON.stringify(Mass._db().battle.chem))
  );
  await step('undo', () => p.click('[data-mwundo]'));
  console.log('отмена:', await p.evaluate(() => JSON.stringify(Mass._db().armies.map(a => a.units.map(u => u.qty)))));
  // выделение отряда 30%
  await step('det', () => p.click('[data-madet="В"]'));
  await step('pct', () => p.fill('#mdPct', '30'));
  await step('go', () => p.click('#mdGoP'));
  console.log(
    'армии:',
    await p.evaluate(() => JSON.stringify(Mass._db().armies.map(a => [a.name, a.units.map(u => u.qty)]))),
    '|',
    await p.textContent('#toast')
  );
  // тыл: пример книги — содержание 5500К, линия по земле и воде
  await p.evaluate(async () => {
    const d = Mass._db();
    d.armies[0].units = [{ n: 'X', ts: 1, qty: 1, tl: 8, tlNow: 8, cls: [], neu: [], raise: 0, maint: 5500000, qe: 'basic', qt: 'avg' }];
    d.armies[0].logi = { line: 'landwater', terr: 1, adm: 's0', sk: 12, repl: 0 };
    d.armies[0].logiOpen = true;
    await api.kvSet('mass', d);
  });
  await step('home', () => p.click('#goHome'));
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(700);
  console.log('тыл:', (await p.$$eval('.ms-logi table', x => x[0].innerText)).replace(/\n+/g, ' / ').replace(/\t/g, ' = '));
  await step('low', () => p.selectOption('[data-ma="А|ready"]', 'low'));
  console.log(
    'низкая боеготовность, СО А:',
    await p.evaluate(() => Mass.sum(Mass._db().armies[0], null).ts),
    '|',
    await p.$eval('.ms-logi summary', x => x.textContent)
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
