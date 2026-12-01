// Обстановка: вид «рисунок» и «сверху» (на всю сцену и у предмета), выбор картинки сверху из наборов, отрисовка без ошибок.
// Запуск (нужен сервер на 8765): node tools/tests/prv1.js; снимки — в tools/tests/out/prv1-*.png
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  fs.mkdirSync('tools/tests/out', { recursive: true });
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const ids = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const K = VTT.Table.kit,
      g = TS.sc.grid.size;
    const a = K.props.make('table', g * 3, g * 3, { mat: 'wood' }),
      c = K.props.make('chair', g * 6, g * 3, { mat: 'wood' });
    TS.sc.tokens.push(a, c);
    VTT.Table.kit.draw();
    VTT.Table.kit.panel && VTT.Table.kit.panel();
    return [a.id, c.id];
  });
  // пиксели под предметом: картинка дает разноцветный участок, схема — ровную заливку
  const sample = async id =>
    p.evaluate(id => {
      const { view, sc } = Table._dbg(),
        t = sc.tokens.find(x => x.id === id),
        cv = document.querySelector('.tb-cv'),
        cx = cv.getContext('2d'),
        dpr = cv.width / cv.getBoundingClientRect().width,
        x = (view.x + (t.x + ((t.prop.w || 1) * sc.grid.size) / 2) * view.s) * dpr,
        y = (view.y + (t.y + ((t.prop.h || 1) * sc.grid.size) / 2) * view.s) * dpr,
        w = Math.max(4, sc.grid.size * view.s * dpr * 0.6),
        d = cx.getImageData(x - w / 2, y - w / 2, w, w).data,
        set = new Set();
      for (let i = 0; i < d.length; i += 16) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
      return set.size;
    }, id);
  await W(1200);
  const artN = await sample(ids[0]);
  await p.screenshot({ path: 'tools/tests/out/prv1-art.png', clip: { x: 0, y: 0, width: 1100, height: 500 } });
  // сцена: «сверху (схема)»
  const view = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.propView = 'top';
    VTT.Table.kit.draw();
    VTT.Table.kit.panel && VTT.Table.kit.panel();
    return TS.sc.propView;
  });
  await W(500);
  const topN = await sample(ids[0]);
  ok(
    'сцена «сверху»: без картинки — схема (меньше цветов, чем у рисунка)',
    view === 'top' && topN < artN,
    `рисунок ${artN}, схема ${topN}`
  );
  // выбрать стол и картинку сверху в панели
  const pt = await p.evaluate(id => {
    const { view, sc } = Table._dbg(),
      t = sc.tokens.find(x => x.id === id),
      r = document.querySelector('.tb-cv').getBoundingClientRect();
    return [r.x + view.x + (t.x + sc.grid.size) * view.s, r.y + view.y + (t.y + sc.grid.size / 2) * view.s];
  }, ids[0]);
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    TS.ui.right = true;
    TS.sel = TS.sc.tokens.find(x => x.id === id);
    VTT.Table.kit.panel();
  }, ids[0]);
  await W(700);
  const chairTop = await sample(ids[1]);
  const hasPick = !!(await p.$('.tb-tops'));
  const nImgs = await p.$$eval('[data-tptop]', x => x.length);
  ok('у предмета есть выбор картинки сверху', hasPick && nImgs > 1, 'картинок ' + (nImgs - 1));
  if (nImgs > 1) {
    await p.click('[data-tptop]:not([data-tptop=""])');
    await W(1500);
  }
  const top = await p.evaluate(id => Table._dbg().sc.tokens.find(x => x.id === id).prop.top, ids[0]);
  const topImgN = await sample(ids[0]);
  ok('картинка сверху выбрана и нарисована', !!top && topImgN > topN, `${top} · цветов ${topImgN}`);
  await p.screenshot({ path: 'tools/tests/out/prv1-top.png', clip: { x: 0, y: 0, width: 1100, height: 500 } });
  // предмет отдельно: «рисунок» поверх вида сцены
  const sel = await p.$('[data-tpview]');
  ok('у предмета есть выбор вида', !!sel);
  if (sel) {
    await p.selectOption('[data-tpview]', 'art');
    await W(700);
  }
  const own = await p.evaluate(id => Table._dbg().sc.tokens.find(x => x.id === id).prop.view, ids[0]);
  const ownN = await sample(ids[0]);
  ok('вид предмета «рисунок» на сцене «сверху»', own === 'art' && ownN > topN, `${own} · цветов ${ownN}`);
  // стул остался схемой
  ok('другой предмет — по виду сцены (схема)', (await sample(ids[1])) === chairTop);
  // перевернутый стол сверху рисуется без ошибок
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id);
    delete t.prop.view;
    t.prop.flip = true;
    t.face = 90;
    VTT.Table.kit.draw();
    VTT.Table.kit.panel && VTT.Table.kit.panel();
  }, ids[0]);
  await W(500);
  await p.screenshot({ path: 'tools/tests/out/prv1-flip.png', clip: { x: 0, y: 0, width: 1100, height: 500 } });
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
