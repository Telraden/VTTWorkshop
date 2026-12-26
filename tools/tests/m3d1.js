// 3D карт и стола (map-3d*.js, mapmaker-3d.js), 1440 и 390. Картограф: переключатель «3D» на холсте, поднятые предметы и стены,
// перенос предмета мышью, кисть высоты поднимает землю, новая область рисуется в 3D, обратно в обычный вид. Стол: 3D по кнопке
// (само не включается), ход фигуркой с привязкой к сетке, выбор цели, линейка с подписью, дверь щелчком, поворот правой кнопкой,
// низкие и полные стены. Игрок: скрытый токен, токен и стены в тумане не показываются. Сетка высот мира — как прежде.
// Снимки — tools/tests/out/m3d1-*.png. Запуск (нужен сервер на 8765): node tools/tests/m3d1.js [1440|390]
const { chromium } = require('playwright');
const O = __dirname + '/out/';
require('fs').mkdirSync(O, { recursive: true });
const only = Number(process.argv[2]) || 0;
async function run(b, w, h) {
  const res = [],
    errs = [],
    tag = String(w),
    ok = (name, cond, info = '') => {
      res.push(!!cond);
      console.log(cond ? 'OK  ' : 'FAIL', `${tag}: ${name}`, cond ? '' : info);
    };
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  p.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('maps'));
  await p.waitForSelector('[data-mmnew="battle"]');
  // ---------- сетка высот мира ----------
  const H = await p.evaluate(async () => {
    const { heightOf, heightArr } = await import('./map-3d-height.js');
    const box = (kind, x, y, a, c) => ({ id: kind, t: 'area', kind, smooth: false, pts: [[x, y], [x + a, y], [x + a, y + c], [x, y + c]] }); // prettier-ignore
    const M = { id: 'w', kind: 'world', w: 3000, h: 2000, cell: 50, layers: [{ id: 'l', items: [box('land', 400, 300, 2400, 1400), box('mountains', 700, 500, 900, 700), box('water', 2000, 900, 500, 400)] }] }; // prettier-ignore
    const g = heightOf(M, VTT.Maps.areaD),
      a = heightArr(g),
      at = (x, y) => a[Math.round((y / M.h) * (g.h - 1)) * g.w + Math.round((x / M.w) * (g.w - 1))];
    return { w: g.w, h: g.h, kb: g.d.length / 1024, land: at(1900, 1500), mnt: at(1150, 850), lake: at(2250, 1100) };
  });
  ok('сетка высот мала, горы выше суши, озеро ниже', H.w <= 192 && H.kb < 60 && H.mnt > H.land && H.land > H.lake, JSON.stringify(H));
  // ---------- Картограф ----------
  await p.evaluate(() => (VTT.askText = async () => 'Бой 3D'));
  await p.click('[data-mmnew="battle"]');
  await p.waitForSelector('.mm-cv [data-m3d]');
  await p.evaluate(async () => {
    const { Parts } = await import('./util.js');
    const D = VTT.Maps._dbg(),
      M = D.M,
      L = M.layers[0],
      c = M.cell,
      add = (id, src, x, y, z) => L.items.push({ id, t: 'asset', src, x: c * x, y: c * y, size: c * z, rot: 0 });
    add('tree', 'kits/nature/top/trees/01.webp', 5, 4, 4);
    add('roof', 'kits/nature/top/roofs/01.webp', 24, 14, 6);
    add('table', 'kits/humans/top/furniture/01.webp', 19, 13, 2);
    add('chair', 'props/wood/chair.webp', 9, 9, 1);
    L.items.push({ id: 'wl', t: 'line', kind: 'wall', smooth: false, closed: true, width: 6, pts: [[c * 12, c * 8], [c * 21, c * 8], [c * 21, c * 16], [c * 12, c * 16]] }); // prettier-ignore
    L.items.push({ id: 'dr', t: 'door', x: c * 16.5, y: c * 16 });
    // значок карты: замок и дуб встают моделями, роза ветров лежит плоско
    L.items.push(
      { id: 'mk1', t: 'sprite', s: 'castle', x: c * 27, y: c * 5, size: c * 3 },
      { id: 'mk2', t: 'sprite', s: 'compass', x: c * 27, y: c * 10, size: c * 2 }
    );
    M.ter3d = true;
    D.paintNow();
    await Parts.save('maps', 'maps', D.store);
    document.querySelector('[data-mmfit]').click();
  });
  ok('кнопка «3D» на холсте, само 3D не включено', !(await p.$('.m3d-cv')));
  await p.click('.mm-cv [data-m3d]');
  await p.waitForFunction(() => VTT.Maps.m3d._st() && VTT.Maps.m3d._st().W.count().objs === 5, null, { timeout: 15000 }).catch(() => null);
  await p.waitForTimeout(500);
  const c1 = await p.evaluate(() => VTT.Maps.m3d._st() && VTT.Maps.m3d._st().W.count());
  ok('в 3D стоят стены, дверь и предметы', c1 && c1.objs === 5 && c1.walls > 20, JSON.stringify(c1));
  // точка экрана предмета или места карты
  const pt = (x, y, up = 0) =>
    p.evaluate(
      ([x, y, up]) => {
        const s = VTT.Maps.m3d._st().S,
          r = s.el.getBoundingClientRect(),
          c = VTT.Maps._dbg().M.cell,
          q = s.project(x * c, y * c, up * c);
        return [r.left + q[0], r.top + q[1]];
      },
      [x, y, up]
    );
  const it = id => p.evaluate(id => { const M = VTT.Maps._dbg().M, i = M.layers.flatMap(L => L.items).find(q => q.id === id); return i && [i.x / M.cell, i.y / M.cell]; }, id); // prettier-ignore
  const dragTo = async (a, b2, o = {}) => {
    await p.mouse.move(...a);
    await p.mouse.down({ button: o.button || 'left' });
    await p.mouse.move((a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2);
    await p.mouse.move(...b2);
    if (o.mid) await o.mid();
    await p.mouse.up({ button: o.button || 'left' });
    await p.waitForTimeout(250);
  };
  await p.click('[data-mmt="select"]');
  await p.waitForTimeout(300);
  // сначала выбрать: строка инструмента при выборе меняет высоту, и на узком экране холст сдвигается
  await p.mouse.click(...(await pt(24, 14, 2)));
  await p.waitForTimeout(700);
  await dragTo(await pt(24, 14, 2), await pt(24, 6, 2));
  const rf = await it('roof');
  ok('дом перенесен за крышу туда, куда показала мышь', rf && Math.abs(rf[0] - 24) < 1 && Math.abs(rf[1] - 6) < 1.2, JSON.stringify(rf));
  ok('перенесенный дом выбран', (await p.evaluate(() => VTT.Maps._dbg().sel)) === 'roof');
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(300);
  const rf2 = await it('roof');
  ok('отмена вернула дом', rf2 && Math.abs(rf2[1] - 14) < 0.01, JSON.stringify(rf2));
  // высота: прямоугольник поднимает землю
  await p.click('[data-mmt="height"]');
  await p.waitForTimeout(150);
  await dragTo(await pt(3, 13), await pt(8, 18));
  await p.waitForTimeout(400);
  const gh = await p.evaluate(() => { const D = VTT.Maps._dbg(), s = VTT.Maps.m3d._st().S, c = D.M.cell; return { up: s.hAt(5.5 * c, 15.5 * c) / c, out: s.hAt(26 * c, 2 * c) / c, elev: D.M.layers.reduce((n, L) => n + Object.keys(L.elev || {}).length, 0) }; }); // prettier-ignore
  ok('инструмент «Высота» поднял землю в 3D', gh.elev > 40 && gh.up > 0.3 && Math.abs(gh.out) < 0.2, JSON.stringify(gh));
  // новая фигура
  const n0 = await p.evaluate(() => VTT.Maps._dbg().M.layers.reduce((n, L) => n + L.items.length, 0));
  await p.evaluate(() => (VTT.Maps._dbg().opt.shape = 'rect'));
  await p.click('[data-mmt="area"]');
  await p.evaluate(() => (VTT.Maps._dbg().opt.shape = 'rect'));
  // панель инструмента на узком экране меняет высоту холста: точки экрана — после того, как он встал
  await p.waitForTimeout(300);
  await dragTo(await pt(10, 3), await pt(14, 6));
  const ar = await p.evaluate(() => { const M = VTT.Maps._dbg().M, L = M.layers.flatMap(q => q.items), a = L.filter(q => q.t === 'area').pop(); return { n: L.length, x: a && Math.min(...a.pts.map(q => q[0])) / M.cell, y: a && Math.max(...a.pts.map(q => q[1])) / M.cell }; }); // prettier-ignore
  ok(
    'область нарисована в 3D на своем месте',
    ar.n === n0 + 1 && Math.abs(ar.x - 10) < 0.6 && Math.abs(ar.y - 6) < 0.6,
    JSON.stringify(ar)
  );
  await p.waitForTimeout(900);
  await p.screenshot({ path: O + `m3d1-${tag}-maps.png` });
  // поворот правой кнопкой
  const y0 = await p.evaluate(() => VTT.Maps.m3d._st().S.v.yaw);
  await dragTo(await pt(15, 12), [(await pt(15, 12))[0] + 80, (await pt(15, 12))[1]], { button: 'right' });
  const y1 = await p.evaluate(() => VTT.Maps.m3d._st().S.v.yaw);
  ok('правая кнопка повернула карту', Math.abs(y1 - y0) > 0.2, y0 + ' ' + y1);
  await p.click('.mm-cv [data-m3d]');
  ok(
    'обычный вид вернулся',
    !(await p.$('.m3d-cv')) && (await p.$eval('.mm-cv [data-m3d]', x => x.getAttribute('aria-pressed'))) === 'false'
  );
  // ---------- стол ----------
  await p.evaluate(() => (localStorage.removeItem('vtt:3d'), document.querySelector('[data-mmex="table"]').click()));
  await p.waitForSelector('.tb-c .tb-3d [data-m3d]', { timeout: 15000 });
  await p.waitForTimeout(500);
  const S0 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const { Map3DTable } = await import('./map-3d-table.js');
    window.__TS = TS;
    window.__M = Map3DTable;
    const c = TS.sc.grid.size,
      t = (id, x, y, o = {}) => ({ id, name: id, x: c * x, y: c * y, size: 1, ...o });
    TS.sc.fog = false;
    TS.sc.tokens.push(t('Воин', 14, 10, { hp: { v: 7, max: 12 } }), t('Враг', 18, 10, { side: 'enemy', hp: { v: 3, max: 9 } }), t('Тайный', 3, 9, { hidden: true }), t('Летун', 9, 6, { size: 2, elev: 2 })); // prettier-ignore
    VTT.Table.kit.draw();
    return { on: Map3DTable.isOn(), obj3: (TS.sc.obj3 || []).length, map3: !!TS.sc.map3, ter: !!(TS.sc.ter && TS.sc.ter.on) };
  });
  ok(
    'стол открыт в обычном виде, сцена знает предметы, рельеф и картинку для 3D',
    !S0.on && S0.obj3 === 5 && S0.map3 && S0.ter,
    JSON.stringify(S0)
  );
  await p.click('.tb-3d [data-m3d]');
  await p.waitForFunction(() => __M.isOn() && __M._st().P.ids().length === 4, null, { timeout: 15000 }).catch(() => null);
  await p.waitForTimeout(700);
  const S1 = await p.evaluate(() => ({ c: __M._st().W.count(), ids: __M._st().P.ids() }));
  ok('ведущему стоят четыре фигурки, стены и предметы', S1.ids.length === 4 && S1.c.objs === 5 && S1.c.walls > 20, JSON.stringify(S1));
  const sp = (x, y, up = 0) =>
    p.evaluate(
      ([x, y, up]) => {
        const s = __M._st().S,
          r = s.el.getBoundingClientRect(),
          c = __TS.sc.grid.size,
          q = s.project(x * c, y * c, up * c);
        return [r.left + q[0], r.top + q[1]];
      },
      [x, y, up]
    );
  const tk = id => p.evaluate(id => { const t = __TS.sc.tokens.find(q => q.id === id), c = __TS.sc.grid.size; return [t.x / c, t.y / c]; }, id); // prettier-ignore
  // близко к комнате: на узком экране фигурки иначе мельче мыши
  await p.evaluate(() => {
    const c = __TS.sc.grid.size,
      cv = __TS.cv;
    __TS.view.s = Math.min(cv.clientWidth, cv.clientHeight * 1.2) / (c * (cv.clientWidth < 500 ? 17 : 12));
    __TS.view.x = cv.clientWidth * (cv.clientWidth < 500 ? 0.58 : 0.5) - 16.5 * c * __TS.view.s;
    __TS.view.y = cv.clientHeight / 2 - (cv.clientWidth < 500 ? 14 : 12) * c * __TS.view.s;
    VTT.Table.kit.draw();
  });
  await p.waitForTimeout(400);
  let lifted = false,
    say = 0;
  await dragTo(await sp(14.5, 10.5, 0.4), await sp(16.5, 12.5, 0.4), {
    mid: async () => {
      await p.waitForTimeout(200);
      [lifted, say] = await p.evaluate(() => [
        __M._st().P.at('Воин').g.position.y > __M._st().S.hAt(__TS.sel.x, __TS.sel.y) + 10,
        __M._st().say.length,
      ]);
      await p.screenshot({ path: O + `m3d1-${tag}-drag.png` });
    },
  });
  const a1 = await tk('Воин');
  ok('фигурка перенесена и встала на клетку', a1[0] === 16 && a1[1] === 12, JSON.stringify(a1));
  ok('пока ее несут, она приподнята и виден путь с подписью', lifted && say > 0, lifted + ' ' + say);
  // фигурка-модель: выбор в «Настройках токена», тело вместо карточки, снять — карточка вернулась
  await p.evaluate(() =>
    VTT.TokCfg.open(
      __TS.sc.tokens.find(t => t.id === 'Воин'),
      'look'
    )
  );
  await p.click('.tkc [data-tkfig="knight"]');
  await p.waitForFunction(() => __M._st().P.at('Воин').body, null, { timeout: 15000 }).catch(() => null);
  const fg = () => p.evaluate(() => { const m = __M._st().P.at('Воин'); return { fig: __TS.sc.tokens.find(t => t.id === 'Воин').fig || '', body: !!m.body, tri: m.body ? m.body.geometry.index.count / 3 : 0, on: document.querySelector('.tkc .tkf-b.on').dataset.tkfig }; }); // prettier-ignore
  const f1 = await fg();
  ok('фигурка «Рыцарь» выбрана и стоит моделью', f1.fig === 'knight' && f1.body && f1.tri > 1000 && f1.on === 'knight', JSON.stringify(f1));
  await p.screenshot({ path: O + `m3d1-${tag}-fig.png` });
  await p.click('.tkc [data-tkfig=""]');
  await p.waitForTimeout(200);
  const f2 = await fg();
  ok('«Картинка» возвращает карточку', !f2.fig && !f2.body && f2.on === '', JSON.stringify(f2));
  await p.click('.tkc [data-tkfig="archer"]');
  await p.click('.tkc [data-tkcx]');
  await p.waitForTimeout(200);
  // цель
  await p.evaluate(() => VTT.Table.kit.setTool('target'));
  await p.mouse.click(...(await sp(18.5, 10.5, 0.4)));
  await p.waitForTimeout(150);
  ok('щелчок по фигурке отмечает цель', await p.evaluate(() => (__TS.tgts || []).includes('Враг')));
  // линейка
  let ms = { m: [] };
  await p.evaluate(() => VTT.Table.kit.setTool('measure'));
  await dragTo(await sp(13.5, 13.5), await sp(19.5, 13.5), {
    mid: async () => {
      await p.waitForTimeout(200);
      ms = await p.evaluate(() => ({ m: (__TS.measure || []).map(v => v / __TS.sc.grid.size), say: __M._st().say.map(q => q[2]) }));
    },
  });
  ok('линейка меряет шесть клеток', ms.m.length === 4 && Math.abs(ms.m[2] - ms.m[0] - 6) < 0.01, JSON.stringify(ms));
  await p.evaluate(() => ((__TS.measure = null), VTT.Table.kit.setTool('select')));
  // дверь
  const door = () => p.evaluate(() => !!__TS.sc.walls.find(q => q.door).open);
  await p.mouse.click(...(await sp(16.5, 16, 0.25)));
  await p.waitForTimeout(600);
  ok('щелчок по двери открыл ее', await door());
  await p.waitForTimeout(300);
  // стены
  const top = () => p.evaluate(() => { const w = __TS.sc.walls.find(q => !q.door), s = __M._st().S, c = __TS.sc.grid.size; let hi = 0; s.scene.traverse(o => { if (o.isInstancedMesh && o.geometry.type === 'BoxGeometry') { const m = o.matrix.clone(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); hi = Math.max(hi, m.elements[13] + Math.hypot(m.elements[4], m.elements[5], m.elements[6]) / 2); } } }); return hi / c; }); // prettier-ignore
  const lo = await top();
  await p.click('.tb-3d [data-m3="walls"]');
  await p.waitForTimeout(400);
  const hi = await top();
  ok('кнопка «Низкие стены» возвращает стенам полную высоту', hi > lo + 0.4, lo + ' ' + hi);
  await p.screenshot({ path: O + `m3d1-${tag}-table.png` });
  await p.click('.tb-3d [data-m3="walls"]');
  // поворот правой кнопкой и вид сверху
  const v0 = await p.evaluate(() => ({ ...__M._st().S.v }));
  await dragTo(await sp(15.5, 13.5), [(await sp(15.5, 13.5))[0] + 90, (await sp(15.5, 13.5))[1] - 20], { button: 'right' });
  const v1 = await p.evaluate(() => ({ ...__M._st().S.v }));
  ok(
    'правая кнопка поворачивает и наклоняет',
    Math.abs(v1.yaw - v0.yaw) > 0.2 && v1.pitch !== v0.pitch && v1.cx === v0.cx,
    JSON.stringify([v0, v1])
  );
  await dragTo(await sp(16.5, 12.5, 0.4), await sp(14.5, 11.5, 0.4));
  const a2 = await tk('Воин');
  ok('после поворота фигурка ходит туда, куда показывает мышь', a2[0] === 14 && a2[1] === 11, JSON.stringify(a2));
  await p.click('.tb-3d [data-m3="top"]');
  await p.waitForTimeout(300);
  ok('вид сверху', await p.evaluate(() => __M._st().S.v.pitch > 1.5 && Math.abs(__M._st().S.v.yaw) < 0.01));
  await p.screenshot({ path: O + `m3d1-${tag}-top.png` });
  await p.click('.tb-3d [data-m3="top"]');
  // ---------- игрок ----------
  const pl = await p.evaluate(async () => {
    const T = VTT.Table.kit,
      wait = ms => new Promise(r => setTimeout(r, ms));
    __TS.sc.fog = true;
    __TS.preview = true;
    __TS.dirtyVis = true;
    Object.assign(
      __TS.sc.tokens.find(t => t.id === 'Воин'),
      { pc: true }
    );
    T.draw();
    await wait(900);
    const st = __M._st(),
      out = { ids: st.P.ids().sort(), shown: st.W.shown(), all: st.W.count().walls };
    __TS.player = true;
    out.hidden = __M.seen(__TS.sc.tokens.find(t => t.id === 'Тайный'));
    __TS.player = false;
    __TS.preview = false;
    __TS.sc.fog = false;
    __TS.dirtyVis = true;
    T.draw();
    await wait(400);
    out.back = [st.P.ids().length, st.W.shown()];
    return out;
  });
  ok('глазами игроков: виден свой и враг в комнате, летун за стеной — нет', pl.ids.includes('Воин') && pl.ids.includes('Враг') && !pl.ids.includes('Летун'), JSON.stringify(pl)); // prettier-ignore
  ok('скрытый токен игроку не показан', pl.hidden === false);
  ok('без тумана все вернулось', pl.back[0] === 4 && pl.back[1] === pl.all, JSON.stringify(pl));
  // у каждой сцены свой вид: на обычную сцену — без 3D, обратно — снова 3D, без нажатий
  const V = await p.evaluate(async () => {
    const T = VTT.Table.kit,
      till = async f => {
        for (let i = 0; i < 60 && !f(); i++) await new Promise(r => setTimeout(r, 100));
        return f();
      },
      a = __TS.sc,
      b = { ...JSON.parse(JSON.stringify(a)), id: 'flat2', name: 'Обычная', tokens: [], obj3: [], walls: [] };
    delete b.v3;
    __TS.store.scenes.push(b);
    T.goScene(b);
    const off = await till(() => !__M.isOn() && !document.querySelector('.m3d-cv'));
    T.goScene(a);
    const on = await till(() => __M.isOn() && __M._st().P.ids().length === 4 && __M._st().W.count().objs === 5);
    // две сцены 3D подряд: вторая строится заново, предметы первой не остаются
    b.v3 = true;
    T.goScene(b);
    const two = await till(() => __M.isOn() && !__M._st().P.ids().length && !__M._st().W.count().objs);
    T.goScene(a);
    const back = await till(() => __M._st() && __M._st().P.ids().length === 4 && __M._st().W.count().objs === 5);
    return { v3: a.v3, off, on, two, back };
  });
  ok('вид сцены включается сам при переходах: 3D, обычная, 3D, другая 3D', V.v3 && V.off && V.on && V.two && V.back, JSON.stringify(V));
  await p.click('.tb-3d [data-m3d]');
  await p.waitForTimeout(300);
  ok('обычный вид стола вернулся', !(await p.$('.m3d-cv')) && (await p.evaluate(() => !__TS.d3 && !document.querySelector('.d3-on'))));
  const box = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  ok('нет прокрутки вбок', box);
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 5).join(' | '));
  return res;
}
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }),
    all = (await Promise.all([[1440, 900], [390, 800]].filter(q => !only || q[0] === only).map(q => run(b, ...q).catch(e => (console.log('FAIL', q[0], e.message), [false]))))).flat(); // prettier-ignore
  await b.close();
  console.log(`${all.filter(Boolean).length}/${all.length}`);
  process.exit(all.every(Boolean) ? 0 : 1);
})();
