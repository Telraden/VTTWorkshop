// Стол, поправки 0.037: отмена атак и Ctrl+Z, номера и место новых токенов, битые картинки, стрелы, русские названия атак,
// время в журнале, порядок хода по системе, «Начать с первого», короткие подписи, поля полосок, подписи токенов,
// статисты ×N и значения сцены, заготовки, стрелки, выбор нескольких и действия над группой, цели по T,
// общая инициатива одинаковым, «Повержен автоматически», лечение броском с Shift, плашка броска у игроков.
// Запуск (нужен сервер на 8765): node tools/tests/tbl1.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  const dbg = f => p.evaluate(f);
  const toast = () => p.$eval('#toast', x => x.textContent).catch(() => '');
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const d = VTT.Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.left + d.view.x + x * d.view.s, r.top + d.view.y + y * d.view.s];
      },
      [x, y]
    );
  const tokAt = async name => {
    const [x, y, s] = await p.evaluate(n => {
      const t = VTT.Table._dbg().sc.tokens.find(q => q.name === n);
      return [t.x, t.y, t.size];
    }, name);
    return at(x + (s * 70) / 2, y + (s * 70) / 2);
  };
  const left = async on => {
    // всплывающее сообщение (например, «Заготовка сохранена») встает над кнопками шапки — человек дождался бы, пока оно уйдет
    await p.evaluate(() => document.querySelector('#toast').classList.remove('show'));
    if ((await p.$eval('.tb-l', x => !x.hidden)) !== on) await p.click('[data-tui="left"]');
    await p.waitForTimeout(150);
  };
  // вкладка боковой панели (0.037): бой, сцены, токен…
  const tab = async k => {
    if (!(await p.$eval(`[data-tpane="${k}"]`, x => !x.hidden))) await p.click(`[data-ttab="${k}"]`);
    await p.waitForTimeout(150);
  };
  const clickTok = async name => {
    await p.mouse.click(...(await tokAt(name)));
    await p.waitForTimeout(350);
  };
  const tok = name => p.evaluate(n => JSON.parse(JSON.stringify(VTT.Table._dbg().sc.tokens.find(q => q.name === n) || null)), name);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    // ---------- персонажи: GURPS (меч, лук, 5 стрел), D&D (меч), FoM2 ----------
    await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        E = Sys.eng(S),
        c = { id: 'tg', name: 'Гурпс', system: 'gurps4', data: E.blank ? E.blank(S) : {} };
      c.data.equip = c.data.equip || [];
      c.data.skills = c.data.skills || [];
      for (const re of [/^Broadsword$/, /^Longbow$/, /^Arrow$/])
        E.take(S, c, { raw: S.lib.equipment.find(x => re.test(x.name)), type: 'item' });
      for (const n of ['Broadsword', 'Bow']) {
        E.take(S, c, { raw: S.lib.skills.find(x => x.name === n), type: 'skill' });
        c.data.skills[c.data.skills.length - 1].points = 8;
      }
      c.data.equip.find(x => x.name === 'Arrow').qty = 5;
      await api.charSave(c);
      const S2 = await Sys.get('dnd2024'),
        E2 = Sys.eng(S2),
        d = { id: 'td', name: 'Днд', system: 'dnd2024', data: E2.blank ? E2.blank(S2) : {} };
      d.data.equip = d.data.equip || [];
      E2.take(S2, d, { raw: S2.lib.equipment.find(x => x.name === 'Longsword'), type: 'item' });
      await api.charSave(d);
      await api.charSave({ id: 'tf', name: 'Фейт', system: 'fom2', data: {} });
    });
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    await p.evaluate(() => (window.__r = Math.random));

    // ---------- 2, 3: место и номера новых токенов ----------
    await left(true);
    await p.click('[data-taddc="tg"]');
    await p.click('[data-taddc="td"]');
    await left(true);
    for (let i = 0; i < 3; i++) await p.click('[data-taddn]');
    let T = await dbg(() => VTT.Table._dbg().sc.tokens.map(t => ({ n: t.name, x: t.x, y: t.y })));
    const cells = new Set(T.map(t => t.x + ',' + t.y));
    ok('новые токены не стоят друг на друге', cells.size === T.length, JSON.stringify(T));
    const vis = await dbg(() => {
      const { view, sc } = VTT.Table._dbg(),
        cv = document.querySelector('.tb-cv').getBoundingClientRect(),
        l = document.querySelector('.tb-l').getBoundingClientRect();
      return sc.tokens.every(t => {
        const sx = cv.left + view.x + (t.x + 35) * view.s,
          sy = cv.top + view.y + (t.y + 35) * view.s;
        return sx > l.right && sx < cv.right && sy > cv.top && sy < cv.bottom;
      });
    });
    ok('новые токены — в видимой части карты, не под левой панелью', vis);
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      s.tokens = s.tokens.filter(t => t.name !== 'Статист 1');
    });
    await p.click('[data-taddp]');
    await p.click('[data-taddn]');
    T = await dbg(() => VTT.Table._dbg().sc.tokens.map(t => t.name));
    ok(
      'номер статиста — следующий после самого большого, партия не сбивает',
      T.includes('Статист 4') && !T.includes('Статист 5'),
      T.join(', ')
    );

    // ---------- удобство 1: ×N и значения сцены ----------
    await left(true);
    await p.evaluate(() => (document.querySelector('[data-tmd="hp"]').closest('details').open = true));
    await p.fill('[data-tmd="hp"]', '7');
    await p.dispatchEvent('[data-tmd="hp"]', 'change');
    await p.fill('[data-taddnn]', '3');
    await p.dispatchEvent('[data-taddnn]', 'change');
    const n0 = (await dbg(() => VTT.Table._dbg().sc.tokens.length)) | 0;
    await p.click('[data-taddn]');
    T = await dbg(() =>
      VTT.Table._dbg()
        .sc.tokens.slice(-3)
        .map(t => [t.name, t.hp && t.hp.max])
    );
    ok(
      '«Статист ×3» добавляет троих с хитами сцены',
      (await dbg(() => VTT.Table._dbg().sc.tokens.length)) === n0 + 3 && T.every(x => x[1] === 7),
      JSON.stringify(T)
    );
    ok('после добавления нескольких они выбраны группой', (await dbg(() => VTT.Table._dbg().ts.multi.length)) === 3);
    await p.fill('[data-taddnn]', '1');
    await p.dispatchEvent('[data-taddnn]', 'change');
    // сцена: убрать лишних, расставить
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      s.tokens = s.tokens.filter(t => ['Гурпс', 'Днд', 'Статист 2', 'Статист 3', 'Партия'].includes(t.name));
      const P = { Гурпс: [210, 210], Днд: [350, 210], 'Статист 2': [280, 210], 'Статист 3': [490, 210], Партия: [70, 630] };
      s.tokens.forEach(t => ([t.x, t.y] = P[t.name]));
      s.tokens.filter(t => !t.charId).forEach(t => (t.hp = { v: 40, max: 40 }));
      VTT.Table._dbg().ts.multi = [];
      VTT.Table._dbg().ts.dirtyVis = true;
    });
    await left(false);

    // ---------- 6, 7: русские названия атак, время журнала ----------
    await clickTok('Гурпс');
    await p.selectOption('[data-ttgt]', { label: 'Статист 2' });
    await p.waitForTimeout(300);
    const btns = await p.$$eval('[data-tatk]', x => x.map(y => [y.textContent.trim(), y.title || y.dataset.tip || '']));
    ok(
      'атаки GURPS на столе по-русски, английское — в подсказке',
      btns.some(([t, ti]) => /Палаш \(замах\)/.test(t) && /Broadsword/.test(ti)),
      JSON.stringify(btns)
    );
    const iSw = btns.findIndex(([t]) => /замах/.test(t)),
      iBow = btns.findIndex(([t]) => /лук/i.test(t));

    // ---------- 1: попадание, промах, отмена попадания ----------
    await dbg(() => (Math.random = () => 0.01));
    await p.click(`[data-tatk="${iSw}"]`);
    await p.waitForTimeout(300);
    const hpHit = (await tok('Статист 2')).hp.v;
    await dbg(() => (Math.random = () => 0.99));
    await p.click(`[data-tatk="${iSw}"]`);
    await p.waitForTimeout(300);
    await dbg(() => (Math.random = window.__r || Math.random));
    const log = await dbg(() => VTT.Table._dbg().sc.atkLog.map(x => ({ t: x.t, l: x.lines.join(' '), fx: x.fx })));
    ok(
      'время в журнале — «чч:мм»',
      log.every(x => /^\d\d:\d\d$/.test(x.t)),
      log.map(x => x.t).join(',')
    );
    ok(
      'журнал атак по-русски (название и тип урона)',
      /Палаш/.test(log[1].l) && /режущий/.test(log[1].l) && !/Broadsword|\bcut\b/.test(log[1].l),
      log[1].l
    );
    ok('у промаха без последствий нет «Отменить»', (await p.$$('.tb-r [data-tundo]')).length === 1);
    ok('есть «Отменить последнюю атаку»', !!(await p.$('[data-tundolast]')));
    await p.click('.tb-r [data-tundo]');
    await p.waitForTimeout(300);
    ok(
      'после промаха попадание по той же цели отменяется',
      hpHit < 40 && (await tok('Статист 2')).hp.v === 40,
      `${hpHit} → ${(await tok('Статист 2')).hp.v}; ${await toast()}`
    );
    // попадание с нулевым уроном (СП 100) не мешает отменить прежнее
    await dbg(() => (Math.random = () => 0.01));
    await p.click(`[data-tatk="${iSw}"]`);
    await p.waitForTimeout(300);
    const hp2 = (await tok('Статист 2')).hp.v;
    await dbg(() => (VTT.Table._dbg().sc.tokens.find(t => t.name === 'Статист 2').dr = 100));
    await p.click(`[data-tatk="${iSw}"]`);
    await p.waitForTimeout(300);
    await dbg(() => (Math.random = window.__r || Math.random));
    // попадание без урона могло отбросить цель — тогда оно отменяется первым, затем прежнее
    for (let k = 0; k < 2 && (await tok('Статист 2')).hp.v !== 40; k++) {
      await p.click('[data-tundolast]');
      await p.waitForTimeout(300);
    }
    ok(
      'попадание без урона не мешает отменить прежнее',
      hp2 < 40 && (await tok('Статист 2')).hp.v === 40,
      `${hp2} → ${(await tok('Статист 2')).hp.v}`
    );
    await dbg(() => (VTT.Table._dbg().sc.tokens.find(t => t.name === 'Статист 2').dr = 0));

    // ---------- 1: Ctrl+Z по атаке на персонажа возвращает его хиты ----------
    await clickTok('Днд');
    await p.selectOption('[data-ttgt]', { label: 'Гурпс' });
    await p.waitForTimeout(300);
    const lostOf = () => dbg(() => Number(VTT.Table._dbg().chars.tg.data.hpLost) || 0);
    const lost0 = await lostOf();
    // естественная 20: критическое попадание D&D, урон наверняка
    await dbg(() => (Math.random = () => 0.999));
    await p.click('[data-tatk="1"]');
    await dbg(() => (Math.random = window.__r || Math.random));
    await p.waitForTimeout(900);
    const lost1 = await lostOf();
    await p.mouse.click(...(await at(1500, 1200)));
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(500);
    const lost2 = await lostOf();
    await p.keyboard.press('Control+y');
    await p.waitForTimeout(500);
    const lost3 = await lostOf();
    ok(
      'Ctrl+Z снимает урон персонажу, Ctrl+Y возвращает',
      lost1 > lost0 && lost2 === lost0 && lost3 === lost1,
      `${lost0} → ${lost1} → ${lost2} → ${lost3}`
    );

    // ---------- 5: стрелы тратятся у лука без магазина ----------
    await clickTok('Гурпс');
    await p.selectOption('[data-ttgt]', { label: 'Статист 3' });
    await p.waitForTimeout(300);
    await p.click(`[data-tatk="${iBow}"]`);
    await p.waitForTimeout(400);
    const arrows = await dbg(() => VTT.Table._dbg().chars.tg.data.equip.find(x => x.name === 'Arrow').qty);
    const l0 = await dbg(() => VTT.Table._dbg().sc.atkLog[0].lines.join(' '));
    ok('выстрел из лука тратит стрелу и пишет об этом', arrows === 4 && /Потрачено: Arrow × 1, осталось 4/.test(l0), `${arrows}; ${l0}`);
    await p.click('[data-tundolast]');
    await p.waitForTimeout(300);
    ok(
      'отмена выстрела возвращает стрелу',
      (await dbg(() => VTT.Table._dbg().chars.tg.data.equip.find(x => x.name === 'Arrow').qty)) === 5
    );

    // ---------- цели по T ----------
    await p.mouse.move(...(await tokAt('Статист 2')));
    await p.keyboard.press('t');
    await p.mouse.move(...(await tokAt('Статист 3')));
    await p.keyboard.press('Shift+T');
    await p.waitForTimeout(300);
    ok('T и Shift+T отмечают две цели', (await dbg(() => VTT.Table._dbg().ts.tgts.length)) === 2);
    ok('панель атаки пишет, что целей две', /Цели \(отмечены клавишей T\)/.test((await p.$('[data-ttgt]'), await p.textContent('.mns-b'))));
    const nLog = await dbg(() => VTT.Table._dbg().sc.atkLog.length);
    await p.click(`[data-tatk="${iSw}"]`);
    await p.waitForTimeout(500);
    const L2 = await dbg(() =>
      VTT.Table._dbg()
        .sc.atkLog.slice(0, 2)
        .map(x => x.tgt)
    );
    ok(
      'атака идет по каждой отмеченной цели',
      (await dbg(() => VTT.Table._dbg().sc.atkLog.length)) === nLog + 2 && L2.includes('Статист 2') && L2.includes('Статист 3'),
      L2.join(',')
    );
    await p.mouse.move(...(await at(1500, 1200)));
    await p.keyboard.press('t');
    ok('T над пустым местом снимает цели', (await dbg(() => VTT.Table._dbg().ts.tgts.length)) === 0);

    // ---------- 10, 11: короткие подписи, поля полосок ----------
    await clickTok('Статист 2');
    const side = await p.$eval('[data-tt="side"]', s => [...s.options].map(o => o.textContent));
    ok('сторона токена — короткие подписи', side.every(x => x.length <= 12) && side.includes('Нейтральный'), side.join(' | '));
    const al = await dbg(() => {
      const a = document.querySelector('[data-tb3="v"]').getBoundingClientRect(),
        m = document.querySelector('[data-tb3="max"]').getBoundingClientRect();
      return Math.abs(a.top - m.top);
    });
    ok('поле третьей полоски стоит вровень с «Макс.»', al < 2, String(al));
    ok('есть «Сохранить заготовкой»', !!(await p.$('[data-tmooksave]')));

    // ---------- удобство 8: заготовка и номера копий ----------
    await dbg(() => (VTT.Table._dbg().sc.tokens.find(t => t.name === 'Статист 2').name = 'Орк'));
    await p.click('[data-tmooksave]');
    await p.waitForTimeout(300);
    await left(true);
    await p.click('[data-tmook]');
    await p.waitForTimeout(200);
    await left(true);
    await p.click('[data-tmook]');
    T = await dbg(() => VTT.Table._dbg().sc.tokens.map(t => t.name));
    ok('копии заготовки получают номера («Орк 2», «Орк 3»)', T.includes('Орк 2') && T.includes('Орк 3'), T.join(', '));
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      s.tokens = s.tokens.filter(t => !/^Орк \d/.test(t.name));
      s.tokens.find(t => t.name === 'Орк').name = 'Статист 2';
    });
    await left(false);

    // ---------- удобство 2: стрелки ----------
    await clickTok('Статист 3');
    const x0 = (await tok('Статист 3')).x;
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Shift+ArrowRight');
    ok(
      'стрелка двигает на клетку, Shift+стрелка — на полклетки',
      (await tok('Статист 3')).x === x0 + 105,
      `${x0} → ${(await tok('Статист 3')).x}`
    );
    await p.keyboard.press('Shift+ArrowLeft');
    await p.keyboard.press('ArrowLeft');

    // ---------- удобство 3: выбор нескольких, группа ----------
    await clickTok('Статист 2');
    await p.keyboard.down('Shift');
    await p.mouse.click(...(await tokAt('Статист 3')));
    await p.keyboard.up('Shift');
    await p.waitForTimeout(300);
    ok(
      'Shift+щелчок выбирает второй токен',
      (await dbg(() =>
        VTT.Table._dbg()
          .ts.multi.map(t => t.name)
          .sort()
          .join(',')
      )) === 'Статист 2,Статист 3'
    );
    ok('панель показывает действия над группой', /Выбрано: 2/.test(await p.textContent('.tb-r')));
    await dbg(() => VTT.Table._dbg().sc.tokens.forEach(t => t.hp && (t.hp.v = 40)));
    await p.fill('[data-tgmn]', '5');
    await p.dispatchEvent('[data-tgmn]', 'change');
    await p.click('[data-tgm="dmg"]');
    ok('урон всем выбранным', (await tok('Статист 2')).hp.v === 35 && (await tok('Статист 3')).hp.v === 35);
    await p.click('[data-tgm="heal"]');
    ok('лечение всем выбранным', (await tok('Статист 2')).hp.v === 40);
    await p.click('[data-tgm="hide"]');
    ok('скрыть всех выбранных', (await tok('Статист 2')).hidden && (await tok('Статист 3')).hidden);
    await p.click('[data-tgm="show"]');
    const [ax, ay] = await tokAt('Статист 2');
    const xs = [(await tok('Статист 2')).x, (await tok('Статист 3')).x];
    await p.mouse.move(ax, ay);
    await p.mouse.down();
    await p.mouse.move(ax, ay + 140 * (await dbg(() => VTT.Table._dbg().view.s)), { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    ok(
      'группа двигается вместе',
      (await tok('Статист 2')).y === 350 && (await tok('Статист 3')).y === 350 && (await tok('Статист 3')).x === xs[1],
      JSON.stringify([await tok('Статист 2'), await tok('Статист 3')].map(t => [t.x, t.y]))
    );
    // рамка
    await p.mouse.click(...(await at(1500, 1200)));
    const a1 = await at(240, 330),
      a2 = await at(540, 420);
    await p.mouse.move(...a1);
    await p.mouse.down();
    await p.mouse.move(...a2, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    ok('рамка мышью выбирает токены внутри', (await dbg(() => VTT.Table._dbg().ts.multi.length)) === 2);
    await p.click('[data-tgm="combat"]');
    ok('«В бой» начинает бой с выбранными', await dbg(() => VTT.Table._dbg().sc.combat.on && VTT.Table._dbg().sc.combat.list.length === 2));
    await tab('combat');
    await p.click('[data-tcend]');
    await p.mouse.click(...(await at(1500, 1200)));

    // ---------- 8, 9, 10: бой ----------
    await tab('combat');
    await p.click('[data-tcstart]');
    ok('бой GURPS начинается по инициативе', (await dbg(() => VTT.Table._dbg().sc.combat.mode)) === 'init');
    ok('есть «Бросить всем»', !!(await p.$('[data-tcrollall]')));
    const sides = await p.$eval('[data-tcside]', s => [...s.options].map(o => o.textContent));
    ok('стороны в трекере — Игрок, Враг, Нейтральный', sides.join(',') === 'Игрок,Враг,Нейтральный', sides.join(','));
    // 0.043: «Начать бой» сразу отдает ход первому в очереди; кнопка дальше — «Следующий»
    ok('«Начать бой» сразу отдает ход первому', !!(await dbg(() => VTT.Table._dbg().sc.combat.active)));
    ok('после начала кнопка зовется «Следующий»', /Следующий/.test(await p.textContent('[data-tcnext]')));
    await p.click('[data-tcnext]');
    // общая инициатива одинаковым — настройка ведущего
    await p.check('[data-ts="sharedInit"]');
    await p.waitForTimeout(300);
    const rows = await p.$$eval('[data-tcrow] .tb-ct-nm', x => x.map(y => y.textContent.trim()));
    ok(
      'общая инициатива: «Статист ×2» одной строкой',
      rows.some(r => /^Статист ×2/.test(r)),
      rows.join(' | ')
    );
    await p.click('[data-tcrollall]');
    const inits = await dbg(() => {
      const { sc } = VTT.Table._dbg();
      return sc.combat.list.filter(r => /^Статист/.test(sc.tokens.find(t => t.id === r.tid).name)).map(r => r.init);
    });
    ok('один бросок на группу', inits.length === 2 && inits[0] === inits[1] && inits[0] != null, JSON.stringify(inits));
    await p.uncheck('[data-ts="sharedInit"]');
    // «Повержен автоматически»
    await tab('scenes');
    await p.evaluate(() => (document.querySelector('.tb-scp details.pickbox').open = true));
    await p.check('[data-ts="autoDown"]');
    await dbg(() => {
      const t = VTT.Table._dbg().sc.tokens.find(q => q.name === 'Статист 3');
      t.hp.v = 2;
    });
    await clickTok('Статист 3');
    await p.fill('[data-tcmd]', '/hp -5');
    await p.press('[data-tcmd]', 'Enter');
    await p.waitForTimeout(300);
    const c3 = await tok('Статист 3');
    ok(
      '«Повержен автоматически»: на нуле — без сознания',
      (c3.conds || []).some(c => /unconscious|dead|down/.test(c.id)),
      JSON.stringify(c3.conds)
    );
    ok('поверженный помечен в трекере', !!(await p.$('.tb-init li.down')));
    await tab('combat');
    await p.click('[data-tcend]');

    // ---------- удобство 6: лечение броском с Shift ----------
    const hp3 = (await tok('Статист 2')).hp.v;
    await dbg(() => (VTT.Table._dbg().sc.tokens.find(q => q.name === 'Статист 2').hp.v = 30));
    const pos = await tokAt('Статист 2');
    await p.evaluate(([x, y]) => {
      const dt = new DataTransfer();
      dt.setData('text/vtt-dmg', '4');
      document
        .querySelector('.tb-cv')
        .dispatchEvent(
          new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, shiftKey: true, bubbles: true, cancelable: true })
        );
    }, pos);
    ok('итог броска с Shift лечит', (await tok('Статист 2')).hp.v === 34, `${hp3} → ${(await tok('Статист 2')).hp.v}`);

    // ---------- 3: персонаж перетаскивается из «Добавить на сцену» ----------
    await left(true);
    const dropPt = await at(840, 560);
    await p.evaluate(([x, y]) => {
      const dt = new DataTransfer();
      const src = document.querySelector('[data-taddc="tf"]');
      src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      document
        .querySelector('.tb-cv')
        .dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, dropPt);
    await p.waitForTimeout(500);
    const ff = await tok('Фейт');
    ok(
      'персонаж, брошенный на карту, встает в эту клетку',
      !!ff && Math.abs(ff.x + 35 - 840) <= 35 && Math.abs(ff.y + 35 - 560) <= 35,
      ff && `${ff.x},${ff.y}`
    );
    await left(false);

    // ---------- 12: крупные подписи — настройка сцены ----------
    ok('настройка «Крупные подписи» есть', !!(await p.$('[data-ts="bigLabels"]')));

    // ---------- 4, удобство 7: окно игроков — битая картинка и плашка броска ----------
    const pl = await ctx.newPage();
    const perr = [];
    pl.on('pageerror', e => perr.push(e.message));
    await pl.goto(BASE + '?player=1');
    await pl.waitForTimeout(800);
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      s.tokens.find(t => t.name === 'Гурпс').img = 'nope/missing.png';
      s.tokens.find(t => t.name === 'Гурпс').hidden = false;
    });
    await p.click('[data-tplayer]').catch(() => {});
    await p.waitForTimeout(1500);
    await pl.waitForTimeout(800);
    const drawn = await pl.evaluate(() => {
      const c = document.querySelector('.tb-cv'),
        x = c.getContext('2d'),
        im = x.getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 0; i < im.length; i += 4 * 97) if (im[i] + im[i + 1] + im[i + 2] > 60) lit++;
      const b = VTT.Table._dbg().ts.imgs['nope/missing.png'];
      return { lit, broken: b ? b.naturalWidth : 'нет' };
    });
    ok(
      'битая картинка токена не срывает кадр у игроков',
      drawn.lit > 20 && drawn.broken === 0 && !perr.length,
      JSON.stringify(drawn) + perr.join(';')
    );
    await p.evaluate(() =>
      document.dispatchEvent(
        new CustomEvent('vtt-roll', {
          detail: { title: 'Гурпс: Внимательность', total: 14, vis: 'open', who: 'Гурпс', expr: '3d6', t: Date.now() },
        })
      )
    );
    await pl.waitForTimeout(900);
    const pq = await pl.$eval('#plRoll', x => !x.hidden && x.textContent).catch(() => '');
    ok('открытый бросок крупной плашкой у игроков', /Внимательность/.test(pq) && /14/.test(pq), pq);
    await p.evaluate(() =>
      document.dispatchEvent(new CustomEvent('vtt-roll', { detail: { title: 'Тайна', total: 3, vis: 'gm', t: Date.now() + 5 } }))
    );
    await pl.waitForTimeout(900);
    const pq2 = await pl.$eval('#plRoll', x => x.textContent).catch(() => '');
    ok('бросок «только мастеру» игрокам не показан', !/Тайна/.test(pq2));
    await pl.close();

    // ---------- 8: сцена FoM2 — передача хода ----------
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      s.tokens = s.tokens.filter(t => t.name === 'Фейт');
      s.combat = { on: false, round: 1, mode: 'init', list: [], active: null };
    });
    await p.mouse.click(...(await at(1500, 1200)));
    await tab('combat');
    await p.click('[data-tcstart]');
    ok('бой только с персонажами FoM2 — передача хода', (await dbg(() => VTT.Table._dbg().sc.combat.mode)) === 'pass');
    await p.click('[data-tcend]');
  } catch (e) {
    errs.push(
      'THROW ' +
        e.message.replace(/\s+/g, ' ').slice(0, 900) +
        ' @' +
        [...(e.stack || '').matchAll(/tbl1\.js:(\d+)/g)].map(m => m[1]).join(',')
    );
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
