// fup1: стрельба вверх и вниз по Basic Set, с. 407 (22.12.2026, GURPS и АвПП): цель выше — +1 ярд к дальности за каждый ярд
// высоты; цель ниже — −1 ярд за каждые 2 ярда, но не меньше половины расстояния по земле; разница меньше ярда не в счет.
// Высота — «высота» токена и рельеф сцены под ним. Токен без листа GURPS (D&D, статист) — без поправки.
// Запуск (сервер на 8765): node tools/tests/fup1.js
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
    await VTT.Sys.get('gurps4');
    const g = (TS.sc.grid.size = 70);
    TS.sc.grid.unit = 1;
    TS.sc.grid.unitName = 'ярд';
    TS.sc.csys = 'gurps4';
    const ch = sys => ({
      id: 'c' + sys,
      name: sys,
      system: sys,
      data: { total: 100, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
    });
    TS.chars.cgurps4 = ch('gurps4');
    TS.sc.tokens = [
      { id: 'a', name: 'a', x: 0, y: 0, size: 1, charId: 'cgurps4', tgt: 'b' },
      { id: 'b', name: 'b', x: g * 40, y: 0, size: 1 },
      { id: 'm', name: 'm', x: 0, y: g, size: 1, tgt: 'b' },
    ];
    const K = VTT.Table.kit,
      T = id => TS.sc.tokens.find(t => t.id === id),
      at = (ea, eb, who = 'a') => {
        T(who).elev = ea;
        T('b').elev = eb;
        const q = K.targetCalc(T(who));
        return [q.dist, q.yd, q.up, q.range];
      };
    const out = { flat: at(0, 0), up10: at(0, 10), down10: at(10, 0), small: at(0, 0.9), mook: at(0, 10, 'm') };
    T('b').x = g * 4;
    out.downCap = at(30, 0);
    out.box = (() => {
      T('b').x = g * 40;
      T('a').elev = 0;
      T('b').elev = 10;
      const d = document.createElement('div');
      d.innerHTML = K.targetBox(T('a'));
      return d.textContent.replace(/\s+/g, ' ');
    })();
    return out;
  });
  ok('ровно: 40 ярдов, поправки высоты нет', r.flat[1] === 40 && r.flat[2] === 0, r.flat);
  ok('цель на 10 ярдов выше: 50 ярдов (пример книги)', r.up10[1] === 50 && r.up10[2] === 10 && r.up10[0] === 40, r.up10);
  ok('цель на 10 ярдов ниже: 35 ярдов (пример книги)', r.down10[1] === 35 && r.down10[2] === -5, r.down10);
  ok('дальность считается по эффективному расстоянию', r.up10[3] < r.flat[3] || r.up10[3] === r.flat[3], [r.flat[3], r.up10[3]]);
  ok('разница меньше ярда не в счет', r.small[1] === 40 && r.small[2] === 0, r.small);
  ok('вниз: не меньше половины расстояния по земле (4 ярда → 2)', r.downCap[1] === 2 && r.downCap[2] === -2, r.downCap);
  ok('токен без листа GURPS — без поправки', r.mook[2] === 0, r.mook);
  ok('панель цели пишет «цель выше: +10»', /цель выше: \+10/.test(r.box), r.box.slice(0, 200));
  ok('без ошибок страницы', !errs.length, errs);
  console.log(`fup1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
