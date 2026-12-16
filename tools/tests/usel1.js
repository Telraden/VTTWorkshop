// Снятие выбора (ui-select.js, решение автора 15.12.2026): повторное нажатие на выбранное, щелчок по пустому месту и Esc.
// Стол (токен), главная (карточки персонажей), «Макет» (блок), книга заклинаний (заклинание).
// Запуск (нужен сервер на 8765): node tools/tests/usel1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = ms => p.waitForTimeout(ms);
  let pass = 0,
    all = 0;
  const ok = (name, c, info) => {
    all++;
    if (c) pass++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + info));
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
  // ---------- стол: токен ----------
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const pos = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      g = TS.sc.grid.size;
    TS.sc.tokens = [{ id: 'usel-t', name: 'Статист', x: g * 3, y: g * 3, size: 1, hp: { v: 10, max: 10 }, conds: [] }];
    TS.sel = null;
    VTT.Table.kit.draw();
    const cv = document.querySelector('.tb-cv'),
      r = cv.getBoundingClientRect(),
      v = TS.view;
    return {
      x: r.left + v.x + g * 3.5 * v.s,
      y: r.top + v.y + g * 3.5 * v.s,
      ex: r.left + v.x + g * 8.5 * v.s,
      ey: r.top + v.y + g * 3.5 * v.s,
    };
  });
  const tsel = () => p.evaluate(async () => ((await import('./table-state.js')).TS.sel || {}).id || null);
  // между щелчками больше 400 мс — не двойной щелчок
  await p.mouse.click(pos.x, pos.y);
  await W(600);
  ok('стол: щелчок выбирает токен', (await tsel()) === 'usel-t');
  await p.mouse.click(pos.x, pos.y);
  await W(600);
  ok('стол: повторный щелчок по выбранному снимает выбор', (await tsel()) === null);
  await p.mouse.click(pos.x, pos.y);
  await W(600);
  await p.keyboard.press('Escape');
  await W(300);
  ok('стол: Esc снимает выбор', (await tsel()) === null);
  await p.mouse.click(pos.x, pos.y);
  await W(600);
  await p.mouse.click(pos.ex, pos.ey);
  await W(300);
  ok('стол: щелчок по пустому месту снимает выбор', (await tsel()) === null);
  // перетаскивание выбранного токена выбор не снимает
  await p.mouse.click(pos.x, pos.y);
  await W(600);
  await p.mouse.move(pos.x, pos.y);
  await p.mouse.down();
  await p.mouse.move(pos.x + 60, pos.y, { steps: 5 });
  await p.mouse.up();
  await W(300);
  ok('стол: перетаскивание выбранного выбор оставляет', (await tsel()) === 'usel-t');
  // ---------- главная: карточки ----------
  await p.evaluate(async () => {
    for (const [id, n] of [
      ['usel-a', 'Выбор А'],
      ['usel-b', 'Выбор Б'],
    ])
      await api.charSave({
        id,
        name: n,
        system: 'gurps4',
        data: { attrs: {}, traits: [], skills: [], equip: [] },
        updated: new Date().toISOString(),
      });
    VTT.go('home');
  });
  await W(1500);
  const hsel = () => p.$$eval('#clist .citem.sel', x => x.length);
  const pick = async () => {
    await p.check('#clist [data-csel="usel-a"]');
    await W(300);
  };
  await pick();
  ok('главная: флажок выбирает карточку', (await hsel()) === 1);
  const gap = await p.evaluate(() => {
    const L = document.getElementById('clist'),
      r = L.getBoundingClientRect(),
      c = [...L.querySelectorAll('.citem')].pop().getBoundingClientRect();
    // под последней карточкой или справа от нее — пустое место списка
    return c.bottom + 6 < r.bottom ? { x: r.left + r.width / 2, y: c.bottom + 4 } : { x: r.right - 4, y: r.bottom - 4 };
  });
  const hit = await p.evaluate(g => {
    const el = document.elementFromPoint(g.x, g.y);
    return !!(el && document.getElementById('clist').contains(el) && !el.closest('.citem'));
  }, gap);
  if (hit) {
    await p.mouse.click(gap.x, gap.y);
    await W(300);
    ok('главная: щелчок по пустому месту списка снимает выбор', (await hsel()) === 0);
  } else {
    // пустого места в видимой части нет — тот же щелчок по самому списку
    await p.evaluate(() => document.getElementById('clist').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await W(300);
    ok('главная: щелчок по пустому месту списка снимает выбор', (await hsel()) === 0);
  }
  await pick();
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Escape');
  await W(300);
  ok('главная: Esc снимает выбор', (await hsel()) === 0);
  await pick();
  await p.click('#clist [data-csel="usel-a"]');
  await W(300);
  ok('главная: повторное нажатие на флажок снимает выбор', (await hsel()) === 0);
  // ---------- «Макет»: блок ----------
  await p.evaluate(() => VTT.go('char', { charId: 'usel-a', tab: 'layout' }));
  await W(1500);
  const scr = await p.$('.ted-seg [data-kind="screen"]');
  if (scr) {
    await scr.click();
    await W(1200);
  }
  const lsel = () => p.$$eval('.ted-stage .w.sel', x => x.length);
  const blk = '.ted-c .w[data-wid] >> nth=1';
  await p.click(blk);
  await W(400);
  ok('макет: щелчок выбирает блок', (await lsel()) === 1);
  await p.click(blk);
  await W(400);
  ok('макет: повторный щелчок по выбранному снимает выбор', (await lsel()) === 0);
  await p.click(blk);
  await W(400);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Escape');
  await W(400);
  ok('макет: Esc снимает выбор', (await lsel()) === 0);
  // ---------- книга заклинаний ----------
  await p.evaluate(async () => {
    const { GURPS4 } = await import('./engine-gurps.js'),
      S = await VTT.Sys.get('gurps4'),
      L = S.lib,
      sp = L.spells
        .filter(s => !(s.prereqs || s.prereq))
        .slice(0, 6)
        .map(s => JSON.parse(JSON.stringify(s))),
      d = { total: 200, attrs: { iq: 4 }, traits: [], skills: [], spells: sp, equip: [], conds: [] };
    GURPS4.calc(d);
    await api.charSave({ id: 'usel-m', name: 'Маг выбора', system: 'gurps4', data: d, updated: new Date().toISOString() });
    VTT.go('char', { charId: 'usel-m', tab: 'sheet' });
  });
  await W(1500);
  const opened = await p.evaluate(async () => {
    // книга заклинаний грузится лениво (app/lazy.js, «books», 17.12.2026): сначала модуль, потом окно
    await (await import('./lazy.js')).need('books');
    const { BookFrame } = await import('./book-frame.js');
    BookFrame.open('spells', { ch: VTT.state.char });
    return true;
  });
  await W(900);
  const sbOn = () => p.$$eval('.bf-win .sb-cell.on', x => x.length);
  const cell = '.bf-win .sb-cell >> nth=0';
  if (opened && (await p.$('.bf-win .sb-cell'))) {
    await p.click(cell);
    await W(500);
    ok('книга заклинаний: щелчок выбирает', (await sbOn()) === 1);
    await p.click(cell);
    await W(500);
    ok('книга заклинаний: повторный щелчок снимает выбор', (await sbOn()) === 0);
    await p.click(cell);
    await W(500);
    const g = await p.evaluate(() => {
      const G = document.querySelector('.bf-win .bf-grid'),
        r = G.getBoundingClientRect(),
        L = [...G.querySelectorAll('.sb-cell')].pop().getBoundingClientRect();
      return { x: r.right - 6, y: Math.min(r.bottom - 6, L.bottom + 30) };
    });
    const free = await p.evaluate(g => {
      const el = document.elementFromPoint(g.x, g.y);
      return !!(el && el.closest('.bf-grid') && !el.closest('.sb-cell'));
    }, g);
    if (free) {
      await p.mouse.click(g.x, g.y);
      await W(500);
      ok('книга заклинаний: щелчок по пустому месту страницы снимает выбор', (await sbOn()) === 0);
    } else ok('книга заклинаний: пустое место на странице найдено', false, JSON.stringify(g));
  } else ok('книга заклинаний открылась', false);
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await p.evaluate(async () => {
    for (const id of ['usel-a', 'usel-b', 'usel-m']) await api.charDelete(id).catch(() => {});
  });
  console.log(`usel1: ${pass} из ${all}`);
  await b.close();
  process.exit(pass === all ? 0 : 1);
})();
