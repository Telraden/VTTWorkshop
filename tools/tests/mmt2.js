// mmt2: кнопка «На стол» Картографа (замечание автора 13.12.2026: «не работает»). Причина: стол с открытой кампанией
// показывает только сцены этой кампании, а сцена из Картографа создавалась «без кампании» — стол оставался на прежней сцене.
// Проверяется: без кампании, с кампанией (сцена в кампании стола и открыта), недописанное сохранение стола не стирает
// новую сцену. Снимок стола с картой — notes/shots/mmt2-table.png.
// Запуск (нужен сервер на 8765): node tools/tests/mmt2.js
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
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
  const tb = () =>
    p.evaluate(() => {
      const D = VTT.Table._dbg();
      return {
        view: document.body.dataset.view,
        name: D.sc.name,
        camp: D.ts.store.camp || '',
        scCamp: D.sc.camp || '',
        mapId: D.sc.mapId || '',
        n: D.ts.store.scenes.length,
      };
    });
  // новая карта в Картографе и «На стол»
  const toTable = async (kind, gen) => {
    await p.evaluate(() => VTT.go('maps'));
    await W(800);
    await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
    await p.click(`text=${kind}`);
    await W(1300);
    // подземелье генератором: на снимке видны комнаты, стены и двери
    if (gen) {
      await p.click('[data-mmgenfold]');
      await p.click('[data-mmgen="new"]');
      await W(600);
    }
    await p.click('[data-mmex="table"]');
    await W(2500);
  };
  // 1. без кампании
  await toTable('Боевая карта');
  let t = await tb();
  ok('без кампании: открыт стол со сценой карты', t.view === 'table' && t.name === 'Боевая карта' && !!t.mapId, JSON.stringify(t));
  // 2. стол с кампанией
  const camp = await p.evaluate(async () => {
    await VTT.Lore.load();
    const B = VTT.Lore.newCampaign('Поход', 'fom2');
    VTT.Lore.persist();
    return B.id;
  });
  await p.evaluate(c => VTT.go('table', { tableCamp: c }), camp);
  await W(1500);
  t = await tb();
  ok('стол открыт с кампанией', t.camp === camp && t.name === 'Первая сцена', JSON.stringify(t));
  await toTable('Подземелье', true);
  t = await tb();
  ok('с кампанией: на столе сцена карты', t.name === 'Подземелье' && !!t.mapId, JSON.stringify(t));
  ok('сцена карты — в кампании стола', t.scCamp === camp && t.camp === camp, JSON.stringify(t));
  const names = await p.evaluate(() => VTT.Table._dbg().ts.store.scenes.map(s => s.name));
  ok('сцена карты добавлена один раз', names.filter(n => n === 'Подземелье').length === 1, names.join(', '));
  const walls = await p.evaluate(() => VTT.Table._dbg().sc.walls.length);
  ok('у сцены подземелья есть стены', walls > 0, walls);
  await p.click('[data-tfit]').catch(() => {});
  await W(600);
  await p.screenshot({ path: path.join(__dirname, '..', '..', 'notes', 'shots', 'mmt2-table.png') });
  // 3. недописанное сохранение стола (таймер 600 мс) не стирает новую сцену
  await p.evaluate(() => VTT.go('maps'));
  await W(800);
  await p.click('text=Боевая карта');
  await W(1300);
  await p.evaluate(() => {
    const D = VTT.Table._dbg();
    D.sc.name = 'Сцена*';
    VTT.Table.kit.save();
  });
  await p.click('[data-mmex="table"]');
  await W(2500);
  const disk = await p.evaluate(async () => {
    const s = await VTT.Parts.load('table', 'scenes');
    return s.scenes.map(x => x.name);
  });
  ok(
    'после «На стол» при недописанном сохранении стола сцена на диске',
    disk.filter(n => n === 'Боевая карта').length === 2,
    disk.join(', ')
  );
  ok('и само недописанное сохранение стола не потеряно', disk.includes('Сцена*'), disk.join(', '));
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED ' + res.filter(x => !x).length);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
