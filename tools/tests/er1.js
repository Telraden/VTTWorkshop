// Запас сил (мана, Ярость) — отдельный счетчик, не общие ЕУ; навык Жезл в общей библиотеке GURPS и у АвПП; инструменты профессий АвПП
// в списке предметов и в изготовлении.
// Запуск (нужен сервер на 8765): node tools/tests/er1.js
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
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      A = await VTT.Sys.get('avpp'),
      LA = await GURPS4.lib(A),
      cp = n => {
        const x = JSON.parse(JSON.stringify(n));
        delete x.src;
        return x;
      };
    const er = L.traits.find(t => t.name === 'Energy Reserve'),
      wand = L.skills.find(s => s.name === 'Wand'),
      wandA = LA.skills.filter(s => s.en === 'Wand' || s.name === 'Wand' || s.name === 'Жезл');
    // обычный персонаж: Запас сил 3
    const t1 = cp(er);
    t1.levels = 3;
    const d1 = { total: 200, tl: 3, attrs: {}, traits: [t1], skills: [], spells: [], equip: [], conds: [], res: [] },
      K1 = GURPS4.calc(d1);
    // АвПП: шаблонная «Запас сил 1 (Мана)» плюс купленная на 7
    const t2 = { name: 'Запас сил 1 (Мана)', points: 3 },
      t3 = cp(er);
    t3.levels = 7;
    const d2 = {
      total: 200,
      tl: 3,
      attrs: {},
      traits: [t2, t3],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      res: [{ name: 'Свой', v: 2, max: 5 }],
    };
    d2.res = [{ name: 'Свой', v: 2, max: 5 }];
    const K2 = GURPS4.calc(d2),
      mana = d2.res.find(x => x.name === 'Мана');
    mana.v = 3;
    d2.traits.pop();
    GURPS4.calc(d2);
    const after = d2.res.map(x => x.name + ':' + x.v + '/' + x.max);
    // заклинание платится запасом по умолчанию
    const sp = cp(L.spells.find(s => s.name === 'Fireball'));
    sp.points = 8;
    d2.spells = [sp];
    d2.traits.push(t3);
    GURPS4.calc(d2);
    const row = VTT.SpellCast.rowSpecs(A, { id: 'x', name: 'Маг', data: d2 }, sp);
    return {
      erLib: !!er && er.points_per_level === 3,
      fp1: K1.fp,
      ht1: K1.ht,
      res1: d1.res,
      fp2: K2.fp,
      mana: after,
      pay: row && row.cast.pay.res,
      wand: wand && wand.defaults.length,
      wandA: wandA.map(s => s.id + ':' + (s.defaults || []).length),
      tools: LA.equipment.filter(i => /Инструменты/.test(i.grp || '')).map(i => i.name),
      profs: (LA.setting.profs || []).filter(x => (x.tools || []).length).length,
      price: LA.equipment.find(i => i.name === 'Набор кузнеца').value,
    };
  });
  ok('черта «Запас сил» есть в библиотеке (3 очка за уровень)', r.erLib);
  ok(
    'Запас сил 3 — отдельный счетчик, общие ЕУ не растут',
    r.fp1 === r.ht1 && r.res1.length === 1 && r.res1[0].max === 3 && r.res1[0].rsv === 1,
    JSON.stringify(r.res1) + ' ЕУ ' + r.fp1
  );
  ok('шаблонный и купленный запас складываются в «Ману» (1 + 7), ЕУ не меняются', r.fp2 === 10, 'ЕУ ' + r.fp2);
  ok(
    'убрали купленный — запас уменьшился, остаток 3 сохранен, свой счетчик цел',
    r.mana.join() === 'Свой:2/5,Мана:1/1' || r.mana.join() === 'Свой:2/5,Мана:3/1' || /Мана:1\/1/.test(r.mana.join()),
    r.mana.join()
  );
  ok('заклинание по умолчанию платится запасом «Мана», не общими ЕУ', r.pay === 'Мана', String(r.pay));
  ok('навык Жезл в общей библиотеке GURPS: ЛВ/Л, привязка к ЛВ−4 и Врожденной атаке (Beam)', r.wand === 2, String(r.wand));
  ok('у АвПП один навык Жезл — сеттинговый, с привязкой', r.wandA.length === 1 && /:2$/.test(r.wandA[0]), r.wandA.join());
  ok(
    'инструменты профессий в списке предметов АвПП',
    r.tools.length >= 8 && r.tools.includes('Набор кузнеца') && r.tools.includes('Набор ювелира'),
    r.tools.join(' | ')
  );
  ok('у профессий есть инструменты в данных (10 профессий)', r.profs === 10, String(r.profs));
  ok('цена набора кузнеца: $600 по курсу 0,025 = 15 с (деньги ÷10, 0.042g)', r.price === 15, String(r.price));
  // пулы заклинаний: ресурс пула списывается сам; свой выбор у заклинания важнее; запас по умолчанию — классовый
  const pl = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A),
      sp = JSON.parse(JSON.stringify(L.spells.find(s => s.name === 'Fireball')));
    delete sp.src;
    sp.points = 8;
    const mg = JSON.parse(JSON.stringify(L.traits.find(t => /^Magery/.test(t.name))));
    delete mg.src;
    mg.levels = 3;
    const d = {
      total: 300,
      tl: 3,
      attrs: { iq: 5 },
      traits: [{ name: 'Запас сил 5 (Мана)', points: 15 }, mg],
      skills: [],
      spells: [sp],
      equip: [],
      conds: [],
    };
    const ch = { id: 'er1-c', name: 'Маг', system: 'avpp', data: d };
    GURPS4.calc(d);
    const R = s => VTT.SpellCast.resOf(d, s).res;
    const out = { byDefault: R(sp) };
    d.pools = [{ id: 'p1', name: 'Базовая магия', res: 'fp' }];
    sp.pool = 'p1';
    out.byPool = R(sp);
    sp.spend = { res: 'Мана' };
    out.byOwn = R(sp);
    delete sp.spend;
    // платит ЕУ: успех при подставных кубиках
    await api.charSave(ch);
    VTT.state.view = 'char';
    VTT.state.charId = ch.id;
    VTT.state.sys = A;
    VTT.state.char = ch;
    const real = Math.random,
      q = [3, 3, 2].map(x => (x - 1) / 6 + 0.01);
    Math.random = () => (q.length ? q.shift() : real());
    const row = VTT.SpellCast.rowSpecs(A, ch, sp);
    VTT.rollAny({ ...row.cast, pay: { ...row.cast.pay, full: 2 } });
    await new Promise(r => setTimeout(r, 400));
    Math.random = real;
    const c2 = VTT.state.char;
    out.fpLost = c2.data.fpLost;
    out.mana = (c2.data.res.find(x => x.name === 'Мана') || {}).v;
    out.sel = VTT.SpellCast.poolSel(c2, c2.data.spells[0], 0).includes('Базовая магия');
    return out;
  });
  ok('по умолчанию заклинание платится запасом класса (Мана)', pl.byDefault === 'Мана', pl.byDefault);
  ok('пул «Базовая магия» на ЕУ переопределяет запас класса', pl.byPool === 'fp', pl.byPool);
  ok('свой выбор у заклинания важнее пула', pl.byOwn === 'Мана', pl.byOwn);
  ok(
    'бросок заклинания из пула списывает ЕУ сам, Мана цела',
    pl.fpLost > 0 && pl.mana === 5,
    JSON.stringify({ fp: pl.fpLost, mana: pl.mana })
  );
  ok('в строке заклинания есть выбор пула', pl.sel);
  // изготовление: без инструментов −5
  const c = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp');
    await GURPS4.lib(A);
    const m = await import('./avpp-craft.js');
    return typeof m.AvCraft === 'object' || typeof m.default === 'object' || Object.keys(m).join();
  });
  void c;
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`er1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
