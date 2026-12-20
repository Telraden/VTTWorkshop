// el-f5: F5 — обновить окно (решение автора 20.12.2026). Electron, данные во временной папке.
// Отложенная запись (лор пишется через 300 мс) успевает уйти до перезагрузки; вкладки и активная вкладка
// возвращаются; Ctrl+F5 — тоже перезагрузка.
// Запуск: node tools/tests/el-f5.js [папка сборки]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 400));
};
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2]));
  const p = await app.firstWindow();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const ready = () =>
    p.waitForFunction(() => window.api && window.api.desktop && window.VTT && VTT.Lore && VTT.Tabs, null, { timeout: 30000 });
  try {
    await ready();
    await p.waitForTimeout(1200);
    // две вкладки: главная и лор; правка лора без ожидания записи
    const before = await p.evaluate(async () => {
      VTT.Tabs.open({ view: 'home' });
      const c = VTT.Lore.newCampaign('Проверка F5');
      VTT.Lore.save();
      c.name = 'Проверка F5 — после правки';
      VTT.Lore.save();
      window.__f5mark = 1;
      return { id: c.id, tabs: VTT.Tabs.list ? VTT.Tabs.list().length : document.querySelectorAll('#tabs .tab').length };
    });
    const key = (code, mods = []) =>
      app.evaluate(
        ({ BrowserWindow }, [code, mods]) =>
          BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: mods }),
        [code, mods]
      );
    await key('F5');
    await p.waitForFunction(() => !window.__f5mark && window.VTT && VTT.Lore && VTT.Tabs, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const after = await p.evaluate(id => {
      const b = VTT.Lore.book(id);
      return { name: b && b.name, tabs: VTT.Tabs.list ? VTT.Tabs.list().length : document.querySelectorAll('#tabs .tab').length };
    }, before.id);
    ok('F5 перезагружает окно', true);
    ok('отложенная запись лора дошла до перезагрузки', after.name === 'Проверка F5 — после правки', after.name);
    ok('вкладки остались', after.tabs === before.tabs && after.tabs >= 2, JSON.stringify([before.tabs, after.tabs]));
    // Ctrl+F5
    await p.evaluate(() => (window.__f5mark = 2));
    await key('F5', ['control']);
    await p.waitForFunction(() => !window.__f5mark && window.VTT && VTT.Lore, null, { timeout: 30000 });
    ok('Ctrl+F5 перезагружает окно', true);
    await p.waitForTimeout(1200);
    ok('без ошибок на странице', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('исключение', false, e.message);
  } finally {
    await app.close().catch(() => {});
  }
  const bad = res.filter(x => !x).length;
  console.log(bad ? `el-f5: ${res.length - bad} из ${res.length}` : `el-f5: все ${res.length} прошли`);
  process.exit(bad ? 1 : 0);
})();
