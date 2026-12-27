// Стол при сильном отдалении (замечание автора 27.12.2026: «если далеко карту отзумить она лагает»): сцена 8000 × 5333, гексы
// 70 px, большая картинка карты. Настоящее окно приложения с видеокартой, сервер не нужен. Время кадра — между
// requestAnimationFrame, пока карта двигается и меняет масштаб. Запуск: node tools/tests/zoom1.js [папка сборки]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch.js');
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2])),
    errs = [];
  let bad = 0;
  const ok = (name, c, x = '') => {
    if (!c) bad++;
    console.log(c ? 'OK  ' : 'FAIL', name, x);
  };
  const w = await app.firstWindow();
  w.on('pageerror', e => errs.push(e.message));
  await w.waitForSelector('.home', { timeout: 30000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1600, 1000));
  await w.evaluate(async () => {
    VTT.go('table');
    await new Promise(r => setTimeout(r, 2000));
    // картинка карты как у настоящей: крупная и с мелкими деталями
    const c = document.createElement('canvas');
    c.width = 8000;
    c.height = 5333;
    const x = c.getContext('2d');
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = `hsl(${(i * 37) % 360} 30% ${20 + (i % 30)}%)`;
      x.fillRect((i * 811) % 8000, (i * 577) % 5333, 90, 90);
    }
    const b = await new Promise(r => c.toBlob(r, 'image/webp', 0.8));
    window.__map = URL.createObjectURL(b);
  });
  const run = o =>
    w.evaluate(async o => {
      const { ts } = VTT.Table.now(),
        sc = ts.sc,
        T = VTT.Table.kit;
      Object.assign(sc, { w: 8000, h: 5333, fog: !!o.fog, globalLight: true, map: o.map ? window.__map : '' });
      sc.grid = { ...sc.grid, type: o.grid, size: 70, alpha: 0.18 };
      sc.tokens = Array.from({ length: o.tok || 0 }, (_, i) => ({ id: 'z' + i, name: 'Т' + i, x: 70 * (3 + (i % 20) * 4), y: 70 * (3 + Math.floor(i / 20) * 4), size: 1, hp: { v: 5, max: 9 } })); // prettier-ignore
      ts.dirtyVis = true;
      T.fit();
      for (let i = 0; i < 40 && o.map && !(ts.imgs[window.__map] || {}).complete; i++) await new Promise(r => setTimeout(r, 100));
      T.draw();
      await new Promise(r => setTimeout(r, 1200));
      const s0 = o.near ? 1 : ts.view.s,
        x0 = ts.view.x,
        y0 = ts.view.y,
        N = 90,
        G = [];
      let js = 0,
        t0 = await new Promise(requestAnimationFrame);
      for (let i = 0; i < N; i++) {
        const k = s0 * (1 + 0.25 * Math.sin(i / 6));
        Object.assign(ts.view, { s: k, x: x0 + i, y: y0 + (i % 7) });
        const a = performance.now();
        VTT.Table._dbg().drawNow();
        js += performance.now() - a;
        const t = await new Promise(requestAnimationFrame);
        G.push(t - t0);
        t0 = t;
      }
      G.sort((a, b) => a - b);
      return { s: +s0.toFixed(3), js: +(js / N).toFixed(1), mid: +G[N / 2].toFixed(1), p90: +G[Math.floor(N * 0.9)].toFixed(1) };
    }, o);
  const J = JSON.stringify;
  for (const [n, o] of [
    ['пусто', { grid: 'none' }],
    ['сетка квадраты', { grid: 'square' }],
    ['сетка гексы', { grid: 'hex' }],
    ['картинка', { grid: 'none', map: 1 }],
    ['токены 60', { grid: 'none', tok: 60 }],
    ['туман', { grid: 'none', fog: 1, tok: 4 }],
    ['гексы и картинка', { grid: 'hex', map: 1, tok: 10 }],
    ['то же вблизи', { grid: 'hex', map: 1, tok: 10, near: 1 }],
  ]) {
    const r = await run(o);
    ok(`${n}: кадр не дольше 34 мс`, r.p90 <= 34, J(r));
  }
  ok('ошибок страницы нет', !errs.length, errs.join('; '));
  await app.close();
  console.log(bad ? `zoom1: ошибок ${bad}` : 'zoom1: ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => (console.error(e), process.exit(1)));
