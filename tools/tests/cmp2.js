// Автоматизация кампании (0.040a): журнал кампании → итоги сессии, опыт за побежденных, казна партии, командир массового боя из персонажей
// кампании, предупреждение об импорте, припасы и встречи в пути, свет от предметов, передача предмета другому персонажу.
// Запуск (нужен сервер на 8765): node tools/tests/cmp2.js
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
  p.setDefaultTimeout(8000);
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1800);

  // 1. журнал кампании → итоги сессии
  const r1 = await p.evaluate(async () => {
    const t0 = Date.now() - 1000;
    await VTT.CampLog.clear();
    await VTT.CampLog.add('xp', 'Опыт за побежденных: по 150 — Аэль, Борин', { each: 150 });
    await VTT.CampLog.add('loot', 'Аэль получает: Зелье лечения', {});
    await VTT.CampLog.add('money', 'Деление казны: по 12 ЗМ', {});
    await VTT.CampLog.add('scene', 'Сцена: Лесная дорога', {}, { quiet: true });
    await VTT.CampLog.add('time', 'Прошло времени', { min: 480 }, { quiet: true });
    const txt = await VTT.Recap.build(t0);
    return txt;
  });
  ok(
    'итоги сессии: опыт и добыча из журнала кампании',
    /Опыт за побежденных: по 150/.test(r1) && /Аэль получает: Зелье лечения/.test(r1) && /по 12 ЗМ/.test(r1)
  );
  ok(
    'итоги сессии: «Сцены» и «Прошло времени»',
    /Сцены:\s*\n— .*Лесная дорога/.test(r1) && /Прошло времени: 8 ч/.test(r1),
    r1
      .split('\n')
      .filter(l => /Сцен|Прошло/.test(l))
      .join(' | ')
  );

  // 2. опыт за побежденных: поле у статиста и таблица
  const r2 = await p.evaluate(async () => {
    const R = VTT.EncRules;
    return { dnd: R.dnd2024.xp('1'), dnd2: R.dnd2024.xp('1/4'), pf: R.pf2e.xp('4', 1), has: Object.keys(R) };
  });
  ok('таблицы опыта по существу из encounter-rules (SRD и GM Core)', r2.dnd === 200 && r2.dnd2 === 50 && r2.pf === 120, JSON.stringify(r2));
  const r2b = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'dnd2024';
    TS.sc.tokens.push({ id: 'mk1', name: 'Волк', x: 100, y: 100, size: 1, color: '#c44', hp: { v: 11, max: 11 } });
    TS.sel = TS.sc.tokens[TS.sc.tokens.length - 1];
    VTT.Table.kit.panel();
    // поле опыта статиста с 0.041 — в окне «Настройки токена», вкладка «Основное»
    VTT.Table.kit.tokCfg.open(TS.sel, 'main');
    const has = !!document.querySelector('[data-tt="xpv"]');
    VTT.Table.kit.tokCfg.close();
    return has;
  });
  ok('у статиста D&D в настройках токена есть «Класс опасности (опыт за него)»', r2b);

  // 3. казна партии: взнос, деление поровну с остатком, налог
  const r3 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const S = await VTT.Sys.get('dnd2024');
    const mk = (id, name) => ({ id, name, system: 'dnd2024', data: { coins: { gp: 0, sp: 0, cp: 0 }, equip: [] } });
    const A = mk('c-a', 'Аэль'),
      Bc = mk('c-b', 'Борин'),
      C = mk('c-c', 'Вега');
    for (const c of [A, Bc, C]) {
      TS.chars[c.id] = c;
      TS.sc.tokens.push({ id: 'tk-' + c.id, name: c.name, x: 0, y: 0, size: 1, charId: c.id, color: '#4ac' });
    }
    await VTT.Party.load();
    const P = VTT.Party.of(TS.store.camp || '');
    P.members = [A.id, Bc.id, C.id];
    P.cash = { amount: 0, unit: '', tax: 0, sell: 100 };
    document.body.insertAdjacentHTML('beforeend', '<input data-tpcv value="100">');
    const ctx = { panel: () => {} };
    const btn = k => ({ dataset: { tpc: k } });
    await VTT.PartyMoney.click(btn('add'), ctx);
    const afterAdd = P.cash.amount;
    await VTT.PartyMoney.click(btn('share'), ctx);
    const gp = c => c.data.coins.gp * 100 + c.data.coins.sp * 10 + c.data.coins.cp;
    return { afterAdd, left: P.cash.amount, A: gp(A), B: gp(Bc), C: gp(C), unit: P.cash.unit };
  });
  ok(
    'казна: 100 ЗМ в казну, поровну на троих по 33,33 ЗМ, остаток 0,01',
    r3.afterAdd === 100 && r3.A === 3333 && r3.B === 3333 && r3.C === 3333 && Math.abs(r3.left - 0.01) < 1e-9,
    JSON.stringify(r3)
  );
  const r3b = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const P = VTT.Party.of(TS.store.camp || '');
    // продажа вещи из общего инвентаря по цене (доля цены — настройка ведущего)
    P.stash.push({ it: { name: 'Longsword', qty: 1, cost: '15 gp' }, sys: 'dnd2024', by: 'Аэль' });
    P.cash.sell = 50;
    P.cash.amount = 0;
    await VTT.PartyMoney.click({ dataset: { tpc: 'sell|' + (P.stash.length - 1) } }, { panel: () => {} });
    return { amount: P.cash.amount, stash: P.stash.length };
  });
  ok('казна: продажа Longsword из общего инвентаря за 50% цены (15 ЗМ → 7,5)', r3b.amount === 7.5 && r3b.stash === 0, JSON.stringify(r3b));

  // 4. массовый бой: командир из персонажей, навыки Стратегия и Лидерство из листа
  const r4 = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    S.lib = null;
    const L = await GURPS4.lib(S);
    const st = L.skills.find(s => /^Strategy/.test(s.name)),
      ld = L.skills.find(s => /^Leadership/.test(s.name));
    const d = { total: 200, tl: 3, attrs: { iq: 2 }, traits: [], skills: [], spells: [], equip: [], conds: [] };
    d.skills.push({ ...JSON.parse(JSON.stringify(st)), points: 8 }, { ...JSON.parse(JSON.stringify(ld)), points: 4 });
    const ch = { id: 'cmd-1', name: 'Командир Рейн', system: 'gurps4', data: d };
    await api.charSave(ch);
    const s = await VTT.MassCmd.stats('cmd-1');
    const A = { id: 'ar1', name: 'Отряд', skill: 10 };
    await VTT.MassCmd.setCmd(A, 'cmd-1');
    await VTT.MassCmd.addHero(A, 'cmd-1');
    return { s: s && [s.st && s.st.lvl, s.ld && s.ld.lvl], A: { skill: A.skill, lead: A.lead, info: A.cmdInfo, who: VTT.MassCmd.who(A) } };
  });
  ok(
    'командир массового боя: Стратегия и Лидерство берутся из листа (не по умолчанию)',
    r4.s && r4.s[0] > 0 && r4.A.skill === r4.s[0] && r4.A.lead === r4.s[1] && /Стратегия/.test(r4.A.info),
    JSON.stringify(r4)
  );
  ok('«Превратности войны» называют командира и героев', /Командир Рейн/.test(r4.A.who), r4.A.who);

  // 5. предупреждение при импорте
  const r5 = await p.evaluate(() => ({
    t: VTT.ImportWarn.text({
      traits: [{ name: 'Дар', features: [{ type: 'weapon_bonus' }, { type: 'attribute_bonus', attribute: 'st', amount: 1 }] }],
      skills: [{ name: 'Меч', features: [{ type: 'skill_bonus', selection_type: 'this_weapon' }] }],
    }),
    none: VTT.ImportWarn.text({ traits: [{ name: 'Крепыш', features: [{ type: 'attribute_bonus', attribute: 'st', amount: 1 }] }] }),
  }));
  ok(
    'импорт: «Не учтено при расчете: 2 свойства» с названиями',
    /Не учтено при расчете: 2 свойства/.test(r5.t) && /Дар \(weapon_bonus\)/.test(r5.t),
    r5.t
  );
  ok('импорт: учитываемые свойства предупреждения не дают', r5.none === '');

  // 6. припасы: рационы на привале
  const r6 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const P = VTT.Party.of(TS.store.camp || '');
    const gc = {
      id: 'g-1',
      name: 'Путник',
      system: 'gurps4',
      data: {
        total: 150,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: [{ id: 'r1', name: "Traveler's Rations", qty: 2 }],
        conds: [],
        fpLost: 0,
      },
    };
    await VTT.Sys.get('gurps4');
    TS.chars[gc.id] = gc;
    TS.sc.tokens.push({ id: 'tk-g1', name: 'Путник', x: 0, y: 0, size: 1, charId: gc.id, color: '#aaa' });
    P.members = [gc.id];
    P.supply = { on: true };
    await VTT.TravelSupply.eatDays(1);
    return { left: gc.data.equip.length, fp: gc.data.fpLost };
  });
  ok(
    'припасы GURPS: 3 приема пищи в сутки, 2 пайка есть — не хватило одного, −1 ЕУ (Basic Set, с. 426)',
    r6.left === 0 && r6.fp === 1,
    JSON.stringify(r6)
  );

  // 7. встречи в пути
  const r7 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    await VTT.RTables.load();
    VTT.RTables.data.tables.push({ id: 'enc-t', name: 'Встречи', mode: 'weight', rows: '1 | Стая волков' });
    const P = VTT.Party.of(TS.store.camp || '');
    P.enc = { on: true, every: 2, table: 'Встречи' };
    const t = { id: 'tkp', tv: { encH: 0 } };
    let why = '';
    VTT.TravelSupply.step(t, 1, w => (why = w));
    const mid = why;
    VTT.TravelSupply.step(t, 1.5, w => (why = w));
    await new Promise(r => setTimeout(r, 400));
    return { mid, why };
  });
  ok(
    'встречи: до N часов тихо, на границе бросок по таблице и остановка',
    r7.mid === '' && /^Встреча: Стая волков/.test(r7.why),
    JSON.stringify(r7)
  );

  // 8. свет от предметов
  const r8 = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    await VTT.Sys.get('dnd2024');
    TS.sc.grid.unit = 5;
    TS.sc.grid.unitName = 'фут';
    const d = {
      equip: [
        { id: 'torch', name: 'Torch', equipped: true, qty: 1 },
        { id: 'x', name: 'Rope', equipped: true },
      ],
    };
    const l = VTT.ItemLight.of({ system: 'dnd2024', data: d });
    return {
      l,
      r: VTT.ItemLight.radii('A Torch burns for 1 hour, casting Bright Light in a 20-foot radius and Dim Light for an additional 20 feet.'),
    };
  });
  ok(
    'свет от факела из текста предмета: яркий 20 фт, сумеречный до 40 фт (4 и 8 клеток)',
    r8.l && r8.l.bright === 4 && r8.l.dim === 8 && r8.r.bright === 20 && r8.r.dim === 20,
    JSON.stringify(r8)
  );

  // 9. передача предмета
  const r9 = await p.evaluate(async () => {
    const S = await VTT.Sys.get('dnd2024');
    const a = {
        id: 'tr-a',
        name: 'Даритель',
        system: 'dnd2024',
        data: { coins: {}, equip: [{ id: 'rope', uid: 'u1', name: 'Rope', qty: 3 }] },
      },
      c = { id: 'tr-b', name: 'Получатель', system: 'dnd2024', data: { coins: {}, equip: [] } };
    await api.charSave(a);
    await api.charSave(c);
    VTT.state.char = a;
    await VTT.ItemGive.open(0);
    document.querySelector('[data-igw]').value = 'tr-b';
    document.querySelector('[data-ign]').value = '2';
    document.querySelector('[data-igok]').click();
    await new Promise(r => setTimeout(r, 600));
    const to = await api.charLoad('tr-b'),
      from = await api.charLoad('tr-a');
    return { from: from.data.equip.map(x => x.name + '×' + x.qty), to: to.data.equip.map(x => x.name + '×' + x.qty) };
  });
  ok(
    'передача: 2 из 3 веревок ушли другому персонажу, оба сохранены',
    r9.from.join() === 'Rope×1' && r9.to.join() === 'Rope×2',
    JSON.stringify(r9)
  );

  ok('без ошибок страницы', !errs.length, errs.slice(0, 5).join(' | '));
  const good = res.filter(Boolean).length;
  console.log(`cmp2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
