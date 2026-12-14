// Снимки экрана игрока в сетевой игре (для глаз): две копии приложения, игрок выбирает персонажа, открывает стол,
// вкладки «Персонаж», «Чат», «Бой», «Выбранное». Снимки — tools/tests/sweep-net-*.png
// Запуск: node tools/tests/sweep-net.js
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30995;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-sn-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-sn-p-'));
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  const errs = [];
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    for (const w of [h, p]) {
      await w.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
      w.on('pageerror', e => errs.push('PE ' + e.message));
    }
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(async () => {
      await api.charSave({ id: 's-hero', name: 'Герой', system: 'gurps4', data: { total: 150 }, fields: {} });
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    // стол ведущего с токеном героя
    await h.evaluate(() => (VTT && VTT.go ? VTT.go('table') : null)).catch(() => {});
    await h
      .click('[data-mnuhsec="play"]')
      .then(() => h.click('#mmhPane [data-go2="table"]'))
      .catch(() => {});
    await new Promise(r => setTimeout(r, 2500));
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await new Promise(r => setTimeout(r, 1500));
    await p.evaluate(() => api.netPick('s-hero'));
    await new Promise(r => setTimeout(r, 1500));
    const shot = async n => {
      await new Promise(r => setTimeout(r, 900));
      await p.screenshot({ path: `tools/tests/sweep-net-${n}.png` });
    };
    await shot('01-after-pick');
    // стол игрока
    await p.click('#goHome').catch(() => {});
    await new Promise(r => setTimeout(r, 1200));
    await p
      .click('[data-mnuhsec="play"]')
      .then(() => p.click('#mmhPane [data-go2="table"]'))
      .catch(e => errs.push('нет кнопки стола: ' + e.message.slice(0, 120)));
    await new Promise(r => setTimeout(r, 3000));
    await shot('02-table');
    for (const t of ['actors', 'chat', 'combat', 'token', 'settings']) {
      const ok = await p.$(`[data-ttab="${t}"]`);
      if (!ok) continue;
      await ok.click().catch(() => {});
      await shot('03-' + t);
    }
    const tabs = await p.$$eval('[data-ttab]', b => b.map(x => x.dataset.ttab));
    console.log('вкладки игрока:', tabs.join(', '));
  } catch (e) {
    errs.push('SW ' + e.message.slice(0, 300));
  }
  console.log(errs.length ? 'ОШИБКИ:\n' + errs.join('\n') : 'ошибок нет');
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
})();
