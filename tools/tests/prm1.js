// Кандидаты на повышение (improve.js): окно «+ очки» показывает навыки, по которым в чате были броски персонажа; «+ уровень» повышает навык (Basic Set, с. 292).
// Запуск (нужен сервер на 8765): node tools/tests/prm1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    await VTT.GURPS4.lib(S);
    const d = {
      total: 150,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [
        { id: 'k1', name: 'Stealth', difficulty: 'dx/a', points: 1 },
        { id: 'k2', name: 'Broadsword', difficulty: 'dx/a', points: 2 },
        { id: 'k3', name: 'Swimming', difficulty: 'ht/e', points: 1 },
      ],
      spells: [],
      equip: [],
      conds: [],
    };
    const c = { id: 'prm-c', name: 'Игрок', system: 'gurps4', data: d };
    await api.charSave(c);
    VTT.state.char = c;
    VTT.state.charId = c.id;
    VTT.state.sys = S;
    VTT.state.view = 'char';
    VTT.state.tab = 'sheet';
    const ru = n => VTT.GURPS4.ruName(S, 's', { name: n });
    // броски в чате: Скрытность 3 раза, Широкий меч 1 раз, чужого персонажа — Плавание
    await VTT.Chat.msgs;
    const add = (who, title) => VTT.Chat.add({ kind: 'roll', who, title, total: 10, verdict: 'Успех', vis: 'open' });
    add('Игрок', ru('Stealth'));
    add('Игрок', ru('Stealth') + ': бросок');
    add('Игрок', ru('Stealth'));
    add('Игрок', ru('Broadsword'));
    add('Другой', ru('Swimming'));
  });
  await p.evaluate(() => VTT.go('char'));
  await W(1500);
  const tabs = await p.$$eval('.stabs [data-ptab]', x => x.map(y => y.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(200);
    if (await p.$('[data-gpts]')) break;
  }
  await p.click('[data-gpts]');
  await W(500);
  const box = await p.textContent('.imp-box').catch(() => '');
  ok('окно «+ очки» показывает кандидатов на повышение', /Кандидаты на повышение/.test(box), box.replace(/\s+/g, ' ').slice(0, 220));
  ok('Скрытность — 3 броска, Широкий меч — 1', /× 3/.test(box) && /× 1/.test(box), box.replace(/\s+/g, ' ').slice(0, 220));
  ok('чужой персонаж и неиспользованные навыки не показаны', !/Плавание/.test(box));
  ok('подсказка с правилом: Basic Set, с. 292', /с\. 292/.test(box));
  const p0 = await p.evaluate(() => VTT.state.char.data.skills[0].points);
  await p.click('[data-imp="skills|0"]');
  await W(600);
  const p1 = await p.evaluate(async () => (await api.charLoad('prm-c')).data.skills[0].points);
  ok('«+ уровень»: очки навыка выросли по шагу таблицы (1 → 2)', p1 === 2 && p0 === 1, `${p0} → ${p1}`);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`prm1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
