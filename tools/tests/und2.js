// Сброс тумана и очистка боя без вопроса: всплывающее «… Ctrl+Z — вернуть», Ctrl+Z возвращает разведанное и встречу (0.041b).
// Запуск (нужен сервер на 8765): node tools/tests/und2.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [],
    dialogs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => (dialogs.push(d.message()), d.dismiss()));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + info);
  };
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  await p.click('#goHome').catch(() => {});
  await p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]'));
  await W(1200);
  // нажать кнопку стола так, как ее нажал бы человек: общий обработчик щелчков стола
  const press = attrs =>
    p.evaluate(a => {
      const btn = document.createElement('button');
      btn.type = 'button';
      Object.assign(btn.dataset, a);
      btn.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;opacity:0';
      document.querySelector('.tb').appendChild(btn);
      btn.click();
      setTimeout(() => btn.remove(), 300);
    }, attrs);
  const undo = async () => {
    await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await p.keyboard.press('Control+z');
    await W(500);
  };
  const toastT = () => p.textContent('#toast').catch(() => '');
  // ---------- туман: разведанное есть, сброс без вопроса, Ctrl+Z возвращает ----------
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    c.getContext('2d').fillRect(0, 0, 4, 4);
    TS.sc.fog = true;
    TS.sc.explored = c.toDataURL('image/png');
    TS.sc.expTok = { t1: TS.sc.explored };
    TS.expC = null;
    VTT.Table.kit.save();
  });
  // сохранение стола с отметкой в истории идет через 0,6 с после правки
  await W(900);
  await press({ tfogreset: '1' });
  await W(500);
  const f1 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { ex: !!TS.sc.explored, tok: Object.keys(TS.sc.expTok || {}).length, r: TS.sc.expReset };
  });
  ok('туман: сброшен без вопроса', !dialogs.length && !f1.ex && !f1.tok && f1.r === 1, JSON.stringify(f1) + ' ' + dialogs.join('|'));
  ok('туман: «Туман сброшен. Ctrl+Z — вернуть»', /Туман сброшен\. Ctrl\+Z — вернуть/.test(await toastT()), await toastT());
  await undo();
  const f2 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { ex: !!TS.sc.explored && /^data:image/.test(TS.sc.explored), tok: Object.keys(TS.sc.expTok || {}), r: TS.sc.expReset || 0 };
  });
  ok('туман: Ctrl+Z вернул разведанное', f2.ex && f2.tok.includes('t1') && !f2.r, JSON.stringify(f2));
  // ---------- бой: встреча с очередью, очистка без вопроса, Ctrl+Z возвращает ----------
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'u1', name: 'Орк', x: g * 3, y: g * 3, size: 1, hp: { v: 10, max: 10 } });
    TS.sc.tokens.push({ id: 'u2', name: 'Гном', x: g * 5, y: g * 3, size: 1, hp: { v: 10, max: 10 } });
    TS.sc.combat = {
      on: true,
      round: 3,
      mode: 'pass',
      list: [
        { tid: 'u1', side: 'foe', acted: false },
        { tid: 'u2', side: 'pc', acted: false },
      ],
      active: 'u1',
    };
    VTT.Table.kit.save();
    VTT.Table.kit.panel && VTT.Table.kit.panel();
    VTT.Table.kit.draw();
  });
  // сохранение стола с отметкой в истории идет через 0,6 с после правки
  await W(900);
  await press({ tenc: 'del' });
  await W(500);
  const c1 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const C = TS.sc.combat || {};
    return { on: !!C.on, n: (C.list || []).length, round: C.round };
  });
  ok('бой: очищен без вопроса', !dialogs.length && !c1.on && !c1.n, JSON.stringify(c1));
  ok('бой: «Бой очищен. Ctrl+Z — вернуть»', /Бой очищен\. Ctrl\+Z — вернуть/.test(await toastT()), await toastT());
  await undo();
  const c2 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const C = TS.sc.combat || {};
    return { on: !!C.on, n: (C.list || []).length, round: C.round, active: C.active };
  });
  ok('бой: Ctrl+Z вернул очередь и раунд', c2.on && c2.n === 2 && c2.round === 3 && c2.active === 'u1', JSON.stringify(c2));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
