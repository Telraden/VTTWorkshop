// Помещения (решение автора 14.12.2026): замкнутые стены и рисунки «Потолок» — внутри нет дневного и лунного света и погоды,
// свет дня заходит в открытую дверь и открытые края потолка; флажок сцены «Замкнутые стены — помещения»; рельеф не мешает.
// Запуск (нужен сервер на 8765): node tools/tests/in1.js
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
    // сцена на улице 30 × 20 клеток, ночью темнота 0,9, сейчас день (_sun = 1); дом 5 × 6 клеток с дверью слева
    const r = await p.evaluate(async () => {
      const D = VTT.Table._dbg(),
        sc = D.sc,
        wait = () => new Promise(r => setTimeout(r, 150)),
        redo = async () => {
          sc._sun = 1;
          D.ts.dirtyVis = true;
          D.draw();
          await wait();
        };
      Object.assign(sc.grid, { size: 70, unit: 1.5, unitName: 'м' });
      sc.w = 2100;
      sc.h = 1400;
      sc.fog = true;
      sc.outdoor = true;
      sc.darkness = 0.9;
      sc.globalLight = true;
      sc.lights = [];
      sc.drawings = [];
      sc._sun = 1;
      const X0 = 700,
        X1 = 1050,
        Y0 = 140,
        Y1 = 560;
      sc.walls = [
        { x1: X0, y1: Y0, x2: X1, y2: Y0 },
        { x1: X1, y1: Y0, x2: X1, y2: Y1 },
        { x1: X1, y1: Y1, x2: X0, y2: Y1 },
        { x1: X0, y1: Y1, x2: X0, y2: 385 },
        { x1: X0, y1: 315, x2: X0, y2: Y0 },
        { id: 'dr', x1: X0, y1: 315, x2: X0, y2: 385, door: true },
      ];
      sc.tokens = [
        { id: 'o', name: 'Снаружи', x: 210, y: 315, size: 1, pc: true },
        { id: 'i', name: 'Внутри', x: 840, y: 280, size: 1, pc: true },
      ];
      await redo();
      const o = {};
      o.inside = D.isIn(875, 350);
      o.outside = D.isIn(300, 350);
      o.lvOut = D.lightLvl(300, 350).level;
      o.lvIn = D.lightLvl(980, 490).level;
      // токен внутри днем видит только себя и соседние клетки: дальний угол комнаты темный
      const A = D.ts.visC.getContext('2d').getImageData(0, 0, D.ts.visC.width, D.ts.visC.height),
        at = (x, y) => A.data[(Math.floor(y * D.ts.FK) * A.width + Math.floor(x * D.ts.FK)) * 4 + 3];
      o.visCorner = at(1010, 520);
      o.visOut = at(400, 900);
      // дверь открыта — у порога внутри светло
      sc.walls.find(w => w.id === 'dr').open = true;
      await redo();
      o.lvDoor = D.lightLvl(760, 350).level;
      o.dayLights = D.ts.sc && D.lightLvl(760, 350).src;
      sc.walls.find(w => w.id === 'dr').open = false;
      // флажок сцены выключен — внутри как снаружи
      sc.rooms = false;
      await redo();
      o.lvNoRooms = D.lightLvl(980, 490).level;
      o.noMask = !VTT.Table.kit.indoorMask();
      delete sc.rooms;
      // ночью внутри и снаружи одинаково
      sc._sun = 0;
      D.ts.dirtyVis = true;
      o.lvNightIn = D.lightLvl(980, 490).level;
      o.lvNightOut = D.lightLvl(300, 350).level;
      // потолок без стен: большой навес, середина темная, край у открытой стороны светлый
      sc.walls = [];
      sc.drawings = [
        {
          id: 'rf',
          type: 'rect',
          pts: [
            [70, 70],
            [2030, 1330],
          ],
          roof: true,
          color: '#888',
          width: 2,
        },
      ];
      await redo();
      o.roofIn = D.isIn(1050, 700);
      o.roofMid = D.lightLvl(1050, 700).level;
      o.roofEdge = D.lightLvl(120, 700).level;
      o.mask = !!VTT.Table.kit.indoorMask();
      // рельеф включен: помещение то же
      const T = (await import('./terrain.js')).Terrain;
      T.put(
        sc,
        T.fromFn(sc, x => (x > 1000 ? 4 : 0))
      );
      await redo();
      o.roofMidTer = D.lightLvl(1050, 700).level;
      delete sc.ter;
      delete sc.terD;
      return o;
    });
    ok('замкнутые стены — помещение', r.inside && !r.outside, JSON.stringify(r));
    ok('днем снаружи светло, внутри закрытого дома темно', r.lvOut === 'bright' && r.lvIn === 'dark');
    ok(
      'туман: токен внутри не видит темный угол, снаружи днем видно все',
      r.visCorner < 40 && r.visOut > 200,
      `${r.visCorner} ${r.visOut}`
    );
    ok('открытая дверь пускает свет дня', r.lvDoor === 'bright' && r.dayLights, r.lvDoor);
    ok('флажок «Замкнутые стены — помещения» выключен — внутри как снаружи', r.lvNoRooms === 'bright' && r.noMask, r.lvNoRooms);
    ok('ночью внутри и снаружи одинаково', r.lvNightIn === r.lvNightOut, `${r.lvNightIn} ${r.lvNightOut}`);
    ok(
      'потолок: под ним помещение, середина темная, у открытого края светло',
      r.roofIn && r.roofMid === 'dark' && r.roofEdge !== 'dark' && r.mask,
      `${r.roofMid} ${r.roofEdge}`
    );
    ok('с рельефом помещение то же', r.roofMidTer === 'dark', r.roofMidTer);
    // настройки сцены: флажок и выбор темноты
    const ui = await p.evaluate(() => {
      const TV = VTT.TableVision,
        h = TV.settingsHtml(VTT.Table._dbg().sc, 'light');
      return { rooms: /data-tvis="rooms"/.test(h), inDark: /data-tvis="inDark"/.test(h) };
    });
    ok('в настройках сцены флажок помещений и темнота в помещениях', ui.rooms && ui.inDark, JSON.stringify(ui));
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x.ok).length;
  console.log(bad ? `FAIL ${bad} из ${res.length}` : `ALL ${res.length} OK`);
  process.exit(bad ? 1 : 0);
})();
