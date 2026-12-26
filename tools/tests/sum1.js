// Призыв и превращение (table-summon.js; решения автора 26.12.2026 по Automated Evocations и Portal). Настоящая мышь.
// Запуск: сервер на 8765, node tools/tests/sum1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const { forPlayers } = require('../../net-view.js');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 500)));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    for (const [id, name, pet] of [
      ['cHero', 'Маг', null],
      ['cWolf', 'Волк', { owner: 'cHero', kind: 'pet' }],
    ]) {
      const S = await api.sysGet('gurps4');
      await api.charSave({ id, name, system: 'gurps4', data: VTT.GURPS4.blank(S), ...(pet ? { pet } : { petIds: ['cWolf'] }) });
    }
    await go('table');
    await Z(1200);
    window.TS = (await import('./table-state.js')).TS;
    window.T = VTT.Table.kit;
    const g = TS.sc.grid.size;
    await T.need(['cHero']);
    TS.mooks = [{ id: 'mk', name: 'Скелет', tok: { size: 1, hp: { v: 9, max: 9 }, dr: 2 } }];
    TS.sc.tokens = [
      { id: 'hero', name: 'Маг', charId: 'cHero', size: 1, x: g * 5, y: g * 5, vision: {}, light: {} },
      { id: 'orc', name: 'Орк', size: 1, x: g * 12, y: g * 9, hp: { v: 7, max: 10 }, vision: {}, light: {} },
    ];
    TS.sc.walls = [{ id: 'w', x1: g * 7, y1: g * 3, x2: g * 7, y2: g * 8 }];
    TS.sel = TS.sc.tokens[0];
    T.save();
    T.fit();
    T.draw();
    window.Sm = (await (await import('./lazy.js')).need('summon')).Summon;
  });
  // экранные координаты центра клетки
  const at = (cx, cy) =>
    ev(
      ([x, y]) => {
        const r = TS.cv.getBoundingClientRect(),
          g = TS.sc.grid.size;
        return [r.left + (x + 0.5) * g * TS.view.s + TS.view.x, r.top + (y + 0.5) * g * TS.view.s + TS.view.y];
      },
      [cx, cy]
    );
  const click = async (cx, cy) => {
    const [x, y] = await at(cx, cy);
    await p.mouse.move(x, y);
    await p.mouse.click(x, y);
    await p.waitForTimeout(250);
  };
  const toks = () =>
    ev(() => TS.sc.tokens.map(t => ({ n: t.name, x: t.x / TS.sc.grid.size, y: t.y / TS.sc.grid.size, s: t.sum, side: t.side })));
  await ev(() => Sm.open(TS.sel));
  await p.waitForTimeout(300);
  let r = await ev(() =>
    [...document.querySelectorAll('#mdl optgroup')].map(o => o.label + ':' + [...o.children].map(x => x.textContent).join())
  );
  ok('в списке спутник и заготовка', r.includes('Спутники:Волк') && r.includes('Заготовки:Скелет'), r);
  await p.selectOption('[data-su="who"]', 'm:mk');
  await p.fill('[data-su="n"]', '2');
  await p.fill('[data-su="r"]', '3');
  if (SH) await p.screenshot({ path: SH + '/sum-win.png' });
  await p.click('[data-sugo]');
  await p.waitForTimeout(300);
  await click(8, 5);
  await click(5, 11);
  r = (await toks()).length;
  ok('за стеной и дальше предела не ставится', r === 2, r);
  await click(5, 3);
  const [mx, my] = await at(4, 6);
  await p.mouse.move(mx, my);
  if (SH) await p.screenshot({ path: SH + '/sum-place.png' });
  await click(4, 6);
  r = await toks();
  ok('два скелета на выбранных клетках, свои призвавшему', r.length === 4 && r[2].x === 5 && r[2].y === 3 && r[3].x === 4 && r[3].y === 6 && r[3].s === 'hero' && r[3].side === 'ally', r); // prettier-ignore
  ok('после последнего карта снова обычная', await ev(() => !TS.placing && !document.querySelector('.tb-place')));
  await ev(() => void Sm.open(TS.sc.tokens[0]));
  await p.waitForTimeout(300);
  await p.selectOption('[data-su="who"]', 'c:cWolf');
  await p.fill('[data-su="r"]', '');
  await p.click('[data-sugo]');
  await p.waitForTimeout(500);
  await click(3, 3);
  await p.waitForTimeout(400);
  r = (await toks()).filter(t => t.n === 'Волк');
  ok('спутник поставлен своим листом', r.length === 1 && r[0].x === 3, r);
  await ev(() => void VTT.Pets.charOf('cWolf').then(VTT.Pets.toTable));
  await p.waitForTimeout(300);
  await click(4, 3);
  r = (await toks()).filter(t => t.n === 'Волк');
  ok('«На стол» у спутника: место щелчком, второй токен не появляется', r.length === 1 && r[0].x === 4, r);
  await ev(() => void Sm.open(TS.sc.tokens[0]));
  await p.waitForTimeout(300);
  await p.click('[data-sugo]');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  ok('Esc отменяет выбор места', await ev(() => !TS.placing && !document.querySelector('.tb-place')));
  r = await ev(() => ['3', '1d4', '2к6+1', 'абв', ''].map(s => Sm.count(s)));
  ok('число и бросок', r[0].n === 3 && r[1].n >= 1 && r[1].n <= 4 && r[2].n >= 3 && r[3] === null && r[4].n === 1, r);
  await ev(() => Sm.release(TS.sc.tokens[0]));
  ok('отпустить призванных', (await toks()).length === 2);
  // превращение
  r = await ev(async () => {
    const o = TS.sc.tokens[1],
      L = await Sm.choices(o),
      x = L.find(q => q.k === 'm:mk'),
      v = { name: 'Скелет', size: 2, img: '', fx: '' };
    await Sm.turn(o, x, { ...v, all: false });
    o.hp.v = 4;
    const a = { n: o.name, hp: o.hp.max, dr: o.dr };
    Sm.back(o);
    const b = { n: o.name, hp: o.hp.v, was: o.was, size: o.size };
    await Sm.turn(o, x, { ...v, all: true });
    const c = { n: o.name, hp: o.hp.max, dr: o.dr, x: o.x };
    o.hp.v = 1;
    o.x += TS.sc.grid.size;
    window.oo = JSON.parse(JSON.stringify({ scene: TS.sc }));
    Sm.back(o);
    return { a, b, c, d: { n: o.name, hp: o.hp.v, x: o.x - c.x, was: o.was }, g: TS.sc.grid.size };
  });
  ok('только облик: числа свои, раны остаются', r.a.n === 'Скелет' && r.a.hp === 10 && !r.a.dr && r.b.n === 'Орк' && r.b.hp === 4 && r.b.size === 1 && !r.b.was, r); // prettier-ignore
  ok('с числами: свои хиты вернулись, место сохранилось', r.c.hp === 9 && r.c.dr === 2 && r.d.n === 'Орк' && r.d.hp === 4 && r.d.x === r.g && !r.d.was, r); // prettier-ignore
  const pub = forPlayers(await ev(() => oo));
  ok('прежний облик игрокам не уходит', !JSON.stringify(pub).includes('Орк') && pub.scene.tokens[1].was === 1, pub.scene.tokens[1]);
  // просьбы игрока
  r = await ev(async () => {
    const { zoneAsk } = await import('./net-zone.js'),
      g = TS.sc.grid.size,
      go = async id => (zoneAsk({ id, charId: 'cHero', name: 'Игрок', sid: TS.sc.id }), await Z(500), TS.sc.tokens.filter(t => t.charId === 'cWolf').map(t => [t.x / g, t.y / g])); // prettier-ignore
    const a = await go(`pplace:cWolf:${4.5 * g},${4.5 * g}`),
      b = await go(`pplace:cWolf:${9.5 * g},${5.5 * g}`);
    const w = TS.sc.tokens.find(t => t.charId === 'cWolf');
    await Sm.turn(w, null, { name: 'Туман', size: 1, img: 'data:,', fx: '' });
    zoneAsk({ id: 'sback:' + w.id, charId: 'cOther', name: 'Чужой', sid: TS.sc.id });
    await Z(200);
    const c = w.name;
    zoneAsk({ id: 'sback:' + w.id, charId: 'cHero', name: 'Игрок', sid: TS.sc.id });
    await Z(300);
    return { a, b, c, d: w.name };
  });
  ok('игрок ставит спутника в точку; за стену — рядом с хозяином', r.a.join() === '4,4' && r.b.length === 1 && r.b[0][0] < 7, r);
  ok('облик возвращает только хозяин', r.c === 'Туман' && r.d === 'Волк', r);
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
