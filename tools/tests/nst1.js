// Вложенные карты («матрешка»): мир → регион → боевая карта. Связь области с дочерней картой (новая и существующая), крошки,
// «Вверх», двойной щелчок открывает дочернюю, отметка связанного, защита от циклов и второго родителя, снятие связи и удаление
// карты без потери других, переходы «+» и «−» на столе без дублей сцен.
// Запуск (нужен сервер на 8765): node tools/tests/nst1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1300);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await W(600);
  await p.evaluate(() => {
    let n = 0;
    VTT.askText = async (t, d) => ['Мир', 'Материк', 'Зона'][n++] || d || 'Карта';
  });
  const dbg = () => p.evaluate(() => JSON.parse(JSON.stringify((({ M, store, sel }) => ({ M, store, sel }))(VTT.Maps._dbg()))));
  const drawArea = async (x1, y1, x2, y2) => {
    const bx = await (await p.$('.mm-svg')).boundingBox();
    await p.evaluate(() => (VTT.Maps._dbg().opt.shape = 'rect'));
    await p.mouse.move(bx.x + x1, bx.y + y1);
    await p.mouse.down();
    await p.mouse.move(bx.x + x2, bx.y + y2, { steps: 6 });
    await p.mouse.up();
    await W(300);
    return bx;
  };
  // ---- мир с областью ----
  await p.click('[data-mmnew="world"]');
  await W(1200);
  const bx = await drawArea(250, 250, 450, 380);
  await p.click('[data-mmt="select"]');
  await p.mouse.click(bx.x + 350, bx.y + 320);
  await W(300);
  ok('у выбранной области есть блок «Вложенная карта»', !!(await p.$('[data-mmnest="new"]')));
  const kind0 = await p.$eval('[data-mmnestkind]', x => x.value);
  ok('вид новой карты по умолчанию — следующий по масштабу (мир → регион)', kind0 === 'region', kind0);
  await p.click('[data-mmnest="new"]');
  await W(500);
  let d = await dbg();
  const world = d.M,
    areaW = world.layers.flatMap(l => l.items).find(i => i.t === 'area');
  const reg1 = d.store.maps.find(m => m.parent === world.id);
  ok(
    'создана вложенная карта «Материк» и связана с областью',
    reg1 && reg1.name === 'Материк' && areaW.child === reg1.id,
    JSON.stringify([reg1 && reg1.name, areaW && areaW.child])
  );
  ok('связанный предмет отмечен на карте (пунктирная рамка)', (await p.$$('.mm-nestmark')).length === 1);
  // ---- двойной щелчок открывает дочернюю ----
  await p.mouse.dblclick(bx.x + 350, bx.y + 320);
  await W(700);
  d = await dbg();
  ok('двойной щелчок по связанной области открыл дочернюю карту', d.M.id === reg1.id, d.M.name);
  const crumbs = await p.$eval('.mm-crumbs', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
  ok('крошки «Мир › Материк»', /Мир\s*›\s*Материк/.test(crumbs), crumbs);
  ok('есть кнопка «Вверх»', !!(await p.$('[data-mmnestup]')));
  // ---- третий уровень ----
  const bx2 = await drawArea(300, 260, 520, 400);
  await p.click('[data-mmt="select"]');
  await p.mouse.click(bx2.x + 410, bx2.y + 330);
  await W(300);
  ok('у региона вид новой карты по умолчанию — боевая', (await p.$eval('[data-mmnestkind]', x => x.value)) === 'battle');
  // цикл: мир (предок) нельзя связать ниже; в списке существующих его нет
  const opts = await p.$$eval('[data-mmnestmap] option', o => o.map(x => x.textContent));
  ok('в списке «Связать» нет самой карты и ее предков (цикл запрещен)', !opts.includes('Мир') && !opts.includes('Материк'), opts.join());
  await p.click('[data-mmnest="new"]');
  await W(500);
  d = await dbg();
  const zone = d.store.maps.find(m => m.parent === reg1.id);
  ok('создана «Зона» внутри «Материка»', zone && zone.name === 'Зона' && zone.kind === 'battle', zone && zone.name);
  const cyc = await p.evaluate(
    async ([a, c]) => {
      const { MapNest } = await import('./map-nest.js');
      const maps = VTT.Maps._dbg().store.maps;
      return [MapNest.canLink(maps, c, a), MapNest.canLink(maps, a, a), MapNest.chain(maps, c).map(m => m.name)];
    },
    [world.id, zone.id]
  );
  ok(
    'цикл (зона → мир) и вложение в себя запрещены с понятной причиной',
    !cyc[0].ok && /Цикл/.test(cyc[0].why) && !cyc[1].ok,
    JSON.stringify(cyc)
  );
  ok('цепочка мир → материк → зона', cyc[2].join('>') === 'Мир>Материк>Зона', cyc[2].join('>'));
  // второй родитель: зону нельзя связать с другим предметом другой карты
  const second = await p.evaluate(
    async ([w, z]) => {
      const { MapNest } = await import('./map-nest.js');
      const maps = VTT.Maps._dbg().store.maps;
      return MapNest.canLink(maps, w, z);
    },
    [world.id, zone.id]
  );
  ok('у карты один родитель', !second.ok && /уже вложена/.test(second.why), second.why);
  // ---- вверх ----
  await p.click('[data-mmnestup]');
  await W(600);
  d = await dbg();
  ok('«Вверх» открыл родительскую карту', d.M.id === world.id, d.M.name);
  // ---- на стол ----
  await p.click('[data-mmex="table"]');
  await W(2500);
  const tbl = () =>
    p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return {
        n: TS.store.scenes.length,
        id: TS.sc.mapId,
        name: TS.sc.name,
        hud: !!document.querySelector('.tb-nest'),
        crumbs: (document.querySelector('.tb-nest-cr') || {}).innerText || '',
      };
    });
  let t = await tbl();
  ok('на столе сцена мира с блоком «масштаб»', t.id === world.id && t.hud, JSON.stringify(t));
  const n0 = t.n;
  ok('«−» у корня недоступен', await p.$eval('[data-nsout]', x => x.disabled));
  await p.click('[data-nsin]');
  await W(2500);
  t = await tbl();
  ok('«+» открыл карту, привязанную к области: «Материк»', t.id === reg1.id && t.n === n0 + 1, JSON.stringify(t));
  ok('крошки на столе «Мир › Материк»', /Мир\s*›\s*Материк/.test(t.crumbs.replace(/\s+/g, ' ')), t.crumbs);
  await p.click('[data-nsout]');
  await W(2000);
  t = await tbl();
  ok('«−» вернул к миру без новой сцены', t.id === world.id && t.n === n0 + 1, JSON.stringify(t));
  await p.click('[data-nsin]');
  await W(1500);
  t = await tbl();
  ok('повторное «+» переиспользует сцену (дублей нет)', t.id === reg1.id && t.n === n0 + 1, JSON.stringify(t));
  await p.click('[data-nsgo]');
  await W(1500);
  t = await tbl();
  ok('щелчок по крошке открывает карту из цепочки', t.id === world.id, t.name);
  await p.screenshot({ path: 'tools/tests/out/nst1.png' });
  // ---- снятие связи и удаление карты ----
  await p.evaluate(() => VTT.go('maps'));
  await W(900);
  await p.click(`[data-mmopen="${world.id}"]`);
  await W(900);
  await p.click('[data-mmt="select"]');
  const bx3 = await (await p.$('.mm-svg')).boundingBox();
  await p.mouse.click(bx3.x + 350, bx3.y + 320);
  await W(300);
  await p.click('[data-mmnest="unlink"]');
  await W(400);
  d = await dbg();
  const regAfter = d.store.maps.find(m => m.id === reg1.id);
  ok(
    '«Убрать связь»: карты остались, связь и родитель сняты',
    !!regAfter && !regAfter.parent && !d.M.layers.flatMap(l => l.items).some(i => i.child),
    JSON.stringify([regAfter && regAfter.parent])
  );
  await p.click('[data-mmback]');
  await W(500);
  const stillZone = (await dbg()).store.maps.some(m => m.id === zone.id);
  ok('вложенная в материк зона не пропала', stillZone);
  const f = await p.evaluate(
    async ([r, z]) => {
      const { MapNest } = await import('./map-nest.js');
      const maps = VTT.Maps._dbg().store.maps;
      MapNest.forget(maps, r);
      return maps.find(m => m.id === z).parent;
    },
    [reg1.id, zone.id]
  );
  ok('удаление карты снимает родителя у ее дочерних (без потери самих карт)', f === undefined, String(f));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`nst1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
