const { chromium } = require('playwright');
const O = __dirname + '/mc1/';
require('fs').mkdirSync(O, { recursive: true });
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
  await p.evaluate(() => {
    window.askText = async (t, d) => d || 'Тест';
  });
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(15000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(600);
  // пример из книги: Ричард СО 75.5 (кавалерия 37.5, стрелки 4), Стрикланд СО 120 (кав 25, стр 9)
  await p.evaluate(async () => {
    const db = Mass._db();
    const U = (n, ts, cls, qty) => ({
      n,
      ts,
      sup: false,
      cls,
      neu: [],
      tr: 0,
      wt: '1',
      mob: 'Пешком',
      raise: 0,
      maint: 0,
      tl: 3,
      dbl: false,
      qty,
      own: true,
    });
    db.armies = [
      {
        id: 'r',
        name: 'Ричард',
        skill: 10,
        units: [U('Рыцари', 37.5, ['Кав'], 1), U('Арбалетчики', 4, ['Стр'], 1), U('Пехота', 34, [], 1)],
      },
      {
        id: 's',
        name: 'Стрикланд',
        skill: 12,
        units: [U('Кавалерия', 25, ['Кав'], 1), U('Стрелки', 9, ['Стр'], 1), U('Пехота', 86, [], 1)],
      },
    ];
    db.battle.a = 'r';
    db.battle.b = 's';
    await api.kvSet('mass', db);
  });
  await step('home', () => p.click('#goHome'));
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(600);
  console.log(
    await p.evaluate(() => {
      const b = Mass.basics(Mass._db().battle);
      return JSON.stringify({
        a: b.a,
        b: b.b,
        ratio: b.ratio,
        rel: [1.4, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 50].map(Mass.relBonus),
        loss: [0, 1, 4, 7, 10, 15, 20].map(Mass.lossRow),
      });
    })
  );
  await p.screenshot({ path: O + 'mass.png', fullPage: true });
  await step('sa', () => p.selectOption('[data-ms="a|st"]', 'def'));
  await step('sb', () => p.selectOption('[data-ms="b|st"]', 'ind'));
  for (let i = 0; i < 4; i++) {
    if (await p.$('[data-mround]')) await step('round', () => p.click('[data-mround]'));
  }
  console.log(
    await p.$$eval('.ms-log', x =>
      x
        .map(y => y.innerText)
        .join('\n---\n')
        .slice(0, 4500)
    )
  );
  await step('add', () => p.selectOption('[data-maadd="r"]', { index: 3 }));
  await step('new', () => p.click('[data-manew]'));
  await step('own', () => p.click('[data-maown] >> nth=0'));
  await p.screenshot({ path: O + 'mass2.png', fullPage: true });
  console.log(errs.join('\n'));
  await b.close();
})();
