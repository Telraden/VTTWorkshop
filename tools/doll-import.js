// Картинки куклы брони от Gemini → приложение.
// Вход: папка с ответами <раса>-<m|f>.png (имена из design/doll-gemini/PROMPT.md). Пурпурный фон #FF00FF вырезается
// в прозрачность с мягким краем, картинка приводится к 480×720 (вдвое больше, 240×360 в единицах куклы, x от −20) и сохраняется
// в app/assets/doll/<имя>.webp. Обработка в Chromium из Playwright (canvas), как у tools/frames-import.js.
// Фигура обрезается по контуру и ставится в рост силуэта куклы (макушка — ступни), пропорции сохраняются.
// Запуск: node tools/doll-import.js <папка> [--to <папка вместо app/assets/doll>]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const src = process.argv[2],
  ti = process.argv.indexOf('--to'),
  OUT = ti > 0 ? path.resolve(process.argv[ti + 1]) : path.join(ROOT, 'app/assets/doll');
// шея (и у больших голов — середина головы) по картинке: доля роста фигуры от макушки; нет в списке — ищется по плечам
const NECK = {
  'blood-elf-f': 0.18,
  'blood-elf-m': 0.17,
  'draenei-f': 0.18,
  'draenei-m': 0.19,
  'dwarf-f': 0.17,
  'dwarf-m': 0.2,
  'forsaken-f': 0.15,
  'forsaken-m': 0.15,
  'gnome-f': 0.3,
  'gnome-m': 0.37,
  'goblin-f': 0.15,
  'goblin-m': 0.16,
  'half-elf-f': 0.17,
  'half-elf-m': 0.16,
  'high-elf-f': 0.18,
  'high-elf-m': 0.17,
  'human-f': 0.17,
  'human-m': 0.17,
  'night-elf-f': 0.19,
  'night-elf-m': 0.19,
  'orc-f': 0.13,
  'orc-m': 0.14,
  'tauren-f': 0.2,
  'tauren-m': 0.21,
  'troll-f': 0.21,
  'troll-m': 0.22,
};
// у гномов короткие ноги: пах и колено ниже, чем у остальных
const GROIN = { 'gnome-f': 0.64, 'gnome-m': 0.7, 'draenei-m': 0.47, 'draenei-f': 0.47 },
  LEG = { 'gnome-f': 0.8, 'gnome-m': 0.84 };
const HEAD = {
  'troll-f': 0.12,
  'troll-m': 0.11,
  'gnome-f': 0.15,
  'gnome-m': 0.2,
  'tauren-f': 0.13,
  'tauren-m': 0.12,
  'draenei-f': 0.09,
  'draenei-m': 0.1,
};
const RACES = [
  'human',
  'dwarf',
  'gnome',
  'goblin',
  'night-elf',
  'high-elf',
  'blood-elf',
  'half-elf',
  'draenei',
  'orc',
  'troll',
  'tauren',
  'forsaken',
  'young-dragon',
];
if (!src || !fs.existsSync(src)) {
  console.log('Укажи папку с ответами Gemini: node tools/doll-import.js <папка>');
  process.exit(1);
}
(async () => {
  const files = fs.readdirSync(src).filter(f => /^([a-z-]+)-(m|f)\.(png|jpe?g|webp)$/i.test(f));
  if (!files.length) return console.log('Нет файлов вида <раса>-m.png или <раса>-f.png');
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(),
    p = await b.newPage();
  const pts = {},
    done = [],
    unknown = [];
  for (const f of files) {
    const [, race, g] = f.match(/^([a-z-]+)-(m|f)\./i);
    if (!RACES.includes(race)) unknown.push(f);
    const mime = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg',
      url = `data:${mime};base64,${fs.readFileSync(path.join(src, f)).toString('base64')}`;
    const slug = `${race}-${g.toLowerCase()}`;
    let out = await p.evaluate(
      async ({ url, nk, hk, gk, lk }) => {
        const im = new Image();
        im.src = url;
        await im.decode();
        // холст шире рисунка куклы: 240×360 в единицах куклы (x от −20 до 220), чтобы широкие фигуры не теряли рост
        const W = 480,
          H = 720,
          c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d'),
          k = Math.min(W / im.width, H / im.height),
          w = im.width * k,
          h = im.height * k;
        g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
        const D = g.getImageData(0, 0, W, H),
          a = D.data;
        for (let i = 0; i < a.length; i += 4) {
          const dist = Math.sqrt((255 - a[i]) ** 2 + a[i + 1] ** 2 + (255 - a[i + 2]) ** 2);
          if (dist < 60) {
            a[i + 3] = 0;
            continue;
          }
          // розовый ореол от ключа: убрать пурпур из цвета, полупрозрачность — по силе примеси (фигуры холодные, G ≥ R)
          const m = Math.min(a[i], a[i + 2]) - a[i + 1];
          if (dist < 140) a[i + 3] = Math.round(a[i + 3] * ((dist - 60) / 80));
          if (m > 8) {
            a[i] = Math.max(0, a[i] - m);
            a[i + 2] = Math.max(0, a[i + 2] - m);
            if (dist < 230) a[i + 3] = Math.round(a[i + 3] * Math.max(0, 1 - m / 110));
          }
        }
        g.putImageData(D, 0, 0);
        // фигуру — по контуру и в рост силуэта куклы (макушка y=8, ступни y=338 из 360), пропорции сохраняются:
        // так отметки СП ложатся на голову, торс и ступни у любой расы
        let x0 = W,
          y0 = H,
          x1 = -1,
          y1 = -1;
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++)
            if (a[(y * W + x) * 4 + 3] > 40) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
        if (x1 < 0) return c.toDataURL('image/webp', 0.92);
        const fw = x1 - x0 + 1,
          fh = y1 - y0 + 1,
          top = (8 / 360) * H,
          bodyH = (330 / 360) * H,
          s = Math.min(bodyH / fh, (W * 0.99) / fw),
          o = document.createElement('canvas');
        o.width = W;
        o.height = H;
        const og = o.getContext('2d');
        og.drawImage(c, x0, y0, fw, fh, (W - fw * s) / 2, top + (bodyH - fh * s), fw * s, fh * s);
        // единый вид всех рас: край без ореола (маска сжимается на 2 пикселя), темный холодный тон по яркости
        // (как силуэт), тонкая ровная обводка
        const E = og.getImageData(0, 0, W, H),
          e = E.data,
          al = new Uint8ClampedArray(W * H);
        for (let q = 0; q < W * H; q++) al[q] = e[q * 4 + 3];
        for (let it = 0; it < 2; it++) {
          const nx = al.slice();
          for (let y = 1; y < H - 1; y++)
            for (let x = 1; x < W - 1; x++) {
              const q = y * W + x;
              nx[q] = Math.min(al[q], al[q - 1], al[q + 1], al[q - W], al[q + W]);
            }
          al.set(nx);
        }
        const Ls = [];
        for (let q = 0; q < W * H; q++) if (al[q] > 200) Ls.push(0.3 * e[q * 4] + 0.59 * e[q * 4 + 1] + 0.11 * e[q * 4 + 2]);
        Ls.sort((p, q) => p - q);
        const lo = Ls[Math.floor(Ls.length * 0.03)] || 0,
          hi = Ls[Math.floor(Ls.length * 0.97)] || 255,
          D0 = [12, 22, 32],
          D1 = [104, 140, 158];
        for (let q = 0; q < W * H; q++) {
          const k = q * 4,
            L = 0.3 * e[k] + 0.59 * e[k + 1] + 0.11 * e[k + 2],
            t = Math.pow(Math.max(0, Math.min(1, (L - lo) / (hi - lo || 1))), 1.15);
          for (let j = 0; j < 3; j++) e[k + j] = D0[j] + (D1[j] - D0[j]) * t;
          e[k + 3] = al[q];
        }
        og.putImageData(E, 0, 0);
        const f = document.createElement('canvas');
        f.width = W;
        f.height = H;
        const fg = f.getContext('2d');
        fg.filter = 'drop-shadow(0 0 1.2px rgba(150, 196, 214, 0.9))';
        fg.drawImage(o, 0, 0);
        // точки для отметок СП (в единицах рисунка куклы 200×360): голова, шея, торс, пах, рука, кисть, нога, ступня
        const A = (x, y) => x >= 0 && y >= 0 && x < W && y < H && al[y * W + x] > 100,
          runs = y => {
            const r = [];
            let st = -1;
            for (let x = 0; x <= W; x++) {
              const v = x < W && A(x, y);
              if (v && st < 0) st = x;
              if (!v && st >= 0) (r.push([st, x - 1]), (st = -1));
            }
            return r;
          };
        let yT = 0,
          yB = H - 1;
        while (yT < H && !runs(yT).length) yT++;
        while (yB > 0 && !runs(yB).length) yB--;
        const HH = yB - yT,
          cx = W / 2,
          Y = f => Math.round(yT + HH * f),
          near = (y, tx) => {
            const r = runs(y);
            if (!r.length) return tx;
            const best = r.reduce((b, q) => (Math.abs((q[0] + q[1]) / 2 - tx) < Math.abs((b[0] + b[1]) / 2 - tx) ? q : b));
            return (best[0] + best[1]) / 2;
          };
        // шея — чуть выше линии плеч: первый ряд сверху, где тело у центра шире 3/4 ширины плеч
        const cw = y => {
          const r = runs(y).find(q => q[0] <= cx && q[1] >= cx);
          return r ? r[1] - r[0] : 0;
        };
        let wt = 0;
        for (let y = Y(0.18); y < Y(0.34); y++) wt = Math.max(wt, cw(y));
        let shoulder = Y(0.2);
        for (let y = Y(0.08); y < Y(0.34); y++)
          if (cw(y) >= wt * 0.75) {
            shoulder = y;
            break;
          }
        const neckY = nk ? Y(nk) : shoulder - Math.round(HH * 0.022);
        // кисть — самая левая точка фигуры в средней части; плечо — левый край у верха торса
        let hx = W,
          hy = Y(0.5);
        for (let y = Y(0.3); y < Y(0.68); y++) {
          const r = runs(y);
          if (r.length && r[0][0] < hx) [hx, hy] = [r[0][0], y];
        }
        const shY = neckY + Math.round(HH * 0.07),
          shX = (runs(shY)[0] || [cx])[0],
          // пах — первый ряд ниже пояса, где ноги уже раздельно (хвост между ног не мешает)
          crotch = (() => {
            for (let y = Y(0.42); y < Y(0.64); y++)
              if (!A(Math.round(cx), y) && !A(Math.round(cx), y + 4) && !A(Math.round(cx), y + 8)) return y;
            for (let y = Y(0.42); y < Y(0.64); y++)
              if (runs(y).filter(q => q[1] >= cx - W * 0.1 && q[0] <= cx + W * 0.1).length >= 2) return y;
            return Y(0.52);
          })(),
          legY = Y(lk || 0.72),
          footY = yB - Math.round(HH * 0.025),
          // левая ступня — самый широкий кусок слева от центра у низа (кончик хвоста уже)
          footX = (() => {
            const r = runs(footY).filter(q => (q[0] + q[1]) / 2 < cx);
            if (!r.length) return cx - W * 0.06;
            const b = r.reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m));
            return (b[0] + b[1]) / 2;
          })(),
          P = {
            head: [cx, hk ? Y(hk) : nk ? neckY - HH * 0.085 : Math.min(neckY - 30, neckY - (neckY - yT) * 0.5)],
            neck: [cx, neckY],
            torso: [cx, Math.max((neckY + crotch) / 2 - HH * 0.04, neckY + HH * 0.11)],
            groin: [cx, gk ? Y(gk) : crotch - HH * 0.035],
            arm: (() => {
              const y = Math.round((shY + hy) / 2),
                r = runs(y)[0] || [cx, cx];
              return [(r[0] + Math.min(r[1], r[0] + 40)) / 2, y];
            })(),
            hand: (() => {
              const y = hy - 12,
                r = runs(y)[0] || [hx, hx];
              return [(r[0] + Math.min(r[1], r[0] + 40)) / 2, y];
            })(),
            leg: [near(legY, footX), legY],
            foot: [footX, footY],
          };
        for (const k in P) P[k] = [Math.round((P[k][0] / 2 - 20) * 10) / 10, Math.round((P[k][1] / 2) * 10) / 10];
        return { img: f.toDataURL('image/webp', 0.92), pts: P };
      },
      { url, nk: NECK[slug], hk: HEAD[slug], gk: GROIN[slug], lk: LEG[slug] }
    );
    if (!out.img) out = { img: out, pts: null };
    if (out.pts) pts[`${race}-${g.toLowerCase()}`] = out.pts;
    fs.writeFileSync(path.join(OUT, `${race}-${g.toLowerCase()}.webp`), Buffer.from(out.img.split(',')[1], 'base64'));
    done.push(`${race}-${g.toLowerCase()}`);
  }
  await b.close();
  // точки отметок СП по каждой картинке — лист берет их вместо точек нарисованного силуэта
  const pf = path.join(OUT, 'points.json'),
    old = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, 'utf8')) : {};
  fs.writeFileSync(pf, JSON.stringify(Object.assign(old, pts), null, 1));
  console.log(`Готово: ${done.length} — ${done.join(', ')}. Папка: ${OUT}`);
  if (unknown.length) console.log('Раса не из списка (файл сохранен, но приложение его не возьмет): ' + unknown.join(', '));
  const miss = RACES.flatMap(r => ['m', 'f'].map(g => `${r}-${g}`)).filter(n => !fs.existsSync(path.join(OUT, n + '.webp')));
  if (miss.length) console.log('Еще нет (останется нарисованный силуэт): ' + miss.join(', '));
})();
