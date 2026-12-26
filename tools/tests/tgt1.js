// Выбор целей мышью (table-targets.js, решение автора 26.12.2026): Alt+щелчок по токену и по области, Alt+Shift — добавить,
// Alt+C — снять, Alt с движением по-прежнему двигает карту; кто целится — портрет или инициалы; игрок не отмечает тех,
// кого не видит. Запуск: сервер на 8765, затем node tools/tests/tgt1.js. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(async () => await go('table'));
  await p.waitForTimeout(2000);
  await p.evaluate(() => {
    const { sc } = VTT.Table._dbg(),
      ts = VTT.Table.now().ts,
      g = (sc.grid.size = 70);
    sc.w = g * 20;
    sc.h = g * 14;
    sc.walls = [];
    sc.drawings = [];
    const at = (id, name, x, y, o) => ({ id, name, x: g * x, y: g * y, size: 1, ...o });
    sc.tokens = [
      at('a', 'Герой', 3, 3, { pc: true }),
      at('b', 'Волк Серый', 7, 3, { side: 'enemy' }),
      at('c', 'Орк', 8, 4, { side: 'enemy' }),
      at('d', 'Засада', 8, 3, { side: 'enemy', hidden: true }),
      at('e', 'Далекий', 14, 9, { side: 'enemy' }),
    ];
    sc.templates = [{ shape: 'circle', pts: [g * 8, g * 4, g * 8 + g * 2.2, g * 4] }];
    Object.assign(ts.view, { x: 120, y: 60, s: 0.8 });
    ts.sel = null;
    ts.tgts = [];
    const f = document.querySelector('.tb-first');
    if (f) f.remove();
    VTT.Table.kit.draw();
  });
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const v = VTT.Table._dbg().view,
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.left + v.x + x * 70 * v.s, r.top + v.y + y * 70 * v.s];
      },
      [x, y]
    );
  const tg = () => p.evaluate(() => VTT.Table.now().ts.tgts.slice().sort().join());
  const altClick = async (x, y, shift) => {
    const q = await at(x, y);
    await p.keyboard.down('Alt');
    if (shift) await p.keyboard.down('Shift');
    await p.mouse.move(...q);
    await p.mouse.down();
    await p.mouse.up();
    if (shift) await p.keyboard.up('Shift');
    await p.keyboard.up('Alt');
    await p.waitForTimeout(80);
  };
  await altClick(14.5, 9.5);
  ok('Alt+щелчок по токену — цель', (await tg()) === 'e', await tg());
  await altClick(7.5, 3.5, true);
  ok('Alt+Shift+щелчок — еще одна цель', (await tg()) === 'b,e', await tg());
  await altClick(14.5, 9.5, true);
  ok('повторный щелчок с Shift снимает эту цель', (await tg()) === 'b', await tg());
  await altClick(8.1, 5.5);
  ok('Alt+щелчок по шаблону — все внутри, без скрытого', (await tg()) === 'b,c', await tg());
  await p.keyboard.press('Alt+c');
  ok('Alt+C снимает цели', (await tg()) === '');
  const v0 = await p.evaluate(() => VTT.Table._dbg().view.x);
  const q = await at(8.1, 5.5);
  await p.keyboard.down('Alt');
  await p.mouse.move(...q);
  await p.mouse.down();
  await p.mouse.move(q[0] + 80, q[1], { steps: 4 });
  await p.mouse.up();
  await p.keyboard.up('Alt');
  ok('Alt с движением двигает карту, целей нет', (await p.evaluate(() => VTT.Table._dbg().view.x)) - v0 > 60 && (await tg()) === '');
  await p.evaluate(() => {
    const { sc } = VTT.Table._dbg();
    sc.templates = [];
    sc.drawings = [{ id: 'z', type: 'rect', pts: [[70 * 13, 70 * 8], [70 * 17, 70 * 12]], color: '#5ee8dc', width: 2 }]; // prettier-ignore
    VTT.Table.kit.draw();
  });
  await altClick(13.4, 8.6);
  ok('Alt+щелчок по нарисованной зоне — все внутри', (await tg()) === 'e', await tg());
  const who = await p.evaluate(() => {
    const T = VTT.Table.kit,
      ts = VTT.Table.now().ts,
      sc = VTT.Table._dbg().sc,
      t = id => sc.tokens.find(q => q.id === id);
    ts.sel = t('a');
    T.multi.targets(['b']);
    const mine = T.targets.msg();
    VTT.Table.netTgts({ name: 'Вася Пупкин', color: '#ff8844', ids: ['b'], src: 'a' });
    const w = T.targets.who(t('b')).map(x => x.src);
    ts.sel = t('d');
    const hid = T.targets.msg().src;
    ts.sel = t('a');
    T.draw();
    return { mine, w, hid };
  });
  ok('по сети уходит, каким токеном целятся', who.mine.src === 'a' && who.mine.ids.join() === 'b', who.mine);
  ok('у цели видны оба целящихся', who.w.join() === 'a,a', who.w);
  ok('скрытый токен ведущего как целящийся не называется', who.hid === '');
  await p.screenshot({ path: process.env.SHOT || require('os').tmpdir() + '/tgt1.png' });
  // игрок: в тумане — не цель
  const pl = await p.evaluate(() => {
    const ts = VTT.Table.now().ts,
      sc = VTT.Table._dbg().sc,
      T = VTT.Table.kit,
      was = [ts.player, ts.netp];
    ts.player = ts.netp = true;
    const r = [T.targets.seen(sc.tokens.find(q => q.id === 'd')), T.targets.seen({ ...sc.tokens[1] })];
    [ts.player, ts.netp] = was;
    return r;
  });
  ok('игроку скрытый токен целью не сделать', pl[0] === false, pl);
  ok('без ошибок', !errs.length, errs);
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
