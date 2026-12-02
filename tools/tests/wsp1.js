// Мастерская GURPS: «Из библиотеки…» (взять за основу), поле «Заменяет», записи мастерской в библиотеке приложения, замена у персонажа
// (очки переходят, прежняя убирается), требования засчитывают заменяющую; заметка «Заменяет» в экспорте.
// Запуск (нужен сервер на 8765): node tools/tests/wsp1.js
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
  await p.evaluate(() => VTT.go('gurps'));
  await W(1500);
  await p.click('[data-gk="skill"]');
  await W(400);
  ok('в мастерской есть «Из библиотеки…»', !!(await p.$('[data-gtpl]')));
  await p.click('[data-gtpl]');
  await W(600);
  await p.fill('.gu-bq', 'Stealth');
  await W(400);
  const first = await p.$eval('.gu-bl button b', x => x.textContent).catch(() => '');
  ok('выбор основы: библиотека ищется по названию', /Stealth/.test(first), first);
  await p.click('.gu-bl button >> nth=0');
  await W(800);
  const name = await p.$eval('[data-g="name"]', x => x.value);
  ok(
    'создана своя копия: «Stealth (своя)», характеристики перенесены',
    name === 'Stealth (своя)' && (await p.$eval('[data-g="attr"]', x => x.value)) === 'dx',
    name
  );
  ok('поле «Заменяет» с подсказками из библиотеки', !!(await p.$('[data-g="replaces"]')) && (await p.$$('#gu-rep option')).length > 300);
  await p.fill('[data-g="replaces"]', 'Stealth');
  await p.dispatchEvent('[data-g="replaces"]', 'input');
  await p.dispatchEvent('[data-g="replaces"]', 'change');
  await W(900);
  // кэш для приложения и библиотека
  const r = await p.evaluate(async () => {
    const W = await api.kvGet('gurps-lib-gcs', null),
      S = await VTT.Sys.get('gurps4');
    S.lib = null;
    const L = await GURPS4.lib(S),
      mine = L.skills.find(s => s.name === 'Stealth (своя)'),
      av = await VTT.Sys.get('avpp');
    av.lib = null;
    const LA = await GURPS4.lib(av);
    return {
      cache: W && W.skills.map(s => s.name + '|' + (s.replaces || []).join()),
      inLib: !!mine && mine.src === 'W' && (mine.replaces || []).join() === 'Stealth',
      inAvpp: LA.skills.some(s => s.name === 'Stealth (своя)'),
      note: mine && /Заменяет: Stealth/.test(mine.local_notes || ''),
    };
  });
  ok('запись мастерской попала в библиотеку приложения (GURPS и АвПП) с полем «заменяет»', r.inLib && r.inAvpp, JSON.stringify(r));
  ok('в заметках записи — строка «Заменяет: Stealth» (для экспорта в GCS)', r.note);
  // замена у персонажа
  const sw = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      old = JSON.parse(JSON.stringify(L.skills.find(s => s.name === 'Stealth'))),
      mine = L.skills.find(s => s.name === 'Stealth (своя)');
    delete old.src;
    old.points = 4;
    const c = {
      id: 'wsp1-c',
      name: 'Тест',
      system: 'gurps4',
      data: { total: 100, tl: 3, attrs: {}, traits: [], skills: [old], spells: [], equip: [], conds: [] },
    };
    GURPS4.take(S, c, { type: 'skill', raw: mine });
    const names = c.data.skills.map(s => s.name + ':' + s.points);
    // требования, где названа прежняя, засчитывают заменяющую
    const C = GURPS4.calc(c.data),
      pre = GURPS4.preCheck(c.data, C, {
        type: 'skill_prereq',
        has: true,
        name: { compare: 'is', qualifier: 'stealth' },
        level: { compare: 'at_least', qualifier: 0 },
      });
    // у другого персонажа прежней нет — просто добавляется
    const c2 = {
      id: 'x2',
      name: 'Т2',
      system: 'gurps4',
      data: { total: 100, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
    };
    GURPS4.take(S, c2, { type: 'skill', raw: mine });
    return { names, pre: pre.ok, other: c2.data.skills.map(s => s.name) };
  });
  ok('при добавлении прежний навык убран, очки (4) перешли к заменяющему', sw.names.join() === 'Stealth (своя):4', sw.names.join());
  ok('требование «Stealth» засчитывает заменяющую запись', sw.pre === true);
  ok('у персонажа без прежнего навыка заменяющий просто добавляется', sw.other.join() === 'Stealth (своя)');
  await p.screenshot({ path: 'tools/tests/out/wsp1.png' });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`wsp1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
