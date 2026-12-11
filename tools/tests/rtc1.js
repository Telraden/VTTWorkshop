// Карта Кабестана (tools/ratchet-map.js): открывается в Картографе, рисуется без ошибок, переносится на стол
// (картинка, сетка 1,5 м, стены домов с дверями). Снимки: rtc1/map.png (вся карта), rtc1/part-*.png (куски в масштабе стола).
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/rtc1.js [файл карты .json]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
const FILE = process.argv[2] || path.join(__dirname, '..', '..', 'design', 'maps', 'kabestan', 'kabestan.json');
const OUT = path.join(__dirname, 'rtc1');
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const map = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const ok = (name, v) => out.push((v ? 'OK   ' : 'FAIL ') + name);
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.setDefaultTimeout(60000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(m => {
    localStorage.setItem('forge:kv:maps', JSON.stringify({ lib: { spr: {}, pat: {} }, parts: [m.id] }));
    localStorage.setItem('forge:kv:maps-' + m.id, JSON.stringify(m));
  }, map);
  await p.reload();
  await p.waitForTimeout(1500);
  try {
    await p.click('[data-go2="maps"]');
    await p.waitForTimeout(800);
    ok('карта в списке', await p.isVisible(`[data-mmopen="${map.id}"]`));
    await p.click(`[data-mmopen="${map.id}"]`);
    await p.waitForTimeout(4000);
    const M = await p.evaluate(() => {
      const m = VTT.Maps._dbg().M;
      return m && { id: m.id, n: m.layers.reduce((s, L) => s + L.items.length, 0) };
    });
    ok('карта открыта в редакторе', M && M.id === map.id && M.n === map.layers.reduce((s, L) => s + L.items.length, 0));
    await p.screenshot({ path: path.join(OUT, 'editor.png') });
    // вся карта картинкой (как «PNG»), уменьшенная
    const png = await p.evaluate(async () => await VTT.Maps.toPng(0.25));
    fs.writeFileSync(path.join(OUT, 'map.png'), Buffer.from(png.split(',')[1], 'base64'));
    ok('картинка карты собрана', png.length > 100000);
    // сцена стола
    const sc = await p.evaluate(async id => {
      const s = await VTT.Maps.sceneOf(id);
      return { w: s.w, h: s.h, grid: s.grid, walls: s.walls.length, doors: s.walls.filter(w => w.door).length, map: s.map };
    }, map.id);
    ok(`сцена ${sc.w}×${sc.h}, клетка ${sc.grid.size}px по ${sc.grid.unit} ${sc.grid.unitName}`, sc.w <= 8000 && sc.grid.size >= 30);
    ok(`стены домов на столе: ${sc.walls} отрезков, дверей ${sc.doors}`, sc.walls > 400 && sc.doors > 100);
    const big = Buffer.from(sc.map.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, 'scene-full.png'), big);
    ok(`картинка сцены ${(big.length / 1048576).toFixed(1)} МБ`, big.length > 1e6);
  } catch (e) {
    errs.push('TEST ' + e.message);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'NO ERRORS');
  await b.close();
  process.exit(errs.length || out.some(s => s.startsWith('FAIL')) ? 1 : 0);
})();
