// Собранное приложение: «Открыть папку» автокопий (папка есть, оболочка открывает ее без ошибки) и ползунок
// масштаба в живом окне (масштаб окна меняется, интерфейс не разъезжается — снимки 100% и 130%).
// Запуск: node tools/tests/el-qol2.js <папка сборки> [папка для снимков]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-ud-')),
    shots = process.argv[3] || os.tmpdir(),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  try {
    const p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.waitForTimeout(2500);
    // «Открыть папку»: оболочка открывает userData/backups; shell.openPath возвращает '' при успехе
    const bdir = path.join(ud, 'backups');
    ok('папка автокопий есть', fs.existsSync(bdir) && fs.statSync(bdir).isDirectory(), bdir);
    const r = await p.evaluate(() => window.api.bakOpenDir());
    ok('«Открыть папку» открывает ее без ошибки', r === '' || r === undefined || r === true, JSON.stringify(r));
    // масштаб из настроек: ползунок в разделе «Удобства»
    await p.evaluate(() => VTT.go('about'));
    await p.waitForTimeout(1200);
    const sl = await p.$('input[type="range"][data-qset="scale"]');
    ok('ползунок масштаба найден', !!sl);
    await p.screenshot({ path: path.join(shots, 'el-zoom-100.png') });
    if (sl) {
      await sl.evaluate(e => {
        e.value = '130';
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await p.waitForTimeout(1200);
    }
    const zf = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
    ok('масштаб окна стал 1,3', Math.abs(zf - 1.3) < 0.02, String(zf));
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('при 130% нет прокрутки вбок', over <= 1, String(over));
    // снимок самим окном (снимок Playwright при масштабе окна режется по старому размеру)
    const png = await app.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')
    );
    fs.writeFileSync(path.join(shots, 'el-zoom-130.png'), Buffer.from(png, 'base64'));
    const cut = await p.evaluate(
      () =>
        [...document.querySelectorAll('main .blk, .top, .tabs-bar')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length
    );
    ok('при 130% блоки не выходят за край окна', cut === 0, String(cut));
    // вернуть 100% и проверить, что запомнилось
    if (sl) {
      await sl.evaluate(e => {
        e.value = '100';
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await p.waitForTimeout(800);
    }
    const zf2 = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
    ok('обратно 100%', Math.abs(zf2 - 1) < 0.02, String(zf2));
  } catch (e) {
    ok('без исключений', false, e.message);
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(ud, { recursive: true, force: true });
  }
  const bad = res.filter(x => !x).length;
  console.log(`el-qol2: ${res.length - bad} из ${res.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
