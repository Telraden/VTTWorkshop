// 0.038d: строка бросков (d%, несколько групп со множителем, ошибки в скобках); копия заряженного оружия — свой номер,
// без магазина; ход по сцене, которая не открыта у ведущего, проверяется стенами (и при закрытом столе).
// Запуск: node tools/tests/rvx2.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(2500);
  const d = await p.evaluate(() => {
    const V = window.VTT,
      sh = e => {
        try {
          return V.parseExpr(e)
            .map(x => [x.sg, x.n || 0, x.f || 0, x.c || 0, x.m || 1].join(':'))
            .join(' ');
        } catch (er) {
          return 'ERR ' + er;
        }
      },
      rng = e => {
        let lo = 1e9,
          hi = -1e9;
        for (let i = 0; i < 3000; i++) {
          const v = V.rollExpr(e).total;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        return lo + '..' + hi;
      };
    return {
      pct: sh('d%'),
      two: sh('(1d4)*2+(1d6)*3'),
      neg: sh('-(1d4)*2+10'),
      pre: sh('2*(1d8+1)-1'),
      flat: sh('1d6*2'),
      old: sh('(6d6)*4'),
      plain: sh('2d6+3'),
      open: sh('(1d4'),
      close: sh('1d4)'),
      rPct: rng('d%'),
      rTwo: rng('(1d4)*2+(1d6)*3'),
      rNeg: rng('-(1d4)*2+10'),
    };
  });
  ok('d% — это d100', d.pct === '1:1:100:0:1' && d.rPct === '1..100', d.pct + ' ' + d.rPct);
  ok('две группы со множителем', d.two === '1:1:4:0:2 1:1:6:0:3' && d.rTwo === '5..26', d.two + ' ' + d.rTwo);
  ok('группа со знаком минус', d.neg === '-1:1:4:0:2 1:0:0:10:1' && d.rNeg === '2..8', d.neg + ' ' + d.rNeg);
  ok('множитель перед группой', d.pre === '1:1:8:0:2 1:0:0:1:2 -1:0:0:1:1', d.pre);
  ok(
    'множитель без скобок и прежние записи',
    d.flat === '1:1:6:0:2' && d.old === '1:6:6:0:4' && d.plain === '1:2:6:0:1 1:0:0:3:1',
    [d.flat, d.old, d.plain].join(' | ')
  );
  ok('ошибка в скобках — понятное сообщение', /не закрыта/.test(d.open) && /лишняя/.test(d.close), d.open + ' | ' + d.close);
  // копия заряженного оружия
  const w = await p.evaluate(async () => {
    const { dupRec } = await import('./gurps-edit.js');
    const rif = { id: 'a1', uid: 'w1', name: 'Rifle', loaded: 'm1' },
      n = dupRec(rif),
      mag = { id: 'a2', uid: 'm1', name: 'Magazine', mag: { cap: 30, cur: 30, wpn: 'w1' } },
      m2 = dupRec(mag);
    return {
      newId: n.id !== rif.id,
      newUid: n.uid !== rif.uid && !!n.uid,
      unloaded: !n.loaded,
      origLoaded: rif.loaded === 'm1',
      magWpn: m2.mag.wpn === 'w1',
      magUid: m2.uid !== 'm1',
    };
  });
  ok('копия оружия: свой номер, без магазина; оригинал заряжен', w.newId && w.newUid && w.unloaded && w.origLoaded, JSON.stringify(w));
  ok('копия магазина: свой номер, к тому же оружию', w.magWpn && w.magUid, JSON.stringify(w));
  // стены на неоткрытой сцене
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const sid = await p.evaluate(() =>
    VTT.Table.sceneAdd('Подвал', {
      grid: { size: 70, show: true },
      walls: [{ id: 'wq', x1: 245, y1: 0, x2: 245, y2: 700 }],
      tokens: [
        { id: 'tk1', name: 'Герой', charId: 'ch1', x: 70, y: 70, size: 1 },
        { id: 'tk2', name: 'Спутник', charId: 'ch2', x: 70, y: 210, size: 1 },
      ],
    })
  );
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(800);
  const ext = await p.evaluate(async () => {
    const T = VTT.Table,
      okf = () => true,
      a = await T.moveExternal('tk1', 350, 70, okf),
      b2 = await T.moveExternal('tk1', 140, 140, okf),
      st = await VTT.Parts.load('table', 'scenes'),
      t = st.scenes.flatMap(s => s.tokens || []).find(x => x.id === 'tk1');
    // открытой будет другая сцена
    const other = await T.sceneAdd('Двор'),
      st2 = await VTT.Parts.load('table', 'scenes');
    st2.active = other;
    await VTT.Parts.save('table', 'scenes', st2);
    return { a, b: b2, x: t.x, y: t.y };
  });
  ok(
    'стол закрыт: сквозь стену нельзя, рядом можно',
    ext.a === 'wall' && ext.b === true && ext.x === 140 && ext.y === 140,
    JSON.stringify(ext)
  );
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const off = await p.evaluate(sid => {
    const D = VTT.Table._dbg(),
      s = D.store.scenes.find(q => q.id === sid),
      t = s.tokens.find(x => x.id === 'tk2'),
      open = D.sc && D.sc.id !== sid,
      r1 = VTT.Table.stepOff(s, t, 420, 210),
      x1 = t.x,
      r2 = VTT.Table.stepOff(s, t, 140, 280);
    return { open, r1, x1, r2, x: t.x, y: t.y, scAfter: D.sc && D.sc.id !== sid };
  }, sid);
  ok(
    'стол открыт на другой сцене: стена держит, ход рядом проходит',
    off.open && off.r1 === false && off.x1 === 70 && off.r2 && off.x === 140 && off.y === 280 && off.scAfter,
    JSON.stringify(off)
  );
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  const bad = out.filter(x => !x.ok).length;
  console.log(`rvx2: ${out.length - bad} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
