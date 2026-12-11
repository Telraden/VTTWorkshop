// Карточка предмета АвПП в компендиуме: качество и материал наверху, список материала не закрывается от щелчка
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
  await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await p.waitForTimeout(1800);
  await p.click('.wz-s[data-step="name"]');
  await p.click('[data-avrace="орк"]');
  await p.click('[data-wotab="class"]');
  await p.click('[data-avcls="воин"]');
  await p.waitForTimeout(400);
  await p.keyboard.press('Control+q');
  await p.fill('.cp-q', 'Палаш');
  await p.waitForTimeout(600);
  await p.click('.cp-list button >> nth=0');
  await p.waitForTimeout(500);
  const pos = await p.evaluate(() => {
    const bar = document.querySelector('.cp-d .gr-bar, .gr-bar'),
      r = bar.closest('[class*="cp-"]').parentElement;
    const all = [...document.querySelectorAll('.gr-bar, .buywrap, .cp-props, .cp-ud')];
    return all.map(x => x.className.split(' ')[0]).join(' > ');
  });
  console.log('порядок:', pos);
  const sel = await p.$('[data-grm]');
  await sel.click();
  await p.waitForTimeout(400);
  const same = await p.evaluate(s => document.contains(s) && document.activeElement === s, sel);
  console.log('список после щелчка на месте и в фокусе:', same);
  const vals = await p.$$eval('[data-grm] option', x => x.map(o => o.value).filter(Boolean));
  await p.selectOption('[data-grm]', vals[vals.length - 1]);
  await p.waitForTimeout(400);
  console.log(
    'материал выбран:',
    await p.$eval('[data-grm]', s => s.value),
    '| цена:',
    await p.$eval('.buywrap', x => x.textContent.replace(/\s+/g, ' ').slice(0, 80))
  );
  await p.click('[data-grq] >> nth=2');
  await p.waitForTimeout(400);
  console.log('качество:', await p.$eval('[data-grq].on', x => x.textContent));
  await p.screenshot({
    path: __dirname + '/shop-grade.png',
    clip: await p.$eval('.gr-bar', x => {
      const r = x.parentElement.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 700) };
    }),
  });
  console.log(errs.join('\n') || 'ошибок нет');
  await b.close();
})();
