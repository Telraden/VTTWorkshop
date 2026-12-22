// Состояния с механикой, третий заход: Слух слепого с чертами (Basic Set, с. 358, 394), глухота, слепая цель парирует после
// Слуха −2; кровотечение (с. 420) и яд (с. 437–439) по часам сцены; «Прижат» (с. 370–371), «Летит» (с. 18, 56),
// «Крадется» (с. 222, /stealth); PF2e: три действия и реакция, «Замедлен» и «Оглушен» отнимают действия (conditions.json, ORC);
// targetBox разобран на части. Броски подменяются (Math.random), чтобы исходы были известны; прочие — по зерну.
// Запуск (нужен сервер на 8765): node tools/tests/cnd3.js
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
  // остальные броски — по зерну (линейный генератор): исходы одинаковы при каждом прогоне, проверка не падает «через раз»
  await p.addInitScript(() => {
    let s = 20261213;
    Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  });
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж PF2e через мастер (как at1): длинный меч
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="pf2e"]');
  await W(2000);
  const pid = await p.evaluate(async () => {
    const S = state.sys,
      E = Sys.eng(S),
      it = S.lib.equipment.find(x => x.name === 'Longsword');
    E.take(S, state.char, { raw: it, type: 'item' });
    state.char.data.equip.forEach(e => (e.worn = true));
    state.char.name = 'Мечник PF2';
    await api.charSave(state.char);
    return state.char.id;
  });
  // персонажи GURPS: слушатель с чертами, летун, боец
  const ids = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      tr = (n, lv) => {
        const x = JSON.parse(JSON.stringify(L.traits.find(t => t.name === n)));
        delete x.src;
        if (lv) x.levels = lv;
        return x;
      },
      sk = (n, pts) => {
        const x = JSON.parse(JSON.stringify(L.skills.find(s => s.name === n)));
        delete x.src;
        x.points = pts;
        return x;
      },
      mk = (id, name, traits, skills = []) => ({
        id,
        name,
        system: 'gurps4',
        data: { total: 150, tl: 3, attrs: {}, traits, skills, spells: [], equip: [] },
        fields: {},
      });
    const w = JSON.parse(JSON.stringify(L.equipment.find(e => e.name === 'Broadsword')));
    delete w.src;
    w.id = 'w1';
    w.equipped = true;
    const A = mk('c3ear', 'Слухач', [tr('Acute Hearing', 3)], [sk('Broadsword', 8)]);
    A.data.equip.push(w);
    const B = mk('c3hoh', 'Тугоухий', [tr('Hard of Hearing'), tr('Discriminatory Hearing')]),
      F = mk('c3fly', 'Летун', [tr('Flight')]),
      St = mk('c3st', 'Тихоня', [], [sk('Stealth', 4)]),
      D = mk('c3def', 'Слепой страж', [], [sk('Broadsword', 8)]);
    D.data.equip.push({ ...w, id: 'w2' });
    for (const c of [A, B, F, St, D]) await api.charSave(c);
    return [A.id, B.id, F.id, St.id, D.id];
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  // ---------- 1. Слух слепого с чертами ----------
  const H = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    for (const id of ids) await VTT.Table.addExternal({ charId: id, name: id });
    const A = TS.chars[ids[0]].data,
      B = TS.chars[ids[1]].data,
      K = GURPS4.calc(A),
      KB = GURPS4.calc(B);
    const r = {
      per: K.per,
      a: GURPS4.hearing(A, -2),
      b: GURPS4.hearing(B, 0),
      bper: KB.per,
    };
    VTT.Conds.add('gurps4', A, 'deaf');
    r.deaf = GURPS4.hearing(A, -2);
    VTT.Conds.remove(A, 'deaf');
    return r;
  }, ids);
  ok('Острый слух 3: Слух −2 = Восприятие +3 −2', H.a.v === H.per + 1, JSON.stringify(H.a));
  ok('Тугоухость −4 и Различающий слух +4', H.b.v === H.bper, JSON.stringify(H.b));
  ok('Оглох: броска Слуха нет', H.deaf.v === null, JSON.stringify(H.deaf));
  // атака слепого: строка «Слух −2» с поправкой черт; слепой и глухой — всегда наугад
  const atk = async (cond, n = 6) => {
    await p.evaluate(
      async ([ids, cond]) => {
        const { TS } = await import('./table-state.js');
        const g = TS.sc.grid.size;
        TS.sc.csys = 'gurps4';
        if (!TS.sc.tokens.find(x => x.id === 'mk3'))
          TS.sc.tokens.push({ id: 'mk3', name: 'Чучело', x: g * 3, y: g * 3, size: 1, hp: { v: 99, max: 99 }, def: 3, ht: 10, conds: [] });
        const t = TS.sc.tokens.find(x => x.charId === ids[0]);
        t.x = g * 2;
        t.y = g * 3;
        TS.chars[ids[0]].data.conds = cond.map(id => ({ id }));
      },
      [ids, cond]
    );
    const out = [];
    for (let k = 0; k < n; k++)
      out.push(
        await p.evaluate(async ids => {
          const { TS } = await import('./table-state.js');
          const t = TS.sc.tokens.find(x => x.charId === ids[0]);
          t.tgt = 'mk3';
          TS.tgts = [];
          await VTT.Table.kit.attack(t, 0);
          const e = (TS.sc.atkLog || [])[0];
          return e ? e.lines.join(' | ') : '';
        }, ids)
      );
    return out;
  };
  const bl = await atk(['blind']);
  ok(
    'Слепой с Острым слухом: в строке Слуха цель с чертами',
    bl.every(s => new RegExp(`Слух −2: \\d+ против ${H.a.v} \\(`).test(s)),
    bl[0].slice(0, 160)
  );
  const bd = await atk(['blind', 'deaf'], 4);
  ok(
    'Слепой и глухой: врага не находит, всегда наугад',
    bd.every(s => /не слышит \(Оглох\)/.test(s) && !/ — попадание|критическое попадание/.test(s)),
    bd[0].slice(0, 200)
  );
  // слепая цель: парирование только после Слуха −2
  const pd = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(x => x.charId === ids[0]),
      d = TS.sc.tokens.find(x => x.charId === ids[4]),
      g = TS.sc.grid.size;
    TS.chars[ids[0]].data.conds = [];
    TS.chars[ids[4]].data.conds = [{ id: 'blind' }];
    d.x = g * 3;
    d.y = g * 4;
    a.tgt = d.id;
    a.tdef = 'parry';
    const R = Math.random;
    Math.random = () => 0.3; // все кости 2: 6 — попадание, Слух 6 — успех
    let s1 = '';
    try {
      await VTT.Table.kit.attack(a, 0);
      s1 = (TS.sc.atkLog[0] || { lines: [] }).lines.join(' | ');
    } finally {
      Math.random = R;
    }
    TS.chars[ids[4]].data.conds = [{ id: 'blind' }, { id: 'deaf' }];
    await VTT.Table.kit.attack(a, 0);
    const s2 = (TS.sc.atkLog[0] || { lines: [] }).lines.join(' | ');
    delete a.tdef;
    TS.chars[ids[4]].data.conds = [];
    return [s1, s2];
  }, ids);
  ok(
    'Слепая цель: Слух −2 перед парированием',
    /Цель не видит: Слух −2, 3d6 = 6/.test(pd[0]) && /парирование можно/.test(pd[0]),
    pd[0].slice(0, 260)
  );
  ok('Слепая и глухая цель: только уклонение', /не видит и не слышит/.test(pd[1]) || /промах/.test(pd[1]), pd[1].slice(0, 220));
  // ---------- 2. Кровотечение по часам сцены ----------
  const BL = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size,
      C = VTT.Conds,
      tk = { id: 'bl3', name: 'Раненый', x: g * 8, y: g * 8, size: 1, hp: { v: 10, max: 20 }, ht: 12, conds: [] };
    TS.sc.tokens.push(tk);
    TS.sc.wmin = 100;
    C.add('gurps4', tk, 'bleeding');
    const c = C.get(tk).find(x => x.id === 'bleeding'),
      at0 = c.at,
      seen = new Set(VTT.Chat.msgs.map(m => m.id)),
      txt = () =>
        VTT.Chat.msgs
          .filter(m => !seen.has(m.id))
          .map(m => m.text || '')
          .join(' | '),
      // часы сцены сдвигаются; подошедшая проверка приходит в чат записью с кнопками — жмется «Бросок ЗД» (первая кнопка)
      // с подмененным Math.random; запись в чат приходит позже (Chat.add ждет загрузки) — читается после паузы
      btns = [],
      run = async (rnd, min) => {
        const w = () => new Promise(r => setTimeout(r, 60)),
          s0 = new Set(VTT.Chat.msgs.map(m => m.id));
        VTT.bus.emit('timePass', { min });
        await w();
        const m = VTT.Chat.msgs.find(x => !s0.has(x.id) && Array.isArray(x.btns) && x.btns.some(b => b.cmd.includes('id:bl3')));
        if (!m) return;
        btns.push(m.btns.map(b => b.label + '=' + b.cmd).join(';'));
        const R = Math.random;
        if (rnd) Math.random = rnd;
        try {
          await VTT.Commands.run(m.btns[0].cmd);
        } finally {
          Math.random = R;
        }
        await w();
      };
    const out = { at0 };
    // полминуты — броска нет
    await run(null, 0.5);
    out.half = txt();
    // минута: 18 — критический провал, −3 ЕЖ; ЗД 12 − 2 (10 потерянных ЕЖ) = 10
    await run(() => 0.99, 0.5);
    out.crit = txt();
    out.hp1 = tk.hp.v;
    // три минуты подряд по 10 (успех не критический) — кровь остановилась
    const seq = [0.4, 0.4, 0.55];
    let i = 0;
    await run(() => seq[i++ % 3], 3);
    out.dry = txt();
    out.left = !!C.has(tk, 'bleeding');
    // снова: критический успех (3) сразу останавливает
    C.add('gurps4', tk, 'bleeding');
    await run(() => 0, 1);
    out.cs = !!C.has(tk, 'bleeding');
    out.btns = btns[0] || '';
    // кнопка «Пропустить» в ленте чата: проверка не бросается, ЕЖ те же
    C.add('gurps4', tk, 'bleeding');
    if (VTT.Table.kit.side) VTT.Table.kit.side.show('chat');
    VTT.bus.emit('timePass', { min: 1 });
    await new Promise(r => setTimeout(r, 300));
    const hpS = tk.hp.v,
      sb = [...document.querySelectorAll('[data-chcmd]')].find(b => /skip id:bl3/.test(b.dataset.chcmd));
    out.skipBtn = !!sb;
    if (sb) sb.click();
    await new Promise(r => setTimeout(r, 300));
    out.skip = tk.hp.v === hpS && !(Number(C.get(tk).find(x => x.id === 'bleeding').due) > 0) && /пропущена/.test(txt());
    out.skipDone = !!sb && !document.querySelector(`[data-chcmdm="${sb.dataset.chcmdm}"]`);
    C.remove(tk, 'bleeding');
    // своя формула — урон каждый ход, по часам не бросается
    C.add('gurps4', tk, 'bleeding');
    C.get(tk).find(x => x.id === 'bleeding').dmg = '1d1';
    const hpB = tk.hp.v;
    VTT.bus.emit('timePass', { min: 2 });
    out.formula = tk.hp.v === hpB;
    C.remove(tk, 'bleeding');
    return out;
  });
  ok('Кровотечение: часы идут с минуты, когда состояние поставлено', BL.at0 === 100, BL.at0);
  ok('Полминуты — без броска', !/Кровотечение/.test(BL.half), BL.half);
  ok(
    'Минута: ЗД −1 за каждые 5 потерянных ЕЖ, критический провал −3 ЕЖ',
    /ЗД 10 \(−2 за 10 потерянных ЕЖ\), 3d6 = 18 — критический провал, −3 ЕЖ/.test(BL.crit) && BL.hp1 === 7,
    BL.crit.slice(0, 200) + ' hp ' + BL.hp1
  );
  ok('Три минуты без потерь подряд — кровь остановилась', /третью минуту подряд/.test(BL.dry) && !BL.left, BL.dry.slice(-200));
  ok('Критический успех останавливает сразу', !BL.cs);
  ok(
    'Запись в чате с кнопками «Бросок ЗД» и «Пропустить»',
    /бросок ЗД=\/bleed id:bl3;.*пропустить=\/bleed skip id:bl3/.test(BL.btns),
    BL.btns
  );
  ok(
    'Кнопка «Пропустить» в ленте: без броска, накопленное снято, кнопки ушли',
    BL.skipBtn && BL.skip && BL.skipDone,
    JSON.stringify([BL.skipBtn, BL.skip, BL.skipDone])
  );
  ok('Своя формула в окне срока: по часам не бросается', BL.formula);
  // ---------- 3. Яд с циклами ----------
  const PO = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size,
      C = VTT.Conds,
      tk = { id: 'po3', name: 'Отравленный', x: g * 9, y: g * 8, size: 1, hp: { v: 20, max: 20 }, ht: 10, conds: [] };
    TS.sc.tokens.push(tk);
    TS.sc.wmin = 200;
    // окно срока: задержка 2 с, интервал 1 мин, 2 цикла, ЗД −1, урон 1d1
    C.add('gurps4', tk, 'poisoned');
    C.click({ dataset: { cnd: 'poisoned|dur' } }, 'gurps4', tk, () => {});
    await new Promise(r => setTimeout(r, 200));
    const box = document.querySelector('[data-dpint]').closest('.pop, #mdl, [role="dialog"], div');
    const set = (s, v) => (document.querySelector(s).value = v);
    set('[data-durd]', '1d1');
    set('[data-dpdel]', '2');
    set('[data-dpint]', '1');
    document.querySelector('[data-dpintu]').value = '1';
    set('[data-dpcyc]', '2');
    set('[data-dpres]', '-1');
    document.querySelector('[data-durok]').click();
    const c = C.get(tk).find(x => x.id === 'poisoned'),
      out = { box: !!box, c: JSON.parse(JSON.stringify(c)) };
    const seen = new Set(VTT.Chat.msgs.map(m => m.id)),
      txt = () =>
        VTT.Chat.msgs
          .filter(m => !seen.has(m.id))
          .map(m => m.text || '')
          .join(' | '),
      // часы сцены сдвигаются; подошедшая проверка приходит в чат записью с кнопками — жмется «Бросок ЗД» (первая кнопка)
      // с подмененным Math.random; запись в чат приходит позже (Chat.add ждет загрузки) — читается после паузы
      btns = [],
      run = async (rnd, min) => {
        const w = () => new Promise(r => setTimeout(r, 400)),
          s0 = new Set(VTT.Chat.msgs.map(m => m.id));
        VTT.bus.emit('timePass', { min });
        await w();
        const m = VTT.Chat.msgs.find(x => !s0.has(x.id) && Array.isArray(x.btns) && x.btns.some(b => b.cmd.includes('id:po3')));
        if (!m) return;
        btns.push(m.btns.map(b => b.label + '=' + b.cmd).join(';'));
        const R = Math.random;
        if (rnd) Math.random = rnd;
        try {
          await VTT.Commands.run(m.btns[0].cmd);
        } finally {
          Math.random = R;
        }
        await w();
      };
    // ЗД провален
    await run(() => 0.99, 1 / 60);
    out.t1 = txt();
    out.hp1 = tk.hp.v;
    await run(() => 0.99, 1 / 60);
    out.hp2 = tk.hp.v;
    await run(() => 0.99, 1);
    out.hp3 = tk.hp.v;
    out.end = !C.has(tk, 'poisoned');
    out.t2 = txt();
    // сопротивился: яд сброшен
    C.add('gurps4', tk, 'poisoned');
    Object.assign(
      C.get(tk).find(x => x.id === 'poisoned'),
      { pint: 1, pnext: TS.sc.wmin, pres: 0, dmg: '1d1' }
    );
    await run(() => 0.3, 1);
    out.res = !C.has(tk, 'poisoned');
    out.t3 = txt();
    return out;
  });
  ok(
    'Окно срока яда: задержка, интервал, циклы и поправка ЗД записаны',
    Math.abs(PO.c.pint - 1) < 1e-9 && Math.abs(PO.c.pdel - 2 / 60) < 1e-9 && PO.c.pcyc === 2 && PO.c.pres === -1 && PO.c.dmg === '1d1',
    JSON.stringify(PO.c)
  );
  ok('Задержка 2 с: через секунду яд еще не действует', PO.hp1 === 20 && !/Яд/.test(PO.t1), PO.t1);
  ok('После задержки: ЗД −1 провален, урон цикла 1', PO.hp2 === 19, PO.hp2);
  ok(
    'Второй цикл через минуту — последний, яд кончился',
    PO.hp3 === 18 && PO.end && /последний цикл/.test(PO.t2),
    PO.hp3 + ' ' + PO.end + ' ' + PO.t2.slice(-200)
  );
  ok('Сопротивился (ЗД успешен) — яд сброшен', PO.res && /сопротивился/.test(PO.t3), PO.t3.slice(-120));
  // ---------- 4. Прижат, Летит, Крадется ----------
  const M = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    const { gurpsDefenses } = await import('./gurps-def.js');
    const S = await VTT.Sys.get('gurps4'),
      C = VTT.Conds,
      A = TS.chars[ids[0]],
      F = TS.chars[ids[2]],
      St = TS.chars[ids[3]];
    const o = {};
    A.data.conds = [{ id: 'pinned' }];
    o.pinMove = GURPS4.defOf(S, A.data).move;
    o.pinDx = C.gurps(A.data, 'skill', 'dx');
    A.data.conds = [{ id: 'pinned' }, { id: 'grappled' }];
    o.pinGrDx = C.gurps(A.data, 'skill', 'dx');
    const tA = TS.sc.tokens.find(x => x.charId === ids[0]);
    const Q = gurpsDefenses({ g: tA, ch: A, ranged: 0 });
    o.pinDef = Object.keys(Q.D).every(k => Q.off[k]);
    tA.tgt = 'mk3';
    const n0 = (TS.sc.atkLog || []).length;
    await VTT.Table.kit.attack(tA, 0);
    o.pinAtk = (TS.sc.atkLog || []).length === n0;
    A.data.conds = [];
    const K = GURPS4.calc(F.data);
    o.bs = K.bs;
    o.ground = GURPS4.defOf(S, F.data).move;
    F.data.conds = [{ id: 'flying' }];
    const D = GURPS4.defOf(S, F.data);
    o.fly = [D.move, D.movePost];
    F.data.conds = [];
    o.st = GURPS4.stealth(St.data, 0);
    o.stFast = GURPS4.stealth(St.data, 3);
    St.data.conds = [{ id: 'coughing' }];
    o.stCough = GURPS4.stealth(St.data, 0);
    St.data.conds = [];
    TS.sel = TS.sc.tokens.find(x => x.charId === ids[3]);
    TS.multi = [];
    const m0 = new Set(VTT.Chat.msgs.map(m => m.id));
    await VTT.Commands.run('/stealth');
    o.cmd = VTT.Chat.msgs
      .filter(m => !m0.has(m.id))
      .map(m => m.text || '')
      .join(' | ');
    return o;
  }, ids);
  ok('Прижат: Ход 0', M.pinMove === 0, M.pinMove);
  ok('Прижат: ЛВ −4, со «Схвачен» не удваивается', M.pinDx === -4 && M.pinGrDx === -4, [M.pinDx, M.pinGrDx]);
  ok('Прижат: активных защит нет', M.pinDef);
  ok('Прижат: атаковать нельзя', M.pinAtk);
  ok(
    'Летит с чертой «Полет»: Ход = Базовая скорость ×2',
    M.fly[0] === Math.floor(M.bs * 2) && /Базовая скорость ×2/.test(M.fly[1]),
    JSON.stringify(M)
  );
  ok('Скрытность: быстрее Хода 1 — −5', M.stFast.v === M.st.v - 5, JSON.stringify([M.st, M.stFast]));
  ok('Кашель лишает Скрытности', M.stCough.v === null);
  const FX = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    const S = await VTT.Sys.get('gurps4'),
      C = VTT.Conds,
      F = TS.chars[ids[2]],
      o = {};
    // Ход полета с нагрузкой и Улучшенным ходом (воздух) 2
    F.data.conds = [{ id: 'flying' }];
    F.data.equip.push({ id: 'rock', name: 'Камень', weight: '60 lb', qty: 1, equipped: true });
    F.data.traits.push({ name: 'Enhanced Move (Air)', en: 'Enhanced Move (Air)', levels: 2, can_level: true });
    const K = GURPS4.calc(F.data),
      D = GURPS4.defOf(S, F.data);
    o.enc = K.enc;
    o.want = Math.max(1, Math.floor(Math.floor(K.bs * 2) * [1, 0.8, 0.6, 0.4, 0.2][K.enc]));
    o.move = D.move;
    o.why = D.movePost;
    F.data.conds = [];
    F.data.equip = F.data.equip.filter(e => e.id !== 'rock');
    // яд: задержка дана для МР 0; у носителя МР +1 — вдвое дольше
    const g = TS.sc.grid.size,
      tk = { id: 'sm3', name: 'Великан', x: g * 10, y: g * 8, size: 2, sm: 1, hp: { v: 30, max: 30 }, ht: 12, conds: [] };
    TS.sc.tokens.push(tk);
    TS.sc.wmin = 300;
    C.add('gurps4', tk, 'poisoned');
    C.click({ dataset: { cnd: 'poisoned|dur' } }, 'gurps4', tk, () => {});
    await new Promise(r => setTimeout(r, 200));
    document.querySelector('[data-dpdel]').value = '1';
    document.querySelector('[data-dpdelu]').value = '1';
    document.querySelector('[data-dpint]').value = '1';
    document.querySelector('[data-dpintu]').value = '1';
    document.querySelector('[data-durok]').click();
    o.next = C.get(tk).find(x => x.id === 'poisoned').pnext - 300;
    C.remove(tk, 'poisoned');
    return o;
  }, ids);
  ok(
    'Летит с нагрузкой: Ход в воздухе × множитель нагрузки',
    FX.enc > 0 && FX.move === FX.want && /нагрузка ×/.test(FX.why),
    JSON.stringify(FX)
  );
  ok('Улучшенный ход (воздух) 2: по прямой ×4, Ход в бою не меняется', new RegExp('по прямой до ' + FX.want * 4).test(FX.why), FX.why);
  ok('Яд: задержка 1 мин у МР +1 — 2 мин (с. 438)', Math.abs(FX.next - 2) < 1e-9, FX.next);
  ok('/stealth бросает Скрытность', /Скрытность: 3d6 = \d+ против \d+/.test(M.cmd), M.cmd.slice(0, 160));
  // ---------- 5. PF2e: действия за ход ----------
  const P = await p.evaluate(async () => {
    const TA = VTT.TurnAct,
      h = L => ({ conds: L.map(([id, n, dur]) => ({ id, n: n || 0, ...(dur ? { dur: { n: 1, unit: 'min' } } : {}) })) });
    const pl = L => {
      const r = TA.pf2Plan(h(L));
      return [r.acts, r.stunLeft, r.react];
    };
    return {
      none: pl([]),
      sl1: pl([['slowed', 1]]),
      st1: pl([['stunned', 1]]),
      st4: pl([['stunned', 4]]),
      book: pl([
        ['stunned', 1],
        ['slowed', 2],
      ]),
      q: pl([['quickened'], ['slowed', 1]]),
      dur: pl([['stunned', 1, true]]),
    };
  });
  ok('PF2e: обычный ход — 3 действия и реакция', JSON.stringify(P.none) === '[3,0,true]', JSON.stringify(P.none));
  ok('Замедлен 1: 2 действия', P.sl1[0] === 2, JSON.stringify(P.sl1));
  ok('Оглушен 1: 2 действия, оглушение снимается', JSON.stringify(P.st1) === '[2,0,true]', JSON.stringify(P.st1));
  ok('Оглушен 4: 0 действий, остается 1, без реакции', JSON.stringify(P.st4) === '[0,1,false]', JSON.stringify(P.st4));
  ok('Оглушен 1 и Замедлен 2: 1 действие (пример правила)', P.book[0] === 1, JSON.stringify(P.book));
  ok('Ускорен и Замедлен 1: 3 действия', P.q[0] === 3, JSON.stringify(P.q));
  ok('Оглушен на время: все действия потеряны', P.dur[0] === 0 && P.dur[2] === false, JSON.stringify(P.dur));
  // бой: начало хода тратит «Оглушен», удар тратит действие, без действий удар не идет
  const PB = await p.evaluate(async pid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.addExternal({ charId: pid, name: 'Мечник PF2' });
    const g = TS.sc.grid.size,
      t = TS.sc.tokens.find(x => x.charId === pid),
      ch = TS.chars[pid];
    TS.sc.tokens = TS.sc.tokens.filter(x => x === t || x.id === 'mk3');
    TS.sc.csys = 'pf2e';
    t.x = g * 2;
    t.y = g * 3;
    const mk = TS.sc.tokens.find(x => x.id === 'mk3');
    mk.ac = 5;
    ch.data.conds = [{ id: 'stunned', n: 2 }];
    const C = TS.sc.combat;
    Object.assign(C, { on: true, round: 1, active: t.id, list: [{ tid: t.id, init: 10 }] });
    VTT.bus.emit('turnStart', { sc: TS.sc, tid: t.id });
    const A = VTT.TurnAct.ta(t),
      o = { acts: A.acts, react: A.react, stun: (ch.data.conds.find(x => x.id === 'stunned') || {}).n || 0 };
    TS.sel = t;
    t.tgt = 'mk3';
    o.line = VTT.Table.kit.targetBox(t).includes('действий 1 из 1');
    await VTT.Table.kit.attack(t, 0);
    o.after1 = [A.acts, A.atk];
    await VTT.Table.kit.attack(t, 0);
    o.after2 = [A.acts, A.atk];
    // кнопка «+1» возвращает действие
    document.body.insertAdjacentHTML('beforeend', '<button id="tact1" data-tact="1"></button>');
    document.getElementById('tact1').click();
    document.getElementById('tact1').remove();
    o.plus = A.acts;
    // реакция: удар с отметкой «Реакция» тратит ее, второй раз — нельзя
    t.tnomap = true;
    await VTT.Table.kit.attack(t, 0);
    o.react1 = A.react;
    const n = A.atk;
    await VTT.Table.kit.attack(t, 0);
    o.react2 = A.atk === n;
    delete t.tnomap;
    // отмена удара возвращает действие и счет ударов
    A.acts = 1;
    const atk0 = A.atk;
    await VTT.Table.kit.attack(t, 0);
    const rec = (TS.sc.atkLog || [])[0];
    o.undo0 = [A.acts, A.atk - atk0];
    if (rec) await VTT.Table.kit.undoAttack(rec.id);
    o.undo1 = [A.acts, A.atk - atk0];
    // заклинание со стола: «Телекинетическая рука» (2 действия) тратит 2; реакция — реакцию; не хватает действий — отказ
    const S = await VTT.Sys.get('pf2e');
    ch.data.spells = ['telekinetic-hand'];
    A.acts = 3;
    A.react = true;
    const fb = { dataset: { sc5: 'cast', sid: 'telekinetic-hand' }, closest: () => null };
    o.sp1 = [VTT.SpellCast5.click(S, ch, fb), A.acts];
    o.sp2 = [VTT.SpellCast5.click(S, ch, fb), A.acts];
    const pr = VTT.SpellCast5.pfActions(ch, { time: 'reaction' });
    if (pr && pr.go) pr.go();
    o.spR = [A.react, (VTT.SpellCast5.pfActions(ch, { time: 'reaction' }) || {}).refuse || ''];
    VTT.bus.emit('combatEnd', { sc: TS.sc });
    o.ended = A.acts === undefined;
    C.on = false;
    return o;
  }, pid);
  ok('Начало хода: Оглушен 2 — потеряно 2 действия, оглушение снято', PB.acts === 1 && PB.stun === 0, JSON.stringify(PB));
  ok('Панель цели: «действий 1 из 1»', PB.line);
  ok('Удар тратит действие', PB.after1[0] === 0 && PB.after1[1] === 1, JSON.stringify(PB.after1));
  ok('Без действий удар не идет', PB.after2[0] === 0 && PB.after2[1] === 1, JSON.stringify(PB.after2));
  ok('Кнопка «+1» возвращает действие', PB.plus === 1, PB.plus);
  ok('Реакция тратится один раз', PB.react1 === false && PB.react2, JSON.stringify(PB));
  ok('После боя учета действий нет', PB.ended);
  ok(
    'Отмена удара возвращает действие и счет ударов',
    JSON.stringify(PB.undo0) === '[0,1]' && JSON.stringify(PB.undo1) === '[1,0]',
    JSON.stringify([PB.undo0, PB.undo1])
  );
  ok('Заклинание в 2 действия тратит 2', PB.sp1[0] === true && PB.sp1[1] === 1, JSON.stringify(PB.sp1));
  ok('Не хватает действий — заклинание не идет', PB.sp2[0] === false && PB.sp2[1] === 1, JSON.stringify(PB.sp2));
  ok('Заклинание-реакция тратит реакцию', PB.spR[0] === false && /реакция/.test(PB.spR[1]), JSON.stringify(PB.spR));
  ok('Без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
