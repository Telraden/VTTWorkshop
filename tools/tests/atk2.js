// Атака GURPS в чате: цель и атакующий берутся в момент броска. Окно персонажа открыто до отметки цели, ячейка панели
// быстрых действий старой версии (без урона и персонажа), «Еще раз», атака из полного листа, два токена одного персонажа.
// У успешной атаки в записи — кнопка урона и защиты цели. Запуск (нужен сервер на 8765): node tools/tests/atk2.js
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
  // два токена одного персонажа (как на снимке тестера); цель пока не отмечена
  const T = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.addExternal({ charId: cid, name: 'Боец' });
    await VTT.Table.addExternal({ charId: cid, name: 'Боец' });
    await new Promise(r => setTimeout(r, 400));
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (3 + i)), (t.y = g * 3)));
    TS.tgts = [];
    TS.sel = TS.sc.tokens[0];
    VTT.Table.kit.draw();
    return TS.sc.tokens.map(t => t.id);
  }, cid);
  await p.evaluate(cid => VTT.Quick.win(cid), cid);
  await W(1000);
  // цель отмечена после того, как окно нарисовано
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [t];
  }, T[1]);
  const last = () =>
    p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'roll').at(-1),
        li = m && document.querySelector(`[data-chmsg="${m.id}"]`);
      return (
        m && {
          tgt: m.tgt,
          atk: m.atk,
          dmg: m.dmg,
          v: m.verdict,
          dmgBtn: !!(li && li.querySelector('[data-rolldmg]')),
          def: !!(li && li.querySelector('[data-chdef]')),
        }
      );
    });
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
  const hitUntil = async fn => {
    let m;
    for (let k = 0; k < 10; k++) {
      await fn();
      await W(300);
      m = await last();
      if (m && !/провал|критическ/i.test(m.v)) break;
    }
    return m;
  };
  let m = await hitUntil(() => p.click('.qwin .qw-atk [data-wroll]'));
  ok('окно открыто до отметки цели: цель и атакующий в записи', m.tgt === T[1] && m.atk === T[0], JSON.stringify(m));
  ok('успешная атака: кнопка урона и защиты', m.dmgBtn && m.def, JSON.stringify(m));
  // повтор того же броска после смены цели: цель новая (теперь — первый токен, атакует второй)
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [t[0]];
    TS.sel = TS.sc.tokens.find(x => x.id === t[1]);
  }, T);
  m = await hitUntil(() =>
    p.evaluate(async () => {
      const { Dice, rollAny } = await import('./util-dice.js');
      return Dice.cur && rollAny({ ...Dice.cur.spec, _final: true, _notes: Dice.cur.notes });
    })
  );
  ok('повтор броска: цель и атакующий текущие, не совпадают', m.tgt === T[0] && m.atk === T[1], JSON.stringify(m));
  // ячейка панели старой версии: только бросок под 12 без урона и персонажа
  await p.evaluate(async cid => {
    await VTT.Hotbar.put(5, {
      kind: 'roll',
      name: 'Large Knife (Swung): атака',
      charId: cid,
      spec: { kind: 'gurps', title: 'Large Knife (Swung): атака', target: 16, tags: ['atk'] },
    });
  }, cid);
  m = await hitUntil(() => p.evaluate(async () => VTT.Hotbar.run(VTT.Hotbar.slot(5))));
  ok(
    'старая ячейка панели: урон из листа, цель и атакующий',
    m.dmg && m.tgt === T[0] && m.atk === T[1] && m.dmgBtn && m.def,
    JSON.stringify(m)
  );
  // «Подтверждать бросок»: ячейка панели открывает то же окно, что кнопки листа; Shift — без окна
  await p.evaluate(() => (VTT.ROLL_CONFIRM = true));
  await p.evaluate(() => VTT.Hotbar.run(VTT.Hotbar.slot(5)));
  await W(400);
  const rc = !!(await p.$('#rcWin'));
  const rcLoc = !!(await p.$('#rcWin #rcLoc'));
  if (rc) await p.click('#rcGo');
  await W(400);
  const afterGo = await last();
  ok(
    'панель быстрых действий: окно подтверждения броска с выбором части тела',
    rc && rcLoc && afterGo.tgt === T[0],
    JSON.stringify(afterGo)
  );
  await p.evaluate(() => VTT.Hotbar.run(VTT.Hotbar.slot(5), true));
  await W(400);
  ok('Shift — бросок без окна', !(await p.$('#rcWin')));
  await p.evaluate(() => (VTT.ROLL_CONFIRM = false));
  // без цели на столе — без защит, урон есть
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [];
  });
  m = await hitUntil(() => p.click('.qwin .qw-atk [data-wroll]'));
  ok('без отметки цели: защит нет, урон есть («Нанести» — по выбранному токену)', !m.tgt && !m.def && m.dmgBtn, JSON.stringify(m));
  // полный лист: атака оружием
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [t[1]];
    TS.sel = TS.sc.tokens.find(x => x.id === t[0]);
  }, T);
  await p.evaluate(cid => VTT.Quick.winClose(cid), cid);
  await p.click('#goHome');
  await W(500);
  await p.click('.copen >> text=Боец');
  await W(900);
  await p.click('[data-tab="sheet"]');
  await W(900);
  // вид «Инвентарь» (по умолчанию) показывает атаки сразу, без вкладок; прежний вид — на одной из вкладок
  let sheetBtn = await p.$('[data-wroll*="atk"]:visible');
  for (const t of sheetBtn ? [] : await p.$$eval('[data-ptab]', x => x.map(y => y.dataset.ptab))) {
    await p.click(`[data-ptab="${t}"]`).catch(() => {});
    await W(200);
    sheetBtn = await p.$('[data-wroll*="atk"]:visible');
    if (sheetBtn) break;
  }
  ok('в полном листе есть кнопка атаки оружием', !!sheetBtn);
  if (sheetBtn) {
    m = await hitUntil(() => sheetBtn.click());
    ok('полный лист: цель и атакующий в записи атаки', m.tgt === T[1] && m.atk === T[0], JSON.stringify(m));
  }
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
