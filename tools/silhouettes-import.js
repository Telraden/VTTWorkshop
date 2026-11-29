// Листы белых силуэтов на пурпурном фоне (состояния, кнопки стола) → маски: белый значок с прозрачностью.
// Клетка сетки режется целиком, прозрачность берется из зеленого канала (белый — 255, пурпур — 0), значок
// ставится в квадрат 48×48 (на экране значки 16–24 px). Приложение красит маску своим цветом (CSS mask, на холсте — заливка по маске).
// Запуск: node tools/silhouettes-import.js <лист> <столбцов> <рядов> <cond|ui> "<имена по порядку, - пропустить>" [--peek png]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [sheet, cols, rows, kind, names] = process.argv.slice(2),
  pk = process.argv.indexOf('--peek'),
  OUT = path.join(__dirname, '..', 'app/assets', kind === 'ui' ? 'ui' : 'cond');
if (!sheet || !fs.existsSync(sheet) || !names) {
  console.log('node tools/silhouettes-import.js <лист> <столбцов> <рядов> <cond|ui> "<имена …>"');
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
      const W = im.width,
        H = im.height,
        c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      const D = g.getImageData(0, 0, W, H),
        a = D.data;
      for (let i = 0; i < a.length; i += 4) {
        // зеленый канал: 0 у фона, 255 у белого; порог убирает шум фона
        const v = Math.max(0, Math.min(255, (a[i + 1] - 40) * 1.25));
        a[i] = a[i + 1] = a[i + 2] = 255;
        a[i + 3] = v;
      }
      g.putImageData(D, 0, 0);
      const out = [],
        cw = W / cols,
        ch = H / rows,
        S = 48;
      for (let r = 0; r < rows; r++)
        for (let q = 0; q < cols; q++) {
          const x0 = Math.round(q * cw),
            y0 = Math.round(r * ch),
            x1 = Math.round((q + 1) * cw),
            y1 = Math.round((r + 1) * ch);
          let bx0 = x1,
            by0 = y1,
            bx1 = x0,
            by1 = y0;
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++)
              if (a[(y * W + x) * 4 + 3] > 90) {
                if (x < bx0) bx0 = x;
                if (x > bx1) bx1 = x;
                if (y < by0) by0 = y;
                if (y > by1) by1 = y;
              }
          const o = document.createElement('canvas');
          o.width = o.height = S;
          if (bx1 > bx0) {
            const w = bx1 - bx0 + 1,
              h = by1 - by0 + 1,
              k = Math.min((S - 8) / w, (S - 8) / h);
            o.getContext('2d').drawImage(c, bx0, by0, w, h, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
            out.push(o.toDataURL('image/png'));
          } else out.push('');
        }
      return out;
    },
    { url, cols: Number(cols), rows: Number(rows) }
  );
  fs.mkdirSync(OUT, { recursive: true });
  const peek = [];
  names.split(/\s+/).forEach((n, i) => {
    if (n === '-' || !cells[i]) return;
    fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(cells[i].split(',')[1], 'base64'));
    peek.push([n, cells[i]]);
  });
  const have = fs
    .readdirSync(OUT)
    .filter(f => /\.png$/.test(f))
    .map(f => f.replace(/\.png$/, ''))
    .sort();
  fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(have));
  if (pk > 0) {
    await p.setViewportSize({ width: 1300, height: 200 });
    await p.setContent(
      '<body style="margin:0;background:#16242e;display:flex;flex-wrap:wrap;font:11px sans-serif;color:#9cc">' +
        peek.map(([n, u]) => `<div style="width:80px;text-align:center"><img src="${u}" width="48"><br>${n}</div>`).join('') +
        '</body>'
    );
    await p.screenshot({ path: process.argv[pk + 1], fullPage: true });
  }
  await b.close();
  console.log(`${kind}: записано ${peek.length}; всего ${have.length}`);
})();
