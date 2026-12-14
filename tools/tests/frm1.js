// Рамки нового вида (14.12.2026, замечание автора: «старые рисованные рамки убрать, у нас новый стиль»).
// Проверки:
//  1) в стилях, скриптах и страницах нет ссылок на картинки app/assets/ui/hq, которых нет на диске (и на удаленные);
//  2) в новом виде (Кованый, Строгий, Мягкий; темная и светлая) у полки быстрых действий на столе и у окна
//     нет border-image и растровых рамок (.webp/.png в фоне), рамка — одна линия, без холодного свечения;
//     у «Кованого» с деталями — кованые уголки SVG; «Старый интерфейс» — прежняя рисованная рамка.
// Снимки (--shots): стол с полкой и окно в трех видах, темная и светлая, 1440 и 390 → notes/design-variants/impl/frames-*.png
// Запуск (нужен сервер на 8765): node tools/tests/frm1.js [--shots]
/* global VTT, uiLook */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'app');
const SHOTS = path.join(ROOT, 'notes', 'design-variants', 'impl');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
const LOOKS = ['forged', 'quiet', 'soft'];
// картинки, убранные из приложения вместе со старыми рамками (пока пусто: все нужны «Старому интерфейсу»)
const REMOVED = [];
const res = [],
  errs = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
};

// ---------- 1. ссылки на картинки ----------
const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) {
      if (!['vendor', 'node_modules', 'lib', 'systems'].includes(e.name)) walk(f, out);
    } else if (/\.(css|js|html)$/.test(e.name)) out.push(f);
  }
  return out;
};
const bad = [];
for (const f of walk(APP)) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/assets\/ui\/hq\/([\w.-]+\.(?:webp|png|jpg))/g)) {
    const file = path.join(APP, 'assets', 'ui', 'hq', m[1]);
    if (!fs.existsSync(file) || REMOVED.includes(m[1])) bad.push(path.relative(ROOT, f) + ': ' + m[1]);
  }
}
ok('нет ссылок на отсутствующие картинки ui/hq', !bad.length, bad.join('; '));

// ---------- 2. полка и окно в новом виде ----------
const COLD = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/g;
const coldGlow = sh => [...String(sh).matchAll(COLD)].some(([, r, g, b]) => +b > +r + 40 && +g > +r + 20 && +b > 120); // голубое свечение
(async () => {
  const b = await chromium.launch();
  const open = async (W, theme, look, extra = {}) => {
    const q = await (await b.newContext({ viewport: { width: W, height: W < 800 ? 844 : 900 } })).newPage();
    q.on('pageerror', e => errs.push(e.message));
    await q.goto(URL);
    await q.evaluate(
      ([t, id, ex]) => {
        localStorage.clear();
        localStorage.setItem('vtt:appTheme', t);
        localStorage.setItem('vtt:look', id);
        localStorage.setItem('vtt:tourDone', '1');
        for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v);
      },
      [theme, look, extra]
    );
    await q.reload();
    await q.waitForTimeout(1300);
    await q.evaluate(async () => {
      document.querySelectorAll('.wn-pop,.tour,.whatsnew,[data-wnclose]').forEach(x => x.remove());
      VTT.Qol.set('tourDone', true);
      await VTT.Qol.run('sample');
      // сразу после образца стол не открывается (остается главная): сначала главная, потом стол
      VTT.go('home');
      await new Promise(r => setTimeout(r, 500));
      VTT.go('table');
    });
    await q.waitForTimeout(1300);
    await q.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.classList.remove('show')));
    return q;
  };
  // окно поверх стола: та же разметка, что у окон приложения (.mdl > .mdl-b > h2 и крестик)
  const modal = q =>
    q.evaluate(() => {
      const o = document.createElement('div');
      o.className = 'mdl frm1-mdl';
      o.innerHTML =
        '<div class="mdl-b" role="dialog"><button class="mdl-x" aria-label="Закрыть">×</button><h2>Проверка рамки окна</h2>' +
        '<p>Окно нового вида: одна линия, без рисованной рамки и плашки заголовка.</p><div class="row gap"><button class="btn">Отмена</button><button class="btn pri">Готово</button></div></div>';
      document.body.appendChild(o);
    });
  const look = q =>
    q.evaluate(() => {
      const st = s => (document.querySelector(s) ? getComputedStyle(document.querySelector(s)) : null);
      const h = st('.tb-hot'),
        m = st('.frm1-mdl .mdl-b'),
        t = st('.frm1-mdl .mdl-b > h2');
      return {
        cls: document.body.className,
        hot: h && { bi: h.borderImageSource, bg: h.backgroundImage, sh: h.boxShadow, bw: h.borderTopWidth, bc: h.borderTopColor },
        mdl: m && { bi: m.borderImageSource, bg: m.backgroundImage, sh: m.boxShadow, bw: m.borderTopWidth },
        h2: t && { bi: t.borderImageSource, bg: t.backgroundImage },
      };
    });
  const raster = s => /\.(webp|png|jpe?g)/i.test(String(s));
  // старые рисованные детали (у окна «Кованого» с деталями остается фактура металла tex-metal — это фон, не рамка)
  const oldArt = s => /frame-(window|button)|title-bar|bg-app/.test(String(s));
  for (const theme of ['dark', 'light']) {
    for (const id of LOOKS) {
      const q = await open(1440, theme, id);
      await modal(q);
      const L = await look(q);
      const tag = `${id}, ${theme}`;
      ok(`полка есть на столе (${tag})`, !!L.hot, L.cls);
      if (L.hot) {
        ok(`полка без border-image (${tag})`, L.hot.bi === 'none', L.hot.bi);
        ok(`полка без растровой рамки и фактуры (${tag})`, !raster(L.hot.bg), L.hot.bg.slice(0, 120));
        ok(`полка: одна видимая линия (${tag})`, parseFloat(L.hot.bw) > 0 && parseFloat(L.hot.bw) <= 1.5, L.hot.bw);
        ok(`полка без голубого свечения (${tag})`, !coldGlow(L.hot.sh), L.hot.sh);
        ok(
          `полка: кованые уголки SVG только у «Кованого» с деталями (${tag})`,
          /svg/.test(L.hot.bg) === (id === 'forged'),
          L.hot.bg.slice(0, 80)
        );
      }
      ok(`окно без border-image (${tag})`, L.mdl && L.mdl.bi === 'none', L.mdl && L.mdl.bi);
      ok(`окно без рисованной рамки (${tag})`, L.mdl && !oldArt(L.mdl.bg), L.mdl && L.mdl.bg.slice(0, 120));
      ok(`окно без голубого свечения (${tag})`, L.mdl && !coldGlow(L.mdl.sh), L.mdl && L.mdl.sh);
      ok(`заголовок окна без плашки (${tag})`, L.h2 && L.h2.bi === 'none' && !oldArt(L.h2.bg), JSON.stringify(L.h2));
      await q.context().close();
    }
  }
  // «Кованый» без деталей — просто линия, без уголков
  {
    const q = await open(1440, 'dark', 'forged', { 'vtt:lookDeco': '0' });
    const L = await look(q);
    ok('«Кованый» без деталей: полка без уголков', L.hot && !/svg|url\(/.test(L.hot.bg), L.hot && L.hot.bg.slice(0, 80));
    await q.context().close();
  }
  // «Старый интерфейс» — прежняя рисованная рамка полки (картинка остается только для него)
  {
    const q = await open(1440, 'dark', 'forged');
    await q.evaluate(() => {
      VTT.Qol.set('oldUi', true);
      VTT.go('table');
    });
    await q.waitForTimeout(900);
    const L = await look(q);
    ok('«Старый интерфейс»: класс old-ui', /\bold-ui\b/.test(L.cls), L.cls);
    ok('«Старый интерфейс»: прежняя рамка полки', L.hot && /frame-button\.webp/.test(L.hot.bi), L.hot && L.hot.bi);
    await q.context().close();
  }

  if (process.argv.includes('--shots')) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const W of [1440, 390]) {
      for (const theme of ['dark', 'light']) {
        for (const id of LOOKS) {
          const q = await open(W, theme, id);
          const name = k => path.join(SHOTS, `frames-${k}-${id}-${theme}-${W}.png`);
          const hot = await q.$('.tb-hot');
          if (hot && (await hot.isVisible())) {
            const bb = await hot.boundingBox();
            await q.screenshot({
              path: name('hot'),
              clip: {
                x: Math.max(0, bb.x - 24),
                y: Math.max(0, bb.y - 24),
                width: Math.min(W - Math.max(0, bb.x - 24), bb.width + 48),
                height: bb.height + 48,
              },
            });
          }
          await q.screenshot({ path: name('table') });
          await modal(q);
          await q.waitForTimeout(200);
          await q.screenshot({ path: name('window') });
          await q.context().close();
        }
      }
    }
    console.log('снимки:', SHOTS);
  }
  await b.close();
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
