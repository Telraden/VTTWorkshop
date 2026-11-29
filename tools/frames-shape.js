// Остальные формы рамок из готового круга: кольцо круга растягивается по контуру шаблона формы
// (внешний и внутренний контур — из design/frames-gemini/template/frame-template-<форма>.svg).
// Вход: <папка>/circle/*.png (1024, пурпурный фон, окно 0,75, кольцо до 0,98) → <папка>/<форма>/*.png
// node frameshape.js <папка>
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const dir = process.argv[2],
  TPL = path.join(__dirname, '../design/frames-gemini/template/'),
  SHAPES = ['square', 'hex', 'oct', 'dodec', 'wave'];
// контуры шаблона: первый path с заливкой кольца — внешний и внутренний многоугольники (2048 → 1024)
const polys = sh => {
  const svg = fs.readFileSync(TPL + `frame-template-${sh}.svg`, 'utf8'),
    d = svg.match(/<path d="([^"]+)" fill="#1f4f6b"/)[1];
  return d
    .split('M')
    .filter(Boolean)
    .map(sp =>
      sp
        .replace(/Z/g, '')
        .split(/L/)
        .map(t => t.trim().split(/[ ,]+/).map(Number))
        .filter(p => p.length === 2 && !isNaN(p[0]))
        .map(([x, y]) => [x / 2, y / 2])
    );
};
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  const files = fs.readdirSync(path.join(dir, 'circle')).filter(f => /\.png$/.test(f));
  for (const sh of SHAPES) {
    const [outer, inner] = polys(sh);
    fs.mkdirSync(path.join(dir, sh), { recursive: true });
    for (const f of files) {
      const url = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, 'circle', f)).toString('base64');
      const png = await p.evaluate(
        async ({ url, outer, inner }) => {
          const im = new Image();
          im.src = url;
          await im.decode();
          const O = 1024,
            h = O / 2,
            c = document.createElement('canvas');
          c.width = c.height = O;
          const g = c.getContext('2d');
          g.drawImage(im, 0, 0, O, O);
          const a = g.getImageData(0, 0, O, O).data;
          // радиус контура по направлению: пересечение луча из центра с многоугольником
          const rayR = (poly, dx, dy) => {
            let best = 1e9;
            for (let i = 0; i < poly.length; i++) {
              const [x1, y1] = poly[i],
                [x2, y2] = poly[(i + 1) % poly.length],
                ax = x1 - h,
                ay = y1 - h,
                ex = x2 - x1,
                ey = y2 - y1,
                den = dx * ey - dy * ex;
              if (Math.abs(den) < 1e-9) continue;
              const t = (ax * ey - ay * ex) / den,
                u = (ax * dy - ay * dx) / den;
              if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
            }
            return best;
          };
          const N = 2048,
            RO = new Float32Array(N),
            RI = new Float32Array(N);
          for (let k = 0; k < N; k++) {
            const th = (k / N) * 2 * Math.PI,
              dx = Math.cos(th),
              dy = Math.sin(th);
            RO[k] = rayR(outer, dx, dy);
            RI[k] = rayR(inner, dx, dy);
          }
          const cIn = 0.75 * h,
            cOut = 0.98 * h,
            o = g.createImageData(O, O),
            d = o.data;
          const samp = (x, y) => {
            const x0 = Math.floor(x),
              y0 = Math.floor(y),
              fx = x - x0,
              fy = y - y0,
              r = [0, 0, 0];
            for (const [xx, yy, w] of [
              [x0, y0, (1 - fx) * (1 - fy)],
              [x0 + 1, y0, fx * (1 - fy)],
              [x0, y0 + 1, (1 - fx) * fy],
              [x0 + 1, y0 + 1, fx * fy],
            ]) {
              const k = (Math.min(O - 1, Math.max(0, yy)) * O + Math.min(O - 1, Math.max(0, xx))) * 4;
              r[0] += a[k] * w;
              r[1] += a[k + 1] * w;
              r[2] += a[k + 2] * w;
            }
            return r;
          };
          for (let y = 0; y < O; y++)
            for (let x = 0; x < O; x++) {
              const i = (y * O + x) * 4,
                dx = x + 0.5 - h,
                dy = y + 0.5 - h,
                R = Math.hypot(dx, dy) || 1e-6;
              let th = Math.atan2(dy, dx);
              if (th < 0) th += 2 * Math.PI;
              const k = Math.round((th / (2 * Math.PI)) * N) % N,
                u = (R - RI[k]) / (RO[k] - RI[k]);
              let col = [255, 0, 255];
              if (u > -0.03 && u < 1.12) {
                const r = cIn + u * (cOut - cIn);
                if (r < h - 1) col = samp(h + (dx / R) * r, h + (dy / R) * r);
              }
              d[i] = col[0];
              d[i + 1] = col[1];
              d[i + 2] = col[2];
              d[i + 3] = 255;
            }
          g.putImageData(o, 0, 0);
          return c.toDataURL('image/png');
        },
        { url, outer, inner }
      );
      fs.writeFileSync(path.join(dir, sh, f), Buffer.from(png.split(',')[1], 'base64'));
    }
    console.log(sh, files.length);
  }
  await b.close();
})();
