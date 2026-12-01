// Учет действий за ход и боевые опции GURPS (Basic Set, с. 369–377): блок раз за ход, повторное парирование −4,
// отступление +3 к уклонению, обманная атака (−1 к защитам цели), быстрый удар (две атаки −6) со стола, сброс в начале хода,
// прицеливание по ходам, накопленное движение, штраф дальности с линейки в корзину, предупреждение маневра.
// Запуск (нужен сервер на 8765): node tools/tests/act1.js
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
  const cid = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      c = {
        id: 'cact1',
        name: 'Мечник',
        system: 'gurps4',
        data: { total: 200, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
        fields: {},
      };
    for (const [n, pts] of [['Broadsword', 24]]) {
      const x = JSON.parse(JSON.stringify(L.skills.find(s => s.name === n)));
      delete x.src;
      x.points = pts;
      c.data.skills.push(x);
    }
    const w = JSON.parse(JSON.stringify(L.equipment.find(e => e.name === 'Broadsword')));
    delete w.src;
    w.id = 'w1';
    w.equipped = true;
    c.data.equip.push(w);
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'gurps4';
    await VTT.Table.addExternal({ charId: cid, name: 'Мечник' });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'st', name: 'Страж', x: g * 6, y: g * 3, size: 1, hp: { v: 40, max: 40 }, def: 9, par: 10, blk: 10, ht: 12 });
    const a = TS.sc.tokens.find(t => t.charId === cid);
    a.x = g * 5;
    a.y = g * 3;
  }, cid);
  // защиты из чата: блок раз за ход, второе парирование −4
  const d1 = await p.evaluate(async () => {
    const { defOptions } = await import('./dmg-apply.js');
    const { TS } = await import('./table-state.js');
    const g = TS.sc.tokens.find(t => t.id === 'st'),
      a = TS.sc.tokens.find(t => t.name === 'Мечник');
    const o0 = defOptions('st', a.id, 0, 0);
    VTT.TurnAct.count(g, 'block');
    VTT.TurnAct.count(g, 'parry');
    const o1 = defOptions('st', a.id, 0, 0),
      o2 = defOptions('st', a.id, 0, 0, 2);
    return { p0: o0.D.parry, p1: o1.D.parry, bw: o1.why.block, dec: [o0.D.dodge, o2.D.dodge] };
  });
  ok('блок — раз за ход', /блок уже был/.test(d1.bw || ''), d1.bw);
  ok('второе парирование −4', d1.p1 === d1.p0 - 4, JSON.stringify(d1));
  ok('обманная атака 2: защиты цели −2', d1.dec[1] === d1.dec[0] - 6 || d1.dec[1] === d1.dec[0] - 2, JSON.stringify(d1.dec));
  // начало хода: счетчики сброшены
  const reset = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    VTT.bus.emit('turnStart', { sc: TS.sc, tid: 'st' });
    return VTT.TurnAct.ta(TS.sc.tokens.find(t => t.id === 'st'));
  });
  ok('начало хода цели: блок и парирования снова доступны', reset.block === 0 && reset.parry === 0, JSON.stringify(reset));
  // отступление в чате: +3 к уклонению
  const rt = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(t => t.name === 'Мечник');
    TS.sc.combat.on = false;
    VTT.Table.kit.side && VTT.Table.kit.side.show('chat');
    const { Chat } = await import('./chat.js');
    Chat.add({
      id: 'r1',
      kind: 'roll',
      who: 'Мечник',
      title: 'Атака',
      expr: '3d6 против 14',
      total: 9,
      verdict: 'Успех',
      tgt: 'st',
      atk: a.id,
    });
    await new Promise(r => setTimeout(r, 200));
    const cb = document.querySelector('[data-chdefm="r1"] [data-chopt="retreat"]');
    if (!cb) return { none: true };
    cb.checked = true;
    document.querySelector('[data-chdefm="r1"] [data-chdef="dodge"]').click();
    await new Promise(r => setTimeout(r, 200));
    const d = Chat.msgs.filter(x => x.kind === 'roll').at(-1);
    return { t: d.title, expr: d.expr, ta: VTT.TurnAct.ta(TS.sc.tokens.find(t => t.id === 'st')) };
  });
  ok('отступление: уклонение 9 + 3 = 12, отмечено за ход', /против 12/.test(rt.expr || '') && rt.ta && rt.ta.retreat, JSON.stringify(rt));
  // атака со стола: обманная и быстрый удар
  const at = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(t => t.name === 'Мечник');
    a.tgt = 'st';
    a.tdec = 1;
    a.trapid = true;
    a.man = 'attack';
    TS.sel = a;
    const n0 = (TS.sc.atkLog || []).length;
    await VTT.Table.kit.attack(a, 0);
    await new Promise(r => setTimeout(r, 300));
    const L = (TS.sc.atkLog || []).slice(0, (TS.sc.atkLog || []).length - n0);
    return { n: (TS.sc.atkLog || []).length - n0, txt: L.map(x => (x.lines || []).join(' / ')).join(' || ') };
  });
  ok('быстрый удар: две атаки, обе с −6', at.n === 2 && (at.txt.match(/быстрый удар −6/g) || []).length === 2, at.txt.slice(0, 300));
  ok('с быстрым ударом навык 10 — обманная атака не опускает ниже 10', !/обманная/.test(at.txt));
  const dc = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(t => t.name === 'Мечник');
    delete a.trapid;
    a.tdec = 1;
    const n0 = (TS.sc.atkLog || []).length;
    await VTT.Table.kit.attack(a, 0);
    await new Promise(r => setTimeout(r, 300));
    return (TS.sc.atkLog || [])
      .slice(0, (TS.sc.atkLog || []).length - n0)
      .map(x => (x.lines || []).join(' / '))
      .join(' || ');
  });
  ok('обманная атака в записи атаки', /обманная атака −2, защита цели −1/.test(dc), dc.slice(0, 200));
  // движение копится за ход
  const mv = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(t => t.name === 'Мечник');
    TS.sc.combat.on = true;
    TS.sc.combat.active = a.id;
    a.ta = { atk: 0, parry: 0, block: 0, moved: 3 };
    const m = VTT.TurnAct.ta(a);
    return { ...VTT.Table.kit.moveLimit(a), mig: m.moved === 3 && a.ta === undefined && a.mod.turn.moved === 3 };
  });
  ok('старое поле t.ta переносится в t.mod.turn', mv && mv.mig, JSON.stringify(mv));
  ok('предел движения за ход GURPS — по маневру', mv && mv.lim >= 1 && /маневр|ход/.test(mv.why), JSON.stringify(mv));
  // линейка: штраф дальности в корзину
  const rb = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.combat.on = false;
    const g = TS.sc.grid.size;
    VTT.Table.kit.setTool && VTT.Table.kit.setTool('measure');
    const cv = document.querySelector('.tb-cv'),
      r = cv.getBoundingClientRect(),
      v = TS.view,
      P = (x, y) => [r.left + v.x + x * v.s, r.top + v.y + y * v.s];
    const [x1, y1] = P(g * 2, g * 8),
      [x2, y2] = P(g * 14, g * 8);
    const ev = (t, x, y) =>
      cv.dispatchEvent(
        new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, pointerId: 1 })
      );
    ev('pointerdown', x1, y1);
    ev('pointermove', x2, y2);
    ev('pointerup', x2, y2);
    await new Promise(r => setTimeout(r, 200));
    return VTT.Basket.items.map(x => x.name + ' ' + x.v);
  });
  ok(
    'линейка: штраф дальности в корзине',
    rb.some(x => /^дальность \d+ ярд\. -\d/.test(x)),
    JSON.stringify(rb)
  );
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nact1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
