// Лист значков БЕЗ ровной сетки (предметы разбросаны по пурпурному фону) → app/assets/items/<имя>.webp.
// Предметы находятся по контурам (связные области не-фона), нумеруются по рядам слева направо.
// Шаг 1: node tools/item-icons-loose.js <лист> --peek <png>   — картинка с номерами найденных предметов.
// Шаг 2: node tools/item-icons-loose.js <лист> "<имена по номерам через пробел, - пропустить>" [--peek <png>]
// --cool — яркие теплые цвета в холодные: оранжевый, красный, желтый → синий; зеленый → бирюзовый (дерево и кожа остаются).
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const sheet = process.argv[2],
  names = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3].split(/\s+/) : null,
  pk = process.argv.indexOf('--peek'),
  cool = process.argv.includes('--cool'),
  oi = process.argv.indexOf('--out'),
  si = process.argv.indexOf('--size'),
  SIZE = si > 0 ? Number(process.argv[si + 1]) : 160,
  // --out <папка> — куда писать вместо app/assets/items (эмблемы: app/assets/emblems); --size — сторона значка
  OUT = oi > 0 ? path.resolve(process.argv[oi + 1]) : path.join(__dirname, '..', 'app/assets/items');
if (!sheet || !fs.existsSync(sheet)) {
  console.log('node tools/item-icons-loose.js <лист> ["имена"] [--peek out.png]');
  process.exit(1);
}
(async () => {
  const mime = /\.png$/i.test(sheet) ? 'image/png' : /\.webp$/i.test(sheet) ? 'image/webp' : 'image/jpeg',
    url = `data:${mime};base64,${fs.readFileSync(sheet).toString('base64')}`,
    b = await chromium.launch(),
    p = await b.newPage();
  const items = await p.evaluate(
    async ({ url, cool, S }) => {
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
        a = D.data,
        N = W * H,
        isBg = new Uint8Array(N);
      // фон — пурпурный любой яркости: зеленого заметно меньше, чем красного и синего
      for (let i = 0; i < N; i++) {
        const k = i * 4,
          m = Math.min(a[k], a[k + 2]) - a[k + 1];
        if (m > 70 && a[k] > 110 && a[k + 2] > 120) isBg[i] = 1;
      }
      // связные области предметов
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
      const big = box.filter(q => q.n > (N / 4000) * 3);
      // ряды: по центру по вертикали
      big.sort((p, q) => (p.y0 + p.y1) / 2 - (q.y0 + q.y1) / 2);
      const rowsL = [];
      for (const q of big) {
        const cy = (q.y0 + q.y1) / 2,
          r = rowsL.find(R => Math.abs(R.cy - cy) < H * 0.06);
        if (r) {
          r.list.push(q);
          r.cy = r.list.reduce((s, z) => s + (z.y0 + z.y1) / 2, 0) / r.list.length;
        } else rowsL.push({ cy, list: [q] });
      }
      rowsL.sort((p, q) => p.cy - q.cy);
      const order = rowsL.flatMap(R => R.list.sort((p, q) => p.x0 - q.x0));
      const out = [];
      for (const q of order) {
        const w = q.x1 - q.x0 + 1,
          h = q.y1 - q.y0 + 1,
          t = document.createElement('canvas');
        t.width = w;
        t.height = h;
        const tg = t.getContext('2d'),
          T = tg.createImageData(w, h),
          d = T.data;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const si = (q.y0 + y) * W + q.x0 + x,
              k = si * 4,
              o = (y * w + x) * 4;
            if (lab[si] !== q.id) continue;
            let R = a[k],
              G = a[k + 1],
              B = a[k + 2];
            // край с примесью фона: убрать пурпур
            const m = Math.min(R, B) - G;
            let al = 255;
            if (m > 25) {
              R -= m;
              B -= m;
              al = Math.round(255 * Math.max(0, 1 - m / 110));
            }
            if (cool) {
              const mx = Math.max(R, G, B),
                mn = Math.min(R, G, B),
                dl = mx - mn,
                L = (mx + mn) / 510,
                sat = dl ? dl / (255 * (1 - Math.abs(2 * L - 1)) || 1) : 0;
              let hue = 0;
              if (dl) hue = mx === R ? ((G - B) / dl + 6) % 6 : mx === G ? (B - R) / dl + 2 : (R - G) / dl + 4;
              hue *= 60;
              let nh = -1;
              if (sat > 0.42 && (hue < 52 || hue > 325)) nh = 212;
              else if (sat > 0.22 && hue >= 62 && hue <= 165) nh = 182;
              if (nh >= 0) {
                const s2 = Math.min(1, sat * 0.62),
                  c2 = (1 - Math.abs(2 * L - 1)) * s2,
                  hp = nh / 60,
                  x2 = c2 * (1 - Math.abs((hp % 2) - 1)),
                  m2 = L - c2 / 2,
                  [r1, g1, b1] =
                    hp < 1
                      ? [c2, x2, 0]
                      : hp < 2
                        ? [x2, c2, 0]
                        : hp < 3
                          ? [0, c2, x2]
                          : hp < 4
                            ? [0, x2, c2]
                            : hp < 5
                              ? [x2, 0, c2]
                              : [c2, 0, x2];
                R = (r1 + m2) * 255;
                G = (g1 + m2) * 255;
                B = (b1 + m2) * 255;
              }
            }
            d[o] = R;
            d[o + 1] = G;
            d[o + 2] = B;
            d[o + 3] = al;
          }
        tg.putImageData(T, 0, 0);
        const o = document.createElement('canvas');
        o.width = o.height = S;
        const k2 = Math.min((S - 8) / w, (S - 8) / h);
        o.getContext('2d').drawImage(t, 0, 0, w, h, (S - w * k2) / 2, (S - h * k2) / 2, w * k2, h * k2);
        out.push(o.toDataURL('image/webp', 0.9));
      }
      return out;
    },
    { url, cool, S: SIZE }
  );
  const peek = [];
  items.forEach((u, i) => {
    const n = names ? names[i] : String(i + 1);
    if (names && (!n || n === '-')) return;
    if (names) fs.writeFileSync(path.join(OUT, n + '.webp'), Buffer.from(u.split(',')[1], 'base64'));
    peek.push([names ? n : String(i + 1), u]);
  });
  if (names) {
    const have = fs
      .readdirSync(OUT)
      .filter(f => /\.webp$/.test(f))
      .map(f => f.replace(/\.webp$/, ''))
      .sort();
    fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify(have));
  }
  if (pk > 0) {
    await p.setViewportSize({ width: 1300, height: 400 });
    await p.setContent(
      '<body style="margin:0;background:#12222c;display:flex;flex-wrap:wrap;font:12px sans-serif;color:#9cc">' +
        peek.map(([n, u]) => `<div style="width:100px;text-align:center"><img src="${u}" width="88"><br>${n}</div>`).join('') +
        '</body>'
    );
    await p.screenshot({ path: process.argv[pk + 1], fullPage: true });
  }
  await b.close();
  console.log(`Найдено предметов: ${items.length}${names ? `; записано: ${peek.length}` : ''}`);
})();
