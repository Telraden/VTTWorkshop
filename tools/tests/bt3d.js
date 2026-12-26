// 3D: постройка и показ (27.12.2026): крыши домов, «Беспорядок» генератора, кисть ассетов, живая вода, пролет камеры с подписями.
// map-3d-roof.js, map-3d-water.js, map-3d-fly.js, mapmaker-scatter.js, mapmaker-furnish.js. Нужен сервер на 8765.
// Снимки — tools/tests/out/bt3d-*.png
const { chromium } = require('playwright');
const path = require('path');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let n = 0,
  bad = 0;
const ok = (t, c, x = '') => {
  n++;
  if (!c) bad++;
  console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${c ? '' : ' ' + JSON.stringify(x)}`);
};
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const w of [1440, 390]) {
    const p = await b.newPage({ viewport: { width: w, height: w > 600 ? 900 : 800 } }),
      errs = [],
      shot = k => p.screenshot({ path: path.join(__dirname, 'out', `bt3d-${w}-${k}.png`) });
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
    p.on('dialog', d => d.accept());
    await p.goto(URL0);
    await p.waitForTimeout(1200);
    await p.evaluate(() => {
      document.querySelector('#wnCard')?.remove();
      localStorage.setItem('vtt:3d', '{"yaw":0.45,"pitch":0.75}');
      VTT.go('maps');
    });
    await p.waitForSelector('[data-mmnew="battle"]');
    await p.evaluate(() => (VTT.askText = async () => 'Хутор'));
    await p.evaluate(() => document.querySelector('[data-mmnew="battle"]').click());
    await p.waitForSelector('.mm-cv [data-m3d]');
    // ---------- беспорядок ----------
    let q = await p.evaluate(async () => {
      const { furnishLevel } = await import('./mapmaker-furnish.js'),
        { G$ } = await import('./reg.js'),
        D = VTT.Maps._dbg(),
        c = 50,
        floor = new Set();
      for (let i = 0; i < 20; i++) for (let j = 0; j < 16; j++) floor.add(i + ',' + j);
      const run = async mess => {
        let k = 0;
        return furnishLevel({
          rooms: [{ meta: { x: 0, y: 0, w: 10, h: 8 }, rect: [0, 0, 500, 400], purpose: 'tavern' }],
          doors: [{ x: 250, y: 0 }],
          cell: c,
          s: 25,
          floor,
          ox: 0,
          oy: 0,
          seed: 'q',
          level: '',
          ruin: 0,
          light: 'few',
          style: 'wood',
          mess,
          Props: G$.Props,
          HouseGen: G$.HouseGen,
          dims: async () => [72, 72],
          uid: () => 'i' + k++,
        });
      };
      const [a, a2, z, m] = [await run(0), await run(0), await run(1), await run(3)],
        mv = L => L.reduce((s, it, i) => s + Math.hypot(it.x - a[i].x, it.y - a[i].y) + Math.abs((it.rot || 0) - (a[i].rot || 0)) / 10, 0);
      return {
        n: [a.length, z.length, m.length],
        same: JSON.stringify(a) === JSON.stringify(a2),
        mv: [mv(z), mv(m)],
        lights: m.every((it, i) => !/^light-/.test(it.pid || '') || (it.x === a[i].x && it.rot === a[i].rot)),
        inn: m.every(it => it.x > 0 && it.y > 0 && it.x < 500 && it.y < 400),
        D: !!D,
      };
    });
    ok(
      `${w}: беспорядок: те же вещи, чем сильнее, тем дальше сдвинуты`,
      q.n[0] > 3 && q.n[0] === q.n[2] && q.same && q.mv[0] > 0 && q.mv[1] > q.mv[0],
      q
    );
    ok(`${w}: беспорядок: свет на месте, ничего не ушло за стены`, q.lights && q.inn, q);
    // ---------- вода, дома, кисть ----------
    await p.evaluate(() => {
      const D = VTT.Maps._dbg(),
        M = D.M,
        L = M.layers[0],
        c = M.cell,
        S = a => a.map(z => z.map(v => v * c)),
        W = (id, a) => L.items.push({ id, t: 'line', kind: 'wall', smooth: false, pts: S(a) });
      M.bg = '#5c7a3a';
      L.items.push({ id: 'lake', t: 'area', kind: 'water', smooth: true, pts: S([[3, 14], [9, 13], [12, 16], [8, 19], [3, 18]]) }); // prettier-ignore
      L.items.push({ id: 'riv', t: 'line', kind: 'river', smooth: true, w: c * 1.4, pts: S([[29, 11], [22, 12], [16, 15], [11, 16]]) }); // prettier-ignore
      W('h1', [[4, 3], [12, 3], [12, 7], [9, 7], [9, 11], [4, 11], [4, 3]]); // prettier-ignore
      W('h2', [[16, 3], [22, 3], [22, 7], [16, 7], [16, 3]]); // prettier-ignore
      D.paintNow();
      document.querySelector('[data-mmfit]').click();
    });
    const hasSide = await p.evaluate(() => !!document.querySelector('[data-mmm="roof3"]'));
    ok(`${w}: выбор крыш в свойствах карты`, hasSide);
    await p.evaluate(() => {
      const s = document.querySelector('[data-mmm="roof3"]');
      s.value = 'tile';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok(`${w}: крыши записаны в карту`, (await p.evaluate(() => VTT.Maps._dbg().M.roof3)) === 'tile');
    // кисть: инструмент ассетов, две картинки
    q = await p.evaluate(async () => {
      const D = VTT.Maps._dbg(),
        set = (s, v) => {
          const e = document.querySelector(s);
          if (e.type === 'checkbox') e.checked = v;
          else e.value = v;
          e.dispatchEvent(new Event('change', { bubbles: true }));
        },
        one = document.querySelectorAll('[data-mmasset]');
      one[0].click();
      await new Promise(r => setTimeout(r, 200));
      set('[data-mmo="abrush"]', true);
      await new Promise(r => setTimeout(r, 200));
      document.querySelectorAll('[data-mmasset]')[1].click();
      await new Promise(r => setTimeout(r, 200));
      set('[data-mmo="brush"]', 5);
      return [document.querySelectorAll('.mm-assets .on').length, D.M.layers.flatMap(L => L.items).length];
    });
    ok(`${w}: в кисти две картинки`, q[0] === 2, q);
    const box = await p.locator('.mm-svg').boundingBox(),
      X0 = box.x + box.width * 0.62,
      Y0 = box.y + box.height * 0.62;
    const drag = async alt => {
      if (alt) await p.keyboard.down('Alt');
      await p.mouse.move(X0, Y0);
      await p.mouse.down();
      await p.mouse.move(X0 + 60, Y0 + 10, { steps: 6 });
      await p.mouse.up();
      if (alt) await p.keyboard.up('Alt');
      await p.waitForTimeout(200);
      return p.evaluate(() => {
        const L = VTT.Maps._dbg()
          .M.layers.flatMap(z => z.items)
          .filter(it => it.t === 'asset');
        let near = 1e9;
        L.forEach((a, i) =>
          L.slice(i + 1).forEach(z => (near = Math.min(near, Math.hypot(a.x - z.x, a.y - z.y) / ((a.size + z.size) / 2))))
        );
        return { n: L.length, src: new Set(L.map(z => z.src)).size, near, rot: L.some(z => z.rot) };
      });
    };
    q = await drag();
    ok(`${w}: кисть рассыпала обе картинки, они не стоят друг на друге`, q.n > 4 && q.src === 2 && q.near > 0.6 && q.rot, q);
    const was = q.n;
    q = await drag(true);
    ok(`${w}: с Alt кисть убирает`, q.n < was / 2, [was, q.n]);
    // ---------- Картограф в 3D ----------
    await p.click('.mm-cv [data-m3d]');
    await p.waitForTimeout(2500);
    q = await p.evaluate(() => {
      const s = VTT.Maps._dbg().m3d();
      return s && s._st() ? { r: s._st().R.state(), w: s._st().H2O.on() } : null;
    });
    ok(`${w}: в Картографе два дома с крышами и вода`, !q || (q.r.length === 2 && q.r.every(Boolean) && q.w), q);
    await shot('map');
    // ---------- стол ----------
    await p.evaluate(() => document.querySelector('[data-mmex="table"]').click());
    await p.waitForSelector('.tb-c .tb-3d [data-m3d]', { timeout: 20000 });
    await p.waitForTimeout(800);
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js'),
        { Map3DTable } = await import('./map-3d-table.js'),
        c = TS.sc.grid.size;
      Object.assign(window, { __TS: TS, __M: Map3DTable });
      const T = (id, x, y) => ({ id, name: id, x: c * x, y: c * y, size: 1, side: 'ally', fig: 'warrior' });
      TS.sc.tokens.push(T('in', 6, 8), T('out', 14, 9));
      TS.sc.fog = false;
      VTT.Table.kit.draw();
    });
    await p.click('.tb-3d [data-m3d]');
    await p.waitForFunction(() => __M._st() && __M._st().H2O && __M._st().H2O.on(), null, { timeout: 15000 });
    await p.waitForTimeout(1200);
    const roofs = async () => {
      await p.waitForTimeout(250);
      return p.evaluate(() => __M._st().R.state());
    };
    const pick = id => p.evaluate(i => ((__TS.sel = __TS.sc.tokens.find(t => t.id === i) || null), VTT.Table.kit.draw()), id);
    ok(`${w}: сцена получила крыши и воду`, (await p.evaluate(() => __TS.sc.roof3 + !!__TS.sc.wat)) === 'tiletrue');
    q = await roofs();
    ok(`${w}: на столе крыши на обоих домах`, JSON.stringify(q) === '[true,true]', q);
    await shot('table');
    await pick('in');
    q = await roofs();
    ok(`${w}: выбран токен в доме — его крыша снята, другая на месте`, q.filter(Boolean).length === 1, q);
    await pick('out');
    ok(`${w}: выбран токен снаружи — крыши на месте`, (await roofs()).every(Boolean));
    await p.click('[data-m3="walls"]');
    ok(`${w}: «Низкие стены» убирают крыши`, !(await roofs()).some(Boolean));
    await p.click('[data-m3="walls"]');
    ok(`${w}: и возвращают`, (await roofs()).every(Boolean));
    q = await p.evaluate(async () => {
      const S = __M._st().S,
        f = S.R.info.render.frame;
      await new Promise(r => setTimeout(r, 600));
      return [__M._st().H2O.run(), S.R.info.render.frame - f];
    });
    ok(`${w}: вода движется`, q[0] && q[1] > 3, q);
    // глазами игрока: дом, который никто не видел, крышей себя не выдает
    await pick('');
    await p.evaluate(() => {
      __TS.keep = __TS.sc.tokens;
      __TS.sc.tokens = [];
      __TS.sc.fog = true;
      __TS.preview = __TS.dirtyVis = true;
      VTT.Table.kit.draw();
    });
    await p.waitForTimeout(500);
    q = await roofs();
    ok(`${w}: игроку крыш неразведанных домов не видно`, !q.some(Boolean), q);
    await p.evaluate(() => {
      __TS.sc.tokens = __TS.keep;
      __TS.sc.fog = __TS.preview = false;
      __TS.dirtyVis = true;
      VTT.Table.kit.draw();
    });
    await p.waitForTimeout(500);
    ok(`${w}: туман снят — крыши снова есть`, (await roofs()).every(Boolean));
    // ---------- пролет ----------
    await p.click('[data-m3="fly"]');
    await p.click('[data-fly="add"]');
    await p.evaluate(() => {
      const V = __TS.view,
        c = __TS.sc.grid.size;
      V.s *= 2;
      V.x = __TS.cv.clientWidth / 2 - 8 * c * V.s;
      V.y = __TS.cv.clientHeight / 2 - 16 * c * V.s;
      __M._st().S.v.yaw = -2.9;
      VTT.Table.kit.draw();
    });
    await p.click('[data-fly="add"]');
    await p.fill('[data-fly="cap"][data-i="1"]', '<b>Озеро</b>');
    await p.fill('[data-fly="sec"][data-i="1"]', '1');
    await p.fill('[data-fly="sec"][data-i="0"]', '1');
    await p.locator('[data-fly="sec"][data-i="0"]').blur();
    q = await p.evaluate(() => __TS.sc.fly);
    ok(
      `${w}: два вида записаны с подписью и временем`,
      q.length === 2 && q[1].cap === '<b>Озеро</b>' && q[1].sec === 1 && q[1].w < q[0].w,
      q
    );
    await shot('fly-list');
    q = await p.evaluate(() => {
      const e = document.querySelector('.m3d-fly'),
        r = e.getBoundingClientRect();
      return [r.left >= 0 && r.right <= innerWidth, e.scrollWidth <= e.clientWidth + 1];
    });
    ok(`${w}: окно видов помещается на экране`, q[0] && q[1], q);
    const v0 = await p.evaluate(() => [__TS.view.x, __TS.view.y, __TS.view.s]);
    await p.click('[data-fly="all"]');
    ok(`${w}: показ уходит игрокам`, await p.evaluate(() => __TS.sc._fly && __TS.sc._fly.pts.length === 2));
    await p.waitForFunction(() => (document.querySelector('.m3d-cap') || {}).textContent === '<b>Озеро</b>', null, { timeout: 15000 });
    await p.waitForTimeout(700);
    await shot('fly');
    ok(`${w}: подпись — текстом, без разметки`, await p.evaluate(() => !document.querySelector('.m3d-cap b')));
    await p.waitForFunction(() => !__M.fly.on(), null, { timeout: 15000 });
    const v1 = await p.evaluate(() => [__TS.view.x, __TS.view.y, __TS.view.s, document.querySelector('.m3d-cap'), !!__TS.sc._fly]);
    ok(`${w}: после показа камера на прежнем месте, подписи нет`, v0.every((z, i) => Math.abs(z - v1[i]) < 2) && !v1[3] && !v1[4], [
      v0,
      v1,
    ]);
    await p.evaluate(() => __M.fly.play(__TS.sc.fly));
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(100);
    ok(`${w}: Esc прерывает показ`, !(await p.evaluate(() => __M.fly.on())));
    // игрок: показ, начатый при нем, идет; заготовленные виды к нему не уходят
    q = await p.evaluate(() => {
      __TS.player = true;
      __M.fly.recv();
      const a = __M.fly.on();
      __TS.sc._fly = { t: Date.now(), pts: __TS.sc.fly };
      __M.fly.recv();
      const z = __M.fly.on();
      __TS.player = false;
      __M.fly.stop();
      return [a, z];
    });
    ok(`${w}: у игрока показ начинается`, !q[0] && q[1], q);
    ok(`${w}: ошибок страницы нет`, !errs.length, errs.slice(0, 3));
    await p.close();
  }
  await b.close();
  const { forPlayers } = require('../../net-view.js');
  if (forPlayers) {
    const o = forPlayers({ scene: { tokens: [], fly: [{ cap: 'тайна' }], _fly: { t: 1, pts: [] } } });
    ok('заготовленные виды игрокам не уходят', !o.scene.fly && !!o.scene._fly);
  }
  console.log(`bt3d: ${n - bad} из ${n}${bad ? ' — ЕСТЬ ОШИБКИ' : ' OK'}`);
  process.exit(bad ? 1 : 0);
})();
