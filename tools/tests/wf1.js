// wf1: плавающие окна — общий механизм win-float.js (14.12.2026): перетаскивание за заголовок, размер за любой край и угол
// (окно у низа растет вверх), ручка в углу, наименьший размер, окно не заходит под шапку и не вылезает за экран (и после
// смены размера окна), место и размер помнятся, двойной щелчок по заголовку — размер по умолчанию, Alt+стрелки.
// Окна: книга (профессии АвПП), быстрый лист, Компендиум, «Звук», «Свободный бросок», лавка (боковая панель).
// Запуск (нужен сервер на 8765): node tools/tests/wf1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 300)));
  };
  const W = (ms = 300) => p.waitForTimeout(ms);
  const box = sel =>
    p.$eval(sel, e => {
      const r = e.getBoundingClientRect();
      return {
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
        r: Math.round(r.right),
        b: Math.round(r.bottom),
      };
    });
  const hdrB = () => p.evaluate(() => Math.round(document.querySelector('header.top').getBoundingClientRect().bottom));
  const dragBy = async (x, y, dx, dy) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 });
    await p.mouse.move(x + dx, y + dy, { steps: 3 });
    await p.mouse.up();
    await W(150);
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  ok(
    'окна подключены',
    await p.evaluate(() =>
      ['quick', 'book', 'mini', 'lore', 'party-notes', 'journal', 'roll', 'tray', 'comp', 'music', 'shop', 'cheat', 'calendar'].every(n =>
        VTT.WinFloat.names().includes(n)
      )
    ),
    await p.evaluate(() => VTT.WinFloat.names().join(','))
  );
  // персонаж АвПП — книга профессий
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  const cid = await p.evaluate(() => VTT.state.char.id);
  await p.evaluate(id => VTT.ProfWin.open({ dataset: { cid: id } }), cid);
  await p.waitForSelector('.bf-win.wf', { timeout: 5000 }).catch(() => null);
  await W(400);
  ok('книга профессий — плавающее окно', !!(await p.$('.bf-win.wf')));
  let r0 = await box('.bf-win');
  // перетаскивание за заголовок
  await dragBy(r0.x + 120, r0.y + 14, -60, 40);
  let r1 = await box('.bf-win');
  ok('за заголовок — двигается', Math.abs(r1.x - (r0.x - 60)) <= 2 && Math.abs(r1.y - (r0.y + 40)) <= 2, JSON.stringify([r0, r1]));
  // вверх за шапку — не заходит
  await dragBy(r1.x + 120, r1.y + 14, 0, -600);
  r1 = await box('.bf-win');
  const hb = await hdrB();
  ok('выше шапки не заходит', r1.y === hb, JSON.stringify([r1, hb]));
  // прижать к низу и тянуть верхний край вверх: окно растет вверх, низ на месте
  await p.evaluate(() => {
    const w = document.querySelector('.bf-win');
    w.style.height = '400px';
    w.style.maxHeight = 'none';
    w.style.top = innerHeight - 400 + 'px';
  });
  await W(200);
  r0 = await box('.bf-win');
  await dragBy(r0.x + r0.w / 2, r0.y + 3, 0, -150);
  r1 = await box('.bf-win');
  ok('верхний край вверх — окно выше, низ на месте', r1.h === r0.h + 150 && r1.b === r0.b, JSON.stringify([r0, r1]));
  // левый край, угол «юго-запад»
  r0 = r1;
  await dragBy(r0.x + 3, r0.y + r0.h / 2, -50, 0);
  r1 = await box('.bf-win');
  ok('левый край влево — шире, правый край на месте', r1.w === r0.w + 50 && r1.r === r0.r, JSON.stringify([r0, r1]));
  r0 = r1;
  await dragBy(r0.x + 3, r0.b - 3, 40, -40);
  r1 = await box('.bf-win');
  ok('угол «юго-запад» — уже и ниже', r1.w === r0.w - 40 && r1.h === r0.h - 40 && r1.r === r0.r && r1.y === r0.y, JSON.stringify([r0, r1]));
  // курсор над краем
  await p.mouse.move(r1.r - 3, r1.y + r1.h / 2);
  await W(80);
  ok('курсор над правым краем — «влево-вправо»', await p.evaluate(() => document.documentElement.classList.contains('wf-cur-e')));
  // ручка угла
  const g = await p.evaluate(() => {
    const g = [...document.querySelectorAll('.wf-grip')].find(x => x._wfFor === document.querySelector('.bf-win'));
    if (!g || g.hidden) return null;
    const r = g.getBoundingClientRect();
    return { x: r.left + 6, y: r.top + 6 };
  });
  ok(
    'ручка в правом нижнем углу видна',
    !!g && Math.abs(g.x - (r1.r - 8)) <= 3 && Math.abs(g.y - (r1.b - 8)) <= 3,
    JSON.stringify([g, r1])
  );
  // наименьший размер: тянем ручку далеко внутрь
  if (g) await dragBy(g.x, g.y, -2000, -2000);
  r1 = await box('.bf-win');
  ok('не меньше наименьшего размера (420 × 320)', r1.w === 420 && r1.h === 320, JSON.stringify(r1));
  // память: закрыть и открыть
  await p.keyboard.press('Escape');
  await W(300);
  await p.evaluate(id => VTT.ProfWin.open({ dataset: { cid: id } }), cid);
  await p.waitForSelector('.bf-win.wf');
  await W(500);
  const r2 = await box('.bf-win');
  ok(
    'закрыть и открыть — место и размер те же',
    r2.x === r1.x && r2.y === r1.y && r2.w === r1.w && r2.h === r1.h,
    JSON.stringify([r1, r2])
  );
  // двойной щелчок по заголовку — размер по умолчанию
  await p.dblclick('.bf-win .qw-h .qw-nm');
  await W(300);
  const r3 = await box('.bf-win');
  ok(
    'двойной щелчок по заголовку — размер по умолчанию',
    r3.w > 420 && r3.h > 320 && (await p.$eval('.bf-win', e => e.style.width === '')),
    JSON.stringify(r3)
  );
  // Alt+стрелки
  await p.focus('.bf-win .qw-h button');
  await p.keyboard.press('Alt+ArrowLeft');
  await W(100);
  const r4 = await box('.bf-win');
  ok(
    'Alt+← — окно влево на 20 (не «Назад»)',
    r4.x === Math.max(0, r3.x - 20) && (await p.evaluate(() => VTT.state.view)) === 'char',
    JSON.stringify([r3, r4])
  );
  await p.keyboard.press('Alt+Shift+ArrowDown');
  await W(100);
  const r5 = await box('.bf-win');
  ok('Alt+Shift+↓ — выше на 20', r5.h === r4.h + 20 || r5.b === (await p.evaluate(() => innerHeight)), JSON.stringify([r4, r5]));
  // окно приложения уже — окно остается на экране
  await p.evaluate(() => {
    const w = document.querySelector('.bf-win');
    w.style.left = innerWidth - w.offsetWidth - 5 + 'px';
  });
  await p.setViewportSize({ width: 1000, height: 700 });
  await W(500);
  const r6 = await box('.bf-win');
  ok(
    'окно приложения меньше — окно целиком на экране и ниже шапки',
    r6.x >= 0 && r6.r <= 1000 && r6.b <= 700 && r6.y >= (await hdrB()),
    JSON.stringify(r6)
  );
  await p.setViewportSize({ width: 1440, height: 900 });
  await W(300);
  await p.keyboard.press('Escape');
  await W(300);
  // быстрый лист
  await p.evaluate(id => VTT.Quick && VTT.Quick.win(id), cid);
  await p.waitForSelector('.qwin[data-qcid].wf', { timeout: 4000 }).catch(() => null);
  ok('быстрый лист — плавающее окно', !!(await p.$('.qwin[data-qcid].wf')));
  if (await p.$('.qwin[data-qcid].wf')) {
    const q0 = await box('.qwin[data-qcid]');
    await dragBy(q0.x + 60, q0.y + 12, -100, 30);
    const q1 = await box('.qwin[data-qcid]');
    ok(
      'быстрый лист двигается за заголовок',
      Math.abs(q1.x - (q0.x - 100)) <= 2 && Math.abs(q1.y - (q0.y + 30)) <= 2,
      JSON.stringify([q0, q1])
    );
    await dragBy(q1.x + q1.w / 2, q1.b - 3, 0, -60);
    const q2 = await box('.qwin[data-qcid]');
    ok('быстрый лист — нижний край тянется', q2.h === q1.h - 60 && q2.y === q1.y, JSON.stringify([q1, q2]));
    ok('быстрый лист: родного уголка resize нет', (await p.$eval('.qwin[data-qcid]', e => getComputedStyle(e).resize)) === 'none');
  }
  // Компендиум
  await p.keyboard.press('Control+q');
  await p.waitForSelector('#mdl .mdl-b.wf', { timeout: 4000 }).catch(() => null);
  ok('Компендиум — плавающее окно', !!(await p.$('#mdl .mdl-b.wf')));
  if (await p.$('#mdl .mdl-b.wf')) {
    // сначала меньше: правый и нижний края
    let c = await box('#mdl .mdl-b');
    await dragBy(c.r - 3, c.y + c.h / 2, -400, 0);
    await dragBy(c.x + 200, c.b - 3, 0, -300);
    const c0 = await box('#mdl .mdl-b');
    ok('Компендиум: размер за края', c0.w === c.w - 400 && c0.h === c.h - 300, JSON.stringify([c, c0]));
    const h2 = await box('#mdl .mdl-b h2');
    await dragBy(h2.x + 20, h2.y + 8, 80, 30);
    const c1 = await box('#mdl .mdl-b');
    ok(
      'Компендиум двигается за заголовок',
      Math.abs(c1.x - (c0.x + 80)) <= 2 && Math.abs(c1.y - (c0.y + 30)) <= 2,
      JSON.stringify([c0, c1])
    );
    ok('Компендиум остается открытым', !!(await p.$('#mdl')));
    await p.keyboard.press('Escape');
    await W(300);
    await p.keyboard.press('Control+q');
    await p.waitForSelector('#mdl .mdl-b.wf');
    await W(400);
    const c2 = await box('#mdl .mdl-b');
    ok('Компендиум открывается на том же месте', c2.x === c1.x && c2.y === c1.y, JSON.stringify([c1, c2]));
    await p.keyboard.press('Escape');
    await W(300);
  }
  // «Свободный бросок»
  await p.click('#trayBtn');
  await W(400);
  ok('«Свободный бросок» — плавающее окно', !!(await p.$('#tray.wf:not([hidden])')));
  if (await p.$('#tray.wf:not([hidden])')) {
    const t0 = await box('#tray');
    await dragBy(t0.x + 60, t0.y + 14, -200, 40);
    const t1 = await box('#tray');
    ok(
      '«Свободный бросок» двигается за заголовок',
      Math.abs(t1.x - (t0.x - 200)) <= 2 && Math.abs(t1.y - (t0.y + 40)) <= 2,
      JSON.stringify([t0, t1])
    );
    await p.click('#trayBtn');
    await W(200);
  }
  // лавка: боковая панель — ширина за левый край, страница сдвигается
  await p.evaluate(() => VTT.go('char', { charId: VTT.state.char.id, tab: 'sheet' }));
  await W(1200);
  const shop = await p.$('[data-shopgo]');
  if (shop) {
    await shop.click();
    await p.waitForSelector('#cpSide.wf', { timeout: 4000 }).catch(() => null);
    await W(400);
    const s0 = await box('#cpSide');
    await dragBy(s0.x + 3, s0.y + 300, -120, 0);
    const s1 = await box('#cpSide');
    const mr = await p.evaluate(() => getComputedStyle(document.querySelector('#view')).marginRight);
    ok(
      'лавка: левый край — шире, у правого края, страница сдвинулась',
      s1.w === s0.w + 120 && s1.r === s0.r && parseInt(mr, 10) === s1.w,
      JSON.stringify([s0, s1, mr])
    );
  } else ok('лавка открывается с листа', false);
  // шпаргалка
  await p.evaluate(() => VTT.Cheat && VTT.Cheat.open && VTT.Cheat.open());
  await p.waitForSelector('.cs-win.wf', { timeout: 4000 }).catch(() => null);
  ok('шпаргалка — плавающее окно', !!(await p.$('.cs-win.wf')));
  if (await p.$('.cs-win.wf')) {
    const h0 = await box('.cs-win');
    await dragBy(h0.x + 3, h0.y + h0.h / 2, -40, 0);
    const h1 = await box('.cs-win');
    ok('шпаргалка: левый край тянется', h1.w === h0.w + 40 && h1.r === h0.r, JSON.stringify([h0, h1]));
  }
  // окно с размером через right/bottom (как экран ведущего): после перетаскивания размер прежний
  await p.evaluate(() => {
    const w = document.createElement('div');
    w.id = 'wfRB';
    w.style.cssText = 'position:fixed;left:120px;top:140px;right:120px;bottom:60px;background:#123;z-index:80';
    w.innerHTML = '<div class="wfrb-h" style="height:28px">Окно</div><p>мало текста</p>';
    VTT.WinFloat.register({ name: 'wftest', sel: '#wfRB', head: '.wfrb-h', key: 'wftest', min: [200, 150] });
    document.body.append(w);
  });
  await p.waitForSelector('#wfRB.wf', { timeout: 3000 }).catch(() => null);
  {
    const b0 = await box('#wfRB');
    await dragBy(b0.x + 40, b0.y + 12, -30, -20);
    const b1 = await box('#wfRB');
    ok(
      'окно с right/bottom: после перетаскивания размер прежний, место сдвинуто',
      b1.w === b0.w && b1.h === b0.h && b1.x === b0.x - 30 && b1.y === b0.y - 20,
      JSON.stringify([b0, b1])
    );
    await p.evaluate(() => document.getElementById('wfRB').remove());
  }
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nwf1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
