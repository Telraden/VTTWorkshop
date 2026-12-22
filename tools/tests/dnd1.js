// D&D 5.5e: исправления по замечаниям проверки (заговоры, стандартный набор, мультикласс, доспехи, атака и крит,
// спасброски от смерти, временные хиты, счетчики мастера, смена класса, метательное оружие, долгий отдых, окно урона,
// узкий экран, русские подписи, навык от вида) и удобства (наборы снаряжения, Alt/Ctrl, распределение, подготовленные,
// кость хитов, Enter/Shift+Enter, новые заклинания в окне уровня).
// Запуск: node tools/tests/serve.js (сервер на 8765), затем node tools/tests/dnd1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [],
    res = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const ok = (name, cond, info = '') => {
    res.push([!!cond, name, info]);
    console.log((cond ? 'OK   ' : 'FAIL ') + name + (info && !cond ? ' — ' + info : ''));
  };
  const W = (ms = 250) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(900);
  const newChar = async () => {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="dnd2024"]');
    await W(1200);
  };
  const step = async id => {
    await p.click(`.wz-s[data-step="${id}"]`);
    await W(300);
    // «Концепция»: по умолчанию — вкладка «Класс»
    const t = id === 'class' && (await p.$('[data-wotab="class"]'));
    if (t) {
      await t.click();
      await W(200);
    }
  };
  const rer = async () => {
    await p.evaluate(async () => {
      await api.charSave(state.char);
      await VTT.render();
    });
    await W(400);
  };
  const toSheet = async () => {
    await p.evaluate(() => delete state.char.wiz);
    await p.click('#topAct [data-tab="sheet"]');
    await W(600);
  };
  const tab = async t => {
    await p.keyboard.press('Escape');
    await p.$eval(`.stabs [data-ptab]:has-text("${t}")`, x => x.click());
    await W(300);
  };
  // кубы: Math.random под заданное значение d20 (rnd(n) = 1 + floor(r·n))
  const fix = async v => p.evaluate(v => (Math.random = () => (v - 0.5) / 20), v);
  const unfix = async () => p.evaluate(() => (Math.random = Math.__r || Math.random));
  await p.evaluate(() => (Math.__r = Math.random));

  // ---------- движок: заговоры, мультикласс, доспехи в компендиуме ----------
  await newChar();
  const eng = await p.evaluate(() => {
    const S = state.sys,
      L = S.lib,
      fb = L.spells.find(s => s.id === 'fire-bolt'),
      eb = L.spells.find(s => s.id === 'eldritch-blast'),
      base = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
      book = DND.book(S),
      cm = book.find(x => x.id === 'chain-mail'),
      pr = k => (cm.props.find(x => x[0] === k) || [])[1];
    return {
      fb: [1, 4, 5, 10, 11, 17, 20].map(l => DND.spellDmg(fb, l)),
      eb: [1, 5, 11, 17].map(l => DND.cantripBeams(eb, l)),
      pal1: DND.mcCheck(L, 'paladin', { ...base, str: 13, cha: 12 }).ok,
      pal2: DND.mcCheck(L, 'paladin', { ...base, str: 13, cha: 13 }).ok,
      monk: DND.mcCheck(L, 'monk', { ...base, dex: 13 }).ok,
      rng: DND.mcCheck(L, 'ranger', { ...base, dex: 13, wis: 13 }).ok,
      ftr: DND.mcCheck(L, 'fighter', { ...base, dex: 13 }).ok,
      txt: DND.mcCheck(L, 'paladin', base).txt,
      cmStr: pr('Требуется Сила'),
      cmSt: pr('Скрытность'),
      cmDmg: (book.find(x => x.id === 'dagger').props.find(x => x[0] === 'Урон') || [])[1],
      dgThr: (book.find(x => x.id === 'dagger').props.find(x => x[0] === 'Метание') || [])[1],
    };
  });
  ok(
    '1. Fire Bolt растет с уровнем: 1d10 → 2d10 (5) → 3d10 (11) → 4d10 (17)',
    eng.fb.join() === '1d10,1d10,2d10,2d10,3d10,4d10,4d10',
    eng.fb.join()
  );
  ok('1. Eldritch Blast: лучей 1/2/3/4 на 1/5/11/17', eng.eb.join() === '1,2,3,4', eng.eb.join());
  ok('3. Паладин: нужны Сила 13 и Харизма 13 (одной мало)', !eng.pal1 && eng.pal2, eng.txt);
  ok('3. Монах только с Ловкостью 13 — нельзя, Следопыт с Ловкостью и Мудростью — можно', !eng.monk && eng.rng);
  ok('3. Воин: Сила или Ловкость 13', eng.ftr);
  ok(
    '4. Компендиум: кольчуга — «Требуется Сила 13», «Скрытность: помеха»',
    eng.cmStr === '13' && eng.cmSt === 'помеха',
    eng.cmStr + ' / ' + eng.cmSt
  );
  ok('14. Компендиум: тип урона по-русски с английским рядом', /колющий \(Piercing\)/.test(eng.cmDmg || ''), eng.cmDmg);
  ok('10. Компендиум: дальность метания кинжала 20/60', eng.dgThr === '20/60 фт.', eng.dgThr);

  // ---------- мастер: класс, наборы, характеристики ----------
  await p.fill('[data-c="name"]', 'Проверка D&D');
  await p.click('[data-dcls="fighter"]');
  await W(400);
  const kitBtns = await p.$$eval('[data-dkit]', x => x.map(y => y.textContent.trim()));
  ok(
    'Удобство 1. Кнопки «Взять набор снаряжения (A)» и «Взять золото (C)» у воина',
    kitBtns.some(t => /Взять набор снаряжения \(A\)/.test(t)) && kitBtns.some(t => /Взять золото \(C\): 155 ЗМ/.test(t)),
    kitBtns.join(' | ')
  );
  await p.click('[data-dkit="cls|A"]');
  await W(400);
  let kit = await p.evaluate(() => ({ eq: state.char.data.equip.map(e => e.name + '×' + e.qty), gp: (state.char.data.coins || {}).gp }));
  ok(
    'Удобство 1. Набор A: кольчуга, двуручный меч, 8 метательных копий, 4 ЗМ',
    kit.eq.includes('Chain Mail×1') && kit.eq.includes('Greatsword×1') && kit.eq.includes('Javelin×8') && kit.gp === 4,
    kit.eq.join(', ') + ' / ' + kit.gp
  );
  await p.click('[data-dkit="cls|C"]');
  await W(400);
  kit = await p.evaluate(() => ({ eq: state.char.data.equip.length, gp: state.char.data.coins.gp }));
  ok('Удобство 1. Смена на вариант C: предметы набора A убраны, 155 ЗМ', kit.eq === 0 && kit.gp === 155, JSON.stringify(kit));

  await step('abil');
  await p.click('[data-dmeth="array"]');
  await W(300);
  await p.selectOption('[data-dbase="str"]', '8');
  await W(300);
  let ab = await p.evaluate(() => ({ ...state.char.data.base }));
  ok('2. Стандартный набор: выбор занятого 8 меняет Силу и Харизму местами', ab.str === 8 && ab.cha === 15, JSON.stringify(ab));
  const used = await p.$eval('[data-dbase="dex"]', s => [...s.options].map(o => o.textContent).join('|'));
  ok('2. В списке видно, у кого число уже стоит («· у СИЛ»)', /8 · у СИЛ/.test(used), used);
  await p.evaluate(() => {
    const d = state.char.data;
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(a => (d.base[a] = 15));
  });
  await rer();
  let bad = await p.evaluate(
    () => DND.validate(state.sys, state.char.data, state.char).filter(x => !x.ok && /Стандартный набор/.test(x.text)).length
  );
  ok('2. Шесть раз по 15 — нарушение в проверке', bad === 1);
  await p.click('[data-ddist]');
  await W(300);
  ab = await p.evaluate(() => ({ ...state.char.data.base }));
  ok(
    'Удобство 3. «Распределить по классу» (воин: Сила, Ловкость, затем Телосложение)',
    ab.str === 15 && ab.dex === 14 && ab.con === 13 && ab.cha === 8,
    JSON.stringify(ab)
  );

  // ---------- навыки: экспертиза только у классов с ней, навык от вида ----------
  await step('skills');
  ok('8. Воин: столбца «Экспертиза» нет', !(await p.$('[data-dex]')));
  // вид — вкладка «Вид» на шаге «Концепция»
  await step('class');
  await p.click('[data-wotab="sp"]');
  await W(300);
  await p.click('[data-dsp="elf"]');
  await W(300);
  await step('skills');
  ok('15. Эльф: выбор навыка от «Keen Senses»', !!(await p.$('[data-dspsk="0"]')));
  const opts = await p.$$eval('[data-dspsk="0"] option', x => x.map(o => o.value).filter(Boolean));
  ok('15. Варианты из данных: Проницательность, Внимательность, Выживание', opts.join() === 'insight,perception,survival', opts.join());
  await p.selectOption('[data-dspsk="0"]', 'perception');
  await W(300);
  const per = await p.evaluate(() => DND.calc(state.sys, state.char.data).skills.find(s => s.id === 'perception').prof);
  ok('15. Внимательность стала навыком с владением', per);
  // вид — вкладка «Вид» на шаге «Концепция»
  await step('class');
  await p.click('[data-wotab="sp"]');
  await W(300);
  await p.click('[data-dsp="human"]');
  await W(300);
  await step('skills');
  const hum = await p.$$eval('[data-dspsk="0"] option', x => x.length);
  ok('15. Человек («Skillful»): любой из 18 навыков', hum === 19, String(hum));

  // ---------- смена класса: плут с экспертизой → волшебник ----------
  await step('class');
  await p.click('[data-dcls="rogue"]');
  await W(400);
  await step('skills');
  for (const s of ['acrobatics', 'stealth', 'deception', 'insight']) await p.check(`[data-dsk="${s}"]`).then(() => W(250));
  ok('8. Плут: столбец «Экспертиза» и счетчик 0/2', /экспертиза 0\/2/.test(await p.$eval('.d-cnt', x => x.textContent)));
  await p.check('[data-dex="stealth"]');
  await W(250);
  await p.check('[data-dex="acrobatics"]');
  await W(250);
  await p.check('[data-dex="deception"]').catch(() => {});
  await W(300);
  const ex = await p.evaluate(() => state.char.data.expertise.length);
  // правила предупреждают, но не запрещают: третья экспертиза берется, счетчик показывает превышение (2 по данным)
  ok('8. Плут: третья экспертиза берется с предупреждением (2 по данным)', ex === 3, String(ex));
  await p.evaluate(() => (state.char.data.subs = { rogue: 'thief' }));
  await rer();
  await step('class');
  await p.click('[data-dcls="wizard"]');
  await W(500);
  let cc = await p.evaluate(() => ({ ...state.char.data, cls: state.char.data.hist[0].cls }));
  ok(
    '9. Смена класса плута: убраны экспертиза, подкласс и навыки',
    cc.cls === 'wizard' && !cc.expertise.length && !(cc.subs || {}).rogue && !cc.skills.length,
    JSON.stringify({ e: cc.expertise, s: cc.subs, k: cc.skills })
  );
  // заклинания: убираются только из списка старого класса (Cure Wounds есть у паладина — остается, как и взятое не от класса)
  await p.evaluate(() => (state.char.data.spells = ['fire-bolt', 'magic-missile', 'cure-wounds', 'bless']));
  await p.click('[data-dkit="cls|A"]');
  await W(400);
  await p.click('[data-dcls="paladin"]');
  await W(500);
  cc = await p.evaluate(() => ({ ...state.char.data, cls: state.char.data.hist[0].cls }));
  ok(
    '9. Волшебник → паладин: Fire Bolt и Magic Missile убраны, Cure Wounds и Bless остались; набор снаряжения волшебника убран',
    cc.cls === 'paladin' && cc.spells.join() === 'cure-wounds,bless' && !cc.equip.some(e => e.kit === 'cls') && !(cc.coins || {}).gp,
    JSON.stringify({ sp: cc.spells, eq: cc.equip.map(e => e.name), gp: cc.coins })
  );

  // ---------- счетчики заклинаний: паладин 1 уровня ----------
  await p.click('[data-dcls="paladin"]');
  await W(400);
  await p.evaluate(() => (state.char.data.spells = ['bless', 'cure-wounds', 'heroism', 'shield-of-faith', 'command']));
  await rer();
  await step('spells');
  const cnt = await p.$eval('[data-dspcnt]', x => [x.textContent.replace(/\s+/g, ' '), x.querySelectorAll('.bad').length]);
  ok('8. Паладин: «подготовлено 5/2» и подсветка лишнего', /подготовлено 5\/2/.test(cnt[0]) && cnt[1] > 0, cnt[0]);
  bad = await p.evaluate(() =>
    DND.validate(state.sys, state.char.data, state.char).some(x => !x.ok && /Подготовлено заклинаний 5 из 2/.test(x.text))
  );
  ok('8. Лишние заклинания — нарушение в проверке', bad);
  await p.uncheck('[data-dwprep="heroism"]');
  await p.uncheck('[data-dwprep="command"]');
  await p.uncheck('[data-dwprep="bless"]');
  await W(300);
  ok('Удобство 4. Снятые «подг.» не считаются: 2/2', /подготовлено 2\/2/.test(await p.$eval('[data-dspcnt]', x => x.textContent)));
  await step('abil');
  await p.click('[data-ddist]');
  await W(300);
  ab = await p.evaluate(() => ({ ...state.char.data.base }));
  ok('Удобство 3. Паладин: Сила 15, Харизма 14, Телосложение 13', ab.str === 15 && ab.cha === 14 && ab.con === 13, JSON.stringify(ab));

  // ---------- лист: воин с оружием ----------
  await p.evaluate(() => {
    const S = state.sys,
      d = state.char.data,
      L = S.lib;
    d.hist = [{ cls: 'fighter' }, { cls: 'fighter' }, { cls: 'fighter' }];
    d.spells = [];
    d.method = 'array';
    Object.assign(d.base, { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
    d.equip = ['longsword', 'dagger', 'javelin', 'chain-mail'].map(id => ({
      ...structuredClone(L.equipment.find(e => e.id === id)),
      uid: id,
      qty: 1,
      equipped: true,
    }));
    // старая запись кинжала без поля thrown: дальность берется из библиотеки
    delete d.equip[1].thrown;
  });
  await toSheet();
  await tab('Бой');
  const rows = await p.$$eval('.d-atk tr', x => x.map(r => r.innerText.replace(/\s+/g, ' ')));
  const dag = rows.find(r => /^Dagger/.test(r)) || '';
  ok('10. Кинжал: «Дальн.» 20/60 фт. и кнопка «метнуть»', /20\/60 фт\. метнуть/.test(dag), dag);
  ok(
    '10. Метательное копье: 30/120',
    rows.some(r => /^Javelin.*30\/120/.test(r))
  );
  ok(
    '14. Атаки: свойства, тип урона и прием по-русски',
    /фехтовальное, легкое, метательное/.test(dag) &&
      /колющий/.test(dag) &&
      /Надрез/.test(dag) &&
      !/Piercing|finesse|Nick/.test(rows.join(' ')),
    dag
  );
  const strikes = await p.evaluate(() => DND.strikeList(state.sys, state.char.data).map(s => s.name + ':' + s.ranged));
  ok(
    '10. Стол: у кинжала есть атака «(метание)» на дистанцию',
    strikes.includes('Dagger (метание):true') && strikes.includes('Dagger:false'),
    strikes.join(', ')
  );

  // атака: кнопка урона, урон кубами оружия, крит
  await fix(12);
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll');
  await W(300);
  ok('5. Бросок атаки: в итоге есть кнопка «Урон»', !!(await p.$('#dTotal [data-rolldmg]')));
  ok('5. Без крита кнопки «Урон крита» нет', !(await p.$('#dTotal [data-dcrit]')));
  await p.click('#dTotal [data-rolldmg]');
  await W(300);
  let dsp = await p.evaluate(() => ({ ...Dice.cur.spec, line: document.querySelector('#dTotal').innerText }));
  ok(
    '5. «Урон» бросает 1d8 +2 (кубы оружия, а не d6)',
    dsp.expr === '1d8' && dsp.mod === 2 && /^Урон: Longsword/.test(dsp.title),
    JSON.stringify(dsp)
  );
  ok(
    '12. Окно урона: «кубы + модификатор = итог», итог один раз',
    /^\d+ \+ 2 = \d+/.test(dsp.line) && (dsp.line.match(/=/g) || []).length === 1,
    dsp.line
  );
  await fix(20);
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll');
  await W(300);
  ok('5. Натуральная 20: кнопка «Урон крита 2d8+2»', /Урон крита 2d8\+2/.test(await p.$eval('#dTotal', x => x.innerText)));
  await p.click('#dTotal [data-dcrit]');
  await W(300);
  dsp = await p.evaluate(() => ({ ...Dice.cur.spec }));
  ok('5. Урон крита: кубы дважды, модификатор один раз', dsp.expr === '2d8' && dsp.mod === 2, JSON.stringify(dsp));
  await fix(19);
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll');
  await W(300);
  ok('5. Без Чемпиона 19 — не крит', !(await p.$('#dTotal [data-dcrit]')));
  await fix(1);
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll');
  await W(300);
  ok(
    '5. Натуральная 1: промах, кнопки урона нет',
    !(await p.$('#dTotal [data-rolldmg]')) && /промах/.test(await p.$eval('#dTotal', x => x.innerText))
  );
  await p.evaluate(() => (state.char.data.subs = { fighter: 'champion' }));
  await rer();
  await fix(19);
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll');
  await W(300);
  ok('5. Чемпион (Improved Critical): 19 — крит', !!(await p.$('#dTotal [data-dcrit]')));
  ok('5. В таблице атак пометка «крит 19–20»', /крит 19–20/.test(await p.$eval('.d-atk', x => x.innerText)));
  await unfix();
  await p.keyboard.press('Escape');

  // Alt / Ctrl
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll', { modifiers: ['Alt'] });
  await W(250);
  let adv = await p.evaluate(() => Dice.cur.spec.adv);
  ok('Удобство 2. Alt+щелчок — преимущество', adv === 1, String(adv));
  await p.click('.d-atk tr:has-text("Longsword") td:nth-child(2) button.roll', { modifiers: ['Control'] });
  await W(250);
  adv = await p.evaluate(() => Dice.cur.spec.adv);
  ok('Удобство 2. Ctrl+щелчок — помеха', adv === -1, String(adv));
  await p.keyboard.press('Escape');

  // доспех: Сила ниже требования, помеха Скрытности
  await p.evaluate(() => (state.char.data.base.str = 10));
  await rer();
  await tab('Карточка');
  const warn = await p.$$eval('[data-dwarn]', x => x.map(y => y.dataset.dwarn + ':' + y.textContent));
  const spd = await p.evaluate(() => DND.calc(state.sys, state.char.data).speed);
  ok(
    '4. Лист: предупреждение «Сила ниже требования доспеха» и скорость −10 фт.',
    warn.some(w => /^str:.*13/.test(w)) && spd === 20,
    warn.join(' | ') + ' / ' + spd
  );
  ok(
    '4. Лист: пометка «помеха на проверки Ловкости (Скрытность)»',
    warn.some(w => /^stealth:/.test(w))
  );
  // навыки стоят на вкладке «Карточка» (новый макет по умолчанию)
  await tab('Карточка');
  const stl = await p.$eval('.g-sk tr:has-text("Скрытность") button.roll', x => x.className + ' ' + x.title);
  ok('4. Бросок Скрытности — с помехой', /cnd-dis/.test(stl), stl);

  // ---------- хиты: временные, 0 хитов, спасброски от смерти ----------
  await tab('Карточка');
  await p.evaluate(() => (state.char.data.hp = { lost: 0, temp: 5 }));
  await rer();
  await p.click('[data-dhp="1"]');
  await W(300);
  let hp = await p.evaluate(() => ({ ...state.char.data.hp }));
  ok('7. «−» снимает сперва временные хиты', hp.temp === 4 && hp.lost === 0, JSON.stringify(hp));
  await p.evaluate(() => {
    DND.quickClick(state.sys, state.char, { dataset: { qdhp: '3' } });
    DND.hurt(state.sys, state.char.data, 2);
  });
  hp = await p.evaluate(() => ({ ...state.char.data.hp }));
  ok(
    '7. Быстрый лист и урон со стола тоже снимают временные хиты: 4 − 3 − 2 → 0 и потеря 1',
    hp.temp === 0 && hp.lost === 1,
    JSON.stringify(hp)
  );
  await rer();
  await p.fill('[data-dhpn]', '4');
  await p.press('[data-dhpn]', 'Enter');
  await W(300);
  hp = await p.evaluate(() => ({ ...state.char.data.hp }));
  ok('Удобство 6. Enter — урон', hp.lost === 5, JSON.stringify(hp));
  await p.fill('[data-dhpn]', '2');
  await p.press('[data-dhpn]', 'Shift+Enter');
  await W(300);
  hp = await p.evaluate(() => ({ ...state.char.data.hp }));
  ok('Удобство 6. Shift+Enter — лечение', hp.lost === 3, JSON.stringify(hp));
  // до 0 хитов
  await p.evaluate(() => (state.char.data.hp = { lost: 999, temp: 0 }));
  await p.evaluate(() => DND.hurt(state.sys, state.char.data, 0));
  await p.evaluate(() => {
    const K = DND.calc(state.sys, state.char.data);
    state.char.data.hp.lost = K.hp;
    state.char.data.death = { s: 0, f: 0 };
  });
  await rer();
  await fix(12);
  await p.click('[data-ddsave]');
  await W(300);
  let dd = await p.evaluate(() => ({ ...state.char.data.death }));
  ok('6. Спасбросок от смерти 12 — отметка успеха', dd.s === 1 && dd.f === 0, JSON.stringify(dd));
  await fix(5);
  await p.click('[data-ddsave]');
  await W(300);
  await fix(1);
  await p.click('[data-ddsave]');
  await W(300);
  dd = await p.evaluate(() => ({ ...state.char.data.death }));
  ok('6. 5 — провал, натуральная 1 — два провала', dd.s === 1 && dd.f === 3, JSON.stringify(dd));
  await p.evaluate(() => (state.char.data.death = { s: 2, f: 1 }));
  await rer();
  await fix(20);
  await p.click('[data-ddsave]');
  await W(300);
  let st = await p.evaluate(() => ({ d: { ...state.char.data.death }, cur: DND.defOf(state.sys, state.char.data).hp }));
  ok('6. Натуральная 20 — 1 хит и отметки сброшены', st.cur === 1 && st.d.s === 0 && st.d.f === 0, JSON.stringify(st));
  await unfix();
  await p.evaluate(() => {
    const K = DND.calc(state.sys, state.char.data);
    state.char.data.hp.lost = K.hp;
    state.char.data.death = { s: 1, f: 2 };
  });
  await rer();
  await p.click('[data-dhp="-1"]');
  await W(300);
  st = await p.evaluate(() => ({ d: { ...state.char.data.death }, cur: DND.defOf(state.sys, state.char.data).hp }));
  ok('6. Лечение с 0 хитов сбрасывает успехи и провалы', st.cur === 1 && st.d.s === 0 && st.d.f === 0, JSON.stringify(st));
  await p.evaluate(() => {
    const K = DND.calc(state.sys, state.char.data);
    state.char.data.hp.lost = K.hp;
    state.char.data.death = { s: 0, f: 0 };
    DND.damage(state.sys, state.char.data, 3);
  });
  ok('6. Урон при 0 хитов — провал спасброска (SRD 5.2)', (await p.evaluate(() => state.char.data.death.f)) === 1);

  // кость хитов и долгий отдых
  await p.evaluate(() => {
    state.char.data.hp = { lost: 20, temp: 0 };
    state.char.data.hdUsed = 0;
    state.char.data.death = { s: 0, f: 0 };
  });
  await rer();
  await fix(6);
  await p.click('[data-dhdroll="fighter"]');
  await W(300);
  await unfix();
  st = await p.evaluate(() => ({ used: state.char.data.hdUsed, lost: state.char.data.hp.lost, sp: { ...Dice.cur.spec } }));
  ok(
    'Удобство 5. «Потратить кость хитов d10»: бросок 1d10 + ТЕЛ, хиты вернулись, кость потрачена',
    st.used === 1 && st.sp.expr === '1d10' && st.lost === 20 - (3 + st.sp.mod),
    JSON.stringify(st)
  );
  await p.evaluate(() => (state.char.data.hdUsed = 3));
  await rer();
  await p.click('[data-drest="long"]');
  await W(300);
  ok('11. Долгий отдых возвращает все кости хитов (SRD 5.2)', (await p.evaluate(() => state.char.data.hdUsed)) === 0);

  // ---------- заклинания на листе: волшебник 5 уровня ----------
  await p.evaluate(() => {
    const d = state.char.data;
    d.hist = Array.from({ length: 5 }, () => ({ cls: 'wizard' }));
    d.subs = {};
    d.spells = ['fire-bolt', 'magic-missile', 'shield', 'sleep'];
    d.unprep = [];
  });
  await rer();
  await tab('Магия');
  const spRows = await p.$$eval('.d-spt tr', x => x.map(r => r.innerText.replace(/\s+/g, ' ')));
  const fbr = spRows.find(r => /Fire Bolt/.test(r)) || '';
  ok('1. Лист: Fire Bolt на 5 уровне — 2d10', /2d10/.test(fbr), fbr);
  ok(
    '14. Заклинания: время, дистанция, длительность по-русски',
    /Действие/.test(fbr) && /120 фт\./.test(fbr) && /мгновенно/.test(fbr) && !/Action|feet|Instantaneous/.test(spRows.join(' ')),
    fbr
  );
  await p.uncheck('[data-dprep="sleep"]');
  await W(300);
  ok('Удобство 4. Галочка «Подготовлено» на листе', (await p.evaluate(() => state.char.data.unprep.join())) === 'sleep');
  await p.check('[data-dprepf]');
  await W(300);
  const shown = await p.$$eval('.d-spt tr', x => x.map(r => r.innerText).join(' '));
  ok('Удобство 4. «Только подготовленные» скрывает неподготовленные', !/Sleep/.test(shown) && /Shield/.test(shown));
  await p.uncheck('[data-dprepf]');
  await W(200);
  const saw = await p.$eval('.d-cb button.roll', x => x.getBoundingClientRect().width);
  ok('13. «Атака заклинанием» при 1440 не растянута', saw < 120, String(saw));

  // ---------- окно уровня: новые ячейки и заклинания ----------
  await p.evaluate(() => {
    state.char.data.hist = Array.from({ length: 2 }, () => ({ cls: 'wizard' }));
    VTT.SysUi.get('dnd2024').levelUp(state.char, state.sys, () => VTT.render());
  });
  await W(500);
  const lv = await p.$eval('.dlv', x => x.innerText);
  ok('7*. Окно уровня: «ячейки 2 круга 0 → 2 (новый круг)»', /ячейки 2 круга 0 → 2/.test(lv), lv.slice(0, 300));
  ok('14. Окно уровня: особенности по-русски', !/Wizard Subclass|Spellcasting/.test(lv.split('Магия')[0]), lv.slice(0, 200));
  const pick = await p.$$eval('[data-lsp]', x => x.map(y => y.dataset.lsp));
  ok('7*. Окно уровня: список заклинаний 2 круга', pick.includes('misty-step') || pick.length > 3, pick.slice(0, 5).join());
  await p.check(`[data-lsp="${pick[0]}"]`);
  await W(200);
  await p.click('[data-lup]');
  await W(400);
  ok('7*. Взятое в окне уровня заклинание добавлено', await p.evaluate(id => state.char.data.spells.includes(id), pick[0]));
  await p.evaluate(() => {
    const d = state.char.data;
    d.base.int = 12;
  });
  await p.selectOption('[data-lc="cls"]', 'paladin');
  await W(300);
  const mc = await p.$eval('.dlv-mc', x => x.innerText).catch(() => '');
  ok('3. Окно уровня: требования мультикласса паладина «Сила 13 и Харизма 13»', /Сила 13 и Харизма 13/.test(mc), mc);
  await p.click('.modal .x, #mdl .x').catch(() => p.keyboard.press('Escape'));
  await W(300);

  // ---------- узкий экран 390×844 ----------
  await p.setViewportSize({ width: 390, height: 844 });
  await rer();
  await tab('Карточка');
  const hero = await p.evaluate(() => {
    const h = document.querySelector('.d-hero');
    return h ? h.getBoundingClientRect().height : 999;
  });
  ok('13. 390: шапка листа не больше трети экрана', hero < 844 / 3, String(hero));
  const sh = await p.evaluate(
    () => (document.querySelector('.shead') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height
  );
  ok('13. 390: общая шапка с бросками — в одну строку (до четверти экрана)', sh < 844 / 4, String(sh));
  const hpH = await p.evaluate(() => document.querySelector('.d-hpb').getBoundingClientRect().height);
  ok('13. 390: блок хитов компактный (до 45% экрана)', hpH < 844 * 0.45, String(hpH));
  await tab('Бой');
  const at = await p.evaluate(() => {
    const w = document.querySelector('.d-atk').closest('.d-scroll');
    return { ov: getComputedStyle(w).overflowX, sw: w.scrollWidth, cw: w.clientWidth, page: document.documentElement.scrollWidth };
  });
  ok(
    '13. 390: таблица атак прокручивается в своем блоке, страница не шире экрана',
    /auto|scroll/.test(at.ov) && at.page <= 390,
    JSON.stringify(at)
  );
  await p.evaluate(() => (state.char.wiz = true));
  await p.click('#topAct [data-tab="wizard"]');
  await W(500);
  await step('skills');
  const sk = await p.evaluate(() => {
    const t = document.querySelector('.d-skt'),
      th = [...t.tHead.rows[0].cells].map(c => c.textContent),
      w = t.closest('.d-scroll');
    return {
      th,
      fit: t.getBoundingClientRect().right <= w.getBoundingClientRect().right + 1 || /auto|scroll/.test(getComputedStyle(w).overflowX),
      page: document.documentElement.scrollWidth,
    };
  });
  ok('13. 390: таблица навыков мастера целиком (есть «Итог»)', sk.th.includes('Итог') && sk.fit && sk.page <= 390, JSON.stringify(sk));

  ok('Ошибок страницы нет', !errs.length, errs.join(' | '));
  const fail = res.filter(r => !r[0]);
  console.log(`\n${res.length - fail.length} из ${res.length} проверок пройдено`);
  await b.close();
  process.exit(fail.length ? 1 : 0);
})();
