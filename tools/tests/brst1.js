// Стрельба GURPS из окна персонажа и листа (Basic Set, с. 373–375): число выстрелов до скорострельности, бонус очереди,
// попадания по запасу успеха и отдаче, урон по каждому попаданию, защита снимает попадания, патроны из магазина.
// Запуск (нужен сервер на 8765): node tools/tests/brst1.js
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
  // стрелок с автоматом и заряженным магазином на 30
  const cid = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      c = {
        id: 'cshoot1',
        name: 'Стрелок',
        system: 'gurps4',
        data: { total: 300, tl: 8, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
        fields: {},
      };
    const sk = L.skills.find(e => e.name === 'Guns' && e.specialization === 'Rifle') || L.skills.find(e => e.name === 'Guns'),
      s1 = JSON.parse(JSON.stringify(sk));
    delete s1.src;
    s1.specialization = 'Rifle';
    s1.points = 24;
    c.data.skills.push(s1);
    const w = JSON.parse(JSON.stringify(L.equipment.find(e => e.name === 'Assault Rifle, 5.56mm')));
    delete w.src;
    w.id = 'w1';
    w.equipped = true;
    w.qty = 1;
    c.data.equip.push(w);
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const T = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.addExternal({ charId: cid, name: 'Стрелок' });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'tg', name: 'Мишень', x: g * 8, y: g * 3, size: 1, hp: { v: 40, max: 40 }, def: 9 });
    const a = TS.sc.tokens.find(t => t.charId === cid);
    TS.sel = a;
    TS.tgts = ['tg'];
    // магазин: тот же механизм, что в листе (Ammo)
    const ch = TS.chars[cid],
      { Ammo } = await import('./util.js'),
      w = ch.data.equip[0];
    const mag = Ammo.newMag ? Ammo.newMag(ch.data.equip, w, 30) : null;
    return {
      a: a.id,
      mag: !!mag,
      tracked: Ammo.tracked(ch.data.equip, w),
      rof: VTT.GURPS4.strikeList(VTT.Sys.now('gurps4'), ch.data).map(x => [x.name, x.rof, x.rcl, x.ranged]),
    };
  }, cid);
  console.log('     оружие:', JSON.stringify(T.rof), 'магазин:', T.mag, T.tracked);
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
  await p.evaluate(cid => VTT.Quick.win(cid), cid);
  await W(1000);
  const inp = await p.$('.qwin .qw-shots');
  ok('у автомата в окне персонажа есть поле «Выстрелов»', !!inp, inp ? await inp.getAttribute('max') : '');
  if (inp) await inp.fill('12');
  const last = () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'roll').at(-1);
      return m && { id: m.id, v: m.verdict, shots: m.shots, hits: m.hits, rcl: m.rcl, mods: m.mods, ammo: m.ammo, total: m.total };
    });
  let m;
  for (let i = 0; i < 12; i++) {
    await p.click('.qwin .qw-atk [data-wroll]');
    await W(250);
    m = await last();
    if (m && !/провал|критическ/i.test(m.v) && m.hits > 1) break;
  }
  ok(
    'очередь 12: бонус +2 к попаданию (Basic Set, с. 373)',
    m && (m.mods || []).some(x => /очередь 12/.test(x.n) && x.v === 2),
    JSON.stringify(m && m.mods)
  );
  const [roll, tg] = String(m.total).split('/').map(Number);
  ok(
    'попаданий: 1 + запас / отдача, не больше 12',
    m.hits === Math.min(12, 1 + Math.floor(Math.max(0, tg - roll) / (m.rcl || 1))),
    JSON.stringify(m)
  );
  const card = await p.$eval(`[data-chmsg="${m.id}"]`, x => x.innerText);
  ok('в записи: «Очередь 12: попаданий N»', /Очередь 12: попаданий \d+/.test(card), card.replace(/\n/g, ' | ').slice(0, 200));
  // защита: успех снимает попадания
  const h0 = m.hits;
  let after = null;
  // защита проверяется на успех: бросок кубиков подменен на минимум (3d6 = 3), иначе тест зависит от удачи
  await p.evaluate(() => {
    window.__rnd = Math.random;
    Math.random = () => 0.01;
  });
  for (let i = 0; i < 8; i++) {
    const btn = await p.$(`[data-chmsg="${m.id}"] [data-chdef="dodge"]:not([disabled])`);
    if (!btn) break;
    await btn.click();
    await W(250);
    // ждем запись броска защиты: исход бывает пуст, пока чат не дорисован
    await p
      .waitForFunction(
        async () => {
          const { Chat } = await import('./chat.js');
          const d = Chat.msgs.filter(y => y.kind === 'roll').at(-1);
          return d && d.verdict;
        },
        null,
        { timeout: 3000 }
      )
      .catch(() => {});
    const mm = await p.evaluate(async id => {
      const { Chat } = await import('./chat.js');
      const x = Chat.msgs.find(y => y.id === id),
        d = Chat.msgs.filter(y => y.kind === 'roll').at(-1);
      return { hits: x.hits, defended: x.defended, dv: d.verdict };
    }, m.id);
    if (mm.hits < h0 || mm.defended) {
      after = mm;
      break;
    }
  }
  await p.evaluate(() => (Math.random = window.__rnd));
  ok('успешная защита снимает попадания', after && (after.hits < h0 || after.defended), JSON.stringify({ h0, after }));
  // урон по каждому оставшемуся попаданию
  const left = await p.evaluate(async id => (await import('./chat.js')).Chat.msgs.find(y => y.id === id).hits, m.id);
  if (left > 0) {
    const n0 = await p.evaluate(async () => (await import('./chat.js')).Chat.msgs.filter(x => /^Урон/.test(x.title || '')).length);
    await p.click(`[data-chmsg="${m.id}"] [data-rolldmg]`);
    await W(400);
    const n1 = await p.evaluate(async () => (await import('./chat.js')).Chat.msgs.filter(x => /^Урон/.test(x.title || '')).length);
    ok('«Урон ×N» — по записи урона на каждое попадание', n1 - n0 === left, `${n0} → ${n1}, попаданий ${left}`);
  } else ok('все попадания сняты защитой — урона нет', !(await p.$(`[data-chmsg="${m.id}"] [data-rolldmg]`)));
  // лук: стрелы из снаряжения тратятся по одной на выстрел
  const bow = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    const S = VTT.Sys.now('gurps4'),
      L = S.lib,
      ch = TS.chars[cid];
    for (const [n, q] of [
      ['Longbow', 1],
      ['Arrow', 5],
    ]) {
      const x = JSON.parse(JSON.stringify(L.equipment.find(e => e.name === n)));
      delete x.src;
      x.id = 'i' + n;
      x.qty = q;
      x.equipped = true;
      ch.data.equip.push(x);
    }
    const { rollAny } = await import('./util.js');
    rollAny({ kind: 'gurps', title: 'Longbow: атака', target: 12, tags: ['ratk'], ranged: 1, rof: 1, rcl: 1, item: 'Longbow', cid });
    await new Promise(r => setTimeout(r, 200));
    const ar = ch.data.equip.find(e => e.name === 'Arrow');
    return ar ? ar.qty : null;
  }, cid);
  ok('лук: выстрел тратит стрелу (5 → 4)', bow === 4, String(bow));
  // патроны: если магазин есть, расход виден в записи
  ok('расход патронов в записи (если магазин заряжен)', !T.tracked || /выстрелов 12/.test(m.ammo || ''), m.ammo || 'без магазина');
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nbrst1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
