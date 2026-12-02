// Панель быстрых действий: ячейка с эффектом (вид, стихия, радиус из окна «Эффект…»). Щелчок по ячейке включает инструмент «Эффекты»,
// клавиша ячейки («квиккаст») ставит эффект туда, куда наведена мышь, у струи и луча — от выбранного токена. Правка и очистка.
// Запуск (нужен сервер на 8765): node tools/tests/hvx1.js
const { chromium } = require('playwright');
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
  p.setDefaultTimeout(6000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  await p.click('[data-hslot="0"]', { button: 'right' });
  await W(300);
  ok('в меню пустой ячейки есть «Эффект…»', !!(await p.$('#hotm [data-hk="vfx"]')));
  await p.click('#hotm [data-hk="vfx"]');
  await W(400);
  ok(
    'окно эффекта: вид, стихии, радиус, название',
    !!(await p.$('[data-hv="k"]')) &&
      (await p.$$('[data-hvel]')).length >= 12 &&
      !!(await p.$('[data-hv="r"]')) &&
      !!(await p.$('[data-hv="quick"]'))
  );
  await p.selectOption('[data-hv="k"]', 'nova');
  await W(200);
  await p.click('[data-hvel="frost"]');
  await p.fill('[data-hv="r"]', '3');
  await p.click('[data-hvok]');
  await W(400);
  const slot = () => p.evaluate(async () => (await api.kvGet('hotbar', null)).slots[0]);
  const sl = await slot();
  ok(
    'ячейка сохранила «волна, лед, радиус 3»',
    sl && sl.kind === 'vfx' && sl.vfx.k === 'nova' && sl.vfx.el === 'frost' && sl.vfx.r === 3,
    JSON.stringify(sl)
  );
  ok('название по умолчанию — стихия и вид', sl && sl.name === 'Лед · Волна', sl && sl.name);
  // щелчок мышью по ячейке: включает инструмент
  await p.click('[data-hslot="0"]');
  await W(500);
  const st = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { tool: TS.tool, vfx: TS.vfx };
  });
  ok(
    'щелчок по ячейке включает инструмент «Эффекты» с настройками',
    st.tool === 'vfx' && st.vfx.k === 'nova' && st.vfx.el === 'frost' && st.vfx.r === 3,
    JSON.stringify(st)
  );
  ok(
    'панель инструмента показывает те же настройки',
    (await p.$eval('[data-tvfxel="frost"]', x => x.classList.contains('on')).catch(() => false)) &&
      (await p.$eval('[data-tvfxr]', x => x.value).catch(() => '')) === '3'
  );
  // квиккаст по клавише: курсор над картой, эффект ставится сразу в эту точку
  const fx = () =>
    p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return (TS.sc._fx || []).map(f => ({
        k: f.k,
        el: f.el,
        x: Math.round(f.x),
        y: Math.round(f.y),
        x2: Math.round(f.x2),
        y2: Math.round(f.y2),
      }));
    });
  const box = await p.evaluate(async () => {
    const r = (await import('./table-state.js')).TS.cv.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await p.click('[data-ttool="select"]').catch(() => {});
  await p.mouse.move(box.x + box.w * 0.5, box.y + box.h * 0.5);
  await W(200);
  await p.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.4, { steps: 4 });
  await W(300);
  const n0 = (await fx()).length;
  await p.keyboard.press('1');
  await W(120);
  const f1 = await fx();
  ok(
    'клавиша «1»: эффект сразу под курсором, без щелчка по карте',
    f1.length === n0 + 1 && f1[f1.length - 1].k === 'nova' && f1[f1.length - 1].el === 'frost',
    JSON.stringify(f1.slice(-1))
  );
  // луч: от выбранного токена к курсору; без токена — подсказка
  await p.click('[data-hslot="0"]', { button: 'right' });
  await W(300);
  await p.click('#hotm [data-hk="vfx"]');
  await W(300);
  await p.selectOption('[data-hv="k"]', 'beam');
  await W(200);
  ok('у луча поля радиуса нет', !(await p.$('[data-hv="r"]')));
  await p.click('[data-hvel="fire"]');
  await p.click('[data-hvok]');
  await W(300);
  const sl2 = await slot();
  ok('правка: луч, огонь', sl2.vfx.k === 'beam' && sl2.vfx.el === 'fire' && sl2.name === 'Огонь · Луч', JSON.stringify(sl2));
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sel = null;
  });
  await p.mouse.move(box.x + box.w * 0.7, box.y + box.h * 0.5, { steps: 3 });
  await W(200);
  const n1 = (await fx()).length;
  await p.keyboard.press('1');
  await W(400);
  ok('луч без выбранного токена не ставится', (await fx()).length === n1);
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const T = VTT.Table || null;
    TS.sc.tokens.push({ id: 'hvt', name: 'Маг', x: 200, y: 200, size: 1, color: '#4da3ff', hp: 10, maxhp: 10 });
    TS.sel = TS.sc.tokens[TS.sc.tokens.length - 1];
  });
  await p.mouse.move(box.x + box.w * 0.72, box.y + box.h * 0.52, { steps: 3 });
  await W(200);
  await p.keyboard.press('1');
  await W(500);
  const f2 = await fx();
  const last = f2[f2.length - 1] || {};
  ok(
    'луч с выбранным токеном: начало — токен, конец — курсор',
    f2.length === n1 + 1 && last.k === 'beam' && Math.abs(last.x - 225) < 40,
    JSON.stringify(last)
  );
  // правка отключает квиккаст: клавиша только включает инструмент
  await p.click('[data-hslot="0"]', { button: 'right' });
  await W(300);
  await p.click('#hotm [data-hk="vfx"]');
  await W(300);
  await p.uncheck('[data-hv="quick"]');
  await p.click('[data-hvok]');
  await W(300);
  const n2 = (await fx()).length;
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.tool = 'select';
  });
  await p.keyboard.press('1');
  await W(400);
  const t2 = await p.evaluate(async () => (await import('./table-state.js')).TS.tool);
  ok('без квиккаста клавиша включает инструмент, эффект не ставит', t2 === 'vfx' && (await fx()).length === n2, t2);
  await p.click('[data-hslot="0"]', { button: 'right' });
  await W(300);
  await p.click('#hotm [data-hk="clr"]');
  await W(300);
  ok('очистка ячейки', !(await slot()));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`hvx1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
