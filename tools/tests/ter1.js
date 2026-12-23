// Рельеф сцены (terrain.js, terrain-table.js): выключен по умолчанию, сетка высот, земля под токеном,
// холм закрывает обзор и свет, токен за холмом виден по макушке, стены от земли, кисть, Ctrl+Z, укрытие в атаке.
// Запуск (нужен сервер на 8765): node tools/tests/ter1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(8000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1400);
  try {
    // сцена 20 × 10 клеток по 70 px (1,5 м), зрение токенов, свет общий
    const r0 = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      sc.grid.size = 70;
      sc.grid.unit = 1.5;
      sc.grid.unitName = 'м';
      sc.w = 1400;
      sc.h = 700;
      sc.walls = [];
      sc.lights = [];
      sc.fog = true;
      sc.fogMan = false;
      sc.darkness = 0;
      sc.tokens = [
        { id: 'a', name: 'Глаз', x: 70, y: 315, size: 1, pc: true },
        { id: 'b', name: 'Враг', x: 1190, y: 315, size: 1 },
      ];
      D.ts.dirtyVis = true;
      D.draw();
      return { on: !!(sc.ter && sc.ter.on), g: D.ground(sc.tokens[0]), seen: D.seesTok(sc.tokens[1]) };
    });
    ok('по умолчанию рельефа нет', !r0.on && r0.g === 0 && r0.seen === null, JSON.stringify(r0));
    // включить флажком в настройках сцены
    const r1 = await p.evaluate(async () => {
      const D = VTT.Table._dbg(),
        sc = D.sc,
        Ter = VTT.G$ ? VTT.G$.Terrain : null;
      const TT = (await import('./terrain-table.js')).TerrainTable,
        T = (await import('./terrain.js')).Terrain;
      await TT.enable(sc, VTT.Table.kit);
      const g = T.grid(sc);
      return { on: T.on(sc), w: g.w, h: g.h, s: g.s, flat: g.flat };
    });
    ok('включение: ровная сетка через полклетки', r1.on && r1.s === 35 && r1.w === 41 && r1.h === 21 && r1.flat, JSON.stringify(r1));
    // хребет 6 м посередине (x = 630…770)
    const r2 = await p.evaluate(async () => {
      const D = VTT.Table._dbg(),
        sc = D.sc,
        T = (await import('./terrain.js')).Terrain;
      T.put(
        sc,
        T.fromFn(sc, x => (x >= 630 && x <= 770 ? 6 : 0))
      );
      D.ts.dirtyVis = true;
      D.draw();
      await new Promise(r => setTimeout(r, 300));
      D.draw();
      const [a, e] = sc.tokens;
      const s1 = D.seesTok(e),
        wait = () => new Promise(r => setTimeout(r, 150)),
        redo = async () => {
          D.ts.dirtyVis = true;
          D.draw();
          await wait();
        };
      // враг поднимается на 12 м (летит): макушка выше линии через гребень
      e.elev = 12;
      await redo();
      const s2 = D.seesTok(e);
      delete e.elev;
      // глаз на хребте: видит все
      a.x = 665;
      await redo();
      const s3 = D.seesTok(e),
        g3 = D.ground(a),
        eye = D.eyes(a);
      a.x = 70;
      await redo();
      return { s1, s2, s3, g3, eye };
    });
    ok('холм закрывает токен за собой', r2.s1 === false, JSON.stringify(r2));
    ok('летящий над холмом виден', r2.s2 === true);
    ok('с вершины видно, глаза = земля + рост', r2.s3 === true && r2.g3 === 6 && Math.abs(r2.eye - 7.5) < 0.01);
    // туман: земля за хребтом закрыта, перед ним открыта
    const r3 = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        ts = D.ts,
        A = ts.visC.getContext('2d').getImageData(0, 0, ts.visC.width, ts.visC.height),
        at = (x, y) => A.data[(Math.floor(y * ts.FK) * A.width + Math.floor(x * ts.FK)) * 4 + 3];
      return { near: at(400, 350), far: at(1100, 350) };
    });
    ok('туман: перед холмом видно, за ним нет', r3.near > 200 && r3.far < 40, JSON.stringify(r3));
    // стена 1 м на хребте: отсчет от земли (верх 7 м) — глаза 7,5 м на соседнем холме выше нее
    const r4 = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      sc.walls = [{ x1: 700, y1: 0, x2: 700, y2: 700, b: 0, t: 1 }];
      const at7 = D.blockers(7.5).length,
        at65 = D.blockers(6.5).length;
      sc.walls = [];
      return { at7, at65 };
    });
    ok('стена на хребте — от земли', r4.at7 === 0 && r4.at65 === 1, JSON.stringify(r4));
    // свет: факел за хребтом не освещает точку перед ним; ночь
    const r5 = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      sc.darkness = 1;
      sc.globalLight = false;
      sc.lights = [{ id: 'l1', x: 1000, y: 350, bright: 6, dim: 9 }];
      const far = D.lightLvl(1100, 350).level,
        near = D.lightLvl(400, 350).level;
      sc.lights = [];
      sc.darkness = 0;
      delete sc.globalLight;
      return { far, near };
    });
    ok('свет не переходит через хребет', r5.far === 'bright' && r5.near === 'dark', JSON.stringify(r5));
    // кисть: поднять на 1,5 м, Ctrl+Z
    const r6 = await p.evaluate(async () => {
      const D = VTT.Table._dbg(),
        sc = D.sc,
        T = (await import('./terrain.js')).Terrain,
        K = VTT.Table.kit;
      K.save(true);
      await new Promise(r => setTimeout(r, 50));
      K.setTool('ter');
      const bar = !!document.querySelector('.tb-sub [data-tsel="termode"]');
      const d = K.ter.down(210, 350, {});
      K.ter.move(d, 280, 350);
      K.ter.up(d);
      const h1 = T.at(sc, 245, 350);
      await new Promise(r => setTimeout(r, 900));
      return { bar, h1 };
    });
    ok('кисть «Поднять» на шаг', r6.bar && Math.abs(r6.h1 - 1.5) < 0.05, JSON.stringify(r6));
    await p.evaluate(() => VTT.Table.kit.setTool('select'));
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(400);
    const h2 = await p.evaluate(async () => (await import('./terrain.js')).Terrain.at(VTT.Table._dbg().sc, 245, 350));
    ok('Ctrl+Z отменяет мазок', Math.abs(h2) < 0.05, String(h2));
    // 3D на столе: рельеф сцены в настоящем масштабе
    await p.evaluate(async () => (await import('./map-3d-table.js')).Map3DTable.mount());
    await p.waitForTimeout(300);
    ok('на столе кнопка «3D»', !!(await p.$('.tb-3d [data-m3d]')));
    await p.click('.tb-3d [data-m3d]');
    await p.waitForSelector('.m3d-cv', { timeout: 15000 }).catch(() => null);
    await p.waitForTimeout(700);
    const d3 = await p.evaluate(async () => {
      const st = (await import('./map-3d-table.js')).Map3DTable._st(),
        sc = VTT.Table._dbg().sc;
      return st ? { hi: (st.S.G.hi / sc.grid.size) * sc.grid.unit } : null;
    });
    ok('3D: высоты из рельефа сцены (хребет 6 м)', d3 && Math.abs(d3.hi - 6) < 0.1, JSON.stringify(d3));
    await p.click('.tb-3d [data-m3d]');
    await p.waitForTimeout(300);

    // ---------- Картограф: флажок «Рельеф у сцены», уровни выше и ниже нуля ----------
    p.on('dialog', d => d.accept());
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.evaluate(() => (VTT.askText = async () => 'Холм'));
    await p.click('[data-mmnew="battle"]');
    await p.waitForTimeout(1200);
    ok('в свойствах карты флажок «Рельеф у сцены» выключен', (await p.$eval('[data-mmm="ter3d"]', e => e.checked)) === false);
    const plain = await p.evaluate(async () => {
      const D = VTT.Maps._dbg(),
        M = D.M,
        L = M.layers[0];
      L.elev = L.elev || {};
      for (let i = 20; i < 28; i++) for (let j = 10; j < 18; j++) L.elev[i + ',' + j] = 2;
      for (let i = 4; i < 10; i++) for (let j = 4; j < 10; j++) L.elev[i + ',' + j] = -2;
      const sc = await VTT.Maps.sceneOf(M.id);
      return { ter: !!sc.ter };
    });
    ok('без флажка сцена плоская', !plain.ter, JSON.stringify(plain));
    await p.$eval('[data-mmm="ter3d"]', e => {
      e.checked = true;
      e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.waitForTimeout(300);
    const flag = await p.evaluate(() => !!VTT.Maps._dbg().M.ter3d);
    await p.click('[data-mmex="table"]');
    await p.waitForTimeout(3000);
    const mt = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const sc = TS.sc,
        T = (await import('./terrain.js')).Terrain,
        k = sc.mapK;
      return {
        on: T.on(sc),
        up: T.at(sc, 600 * k, 350 * k),
        pit: T.at(sc, 175 * k, 175 * k),
        flat: T.at(sc, 1300 * k, 900 * k),
      };
    });
    mt.flag = flag;
    ok('с флажком сцена с рельефом', mt.flag && mt.on, JSON.stringify(mt));
    ok(
      'уровень +2 — 3 м, −2 — минус 3 м, ровное — 0',
      Math.abs(mt.up - 3) < 0.15 && Math.abs(mt.pit + 3) < 0.15 && Math.abs(mt.flat) < 0.15
    );
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.evaluate(() => {
      const b = document.querySelector('[data-mmopen], .mm-list [data-mmo-open]');
      if (b) b.click();
    });
    await p.waitForTimeout(800);
    await p.click('[data-mmt="height"]').catch(() => null);
    await p.waitForTimeout(200);
    const opts = await p.evaluate(() => [...document.querySelectorAll('[data-mmo="elev"] option')].map(o => o.value).join(','));
    ok('уровни «Высоты» от −5 до +10', opts === '-5,-4,-3,-2,-1,1,2,3,4,5,6,7,8,9,10', opts);
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x.ok).length;
  console.log(bad ? `FAIL ${bad} из ${res.length}` : `ALL ${res.length} OK`);
  process.exit(bad ? 1 : 0);
})();
