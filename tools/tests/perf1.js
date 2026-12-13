// Бюджеты быстродействия: запуск главной, лист GURPS со 100 навыками, окно подбора заклинаний, отрисовка стола с 300 токенами,
// Картограф с 2000 объектами (пан и зум). Выводит числа; падает, если бюджет превышен.
// Запуск (нужен сервер на 8765): node tools/tests/perf1.js [--json]
const { chromium } = require('playwright');
const BUD = { home: 2500, sheet: 1800, spells: 1500, draw: 8, mapFrame: 33, mapPaint: 250 }; // мс (мапа — средний кадр, 30 к/с)
(async () => {
  const b = await chromium.launch(),
    out = {};
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const W = ms => p.waitForTimeout(ms);
  // 1. запуск главной: от начала навигации до появления кнопки «Новый персонаж»
  const home = async () => {
    const t0 = Date.now();
    await p.goto('http://localhost:8765/index.html');
    await p.waitForSelector('[data-pick="new"]', { timeout: 20000 });
    return Date.now() - t0;
  };
  out.homeCold = await home();
  await p.evaluate(() => localStorage.clear());
  out.homeWarm =
    (await p.reload(),
    await (async () => {
      const t0 = Date.now();
      await p.waitForSelector('[data-pick="new"]');
      return Date.now() - t0;
    })());
  await W(800);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // 2. лист GURPS со 100 навыками
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await W(1800);
  await p.evaluate(async () => {
    const S = VTT.state.sys,
      L = (S.lib.skills || []).filter(s => !s.tech && !/@/.test(s.name)).slice(0, 100);
    delete VTT.state.char.wiz;
    VTT.state.char.data.skills = L.map(s => ({ ...JSON.parse(JSON.stringify(s)), points: 1 }));
    await api.charSave(VTT.state.char);
  });
  const t1 = Date.now();
  await p.click('[data-tab="sheet"]');
  await p.waitForSelector('.stabs');
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  out.sheet100 = Date.now() - t1;
  // 3. окно подбора заклинаний (все заклинания)
  const sp = await p.evaluate(async () => {
    const t = performance.now();
    VTT.SpellBrowse.open({ S: VTT.state.sys, c: VTT.state.char, mode: 'add' });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const ms = performance.now() - t;
    const rows = document.querySelectorAll('.sb-row').length;
    document.querySelector('#mdl') && document.querySelector('#mdl').remove();
    return { ms, rows };
  });
  out.spellBrowse = Math.round(sp.ms);
  out.spellRows = sp.rows;
  // 4. стол: 300 токенов, средняя отрисовка
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  const d = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const sc = TS.sc;
    for (let i = 0; i < 300; i++)
      sc.tokens.push({
        id: 'pf' + i,
        name: 'Т' + i,
        x: (i % 20) * 70,
        y: Math.floor(i / 20) * 70,
        size: 1,
        color: '#4da3ff',
        hp: { v: 10, max: 10 },
      });
    const draw = Table._dbg().drawNow;
    for (let i = 0; i < 5; i++) draw();
    const N = 60,
      t = performance.now();
    for (let i = 0; i < N; i++) draw();
    return (performance.now() - t) / N;
  });
  out.draw300 = Math.round(d * 100) / 100;
  // 5. Картограф: 2000 объектов, средний кадр при зуме колесом
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.evaluate(() => VTT.go('home'));
  await W(800);
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await W(800);
  await p.click('text=Боевая карта');
  await W(1500);
  const mm = await p.evaluate(async () => {
    const D = VTT.Maps._dbg(),
      L = D.M.layers.find(l => l.id === 'objects' || l.name === 'Объекты') || D.M.layers[1] || D.M.layers[0];
    for (let i = 0; i < 2000; i++)
      L.items.push({
        id: 'pm' + i,
        t: 'sprite',
        x: (i % 50) * 30 + 10,
        y: Math.floor(i / 50) * 30 + 10,
        s: 24,
        ic: 'u-dice',
        col: '#4da3ff',
      });
    D.paintNow();
    const svg = document.querySelector('.mm-svg');
    // полная перерисовка карты (каждая правка), средняя
    let t = performance.now();
    for (let i = 0; i < 8; i++) D.paintNow();
    const full = (performance.now() - t) / 8;
    // пан и зум колесом: кадры
    const frames = [];
    let last = performance.now();
    await new Promise(res => {
      let n = 0;
      const tick = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        if (svg)
          svg.dispatchEvent(
            new WheelEvent('wheel', { deltaY: n % 2 ? 100 : -100, clientX: 600, clientY: 400, bubbles: true, cancelable: true })
          );
        if (++n < 60) requestAnimationFrame(tick);
        else res();
      };
      requestAnimationFrame(tick);
    });
    return { full, frame: frames.slice(5).reduce((a, b) => a + b, 0) / (frames.length - 5) };
  });
  out.mapPaintFull = Math.round(mm.full * 10) / 10;
  out.mapFrame = Math.round(mm.frame * 10) / 10;
  out.errors = errs.length;
  console.log(JSON.stringify(out));
  let bad = [];
  if (out.homeCold > BUD.home) bad.push('главная ' + out.homeCold);
  if (out.sheet100 > BUD.sheet) bad.push('лист ' + out.sheet100);
  if (out.spellBrowse > BUD.spells) bad.push('подбор ' + out.spellBrowse);
  if (out.draw300 > BUD.draw) bad.push('стол ' + out.draw300);
  if (out.mapFrame > BUD.mapFrame) bad.push('карта кадр ' + out.mapFrame);
  if (out.mapPaintFull > BUD.mapPaint) bad.push('карта перерисовка ' + out.mapPaintFull);
  console.log(bad.length ? 'FAIL бюджеты: ' + bad.join('; ') : 'OK бюджеты соблюдены');
  console.log(errs.length ? 'FAIL ошибки страницы: ' + errs.join('; ') : 'OK без ошибок страницы');
  await b.close();
  process.exit(bad.length || errs.length ? 1 : 0);
})();
