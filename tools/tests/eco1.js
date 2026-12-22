// АвПП, деньги после деления на 10 (0.042g): доли медяка у дешевых тканей и кож, покупка целыми медяками, продажа за полцены
// с округлением вниз, вода не дороже эля, пули из лавки по цене самодельных. Запуск (нужен сервер на 8765): node tools/tests/eco1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1800);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  const r = await p.evaluate(() => {
    const S = state.sys,
      M = GURPS4.moneyFor(S),
      L = S.lib.equipment,
      it = n => L.find(e => e.name === n),
      linen = it('Факел'); // доля медяка: 0,5м (после 09.12.2026 ткань дороже 1м)
    const d1 = { money: 1 },
      p1 = M.pay(d1, M.price(linen)),
      d5 = { money: 1 },
      p5 = M.pay(d5, M.price(linen) * 5);
    return {
      coins: [GURPS4.coins(0.002), GURPS4.coins(0.005), GURPS4.coins(0.03), GURPS4.coins(0)],
      one: [p1.ok, d1.money],
      five: [p5.ok, d5.money],
      water: it('Освежающая ключевая вода').value,
      ale: it('Кружка эля').value,
      shot: it('Пули и порох, 20 выстрелов').value,
      pack: it('Легкий искусно изготовленный патрон').value,
      start: S.lib.setting.rules.money.start,
    };
  });
  ok('доля медяка: 0,2м и 0,5м; 3м; 0', r.coins.join('|') === '0,2м|0,5м|3м|0', r.coins.join('|'));
  ok('один Факел (0,5м) оплачивается 1м', r.one[0] && r.one[1] === 0.99, JSON.stringify(r.one));
  ok('пять Факелов (2,5м) — 3м', r.five[0] && r.five[1] === 0.97, JSON.stringify(r.five));
  ok('вода не дороже эля', r.water <= r.ale, r.water + ' / ' + r.ale);
  ok('пули из лавки по цене самодельного патрона', r.shot === r.pack, r.shot + ' / ' + r.pack);
  ok('стартовые деньги 10с', r.start === 10, r.start);
  // продажа за полцены: вещь за 3м — за 1м, за 1м — «за бесценок»
  const dlg = [];
  p.on('dialog', d => {
    dlg.push(d.message());
    d.accept();
  });
  await p.evaluate(async () => {
    const S = state.sys,
      L = S.lib.equipment;
    state.char.data.equip = [];
    for (const n of ['Черствая краюха хлеба', 'Кружка эля']) GURPS4.take(S, state.char, { raw: L.find(x => x.name === n), type: 'item' });
    state.char.data.money = 0;
    delete state.char.wiz;
    // продажа — кнопкой в «Снаряжении» прежнего вида листа («Новый» по умолчанию открывает вкладку «Инвентарь»)
    state.char.view = 'tabs';
    await api.charSave(state.char);
  });
  await p.click('[data-tab="sheet"]');
  await W(500);
  await p.click('.stabs >> text=Снаряжение');
  await W(300);
  if (!(await p.$('[data-gesell]'))) {
    await p.click('[data-act="edit"]');
    await W(300);
    await p.click('.stabs >> text=Снаряжение');
    await W(300);
  }
  const ix = await p.evaluate(() => state.char.data.equip.map(e => e.name));
  const sel = n => `[data-gesell="${ix.indexOf(n)}"]`;
  // подсказка — data-tip (ui-tip.js) или прежний title
  const tip = await p.evaluate(
    q => (b => (b ? b.dataset.tip || b.title || '' : ''))(document.querySelector(q)),
    sel('Черствая краюха хлеба')
  );
  ok('подсказка «½»: вещь за 3м продается за 1м', /за полцены: 1м$/.test(tip), tip);
  if (await p.$(sel('Черствая краюха хлеба'))) {
    await p.click(sel('Черствая краюха хлеба'));
    await W(500);
    const m1 = await p.evaluate(() => state.char.data.money);
    ok('продажа хлеба за 3м дает 1м', m1 === 0.01, String(m1) + ' | ' + dlg.join(' | '));
    const ix2 = await p.evaluate(() => state.char.data.equip.map(e => e.name));
    await p.click(`[data-gesell="${ix2.indexOf('Кружка эля')}"]`);
    await W(500);
    ok(
      'вещь за 1м — «за бесценок», денег не прибавилось',
      /за бесценок/.test(dlg[dlg.length - 1] || '') && (await p.evaluate(() => state.char.data.money)) === 0.01,
      dlg.join(' | ')
    );
  } else ok('кнопка «½» на листе', false, ix.join(','));
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
