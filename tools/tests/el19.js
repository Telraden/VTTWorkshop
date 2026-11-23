const { _electron } = require('playwright');
const O = __dirname + '/el19/';
require('fs').mkdirSync(O, { recursive: true });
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
  await p.waitForTimeout(2500);
  const step = async (n, f) => {
    try {
      p.setDefaultTimeout(5000);
      await f();
      await p.waitForTimeout(400);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  for (const sys of ['avpp', 'dnd2024']) {
    await step('home', () => p.click('#goHome'));
    await step('new ' + sys, async () => {
      await p.click('[data-pick="new"]');
      await p.click(`[data-sysgo="${sys}"]`);
    });
    await p.waitForTimeout(2500);
    await step('sheet', () => p.click('[data-tab="sheet"]'));
    await p.waitForTimeout(800);
    await p.screenshot({ path: O + sys + '.png' });
    await step('chron', () => p.click('[data-tab="chron"]'));
    await p.waitForTimeout(500);
  }
  await step('home', () => p.click('#goHome'));
  await step('mass', () => p.click('[data-go2="mass"]'));
  await p.waitForTimeout(600);
  await step('mnew', () => p.click('[data-manew]'));
  await step('madd', () => p.selectOption('[data-maadd]', { index: 5 }));
  await p.screenshot({ path: O + 'mass.png' });
  await step('home', () => p.click('#goHome'));
  await step('tokens', () => p.click('[data-go2="tokens"]'));
  await p.waitForTimeout(600);
  await p.screenshot({ path: O + 'tokens.png' });
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-go2="table"]'));
  await p.waitForTimeout(800);
  await step('home', () => p.click('#goHome'));
  await step('settings', () => p.click('[data-go="about"]'));
  await p.screenshot({ path: O + 'about.png', fullPage: true });
  console.log(errs.length ? errs.join('\n') : 'OK');
  await app.close();
})();
