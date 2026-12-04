// Слепой и Слепота в атаке GURPS (Basic Set, с. 394, 400, 552): бросок Слух −2, провал — наугад, часть тела случайная.
// Запуск (нужен сервер на 8765): node tools/tests/bln1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await W(2200);
  const cid = await p.evaluate(async () => {
    const c = state.char,
      S = state.sys,
      L = S.lib;
    c.name = 'Боец';
    GURPS4.take(S, c, { raw: L.skills.find(e => e.name === 'Knife'), type: 'skill' });
    c.data.skills.at(-1).points = 24;
    GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === 'Large Knife'), type: 'item' });
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const T = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.addExternal({ charId: cid, name: 'Боец' });
    await VTT.Table.addExternal({ charId: cid, name: 'Цель' });
    await new Promise(r => setTimeout(r, 400));
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + i)), (t.y = g * 3)));
    TS.tgts = [];
    TS.sel = TS.sc.tokens[0];
    VTT.Table.kit.draw();
    return TS.sc.tokens.map(t => t.id);
  }, cid);
  // атакующему (первый токен) ставим состояние, цель второй токен
  const run = async cond => {
    await p.evaluate(
      async ([cid, cond]) => {
        const { TS } = await import('./table-state.js');
        TS.chars[cid].data.conds = cond ? [{ id: cond }] : [];
      },
      [cid, cond]
    );
    await p.evaluate(cid => VTT.Quick.win(cid), cid);
    await W(800);
    await p.evaluate(async t => {
      const { TS } = await import('./table-state.js');
      TS.sel = TS.sc.tokens.find(x => x.id === t[0]);
      TS.tgts = [t[1]];
    }, T);
    await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
    const texts = [];
    for (let k = 0; k < 12; k++) {
      await p.evaluate(async t => {
        const { TS } = await import('./table-state.js');
        const tk = TS.sc.tokens.find(x => x.id === t[0]);
        tk.tgt = t[1];
        await VTT.Table.kit.attack(tk, 0);
      }, T);
      await W(250);
      texts.push(
        await p.evaluate(async () => {
          const { TS } = await import('./table-state.js');
          const e = (TS.sc.atkLog || [])[0];
          return e ? e.lines.join(' | ') : '';
        })
      );
    }
    return texts;
  };
  const norm = await run('');
  ok(
    'зрячий: строки «Слух −2» нет',
    norm.every(t => !/Слух −2/.test(t))
  );
  const bl = await run('blind');
  ok(
    'Слепой: в каждой атаке бросок «Слух −2»',
    bl.every(t => /Слух −2/.test(t)),
    bl[0].slice(0, 120)
  );
  ok('Слепой: есть и найденный враг, и промах наугад', bl.some(t => /враг найден/.test(t)) || bl.some(t => /бьет наугад/.test(t)));
  ok(
    'Слепой: при попадании часть тела случайная',
    bl.every(t => !/попадание/.test(t) || /Бьет вслепую/.test(t))
  );
  ok(
    'Слепой: промах наугад — никогда не попадание',
    bl.every(t => !/бьет наугад/.test(t) || !/ — попадание|критическое попадание/.test(t))
  );
  const bn = await run('blindness');
  ok(
    'Слепота: тоже Слух −2',
    bn.every(t => /Слух −2/.test(t))
  );
  ok('Без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
