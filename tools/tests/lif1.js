// Стоимость жизни (living.js): таблица Basic Set, с. 265; Статус из черт; месяцы в календаре; окно списания; АвПП по курсу кампании.
// Запуск (нужен сервер на 8765): node tools/tests/lif1.js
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
  await W(1500);
  const tab = await p.evaluate(async () => {
    const { Living } = await import('./living.js');
    return {
      t: [8, 7, 6, 5, 4, 3, 2, 1, 0, -1, -2].map(s => Living.cost(s)),
      over: Living.cost(11),
      under: Living.cost(-5),
      st: Living.statusOf({
        traits: [
          { en: 'Status', name: 'Статус 2', levels: 2 },
          { en: 'Rank', name: 'Ранг', levels: 3 },
        ],
      }),
    };
  });
  ok(
    'таблица с. 265: Статус 8…−2',
    JSON.stringify(tab.t) === JSON.stringify([600000000, 60000000, 6000000, 600000, 60000, 12000, 3000, 1200, 600, 300, 100]),
    JSON.stringify(tab.t)
  );
  ok('выше 8 и ниже −2 не бывает', tab.over === 600000000 && tab.under === 100);
  ok('Статус из черты, Ранг не считается (платится за Статус без бонуса от Ранга)', tab.st === 2, String(tab.st));
  // месяцы в календаре
  const mb = await p.evaluate(async () => {
    const { Campaign } = await import('./campaign.js');
    const K = Campaign.GREG;
    return {
      one: Campaign.monthsBetween(K, { y: 2020, m: 0, d: 20 }, { y: 2020, m: 1, d: 3 }),
      same: Campaign.monthsBetween(K, { y: 2020, m: 3, d: 1 }, { y: 2020, m: 3, d: 28 }),
      year: Campaign.monthsBetween(K, { y: 2020, m: 5, d: 1 }, { y: 2021, m: 5, d: 1 }),
      back: Campaign.monthsBetween(K, { y: 2021, m: 2, d: 1 }, { y: 2020, m: 2, d: 1 }),
    };
  });
  ok('границы месяцев: 1, 0, 12, назад 0', mb.one === 1 && mb.same === 0 && mb.year === 12 && mb.back === 0, JSON.stringify(mb));
  // окно списания: GURPS, Статус 1: $1200 в месяц
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    await VTT.GURPS4.lib(S);
    const d = {
      total: 150,
      tl: 3,
      attrs: {},
      traits: [{ id: 's', name: 'Статус 1', en: 'Status', levels: 1, tags: ['Advantage'] }],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      money: 5000,
    };
    const c = { id: 'lif-g', name: 'Дворянин', system: 'gurps4', data: d };
    await api.charSave(c);
    VTT.state.char = c;
    VTT.state.charId = c.id;
    VTT.state.sys = S;
    VTT.state.view = 'char';
  });
  await p.evaluate(async () => (await import('./reg.js')).bus.emit('monthPass', { n: 2, src: 'calendar' }));
  await W(700);
  const t = await p.textContent('#mdl');
  ok(
    'окно: 2 месяца по $1 200 = $2 400',
    /Стоимость жизни за 2 мес/.test(t) && /2[\s ]400 \$/.test(t),
    t.replace(/\s+/g, ' ').slice(0, 260)
  );
  await p.selectOption('[data-lv-lvl="0"]', '2');
  await W(200);
  ok('платить за уровень 2: $3 000 × 2 = $6 000', /6[\s ]000 \$/.test(await p.textContent('#mdl')));
  await p.selectOption('[data-lv-lvl="0"]', '1');
  await W(200);
  await p.click('[data-lv-ok]');
  await W(600);
  const m1 = await p.evaluate(() => VTT.state.char.data.money);
  ok('списано $2 400: 5000 → 2600', m1 === 2600, String(m1));
  await p.evaluate(async () => (await import('./reg.js')).bus.emit('monthPass', { n: 3, src: 'calendar' }));
  await W(600);
  await p.click('[data-lv-ok]');
  await W(500);
  const m2 = await p.evaluate(() => VTT.state.char.data.money);
  ok('денег не хватает ($3 600 при 2 600): ничего не списано, сообщение', m2 === 2600, String(m2));
  // АвПП: по курсу кампании (серебро)
  await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
  const cost = await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp');
    await VTT.GURPS4.lib(S);
    return ((S.lib.setting || {}).rules || {}).money.perDollar;
  });
  ok('АвПП: курс $1 = 0,25 с (rules.money.perDollar)', cost === 0.25, String(cost));
  // календарь: пропуск через границу месяца отправляет событие
  const fired = await p.evaluate(async () => {
    const { bus } = await import('./reg.js');
    const { Campaign } = await import('./campaign.js');
    let n = 0;
    bus.on('monthPass', e => (n += e.n));
    const t = Campaign.cal();
    t.d = Math.max(1, Campaign.mdays(t.m, t.y) - 1);
    t.h = 12;
    Campaign.skip(72, 'тест');
    return n;
  });
  ok('календарь: пропуск на 3 дня через границу месяца → monthPass', fired >= 1, String(fired));
  await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`lif1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
