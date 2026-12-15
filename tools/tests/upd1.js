// Обновление из приложения (app/updates.js, main.js app:checkUpdate / app:downloadUpdate / app:installUpdate).
// Приложение Electron: проверка выпуска на GitHub (открытый репозиторий с установщиком .exe — по умолчанию Notepad++),
// скачивание со сверкой размера и SHA-256, отказ для адреса не с GitHub и для установщика вне папки обновлений,
// раздел «Обновления» в настройках. Установка не запускается.
// Запуск: node tools/tests/upd1.js [папка сборки] [владелец/репозиторий]
const { _electron } = require('playwright');
const fs = require('fs');
const { elLaunch } = require('./el-launch');
(async () => {
  const repo = process.argv[3] || 'notepad-plus-plus/notepad-plus-plus';
  const app = await _electron.launch(elLaunch(process.argv[2]));
  const p = await app.firstWindow();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.waitForTimeout(2500);
  try {
    const r = await p.evaluate(r => window.api.checkUpdate(r), repo);
    ok(
      'выпуск найден: версия, установщик, размер',
      r.tag && /\.exe$/i.test(r.url) && r.size > 0,
      JSON.stringify({ tag: r.tag, size: r.size, sha: !!r.sha })
    );
    const none = await p.evaluate(() => window.api.checkUpdate('Telraden/no-such-repo-xyz'));
    ok('нет репозитория — «выпусков нет»', none.none === true, JSON.stringify(none));
    const bad = await p.evaluate(() => window.api.downloadUpdate({ url: 'https://example.com/evil.exe', tag: 'x' }));
    ok('установщик не с GitHub не скачивается', /не с GitHub/.test(bad.error || ''), bad.error);
    let ticks = 0;
    await p.evaluate(() => ((window.__t = 0), window.api.onUpdProgress(() => window.__t++)));
    const d = await p.evaluate(o => window.api.downloadUpdate(o), { url: r.url, size: r.size, sha: r.sha, tag: r.tag });
    ticks = await p.evaluate(() => window.__t);
    ok(
      'скачано целиком (размер и SHA-256 сошлись)',
      d.file && fs.existsSync(d.file) && fs.statSync(d.file).size === r.size,
      d.error || d.file
    );
    ok('ход скачивания приходит в окно', ticks > 0, String(ticks));
    const wrong = await p.evaluate(() => window.api.installUpdate('C:\\Windows\\notepad.exe'));
    ok('установщик вне папки обновлений не запускается', /не найден/.test(wrong.error || ''), wrong.error);
    const shaBad = await p.evaluate(o => window.api.downloadUpdate(o), {
      url: r.url,
      size: r.size,
      sha: '0'.repeat(64),
      tag: r.tag + '-bad',
    });
    ok('чужая контрольная сумма — файл удаляется', /контрольная сумма/.test(shaBad.error || ''), shaBad.error);
    if (d.file) fs.rmSync(d.file, { force: true });
    // раздел в настройках
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    // в новом интерфейсе кнопки «Настройки» на главной нет — переход тем же путем, что в bk1 и el-qol2
    await p.evaluate(() => VTT.go('about'));
    await p.waitForTimeout(800);
    const box = await p.evaluate(() => !!document.querySelector('#updBox [data-upd="check"]'));
    ok('в настройках есть раздел «Обновления»', box);
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(x => !x).length;
  console.log(`upd1: ${res.length - bad} из ${res.length}`);
  await app.close();
  process.exit(bad ? 1 : 0);
})();
