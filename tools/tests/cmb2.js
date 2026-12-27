// Правила боя GURPS по Basic Set (attack-gurps.js, combat.js, turn-act.js, chat.js): половина урона с 1/2D включительно (с. 378),
// движение и атака дальним оружием — −2 или громоздкость и без прицеливания (с. 365), предел видимости −10 и «не выше 9» (с. 547–548),
// без отступления после своего движения и атаки (с. 366), критическое уклонение от очереди (с. 375), быстрый удар −3 у мастера (с. 547),
// обманная атака после всех поправок не ниже 10 (с. 370), поза цели только по торсу, паху и ногам (с. 548), защита сбивает прицеливание
// (с. 364), огонь на подавление — весь ход и без штрафа за темноту (с. 409–410), бонус очереди за 100+ выстрелов (с. 373, 548),
// финт на все атаки хода (с. 365); атака со стола с пометками, как из чата: огнестрел без блока и бонуса щита (с. 374–375),
// заклинание «только уклонение» (M192), броня против заклинаний (M26, M76), взрыв по рассеянному (с. 380), пол цели (с. 399),
// поза цели у осколков — по части тела (с. 548). Броски подменяются очередью кубиков. Запуск (нужен сервер на 8765): node tools/tests/cmb2.js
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
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  // общие заготовки в странице: очередь кубиков d6, контекст атаки, вызов броска
  await p.evaluate(async () => {
    const AG = await import('./attack-gurps.js');
    const R0 = Math.random;
    let Q = [];
    Math.random = () => (Q.length ? (Q.shift() - 1) / 6 + 0.01 : R0());
    const look = { on: false };
    window.__c = {
      AG,
      dice: a => (Q = [...a]),
      look,
      ctx: (o = {}) => {
        const t = { id: 'ta', name: 'Стрелок', man: '', ...(o.t || {}) },
          g = { id: 'tg', name: 'Цель', def: 10, hp: { v: 30, max: 30 }, ...(o.g || {}) },
          ch = { id: 'c1', data: { attrs: {}, traits: [], skills: [], equip: [], conds: [], ...(o.d || {}) } };
        return {
          t,
          g,
          ch,
          r: { range: 0, sm: 0, smM: 0, yd: 5, parts: () => [], ...(o.r || {}) },
          a: { name: 'Оружие', item: 'Оружие', hit: 14, acc: 3, rcl: 1, pellets: 1, halfD: 0, dmg: '1d6', type: 'cr', ...(o.a || {}) },
          gch: null,
          GE: {},
          def: {},
          bs: 0,
          L: [],
          AN: 'Стрелок',
          note: '',
          shots: o.shots || 1,
          s: { dmg: 0 },
          h: { T: { lookAt: () => look.v || { on: false } }, tc: q => [q.x || 0, q.y || 0], mapCover: () => null },
        };
      },
    };
  });
  // 1. половина урона на самой 1/2D
  const hd = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      o = yd => {
        const c = ctx({ a: { ranged: true, halfD: 10, dmg: '1d6+4' }, r: { yd } });
        dice([6]);
        AG.gurpsInjure(c, { loc: 'torso', covM: 0, covDR: 0, covMap: null, pelM: 1, am: '' }, 1);
        return c.s.dmg;
      };
    return [o(9), o(10), o(12)];
  });
  ok('1/2D: на 9 ярдах полный урон, на 10 и 12 — половина', hd[0] === 10 && hd[1] === 5 && hd[2] === 5, JSON.stringify(hd));
  // 2. движение и атака дальним оружием
  const ma = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      run = o => {
        const c = ctx(o);
        dice([3, 3, 3]);
        return AG.gurpsRoll(c).tg;
      },
      aim = { man: 'move_attack', aimAt: { tgt: 'tg', n: 3 } };
    return {
      noBulk: run({ t: aim, a: { ranged: true } }),
      bulk4: run({ t: aim, a: { ranged: true, bulk: '-4' } }),
      bulk1: run({ t: aim, a: { ranged: true, bulk: '-1' } }),
      eq: run({
        t: aim,
        a: { ranged: true, name: 'Винтовка', item: 'Винтовка' },
        d: { equip: [{ name: 'Винтовка', weapons: [{ ranged: true, usage: '', bulk: '-5' }] }] },
      }),
      aimed: run({ t: { aimAt: { tgt: 'tg', n: 1 } }, a: { ranged: true } }),
    };
  });
  ok(
    'движение и атака: −2 без громоздкости, −4 при Bulk −4, −2 при Bulk −1, Bulk из снаряжения −5; прицеливание теряется',
    ma.noBulk === 12 && ma.bulk4 === 10 && ma.bulk1 === 12 && ma.eq === 9 && ma.aimed === 17,
    JSON.stringify(ma)
  );
  // 3. видимость: вместе не хуже −10, слепота и полная темнота — не выше 9; частичная темнота без предела
  const vis = await p.evaluate(() => {
    const { AG, dice, ctx, look } = window.__c,
      run = (o, lv) => {
        look.v = lv;
        const c = ctx(o);
        dice([1, 1, 1, 3, 3, 3]);
        const R = AG.gurpsRoll(c);
        look.v = null;
        return { tg: R.tg, line: c.L[0] };
      };
    return {
      blindDark: run({ a: { hit: 22 }, d: { conds: [{ id: 'blind' }] } }, { on: true, level: 'dark' }),
      blindLow: run({ a: { hit: 16 }, d: { conds: [{ id: 'blind' }] } }, { on: true, level: 'dark' }),
      dark: run({ a: { hit: 22, ranged: true } }, { on: true, level: 'dark' }),
      dim: run({ a: { hit: 22, ranged: true } }, { on: true, level: 'dim' }),
    };
  });
  ok('слепой в темноте: −10, а не −20, и не выше 9', vis.blindDark.tg === 9 && vis.blindLow.tg === 6, JSON.stringify(vis));
  ok('полная темнота: не выше 9; сумрак −3 без предела', vis.dark.tg === 9 && vis.dim.tg === 19, vis.dark.line);
  // 4. отступление после своего движения и атаки
  const rt = await p.evaluate(() => [
    VTT.TurnAct.canRetreat({ id: 'q1', man: 'move_attack' }),
    VTT.TurnAct.canRetreat({ id: 'q2', man: 'attack' }),
  ]);
  ok('после своего движения и атаки отступать нельзя', /движения и атаки/.test(rt[0]) && rt[1] === '', JSON.stringify(rt));
  // 5. критическое уклонение от очереди
  const cd = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      R = { crit: false, roll: 3, tg: 20, decN: 0, close: false, effShots: 10, fx: 0, fy: 0, gx: 0, gy: 0, gm: '', pelM: 1 },
      c1 = ctx({ a: { ranged: true }, shots: 10 }),
      c2 = ctx({ a: { ranged: true }, shots: 10 });
    dice([1, 1, 1]);
    const D1 = AG.gurpsDefend(c1, R);
    dice([2, 3, 3]);
    const D2 = AG.gurpsDefend(c2, R);
    return { d1: D1, d2: D2, l1: c1.L.join(' ') };
  });
  ok(
    'уклонение от очереди: критический успех снимает все попадания, обычный — по запасу',
    cd.d1.hits === 0 && cd.d1.dodged && cd.d2.hits === 7,
    JSON.stringify([cd.d1, cd.d2])
  );
  // 6. быстрый удар: −6, у мастера −3
  const rs = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      run = tr => {
        const c = ctx({ t: { trapid: true }, d: { traits: tr } });
        dice([3, 3, 3]);
        return AG.gurpsRoll(c).tg;
      };
    return [run([]), run([{ name: 'Weapon Master' }]), run([{ name: 'Ученик мастера' }])];
  });
  ok('быстрый удар −6; «Мастер оружия» и «Ученик мастера» — −3', rs[0] === 8 && rs[1] === 11 && rs[2] === 11, JSON.stringify(rs));
  // 7. обманная атака: не ниже 10 после всех поправок (часть тела, решительная атака)
  const dc = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      run = o => {
        const c = ctx(o);
        dice([3, 3, 3]);
        const R = AG.gurpsRoll(c);
        return [R.tg, R.decN];
      };
    return {
      skull16: run({ t: { tdec: 2, tloc: 'skull' }, a: { hit: 16 } }),
      skull20: run({ t: { tdec: 2, tloc: 'skull' }, a: { hit: 20 } }),
      det: run({ t: { tdec: 2, man: 'aoa_det' }, a: { hit: 10 } }),
    };
  });
  ok(
    'обманная атака: череп при навыке 16 — нельзя, при 20 — на 1; решительная +4 позволяет −2',
    dc.skull16.join() === '9,0' && dc.skull20.join() === '11,1' && dc.det.join() === '10,2',
    JSON.stringify(dc)
  );
  // 8. поза цели: −2 стрелку только по торсу, паху и ногам
  const ps = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      run = loc => {
        const c = ctx({ t: { tloc: loc }, a: { ranged: true }, r: { post: ['лежит', -2] } });
        dice([3, 3, 3]);
        return AG.gurpsRoll(c).tg;
      };
    return { torso: run('torso'), skull: run('skull'), limb: run('limb'), ext: run('ext') };
  });
  ok(
    'поза цели: торс −2, нога −2+−2, череп и кисть без −2',
    ps.torso === 12 && ps.limb === 10 && ps.skull === 7 && ps.ext === 10,
    JSON.stringify(ps)
  );
  // 9. активная защита сбивает прицеливание
  const sp = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      c = ctx({ g: { aimAt: { tgt: 'ta', n: 2 } } });
    dice([6, 6, 5]);
    AG.gurpsDefend(c, { crit: false, roll: 5, tg: 14, decN: 0, close: false, effShots: 1, fx: 0, fy: 0, gx: 0, gy: 0, gm: '', pelM: 1 });
    return !!c.g.aimAt;
  });
  ok('защита цели — ее прицеливание потеряно', sp === false);
  // защита из чата тоже сбивает прицеливание
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
  await W(300);
  const chA = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'gurps4';
    TS.sc.tokens.push(
      { id: 'cA', name: 'Нападающий', x: 0, y: 0, size: 1, hp: { v: 20, max: 20 }, def: 9 },
      { id: 'cD', name: 'Защитник', x: 100, y: 0, size: 1, hp: { v: 20, max: 20 }, def: 9, aimAt: { tgt: 'cA', n: 2 } }
    );
    const { Chat } = await import('./chat.js');
    Chat.add({
      id: 'cm1',
      kind: 'roll',
      who: 'Нападающий',
      title: 'Атака',
      expr: '3d6 против 14',
      total: 9,
      verdict: 'Успех',
      tgt: 'cD',
      atk: 'cA',
    });
    await new Promise(r => setTimeout(r, 200));
    const btn = document.querySelector('[data-chdefm="cm1"] [data-chdef="dodge"]');
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 200));
    return { btn: !!btn, aim: !!TS.sc.tokens.find(x => x.id === 'cD').aimAt };
  });
  ok('уклонение из чата сбивает прицеливание защитника', chA.btn && !chA.aim, JSON.stringify(chA));
  // отступление из чата: после своего движения и атаки флажка нет
  const chR = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const d = TS.sc.tokens.find(x => x.id === 'cD');
    d.man = 'move_attack';
    const { Chat } = await import('./chat.js');
    Chat.add({
      id: 'cm2',
      kind: 'roll',
      who: 'Нападающий',
      title: 'Атака',
      expr: '3d6 против 14',
      total: 9,
      verdict: 'Успех',
      tgt: 'cD',
      atk: 'cA',
    });
    await new Promise(r => setTimeout(r, 200));
    const row = document.querySelector('[data-chdefm="cm2"]');
    return { row: !!row, ret: !!(row && row.querySelector('[data-chopt="retreat"]')) };
  });
  ok('чат: после движения и атаки флажка «Отступить» нет', chR.row && !chR.ret, JSON.stringify(chR));
  // 10. огонь на подавление: весь ход, без штрафа за темноту
  const sup = await p.evaluate(async () => {
    const { AG, dice, ctx, look } = window.__c;
    const { MAN, manYards } = await import('./combat.js');
    const run = lv => {
      look.v = lv;
      const c = ctx({ t: { man: 'aoa_supp' }, a: { ranged: true, hit: 5 }, shots: 10 });
      dice([3, 3, 3]);
      const R = AG.gurpsRoll(c);
      look.v = null;
      return R.tg;
    };
    return { mv: MAN.aoa_supp[1], yd: manYards('aoa_supp', 6), light: run(null), dark: run({ on: true, level: 'dark' }) };
  });
  ok(
    'подавление: без движения, темнота не штрафует',
    sup.mv === 'none' && sup.yd === 0 && sup.light === 7 && sup.dark === 7,
    JSON.stringify(sup)
  );
  // 11. бонус очереди за 100+ выстрелов
  const rb = await p.evaluate(async () => {
    const { rofBonus } = await import('./combat.js');
    return [4, 5, 49, 50, 99, 100, 199, 200, 399, 400].map(rofBonus);
  });
  ok('бонус очереди: 50–99 +6, 100–199 +7, 200–399 +8, 400 +9', rb.join() === '0,1,5,6,6,7,7,8,8,9', rb.join());
  // 12. финт: в бою по ходам — на все атаки хода атакующего, вне боя — на одну
  const fe = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const TA = VTT.TurnAct,
      g = { id: 'fg', feint: { by: 'fa', n: 3 } };
    TS.sc.tokens.push(g);
    const C0 = TS.sc.combat;
    TS.sc.combat = { ...(C0 || {}), on: true, active: 'fa' };
    TA.feintUse(g);
    const kept = !!g.feint;
    VTT.bus.emit('turnEnd', { sc: TS.sc, tid: 'fa' });
    const gone = !g.feint;
    // финт прошлого хода: живет весь следующий ход, после него снимается, даже если атаки не было
    g.feint = { by: 'fa', n: 2 };
    VTT.bus.emit('turnEnd', { sc: TS.sc, tid: 'fa' });
    const kept2 = !!g.feint;
    VTT.bus.emit('turnStart', { sc: TS.sc, tid: 'fa' });
    VTT.bus.emit('turnEnd', { sc: TS.sc, tid: 'fa' });
    const gone2 = !g.feint;
    TS.sc.combat = { ...(C0 || {}), on: false, active: '' };
    g.feint = { by: 'fa', n: 2 };
    TA.feintUse(g);
    const out = !g.feint;
    TS.sc.combat = C0;
    TS.sc.tokens = TS.sc.tokens.filter(x => x !== g);
    return { kept, gone, kept2, gone2, out };
  });
  ok('финт: в свой ход остается до конца хода, вне боя тратится сразу', Object.values(fe).every(Boolean), JSON.stringify(fe));
  const fe2 = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      c = ctx({ g: { feint: { by: 'ta', n: 3 } } }),
      R = { crit: false, roll: 5, tg: 14, decN: 0, close: false, effShots: 1, fx: 0, fy: 0, gx: 0, gy: 0, gm: '', pelM: 1 };
    return import('./table-state.js').then(({ TS }) => {
      const C0 = TS.sc.combat;
      TS.sc.combat = { ...(C0 || {}), on: true, active: 'ta' };
      dice([6, 6, 6]);
      AG.gurpsDefend(c, R);
      const a1 = c.L.some(x => /Финт: защита цели −3/.test(x));
      c.L.length = 0;
      dice([6, 6, 6]);
      AG.gurpsDefend(c, R);
      const a2 = c.L.some(x => /Финт: защита цели −3/.test(x));
      TS.sc.combat = C0;
      return { a1, a2 };
    });
  });
  ok('финт: вторая атака того же хода тоже с −3 к защите', fe2.a1 && fe2.a2, JSON.stringify(fe2));
  // 13. атака со стола: огнестрел — без блока и без бонуса щита; ближнее оружие — блок со щитом
  const R1 = '{"crit":false,"roll":9,"tg":14,"decN":0,"close":false,"effShots":1,"fx":0,"fy":0,"gx":0,"gy":0,"gm":"","pelM":1}';
  const gn = await p.evaluate(R1 => {
    const { AG, dice, ctx } = window.__c,
      R = JSON.parse(R1),
      run = (a, tdef) => {
        const c = ctx({ a, t: { tdef } });
        c.gch = { id: 'gc', data: { attrs: {}, traits: [], equip: [], conds: [] } };
        c.def = { dodge: 10, parry: 9, block: 11, db: 2 };
        dice([6, 6, 6]);
        const D = AG.gurpsDefend(c, R);
        return { dk: D.dk, L: c.L.join(' | ') };
      };
    return {
      gun: run({ ranged: true, gun: true }, 'auto'),
      gunBlock: run({ ranged: true, gun: true }, 'block'),
      sword: run({}, 'auto'),
    };
  }, R1);
  ok(
    'со стола: огнестрел — уклонение без бонуса щита (10 − 2), блока нет',
    gn.gun.dk === 'dodge' && /против 8/.test(gn.gun.L) && /без бонуса щита \(−2\)/.test(gn.gun.L) && !/с бонусом щита/.test(gn.gun.L),
    JSON.stringify(gn.gun)
  );
  ok('со стола: блок от пули — «не блокируют»', /пулю и луч не блокируют/.test(gn.gunBlock.L), gn.gunBlock.L);
  ok('со стола: против меча — блок 11 с бонусом щита', gn.sword.dk === 'block' && /против 11/.test(gn.sword.L), gn.sword.L);
  // 14. заклинание «только уклонение» со стола (Acid Jet): парирование и блок статиста не годятся
  const aj = await p.evaluate(R1 => {
    const { AG, dice, ctx } = window.__c,
      R = JSON.parse(R1),
      run = (tdef, a) => {
        const c = ctx({ a, t: { tdef }, g: { def: 8, par: 12, blk: 12 } });
        dice([6, 6, 6]);
        const D = AG.gurpsDefend(c, R);
        return { dk: D.dk, L: c.L.join(' | ') };
      },
      acid = { name: 'Acid Jet', item: 'Acid Jet', ranged: true, thrown: true };
    return { auto: run('auto', acid), parry: run('parry', acid), other: run('auto', { name: 'Копье', item: 'Копье' }) };
  }, R1);
  ok(
    'со стола: Acid Jet — только уклонение',
    aj.auto.dk === 'dodge' && /против 8/.test(aj.auto.L) && /только уклонение/.test(aj.parry.L) && aj.other.dk !== 'dodge',
    JSON.stringify(aj)
  );
  // 15. травма со стола: взрыв по рассеянному без предела; Shocking Touch — броня не защищает; молния — пометка оглушения; пол цели
  const ij = await p.evaluate(() => {
    const { AG, dice, ctx } = window.__c,
      R = { loc: 'torso', covM: 0, covDR: 0, covMap: null, pelM: 1, am: '' },
      run = (o, loc) => {
        const c = ctx(o);
        if (o.gch) {
          c.gch = o.gch;
          c.GE = { drAt: () => 0, targetProps: () => ({ flex: false, tol: '' }) };
          c.def = { hpMax: 20 };
        }
        dice([6, 6, 6]);
        AG.gurpsInjure(c, { ...R, loc: loc || 'torso' }, 1);
        return { dmg: c.s.dmg, gInj: c.s.gInj, L: c.L.join(' | ') };
      };
    return {
      dif: run({ a: { dmg: '1d6+10', type: 'cr' }, g: { tol: 'diffuse' } }),
      difEx: run({ a: { dmg: '1d6+10', type: 'cr', ex: true }, g: { tol: 'diffuse' } }),
      touch: run({ a: { name: 'Shocking Touch', item: 'Shocking Touch', dmg: '1d6+1', type: 'burn' }, g: { dr: 5 } }, 'skull'),
      bolt: run({ a: { name: 'Lightning', item: 'Lightning', dmg: '1d6', type: 'burn', ranged: true }, g: { dr: 3 } }),
      female: run({ a: { dmg: '1d6', type: 'cr' }, gch: { id: 'gf', data: { gender: 'f', conds: [] } } }, 'groin'),
      male: run({ a: { dmg: '1d6', type: 'cr' }, gch: { id: 'gm', data: { gender: 'm', conds: [] } } }, 'groin'),
    };
  });
  ok(
    'со стола: рассеянный — 2 ЕЖ, взрыв — без предела',
    ij.dif.dmg === 2 && ij.difEx.dmg === 16,
    JSON.stringify([ij.dif.dmg, ij.difEx.dmg])
  );
  ok(
    'со стола: Shocking Touch — СП 5 не защищает, удар в торс',
    ij.touch.dmg === 7 && /броня не защищает/.test(ij.touch.L) && ij.touch.gInj.loc === 'torso' && ij.touch.gInj.stun,
    ij.touch.L
  );
  ok(
    'со стола: Lightning — СП считается, пометка о металле, оглушение',
    ij.bolt.dmg === 3 && /металлическ/.test(ij.bolt.L) && ij.bolt.gInj.stun,
    ij.bolt.L
  );
  ok(
    'со стола: пах — пол цели с листа (женщине без двойного шока)',
    !ij.female.gInj.groinX && ij.female.gInj.kd === 0 && ij.male.gInj.groinX && ij.male.gInj.kd === -5,
    JSON.stringify([ij.female.gInj.kd, ij.male.gInj.kd])
  );
  // 16. осколки: поза цели −2 только если первый осколок идет в торс, пах или ноги
  const fr = await p.evaluate(async () => {
    const { dice } = window.__c;
    const { blastStrike } = await import('./attack-blast.js');
    const { TS } = await import('./table-state.js');
    const keep = TS.sc.tokens,
      log0 = TS.sc.atkLog,
      unit = Number(TS.sc.grid.unit) || 1;
    const run = async part => {
      const t = { id: 'bt', name: 'Гренадер', x: 40, y: 0, size: 1 },
        g = { id: 'bg', name: 'Центр', x: 0, y: 0, size: 1 },
        q = { id: 'bq', name: 'Лежащий', x: 2, y: 0, size: 1, prone: true };
      TS.sc.tokens = [q, g, t];
      TS.sc.atkLog = [];
      const nop = () => {},
        h = {
          T: { injure: () => [] },
          cell: () => unit,
          tc: x => [x.x, x.y],
          save: nop,
          panel: nop,
          draw: nop,
          smPost: x => ({ sm: 0, post: x.prone ? ['лежит', -2] : null }),
          rangeMod: () => 0,
        };
      dice([...part, 6, 6, 6]);
      await blastStrike(
        { t, r: { yd: 5 }, g, ch: { name: 'Гренадер', data: {} }, a: { raw: '4d cr ex [2d cut]', dmg: '4d6' }, h },
        { exBasic: 0, exScat: null, scat: false, kbMove: null }
      );
      return ((TS.sc.atkLog[0] || {}).lines || []).join(' ');
    };
    const torso = await run([3, 3, 3]),
      skull = await run([1, 1, 1]);
    TS.sc.tokens = keep;
    TS.sc.atkLog = log0;
    return { torso, skull };
  });
  ok(
    'осколки: лежащему −2 по торсу, по черепу без позы',
    /Лежащий в 2 ярд\. — осколки \(3d6 = 18 против 13\)/.test(fr.torso) &&
      /Лежащий в 2 ярд\. — осколки \(3d6 = 18 против 15\)/.test(fr.skull),
    JSON.stringify(fr)
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `FAILED ${bad} of ${res.length}` : `ALL ${res.length} OK`);
  process.exit(bad ? 1 : 0);
})();
