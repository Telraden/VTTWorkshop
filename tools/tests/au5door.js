// au5door: игрок открывает дверь только рядом с ней (решение автора 14.12.2026: «только в 1 клетке»; аудит 5, п. 10).
// Копия приложения из исходников — ведущий со столом; просьбу игрока («net:ev» типа zone) шлет главный процесс, как
// ее прислал бы сервер игры. Запуск: node tools/tests/au5door.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
const W = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-au5door-'));
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  try {
    const p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.evaluate(async () => (await VTT.go('table', {}), VTT.Table.openAll && VTT.Table.openAll()));
    await W(1500);
    // клетка 70 px; дверь — отрезок от (700, 0) до (770, 0); токен персонажа pc1 вдали, токен pc2 у двери
    const sid = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      Object.assign(sc.grid, { size: 70 });
      sc.tokens.push(
        { id: 'far', name: 'Далекий', charId: 'pc1', x: 700, y: 280, size: 1 },
        { id: 'near', name: 'Рядом', charId: 'pc2', x: 700, y: 0, size: 1 }
      );
      sc.walls.push({ id: 'd1', x1: 700, y1: 0, x2: 770, y2: 0, door: true, open: false });
      return sc.id;
    });
    const zone = (charId, name) =>
      app.evaluate(
        ({ BrowserWindow }, m) => BrowserWindow.getAllWindows().forEach(w => w.webContents.send('net:ev', { ...m, type: 'zone' })),
        { id: 'door:d1', sid, charId, name }
      );
    const open = () => p.evaluate(() => VTT.Table._dbg().sc.walls.find(w => w.id === 'd1').open);
    await zone('pc1', 'Далекий');
    await W(500);
    ok('игрок в 4 клетках от двери ее не открывает', !(await open()));
    await zone('', 'Без персонажа');
    await W(500);
    ok('игрок без персонажа на сцене дверь не открывает', !(await open()));
    await zone('pc2', 'Рядом');
    await W(500);
    ok('игрок у самой двери ее открывает', await open());
    // соседняя клетка сбоку от двери (касается ее угла) — тоже рядом
    await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      sc.tokens.find(t => t.id === 'near').x = 770;
      sc.tokens.find(t => t.id === 'near').y = 0;
    });
    await zone('pc2', 'Рядом');
    await W(500);
    ok('из клетки сбоку от двери — закрывает', !(await open()));
    // через клетку — уже далеко
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(t => t.id === 'near');
      t.x = 700;
      t.y = 70;
    });
    await zone('pc2', 'Рядом');
    await W(500);
    ok('через клетку от двери — не открывает', !(await open()));
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await app.close().catch(() => 0);
    fs.rmSync(ud, { recursive: true, force: true });
  }
  console.log(bad ? `au5door: ошибок ${bad}` : 'au5door: ALL OK');
  process.exit(bad ? 1 : 0);
})();
