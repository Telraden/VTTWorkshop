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
  console.log(
    await p.evaluate(() =>
      cleanHTML(
        '<p onclick="x()">ok <b>жир</b><img src="x" onerror="alert(1)"><script>alert(2)<\/script><a href="javascript:alert(3)">l</a><a href="#" class="lk">k</a><img src="data:image/png;base64,AAA"><iframe src="x"></iframe><a href="data:text/html,<script>1<\/script>">d</a></p>'
      )
    )
  );
  const ok = await p.evaluate(async () => {
    const l = await api.charList();
    const c = await api.charLoad(l[0].id);
    c.texts = [{ id: 't1', title: 'T', html: '<img src=x onerror="window.__pwn=1"><p>текст</p>' }];
    await api.charSave(c);
    return true;
  });
  await step('open', () => p.click('.copen'));
  await p.waitForTimeout(900);
  await step('texts', () => p.click('[data-tab="texts"]'));
  await p.waitForTimeout(500);
  console.log('pwn:', await p.evaluate(() => window.__pwn || 0), '| html:', await p.evaluate(() => state.char.texts[0].html));
  console.log(errs.join('\n'));
  await b.close();
})();
