const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 860 }, deviceScaleFactor: 1 })).newPage();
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
  for (const [sys, item, cat] of [
    ['gurps4', 'Assault Rifle, 5.56mm', 'Missile Weapon'],
    ['dnd2024', 'Longbow', 'Оружие / Воинское дальнего боя'], // разделы деревом (аудит 4, п. 27)
    ['pf2e', 'Chain Mail', 'armor'],
  ]) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(2200);
    await step('comp', () => p.click('#compBtn'));
    await p.waitForTimeout(800);
    await step('type', () => p.click('[data-cpty="item"]'));
    const cats = await p.$$eval('.cp-cat option', o => o.map(x => x.textContent));
    console.log(
      sys,
      'категорий:',
      cats.length - 1,
      '|',
      cats.slice(1, 6).join(' ; '),
      '| ТУ:',
      await p.$$eval('.cp-tl option', o => o.length).catch(() => 0)
    );
    // редкие фильтры (категория и др.) — под «Еще фильтры»
    await p.evaluate(() => document.querySelectorAll('.cp-more').forEach(d => (d.open = true)));
    await step('cat', () => p.selectOption('.cp-cat', cat));
    console.log('  в категории:', await p.textContent('.cp-n'));
    await step('q', () => p.fill('.cp-q', item));
    await step('pick', () => p.click('.cp-list button >> nth=0'));
    console.log('  строка списка:', (await p.$eval('.cp-list button', x => x.innerText)).replace(/\n/g, ' / '));
    console.log(
      '  свойства:',
      (
        await p.$$eval('.cp-props tr', x =>
          x.map(y => y.querySelector('th').textContent + ': ' + y.querySelector('td').textContent).join(' | ')
        )
      ).slice(0, 330)
    );
    console.log(
      '  таблицы:',
      await p.$$eval('.cp-r h4', x => x.map(y => y.textContent).join(', ')),
      '|',
      (
        await p.$$eval('.cp-tb tr', x =>
          x
            .slice(0, 2)
            .map(y => y.innerText.replace(/\t/g, ' · '))
            .join(' || ')
        )
      ).slice(0, 260)
    );
    if (sys === 'gurps4') await p.screenshot({ path: __dirname + '/cp1.png' });
    await p.evaluate(() => {
      const m = document.querySelector('#mdl');
      m && m.remove();
    });
  }
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
