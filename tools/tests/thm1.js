// thm1 — цвета листа берутся из его темы (замечания автора 26.12.2026: «рамки и т.д. по цветам расходятся в темах»,
// «не синхронится с темой чарника»). Раскраска приложения меняется с пурпурной на зеленую: в листе не должен измениться
// ни один цвет. Все вкладки персонажа — в теме листа. Во всех темах рамки шапки и блока вида «Новый» — цвет рамки темы,
// подписи и числа читаются (контраст не ниже 4,5 и 3).
// Запуск: node tools/tests/serve.js, затем node tools/tests/thm1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let bad = 0;
const ok = (n, v, i = '') => {
  if (!v) bad++;
  console.log(v ? 'OK  ' : 'FAIL', n, v ? '' : JSON.stringify(i));
};
async function run(b, sys, mode) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    nm = `${sys} ${mode === 'light' ? 'светлая' : 'темная'}`;
  p.on('pageerror', e => ok('ошибка страницы', false, e.message));
  await p.goto(URL0);
  await p.evaluate(m => {
    localStorage.clear();
    localStorage.setItem('vtt:appTheme', m);
  }, mode);
  await p.reload();
  await p.waitForSelector('.home');
  await p.waitForTimeout(900);
  const r = await p.evaluate(
    async ([sys, mode]) => {
      const z = ms => new Promise(r => setTimeout(r, ms));
      document.querySelector('#wnCard')?.remove();
      const st = document.createElement('style');
      st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
      document.head.append(st);
      for (let k = 0; k < 6 && !document.querySelector('[data-sysgo]'); k++) {
        await VTT.go('home');
        await z(500);
        document.querySelector('[data-pick="new"]')?.click();
        await z(400);
      }
      document.querySelector(`[data-sysgo="${sys}"]`).click();
      for (let i = 0; i < 80 && !(VTT.state.char && VTT.state.char.system === sys); i++) await z(100);
      await Sys.get(sys);
      const c = VTT.state.char;
      delete c.wiz;
      await window.api.charSave(c);
      const U = await import('/util-themes.js');
      const pal = (l, a, line, bg, tx) => ({ bg, 'panel-1': bg, 'panel-2': l, line, text: tx, 'text-2': tx, turquoise: a, sea: a });
      const A =
          mode === 'light'
            ? pal('#ffe0ff', '#aa00aa', '#cc66cc', '#fff0ff', '#300030')
            : pal('#250025', '#ff00ff', '#770077', '#100010', '#ffe0ff'),
        B =
          mode === 'light'
            ? pal('#e0ffe0', '#007700', '#66aa66', '#f0fff0', '#003000')
            : pal('#002500', '#00ff00', '#007700', '#001000', '#e0ffe0');
      const P = ['color', 'borderTopColor', 'borderLeftColor', 'backgroundColor', 'backgroundImage', 'outlineColor', 'boxShadow'];
      const snap = () => {
        const o = [];
        for (const e of document.querySelectorAll('main *')) {
          const q = e.getBoundingClientRect();
          if (!q.width || !q.height) continue;
          for (const ps of [null, '::before', '::after']) {
            const s = getComputedStyle(e, ps);
            if (ps && (s.content === 'none' || s.content === 'normal')) continue;
            o.push([
              e,
              ps,
              P.map(k =>
                (k.startsWith('border') && s[k.replace('Color', 'Width')] === '0px') || (k === 'outlineColor' && s.outlineStyle === 'none')
                  ? ''
                  : s[k]
              ),
            ]);
          }
        }
        return o;
      };
      const show = async (th, tab) => {
        c.theme = th;
        c.themeSet = true;
        c.colors = null;
        await window.api.charSave(c);
        await VTT.go('char', { charId: c.id, tab });
        await z(350);
      };
      const leaks = {},
        noTheme = [];
      let n = 0;
      for (const th of ['p-hunter', 'crimson', 'light'])
        for (const tab of ['sheet', 'texts', 'chron', 'layout']) {
          await show(th, tab);
          if (!document.body.dataset.sheet) noTheme.push(th + '/' + tab);
          U.uiColors(A);
          const a = snap();
          U.uiColors(B);
          const g = snap();
          U.uiColors(null);
          n += a.length;
          a.forEach((x, i) => {
            const y = g[i];
            if (!y || y[0] !== x[0]) return;
            P.forEach((k, j) => {
              if (x[2][j] !== y[2][j])
                leaks[`${th}/${tab} ${k} ${x[0].tagName}.${String(x[0].className.baseVal ?? x[0].className)}${x[1] || ''}`] = 1;
            });
          });
        }
      // все темы: рамки шапки и блока, контраст
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = v => {
        cv.clearRect(0, 0, 1, 1);
        cv.fillStyle = v;
        cv.fillRect(0, 0, 1, 1);
        return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const lum = v =>
        rgb(v).reduce((s, x, i) => s + [0.2126, 0.7152, 0.0722][i] * ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), 0);
      const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const frames = [],
        low = [];
      let themes = 0;
      if (sys === 'gurps4')
        for (const t of U.allThemes()) {
          await show(t.id, 'sheet');
          themes++;
          const val = (e, v) => {
            const d = document.createElement('i');
            d.style.color = v;
            e.append(d);
            const x = getComputedStyle(d).color;
            d.remove();
            return x;
          };
          const L = document.querySelector('.sheet.wv'),
            H = document.querySelector('#view .shead'),
            F = document.querySelector('#view .fav-box');
          const c3 = [L, H, F].filter(Boolean).map(e => val(e, 'var(--deco-c)'));
          if (new Set(c3).size > 1) frames.push(t.id + ' ' + c3.join(' / '));
          for (const e of [L, H])
            for (const [f, g, min] of [
              ['--wv-text', '--wv-cell', 4.5],
              ['--wv-text-2', '--wv-cell', 4.5],
              ['--wv-gold', '--wv-panel', 3],
              ['--wv-gold-2', '--wv-panel', 3],
              ['--wv-teal', '--wv-panel', 3],
              ['--wv-green', '--wv-panel', 3],
              ...(e === L ? ['gray', 'green', 'blue', 'purple', 'orange'].map(q => [`--wv-q-${q}`, '--wv-cell', 4.5]) : []),
            ]) {
              const k = cr(val(e, `var(${f})`), val(e, `var(${g})`));
              if (k < min) low.push(`${t.id} ${f} ${k.toFixed(2)}`);
            }
        }
      return { leaks: Object.keys(leaks), noTheme, n, frames, low: [...new Set(low)], themes };
    },
    [sys, mode]
  );
  ok(`${nm}: все вкладки в теме листа`, !r.noTheme.length, r.noTheme);
  ok(`${nm}: раскраска приложения в лист не попадает (узлов ${r.n})`, r.n > 500 && !r.leaks.length, r.leaks.slice(0, 12));
  if (r.themes) {
    ok(`${nm}: рамки шапки и листа одного цвета, тем ${r.themes}`, r.themes > 30 && !r.frames.length, r.frames.slice(0, 6));
    ok(`${nm}: подписи и числа читаются во всех темах`, !r.low.length, r.low);
  }
}
(async () => {
  const b = await chromium.launch();
  await Promise.all([run(b, 'gurps4', 'dark'), run(b, 'gurps4', 'light'), run(b, 'dnd2024', 'dark'), run(b, 'pf2e', 'light')]);
  await b.close();
  console.log(bad ? `thm1: ошибок ${bad}` : 'thm1: ALL OK');
  process.exit(bad ? 1 : 0);
})();
