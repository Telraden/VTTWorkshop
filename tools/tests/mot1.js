// Движущиеся плитки (table-motion.js; решение автора 26.12.2026 по Tile Scroll): покрытия, вращение, выключатель, остановка кадров.
// Запуск: сервер на 8765, node tools/tests/mot1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 400)));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  let r = await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    await go('table');
    await Z(1200);
    window.TS = (await import('./table-state.js')).TS;
    window.T = VTT.Table.kit;
    const g = TS.sc.grid.size,
      box = (id, x, y, o) => ({ id, type: 'rect', color: '#9fd4ff', width: 1, pts: [[g * x, g * y], [g * (x + 4), g * (y + 3)]], ...o }); // prettier-ignore
    TS.sc.drawings = [box('w', 1, 1, { pat: 'mv-water' }), box('c', 6, 1, { pat: 'mv-cloud', mvd: '90', mvs: '1' }), box('l', 11, 1, { pat: 'mv-lava' }), box('s', 1, 5, { pat: 'stone' })]; // prettier-ignore
    TS.sc.tokens = [{ id: 'gear', name: 'Ш', size: 2, x: g * 6, y: g * 5, spin: '30', vision: {}, light: {} }];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const q = c.getContext('2d');
    q.fillStyle = '#c80';
    q.fillRect(0, 0, 64, 20);
    q.fillStyle = '#048';
    q.fillRect(0, 20, 64, 44);
    TS.sc.tokens[0].img = c.toDataURL();
    T.save();
    T.fit();
    // сколько кадров стола за полсекунды
    window.frames = async () => {
      let k = 0;
      const was = T.motion.next;
      T.motion.next = R => (k++, was(R));
      T.draw();
      await Z(600);
      T.motion.next = was;
      return k;
    };
    window.px = (x, y) => {
      const d = devicePixelRatio,
        X = (x * TS.view.s + TS.view.x) * d,
        Y = (y * TS.view.s + TS.view.y) * d;
      return [...TS.cv.getContext('2d').getImageData(X, Y, 40, 30).data].join();
    };
    await Z(500);
    const snap = () => [1.5, 6.5, 11.5].map(x => px(x * g, 2 * g)).concat(px(1.5 * g, 6 * g), px(6.7 * g, 5.7 * g)),
      a = snap();
    await Z(400);
    const z = snap();
    return { moved: a.map((x, i) => x !== z[i]), k: await frames() };
  });
  ok('вода, облака, лава и шестерня движутся, камень стоит', r.moved.join() === 'true,true,true,false,true', r.moved);
  ok('кадров не больше 25 в секунду', r.k > 5 && r.k <= 18, r.k);
  if (SH) await p.screenshot({ path: SH + '/mot.png' });
  r = await ev(async () => {
    VTT.Qol.set('tileMove', false);
    const off = await frames();
    VTT.Qol.set('tileMove', true);
    const D = TS.sc.drawings;
    TS.sc.drawings = [D[3]];
    TS.sc.tokens[0].spin = '';
    await Z(100);
    const still = await frames();
    TS.sc.drawings = D;
    TS.view.x = -99999;
    await Z(100);
    const away = await frames();
    T.fit();
    return { off, still, away };
  });
  ok('выключено, нечего двигать или за краем экрана — кадров нет', r.off <= 2 && r.still <= 2 && r.away <= 2, r);
  r = await ev(async () => {
    TS.sel = null;
    TS.selDraw = TS.sc.drawings[3];
    TS.tool = 'draw';
    T.panel();
    await Z(300);
    const s = document.querySelector('[data-td="mvs"]');
    if (!s) return { no: document.querySelector('.tb-side') && document.querySelector('.tb-side').innerText.slice(0, 200) };
    s.value = '1';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await Z(100);
    const v = TS.sc.drawings[3].mvs;
    TS.selDraw = null;
    TS.tool = 'select';
    TS.sel = TS.sc.tokens[0];
    T.tokCfg.open(TS.sel);
    await Z(400);
    const i = document.querySelector('[data-tt="spin"]');
    if (!i) return { v, noSpin: 1 };
    i.value = '-12';
    i.dispatchEvent(new Event('change', { bubbles: true }));
    await Z(100);
    return { v, spin: TS.sc.tokens[0].spin };
  });
  ok('скорость у рисунка и вращение у токена меняются полями', r.v === '1' && String(r.spin) === '-12', r);
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
