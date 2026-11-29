// Рисованные детали интерфейса (исходники GPT в design/ui-hq/source) → app/assets/ui/hq:
//   bg-app.webp       — фон приложения: теплые огни перекрашены в бирюзу (палитра только холодная), 2560×1440, приглушен
//   frame-window.webp — рамка окна для border-image: углы и ровные планки (средние вставки убраны — не вычурно)
//   title-bar.webp    — плашка заголовка: обрезана по рисунку, концы с орнаментом для 3-частной нарезки
//   frame-button.webp — рамка полки быстрых действий, обрезана по рисунку
//   tex-slate.webp    — фактура сланца (по выбору, «Удобства → Фактура сланца»): светом и тенью поверх цвета темы
// Запуск: node tools/ui-hq-import.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '..', 'design', 'ui-hq', 'source'),
  OUT = path.join(__dirname, '..', 'app', 'assets', 'ui', 'hq');
fs.mkdirSync(OUT, { recursive: true });
const data = f => 'data:image/webp;base64,' + fs.readFileSync(path.join(SRC, f)).toString('base64');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  const res = await p.evaluate(
    async ({ bg, fw, tb, fb, tx }) => {
      const load = async d => {
        const im = new Image();
        im.src = d;
        await im.decode();
        return im;
      };
      const cv = (w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        return [c, x];
      };
      const out = {};
      // 1) фон: увеличение, теплое → бирюза с той же яркостью, общее приглушение
      {
        const im = await load(bg),
          [c, x] = cv(2560, 1440);
        x.drawImage(im, 0, 0, 2560, 1440);
        const I = x.getImageData(0, 0, 2560, 1440),
          D = I.data;
        for (let k = 0; k < D.length; k += 4) {
          let r = D[k],
            g = D[k + 1],
            bl = D[k + 2];
          const warm = r > bl + 12 && r >= g - 4;
          if (warm) {
            const L = 0.3 * r + 0.59 * g + 0.11 * bl,
              s = Math.min(1, (r - bl) / 120);
            // к бирюзовому того же света: тем сильнее, чем теплее пиксель
            const tr = L * 0.55,
              tg = L * 1.02,
              tb2 = L * 1.12;
            r = r + (tr - r) * s;
            g = g + (tg - g) * s;
            bl = bl + (tb2 - bl) * s;
          }
          // приглушить: 82% яркости, чтобы стекло и текст над фоном читались
          D[k] = Math.min(255, r * 0.82);
          D[k + 1] = Math.min(255, g * 0.82);
          D[k + 2] = Math.min(255, bl * 0.82);
        }
        x.putImageData(I, 0, 0);
        out.bg = c.toDataURL('image/webp', 0.9);
      }
      // 2) рамка окна → компактная картинка для border-image: углы C×C, планки — ровный кусок E без средних вставок
      {
        const im = await load(fw),
          W = im.width,
          H = im.height,
          C = 290,
          E = 200,
          S = 2 * C + E,
          [c, x] = cv(S, S);
        const cp = (sx, sy, sw, sh, dx, dy) => x.drawImage(im, sx, sy, sw, sh, dx, dy, sw, sh);
        cp(0, 0, C, C, 0, 0);
        cp(W - C, 0, C, C, C + E, 0);
        cp(0, H - C, C, C, 0, C + E);
        cp(W - C, H - C, C, C, C + E, C + E);
        cp(310, 0, E, C, C, 0); // верх: ровная планка между углом и средней вставкой
        cp(310, H - C, E, C, C, C + E); // низ
        cp(0, 330, C, E, 0, C); // левая
        cp(W - C, 330, C, E, C + E, C); // правая
        out.frame = c.toDataURL('image/webp', 0.92);
        out.frameSlice = C;
      }
      // 3) плашка заголовка: обрезка по рисунку
      {
        const im = await load(tb),
          [c, x] = cv(1990, 330);
        x.drawImage(im, 5, 163, 1990, 330, 0, 0, 1990, 330);
        out.title = c.toDataURL('image/webp', 0.92);
      }
      // 4) рамка-полка: обрезка по рисунку
      {
        const im = await load(fb),
          [c, x] = cv(1994, 504);
        x.drawImage(im, 3, 67, 1994, 504, 0, 0, 1994, 504);
        out.button = c.toDataURL('image/webp', 0.92);
      }
      // 5) фактура сланца (по выбору — «Удобства → Фактура сланца»): рисунок светом и тенью вокруг средней яркости,
      // размыт (без мелких жилок), до ~25% непрозрачности — берет цвет темы, текст поверх читается
      {
        const im = await load(tx),
          N = 600,
          [c, x] = cv(N, N);
        x.filter = 'blur(3.5px)';
        x.drawImage(im, 0, 0, N, N);
        x.filter = 'none';
        const I = x.getImageData(0, 0, N, N),
          D = I.data;
        let sum = 0;
        for (let k = 0; k < D.length; k += 4) sum += 0.3 * D[k] + 0.59 * D[k + 1] + 0.11 * D[k + 2];
        const mean = sum / (D.length / 4);
        for (let k = 0; k < D.length; k += 4) {
          const L = 0.3 * D[k] + 0.59 * D[k + 1] + 0.11 * D[k + 2],
            d = L - mean;
          D[k] = D[k + 1] = D[k + 2] = d > 0 ? 255 : 0;
          D[k + 3] = Math.min(64, Math.abs(d) * (d > 0 ? 2.6 : 3.4));
        }
        x.putImageData(I, 0, 0);
        out.tex = c.toDataURL('image/webp', 0.9);
      }
      return out;
    },
    {
      bg: data('bg-app.webp'),
      fw: data('frame-window.webp'),
      tb: data('title-bar.webp'),
      fb: data('frame-button.webp'),
      tx: data('texture-slate.webp'),
    }
  );
  const save = (n, d) => {
    fs.writeFileSync(path.join(OUT, n), Buffer.from(d.split(',')[1], 'base64'));
    console.log(n, Math.round(fs.statSync(path.join(OUT, n)).size / 1024) + ' КБ');
  };
  save('bg-app.webp', res.bg);
  save('frame-window.webp', res.frame);
  save('title-bar.webp', res.title);
  save('frame-button.webp', res.button);
  save('tex-slate.webp', res.tex);
  console.log('нарезка рамки окна:', res.frameSlice);
  await b.close();
})();
