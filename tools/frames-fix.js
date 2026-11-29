// Круглые рамки к шаблону: окно портрета — радиус 0,75 половины холста, кольцо — до 0,98; тонкие лишние линии убрать;
// теплые цвета (коричневый, бежевый, золото) → холодные. Вход: <папка>/circle/*.png (пурпурный фон), выход: <папка2>/circle/*.png
// node framefix.js <вход> <выход>
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const [src, out] = process.argv.slice(2);
fs.mkdirSync(path.join(out, 'circle'), { recursive: true });
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  for (const f of fs.readdirSync(path.join(src, 'circle')).filter(f => /\.png$/.test(f))) {
    const url = 'data:image/png;base64,' + fs.readFileSync(path.join(src, 'circle', f)).toString('base64');
    const r = await p.evaluate(async url => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const S = im.width,
        c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      const a = g.getImageData(0, 0, S, S).data,
        N = S * S;
      let F = new Uint8Array(N);
      for (let q = 0; q < N; q++) {
        const k = q * 4;
        F[q] = Math.hypot(255 - a[k], a[k + 1], 255 - a[k + 2]) > 150 ? 1 : 0;
      }
      // тонкие линии (1–3 px) — прочь: сжатие и наращивание маски на 2
      const step = (m, er) => {
        const o = new Uint8Array(N);
        for (let y = 1; y < S - 1; y++)
          for (let x = 1; x < S - 1; x++) {
            const q = y * S + x,
              s4 = m[q - 1] + m[q + 1] + m[q - S] + m[q + S];
            o[q] = er ? (m[q] && s4 === 4 ? 1 : 0) : m[q] || s4 ? 1 : 0;
          }
        return o;
      };
      let M = F;
      for (let i = 0; i < 2; i++) M = step(M, true);
      for (let i = 0; i < 2; i++) M = step(M, false);
      for (let q = 0; q < N; q++) M[q] = M[q] && F[q];
      // окно — заливка фона от середины
      const win = new Uint8Array(N),
        st = [Math.floor(S / 2) * S + Math.floor(S / 2)];
      let n = 0,
        sx = 0,
        sy = 0;
      while (st.length) {
        const q = st.pop();
        if (win[q] || M[q]) continue;
        win[q] = 1;
        n++;
        const x = q % S,
          y = (q / S) | 0;
        sx += x;
        sy += y;
        if (x > 0) st.push(q - 1);
        if (x < S - 1) st.push(q + 1);
        if (y > 0) st.push(q - S);
        if (y < S - 1) st.push(q + S);
      }
      const cx = sx / n,
        cy = sy / n,
        rw0 = Math.sqrt(n / Math.PI);
      // внешний край кольца — медиана по лучам (шипы и медальон не в счет)
      // по каждому лучу: где кольцо начинается и где кончается (окно не всегда ровный круг — пропуск до кольца допустим)
      const ro0 = [],
        ri0 = [];
      for (let t = 0; t < 360; t += 2) {
        const dx = Math.cos((t * Math.PI) / 180),
          dy = Math.sin((t * Math.PI) / 180);
        let last = 0,
          first = 0,
          gap = 0;
        for (let rr = rw0 * 0.8; rr < S; rr += 1) {
          const x = Math.round(cx + dx * rr),
            y = Math.round(cy + dy * rr);
          if (x < 0 || y < 0 || x >= S || y >= S) break;
          if (M[y * S + x]) {
            if (!first) first = rr;
            last = rr;
            gap = 0;
          } else if (first ? ++gap > 4 : rr > rw0 * 1.5) break;
        }
        if (first) {
          ro0.push(last);
          ri0.push(first);
        }
      }
      ro0.sort((x, y) => x - y);
      ri0.sort((x, y) => x - y);
      const ro = ro0[Math.floor(ro0.length / 2)] || rw0 * 1.3,
        rw = ri0[Math.floor(ri0.length / 2)] || rw0;
      // перенос по радиусу в холст 1024
      const O = 1024,
        h = O / 2,
        rT = 0.75 * h,
        rO = 0.98 * h,
        k = (ro - rw) / (rO - rT),
        o = document.createElement('canvas');
      o.width = o.height = O;
      const og = o.getContext('2d'),
        D = og.createImageData(O, O),
        d = D.data;
      const samp = (x, y) => {
        const x0 = Math.floor(x),
          y0 = Math.floor(y),
          fx = x - x0,
          fy = y - y0,
          res = [0, 0, 0, 0];
        for (const [xx, yy, w] of [
          [x0, y0, (1 - fx) * (1 - fy)],
          [x0 + 1, y0, fx * (1 - fy)],
          [x0, y0 + 1, (1 - fx) * fy],
          [x0 + 1, y0 + 1, fx * fy],
        ]) {
          if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
          const q = yy * S + xx,
            kk = q * 4;
          res[0] += a[kk] * w;
          res[1] += a[kk + 1] * w;
          res[2] += a[kk + 2] * w;
          res[3] += (M[q] ? 1 : 0) * w;
        }
        return res;
      };
      for (let y = 0; y < O; y++)
        for (let x = 0; x < O; x++) {
          const i = (y * O + x) * 4,
            dx = x + 0.5 - h,
            dy = y + 0.5 - h,
            R = Math.hypot(dx, dy);
          let rr = -1;
          if (R >= rT - 1 && R <= h) rr = rw + (R - rT) * k;
          let col = [255, 0, 255],
            on = 0;
          if (rr >= 0) {
            const s = samp(cx + (dx / R) * rr, cy + (dy / R) * rr);
            on = s[3];
            if (on > 0.02) col = [s[0], s[1], s[2]];
          }
          // теплый оттенок → холодная сталь по яркости
          if (on > 0.02) {
            const [rr2, gg, bb] = col,
              mx = Math.max(rr2, gg, bb),
              mn = Math.min(rr2, gg, bb),
              sat = mx ? (mx - mn) / mx : 0,
              warm = rr2 > bb + 3 && sat > 0.05;
            if (warm) {
              const L = 0.3 * rr2 + 0.59 * gg + 0.11 * bb,
                tt = Math.min(1, sat * 4);
              col = [rr2 + (L * 0.84 - rr2) * tt, gg + (L * 0.98 - gg) * tt, bb + (Math.min(255, L * 1.14) - bb) * tt];
            }
          }
          // край окна и кольца — мягко, остальное — чистый пурпурный ключ
          const t = Math.max(0, Math.min(1, on));
          d[i] = col[0] * t + 255 * (1 - t);
          d[i + 1] = col[1] * t;
          d[i + 2] = col[2] * t + 255 * (1 - t);
          d[i + 3] = 255;
        }
      og.putImageData(D, 0, 0);
      return { png: o.toDataURL('image/png'), rw: Math.round(rw), ro: Math.round(ro), S };
    }, url);
    fs.writeFileSync(path.join(out, 'circle', f), Buffer.from(r.png.split(',')[1], 'base64'));
    console.log(f, 'окно', r.rw, 'кольцо до', r.ro, 'из', r.S);
  }
  await b.close();
})();
