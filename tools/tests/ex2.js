const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  let n = 0;
  await p.exposeFunction('__snap', async () => {
    await p.pdf({ path: __dirname + `/land_${++n}.pdf`, preferCSSPageSize: true, printBackground: true });
  });
  for (const sys of ['gurps4', 'dnd2024']) {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(2200);
    await p.evaluate(() => {
      api.desktop = false;
      api.printPdf = async () => {
        await window.__snap();
        return 'x';
      };
    });
    await p.click('[data-tab="export"]');
    await p.waitForTimeout(400);
    await p.click('[data-ex="landpdf"]');
    await p.waitForTimeout(2500);
    console.log(
      sys,
      'после печати: класс pland снят',
      await p.evaluate(() => !document.body.classList.contains('pland') && !document.querySelector('#print').innerHTML)
    );
  }
  console.log(errs.join('\n') || 'OK');
  await b.close();
})();
