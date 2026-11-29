// Листы значков «на темных плашках в рамках» (сетка 4×3) → значки в общем виде: app/assets/items/<имя>.webp.
// Из каждой клетки берется середина без рамки, темный фон убирается заливкой от краев, теплые цвета
// (золото, коричневый, красный, фиолетовый, зеленый) переводятся в холодные по яркости, добавляется темная обводка.
// Запуск: node tools/item-icons-dark.js <лист> "<12 имен через пробел, - пропустить>" [--cols 4 --rows 3] [--peek out.png]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [sheet, names] = process.argv.slice(2),
  arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d),
  cols = Number(arg('--cols', 4)),
  rows = Number(arg('--rows', 3)),
  peekTo = arg('--peek', ''),
  OUT = path.join(__dirname, '..', 'app/assets/items');
if (!sheet || !names || !fs.existsSync(sheet)) {
  console.log('node tools/item-icons-dark.js <лист> "<имена через пробел>"');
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
        out = [],
        S = 160;
      for (let r = 0; r < rows; r++)
        for (let q = 0; q < cols; q++) {
          // середина клетки без рамки
          const ix = 0.075,
            w = Math.round(cw * (1 - 2 * ix)),
            h = Math.round(ch * (1 - 2 * ix)),
            c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const g = c.getContext('2d');
          g.drawImage(im, q * cw + cw * ix, r * ch + ch * ix, w, h, 0, 0, w, h);
          const D = g.getImageData(0, 0, w, h),
            a = D.data,
            N = w * h,
            mx = i => Math.max(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]);
          // фон: заливка от краев по темным пикселям
          const bg = new Uint8Array(N),
            st = [];
          for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x);
          for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
          while (st.length) {
            const i = st.pop();
            if (bg[i] || mx(i) > 46) continue;
            bg[i] = 1;
            const x = i % w;
            if (x > 0) st.push(i - 1);
            if (x < w - 1) st.push(i + 1);
            if (i >= w) st.push(i - w);
            if (i < N - w) st.push(i + w);
          }
          // холодный тон: теплое — по яркости в сталь, синее и голубое остается
          for (let i = 0; i < N; i++) {
            const k = i * 4,
              R = a[k],
              G = a[k + 1],
              B = a[k + 2],
              L = 0.3 * R + 0.59 * G + 0.11 * B,
              cold = B >= R && B >= G - 10 && R <= G + 25;
            if (!cold) {
              const hi = Math.max(R, G, B),
                sat = hi ? (hi - Math.min(R, G, B)) / hi : 0,
                t = Math.min(1, sat * 3),
                L2 = Math.min(255, L * 1.12);
              a[k] = R + (L2 * 0.8 - R) * t;
              a[k + 1] = G + (L2 * 0.97 - G) * t;
              a[k + 2] = B + (Math.min(255, L2 * 1.2) - B) * t;
            }
            a[k + 3] = bg[i] ? 0 : 255;
          }
          // мягкий край: полупрозрачность у пикселей рядом с фоном по их яркости (свечение уходит)
          for (let y = 1; y < h - 1; y++)
            for (let x = 1; x < w - 1; x++) {
              const i = y * w + x;
              if (bg[i]) continue;
              if (bg[i - 1] || bg[i + 1] || bg[i - w] || bg[i + w]) a[i * 4 + 3] = Math.max(0, Math.min(255, (mx(i) - 40) * 5));
            }
          g.putImageData(D, 0, 0);
          // по контуру, в квадрат, темная обводка
          let x0 = w,
            y0 = h,
            x1 = 0,
            y1 = 0;
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++)
              if (a[(y * w + x) * 4 + 3] > 80) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
              }
          const o = document.createElement('canvas');
          o.width = o.height = S;
          if (x1 > x0) {
            const fw = x1 - x0 + 1,
              fh = y1 - y0 + 1,
              k = Math.min((S - 14) / fw, (S - 14) / fh),
              og = o.getContext('2d');
            og.filter = 'drop-shadow(0 0 1.5px #0a1016) drop-shadow(0 0 1.5px #0a1016) drop-shadow(0 0 1px #0a1016)';
            og.drawImage(c, x0, y0, fw, fh, (S - fw * k) / 2, (S - fh * k) / 2, fw * k, fh * k);
          }
          out.push(o.toDataURL('image/webp', 0.9));
        }
      return out;
    },
    { url, cols, rows }
  );
  const L = names.split(/\s+/),
    peek = [];
  L.forEach((n, i) => {
    if (n === '-' || !cells[i]) return;
    fs.writeFileSync(path.join(OUT, n + '.webp'), Buffer.from(cells[i].split(',')[1], 'base64'));
    peek.push([n, cells[i]]);
  });
  const have = fs
    .readdirSync(OUT)
    .filter(f => /\.webp$/.test(f))
    .map(f => f.replace(/\.webp$/, ''))
    .sort();
  fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(have));
  if (peekTo) {
    await p.setViewportSize({ width: 1300, height: 300 });
    await p.setContent(
      '<body style="margin:0;background:#12222c;display:flex;flex-wrap:wrap;font:11px sans-serif;color:#9cc">' +
        peek.map(([n, u]) => `<div style="width:105px;text-align:center"><img src="${u}" width="96"><br>${n}</div>`).join('') +
        '</body>'
    );
    await p.screenshot({ path: peekTo, fullPage: true });
  }
  await b.close();
  console.log(`Готово: ${peek.length}; всего значков ${have.length}`);
})();
