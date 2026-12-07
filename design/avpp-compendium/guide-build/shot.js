const { chromium } = require('D:/Claude Projects/forge/node_modules/playwright');
(async () => {
  const f = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  await p.goto('file:///' + f.split(String.fromCharCode(92)).join('/'));
  await p.waitForTimeout(500);
  for (const [t, sec, out] of [['t10', 'Наложение чар', 'sh1.png'], ['t3', null, 'sh2.png']]) {
    await p.evaluate(t => document.querySelector('[role=tab][data-t="' + t + '"]').click(), t);
    await p.waitForTimeout(200);
    const el = await p.evaluateHandle(([t, sec]) => {
      const s = document.getElementById(t);
      if (sec) { const d = [...s.querySelectorAll('details.sec')].find(d => d.querySelector('summary').textContent.includes(sec)); d.open = true; return d; }
      const c = s.querySelector('.tog'); c.click(); c.querySelectorAll('details').forEach(d => d.open = true); return c;
    }, [t, sec]);
    await el.asElement().scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    await el.asElement().screenshot({ path: out });
  }
  await b.close();
})();
