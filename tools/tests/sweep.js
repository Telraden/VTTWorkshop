// Обход стола со снимками (для глаз): дом с обстановкой, контейнер, вещи на полу, эффекты, панели, Картограф.
// Запуск (нужен сервер на 8765): node tools/tests/sweep.js [ширина]   Снимки — tools/tests/sweep-*.png
const { chromium } = require('playwright');
const W = Number(process.argv[2]) || 1440;
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: W, height: W < 800 ? 844 : 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const shot = async n => {
    await p.waitForTimeout(500);
    await p.screenshot({ path: `tools/tests/sweep-${W}-${n}.png` });
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  await shot('01-table');
  try {
    // дом
    await p.evaluate(async () => {
      const { HouseGen } = await import('./house-gen.js');
      const T = VTT.Table._dbg(),
        sc = T.sc,
        g = sc.grid.size;
      sc.csys = 'gurps4';
      const H = HouseGen.buildHouse('tavern', [g * 2, g * 2, g * 16, g * 12], g, { style: 'wood', wall: 'wood', seed: 'sw' });
      sc.drawings = [...H.drawings, ...(sc.drawings || [])];
      sc.walls.push(...H.walls);
      sc.tokens.push(...H.tokens);
      sc.tokens.push({ id: 'h1', name: 'Герой', x: g * 4, y: g * 4, size: 1, hp: { v: 10, max: 10 }, pc: true });
      VTT.Table.kit.save();
      VTT.Table.kit.panel();
      VTT.Table.kit.draw();
    });
    await shot('02-house');
    const info = await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      return {
        tokens: sc.tokens.length,
        walls: sc.walls.length,
        draw: (sc.drawings || []).length,
        props: sc.tokens.filter(t => t.prop).map(t => t.prop.id),
      };
    });
    console.log('дом:', JSON.stringify(info).slice(0, 600));
    // выбрать сундук или полку
    const cont = await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc,
        t = sc.tokens.find(t => t.prop && /chest|bookshelf|wardrobe/.test(t.prop.id));
      if (!t) return null;
      VTT.Table._dbg().sel && VTT.Table._dbg().sel(t.id);
      return t.id;
    });
    console.log('контейнер', cont);
    // правая панель: все вкладки
    for (const tab of ['scenes', 'actors', 'combat', 'journal', 'chat', 'settings']) {
      const ok = await p.evaluate(t => {
        const el = document.querySelector(`[data-ttab="${t}"]`);
        el && el.click();
        return !!el;
      }, tab);
      if (ok) await shot('03-side-' + tab);
    }
  } catch (e) {
    errs.push('SW ' + e.message.slice(0, 300));
  }
  // Картограф
  try {
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(1500);
    await shot('04-mapmaker');
  } catch (e) {
    errs.push('MM ' + e.message.slice(0, 200));
  }
  console.log(errs.length ? 'ОШИБКИ:\n' + errs.join('\n') : 'ошибок нет');
  await b.close();
})();
