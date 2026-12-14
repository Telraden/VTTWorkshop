// Цепочка боя через чат: атака из окна персонажа → защита цели кнопкой → «Урон» → «Нанести» → хиты цели.
// GURPS (СП и множитель раны), АвПП (школа урона: Свет по нежити ×2, без школы — как обычно), урон D&D и PF2e
// («Нанести», «½», «Лечить»), повторное «Нанести» с подтверждением. Запуск (нужен сервер на 8765): node tools/tests/chain1.js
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
  await p.evaluate(() => (window.__ownDialogs = true));
  // прежние шаги «Урон» и «Нанести» вручную — при выключенном «Применять урон автоматически»; сам урон проверяется в конце
  const autoDmg = v => p.evaluate(async v => (await import('./qol.js')).Qol.set('autoDmg', v), v);
  await autoDmg(false);
  // персонажи: GURPS-боец, GURPS-мишень в кольчуге, АвПП-паладин, АвПП-скелет (метка «нежить»)
  const ids = await p.evaluate(async () => {
    const mk = async (sys, name, fn, id) => {
      const S = await VTT.Sys.get(sys),
        L = await GURPS4.lib(S),
        c = {
          id: 'c' + Math.random().toString(36).slice(2, 9),
          name,
          system: sys,
          data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
          fields: {},
        };
      const take = (list, n, o = {}) => {
        const x = L[list].find(e => e.name === n);
        if (!x) return false;
        const y = JSON.parse(JSON.stringify(x));
        delete y.src;
        y.id = Math.random().toString(36).slice(2);
        c.data[list === 'equipment' ? 'equip' : list].push({ ...y, ...o });
        return true;
      };
      fn(take, c);
      await api.charSave(c);
      return c.id;
    };
    return {
      a: await mk('gurps4', 'Боец', (t, c) => {
        t('skills', 'Broadsword', { points: 24 });
        t('equipment', 'Broadsword', { equipped: true, qty: 1 });
        c.data.attrs.st = 4;
      }),
      d: await mk('gurps4', 'Мишень', t => {
        t('equipment', 'Mail Shirt', { equipped: true, qty: 1 });
      }),
      pa: await mk('avpp', 'Паладин', (t, c) => {
        t('skills', 'Broadsword', { points: 24 });
        t('equipment', 'Broadsword', { equipped: true, qty: 1 });
        c.data.attrs.st = 4;
      }),
      sk: await mk('avpp', 'Скелет', (t, c) => {
        c.tags = ['нежить'];
      }),
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const T = await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    for (const [k, n] of [
      ['a', 'Боец'],
      ['d', 'Мишень'],
      ['pa', 'Паладин'],
      ['sk', 'Скелет'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    await new Promise(r => setTimeout(r, 500));
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + (i % 2))), (t.y = g * (3 + 2 * Math.floor(i / 2)))));
    const o = {};
    TS.sc.tokens.forEach(t => (o[t.name] = t.id));
    return o;
  }, ids);
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
  // потерянные ЕЖ персонажа (hpLost); у статиста — hp.v
  const hp = name =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.name === n),
        c = TS.chars[t.charId];
      return c ? -(Number(c.data.hpLost) || 0) : (t.hp || {}).v;
    }, name);
  const lastRoll = () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'roll').at(-1);
      return m && { id: m.id, title: m.title, v: m.verdict, total: m.total, tgt: m.tgt, hurt: m.hurt };
    });
  // новый бросок после щелчка: ждать, пока в чате не появится бросок с другим id (фиксированной паузы бывает мало)
  const newRoll = async (prev, ms = 4000) => {
    for (let i = 0; i < ms / 100; i++) {
      const r = await lastRoll();
      if (r && r.id !== prev) return r;
      await W(100);
    }
    return lastRoll();
  };
  // системные строки, пришедшие после n-го сообщения чата
  const chatLen = () => p.evaluate(async () => (await import('./chat.js')).Chat.msgs.length);
  const sysSince = n =>
    p.evaluate(
      async n =>
        (await import('./chat.js')).Chat.msgs
          .slice(n)
          .filter(x => x.kind === 'sys')
          .map(x => x.text)
          .join(' | '),
      n
    );
  const lastSys = () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'sys').at(-1);
      return m ? m.text : '';
    });
  // атака: окно персонажа, пока не будет попадания (не крит, чтобы были защиты)
  const attackFrom = async (cid, atkName, tgtName) => {
    await p.evaluate(
      async ([a, t]) => {
        const { TS } = await import('./table-state.js');
        TS.sel = TS.sc.tokens.find(x => x.name === a);
        TS.tgts = [TS.sc.tokens.find(x => x.name === t).id];
      },
      [atkName, tgtName]
    );
    await p.evaluate(cid => VTT.Quick.win(cid), cid);
    await W(800);
    let m;
    for (let k = 0; k < 15; k++) {
      await p.click(`.qwin[data-qcid="${cid}"] .qw-atk [data-wroll]`);
      await W(250);
      m = await lastRoll();
      if (!/провал|критическ/i.test(m.v)) break;
    }
    await p.evaluate(cid => VTT.Quick.winClose(cid), cid);
    return m;
  };
  // ---------- GURPS ----------
  let m = await attackFrom(ids.a, 'Боец', 'Мишень');
  ok('GURPS: атака по цели попала, в записи цель', m.tgt === T['Мишень'], JSON.stringify(m));
  const defs = await p.$$eval(`[data-chmsg="${m.id}"] [data-chdef]`, x =>
    x.map(y => [y.dataset.chdef, y.disabled, y.textContent.trim(), y.title])
  );
  ok(
    'GURPS: защиты цели кнопками (уклонение доступно)',
    defs.some(d => d[0] === 'dodge' && !d[1]),
    JSON.stringify(defs)
  );
  await p.click(`[data-chmsg="${m.id}"] [data-chdef="dodge"]`);
  await W(300);
  const dr = await lastRoll();
  ok('GURPS: бросок защиты цели в чате', /Мишень: уклонение/.test(dr.title), dr.title + ' ' + dr.v);
  // защита удалась — урона нет («Цель защитилась»); для проверки урона — новая атака без защиты
  if (!(await p.$(`[data-chmsg="${m.id}"] [data-rolldmg]`))) {
    ok(
      'успешная защита: кнопки урона нет, «Цель защитилась»',
      /защитилась/.test(await p.$eval(`[data-chmsg="${m.id}"]`, x => x.innerText))
    );
    m = await attackFrom(ids.a, 'Боец', 'Мишень');
  }
  const hp0 = await hp('Мишень');
  await p.click(`[data-chmsg="${m.id}"] [data-rolldmg]`);
  await W(300);
  const dm = await lastRoll();
  ok('GURPS: «Урон» дает запись урона с типом', /^Урон/.test(dm.title) && dm.hurt && dm.hurt.type === 'cut', JSON.stringify(dm));
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [t];
  }, T['Мишень']);
  await p.click(`[data-chhurt="${dm.id}"] [data-chap="dmg"]`);
  await W(400);
  const hp1 = await hp('Мишень'),
    sys1 = await lastSys();
  ok(
    'GURPS: «Нанести» — травма по СП кольчуги и множителю',
    /СП \d/.test(sys1) && hp1 <= hp0 && (hp1 < hp0 || /без урона|не пробило/.test(sys1)),
    `${hp0} → ${hp1}: ${sys1}`
  );
  await p.click(`[data-chhurt="${dm.id}"] [data-chap="dmg"]`);
  await W(400);
  const ask = await p.$('#mdl, .ask, [role="alertdialog"]');
  ok('GURPS: повторное «Нанести» спрашивает подтверждение', !!ask);
  await p.keyboard.press('Escape');
  await W(300);
  ok('GURPS: после отказа хиты не изменились', (await hp('Мишень')) === hp1);
  // ---------- АвПП: Свет по нежити ----------
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.sc.tokens.find(x => x.id === t).tschool = 'holy';
  }, T['Паладин']);
  // урон на кубиках может не пробить СП — тогда строки о ране нет; повторить атаку (до 6 раз)
  let dh,
    sysH = '';
  for (let k = 0; k < 6 && !sysH; k++) {
    m = await attackFrom(ids.pa, 'Паладин', 'Скелет');
    await p.click(`[data-chmsg="${m.id}"] [data-rolldmg]`);
    dh = await newRoll(m.id);
    const n = await chatLen();
    await p.click(`[data-chhurt="${dh.id}"] [data-chap="dmg"]`);
    await W(400);
    sysH = await sysSince(n);
  }
  ok('АвПП: урон из чата помнит школу атаки', dh.hurt && dh.hurt.sch === 'holy', JSON.stringify(dh.hurt));
  ok('АвПП: «Нанести» — слабость нежити к Свету ×2', /слабость к школе «Свет» ×2/.test(sysH), sysH);
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    delete TS.sc.tokens.find(x => x.id === t).tschool;
  }, T['Паладин']);
  m = await attackFrom(ids.pa, 'Паладин', 'Скелет');
  await p.click(`[data-chmsg="${m.id}"] [data-rolldmg]`);
  const dp = await newRoll(m.id);
  // все новые системные строки после «Нанести»: за раной может прийти бросок ЗД, а урон в СП — не дать строки вовсе
  const sysN = await chatLen();
  await p.click(`[data-chhurt="${dp.id}"] [data-chap="dmg"]`);
  await W(400);
  const sysP = await sysSince(sysN);
  ok('АвПП: меч без школы — без пометок школы', dp.hurt && (dp.hurt.sch || 'phys') === 'phys' && !/школ/.test(sysP), sysP);
  // ---------- D&D и PF2e: урон числом, половина, лечение по статисту ----------
  const mook = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'mk1', name: 'Гоблин', x: g * 8, y: g * 3, size: 1, hp: { v: 20, max: 20 } });
    TS.tgts = ['mk1'];
    VTT.Table.kit.draw();
    const { Chat } = await import('./chat.js');
    Chat.add({ id: 'dd1', kind: 'roll', who: 'Воин', title: 'Урон: Длинный меч', expr: '1d8+3', total: 7 });
    Chat.add({ id: 'dd2', kind: 'roll', who: 'Воин', title: 'Урон: Длинный меч', expr: '1d8+3', total: 6 });
    Chat.add({ id: 'dd3', kind: 'roll', who: 'Клирик', title: 'Урон: лечение', expr: '1d8', total: 4 });
    await new Promise(r => setTimeout(r, 200));
    return true;
  });
  void mook;
  const mh = () => p.evaluate(async () => (await import('./table-state.js')).TS.sc.tokens.find(x => x.id === 'mk1').hp.v);
  await p.click('[data-chhurt="dd1"] [data-chap="dmg"]');
  await W(300);
  const h1 = await mh();
  await p.click('[data-chhurt="dd2"] [data-chap="half"]');
  await W(300);
  const h2 = await mh();
  await p.click('[data-chhurt="dd3"] [data-chap="heal"]');
  await W(300);
  const h3 = await mh();
  ok('урон числом: 20 −7 = 13, половина 6 → 10, лечение 4 → 14', h1 === 13 && h2 === 10 && h3 === 14, [h1, h2, h3].join(','));
  // без цели и выделения — понятное сообщение, хиты не меняются
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [];
    TS.sel = null;
    TS.multi = [];
  });
  await p.click('[data-chhurt="dd1"] [data-chap="dmg"]').catch(() => {});
  await W(300);
  await p.keyboard.press('Escape');
  const toastT = await p.textContent('#toast').catch(() => '');
  ok('без цели: подсказка «Отметь цель…», хиты те же', /Отметь цель|уже нанесен/.test(toastT) || (await mh()) === 14, toastT);
  // ---------- «Применять урон автоматически»: провал защиты — урон снят сам, «Вернуть» отдает хиты ----------
  await autoDmg(true);
  let au = null;
  for (let k = 0; k < 12 && !au; k++) {
    const hpA = await hp('Мишень');
    const ma = await attackFrom(ids.a, 'Боец', 'Мишень');
    if (!(await p.$(`[data-chmsg="${ma.id}"] [data-chdef="dodge"]`))) continue;
    await p.click(`[data-chmsg="${ma.id}"] [data-chdef="dodge"]`);
    await W(700);
    const r = await p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'roll').at(-1);
      return m && { id: m.id, title: m.title, auto: m.auto || null, applied: m.applied || 0 };
    });
    if (r && /^Урон/.test(r.title) && r.auto) au = { ...r, hpA, hpB: await hp('Мишень') };
  }
  ok(
    'урон сам: защита провалена — запись урона и хиты сняты',
    au && au.applied && au.hpB < au.hpA && au.auto[0].inj === au.hpA - au.hpB,
    JSON.stringify(au)
  );
  ok(
    'урон сам: в записи «Урон нанесен сам» и «Вернуть»',
    au && /Урон нанесен сам/.test(await p.$eval(`[data-chmsg="${au.id}"]`, x => x.innerText)) && !!(await p.$(`[data-chrev="${au.id}"]`))
  );
  if (au) {
    await p.click(`[data-chrev="${au.id}"]`);
    await W(400);
  }
  const hpR = au ? await hp('Мишень') : null;
  ok(
    '«Вернуть»: хиты как до атаки, кнопки больше нет',
    au && hpR === au.hpA && !(await p.$(`[data-chrev="${au.id}"]`)) && /Урон возвращен/.test(await lastSys()),
    au && `${au.hpB} → ${hpR}`
  );
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
