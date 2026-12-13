// Карты в собранном или установленном приложении (Electron, без --dbg): подземелье мышью — две комнаты и коридор,
// дверь, пол, значок; выгрузка SVG (слои Inkscape) и «На стол» (сцена со стенами и дверью). Данные — во временной
// папке (--user-data-dir), настоящие данные пользователя не трогаются.
// Запуск: node tools/tests/el-maps.js [папка приложения или сборки]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
const fs = require('fs'),
  os = require('os'),
  path = require('path');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-maps-ud-')),
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-maps-out-'));
  const app = await _electron.launch(elLaunch(process.argv[2], { VTT_TEST_SAVE: out }, ['--user-data-dir=' + ud]));
  const p = await app.firstWindow(),
    errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.setDefaultTimeout(8000);
  await p.waitForTimeout(2500);
  console.log('данные:', (await app.evaluate(({ app }) => app.getPath('userData'))) === ud ? 'временная папка' : 'НЕ временная папка');
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await p.waitForTimeout(600);
  // нажатия на экране списка (как при вводе названия новой карты) не должны отключать клавиши редактора
  await p.keyboard.type('Тест');
  await p.click('[data-mmnew="dungeon"]');
  await p.waitForTimeout(1200);
  // координаты карты → экран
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
  const drag = async (x1, y1, x2, y2) => {
    const a = await at(x1, y1),
      b = await at(x2, y2);
    await p.mouse.move(...a);
    await p.mouse.down();
    await p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
    await p.mouse.move(...b, { steps: 4 });
    await p.mouse.up();
  };
  const click = async (x, y) => {
    await p.mouse.click(...(await at(x, y)));
  };
  await drag(200, 200, 520, 440);
  await drag(520, 280, 880, 600);
  await drag(880, 400, 1080, 440);
  await drag(1080, 280, 1320, 600);
  // клавиши редактора: R — комната, Ctrl+Z убирает последнюю комнату, Ctrl+Y возвращает
  const cellsNow = () => p.evaluate(() => VTT.Maps._dbg().M.layers.find(l => l.role === 'dungeon').cells.length);
  const c0 = await cellsNow();
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(150);
  const c1 = await cellsNow();
  await p.keyboard.press('Control+y');
  await p.waitForTimeout(150);
  console.log('клавиши: отмена', c0 > c1 ? 'работает' : 'НЕ работает', '| повтор', (await cellsNow()) === c0 ? 'работает' : 'НЕ работает');
  await p.click('[data-mmt="door"]');
  await click(1080, 420);
  await p.click('[data-mmt="floor"]');
  await p.selectOption('[data-mmo="mat"]', 'carpet');
  await drag(600, 360, 840, 560);
  await p.click('[data-mmspr="chest"]');
  await click(820, 560);
  const M = await p.evaluate(() => {
    const m = VTT.Maps._dbg().M,
      L = m.layers.find(l => l.role === 'dungeon');
    return {
      cells: L.cells.length,
      doors: L.items.filter(x => x.t === 'door').length,
      mat: Object.keys(L.mat).length,
      items: m.layers.map(l => l.items.length),
    };
  });
  console.log('карта:', JSON.stringify(M));
  await p.click('[data-mmex="svg"]');
  await p.waitForTimeout(800);
  const svgF = fs.readdirSync(out).find(f => f.endsWith('.svg')),
    svg = svgF ? fs.readFileSync(path.join(out, svgF), 'utf8') : '';
  console.log('SVG:', svgF || 'нет', '| слоев Inkscape:', (svg.match(/inkscape:groupmode="layer"/g) || []).length);
  await p.click('[data-mmex="table"]');
  await p.waitForTimeout(3000);
  const sc = await p.evaluate(() => {
    const s = VTT.Table._dbg().sc;
    return {
      name: s.name,
      walls: s.walls.filter(w => !w.door).length,
      doors: s.walls.filter(w => w.door).length,
      map: String(s.map || '').slice(0, 14),
      grid: s.grid.size,
    };
  });
  console.log('стол:', JSON.stringify(sc));
  // картинка карты на столе загружается (ссылка vttimg:// или data:)
  console.log(
    'картинка карты:',
    await p.evaluate(
      src =>
        new Promise(r => {
          const i = new Image();
          i.onload = () => r(i.naturalWidth + '×' + i.naturalHeight);
          i.onerror = () => r('не загрузилась');
          i.src = src;
        }),
      await p.evaluate(() => VTT.Table._dbg().sc.map)
    )
  );
  await p.screenshot({ path: path.join(__dirname, 'el-maps.png') });
  await app.close();
  console.log(errs.length ? errs.join('\n') : 'NO ERRORS');
  fs.rmSync(ud, { recursive: true, force: true });
  fs.rmSync(out, { recursive: true, force: true });
})();
