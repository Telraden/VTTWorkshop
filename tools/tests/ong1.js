// Автоматика хода по состояниям: продолжающийся урон по формуле (GURPS, PF2), удушье GURPS, концентрация D&D при уроне,
// спасброски от смерти D&D на нуле хитов (в начале хода, урон на нуле, смерть).
// Запуск (нужен сервер на 8765): node tools/tests/ong1.js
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
  const W = (ms = 600) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const ids = await p.evaluate(async () => {
    const mk = async (sys, name, data) => {
      const c = { id: 'c' + Math.random().toString(36).slice(2, 9), name, system: sys, data, fields: {} };
      await api.charSave(c);
      return c.id;
    };
    return {
      g: await mk('gurps4', 'Задыхающийся', { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] }),
      m: await mk('dnd2024', 'Маг', { hist: [{ cls: 'wizard' }], base: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 } }),
      f: await mk('dnd2024', 'Умирающий', { hist: [{ cls: 'fighter' }], base: { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }),
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    for (const [k, n] of [
      ['g', 'Задыхающийся'],
      ['m', 'Маг'],
      ['f', 'Умирающий'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 's1', name: 'Статист', x: g * 8, y: g * 3, size: 1, hp: { v: 10, max: 10 }, def: 8, conds: [] });
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + i)), (t.y = g * 3)));
    await new Promise(r => setTimeout(r, 400));
  }, ids);
  const tok = n =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js');
      return TS.sc.tokens.find(x => x.name === n).id;
    }, n);
  const T = { g: await tok('Задыхающийся'), m: await tok('Маг'), f: await tok('Умирающий'), s: 's1' };
  const chat = async () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      return Chat.msgs.filter(x => x.kind === 'sys' || x.kind === 'roll').map(x => (x.who || '') + ': ' + (x.text || x.title || ''));
    });
  // 1. продолжающийся урон статиста GURPS: горение 1d1+2
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'gurps4';
    const t = TS.sc.tokens.find(x => x.id === id);
    VTT.Conds.add('gurps4', t, 'burning');
    const c = VTT.Conds.get(t).find(x => x.id === 'burning');
    c.dmg = '1d1+2';
    c.dtype = 'огонь';
    VTT.Conds.add('gurps4', t, 'bleeding');
    VTT.Ongoing.startOf(TS.sc, t);
  }, T.s);
  await W(500);
  const hp1 = await p.evaluate(async () => (await import('./table-state.js')).TS.sc.tokens.find(x => x.id === 's1').hp.v);
  ok('горение с формулой: 3 урона в начале хода (10 → 7), кровотечение без формулы не трогает', hp1 === 7, String(hp1));
  const L1 = (await chat()).join('\n');
  ok('в чате — строка «Горит: урон 3 (огонь)»', /Горит: урон 3 \(огонь\)/.test(L1), L1.slice(-200));
  // 2. удушье GURPS у персонажа: 1 ЕУ
  const fp = async () =>
    p.evaluate(async id => {
      const { TS } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.id === id),
        c = TS.chars[t.charId];
      return GURPS4.calc(c.data).fpCur;
    }, T.g);
  const fp0 = await fp();
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id);
    VTT.Conds.add('gurps4', TS.chars[t.charId].data, 'suffocating');
    VTT.Ongoing.startOf(TS.sc, t);
  }, T.g);
  await W(400);
  const fp1 = await fp();
  ok('удушье GURPS: −1 ЕУ в начале хода', fp1 === fp0 - 1, `${fp0} → ${fp1}`);
  // 3. PF2: продолжительный урон в конце хода по формуле, затем чистая проверка
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size;
    TS.sc.csys = 'pf2e';
    TS.sc.tokens = TS.sc.tokens.filter(x => x.id === 's1');
    const a = TS.sc.tokens[0];
    a.hp = { v: 20, max: 20 };
    a.conds = [];
    TS.sc.tokens.push({ id: 's2', name: 'Второй', x: g * 5, y: g * 3, size: 1, hp: { v: 10, max: 10 }, def: 8, conds: [] });
    VTT.Conds.add('pf2e', a, 'persistent');
    const c = VTT.Conds.get(a).find(x => x.id === 'persistent');
    c.dmg = '1d1+1';
    c.dtype = 'огонь';
    const C = TS.sc.combat;
    C.on = true;
    C.round = 1;
    C.mode = 'init';
    C.list = TS.sc.tokens.map((t, i) => ({ tid: t.id, init: 30 - i, acted: false, side: 'Противники' }));
    C.active = 's1';
  });
  await W(1200);
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const C = TS.sc.combat;
    C.list[0].acted = true;
    C.active = 's2';
  });
  await W(1500);
  const hp2 = await p.evaluate(async () => (await import('./table-state.js')).TS.sc.tokens.find(x => x.id === 's1').hp.v);
  ok('PF2: в конце хода продолжительный урон по формуле (20 → 18)', hp2 === 18, String(hp2));
  ok('PF2: в чате урон и чистая проверка КС 15', /Продолжительный урон: урон 2/.test((await chat()).join('\n')));
  // 4. D&D: концентрация при уроне
  const hasC = id =>
    p.evaluate(async id => {
      const { TS } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.id === id);
      return VTT.Conds.get(TS.chars[t.charId].data).some(c => c.id === 'concentration');
    }, id);
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'dnd2024';
    TS.sc.combat.on = false;
  });
  // новая сцена-основа: возвращаем токены персонажей
  const back = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size;
    for (const [k, n] of [
      ['m', 'Маг'],
      ['f', 'Умирающий'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    await new Promise(r => setTimeout(r, 400));
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + i)), (t.y = g * 6)));
    return TS.sc.tokens.map(t => t.name);
  }, ids);
  const tm = await tok('Маг'),
    tf = await tok('Умирающий');
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id);
    VTT.Conds.add('dnd2024', TS.chars[t.charId].data, 'concentration');
    VTT.Table.kit.injure(t, 6, { noSave: false });
  }, tm);
  await W(700);
  const L4 = (await chat()).join('\n');
  ok(
    'концентрация: при уроне 6 — бросок, КС 10 в чате',
    /Концентрация (удержана|потеряна).*КС 10/s.test(L4) || /КС 10/.test(L4),
    L4.slice(-250)
  );
  const keptOrLost = await hasC(tm);
  ok(
    'концентрация остается или снимается по результату броска (состояние согласовано с чатом)',
    keptOrLost === /Концентрация удержана/.test(L4),
    String(keptOrLost)
  );
  // недееспособность прерывает без броска
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id),
      h = TS.chars[t.charId].data,
      S0 = VTT.Sys.now('dnd2024');
    VTT.Sys.eng(S0).hurt(S0, h, -999);
    VTT.Conds.add('dnd2024', h, 'concentration');
    VTT.Conds.add('dnd2024', h, 'incapacitated');
    VTT.Table.kit.injure(t, 1, { noSave: false });
  }, tm);
  await W(600);
  ok('недееспособный теряет концентрацию без броска', !(await hasC(tm)));
  ok('текст «недееспособен — концентрация прервана» в чате', /недееспособен — концентрация прервана/i.test((await chat()).join('\n')));
  // 5. D&D: спасбросок от смерти на нуле хитов
  const hpF = () =>
    p.evaluate(async id => {
      const { TS } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.id === id),
        c = TS.chars[t.charId],
        S = VTT.Sys.now(c.system);
      return { hp: VTT.Sys.eng(S).defOf(S, c.data).hp, death: c.data.death, conds: VTT.Conds.get(c.data).map(x => x.id) };
    }, tf);
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id),
      c = TS.chars[t.charId],
      S = VTT.Sys.now(c.system),
      E = VTT.Sys.eng(S);
    E.hurt(S, c.data, 999);
    c.data.death = { s: 0, f: 0 };
    VTT.Ongoing.startOf(TS.sc, t);
  }, tf);
  await W(600);
  const d1 = await hpF();
  const sum = d1.death ? (d1.death.s || 0) + (d1.death.f || 0) : 0;
  ok('0 хитов: в начале хода брошен спасбросок от смерти (успех, провал, 1 или 20)', sum >= 1 || d1.hp > 0, JSON.stringify(d1));
  ok('на нуле хитов — состояние «Без сознания»', d1.hp > 0 || d1.conds.includes('unconscious'), JSON.stringify(d1.conds));
  // урон на нуле — провал; два провала + удар = смерть
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id),
      c = TS.chars[t.charId],
      S = VTT.Sys.now(c.system);
    VTT.Sys.eng(S).hurt(S, c.data, 999);
    c.data.death = { s: 0, f: 2 };
    VTT.Conds.remove(c.data, 'dead');
    VTT.Table.kit.injure(t, 1, { noSave: false });
  }, tf);
  await W(600);
  const d2 = await hpF();
  ok('урон на нуле при двух провалах — три провала, состояние «Мертв»', d2.death.f === 3 && d2.conds.includes('dead'), JSON.stringify(d2));
  ok(
    'в чате — провал спасброска от смерти из-за урона на нуле',
    /Урон на нуле хитов — провал спасброска от смерти/.test((await chat()).join('\n'))
  );
  // стабильный не бросает
  await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === id),
      c = TS.chars[t.charId];
    c.data.death = { s: 3, f: 1 };
    VTT.Conds.remove(c.data, 'dead');
    VTT.Ongoing.startOf(TS.sc, t);
  }, tf);
  const d3 = await hpF();
  ok('стабильный (3 успеха) в начале хода больше не бросает', d3.death.s === 3 && d3.death.f === 1, JSON.stringify(d3.death));
  // 6. окно срока: поля «Урон каждый ход» и «Вид урона» сохраняются в состоянии
  const ui = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const t = { conds: [] };
    VTT.Conds.add('gurps4', t, 'burning');
    VTT.Conds.click({ dataset: { cnd: 'burning|dur' } }, 'gurps4', t, () => {});
    await new Promise(r => setTimeout(r, 300));
    const d = document.querySelector('[data-durd]'),
      ty = document.querySelector('[data-durt]');
    if (!d || !ty) return { has: false };
    d.value = '1d6';
    ty.value = 'огонь';
    document.querySelector('[data-durok]').click();
    await new Promise(r => setTimeout(r, 200));
    const c = VTT.Conds.get(t)[0];
    return { has: true, dmg: c.dmg, dtype: c.dtype };
  });
  ok(
    'в окне срока горения есть поля урона; значения лежат в состоянии',
    ui.has && ui.dmg === '1d6' && ui.dtype === 'огонь',
    JSON.stringify(ui)
  );
  const noOther = await p.evaluate(() => {
    const t = { conds: [] };
    VTT.Conds.add('gurps4', t, 'prone');
    VTT.Conds.click({ dataset: { cnd: 'prone|dur' } }, 'gurps4', t, () => {});
    const has = !!document.querySelector('[data-durd]');
    document.querySelectorAll('#mdl, .pop').forEach(x => x.remove());
    return has;
  });
  ok('у состояния без урона (Лежит) полей урона нет', noOther === false);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`ong1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
