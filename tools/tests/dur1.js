// Сроки состояний как у эффектов Foundry: до конца своего хода, до начала хода источника, минуты по часам сцены,
// до конца боя и перевод ходов в минуты при конце боя, приостановка без снятия, откат «Ход назад», порядок событий хода.
// Запуск (нужен сервер на 8765): node tools/tests/dur1.js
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
  const W = (ms = 700) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  // три статиста GURPS в бою: A, B, C по очереди
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size;
    TS.sc.csys = 'gurps4';
    TS.sc.tokens = ['A', 'B', 'C'].map((n, i) => ({
      id: n,
      name: n,
      x: g * (2 + i),
      y: g * 2,
      size: 1,
      hp: { v: 10, max: 10 },
      def: 8,
      conds: [],
    }));
    const C = TS.sc.combat;
    C.on = true;
    C.round = 1;
    C.mode = 'init';
    C.list = TS.sc.tokens.map((t, i) => ({ tid: t.id, init: 30 - i, acted: false, side: 'Противники' }));
    C.active = 'A';
    window.__ev = [];
    for (const k of ['turnEnd', 'roundEnd', 'roundStart', 'turnStart']) VTT.bus.on(k, e => __ev.push(k + ':' + (e.tid || e.round)));
  });
  await W();
  const st = n =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js');
      return TS.sc.tokens.find(t => t.id === n).conds.map(c => c.id + (c.dur ? ':' + c.dur.unit + c.dur.n : ''));
    }, n);
  const go = id =>
    p.evaluate(async id => {
      const { TS } = await import('./table-state.js');
      const C = TS.sc.combat;
      for (const x of C.list) if (x.tid === C.active) x.acted = true;
      if (id === 'A') {
        C.round++;
        C.list.forEach(x => (x.acted = false));
      }
      C.active = id;
    }, id);
  // A: «до конца своего хода»; B: «до начала хода источника A»; C: 2 минуты
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const T = id => TS.sc.tokens.find(t => t.id === id);
    VTT.Conds.add('gurps4', T('A'), 'prone');
    VTT.Conds.setDur(T('A'), 'prone', { n: 1, unit: 'turn', until: 'end', who: 'self' });
    VTT.Conds.add('gurps4', T('B'), 'blind');
    VTT.Conds.setDur(T('B'), 'blind', { n: 1, unit: 'turn', until: 'start', who: 'src', src: 'A' });
    VTT.Conds.add('gurps4', T('C'), 'kneel');
    VTT.Conds.setDur(T('C'), 'kneel', { n: 2, unit: 'min', exp: (TS.sc.wmin || 0) + 2, now: TS.sc.wmin || 0 });
    VTT.Conds.add('gurps4', T('C'), 'crouch');
    VTT.Conds.setDur(T('C'), 'crouch', { n: 1, unit: 'combat' });
  });
  await go('B');
  await W();
  ok('«до конца своего хода»: снято, когда A закончил ход', !(await st('A')).length, JSON.stringify(await st('A')));
  ok('«до начала хода источника»: у B еще висит', (await st('B')).length === 1);
  // откат хода: «Ход назад» возвращает состояние A
  const back = await p.evaluate(async () => {
    const btn = document.createElement('button');
    btn.dataset.tcprev = '1';
    await VTT.Table.kit.onClick({ target: btn });
    return VTT.Table._dbg().sc.combat.active;
  });
  await W();
  ok(
    '«Ход назад»: ходит снова A, его состояние вернулось',
    back === 'A' && (await st('A')).length === 1,
    back + ' ' + JSON.stringify(await st('A'))
  );
  await go('B');
  await W();
  await go('C');
  await W();
  await go('A');
  await W();
  ok('«до начала хода источника A»: снято в начале хода A', !(await st('B')).length, JSON.stringify(await st('B')));
  const ev = await p.evaluate(() => __ev.join(' '));
  ok(
    'порядок событий: конец хода → конец раунда → начало раунда → начало хода',
    /turnEnd:C roundEnd:\d+ roundStart:\d+ turnStart:A/.test(ev),
    ev
  );
  // часы сцены: раунд GURPS — 1 секунда; пропуск 10 минут снимает «2 минуты»
  const wm = await p.evaluate(async () => (await import('./table-state.js')).TS.sc.wmin);
  ok('раунд боя двигает часы сцены (1 с)', wm > 0 && wm < 1, String(wm));
  ok(
    '«2 минуты» еще висит',
    (await st('C')).some(x => /kneel/.test(x))
  );
  // приостановка: «лежа» выключено — штрафа к защитам нет
  const off = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.id === 'A');
    VTT.Conds.add('gurps4', t, 'prone');
    const on = VTT.Conds.gurps(t, 'def', '');
    t.conds.find(c => c.id === 'prone').off = true;
    return [on, VTT.Conds.gurps(t, 'def', ''), !!VTT.Conds.has(t, 'prone')];
  });
  ok('приостановленное состояние не действует и не считается', off[0] < 0 && off[1] === 0 && !off[2], JSON.stringify(off));
  // конец боя: «до конца боя» снято, «2 минуты» остались
  await p.evaluate(async () => {
    const btn = document.createElement('button');
    btn.dataset.tcend = '1';
    await VTT.Table.kit.onClick({ target: btn });
  });
  await W();
  const c1 = await st('C');
  ok(
    'конец боя: «до конца боя» снято, минуты остались',
    !c1.some(x => /crouch/.test(x)) && c1.some(x => /kneel/.test(x)),
    JSON.stringify(c1)
  );
  await p.evaluate(() => VTT.bus.emit('timePass', { min: 10 }));
  await W(300);
  ok('пропуск 10 минут снимает «2 минуты»', !(await st('C')).length, JSON.stringify(await st('C')));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\ndur1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
