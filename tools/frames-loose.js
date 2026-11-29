// Лист круглых рамок без ровной сетки (пурпурный фон) → отдельные PNG <папка>/circle/<имя>.png для
// tools/frames-fix.js. Рамки находятся по контурам, нумеруются по рядам слева направо; каждая вырезается
// квадратом по своему контуру, соседние рамки в вырезку не попадают.
// Запуск: node tools/frames-loose.js <лист> <папка> "<имена по порядку, - пропустить>"
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const [sheet, out, names] = process.argv.slice(2);
if (!sheet || !fs.existsSync(sheet) || !out || !names) {
  console.log('node tools/frames-loose.js <лист> <папка> "<имена …>"');
  process.exit(1);
}
(async () => {
  const mime = /\.png$/i.test(sheet) ? 'image/png' : /\.webp$/i.test(sheet) ? 'image/webp' : 'image/jpeg',
    url = `data:${mime};base64,${fs.readFileSync(sheet).toString('base64')}`,
    b = await chromium.launch(),
    p = await b.newPage();
  const cells = await p.evaluate(async url => {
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
      N = W * H,
      isBg = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const k = i * 4,
        m = Math.min(a[k], a[k + 2]) - a[k + 1];
      if (m > 70 && a[k] > 110 && a[k + 2] > 120) isBg[i] = 1;
    }
    const lab = new Int32Array(N).fill(-1),
      st = new Int32Array(N),
      box = [];
    for (let s0 = 0; s0 < N; s0++) {
      if (isBg[s0] || lab[s0] >= 0) continue;
      let sp = 0,
        n = 0,
        x0 = W,
        y0 = H,
        x1 = 0,
        y1 = 0;
      const id = box.length;
      st[sp++] = s0;
      lab[s0] = id;
      while (sp) {
        const i = st[--sp],
          x = i % W,
          y = (i / W) | 0;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (const v of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
          if (v >= 0 && v < N && lab[v] < 0 && !isBg[v]) {
            lab[v] = id;
            st[sp++] = v;
          }
      }
      box.push({ id, n, x0, y0, x1, y1 });
    }
    const big = box.filter(q => q.n > N / 400);
    big.sort((p, q) => (p.y0 + p.y1) / 2 - (q.y0 + q.y1) / 2);
    const rowsL = [];
    for (const q of big) {
      const cy = (q.y0 + q.y1) / 2,
        r = rowsL.find(R => Math.abs(R.cy - cy) < H * 0.1);
      if (r) r.list.push(q);
      else rowsL.push({ cy, list: [q] });
    }
    // соседние рамки, которые касаются друг друга, слились в одну область: широкая область делится поровну
    const order = rowsL
      .flatMap(R => R.list.sort((p, q) => p.x0 - q.x0))
      .flatMap(q => {
        const w = q.x1 - q.x0 + 1,
          h = q.y1 - q.y0 + 1,
          k = Math.max(1, Math.round(w / h));
        return k < 2
          ? [q]
          : Array.from({ length: k }, (_, j) => ({
              ...q,
              x0: Math.round(q.x0 + (w * j) / k),
              x1: Math.round(q.x0 + (w * (j + 1)) / k) - 1,
            }));
      });
    return order.map(q => {
      const w = q.x1 - q.x0 + 1,
        h = q.y1 - q.y0 + 1,
        S = Math.max(w, h) + 16,
        o = document.createElement('canvas');
      o.width = o.height = S;
      const og = o.getContext('2d'),
        D = og.createImageData(S, S),
        d = D.data,
        ox = Math.round((S - w) / 2),
        oy = Math.round((S - h) / 2);
      for (let i = 0; i < d.length; i += 4) {
        d[i] = 255;
        d[i + 1] = 0;
        d[i + 2] = 255;
        d[i + 3] = 255;
      }
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const si = (q.y0 + y) * W + q.x0 + x;
          if (lab[si] !== q.id) continue;
          const k = si * 4,
            t = ((oy + y) * S + ox + x) * 4;
          d[t] = a[k];
          d[t + 1] = a[k + 1];
          d[t + 2] = a[k + 2];
        }
      og.putImageData(D, 0, 0);
      return o.toDataURL('image/png');
    });
  }, url);
  fs.mkdirSync(path.join(out, 'circle'), { recursive: true });
  const L = names.split(/\s+/);
  let n = 0;
  cells.forEach((u, i) => {
    if (!L[i] || L[i] === '-') return;
    fs.writeFileSync(path.join(out, 'circle', L[i] + '.png'), Buffer.from(u.split(',')[1], 'base64'));
    n++;
  });
  await b.close();
  console.log(`найдено рамок: ${cells.length}; записано: ${n}`);
})();
