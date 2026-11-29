// Лист рамок (6×5, пурпурные клетки) → отдельные PNG по именам; печать только превью при --peek
// node framecut.js <лист.png> <папка выхода> [--peek out.png]
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const [sheet, out] = process.argv.slice(2),
  pk = process.argv.indexOf('--peek');
const NAMES = [
  'wc-warrior',
  'wc-paladin',
  'wc-hunter',
  'wc-rogue',
  'wc-priest',
  'wc-deathknight',
  'wc-shaman',
  'wc-mage',
  'wc-warlock',
  'wc-monk',
  'wc-druid',
  'wc-demonhunter',
  'wc-evoker',
  'mw-hlaalu',
  'mw-redoran',
  'mw-telvanni',
  'mw-temple',
  'mw-imperial',
  'mw-sixthhouse',
  'mw-ashlanders',
  'mw-daedric',
  'gu-fantasy',
  'gu-space',
  'gu-cyber',
  'gu-modern',
  'gu-horror',
  'gu-steampunk',
  'gu-postapoc',
  'gu-martial',
  'dn-barbarian',
];
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  const url = 'data:image/png;base64,' + fs.readFileSync(sheet).toString('base64');
  const r = await p.evaluate(
    async ({ url, peek }) => {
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
      const a = g.getImageData(0, 0, W, H).data,
        mag = (x, y) => {
          const k = (y * W + x) * 4;
          return a[k] > 190 && a[k + 1] < 80 && a[k + 2] > 190;
        };
      // клетки: столбцы и ряды, где много пурпура
      const col = new Array(W).fill(0),
        row = new Array(H).fill(0);
      for (let y = 0; y < H; y += 2)
        for (let x = 0; x < W; x += 2)
          if (mag(x, y)) {
            col[x]++;
            row[y]++;
          }
      const spans = (arr, step, thr) => {
        const s = [];
        let st = -1;
        for (let i = 0; i <= arr.length; i += step) {
          const v = i < arr.length && arr[i] > thr;
          if (v && st < 0) st = i;
          if (!v && st >= 0) {
            if (i - st > 100) s.push([st, i - step]);
            st = -1;
          }
        }
        return s;
      };
      const cs = spans(col, 2, 20),
        rs = spans(row, 2, 20),
        cells = [];
      for (const [y0, y1] of rs) for (const [x0, x1] of cs) cells.push([x0, y0, x1 - x0 + 1, y1 - y0 + 1]);
      const outs = cells.map(([x, y, w, h]) => {
        const o = document.createElement('canvas'),
          S = peek ? 120 : Math.max(w, h);
        o.width = o.height = S;
        o.getContext('2d').drawImage(c, x, y, w, h, 0, 0, S, S);
        return o.toDataURL('image/png');
      });
      return { cs, rs, outs };
    },
    { url, peek: pk > 0 }
  );
  console.log('столбцов', r.cs.length, 'рядов', r.rs.length, 'клетка', r.cs[0], r.rs[0]);
  if (pk > 0) {
    await p.setContent(
      '<body style="margin:0;display:flex;flex-wrap:wrap;width:760px;background:#123">' +
        r.outs.map((u, i) => `<div style="color:#fff;font:10px sans-serif"><img src="${u}"><br>${NAMES[i]}</div>`).join('') +
        '</body>'
    );
    await p.screenshot({ path: process.argv[pk + 1], fullPage: true });
  } else {
    fs.mkdirSync(path.join(out, 'circle'), { recursive: true });
    r.outs.forEach((u, i) => fs.writeFileSync(path.join(out, 'circle', NAMES[i] + '.png'), Buffer.from(u.split(',')[1], 'base64')));
  }
  await b.close();
})();
