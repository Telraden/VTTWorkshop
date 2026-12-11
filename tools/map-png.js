// Картинки карт Картографа из файла .json (одна карта или { maps: [...] }): открывает каждую карту в приложении
// (сервер на 8765) и сохраняет PNG в папку: <id карты>.png.
// Запуск: node tools/map-png.js <карты.json> <папка> [масштаб, 1 = пиксель карты] [id карт через запятую]
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const FILE = process.argv[2],
  OUT = process.argv[3],
  SC = Number(process.argv[4] || 1),
  ONLY = process.argv[5] ? process.argv[5].split(',') : null;
(async () => {
  const J = JSON.parse(fs.readFileSync(FILE, 'utf8')),
    maps = J.maps || [J];
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await (await b.newContext()).newPage();
  p.setDefaultTimeout(600000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(ms => {
    localStorage.setItem('forge:kv:maps', JSON.stringify({ lib: { spr: {}, pat: {} }, parts: ms.map(m => m.id) }));
    for (const m of ms) localStorage.setItem('forge:kv:maps-' + m.id, JSON.stringify(m));
  }, maps);
  for (const m of maps) {
    if (ONLY && !ONLY.includes(m.id)) continue;
    await p.goto('http://localhost:8765/index.html');
    await p.waitForTimeout(1500);
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.click(`[data-mmopen="${m.id}"]`);
    await p.waitForTimeout(4000);
    const png = await p.evaluate(async s => await VTT.Maps.toPng(s), SC);
    const f = path.join(OUT, m.id + '.png');
    fs.writeFileSync(f, Buffer.from(png.split(',')[1], 'base64'));
    console.log(f, (fs.statSync(f).size / 1048576).toFixed(1) + ' МБ');
  }
  await b.close();
})();
