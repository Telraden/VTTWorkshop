// «Использовать» у расходников (item-use.js): разбор эффекта из текста предмета, лечение, ЕУ и запас сил с выбором ресурса и пределом,
// снятие яда, предмет без эффекта → окно «Что дает предмет?», отмена, количество; GURPS, АвПП, D&D, PF2e; кнопка в инвентаре,
// в мини-листе и в панели токена на столе. Запуск (нужен сервер на 8765): node tools/tests/use1.js
const { chromium } = require('playwright');
require('./oldview');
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
  p.setDefaultTimeout(6000);
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // ---------- разбор текста ----------
  const P = await p.evaluate(() => {
    const I = VTT.ItemUse,
      f = (t, n) => JSON.stringify(I.parse(t, n).map(x => ({ k: x.k, expr: x.expr, cond: x.cond })));
    return {
      hp: f('Лечит 3к ЕЖ. Профессия: Алхимия.'),
      bandage: f('+3, лечит +2 ЕЖ. Бинты, B289.'),
      mana: JSON.stringify(
        I.parse(
          'Восстанавливает 1к+1 единицу маны или другого ресурса класса, кроме Ярости, Концентрации и Энергии. Профессия: Алхимия.'
        ).map(x => ({
          k: x.k,
          expr: x.expr,
          any: x.any,
          except: x.except,
        }))
      ),
      mana2: f('Восстанавливает 2 единицы маны или другого ресурса класса.'),
      cure: f('Снимает слабый яд. Профессия: Первая помощь.'),
      dnd: f('The creature that drinks the magical red fluid in this vial regains 2d4 + 2 Hit Points.'),
      pf: f('You regain 1d8 Hit Points and the potion ends.'),
      invis: f('Невидимость на 15 сек. Профессия: Алхимия.'),
      buff: f('Боевой эликсир: +1 СЛ на 1 час.'),
      none: f('Наносится на клинок за 2 секунды.'),
      dice: [I.diceOf('1к'), I.diceOf('2к+2'), I.diceOf('2d4 + 2'), I.diceOf('+2')].join(' '),
    };
  });
  ok('«Лечит 3к ЕЖ» → 3d6', /"hp","expr":"3d6"/.test(P.hp), P.hp);
  ok('бинт «лечит +2 ЕЖ» → 2', /"hp","expr":"2"/.test(P.bandage), P.bandage);
  ok(
    'мана: 1к+1, «или другого ресурса», исключены Ярость, Концентрация, Энергия',
    /"res"/.test(P.mana) &&
      /1d6\+1/.test(P.mana) &&
      /"any":true/.test(P.mana) &&
      /ярост/.test(P.mana) &&
      /концентрац/.test(P.mana) &&
      /энерги/.test(P.mana),
    P.mana
  );
  ok('мана без кубов: 2', /"expr":"2"/.test(P.mana2), P.mana2);
  ok('«Снимает слабый яд» → снятие яда', /"cure"/.test(P.cure), P.cure);
  ok('D&D «regains 2d4 + 2 Hit Points» → 2d4+2', /"hp","expr":"2d4\+2"/.test(P.dnd), P.dnd);
  ok('PF2e «regain 1d8 Hit Points» → 1d8', /"hp","expr":"1d8"/.test(P.pf), P.pf);
  ok('невидимость → состояние «невидим»', /"cond","cond":"invisible"/.test(P.invis), P.invis);
  ok('бонус «+1 СЛ на 1 час» — только текст, без выдуманного эффекта', /"text"/.test(P.buff) && !/"hp"|"res"/.test(P.buff), P.buff);
  ok('описание без числа лечения — не распознается', P.none === '[]', P.none);
  ok('кубы: 1к→1d6, 2к+2→2d6+2, 2d4 + 2, +2', P.dice === '1d6 2d6+2 2d4+2 2', P.dice);
  // ---------- АвПП ----------
  const newChar = async sys => {
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2000);
    await p.evaluate(async () => {
      delete VTT.state.char.wiz;
      await api.charSave(VTT.state.char);
    });
  };
  // вызовы, которые могут открыть окно, не должны вешать тест: ждем не дольше 8 секунд
  const A = fn => Promise.race([p.evaluate(fn), new Promise(r => setTimeout(() => r('TIMEOUT'), 8000))]);
  await newChar('avpp');
  await A(async () => {
    const D = VTT.state.char.data;
    D.traits = D.traits || [];
    D.traits.push({ name: 'Запас сил 3 (Мана)', base_points: 9 });
    D.equip = [
      { id: 'u1', name: 'Слабое лечебное зелье', qty: 2, notes: 'Лечит 1к ЕЖ. Профессия: Алхимия, ступень Ученик.' },
      {
        id: 'u2',
        name: 'Слабое зелье маны',
        qty: 2,
        notes: 'Восстанавливает 2 единицы маны или другого ресурса класса, кроме Ярости, Концентрации и Энергии. Профессия: Алхимия.',
      },
      { id: 'u3', name: 'Противоядие', qty: 1, notes: 'Снимает слабый яд. Профессия: Первая помощь.' },
      { id: 'u4', name: 'Potion: Luck', qty: 1, notes: '' },
    ];
    D.hpLost = 5;
    VTT.GURPS4.calc(D);
    await api.charSave(VTT.state.char);
  });
  await p.click('[data-tab="sheet"]');
  await W(1200);
  let hasBtn = false;
  for (const t of await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab))) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    if (await p.$('[data-use]')) {
      hasBtn = true;
      break;
    }
  }
  ok(
    'АвПП: в инвентаре у зелий есть кнопка «Использовать» с подсказкой',
    hasBtn && /лечит 1d6/.test((await p.$eval('[data-use="0"]', x => x.dataset.tip || x.title || '').catch(() => '')) || ''),
    await p.$eval('[data-use="0"]', x => x.dataset.tip || x.title || '').catch(() => '')
  );
  const st = () =>
    A(() => ({
      lost: VTT.state.char.data.hpLost,
      q: VTT.state.char.data.equip.map(e => e.qty),
      mana: (VTT.state.char.data.res || []).map(r => r.name + ':' + r.v + '/' + r.max).join(),
      conds: (VTT.state.char.data.conds || []).map(c => c.id).join(),
    }));
  await A(() => VTT.ItemUse.use('', 0));
  await W(500);
  let s = await st();
  ok('лечебное зелье: ЕЖ потеряно меньше 5, количество 2 → 1', s.lost >= 0 && s.lost <= 4 && s.q[0] === 1, JSON.stringify(s));
  ok(
    'в чате запись «использует…: лечение»',
    await A(() => VTT.Chat.msgs.some(m => /использует «Слабое лечебное зелье».*лечение/.test(m.text || '')))
  );
  await A(() => VTT.ItemUse.undo());
  await W(400);
  s = await st();
  ok('«Отменить»: ЕЖ потеряно 5, количество 2', s.lost === 5 && s.q[0] === 2, JSON.stringify(s));
  // мана: один запас — без вопроса, предел
  await A(async () => {
    const r = (VTT.state.char.data.res || []).find(x => x.name === 'Мана');
    r.v = 0;
    await api.charSave(VTT.state.char);
  });
  await A(() => VTT.ItemUse.use('', 1));
  await W(500);
  s = await st();
  ok('зелье маны: запас Мана 0 → 2 из 3, ЕУ не тронуты', /Мана:2\/3/.test(s.mana), s.mana);
  await A(() => VTT.ItemUse.use('', 1));
  await W(500);
  s = await st();
  ok('второе зелье маны: предел 3, лишнее пропало', /Мана:3\/3/.test(s.mana) && s.q[1] === 0, JSON.stringify(s));
  ok('в чате «лишнее пропало»', await A(() => VTT.Chat.msgs.some(m => /лишнее пропало/.test(m.text || ''))));
  // яд
  await A(() => VTT.Conds.add('gurps4', VTT.state.char.data, 'poisoned'));
  await A(() => VTT.ItemUse.use('', 2));
  await W(400);
  s = await st();
  ok('противоядие снимает «Отравлен»', !/poisoned/.test(s.conds) && (await st()).q[2] === 0, JSON.stringify(s));
  // без эффекта → окно «Что дает предмет?»
  await A(() => {
    window.__u = VTT.ItemUse.use('', 3);
  });
  await W(500);
  ok('предмет без эффекта: окно «Что дает предмет?»', !!(await p.$('[data-uk]')) && /Что дает предмет/.test(await p.textContent('#mdl')));
  await p.selectOption('[data-uk]', 'hp');
  await p.fill('[data-ue]', '2');
  await p.click('[data-uok]');
  await W(600);
  s = await st();
  ok(
    'ручной ввод: лечение 2, выбор запомнен на предмете',
    s.lost === 3 && (await A(() => !!VTT.state.char.data.equip[3].use)) && s.q[3] === 0,
    JSON.stringify(s)
  );
  // два запаса — окно выбора ресурса
  await A(async () => {
    const D = VTT.state.char.data;
    D.traits.push({ name: 'Запас сил 2 (Осколки души)', base_points: 6 });
    VTT.GURPS4.calc(D);
    D.res.forEach(r => (r.v = 0));
    D.equip.push({
      id: 'u5',
      name: 'Слабое зелье маны',
      qty: 1,
      notes: 'Восстанавливает 2 единицы маны или другого ресурса класса, кроме Ярости, Концентрации и Энергии.',
    });
    await api.charSave(VTT.state.char);
    window.__u2 = VTT.ItemUse.use('', 4);
  });
  await W(600);
  const names = await p.$$eval('#mdl [data-uv]', x => x.map(y => y.dataset.uv));
  ok('два запаса: окно выбора ресурса (Мана, Осколки души)', names.includes('Мана') && names.includes('Осколки души'), names.join());
  await p.click('#mdl [data-uv="Осколки души"]');
  await W(600);
  s = await st();
  ok('выбран запас «Осколки души»: +2, Мана 0', /Осколки души:2\/2/.test(s.mana) && /Мана:0\/3/.test(s.mana), s.mana);
  // ---------- GURPS ----------
  await newChar('gurps4');
  await A(async () => {
    const D = VTT.state.char.data;
    D.equip = [{ id: 'g1', name: 'Healing Potion', qty: 1, notes: 'Restores 2d6 hit points.' }];
    D.hpLost = 9;
    await api.charSave(VTT.state.char);
  });
  await A(() => VTT.ItemUse.use('', 0));
  await W(500);
  s = await st();
  ok('GURPS: «Restores 2d6 hit points» лечит 2–12, количество 0', s.lost >= 0 && s.lost <= 7 && s.q[0] === 0, JSON.stringify(s));
  // ---------- D&D ----------
  await newChar('dnd2024');
  await A(async () => {
    const D = VTT.state.char.data;
    D.equip = [
      {
        id: 'd1',
        name: 'Potion of Healing',
        qty: 1,
        desc: 'The creature that drinks the magical red fluid in this vial regains 2d4 + 2 Hit Points.',
      },
    ];
    D.hp = { lost: 12, temp: 0 };
    await api.charSave(VTT.state.char);
  });
  await p.click('[data-tab="sheet"]').catch(() => {});
  await W(1000);
  await A(() => VTT.ItemUse.use('', 0));
  await W(500);
  s = await A(() => ({ lost: VTT.state.char.data.hp.lost, q: VTT.state.char.data.equip[0].qty }));
  ok('D&D: Potion of Healing лечит 2d4+2 (4–10 из 12), количество 0', s.lost >= 2 && s.lost <= 8 && s.q === 0, JSON.stringify(s));
  // ---------- PF2e ----------
  await newChar('pf2e');
  await A(async () => {
    const D = VTT.state.char.data;
    D.equip = [{ id: 'p1', name: 'Healing Potion (Minor)', qty: 1, type: 'consumable', desc: 'You regain 1d8 Hit Points.' }];
    D.hp = { lost: 10, temp: 0 };
    await api.charSave(VTT.state.char);
  });
  await A(() => VTT.ItemUse.use('', 0));
  await W(500);
  s = await A(() => ({ lost: VTT.state.char.data.hp.lost, q: VTT.state.char.data.equip[0].qty }));
  ok('PF2e: лечит 1d8 (2–9 из 10), количество 0', s.lost >= 2 && s.lost <= 9 && s.q === 0, JSON.stringify(s));
  // ---------- стол: список расходников в панели токена ----------
  await newChar('avpp');
  await A(async () => {
    const D = VTT.state.char.data;
    VTT.state.char.name = 'Алхимик';
    D.equip = [{ id: 't1', name: 'Слабое лечебное зелье', qty: 1, notes: 'Лечит 1к ЕЖ.' }];
    D.hpLost = 4;
    await api.charSave(VTT.state.char);
  });
  await p.evaluate(() => VTT.go('home'));
  await W(500);
  await p
    .click('[data-mnuhsec="play"]')
    .then(() => p.click('#mmhPane [data-go2="table"]'))
    .catch(() => {});
  await W(900);
  await p.click('[data-tui="left"]').catch(() => {});
  await p.click('[data-taddc] >> text=Алхимик').catch(() => {});
  await W(700);
  const tok = await p.evaluate(() => {
    const { sc } = Table._dbg();
    return sc.tokens.length;
  });
  ok('токен персонажа на столе', tok >= 1);
  if (tok) {
    await p.evaluate(() => {
      const d = Table._dbg();
      d.ts.sel = d.sc.tokens[0];
      VTT.Table.kit.panel();
    });
    await W(500);
    // «Расходники» — в мини-листе у токена (mini-sheet.js, P.use; раньше — в боковой панели)
    await p.evaluate(() => VTT.Table.kit.mini.open(Table._dbg().sc.tokens[0]));
    for (let i = 0; i < 20 && !(await p.$('.mns .tb-use')); i++) await W(100);
    console.log(
      'панель:',
      (await p.evaluate(() => (document.querySelector('.mns') || document.querySelector('.tb-r') || {}).innerText || ''))
        .slice(0, 160)
        .split(String.fromCharCode(10))
        .join(' / ')
    );
    const hasUse = await p.$('.mns .tb-use [data-use]');
    ok('в мини-листе токена есть «Расходники» с кнопкой', !!hasUse);
    if (hasUse) {
      await hasUse.evaluate(x => x.click());
      await W(700);
      const lost = await p.evaluate(() => (Table._dbg().chars[Table._dbg().sc.tokens[0].charId].data || {}).hpLost);
      ok('на столе зелье лечит персонажа токена (потеряно меньше 4)', lost >= 0 && lost <= 3, String(lost));
    }
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`use1: ${good} из ${res.length}`);
  await p.screenshot({ path: 'tools/tests/out/use1.png' }).catch(() => {});
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
