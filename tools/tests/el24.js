// приложение без --dbg: имен модулей в window нет, интерфейс работает
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2]));
  const p = await app.firstWindow();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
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
  console.log('globals:', await p.evaluate(() => [typeof window.state, typeof window.Table, typeof window.VTT].join()));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('sys', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(2500);
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  console.log('лист:', await p.evaluate(() => document.querySelector('#view').innerText.length > 200));
  await step('home', () => p.click('#goHome'));
  for (const g of ['table', 'mass', 'lore']) {
    await step(g, () =>
      p
        // «Стол» — плитка раздела «Играть», «Мир» открывается сразу, остальное — плитки «Инструментов»
        .click(`[data-mnuhsec="${g === 'lore' ? 'world' : g === 'table' ? 'play' : 'tools'}"]`)
        .then(() => (g === 'lore' ? null : p.click(`[data-go2="${g}"]`)))
    );
    await p.waitForTimeout(900);
    console.log(g, await p.evaluate(() => document.querySelector('#view').innerText.length));
    await step('home', () => p.click('#goHome'));
  }
  await step('comp', () => p.click('#compBtn'));
  await step('quick', () => p.keyboard.press('Escape'));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await app.close();
})();
