// 3D-стол, третья очередь (27.12.2026): двери на петлях, сдвигом, вверх и вниз, погода в объеме (map-3d-air.js), огонь
// светильников, «что ставит щелчок» у инструмента «Свет» (table-lamp.js), упавший лежит, невидимый прозрачен.
// Нужен сервер на 8765. Снимки — tools/tests/out/air1-*.png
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
      errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
    p.on('dialog', d => d.accept());
    await p.goto(URL0);
    await p.waitForTimeout(1200);
    await p.evaluate(() => {
      document.querySelector('#wnCard')?.remove();
      localStorage.setItem('vtt:3d', '{"low":false}');
      VTT.go('table');
    });
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js'),
        { Map3DTable } = await import('./map-3d-table.js'),
        { Doors } = await import('./table-doors.js'),
        { Conds } = await import('./conds.js'),
        K = VTT.Table.kit,
        a = TS.sc;
      Object.assign(window, { __TS: TS, __M: Map3DTable, __D: Doors, __C: Conds, __K: K });
      Object.assign(a, { w: 1400, h: 980, fog: false, walls: [], tokens: [], lights: [] });
      a.grid.size = 70;
      a.walls = ['', 'back', 'slide', 'up', 'down'].map((k, i) => {
        const d = { id: 'd' + i, door: true, x1: 280 + i * 140, y1: 420, x2: 350 + i * 140, y2: 420 };
        Doors.setMv(d, k);
        return d;
      });
      a.tokens = ['mage', 'orc'].map((f, i) => ({ id: f, name: f, fig: f, x: 420 + i * 210, y: 560, size: 1, side: 'ally' }));
      K.draw();
    });
    let q = await p.evaluate(() => __TS.sc.walls.map(d => [d.mv || '', d.swing || 0]));
    ok(`${w}: вид открывания записан`, JSON.stringify(q) === '[["",0],["",-1],["slide",0],["up",0],["down",0]]', q);
    await p.click('.tb-3d [data-m3d]');
    await p.waitForFunction(() => __M._st() && __M._st().A, null, { timeout: 15000 });
    await p.waitForTimeout(1500);
    const shut = await p.evaluate(() => __TS.sc.walls.map(d => __D.leaf(d).map(Math.round)));
    ok(
      `${w}: закрытая дверь стоит в проеме`,
      shut.every((l, i) => l[0] === 280 + i * 140 && l[2] === 350 + i * 140 && l[1] === 420 && l[3] === 420),
      shut
    );
    await p.evaluate(() => {
      __TS.sc.walls.forEach(d => (d.open = true));
      __TS.dirtyVis = true;
      __K.draw();
    });
    await p.waitForTimeout(120);
    const mid = await p.evaluate(() => __D.share(__TS.sc.walls[2]));
    ok(`${w}: дверь едет, а не прыгает`, mid > 0 && mid < 1, mid);
    await p.waitForTimeout(1000);
    q = await p.evaluate(() => __TS.sc.walls.map(d => __D.leaf(d).map(Math.round)));
    ok(`${w}: на петлях — в разные стороны, сдвиг — вдоль стены`, q[0][3] > 430 && q[1][3] < 410 && q[2][2] < 570 && q[2][3] === 420, q);
    // что построено: верх и низ каждой двери
    q = await p.evaluate(() => {
      const S = __M._st().S,
        o = [];
      S.scene.traverse(m => {
        const B = m.userData && m.userData.b;
        if (B) for (const z of B.L) if (z.w && z.w.door) o.push([z.w.id, Math.round(z.bot), Math.round(z.top)]);
      });
      return Object.fromEntries(o.map(([k, ...v]) => [k, v]));
    });
    ok(`${w}: решетка поднята, опущенная ушла в пол`, q.d3 && q.d3[0] > 70 && (!q.d4 || q.d4[1] < 40) && q.d0[0] < 1, q);
    // позы
    await p.evaluate(() => {
      const e = __C.eng(__TS.sc.csys),
        f = i => __TS.sc.tokens.find(t => t.id === i);
      __C.add(e, f('orc'), 'prone');
      __C.add(e, f('mage'), 'invisible');
      __K.draw();
    });
    await p.waitForTimeout(500);
    const pose = () =>
      p.evaluate(() => {
        const P = __M._st().P,
          o = P.at('orc').body,
          m = P.at('mage').body;
        return { x: o.rotation.x, op: m.material[0].opacity, stand: m.rotation.x, solid: o.material[0].opacity };
      });
    q = await pose();
    ok(`${w}: упавший лежит, невидимый прозрачен`, q.x < -1.5 && q.op < 0.4 && q.stand === 0 && q.solid === 1, q);
    await p.evaluate(() => {
      for (const t of __TS.sc.tokens) for (const k of ['prone', 'invisible']) __C.remove(t, k);
      __K.draw();
    });
    await p.waitForTimeout(400);
    q = await pose();
    ok(`${w}: состояния сняты — стоит и плотный`, q.x === 0 && q.op === 1, q);
    // свет одной кнопкой
    await p.evaluate(() => {
      __TS.tool = 'light';
      document.querySelector('.tb-sub').morphHTML = __K.subBar();
    });
    ok(`${w}: пять вариантов света`, (await p.locator('[data-tlamp]').count()) === 5);
    await p.evaluate(() => document.querySelector('[data-tlamp="light-campfire-small"]').click());
    ok(
      `${w}: выбранный отмечен`,
      await p.evaluate(() => document.querySelector('[data-tlamp="light-campfire-small"]').getAttribute('aria-pressed') === 'true')
    );
    await p.evaluate(() => {
      const V = __TS.view,
        cv = __TS.cv;
      V.x = cv.clientWidth * (innerWidth > 600 ? 0.5 : 0.75) - 700 * V.s;
      V.y = cv.clientHeight * 0.45 - 700 * V.s;
      __M._st().S.v.dirty = true;
      __K.draw();
    });
    await p.waitForTimeout(400);
    const at = await p.evaluate(() => {
      const r = __TS.cv.getBoundingClientRect(),
        z = __M._st().S.project(700, 700);
      return [z[0] + r.left, z[1] + r.top];
    });
    await p.mouse.click(...at);
    await p.waitForTimeout(1500);
    q = await p.evaluate(() => {
      const t = __TS.sc.tokens.find(z => z.prop);
      return {
        id: t && t.prop.id,
        x: t && t.x + 35,
        y: t && t.y + 35,
        L: __TS.sc.lights.map(l => [l.prop === (t && t.id), l.anim]),
        f: __M._st().A.state().fires,
      };
    });
    ok(
      `${w}: щелчок поставил костер со светом и огнем`,
      q.id === 'light-campfire-small' &&
        Math.abs(q.x - 700) < 5 &&
        Math.abs(q.y - 700) < 5 &&
        JSON.stringify(q.L) === '[[true,"flicker"]]' &&
        q.f === 1,
      q
    );
    // погода
    for (const k of ['rain', 'storm', 'hail', 'snow', 'blizzard', 'ash', 'dust', 'wind', 'sparks', 'flies', 'fog']) {
      await p.evaluate(z => ((__TS.sc.weather = { kind: z, n: 0.6, wind: 0.2 }), __K.draw()), k);
      await p.waitForTimeout(150);
      const z = await p.evaluate(() => [__M._st().A.state(), __M._st().S.R.getContext().getError()]);
      ok(`${w}: погода «${k}» в объеме`, z[0].kind === k && z[0].run && !z[1], z);
      if (k === 'rain' || k === 'fog') await p.screenshot({ path: path.join(__dirname, 'out', `air1-${w}-${k}.png`) });
    }
    // стол из-за погоды заново не рисуется
    q = await p.evaluate(async () => {
      __TS.sc.lights = [];
      __TS.sc.tokens = __TS.sc.tokens.filter(t => !t.prop);
      __K.draw();
      await new Promise(r => setTimeout(r, 300));
      const S = __M._st().S,
        m = S.marked;
      let full = 0;
      S.marked = () => (full++, m());
      const f0 = S.R.info.render.frame;
      await new Promise(r => setTimeout(r, 700));
      S.marked = m;
      return [full, S.R.info.render.frame - f0];
    });
    ok(`${w}: погода идет, а сцена заново не рисуется`, q[0] === 0 && q[1] > 5, q);
    await p.evaluate(() => (delete __TS.sc.weather, __K.draw()));
    await p.waitForTimeout(300);
    q = await p.evaluate(() => __M._st().A.state());
    ok(`${w}: погода снята — кадры остановились`, !q.kind && !q.fires && !q.run, q);
    ok(`${w}: ошибок страницы нет`, !errs.length, errs.slice(0, 3));
    await p.close();
  }
  await b.close();
  console.log(`air1: ${n - bad} из ${n}${bad ? ' — ЕСТЬ ОШИБКИ' : ' OK'}`);
  process.exit(bad ? 1 : 0);
})();
