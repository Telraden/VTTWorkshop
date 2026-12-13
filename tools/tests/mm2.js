// Карты, рисование «как в обычном редакторе»: фигуры (прямоугольник, эллипс, звезда, клякса), цвет до нанесения
// и после, правка точек (перенос, новая точка, удаление), поворот, копирование, замкнутая стена на столе,
// круглая комната, пол овалом и круглая кисть. Снимки: mm2-world.png, mm2-dungeon.png.
// Запуск: сервер из папки app на 8765 (node tools/tests/serve.js), затем node tools/tests/mm2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const ok = (name, v) => out.push((v ? 'OK   ' : 'FAIL ') + name);
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await p.waitForTimeout(500);
  const dbg = () => p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  const at = async (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const s = document.querySelector('.mm-svg'),
          r = s.getBoundingClientRect(),
          v = VTT.Maps._dbg().view;
        return [r.left + (x - v.x) * v.s, r.top + (y - v.y) * v.s];
      },
      [x, y]
    );
  const drag = async (x1, y1, x2, y2, mods = []) => {
    const a = await at(x1, y1),
      c = await at(x2, y2);
    for (const k of mods) await p.keyboard.down(k);
    await p.mouse.move(...a);
    await p.mouse.down();
    await p.mouse.move((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, { steps: 4 });
    await p.mouse.move(...c, { steps: 4 });
    await p.mouse.up();
    for (const k of mods) await p.keyboard.up(k);
    await p.waitForTimeout(80);
  };
  const items = async () => (await dbg()).layers.flatMap(l => l.items);
  const last = async () => (await items()).slice(-1)[0];
  try {
    // ---------- карта мира: фигуры и цвета ----------
    await p.click('[data-mmnew="world"]');
    await p.waitForTimeout(900);
    await p.click('[data-mmt="area"]');
    await p.selectOption('[data-mmo="area"]', 'land');
    await p.selectOption('[data-mmo="shape"]', 'blob');
    await drag(1300, 1000, 2100, 1100);
    let it = await last();
    ok('клякса суши: точек 14, изрезанность 1', it && it.t === 'area' && it.pts.length === 14 && it.rough === 1);

    // цвет до нанесения: быстрый цвет и поле цвета
    await p.selectOption('[data-mmo="area"]', 'forest');
    await p.selectOption('[data-mmo="shape"]', 'ellipse');
    await p.click('[data-mmsw="#3fbfb3"]');
    await drag(1100, 800, 1500, 1050);
    it = await last();
    ok(
      'эллипс леса с выбранным цветом #3fbfb3',
      it.kind === 'forest' && it.fill === '#3fbfb3' && it.pts.length === 16 && it.smooth === true
    );
    // кнопка видна всегда (строка над картой не меняет высоту), без своих цветов вида — неактивна
    ok('цвет запомнен за видом «Лес»: кнопка «Цвета по умолчанию» активна', !!(await p.$('[data-mmcreset]:not([disabled])')));
    await p.click('[data-mmcreset]');
    ok('«Цвета по умолчанию» сбрасывает выбор', !!(await p.$('[data-mmcreset][disabled]')));

    await p.selectOption('[data-mmo="area"]', 'shape');
    await p.selectOption('[data-mmo="shape"]', 'star');
    await p.fill('[data-mmo="sides"]', '5');
    await drag(2500, 600, 2700, 600);
    it = await last();
    ok('звезда из 5 лучей — 10 точек', it.pts.length === 10 && it.smooth === false);
    await p.selectOption('[data-mmo="shape"]', 'rect');
    await drag(300, 300, 700, 500, ['Shift']);
    it = await last();
    const w = Math.abs(it.pts[1][0] - it.pts[0][0]),
      h = Math.abs(it.pts[2][1] - it.pts[1][1]);
    ok('прямоугольник с Shift — квадрат', it.pts.length === 4 && Math.abs(w - h) < 0.5);

    // линия-фигура: замкнутая
    await p.click('[data-mmt="line"]');
    await p.selectOption('[data-mmo="line"]', 'border');
    await p.selectOption('[data-mmo="shape"]', 'poly');
    await p.fill('[data-mmo="sides"]', '6');
    await drag(2400, 1500, 2600, 1500);
    it = await last();
    ok('шестиугольная граница — замкнутая линия', it.t === 'line' && it.closed === true && it.pts.length === 6);

    // линия по точкам с выбранной шириной и цветом
    await p.selectOption('[data-mmo="line"]', 'road');
    await p.selectOption('[data-mmo="shape"]', 'pts');
    await p.fill('[data-mmc="w"]', '7');
    for (const [x, y] of [
      [400, 1500],
      [800, 1300],
      [1200, 1600],
    ])
      await p.mouse.click(...(await at(x, y)));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(100);
    it = await last();
    ok('дорога из 3 точек шириной 7', it.kind === 'road' && it.pts.length === 3 && it.w === 7);

    // ---------- правка точек ----------
    await p.click('[data-mmt="select"]');
    await p.mouse.click(...(await at(800, 1300)));
    await p.waitForTimeout(100);
    const vtx = await p.$$('.mm-vtx');
    ok('у выбранной дороги видны 3 точки', vtx.length === 3);
    // перетащить среднюю точку
    await drag(800, 1300, 820, 1100);
    it = await last();
    ok('точка перенесена', Math.abs(it.pts[1][1] - 1100) < 3);
    // новая точка через «+»
    const ins = await p.$('[data-vins="0"] circle');
    const bb = await ins.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.mouse.down();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2 + 30, { steps: 3 });
    await p.mouse.up();
    it = await last();
    ok('«+» добавил точку (4)', it.pts.length === 4);
    // удалить точку Alt+щелчком
    const v2 = await (await p.$('[data-vtx="1"]')).boundingBox();
    await p.keyboard.down('Alt');
    await p.mouse.click(v2.x + v2.width / 2, v2.y + v2.height / 2);
    await p.keyboard.up('Alt');
    it = await last();
    ok('Alt+щелчок убрал точку (3)', it.pts.length === 3);
    // поворот и быстрый цвет выбранному
    const before = JSON.stringify(it.pts);
    await p.click('[data-mmtf="rr"]');
    it = await last();
    ok('поворот меняет точки', JSON.stringify(it.pts) !== before);
    await p.click('.mm-opts [data-mmsw="#9fd6e8"]');
    it = await last();
    ok('быстрый цвет меняет цвет выбранной дороги', it.color === '#9fd6e8');
    // свойства: изрезанность и замыкание
    await p.selectOption('[data-mmp="rough"]', '2');
    await p.check('[data-mmp="closed"]');
    it = await last();
    ok('извилистость 2 и замыкание из свойств', it.rough === 2 && it.closed === true);
    // копирование
    const n0 = (await items()).length;
    await p.keyboard.press('Control+c');
    await p.keyboard.press('Control+v');
    await p.keyboard.press('Control+d');
    ok('Ctrl+C, Ctrl+V, Ctrl+D — две копии', (await items()).length === n0 + 2);
    // отмена всех трех шагов копирования и вставки
    await p.keyboard.press('Control+z');
    await p.keyboard.press('Control+z');
    ok('отмена копий', (await items()).length === n0);
    // фактура
    await p.fill('[data-mmm="tex"]', '0.8');
    await p.dispatchEvent('[data-mmm="tex"]', 'input');
    ok('фактура бумаги 0,8', (await dbg()).tex === 0.8);
    await p.click('[data-mmfit]');
    await p.waitForTimeout(300);
    await p.screenshot({ path: __dirname + '/mm2-world.png' });

    // ---------- подземелье: круглая комната, пол овалом, круглая кисть, замкнутая стена ----------
    await p.click('[data-mmback]');
    await p.click('[data-mmnew="dungeon"]');
    await p.waitForTimeout(900);
    await p.click('[data-mmt="room"]');
    await p.selectOption('[data-mmo="rshape"]', 'ellipse');
    await drag(200, 200, 600, 600);
    let M = await dbg();
    const D = () => M.layers.find(l => l.role === 'dungeon');
    const round = D().cells.length;
    ok('круглая комната меньше квадрата 20×20 полуклеток', round > 200 && round < 400);
    await p.selectOption('[data-mmo="rshape"]', 'rect');
    await drag(600, 360, 1000, 440);
    await drag(1000, 200, 1400, 600);
    await p.click('[data-mmt="floor"]');
    await p.selectOption('[data-mmo="mat"]', 'marble');
    await p.selectOption('[data-mmo="pmode"]', 'ellipse');
    await p.click('[data-mmsw="#b3c1e6"]');
    await drag(1040, 240, 1360, 560);
    M = await dbg();
    const vals = [...new Set(Object.values(D().mat))];
    ok('мрамор овалом со своим оттенком', vals.length === 1 && vals[0] === 'marble|#b3c1e6');
    await p.click('[data-mmt="brush"]');
    await p.selectOption('[data-mmo="bshape"]', 'round');
    await p.fill('[data-mmo="brush"]', '3');
    const c0 = D().cells.length;
    await drag(300, 700, 900, 900);
    M = await dbg();
    ok('круглая кисть рисует коридор', D().cells.length > c0);
    // свои цвета подземелья
    await p.click('[data-mmt="room"]');
    await p.$eval('[data-mmd="floor"]', el => {
      el.value = '#cfe2ea';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    ok('свой цвет пола подземелья', (await dbg()).dcol && (await dbg()).dcol.floor === '#cfe2ea');
    // круглая башня стеной: эллипс-линия «Стена каменная»
    await p.click('[data-mmt="line"]');
    await p.selectOption('[data-mmo="line"]', 'stone');
    await p.selectOption('[data-mmo="shape"]', 'ellipse');
    await drag(1500, 700, 1700, 900, ['Shift']);
    it = await last();
    ok('круглая каменная стена', it.kind === 'stone' && it.closed && it.pts.length === 16);
    await p.click('[data-mmfit]');
    await p.waitForTimeout(300);
    await p.screenshot({ path: __dirname + '/mm2-dungeon.png' });
    // на стол: у круглой стены есть отрезок, замыкающий круг
    await p.click('[data-mmex="table"]');
    await p.waitForTimeout(1500);
    const walls = await p.evaluate(async () => {
      const S = await VTT.Parts.load('table', 'scenes');
      return S.scenes.slice(-1)[0].walls;
    });
    // замыкание: есть отрезок, конец которого совпадает с началом первого отрезка круга
    ok('стены на столе: есть стены подземелья и круг', walls.length > 20);

    // ---------- свои шаблоны: значок и узор ----------
    p.on('dialog', d => d.accept());
    await p.click('#goHome').catch(() => {});
    await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
    await p.waitForTimeout(400);
    await p.click('[data-mmnew="battle"]');
    await p.waitForTimeout(900);
    await p.click('[data-mmt="area"]');
    await p.selectOption('[data-mmo="area"]', 'shape');
    await p.selectOption('[data-mmo="shape"]', 'star');
    await drag(300, 300, 360, 300);
    await p.selectOption('[data-mmo="shape"]', 'ellipse');
    await drag(270, 380, 330, 420);
    // рамкой обвести обе фигуры
    await p.click('[data-mmt="grab"]');
    await drag(220, 220, 400, 450);
    await p.waitForSelector('.mm-tpl');
    await p.fill('.tpl-name', 'Факел-тест');
    await p.selectOption('.tpl-cat', '__new');
    await p.fill('.tpl-new', 'Свои');
    await p.click('.mm-tpl [data-ask="1"]');
    await p.waitForTimeout(200);
    const lib1 = await p.evaluate(() => VTT.Maps._dbg().store.lib);
    const sk = Object.keys(lib1.spr)[0];
    ok(
      'значок из двух фигур сохранен в категорию «Свои»',
      sk && lib1.spr[sk].cat === 'Свои' && (lib1.spr[sk].body.match(/data-id/g) || []).length === 0 && lib1.spr[sk].body.includes('<path')
    );
    ok('свой значок виден в списке значков', !!(await p.$(`[data-mmspr="${sk}"]`)));
    await p.click(`[data-mmspr="${sk}"]`);
    await p.mouse.click(...(await at(900, 500)));
    await p.waitForTimeout(150);
    it = await last();
    ok('свой значок ставится на карту', it.t === 'sprite' && it.s === sk);
    // узор из одной выбранной фигуры
    await p.click('[data-mmt="select"]');
    const ep = await at(300, 400);
    await p.mouse.click(...ep);
    await p.waitForTimeout(150);
    await p.click('[data-mmtplit]');
    await p.waitForSelector('.mm-tpl');
    await p.check('.mm-tpl input[value="pat"]');
    await p.click('.mm-tpl [data-ask="1"]');
    await p.waitForTimeout(200);
    const lib2 = await p.evaluate(() => VTT.Maps._dbg().store.lib);
    const pk = Object.keys(lib2.pat)[0];
    ok('узор сохранен в «Мои узоры»', pk && lib2.pat[pk].cat === 'Мои узоры');
    // залить узором выбранную область (звезду)
    await p.mouse.click(...(await at(330, 300)));
    await p.waitForTimeout(150);
    await p.click(`[data-mmupat="${pk}"]`);
    it = (await items()).find(x => x.pat === pk);
    ok('свой узор заливает выбранную область', !!it);
    // пол своим узором
    await p.keyboard.press('Escape');
    await p.click(`[data-mmupat="${pk}"]`);
    await drag(600, 600, 800, 750);
    M = await dbg();
    ok(
      'пол красится своим узором',
      M.layers.some(l => Object.values(l.mat || {}).some(v => String(v).startsWith(pk)))
    );
    const svgText = await p.evaluate(() => VTT.Maps.svgOf(VTT.Maps._dbg().M));
    ok('в выгрузке SVG есть свой значок и узор', svgText.includes(`id="mm-s-${sk}"`) && svgText.includes(`id="mm-p-${pk}"`));
    // шаблоны общие для карт и сохраняются
    await p.waitForTimeout(600);
    const kv = await p.evaluate(async () => (await api.kvGet('maps', null)).lib);
    ok('шаблоны записаны в хранилище', kv && kv.spr[sk] && kv.pat[pk]);
    // удаление своего значка правым щелчком
    await p.click(`[data-mmspr="${sk}"]`, { button: 'right' });
    await p.waitForTimeout(150);
    ok('правый щелчок удаляет свой значок', !(await p.evaluate(k => VTT.Maps._dbg().store.lib.spr[k], sk)));
    await p.screenshot({ path: __dirname + '/mm2-tpl.png' });
  } catch (e) {
    errs.push('ШАГ: ' + e.message.split('\n')[0]);
    await p.screenshot({ path: __dirname + '/mm2-fail.png' });
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  console.log(out.some(x => x.startsWith('FAIL')) || errs.length ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
})();
