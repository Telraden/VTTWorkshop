// Лист круглых рамок, уложенных рядами (пурпурный фон), где рамки касаются друг друга → отдельные PNG
// <папка>/circle/<имя>.png для tools/frames-fix.js. Ряды одинаковой высоты; в ряду — столько клеток, сколько
// указано, клетки шириной «ширина листа / наибольший ряд», неполный ряд стоит по центру.
// Запуск: node tools/frames-rows.js <лист> <папка> "<в рядах: 4,4,2>" "<имена по порядку>"
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [sheet, out, rowsArg, names] = process.argv.slice(2);
if (!sheet || !fs.existsSync(sheet) || !names) {
  console.log('node tools/frames-rows.js <лист> <папка> "4,4,2" "<имена …>"');
  process.exit(1);
}
(async () => {
  const mime = /\.png$/i.test(sheet) ? 'image/png' : /\.webp$/i.test(sheet) ? 'image/webp' : 'image/jpeg',
    url = `data:${mime};base64,${fs.readFileSync(sheet).toString('base64')}`,
    b = await chromium.launch(),
    p = await b.newPage();
  const cells = await p.evaluate(
    async ({ url, rows }) => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const W = im.width,
        H = im.height,
        mx = Math.max(...rows),
        cw = W / mx,
        ch = H / rows.length,
        S = Math.round(Math.max(cw, ch)),
        res = [];
      rows.forEach((n, r) => {
        const x0 = (W - n * cw) / 2;
        for (let q = 0; q < n; q++) {
          const o = document.createElement('canvas');
          o.width = o.height = S;
          const g = o.getContext('2d');
          g.fillStyle = '#ff00ff';
          g.fillRect(0, 0, S, S);
          g.drawImage(im, x0 + q * cw, r * ch, cw, ch, (S - cw) / 2, (S - ch) / 2, cw, ch);
          res.push(o.toDataURL('image/png'));
        }
      });
      return res;
    },
    { url, rows: rowsArg.split(',').map(Number) }
  );
  fs.mkdirSync(path.join(out, 'circle'), { recursive: true });
  const L = names.split(/\s+/);
  let n = 0;
  cells.forEach((u, i) => {
    if (!L[i] || L[i] === '-') return;
    fs.writeFileSync(path.join(out, 'circle', L[i] + '.png'), Buffer.from(u.split(',')[1], 'base64'));
    n++;
  });
  await b.close();
  console.log(`клеток: ${cells.length}; записано: ${n}`);
})();
