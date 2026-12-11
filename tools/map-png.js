// Картинка карты Картографа из файла .json (формат kv «maps»): открывает карту в приложении (сервер на 8765) и сохраняет PNG.
// Запуск: node tools/map-png.js <карта.json> <выход.png> [масштаб, 1 = пиксель карты]
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const FILE = process.argv[2],
  OUT = process.argv[3],
  SC = Number(process.argv[4] || 1);
(async () => {
  const map = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const b = await chromium.launch();
  const p = await (await b.newContext()).newPage();
  p.setDefaultTimeout(600000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(m => {
    localStorage.setItem('forge:kv:maps', JSON.stringify({ lib: { spr: {}, pat: {} }, parts: [m.id] }));
    localStorage.setItem('forge:kv:maps-' + m.id, JSON.stringify(m));
  }, map);
  await p.reload();
  await p.waitForTimeout(1500);
  await p.click('[data-go2="maps"]');
  await p.waitForTimeout(800);
  await p.click(`[data-mmopen="${map.id}"]`);
  await p.waitForTimeout(4000);
  const png = await p.evaluate(async s => await VTT.Maps.toPng(s), SC);
  fs.writeFileSync(OUT, Buffer.from(png.split(',')[1], 'base64'));
  console.log(OUT, fs.statSync(OUT).size);
  await b.close();
})();
