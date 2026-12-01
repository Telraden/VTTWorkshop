// Последствия ран GURPS и АвПП сами: «Шатается» и «Вымотан» (ставятся раной, снимаются лечением и вручную),
// шок, ярость берсерка при провале самоконтроля, броски ЗД от смерти на −1×ЕЖ, смерть на −5×ЕЖ, «Трудно убить»,
// ЕУ ниже нуля бьют по ЕЖ, ЕЖ статиста ниже нуля, бросок сознания в начале хода, выход из оглушения в конце.
// Запуск (нужен сервер на 8765): node tools/tests/wnd1.js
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
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      G = GURPS4,
      out = {};
    const mk = (traits = []) => ({
      total: 200,
      tl: 3,
      attrs: {},
      traits: traits.map(n => {
        const x = JSON.parse(JSON.stringify(L.traits.find(t => t.name === n)));
        delete x.src;
        return x;
      }),
      skills: [],
      spells: [],
      equip: [],
      conds: [],
    });
    const has = (d, id) => (d.conds || []).some(c => c.id === id);
    // броски: подставной кубик (по очереди из списка)
    const real = Math.random;
    const dice = vals => {
      const q = vals.flatMap(v => [v[0], v[1], v[2]].map(x => (x - 1) / 6 + 0.01));
      Math.random = () => (q.length ? q.shift() : real());
    };
    // 1. «Шатается»: ЕЖ 10, потеря 7 → меньше 1/3
    let d = mk();
    G.hurt(S, d, 4);
    out.r4 = has(d, 'reeling');
    G.hurt(S, d, 3);
    out.r7 = has(d, 'reeling');
    const K1 = G.calc(d);
    out.dodgeHalf = [K1.dodge0, K1.dodge];
    // снять вручную — эффект уходит
    VTT.Conds.remove(d, 'reeling');
    out.manual = G.calc(d).dodge === G.calc(d).dodge0;
    G.hurt(S, d, -5);
    out.healed = !has(d, 'reeling');
    // 2. шок
    d = mk();
    G.shock(d, 3, 10, d.traits, false);
    out.shock = (d.conds.find(c => c.id === 'shock') || {}).n;
    // 3. берсерк: рана больше 1/4 ЕЖ, самоконтроль 12 проваливается (кубики 6,6,5)
    d = mk(['Berserk']);
    dice([[6, 6, 5]]);
    const lb = G.hurt(S, d, 4);
    out.berserk = has(d, 'berserk');
    out.berserkLine = lb.join(' | ');
    G.shock(d, 4, 10, d.traits, false);
    out.berserkNoShock = !has(d, 'shock');
    // 4. −1×ЕЖ: бросок от смерти (кубики 1,1,1 — успех), −5×ЕЖ — смерть
    d = mk();
    dice([[1, 1, 1]]);
    const l1 = G.hurt(S, d, 21);
    out.death1 = l1.join(' | ');
    d = mk();
    dice([
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ]);
    G.hurt(S, d, 60);
    out.dead = has(d, 'dead');
    // 5. «Трудно убить 3»: бросок 12 против ЗД 10 (+3 = 13) — без сознания, похож на мертвого
    d = mk(['Hard to Kill']);
    d.traits[0].levels = 3;
    dice([[4, 4, 4]]);
    const lh = G.hurt(S, d, 21);
    out.htk = lh.join(' | ');
    out.htkDown = has(d, 'unconscious') && !has(d, 'dead');
    // 6. ЕУ: после 0 каждая потерянная ЕУ — еще и ЕЖ
    d = mk();
    G.hurt(S, d, 10, 'fp');
    const hp0 = d.hpLost || 0;
    G.hurt(S, d, 3, 'fp');
    out.fpToHp = [hp0, d.hpLost, d.fpLost, has(d, 'tired')];
    // 7. начало хода при −2 ЕЖ: бросок ЗД (6,6,6 — провал) → без сознания
    d = mk();
    G.hurt(S, d, 12);
    dice([[6, 6, 6]]);
    const K = G.calc(d);
    out.turn = G.turnChecks(d, { hp: { cur: K.hpCur, max: K.hp }, fp: { cur: K.fpCur, max: K.fp }, ht: K.ht, will: K.will }).join(' | ');
    out.turnDown = has(d, 'unconscious');
    // 8. конец хода: оглушен, бросок ЗД (1,1,1) — пришел в себя
    d = mk();
    VTT.Conds.add('gurps4', d, 'stun');
    dice([[1, 1, 1]]);
    out.stun = G.stunChecks(d, { ht: 10, iq: 10 }).join(' | ');
    out.stunGone = !has(d, 'stun');
    Math.random = real;
    return out;
  });
  ok('потеря 4 из 10 — еще не «Шатается»', !r.r4);
  ok('потеря 7 из 10 — «Шатается», уклонение вдвое', r.r7 && r.dodgeHalf[1] === Math.ceil(r.dodgeHalf[0] / 2), JSON.stringify(r.dodgeHalf));
  ok('«Шатается» снято вручную — эффекта нет', r.manual);
  ok('лечение выше 1/3 — состояние снято', r.healed);
  ok('шок −3 от раны 3', r.shock === 3, r.shock);
  ok('Берсерк: провал самоконтроля — ярость сама', r.berserk && /ярость/.test(r.berserkLine), r.berserkLine);
  ok('под яростью шока нет', r.berserkNoShock);
  ok('−1×ЕЖ: бросок ЗД от смерти сам', /−1×ЕЖ: бросок ЗД от смерти/.test(r.death1), r.death1);
  ok('−5×ЕЖ: смерть', r.dead);
  ok('«Трудно убить»: выжил за счет бонуса — без сознания', r.htkDown && /Трудно убить/.test(r.htk), r.htk);
  ok('ЕУ ниже нуля снимают ЕЖ, «Вымотан» стоит', r.fpToHp[1] > r.fpToHp[0] && r.fpToHp[3], JSON.stringify(r.fpToHp));
  ok('начало хода при ЕЖ ниже нуля: бросок ЗД, провал — без сознания', r.turnDown && /бросок ЗД/.test(r.turn), r.turn);
  ok('конец хода: выход из оглушения', r.stunGone && /пришел в себя/.test(r.stun), r.stun);
  // статист на столе GURPS: ЕЖ ниже нуля, шок, пороги — в чат
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const st = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'gurps4';
    TS.sc.tokens.push({ id: 's1', name: 'Орк', x: 140, y: 140, size: 1, hp: { v: 10, max: 10 }, ht: 10 });
    const t = TS.sc.tokens.find(x => x.id === 's1');
    VTT.Table.kit.hpTok(t, -15, true);
    const { Chat } = await import('./chat.js');
    const m = Chat.msgs.filter(x => x.kind === 'sys').at(-1);
    return { v: t.hp.v, text: m ? m.text : '' };
  });
  ok('статист GURPS: ЕЖ ниже нуля, последствия в чате', st.v === -5 && /0 ЕЖ и ниже/.test(st.text), JSON.stringify(st));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nwnd1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
