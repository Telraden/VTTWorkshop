// Карта Кабестана (tools/ratchet-map.js): город и четыре района открываются в Картографе, рисуются без ошибок, переносятся
// на стол (картинка до 8000 px, сетка 1,5 м; у районов — 70 px на клетку), районы вложены в карту города (ссылки с подписей).
// Снимки: rtc1/<id>.png (уменьшенные), rtc1/<id>-scene.webp (картинка сцены стола).
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/rtc1.js [файл карт .json]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
const FILE = process.argv[2] || path.join(__dirname, '..', '..', 'design', 'maps', 'kabestan', 'kabestan.json');
const OUT = path.join(__dirname, 'rtc1');
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const J = JSON.parse(fs.readFileSync(FILE, 'utf8')),
    maps = J.maps || [J],
    top = maps.find(m => !m.parent);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const ok = (name, v) => out.push((v ? 'OK   ' : 'FAIL ') + name);
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.setDefaultTimeout(120000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(ms => {
    localStorage.setItem('forge:kv:maps', JSON.stringify({ lib: { spr: {}, pat: {} }, parts: ms.map(m => m.id) }));
    for (const m of ms) localStorage.setItem('forge:kv:maps-' + m.id, JSON.stringify(m));
  }, maps);
  try {
    ok(`карт: город и районов ${maps.length - 1}`, top && maps.length === 5);
    const kids = top.layers.flatMap(L => L.items).filter(it => it.child);
    ok(
      'районы вложены в город: ссылки с подписей, у районов parent',
      kids.length === maps.length - 1 && maps.filter(m => m.parent === top.id).length === kids.length
    );
    for (const m of maps) {
      await p.goto(URL0);
      await p.waitForTimeout(1200);
      await p.evaluate(() => VTT.go('maps'));
      await p.waitForTimeout(600);
      await p.click(`[data-mmopen="${m.id}"]`);
      await p.waitForTimeout(3500);
      const n = await p.evaluate(() => {
        const M = VTT.Maps._dbg().M;
        return M && M.id + ':' + M.layers.reduce((s, L) => s + L.items.length, 0);
      });
      ok(`«${m.name}» открыта в редакторе`, n === m.id + ':' + m.layers.reduce((s, L) => s + L.items.length, 0));
      const png = await p.evaluate(async () => await VTT.Maps.toPng(0.25));
      fs.writeFileSync(path.join(OUT, m.id + '.png'), Buffer.from(png.split(',')[1], 'base64'));
      const sc = await p.evaluate(async id => {
        const s = await VTT.Maps.sceneOf(id);
        return { w: s.w, h: s.h, grid: s.grid, map: s.map, mapId: s.mapId };
      }, m.id);
      const need = m.parent ? 70 : 30;
      ok(
        `  сцена ${sc.w}×${sc.h}, клетка ${sc.grid.size} px по ${sc.grid.unit} ${sc.grid.unitName}`,
        sc.w <= 8000 && sc.h <= 8000 && sc.grid.size >= need && sc.grid.unit === 1.5 && sc.mapId === m.id
      );
      const img = Buffer.from(sc.map.split(',')[1], 'base64');
      fs.writeFileSync(path.join(OUT, m.id + '-scene.webp'), img);
      ok(`  картинка сцены WebP ${(img.length / 1048576).toFixed(1)} МБ`, sc.map.startsWith('data:image/webp') && img.length > 5e5);
    }
  } catch (e) {
    errs.push('TEST ' + e.message);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'NO ERRORS');
  await b.close();
  process.exit(errs.length || out.some(s => s.startsWith('FAIL')) ? 1 : 0);
})();
