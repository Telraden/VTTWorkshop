// 3D-вид карты (map-3d.js, map-3d-height.js, map-3d-table.js), 1440 и 390: рельеф из областей Картографа (горы выше суши,
// вода ниже), окно 3D из Картографа и со стола, наклон, поворот, масштаб кнопками и клавишами, Esc и «Обычный вид»
// возвращают обычный вид, кнопка «3D» на столе не открывает окно сама. Игроку: скрытый токен и токен в тумане не попадают
// в метки, туман ложится на картинку, маршрут партии — только пока партия в пути.
// Снимки — tools/tests/out/m3d1-*.png. Запуск (нужен сервер на 8765): node tools/tests/m3d1.js
const { chromium } = require('playwright');
const O = __dirname + '/out/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 800],
  ]) {
    const errs = [],
      tag = String(w),
      p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
    p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    // ---------- карта мира: остров суши, на нем горы и озеро ----------
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.evaluate(() => (VTT.askText = async () => 'Остров'));
    await p.click('[data-mmnew="world"]');
    await p.waitForTimeout(1200);
    const H = await p.evaluate(async () => {
      const { Parts } = await import('./util.js');
      const { heightOf, heightArr } = await import('./map-3d-height.js');
      const D = VTT.Maps._dbg(),
        M = D.M,
        L = M.layers[0];
      const box = (kind, x, y, w2, h2) =>
        L.items.push({
          id: 'm3' + kind + Math.random().toString(36).slice(2),
          t: 'area',
          kind,
          smooth: false,
          pts: [
            [x, y],
            [x + w2, y],
            [x + w2, y + h2],
            [x, y + h2],
          ],
        });
      box('land', 400, 300, 2400, 1400);
      box('mountains', 700, 500, 900, 700);
      box('water', 2000, 900, 500, 400);
      await Parts.save('maps', 'maps', D.store);
      const hg = heightOf(M, VTT.Maps.areaD),
        a = heightArr(hg),
        at = (x, y) => a[Math.round((y / M.h) * (hg.h - 1)) * hg.w + Math.round((x / M.w) * (hg.w - 1))];
      return {
        w: hg.w,
        h: hg.h,
        kb: hg.d.length / 1024,
        sea: at(150, 150),
        land: at(1900, 1500),
        mnt: at(1150, 850),
        lake: at(2250, 1100),
      };
    });
    ok(`${tag}: сетка высот не больше 192 по длинной стороне и меньше 60 КБ`, H.w <= 192 && H.h <= 192 && H.kb < 60, JSON.stringify(H));
    ok(`${tag}: горы выше суши, суша выше озера и моря`, H.mnt > H.land && H.land > H.lake && H.land > H.sea, JSON.stringify(H));
    // ---------- 3D из Картографа ----------
    ok(`${tag}: у Картографа кнопка «3D»`, !!(await p.$('[data-mmex="3d"]')));
    await p.click('[data-mmex="3d"]');
    await p.waitForSelector('.m3d-cv', { timeout: 15000 }).catch(() => null);
    await p.waitForTimeout(800);
    const gl = await p.evaluate(() => {
      const c = VTT.Map3D._cur();
      if (!c || !c.dbg) return null;
      const cv = document.querySelector('.m3d-cv');
      return { relief: !!c.dbg.hs, w: cv.clientWidth, h: cv.clientHeight, dlg: document.querySelector('.m3d').getAttribute('role') };
    });
    ok(`${tag}: окно 3D открылось с рельефом`, gl && gl.relief && gl.w > 200 && gl.h > 150, JSON.stringify(gl));
    ok(`${tag}: окно 3D — диалог`, gl && gl.dlg === 'dialog');
    // картинка не пустая: разные цвета в кадре
    const px = await p.evaluate(() => {
      const c = VTT.Map3D._cur().dbg;
      c.R.render(c.scene, c.cam);
      const g = c.R.getContext(),
        n = new Uint8Array(4 * 64),
        set = new Set();
      for (let i = 0; i < 8; i++) {
        g.readPixels(
          Math.round((g.drawingBufferWidth * (i + 0.5)) / 8),
          Math.round(g.drawingBufferHeight / 2),
          1,
          1,
          g.RGBA,
          g.UNSIGNED_BYTE,
          n
        );
        set.add(n.slice(0, 3).join(','));
      }
      return set.size;
    });
    ok(`${tag}: в 3D-кадре есть картинка (разные цвета)`, px >= 3, 'цветов ' + px);
    const v0 = await p.evaluate(() => ({ ...VTT.Map3D._cur().dbg.v }));
    await p.click('[data-m3="down"]');
    await p.click('[data-m3="left"]');
    await p.click('[data-m3="in"]');
    const v1 = await p.evaluate(() => ({ ...VTT.Map3D._cur().dbg.v }));
    ok(`${tag}: кнопки наклоняют, поворачивают и приближают`, v1.pitch < v0.pitch && v1.yaw > v0.yaw && v1.dist < v0.dist);
    await p.focus('.m3d-c');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('-');
    const v2 = await p.evaluate(() => ({ ...VTT.Map3D._cur().dbg.v }));
    ok(`${tag}: стрелки и «−» работают с клавиатуры`, v2.yaw < v1.yaw && v2.dist > v1.dist);
    // мышь: перетаскивание поворачивает
    const cb = await p.$eval('.m3d-cv', x => x.getBoundingClientRect().toJSON());
    await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await p.mouse.down();
    await p.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 20, { steps: 4 });
    await p.mouse.up();
    const v3 = await p.evaluate(() => ({ ...VTT.Map3D._cur().dbg.v }));
    ok(`${tag}: перетаскивание мышью поворачивает`, Math.abs(v3.yaw - v2.yaw) > 0.1);
    await p.click('[data-m3="reset"]');
    await p.screenshot({ path: O + `m3d1-${tag}-maps.png` });
    const bar = await p.evaluate(() => {
      const r = document.querySelector('[data-m3="close"]').getBoundingClientRect();
      return r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.top >= 0;
    });
    ok(`${tag}: «Обычный вид» на экране`, bar);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok(`${tag}: Esc закрыл 3D, Картограф на месте`, !(await p.$('.m3d-o')) && (await p.evaluate(() => VTT.state.view)) === 'maps');
    // ---------- на стол: сцена с сеткой высот, кнопка «3D» ----------
    await p.evaluate(() => VTT.Maps._dbg() && document.querySelector('[data-mmex="table"]').click());
    await p.waitForTimeout(3000);
    const sc = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return { hg: !!(TS.sc && TS.sc.hgt && TS.sc.hgt.d), mapId: !!(TS.sc && TS.sc.mapId) };
    });
    ok(`${tag}: сцена со стола получила рельеф (sc.hgt)`, sc.hg && sc.mapId, JSON.stringify(sc));
    await p.waitForTimeout(800);
    ok(`${tag}: на столе кнопка «3D», окно само не открыто`, !!(await p.$('.tb-3d [data-m3d]')) && !(await p.$('.m3d-o')));
    // токены: свой, чужой видимый, скрытый; партия с маршрутом
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const c = TS.sc.grid.size;
      TS.sc.tokens.push(
        { id: 'm3a', name: 'Видимый', x: c * 20, y: c * 12, size: 1 },
        { id: 'm3b', name: 'Скрытый', x: c * 24, y: c * 12, size: 1, hidden: true },
        {
          id: 'm3p',
          name: 'Партия',
          x: c * 10,
          y: c * 10,
          size: 1,
          party: true,
          tv: {
            members: [],
            route: [
              [c * 30, c * 20],
              [c * 40, c * 14],
            ],
            on: false,
          },
        }
      );
    });
    await p.click('.tb-3d [data-m3d]');
    await p.waitForSelector('.m3d-cv', { timeout: 15000 }).catch(() => null);
    await p.waitForTimeout(600);
    const gm = await p.evaluate(() => {
      const c = VTT.Map3D._cur();
      return c && c.dbg ? { relief: !!c.dbg.hs, marks: c.dbg.marks(), routes: c.dbg.routes() } : null;
    });
    ok(`${tag}: ведущему — рельеф, все три токена и маршрут`, gm && gm.relief && gm.marks === 3 && gm.routes === 1, JSON.stringify(gm));
    ok(
      `${tag}: кнопка «3D» нажата, пока окно открыто`,
      (await p.$eval('.tb-3d [data-m3d]', x => x.getAttribute('aria-pressed'))) === 'true'
    );
    await p.screenshot({ path: O + `m3d1-${tag}-table.png` });
    await p.click('[data-m3="close"]');
    await p.waitForTimeout(300);
    ok(
      `${tag}: «Обычный вид» закрыл 3D`,
      !(await p.$('.m3d-o')) && (await p.$eval('.tb-3d [data-m3d]', x => x.getAttribute('aria-pressed'))) === 'false'
    );
    // ---------- игрок: без скрытого, в тумане, маршрут — только в пути ----------
    const pl = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const { Map3DTable } = await import('./map-3d-table.js');
      const T = VTT.Table && VTT.Table.kit;
      const was = {
        player: TS.player,
        fogOn: Object.getOwnPropertyDescriptor(T, 'fogOn'),
        sees: Object.getOwnPropertyDescriptor(T, 'seesToken'),
      };
      TS.player = true;
      const out = {};
      const seen = () =>
        TS.sc.tokens
          .filter(Map3DTable.seen)
          .map(t => t.name)
          .sort()
          .join(',');
      out.noFog = seen();
      // туман включен, токен «Видимый» вне обзора
      Object.defineProperty(T, 'fogOn', { get: () => () => true, configurable: true });
      Object.defineProperty(T, 'seesToken', { get: () => t => t.id !== 'm3a', configurable: true });
      out.fog = seen();
      Object.defineProperty(T, 'fogOn', { get: () => () => false, configurable: true });
      await Map3DTable.show();
      await new Promise(r => setTimeout(r, 600));
      const c = VTT.Map3D._cur();
      out.routesIdle = c && c.dbg ? c.dbg.routes() : -1;
      VTT.Map3D.close();
      TS.sc.tokens.find(t => t.id === 'm3p').tv.on = true;
      await Map3DTable.show();
      await new Promise(r => setTimeout(r, 600));
      const c2 = VTT.Map3D._cur();
      out.routesOn = c2 && c2.dbg ? c2.dbg.routes() : -1;
      out.marksOn = c2 && c2.dbg ? c2.dbg.marks() : -1;
      VTT.Map3D.close();
      Object.defineProperty(T, 'fogOn', was.fogOn);
      Object.defineProperty(T, 'seesToken', was.sees);
      TS.player = was.player;
      return out;
    });
    ok(`${tag}: игрок без тумана не видит скрытый токен`, pl.noFog === 'Видимый,Партия', JSON.stringify(pl));
    ok(`${tag}: игрок в тумане не видит токен вне обзора`, pl.fog === 'Партия', pl.fog);
    ok(`${tag}: игроку маршрут — только пока партия в пути`, pl.routesIdle === 0 && pl.routesOn === 1, JSON.stringify(pl));
    ok(`${tag}: игроку видимые метки без скрытого`, pl.marksOn === 2, String(pl.marksOn));
    ok(`${tag}: без ошибок на странице`, !errs.length, errs.slice(0, 3).join(' | '));
    await p.context().close();
  }
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nm3d1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
