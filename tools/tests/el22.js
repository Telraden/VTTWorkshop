const { _electron } = require('playwright');
(async () => {
  const app = await _electron.launch({
    executablePath: '/home/claude/forge/node_modules/electron/dist/electron',
    args: ['/home/claude/forge', '--no-sandbox'],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
  });
  const p = await app.firstWindow();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.waitForTimeout(2500);
  const step = async (n, f) => {
    try {
      p.setDefaultTimeout(5000);
      await f();
      await p.waitForTimeout(500);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  console.log('electron', await app.evaluate(() => process.versions.electron));
  await step('table', () => p.click('[data-go2="table"]'));
  await p.waitForTimeout(1500);
  console.log('scenes', await p.evaluate(() => Table._dbg().sc.name));
  await step('left', () => p.click('[data-tui="left"]'));
  await step('stat', () => p.click('button:has-text("Статист")'));
  await p.waitForTimeout(1500);
  await step('home', () => p.click('#goHome'));
  await step('lore', () => p.click('[data-go2="lore"]'));
  await p.waitForTimeout(1200);
  console.log('lore books', await p.evaluate(async () => (await Parts.load('lore', 'books')).books.length));
  console.log(
    JSON.stringify(
      await p.evaluate(async () => {
        const t = await api.kvGet('table');
        const l = await api.kvGet('lore');
        return { tableIndex: Object.keys(t), parts: t.parts, loreIndex: l && Object.keys(l) };
      })
    )
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await app.close();
})();
