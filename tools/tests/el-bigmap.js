// el-bigmap: стол с большой картой в Electron (замечания автора 13.12.2026, 0.046a: ошибка kv:set «Maximum call stack
// size exceeded» и тормоза). Карта-шум 2300×1700 (≈15 МБ base64) ставится на сцену: сохранение проходит без ошибки,
// карта уходит в файл и в данных остается ссылкой vttimg://, следующие сохранения короткие; время сохранения до и после.
// Запуск: node tools/tests/el-bigmap.js [папка сборки]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
let ok = 0,
  bad = 0;
const chk = (n, c, x) => {
  if (c) ok++;
  else bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' — ' + x));
};
(async () => {
  const ud = '--user-data-dir=' + require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'vtt-bigmap-'));
  let app = await _electron.launch(elLaunch(process.argv[2], {}, ['--dbg', ud]));
  let p = await app.firstWindow();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.waitForTimeout(2500);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const D = VTT.Table._dbg(),
      sc = D.sc,
      K = VTT.Table.kit;
    // шум без повторов: PNG почти не сжимается (≈15 МБ base64, как большая карта Кабестана)
    const W = 2300,
      H = 1700,
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d'),
      im = x.createImageData(W, H);
    for (let i = 0; i < im.data.length; i += 65536) crypto.getRandomValues(im.data.subarray(i, i + 65536));
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
    x.putImageData(im, 0, 0);
    const url = c.toDataURL('image/png');
    // прежний путь: вся карта внутри данных — запись напрямую (так писал стол 0.046a)
    let t = performance.now(),
      err0 = '';
    await window.api.kvSet('bigmap-test', { map: url }).catch(e => (err0 = e.message));
    const old = performance.now() - t;
    sc.map = url;
    sc.w = W;
    sc.h = H;
    for (let i = 0; i < 3; i++) sc.tokens.push({ id: 'bm' + i, name: 'Токен ' + i, x: 70 * (i + 2), y: 140, size: 1 });
    K.save(true);
    for (let i = 0; i < 60 && !String(sc.map).startsWith('vttimg://'); i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1200));
    const st = JSON.stringify(D.ts.store).length;
    t = performance.now();
    await window.api.kvSet('bigmap-test', { map: sc.map, w: W });
    const now = performance.now() - t;
    return { mb: url.length / 1e6, err0, old, ref: String(sc.map).slice(0, 11), st, now };
  });
  chk('карта больше 10 МБ', r.mb > 10, r.mb.toFixed(1) + ' МБ');
  chk('запись карты внутри данных проходит (раньше — Maximum call stack size exceeded)', !r.err0, r.err0 || Math.round(r.old) + ' мс');
  chk('карта сцены ушла в файл: ссылка vttimg://', r.ref === 'vttimg://i/', r.ref);
  chk('данные стола после этого маленькие', r.st < 200000, Math.round(r.st / 1024) + ' КБ');
  chk('сохранение со ссылкой быстрое', r.now < 50, `${Math.round(r.old)} мс → ${Math.round(r.now)} мс`);
  // уход со стола и возврат (замечание автора: «при выходе с вкладки сбрасывается карта и все на столе»)
  const look = () =>
    p.evaluate(async () => {
      const sc = VTT.Table._dbg().sc,
        m = String(sc.map || '');
      const im = new Image();
      const ok = await new Promise(r => ((im.onload = () => r(im.naturalWidth)), (im.onerror = () => r(0)), (im.src = m)));
      return { ref: m.slice(0, 11), tok: sc.tokens.filter(t => /^bm/.test(t.id)).length, w: ok };
    });
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(800);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1500);
  let L = await look();
  chk('уход со стола и возврат: карта и токены на месте', L.ref === 'vttimg://i/' && L.tok === 3 && L.w === 2300, JSON.stringify(L));
  // перезапуск приложения с теми же данными
  await app.close();
  app = await _electron.launch(elLaunch(process.argv[2], {}, ['--dbg', ud]));
  p = await app.firstWindow();
  p.on('pageerror', e => errs.push(e.message));
  await p.waitForTimeout(2500);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1500);
  L = await look();
  chk(
    'после перезапуска: карта (файл грузится) и токены на месте',
    L.ref === 'vttimg://i/' && L.tok === 3 && L.w === 2300,
    JSON.stringify(L)
  );
  chk('нет ошибок на странице', !errs.length, errs.slice(0, 2).join(' | '));
  await app.close();
  console.log(bad ? `el-bigmap: ${ok} из ${ok + bad}, ЕСТЬ ОШИБКИ` : `el-bigmap: ${ok} из ${ok} OK`);
  process.exit(bad ? 1 : 0);
})();
