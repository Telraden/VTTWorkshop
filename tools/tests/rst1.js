// Отдых и восстановление по времени (rest.js): GURPS (ЕУ по 1 за 10 минут, бросок ЗД за день), АвПП (мана по месту и питью, запасы, сгорание), D&D (долгий отдых).
// Запуск (нужен сервер на 8765): node tools/tests/rst1.js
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
  const setup = sys =>
    p.evaluate(async sys => {
      const S = await VTT.Sys.get(sys);
      if (S.engine === 'gurps4') await VTT.GURPS4.lib(S);
      const data = {
        total: 150,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
        fpLost: 6,
        hpLost: 3,
        res: [],
      };
      if (sys === 'dnd2024') Object.assign(data, { hp: { lost: 5, temp: 0 }, slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0] });
      const c = { id: 'rst-' + sys, name: 'Отдохнувший ' + sys, system: sys, data };
      await api.charSave(c);
      VTT.state.char = c;
      VTT.state.charId = c.id;
      VTT.state.sys = S;
      // у D&D минимальных данных хватает для расчета отдыха, но не для листа: остаемся на главной
      VTT.state.view = sys === 'dnd2024' ? 'home' : 'char';
      return c.id;
    }, sys);
  const pass = async (min, src = 'skip') => {
    await p.evaluate(async min => (await import('./reg.js')).bus.emit('timePass', { min, src: 'skip' }), min);
    await W(1100);
  };
  const close = async () => {
    await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
    await W(200);
  };
  // --- GURPS: ЕУ по 1 за 10 минут
  await setup('gurps4');
  await pass(30);
  const box1 = await p.$('.rest-box, #mdl');
  ok(
    'прошло 30 минут: окно «Отдых: что восстановить?»',
    !!(await p.$('[data-rok]')) && /Отдых: что восстановить/.test(await p.textContent('#mdl'))
  );
  const t1 = await p.textContent('#mdl');
  ok('ЕУ: +3 за 30 минут (1 за 10 минут, Basic Set, с. 427)', /ЕУ — \+3/.test(t1), t1.replace(/\s+/g, ' ').slice(0, 220));
  ok('ЕЖ за 30 минут не предлагаются (бросок только за целый день)', !/ЕЖ — /.test(t1));
  await p.click('[data-rcancel]');
  await W(300);
  const fp0 = await p.evaluate(() => VTT.state.char.data.fpLost);
  ok('«Отменить» ничего не меняет', fp0 === 6, String(fp0));
  await pass(30);
  await p.click('[data-rok]');
  await W(600);
  const fp1 = await p.evaluate(() => VTT.state.char.data.fpLost);
  ok('«Применить»: потеряно ЕУ 6 → 3', fp1 === 3, String(fp1));
  // сутки отдыха: бросок ЗД за день (кубы подменены на успех)
  await p.evaluate(() => (Math.random = () => 0));
  await pass(1440);
  const t2 = await p.textContent('#mdl');
  ok('сутки: предложен бросок ЗД за день (с. 424)', /ЕЖ — 1 (день|бросок ЗД)/.test(t2), t2.replace(/\s+/g, ' ').slice(0, 260));
  await p.click('[data-rok]');
  await W(600);
  const hp1 = await p.evaluate(() => VTT.state.char.data.hpLost);
  ok('успех броска ЗД: +1 ЕЖ (3 → 2)', hp1 === 2, String(hp1));
  await close();
  // --- АвПП: мана
  await setup('avpp');
  await p.evaluate(async () => {
    const d = VTT.state.char.data;
    d.fpLost = 0;
    d.traits = [
      {
        id: 't1',
        name: 'Запас сил (Мана)',
        en: 'Energy Reserve (Mana)',
        levels: 20,
        base_points: 3,
        can_level: true,
        points_per_level: 3,
        tags: ['Advantage'],
      },
      {
        id: 't2',
        name: 'Запас сил (Ярость)',
        en: 'Energy Reserve (Rage)',
        levels: 5,
        base_points: 3,
        can_level: true,
        points_per_level: 3,
        tags: ['Advantage'],
      },
      {
        id: 't3',
        name: 'Запас сил (Осколки души)',
        en: 'Energy Reserve (Soul shards)',
        levels: 5,
        base_points: 3,
        can_level: true,
        points_per_level: 3,
        tags: ['Advantage'],
      },
    ];
    VTT.GURPS4.calc(d);
    for (const r of d.res) r.v = { Мана: 0, Ярость: 3, 'Осколки души': 2 }[r.name] ?? 0;
  });
  await pass(20);
  const t3 = await p.textContent('#mdl');
  ok('АвПП: мана +4 за 20 минут в обычном месте с питьем (2 + 2)', /Мана — \+4/.test(t3), t3.replace(/\s+/g, ' ').slice(0, 300));
  ok('Ярость сгорает вне боя', /Ярость — сгорает/.test(t3));
  ok('Осколки души сами не восстанавливаются (не в списке)', !/Осколки души — \+/.test(t3));
  await p.selectOption('[data-rctx="place"]', 'power');
  await W(200);
  ok('место силы: 2 за 10 минут + питье = +6', /Мана — \+6/.test(await p.textContent('#mdl')), '');
  await p.selectOption('[data-rctx="place"]', 'low');
  await W(200);
  ok('магии мало: 1 в час + питье = +2 за 20 минут', /Мана — \+2/.test(await p.textContent('#mdl')), '');
  await p.selectOption('[data-rctx="place"]', 'none');
  await W(200);
  ok('магии нет: ничего', !/Мана — \+/.test(await p.textContent('#mdl')), '');
  await p.selectOption('[data-rctx="place"]', 'normal');
  await p.uncheck('[data-rctx="slept"]');
  await W(200);
  ok('не выспался: мана не восстанавливается', !/Мана — \+/.test(await p.textContent('#mdl')), '');
  await p.check('[data-rctx="slept"]');
  await W(200);
  await p.click('[data-rok]');
  await W(600);
  const r = await p.evaluate(() => VTT.state.char.data.res.map(x => x.name + ':' + x.v).join());
  ok('применено: мана 4, Ярость 0, Осколки 2', r === 'Мана:4,Ярость:0,Осколки души:2', r);
  // --- D&D: долгий отдых
  await setup('dnd2024');
  await pass(30);
  ok('D&D: за 30 минут отдыха нет', !(await p.$('[data-rok]')));
  await pass(480);
  ok('D&D: 8 часов — «Долгий отдых»', /Долгий отдых/.test((await p.textContent('#mdl').catch(() => '')) || ''));
  await p.click('[data-rok]');
  await W(600);
  const dd = await p.evaluate(() => JSON.stringify([VTT.state.char.data.hp.lost, VTT.state.char.data.slotsUsed[0]]));
  ok('хиты и ячейки восстановлены', dd === '[0,0]', dd);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`rst1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
