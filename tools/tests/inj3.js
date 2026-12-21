// Аудит 8, В10: урон атаки со стола по токену с листом идет единым путем (T.injure): события preDamage и damage,
// у D&D — проверка концентрации и «без сознания» на нуле хитов; GURPS — шок и ЕЖ; итог движка (out.left) доходит до атаки.
// Запуск (нужен сервер на 8765): node tools/tests/inj3.js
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
      m: await mk('dnd2024', 'Маг', { hist: [{ cls: 'wizard' }], base: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 } }),
      f: await mk('dnd2024', 'Боец', { hist: [{ cls: 'fighter' }], base: { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }),
      g: await mk('gurps4', 'Воин', { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] }),
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    for (const [k, n] of [
      ['m', 'Маг'],
      ['f', 'Боец'],
      ['g', 'Воин'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    await new Promise(r => setTimeout(r, 400));
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + i)), (t.y = g * 3)));
    TS.sc.csys = 'dnd2024';
  }, ids);
  // удар тем же кодом, что и атака со стола (attack.js → applyStrikeHurt)
  const strike = (name, dmg, kind) =>
    p.evaluate(
      async ({ name, dmg, kind }) => {
        const { TS } = await import('./table-state.js');
        const { bus } = await import('./reg.js');
        const { applyStrikeHurt } = await import('./attack-hurt.js');
        const g = TS.sc.tokens.find(x => x.name === name),
          gch = TS.chars[g.charId],
          GS = await VTT.Sys.get(gch.system),
          GE = VTT.Sys.eng(GS),
          L = [],
          seen = [];
        const h1 = e => void (e.t === g && seen.push('pre')),
          h2 = e => void (e.t === g && seen.push('dmg:' + e.inj));
        bus.on('preDamage', h1);
        bus.on('damage', h2);
        const hp0 = GE.defOf(GS, gch.data).hp;
        await applyStrikeHurt(
          { t: TS.sc.tokens[0], g, a: { kind }, gch, GE, GS, L, nm: name, h: { T: VTT.Table.kit } },
          { dmg, track: undefined, gInj: kind === 'gurps' ? {} : null },
          {}
        );
        bus.off && (bus.off('preDamage', h1), bus.off('damage', h2));
        return { seen, L, hp0, hp1: GE.defOf(GS, gch.data).hp, conds: VTT.Conds.get(gch.data).map(c => c.id) };
      },
      { name, dmg, kind }
    );
  const chat = async () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      return Chat.msgs.filter(x => x.kind === 'sys' || x.kind === 'roll').map(x => (x.who || '') + ': ' + (x.text || x.title || ''));
    });
  // 1. D&D: концентрация после атаки
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.name === 'Маг');
    VTT.Conds.add('dnd2024', TS.chars[t.charId].data, 'concentration');
  });
  const r1 = await strike('Маг', 3, 'dnd');
  await W(600);
  const c1 = (await chat()).join('\n');
  ok('D&D: атака шлет preDamage и damage', r1.seen.join() === 'pre,dmg:3', r1.seen.join());
  ok('D&D: хиты уменьшились на 3', r1.hp0 - r1.hp1 === 3, `${r1.hp0} → ${r1.hp1}`);
  ok('D&D: после атаки — бросок концентрации, КС 10', /КС 10/.test(c1), c1.slice(-200));
  ok(
    'D&D: в журнале атаки остаток хитов',
    r1.L.some(x => /осталось \d+ из \d+/.test(x)),
    r1.L.join(' | ')
  );
  // 2. D&D: ноль хитов — без сознания
  const r2 = await strike('Боец', 9, 'dnd');
  await W(400);
  const r2b = r2.hp1 > 0 ? await strike('Боец', r2.hp1, 'dnd') : r2;
  await W(400);
  ok(
    'D&D: на нуле хитов после атаки — «без сознания»',
    r2b.hp1 === 0 && r2b.conds.includes('unconscious'),
    `${r2b.hp1} ${r2b.conds.join()}`
  );
  // 3. D&D: мгновенная смерть доходит до журнала атаки (итог движка через out.left)
  const r3 = await strike('Маг', 500, 'dnd');
  ok(
    'D&D: огромный урон — «Мгновенная смерть» в журнале атаки',
    r3.L.some(x => /Мгновенная смерть/.test(x)),
    r3.L.join(' | ')
  );
  // 4. GURPS: ЕЖ, шок и события
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'gurps4';
  });
  const r4 = await strike('Воин', 3, 'gurps');
  ok('GURPS: атака шлет preDamage и damage', r4.seen.join() === 'pre,dmg:3', r4.seen.join());
  ok('GURPS: ЕЖ уменьшились на 3', r4.hp0 - r4.hp1 === 3, `${r4.hp0} → ${r4.hp1}`);
  const sh = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.name === 'Воин');
    const c = VTT.Conds.get(TS.chars[t.charId].data).find(c => c.id === 'shock');
    return c ? [0, c.n] : null;
  });
  ok('GURPS: шок записан один раз (3)', sh && Number(sh[1]) === 3, String(sh && sh[1]));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`inj3: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
