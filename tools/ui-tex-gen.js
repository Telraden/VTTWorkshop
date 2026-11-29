// Фактуры под стеклом окон и блоков (варианты оформления, «Настройки → Удобства → Оформление → Фактура под стеклом»).
// Рисуются процедурно, бесшовными плитками 512×512, как «свет и тень»: белое и черное с прозрачностью до ~25% —
// поэтому берут цвет любой темы и не мешают читать. Сланец — из рисованного исходника (tools/ui-hq-import.js).
//   tex-frost.webp   — иней: ледяные грани (ячейки Вороного) и редкие искры
//   tex-leather.webp — кожа: мелкая выделка, темные бороздки между бугорками
//   tex-metal.webp   — шлифованный металл: тонкие горизонтальные штрихи
//   tex-linen.webp   — холст: плетение нитей
//   tex-mist.webp    — туман: мягкие облака
// Запуск: node tools/ui-tex-gen.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', 'app', 'assets', 'ui', 'hq');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  const res = await p.evaluate(() => {
    const N = 512;
    // повторяемый случайный генератор
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    // бесшовный шум значений: решетка с переносом по краям
    const lattice = g => {
      const a = new Float32Array(g * g);
      for (let i = 0; i < a.length; i++) a[i] = rnd();
      return a;
    };
    const noise = (L, g, x, y) => {
      const fx = (x / N) * g,
        fy = (y / N) * g,
        x0 = Math.floor(fx),
        y0 = Math.floor(fy),
        tx = fx - x0,
        ty = fy - y0,
        sx = tx * tx * (3 - 2 * tx),
        sy = ty * ty * (3 - 2 * ty),
        at = (i, j) => L[((j + g) % g) * g + ((i + g) % g)];
      const a = at(x0, y0),
        b2 = at(x0 + 1, y0),
        c = at(x0, y0 + 1),
        d = at(x0 + 1, y0 + 1);
      return a + (b2 - a) * sx + (c - a) * sy + (a - b2 - c + d) * sx * sy;
    };
    const fbm = (oct, g0) => {
      const Ls = Array.from({ length: oct }, (_, o) => lattice(g0 << o));
      return (x, y) => {
        let v = 0,
          amp = 0.5,
          sum = 0;
        for (let o = 0; o < oct; o++) {
          v += amp * noise(Ls[o], g0 << o, x, y);
          sum += amp;
          amp *= 0.5;
        }
        return v / sum;
      };
    };
    // ячейки Вороного с переносом: расстояния до ближайшей и второй точки
    const voronoi = n => {
      const P = Array.from({ length: n }, () => [rnd() * N, rnd() * N]);
      return (x, y) => {
        let d1 = 1e9,
          d2 = 1e9;
        for (const [px, py] of P)
          for (let ox = -1; ox <= 1; ox++)
            for (let oy = -1; oy <= 1; oy++) {
              const dx = x - (px + ox * N),
                dy = y - (py + oy * N),
                d = Math.sqrt(dx * dx + dy * dy);
              if (d < d1) {
                d2 = d1;
                d1 = d;
              } else if (d < d2) d2 = d;
            }
        return [d1, d2];
      };
    };
    // карта высоты h(x,y) ∈ [-1, 1] → свет и тень; cap — предел непрозрачности (0..255)
    const render = (h, cap, kLight = 1, kDark = 1) => {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const x = c.getContext('2d'),
        I = x.createImageData(N, N),
        D = I.data;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const v = Math.max(-1, Math.min(1, h(i, j))),
            k = (j * N + i) * 4;
          D[k] = D[k + 1] = D[k + 2] = v > 0 ? 255 : 0;
          D[k + 3] = Math.min(cap, Math.abs(v) * cap * (v > 0 ? kLight : kDark));
        }
      x.putImageData(I, 0, 0);
      return c.toDataURL('image/webp', 0.9);
    };
    const out = {};
    // иней: светлые грани по краям ячеек, внутри — легкая неровность, редкие искры
    seed = 11;
    {
      const V = voronoi(150),
        f = fbm(4, 8),
        spark = lattice(N);
      out.frost = render((x, y) => {
        const [a, b2] = V(x, y),
          edge = Math.max(0, 1 - (b2 - a) / 2.2);
        const s = spark[(y * N + x) % spark.length] > 0.9985 ? 1 : 0;
        return edge * 0.55 + (f(x, y) - 0.5) * 0.7 + s * 0.8;
      }, 40);
    }
    // кожа: бугорки (выпуклые ячейки) и темные бороздки между ними
    seed = 23;
    {
      const V = voronoi(260),
        f = fbm(3, 16);
      out.leather = render(
        (x, y) => {
          const [a, b2] = V(x, y),
            groove = Math.max(0, 1 - (b2 - a) / 2.2);
          return 0.35 - a / 14 - groove * 1.1 + (f(x, y) - 0.5) * 0.5;
        },
        46,
        0.7,
        1
      );
    }
    // шлифованный металл: горизонтальные штрихи разной длины и силы
    seed = 37;
    {
      const rows = Array.from({ length: N }, () => rnd()),
        f = fbm(3, 4),
        g = lattice(16);
      out.metal = render((x, y) => {
        const streak = noise(g, 4, x, y * 16) - 0.5; // медленно по горизонтали, быстро по вертикали; без шва
        return (rows[y] - 0.5) * 0.9 + streak * 0.9 + (f(x, y) - 0.5) * 0.4;
      }, 40);
    }
    // холст: плетение — чередование нитей по горизонтали и вертикали, с неровностью
    seed = 51;
    {
      const f = fbm(3, 32),
        T = 8;
      out.linen = render((x, y) => {
        const cx = Math.floor(x / T),
          cy = Math.floor(y / T),
          over = (cx + cy) % 2 === 0,
          u = (x % T) / T,
          v = (y % T) / T,
          bump = over ? Math.sin(v * Math.PI) : Math.sin(u * Math.PI);
        return (bump - 0.55) * 0.9 + (f(x, y) - 0.5) * 0.6;
      }, 40);
    }
    // туман: мягкие крупные облака
    seed = 67;
    {
      const f = fbm(5, 3);
      out.mist = render((x, y) => (f(x, y) - 0.5) * 2.4, 54);
    }
    return out;
  });
  for (const [k, d] of Object.entries(res)) {
    const f = path.join(OUT, `tex-${k}.webp`);
    fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
    console.log(`tex-${k}.webp`, Math.round(fs.statSync(f).size / 1024) + ' КБ');
  }
  await b.close();
})();
