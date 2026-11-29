// Лист фонов листа персонажа (полосы сеткой, с тонкими темными разделителями) → отдельные картинки
// <папка>/<имя>.png для tools/bg-import.js. У каждой клетки срезается по 3 пикселя с краев (разделители).
// Запуск: node tools/bg-sheet.js <лист> <столбцов> <рядов> <папка> "<имена по порядку, - пропустить>"
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [sheet, cols, rows, out, names] = process.argv.slice(2);
if (!sheet || !fs.existsSync(sheet) || !names) {
  console.log('node tools/bg-sheet.js <лист> <столбцов> <рядов> <папка> "<имена …>"');
  process.exit(1);
}
(async () => {
  const mime = /\.png$/i.test(sheet) ? 'image/png' : /\.webp$/i.test(sheet) ? 'image/webp' : 'image/jpeg',
    url = `data:${mime};base64,${fs.readFileSync(sheet).toString('base64')}`,
    b = await chromium.launch(),
    p = await b.newPage();
  const cells = await p.evaluate(
    async ({ url, cols, rows }) => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const cw = im.width / cols,
        ch = im.height / rows,
        res = [];
      for (let r = 0; r < rows; r++)
        for (let q = 0; q < cols; q++) {
          const o = document.createElement('canvas');
          o.width = Math.round(cw - 6);
          o.height = Math.round(ch - 6);
          o.getContext('2d').drawImage(im, q * cw + 3, r * ch + 3, cw - 6, ch - 6, 0, 0, o.width, o.height);
          res.push(o.toDataURL('image/png'));
        }
      return res;
    },
    { url, cols: Number(cols), rows: Number(rows) }
  );
  fs.mkdirSync(out, { recursive: true });
  let n = 0;
  names.split(/\s+/).forEach((nm, i) => {
    if (nm === '-' || !cells[i]) return;
    fs.writeFileSync(path.join(out, nm + '.png'), Buffer.from(cells[i].split(',')[1], 'base64'));
    n++;
  });
  await b.close();
  console.log(`записано: ${n}`);
})();
