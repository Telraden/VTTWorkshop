// Цветной рисунок предмета 320×320 (app/assets/items/<имя>.webp) из одноцветного значка game-icons.net, который уже лежит
// в проекте (лицензия CC BY 3.0, авторы — app/assets/CREDITS-game-icons.txt): заливка «дерево» с тенью и обводкой.
// Нужен, когда для предмета нет нарисованной картинки (бумеранг из Martial Arts). Имя дописывается в app/assets/items/list.json.
// Запуск: node tools/icon-art.js <значок.svg> <имя> [цвет1 цвет2 цвет3]
// Пример: node tools/icon-art.js app/systems/gurps4/icons/items/trait-rapid-retraction.svg boomerang
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [svgFile, name, c1 = '#d9a066', c2 = '#a8683a', c3 = '#6e3f1f'] = process.argv.slice(2);
if (!svgFile || !name) {
  console.log('Запуск: node tools/icon-art.js <значок.svg> <имя> [цвет1 цвет2 цвет3]');
  process.exit(2);
}
const ITEMS = path.join(__dirname, '..', 'app', 'assets', 'items');
const paths = [...fs.readFileSync(svgFile, 'utf8').matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
const P = (fill, extra) => paths.map(d => `<path d="${d}" fill="${fill}" ${extra}/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="-16 -16 544 544"><defs>
<linearGradient id="w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".5" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient>
<filter id="s" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="6" dy="8" stdDeviation="6" flood-color="#000" flood-opacity=".55"/></filter></defs>
<g filter="url(#s)">${P('url(#w)', 'stroke="#2b170a" stroke-width="9" stroke-linejoin="round"')}</g>
<g transform="translate(-3,-3)">${P('none', 'stroke="#f3c98f" stroke-opacity=".35" stroke-width="3"')}</g></svg>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const url = await p.evaluate(async s => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(s);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 320;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.9);
  }, svg);
  await b.close();
  fs.writeFileSync(path.join(ITEMS, name + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  const lf = path.join(ITEMS, 'list.json'),
    L = JSON.parse(fs.readFileSync(lf, 'utf8'));
  if (!L.includes(name)) {
    L.push(name);
    L.sort();
    fs.writeFileSync(lf, JSON.stringify(L));
  }
  console.log('готово:', path.join(ITEMS, name + '.webp'));
})();
