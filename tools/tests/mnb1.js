// Стол: числа на полосках ЕЖ и ЕУ меню токена актуальны; череп смерти — поверх токена полупрозрачно, а не отдельным значком;
// слова состояний и маневров не всплывают над токеном; подпись маневра постоянного размера на экране; панели зрения компактны.
// Запуск (нужен сервер на 8765): node tools/tests/mnb1.js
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
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  // статист с хитами и «синей» полоской: число меняется снаружи — меню токена подхватывает без перерисовки
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.tokens.push({ id: 'm1', name: 'Статист', x: 300, y: 300, size: 1, color: '#48c', hp: { v: 8, max: 10 }, b2: { v: 5, max: 6 } });
    TS.sel = TS.sc.tokens[0];
    VTT.Table.kit.draw();
    VTT.Table.kit.hud.open(TS.sc.tokens[0]);
  });
  await W(500);
  const nums = () => p.$$eval('.tb-hud .hud-bar input', x => x.map(i => i.value));
  const n0 = await nums();
  ok(
    'меню токена: ЕЖ 8 и вторая полоска 5',
    n0.join() === '5,8' || n0.join() === '8,5' || (n0.includes('8') && n0.includes('5')),
    n0.join()
  );
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.tokens[0].hp.v = 3;
    TS.sc.tokens[0].b2.v = 1;
  });
  await W(700);
  const n1 = await nums();
  ok('после изменения числа в меню актуальны сами (3 и 1)', n1.includes('3') && n1.includes('1'), n1.join());
  // персонаж GURPS: ЕУ уменьшены снаружи
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const c = {
      id: 'mnb-c',
      name: 'Тест',
      system: 'gurps4',
      data: { total: 150, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
    };
    TS.chars = TS.chars || {};
    TS.chars[c.id] = c;
    TS.sc.tokens.push({ id: 'm2', name: 'Тест', x: 500, y: 300, size: 1, color: '#c84', charId: c.id });
    TS.sel = TS.sc.tokens[1];
    VTT.Table.kit.hud.open(TS.sc.tokens[1]);
  });
  await W(600);
  const g0 = await nums();
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.chars['mnb-c'].data.fpLost = 4;
    TS.chars['mnb-c'].data.hpLost = 3;
  });
  await W(700);
  const g1 = await nums();
  ok('персонаж: числа ЕЖ и ЕУ в меню обновились после потери', g0.join() !== g1.join(), `${g0.join()} → ${g1.join()}`);
  // череп смерти: поверх токена, полупрозрачно, без отдельного значка
  const dead = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const tok = { id: 'dd', name: 'Мертвец', x: 0, y: 0, size: 1 };
    VTT.Conds.add('gurps4', tok, 'dead');
    const calls = [];
    let curA = 1;
    const ctx = new Proxy(
      {},
      {
        get: (t, k) => {
          if (k === 'measureText') return () => ({ width: 10 });
          return (...a) => calls.push([String(k), a, curA]);
        },
        set: (t, k, v) => {
          if (k === 'globalAlpha') curA = v;
          return true;
        },
      }
    );
    VTT.Conds.drawOn(ctx, 'gurps4', tok, 50, 0, 100, 1);
    const big = calls.filter(c => c[0] === 'arc' && c[1][2] > 45);
    const pic = calls.filter(c => c[0] === 'drawImage' || c[0] === 'fillText');
    const badge = calls.filter(c => c[0] === 'arc' && c[1][2] < 30);
    return { big: big.length, pic: pic.length, alpha: pic[0] && pic[0][2], badge: badge.length };
  });
  ok(
    'смерть: затемнение токена и череп поверх, без отдельного значка',
    dead.big === 1 && dead.pic >= 1 && dead.badge === 0,
    JSON.stringify(dead)
  );
  ok('череп полупрозрачный', dead.alpha > 0.3 && dead.alpha < 0.8, String(dead.alpha));
  // значок состояния не растет с масштабом стола
  const sizes = await p.evaluate(async () => {
    const mk = vs => {
      const tok = { id: 'zz', name: 'Z', x: 0, y: 0, size: 1 };
      VTT.Conds.add('gurps4', tok, 'stun');
      let r = 0;
      const ctx = new Proxy(
        {},
        { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : (...a) => k === 'arc' && (r = a[2])), set: () => true }
      );
      VTT.Conds.drawOn(ctx, 'gurps4', tok, 50, 0, 100, vs);
      return r * vs;
    };
    return { a: mk(0.5), b: mk(1), c: mk(3) };
  });
  ok('значок состояния на экране не больше ~15 px при любом приближении', sizes.c <= 16 && sizes.b <= 16, JSON.stringify(sizes));
  // слова состояний не всплывают
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    VTT.Conds.add('gurps4', TS.sc.tokens[0], 'stun');
    TS.sc.tokens[0].man = 'nothing';
  });
  await W(500);
  ok('слова состояния не всплывают над токеном', (await p.$$('.tb-float')).length === 0);
  // панели зрения
  await p.click('[data-ttool="light"]').catch(() => {});
  await W(500);
  const h = await p.$eval('.tb-sub', x => Math.round(x.getBoundingClientRect().height)).catch(() => 999);
  ok('панель света и зрения компактна (≤ 250 px)', h <= 250, h + ' px');
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`mnb1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
