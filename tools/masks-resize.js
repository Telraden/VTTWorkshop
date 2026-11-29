// Белые маски значков (app/assets/ui, app/assets/cond) → 48×48: на экране они 16–24 px, из 96 px браузер
// уменьшает их в 4–6 раз и мылит. Уменьшение ступенями по 2× с качественным сглаживанием, файл на месте.
// Запуск: node tools/masks-resize.js [размер, по умолчанию 48]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const SIZE = Number(process.argv[2]) || 48;
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  let n = 0;
  for (const dir of ['ui', 'cond']) {
    const D = path.join(__dirname, '..', 'app/assets', dir);
    for (const f of fs.readdirSync(D).filter(x => /\.png$/.test(x))) {
      const url = 'data:image/png;base64,' + fs.readFileSync(path.join(D, f)).toString('base64');
      const out = await p.evaluate(
        async ({ url, SIZE }) => {
          const im = new Image();
          im.src = url;
          await im.decode();
          if (im.width <= SIZE) return '';
          let src = im,
            w = im.width;
          while (w / 2 >= SIZE) {
            const c = document.createElement('canvas');
            c.width = c.height = w / 2;
            const g = c.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(src, 0, 0, w / 2, w / 2);
            src = c;
            w /= 2;
          }
          const o = document.createElement('canvas');
          o.width = o.height = SIZE;
          const g = o.getContext('2d');
          g.imageSmoothingQuality = 'high';
          g.drawImage(src, 0, 0, SIZE, SIZE);
          return o.toDataURL('image/png');
        },
        { url, SIZE }
      );
      if (out) {
        fs.writeFileSync(path.join(D, f), Buffer.from(out.split(',')[1], 'base64'));
        n++;
      }
    }
  }
  await b.close();
  console.log(`уменьшено масок: ${n} до ${SIZE}px`);
})();
