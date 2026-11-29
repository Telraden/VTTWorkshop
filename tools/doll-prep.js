// Подготовка картинок кукол к tools/doll-import.js: фон → чистый #FF00FF, убрать отметки шаблона
// (бирюзовые кружки, подписи, пунктир), высшие эльфы — из кровавых с голубыми глазами.
// Запуск: node tools/doll-prep.js design/doll-gemini/source <папка выхода>, затем node tools/doll-import.js <папка выхода>
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const [src, out] = process.argv.slice(2);
const MAP = {
  0: ['night-elf-f'],
  1: ['half-elf-f'],
  2: ['orc-m'],
  3: ['draenei-f'],
  4: ['draenei-m'],
  5: ['half-elf-m'],
  6: ['orc-f'],
  7: ['blood-elf-m', 'high-elf-m'],
  8: ['blood-elf-f', 'high-elf-f'],
  9: ['forsaken-f'],
  10: ['tauren-f'],
  11: ['tauren-m'],
  12: ['forsaken-m'],
  13: ['human-f'],
  14: ['dwarf-m'],
  15: ['dwarf-f'],
  16: ['gnome-m'],
  17: ['gnome-f'],
  18: ['goblin-m'],
  19: ['goblin-f'],
  20: ['night-elf-m'],
  21: ['human-m'],
};
const CYAN = new Set([13, 14, 15, 16, 18, 19]);
const files = fs
  .readdirSync(src)
  .filter(f => /\.jpe?g$/i.test(f))
  .sort();
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  for (const [i, f] of files.entries()) {
    // файл уже назван по расе и полу (design/doll-gemini/source) — имя из файла; иначе по порядку в архиве
    const base = f.replace(/\.[^.]+$/, ''),
      named = /^[a-z-]+-[mf]$/.test(base),
      list = named ? [base, ...(/^blood-elf-/.test(base) ? [base.replace('blood-elf', 'high-elf')] : [])] : MAP[i] || [],
      marks = named ? /^(human-f|dwarf-m|dwarf-f|gnome-m|goblin-m|goblin-f|night-elf-m)$/.test(base) : CYAN.has(i);
    for (const name of list) {
      const url = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(src, f)).toString('base64');
      const res = await p.evaluate(
        async ({ url, cyan, blue }) => {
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
            N = W * H;
          // цвет фона — по углам
          const cs = [];
          for (const [x, y] of [
            [5, 5],
            [W - 6, 5],
            [5, H - 6],
            [W - 6, H - 6],
          ]) {
            const k = (y * W + x) * 4;
            cs.push([a[k], a[k + 1], a[k + 2]]);
          }
          const bg = [0, 1, 2].map(j => cs.map(v => v[j]).sort((x, y) => x - y)[1]);
          const isBg = new Uint8Array(N),
            isCy = new Uint8Array(N);
          for (let q = 0; q < N; q++) {
            const k = q * 4,
              r = a[k],
              gg = a[k + 1],
              bb = a[k + 2];
            const d = Math.hypot(r - bg[0], gg - bg[1], bb - bg[2]);
            if (d < 90 || (gg < Math.min(r, bb) - 110 && r > 120)) isBg[q] = 1;
            if (cyan && bb > 150 && gg > 130 && r < gg - 70 && bb - r > 90) isCy[q] = 1;
          }
          // расширить отметки на 3 пикселя (сглаженный край линии)
          if (cyan)
            for (let it = 0; it < 3; it++) {
              const nx = isCy.slice();
              for (let y = 1; y < H - 1; y++)
                for (let x = 1; x < W - 1; x++) {
                  const q = y * W + x;
                  if (!isCy[q] && (isCy[q - 1] || isCy[q + 1] || isCy[q - W] || isCy[q + W])) nx[q] = 1;
                }
              isCy.set(nx);
            }
          // дыры от отметок внутри фигуры — заполнить соседями фигуры
          const hole = new Uint8Array(N);
          let holes = 0;
          for (let q = 0; q < N; q++) if (isCy[q]) ((hole[q] = 1), holes++);
          for (let it = 0; it < 40 && holes; it++) {
            const fill = [];
            for (let q = 0; q < N; q++) {
              if (!hole[q]) continue;
              const x = q % W;
              let r = 0,
                gg = 0,
                bb = 0,
                n = 0,
                bgn = 0;
              for (const v of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W, q - W - 1, q - W + 1, q + W - 1, q + W + 1]) {
                if (v < 0 || v >= N || hole[v]) continue;
                if (!isBg[v]) {
                  r += a[v * 4];
                  gg += a[v * 4 + 1];
                  bb += a[v * 4 + 2];
                  n++;
                } else bgn++;
              }
              if (n >= 2 && n >= bgn) fill.push([q, r / n, gg / n, bb / n]);
            }
            if (!fill.length) break;
            for (const [q, r, gg, bb] of fill) {
              a[q * 4] = r;
              a[q * 4 + 1] = gg;
              a[q * 4 + 2] = bb;
              hole[q] = 0;
              isCy[q] = 0;
              holes--;
            }
          }
          // фигура — самая большая связная часть не-фона без отметок; мелкие куски (пунктир, подписи) — в фон
          const lab = new Int32Array(N).fill(-1),
            st = new Int32Array(N);
          let best = -1,
            bestN = 0,
            id = 0;
          for (let q0 = 0; q0 < N; q0++) {
            if (isBg[q0] || isCy[q0] || lab[q0] >= 0) continue;
            let sp = 0,
              n = 0;
            st[sp++] = q0;
            lab[q0] = id;
            while (sp) {
              const q = st[--sp];
              n++;
              const x = q % W;
              for (const v of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W])
                if (v >= 0 && v < N && lab[v] < 0 && !isBg[v] && !isCy[v]) {
                  lab[v] = id;
                  st[sp++] = v;
                }
            }
            if (n > bestN) [bestN, best] = [n, id];
            id++;
          }
          const fig = q => lab[q] === best;
          {
            const m0 = new Uint8Array(N);
            for (let q = 0; q < N; q++) m0[q] = lab[q] === best ? 1 : 0;
            let m = m0;
            const step = (src, er) => {
              const o = new Uint8Array(N);
              for (let y = 1; y < H - 1; y++)
                for (let x = 1; x < W - 1; x++) {
                  const q = y * W + x,
                    s4 = src[q - 1] + src[q + 1] + src[q - W] + src[q + W];
                  o[q] = er ? (src[q] && s4 === 4 ? 1 : 0) : src[q] || s4 ? 1 : 0;
                }
              return o;
            };
            for (let k = 0; k < 3; k++) m = step(m, true);
            for (let k = 0; k < 3; k++) m = step(m, false);
            for (let q = 0; q < N; q++) if (lab[q] === best && !m[q] && m0[q]) lab[q] = -2;
          }
          let kept = 0;
          for (let q = 0; q < N; q++) {
            const k = q * 4;
            if (!fig(q)) {
              // край фигуры (сглаживание) оставить — его смягчит импорт; остальное — чистый ключ
              const nearFig = !hole[q] && !isBg[q] ? false : false;
              if (!nearFig) {
                a[k] = 255;
                a[k + 1] = 0;
                a[k + 2] = 255;
              }
            } else kept++;
            if (blue && fig(q)) {
              // зеленое свечение глаз → мягкий голубой, «слегка магический»
              const r = a[k],
                gg = a[k + 1],
                bb = a[k + 2],
                e = gg - (r + bb) / 2;
              if (e > 12) {
                const t = Math.min(1, e / 120),
                  L = 0.3 * r + 0.59 * gg + 0.11 * bb;
                const tr = L * 0.78,
                  tg = L * 0.98,
                  tb = Math.min(255, L * 1.22 + 20);
                a[k] = r + (tr - r) * t;
                a[k + 1] = gg + (tg - gg) * t;
                a[k + 2] = bb + (tb - bb) * t;
              }
            }
          }
          g.putImageData(D, 0, 0);
          return { png: c.toDataURL('image/png'), bg, kept, comps: id, holes };
        },
        { url, cyan: marks, blue: /^high-elf/.test(name) }
      );
      fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(res.png.split(',')[1], 'base64'));
      console.log(i, name, 'фон', res.bg.join(','), 'частей', res.comps, 'фигура', res.kept, 'дыр осталось', res.holes);
    }
  }
  await b.close();
})();
