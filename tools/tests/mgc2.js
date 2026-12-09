// Сверка механики 0.042i: магия и расчеты персонажа по Basic Set и GURPS Magic.
// Снаряд накачивается до 3 секунд (B240), касание — ближняя атака по ЛВ или навыку рукопашного боя (B240), провал при нулевой
// цене бесплатен (B236), запас сил GURPS восполняется 1 за 10 минут (B326); Lifting ST и Striking ST (B65, B88), урон при СЛ
// выше 100 (B15), скидка за размер к ЕЖ с округлением вверх (B9), уклонение не ниже 1 при нагрузке (B17).
// Запуск (нужен сервер на 8765): node tools/tests/mgc2.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1800);
  const r = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      cp = x => JSON.parse(JSON.stringify(x)),
      T = n => cp(L.traits.find(t => t.name.trim() === n)),
      SP = n => Object.assign(cp(L.spells.find(s => s.name === n)), { points: 8 }),
      mg = Object.assign(T('Magery'), { levels: 3 }),
      base = x => ({ total: 300, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [], res: [], ...x }),
      o = {};
    const d = base({ attrs: { iq: 4 }, traits: [mg], spells: [SP('Fireball'), SP('Deathtouch')] }),
      ch = { id: 'mgc2', name: 'Маг', system: 'gurps4', data: d };
    const fb = VTT.SpellCast.rowSpecs(S, ch, d.spells[0]),
      dt = VTT.SpellCast.rowSpecs(S, ch, d.spells[1]);
    o.fb = [fb.rg.min, fb.rg.max, fb.rg.sec];
    o.touch = dt && dt.atk ? [dt.atk.ranged || 0, dt.atk.noParry || 0, dt.atk.target, GURPS4.calc(d).dx, dt.atk.tags[0]] : null;
    const br = cp(L.skills.find(s => s.name === 'Brawling'));
    br.points = 8;
    d.skills.push(br);
    const dt2 = VTT.SpellCast.rowSpecs(S, ch, d.spells[1]);
    o.touchBr = [dt2.atk.target, GURPS4.skillLevel(d, br, GURPS4.calc(d)).lvl, /Brawling|Драка/.test(dt2.atk.detail)];
    // ST: Lifting ST 5 — базовый груз растет, ЕЖ и урон нет; Striking ST 5 — урон растет, ЕЖ и груз нет
    const k0 = GURPS4.calc(base({})),
      kl = GURPS4.calc(base({ traits: [Object.assign(T('Lifting ST'), { levels: 5 })] })),
      ks = GURPS4.calc(base({ traits: [Object.assign(T('Striking ST'), { levels: 5 })] }));
    o.lift = [k0.st, kl.st, kl.hp, kl.bl, kl.sw, k0.sw];
    o.strike = [ks.st, ks.hp, ks.bl, ks.sw];
    o.st120 = (k => [k.thr, k.sw])(GURPS4.calc(base({ attrs: { st: 110 } })));
    o.st100 = (k => [k.thr, k.sw])(GURPS4.calc(base({ attrs: { st: 90 } })));
    // SM +1, ЕЖ +1: 2 × 0,9 = 1,8 → 2 очка
    o.smHp = GURPS4.calc(base({ sm: 1, attrs: { hp: 1 } })).pts.attrs;
    // уклонение при сверхнагрузке не ниже 1: ЛВ 5, ЗД 5 → БС 2,5, уклонение 5 − 4 = 1
    const heavy = { name: 'Наковальня', weight: '150 lb', qty: 1, equipped: true };
    o.dodge = GURPS4.calc(base({ attrs: { dx: -5, ht: -5 }, equip: [heavy] })).dodge0;
    return o;
  });
  ok('снаряд: Магичность 3 → энергия 1–9, 3 за секунду (B240)', r.fb.join() === '1,9,3', r.fb.join());
  ok(
    'касание (Смертельное касание): ближняя атака по ЛВ, можно парировать (B240)',
    r.touch && r.touch[0] === 0 && r.touch[1] === 0 && r.touch[2] === r.touch[3] && r.touch[4] === 'atk',
    JSON.stringify(r.touch)
  );
  ok('касание: навык Драка выше ЛВ — бросок по Драке', r.touchBr[0] === r.touchBr[1] && r.touchBr[2], JSON.stringify(r.touchBr));
  ok(
    'Lifting ST 5: СЛ и ЕЖ 10, груз 45, урон как у СЛ 10 (B65)',
    r.lift[0] === 10 && r.lift[1] === 10 && r.lift[2] === 10 && r.lift[3] === 45 && r.lift[4] === r.lift[5],
    r.lift.join()
  );
  ok('Striking ST 5: ЕЖ 10, груз 20, замах как у СЛ 15 (B88)', r.strike.join() === '10,10,20,2d+1', r.strike.join());
  ok('СЛ 120: 13d/15d (+1d за полные 10 сверх 100, B15)', r.st120.join() === '13d,15d', r.st120.join());
  ok('СЛ 100: 11d/13d', r.st100.join() === '11d,13d', r.st100.join());
  ok('SM +1, ЕЖ +1: 1,8 → 2 очка (B9)', r.smHp === 2, r.smHp);
  ok('уклонение при нагрузке не ниже 1 (B17)', r.dodge === 1, r.dodge);
  // провал при нулевой цене: навык 20, цена 2 → провал без траты; запас сил GURPS за 30 минут +3
  const f = await p.evaluate(async () => {
    const m = await import('./spell-dmg.js');
    return m.costCut(20);
  });
  ok('навык 20: скидка 2 (цена 2 → 0)', f === 2, f);
  const rest = await p.evaluate(async () => {
    const R = (await import('./rest.js')).Rest;
    const er = JSON.parse(JSON.stringify((await GURPS4.lib(await VTT.Sys.get('gurps4'))).traits.find(t => /^Energy Reserve/.test(t.name))));
    er.levels = 10;
    const d = {
      attrs: {},
      traits: [er],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      res: [{ name: 'Запас сил', v: 2, max: 10, rsv: 1 }],
    };
    return R.plan({ id: 'r', system: 'gurps4', data: d }, 30, {})
      .filter(x => x.k === 'res')
      .map(x => x.n);
  });
  ok('запас сил GURPS: 30 минут → +3 (B326)', rest.length === 1 && rest[0] === 3, JSON.stringify(rest));
  await b.close();
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = res.filter(x => !x).length + errs.length;
  console.log(`mgc2: ${res.length - res.filter(x => !x).length} из ${res.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
