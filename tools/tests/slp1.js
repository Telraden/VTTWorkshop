// slp1: движение по склону у GURPS и АвПП на сцене с рельефом (23.12.2026). Крутизна шага — перепад земли к длине шага:
// до 1 фута на ярд — не в счет (Basic Set, с. 402, 351); до ярда на ярд — +1 очко движения за клетку, вверх и вниз (лестница,
// с. 387); круче — лазание (с. 349): очков не стоит, линейка пишет высоту в футах. D&D и сцена без рельефа — как раньше.
// Запуск (сервер на 8765): node tools/tests/slp1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  let bad = 0,
    n = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + (c ? '' : ' ' + JSON.stringify(info)));
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1400);
  const r = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const Ter = (await import('./terrain.js')).Terrain;
    await VTT.Sys.get('gurps4');
    const sc = TS.sc,
      g = (sc.grid.size = 70);
    sc.grid.unit = 1;
    sc.grid.unitName = 'ярд';
    sc.grid.diag = 'cheb';
    sc.csys = 'gurps4';
    sc.drawings = [];
    const P = (x1, x2, y = 0) => VTT.Table._dbg().pathCells(g * (x1 + 0.5), g * (y + 0.5), g * (x2 + 0.5), g * (y + 0.5)),
      // высота растет вдоль x на k ярдов за клетку
      ramp = k =>
        Ter.put(
          sc,
          Ter.fromFn(sc, x => (x / g) * k)
        );
    const out = {};
    out.none = P(0, 6);
    ramp(0.2);
    out.gentle = P(0, 6);
    ramp(0.5);
    out.up = P(0, 6);
    out.down = P(6, 0);
    out.side = VTT.Table._dbg().pathCells(g * 2.5, g * 0.5, g * 2.5, g * 6.5); // поперек склона
    ramp(1);
    out.stair = P(0, 6);
    ramp(2);
    out.cliff = P(0, 3);
    // трудная местность и склон складываются
    ramp(0.5);
    sc.drawings = [
      {
        id: 'd',
        type: 'rect',
        pts: [
          [0, 0],
          [g * 20, g * 3],
        ],
        color: '#34d6c8',
        width: 2,
        rough: true,
      },
    ];
    out.both = P(0, 4);
    sc.drawings = [];
    sc.grid.diag = 'euclid';
    out.eu = P(0, 6);
    sc.grid.diag = 'cheb';
    sc.csys = 'dnd2024';
    out.dnd = P(0, 6);
    sc.csys = 'avpp';
    out.avpp = P(0, 6);
    // метры: уступ 1,5 м между соседними клетками
    sc.csys = 'gurps4';
    sc.grid.unitName = 'м';
    Ter.put(
      sc,
      Ter.fromFn(sc, x => (x >= g * 3 ? 1.5 : 0))
    );
    out.ledge = P(0, 6);
    return out;
  });
  ok('без рельефа — как линейка', r.none.n === 6 && !r.none.slope, r.none);
  ok('пологий склон (0,2 ярда на клетку) не в счет', r.gentle.n === 6 && !r.gentle.slope && !r.gentle.climb, r.gentle);
  ok('склон 0,5 ярда на клетку вверх: +1 за клетку (6 клеток → 12)', r.up.n === 12 && r.up.slope === 6, r.up);
  ok('вниз — так же', r.down.n === 12 && r.down.slope === 6, r.down);
  ok('поперек склона — без надбавки', r.side.n === 6 && !r.side.slope, r.side);
  ok('ярд на ярд — еще склон, не лазание', r.stair.n === 12 && !r.stair.climb, r.stair);
  ok('круче — лазание: очков не стоит, высота 6 ярдов', r.cliff.n === 3 && !r.cliff.slope && Math.abs(r.cliff.climb - 6) < 0.2, r.cliff);
  ok('трудная местность и склон складываются (4 клетки → 12)', r.both.n === 12 && r.both.rough === 4 && r.both.slope === 4, r.both);
  ok('счет «по прямой»: 6 → 12', Math.abs(r.eu.n - 12) < 0.01 && r.eu.slope === 6, r.eu);
  ok('D&D — склон не считается', r.dnd.n === 6 && !r.dnd.slope, r.dnd);
  ok('АвПП — как GURPS', r.avpp.n === 12, r.avpp);
  ok('уступ 1,5 м в метрах — лазание', r.ledge.climb > 1 && r.ledge.n <= 8, r.ledge);
  ok('без ошибок страницы', !errs.length, errs);
  console.log(`slp1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
