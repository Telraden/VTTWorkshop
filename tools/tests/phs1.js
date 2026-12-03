// Этап персонажа GURPS и АвПП: «Создание» (стартовые лимиты) и «Игра» (очки тратятся из заработанных).
// Бейдж в шапке, баннер, «Начать игру» / «Вернуть в создание», нехватка очков → кнопка «добавить в «Заработано»», окно «Проверка правил» с этапом,
// старые персонажи без поля, окно само не всплывает. Запуск (нужен сервер на 8765): node tools/tests/phs1.js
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
  let refuse = false;
  p.on('dialog', d => (refuse ? ((refuse = false), d.dismiss()) : d.accept()));
  p.setDefaultTimeout(6000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // ---- модель этапа без интерфейса ----
  const m = await p.evaluate(() => {
    const G = GURPS4,
      d0 = { total: 150 };
    return {
      legacy: G.phaseOf(d0, {}), // без поля и без мастера — игра
      wiz: G.phaseOf(d0, { wiz: true }), // идет мастер — создание
      create: G.phaseOf({ phase: 'create' }, {}),
      play: G.phaseOf({ phase: 'play' }, { wiz: true }), // явное поле главнее
    };
  });
  ok(
    'старый персонаж без поля — «игра», с мастером — «создание», явное поле главнее',
    m.legacy === 'play' && m.wiz === 'create' && m.create === 'create' && m.play === 'play',
    JSON.stringify(m)
  );
  // ---- АвПП: новый персонаж ----
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  const mk = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      d = c.data;
    c.name = 'Этапов';
    d.origin = { race: 'человек', cls: 'воин' };
    GURPS4.applyOrigin(S, d);
    const L = (await GURPS4.lib(S)).skills.find(s => /^Theology/.test(s.name));
    const sk = JSON.parse(JSON.stringify(L));
    delete sk.src;
    sk.points = 8;
    sk.specialization = sk.specialization || '';
    d.skills.push(sk);
    await api.charSave(c);
    return { name: sk.name, wiz: !!c.wiz, ph: GURPS4.phaseOf(d, c) };
  });
  ok('новый персонаж в мастере — этап «создание»', mk.wiz && mk.ph === 'create', JSON.stringify(mk));
  const v1 = await p.evaluate(() =>
    GURPS4.validate(state.sys, state.char.data, state.char).filter(x => !x.ok && /На старте не больше/.test(x.text))
  );
  ok('создание: стартовый потолок очков в навыке срабатывает', v1.length === 1, JSON.stringify(v1.map(x => x.text)));
  // мастер закончен без явного завершения: этап остается «создание», лимиты действуют, сообщение объясняет выход
  await p.evaluate(async () => {
    delete state.char.wiz;
    state.char.data.phase = 'create';
    await api.charSave(state.char);
  });
  const v1b = await p.evaluate(() =>
    GURPS4.validate(state.sys, state.char.data, state.char)
      .filter(x => !x.ok && /На старте не больше/.test(x.text))
      .map(x => x.text)
  );
  ok(
    'после мастера сообщение называет этап и выход «Начать игру»',
    v1b.length === 1 && /Этап: создание/.test(v1b[0]) && /Начать игру/.test(v1b[0]),
    v1b[0]
  );
  await p.click('[data-tab="sheet"]');
  await W(1200);
  ok('бейдж «Создание» в шапке листа', (await p.$eval('.g-phase', x => x.textContent.trim()).catch(() => '')) === 'Создание');
  ok('баннер «Персонаж создается» с кнопкой «Начать игру»', !!(await p.$('.g-phasebar [data-act="phase"]')));
  ok('окно проверки правил само не открылось', !(await p.$('#mdl')));
  // ---- «Начать игру» ----
  await p.click('.g-phase');
  await W(400);
  ok(
    'щелчок по бейджу объясняет этап и предлагает «Начать игру»',
    !!(await p.$('[data-phgo="play"]')) && /стартовые лимиты/.test(await p.$eval('#mdl', x => x.innerText))
  );
  await p.click('[data-phgo="play"]');
  await W(900);
  const st1 = await p.evaluate(() => ({ ph: state.char.data.phase, chip: document.querySelector('.g-phase').textContent.trim() }));
  ok('«Начать игру»: этап «игра», бейдж «Игра»', st1.ph === 'play' && st1.chip === 'Игра', JSON.stringify(st1));
  const v2 = await p.evaluate(() =>
    GURPS4.validate(state.sys, state.char.data, state.char).filter(x => !x.ok && /На старте не больше/.test(x.text))
  );
  ok('игра: стартовый потолок очков в навыке больше не проверяется', v2.length === 0);
  ok('баннера «Создание» в игре нет', !(await p.$('.g-phasebar')));
  // ---- нехватка очков в игре ----
  const need0 = await p.evaluate(async () => {
    const d = state.char.data,
      C = GURPS4.calc(d);
    // потратить на 12 очков больше, чем есть
    d.skills[d.skills.length - 1].points = (Number(d.skills[d.skills.length - 1].points) || 0) + C.pts.left + 12;
    await api.charSave(state.char);
    return GURPS4.calc(d).pts.left;
  });
  await p.evaluate(() => VTT.go && VTT.go('char'));
  await W(300);
  await p.click('[data-tab="sheet"]').catch(() => {});
  await W(1000);
  ok('нехватка очков: перерасход есть', need0 < 0, String(need0));
  const vn = await p.evaluate(() => GURPS4.validate(state.sys, state.char.data, state.char).filter(x => !x.ok && x.act === 'needpts'));
  ok(
    'в игре нехватка очков — не «нарушение правил», а предложение добавить очки',
    vn.length === 1 && vn[0].need === -need0 && /Добавить/.test(vn[0].text),
    JSON.stringify(vn)
  );
  const hasNeed = !!(await p.$('.g-need'));
  ok('на листе тихая кнопка «Не хватает N: добавить в «Заработано»»', hasNeed);
  ok('окно проверки правил само не всплыло', !(await p.$('#mdl')));
  // окно по запросу: этап в заголовке и кнопка «Добавить N оч.»
  await p.click('[data-act="choices"]');
  await W(500);
  const title = await p.$eval('#mdl h2', x => x.textContent).catch(() => '');
  ok('окно «Проверка правил» показывает этап в заголовке', /этап: Игра/.test(title), title);
  ok('в окне у нехватки очков кнопка «Добавить N оч.»', !!(await p.$('[data-gpneed]')));
  await p.click('[data-gpneed]');
  await W(800);
  const after = await p.evaluate(() => ({
    left: GURPS4.calc(state.char.data).pts.left,
    earned: GURPS4.calc(state.char.data).pts.earned,
    log: (state.char.data.ptsLog || []).length,
  }));
  ok(
    'очки добавлены в «Заработано» (журнал выдач), перерасхода нет',
    after.left >= 0 && after.earned === -need0 && after.log === 1,
    JSON.stringify(after)
  );
  await p.keyboard.press('Escape');
  await W(300);
  // ---- кнопка на листе ----
  await p.evaluate(async () => {
    const d = state.char.data;
    d.skills[d.skills.length - 1].points += 5;
    await api.charSave(state.char);
  });
  await p.click('[data-tab="wizard"]').catch(() => {});
  await W(300);
  await p.click('[data-tab="sheet"]');
  await W(1000);
  if (await p.$('.g-need')) {
    await p.click('.g-need');
    await W(800);
    ok('кнопка «Не хватает» на листе добавляет очки', (await p.evaluate(() => GURPS4.calc(state.char.data).pts.left)) >= 0);
  } else ok('кнопка «Не хватает» на листе', false, 'нет кнопки');
  // ---- возврат в создание ----
  await p.click('.g-phase');
  await W(400);
  await p.click('[data-phgo="create"]');
  await W(900);
  ok(
    '«Вернуть в создание»: этап «создание», потолок снова действует',
    (await p.evaluate(() => state.char.data.phase)) === 'create' &&
      (await p.evaluate(() =>
        GURPS4.validate(state.sys, state.char.data, state.char).some(x => !x.ok && /На старте не больше/.test(x.text))
      ))
  );
  // ---- GURPS без сеттинга: пределы старта только в создании ----
  const g4 = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    S.lib = null;
    await GURPS4.lib(S);
    const mk = ph => ({ total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [], phase: ph });
    const t = (ph, d) => GURPS4.validate(S, d, { name: 'x' }).map(x => x.text);
    const dc = mk('create'),
      dp = mk('play');
    dc.dlimit = dp.dlimit = -75;
    return {
      create: t('create', dc).filter(x => /Недостатки:|Причуды:/.test(x)).length,
      play: t('play', dp).filter(x => /Недостатки:|Причуды:/.test(x)).length,
    };
  });
  ok('GURPS: пределы недостатков и причуд проверяются только в создании', g4.create === 2 && g4.play === 0, JSON.stringify(g4));
  // ---- мастер: «Завершить создание» ----
  await p.evaluate(async () => {
    state.char.wiz = true;
    state.char.data.phase = undefined;
    await api.charSave(state.char);
  });
  ok('без поля, но с мастером — «создание»', (await p.evaluate(() => GURPS4.phaseOf(state.char.data, state.char))) === 'create');
  // кнопка «Завершить создание» в мастере: с нарушением — не завершает, без нарушений — этап «игра» и лист
  await p.evaluate(async () => {
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 12; // выше потолка
    await api.charSave(state.char);
  });
  await p.click('[data-tab="wizard"]');
  await W(600);
  await p.click('.wz-s[data-step="done"]');
  await W(500);
  ok('в итоге мастера есть «Завершить создание»', !!(await p.$('[data-wzfinish]')));
  // правила предупреждают, но не запрещают: в строгом режиме спрашивается «Завершить все равно?» — отказ оставляет создание, в мягком завершается
  await p.evaluate(async () => {
    state.char.data.rulesMode = 'strict';
    await api.charSave(state.char);
  });
  refuse = true;
  await p.click('[data-wzfinish]');
  await W(700);
  ok('строго: с нарушением правил отказ от вопроса оставляет создание', (await p.evaluate(() => state.char.data.phase)) !== 'play');
  await p.evaluate(async () => {
    delete state.char.data.rulesMode;
    await api.charSave(state.char);
  });
  await p.evaluate(async () => {
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 2;
    d.skills[d.skills.length - 1].specialization = 'Свет';
    await api.charSave(state.char);
  });
  await p.click('.wz-s[data-step="skills"]').catch(() => {});
  await W(300);
  await p.click('.wz-s[data-step="done"]');
  await W(500);
  await p.click('[data-wzfinish]');
  await W(1200);
  const fin = await p.evaluate(() => ({ ph: state.char.data.phase, wiz: !!state.char.wiz, tab: state.tab }));
  ok(
    '«Завершить создание»: этап «игра», мастер закрыт, открыт лист',
    fin.ph === 'play' && !fin.wiz && fin.tab === 'sheet',
    JSON.stringify(fin)
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`phs1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
