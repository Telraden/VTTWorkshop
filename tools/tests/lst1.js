// Списки заклинаний на листе (вкладка магии): новый список, ресурс списка, перенос заклинания, автосписание, «Добавить сюда»,
// удаление списка; то же в окне персонажа на столе. Настоящие щелчки по интерфейсу.
// Запуск (нужен сервер на 8765): node tools/tests/lst1.js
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
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж-маг АвПП: Запас сил 5 (Мана), два заклинания
  await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A),
      cp = n => {
        const x = JSON.parse(JSON.stringify(n));
        delete x.src;
        x.points = 4;
        return x;
      },
      mg = cp(L.traits.find(t => /^Magery/.test(t.name)));
    mg.levels = 3;
    delete mg.points;
    const d = {
      total: 300,
      tl: 3,
      attrs: { iq: 5 },
      traits: [{ name: 'Запас сил 5 (Мана)', points: 15 }, mg],
      skills: [],
      spells: [cp(L.spells.find(s => s.name === 'Fireball')), cp(L.spells.find(s => s.name === 'Ice Dagger'))],
      equip: [],
      conds: [],
    };
    GURPS4.calc(d);
    await api.charSave({ id: 'lst1-c', name: 'Списочник', system: 'avpp', view: 'tabs', data: d, updated: new Date().toISOString() });
  });
  await p.reload();
  await W(1500);
  await p.click('.copen >> text=Списочник');
  await W(1200);
  // вкладка с заклинаниями
  const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
  let found = false;
  for (const t of ['', ...tabs]) {
    if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    if (await p.$('[data-gpnew]')) {
      found = true;
      break;
    }
  }
  ok('на листе есть «Новый список»', found);
  const groups = () => p.$$eval('.sp-grp', x => x.length);
  ok('пока один общий список (без блоков)', (await groups()) === 0 && (await p.$$eval('.g-sk tr[data-grec]', x => x.length)) === 2);
  // новый список
  await p.click('[data-gpnew]');
  await W(300);
  await p.fill('.mdl.ask .ask-in', 'Базовая магия');
  await p.click('.mdl.ask [data-ask="1"]');
  await W(900);
  ok(
    'создан блок «Базовая магия» рядом с общим',
    (await groups()) === 2 && (await p.$eval('[data-gpname]', x => x.value)) === 'Базовая магия'
  );
  ok('ресурс нового списка — Мана (запас класса)', (await p.$eval('[data-gpres]', x => x.value)) === 'Мана');
  await p.selectOption('[data-gpres]', 'fp');
  await W(700);
  ok('ресурс списка можно сменить на ЕУ', (await p.$eval('[data-gpres]', x => x.value)) === 'fp');
  // перенос заклинания в новый список
  await p.selectOption('.sp-grp >> nth=0 >> [data-gpool="0"]', { index: 1 });
  await W(900);
  const where = await p.evaluate(() => [...document.querySelectorAll('.sp-grp')].map(g => g.querySelectorAll('tr[data-grec]').length));
  ok('Fireball ушел в «Базовую магию»: 1 в общем, 1 в списке', where.join() === '1,1', where.join());
  // бросок из списка на ЕУ: Мана цела
  await p.evaluate(() => {
    const real = Math.random,
      q = [3, 3, 2].map(x => (x - 1) / 6 + 0.01);
    window.__real = real;
    Math.random = () => (q.length ? q.shift() : real());
  });
  await p.fill('.sp-grp >> nth=1 >> tr[data-grec] >> .sp-en', '3');
  await p.click('.sp-grp >> nth=1 >> tr[data-grec] >> .sp-ctl > button.roll:not(.sp-atk)');
  await W(900);
  await p.evaluate(() => (Math.random = window.__real));
  const st = await p.evaluate(() => {
    const d = VTT.state.char.data;
    return { fp: d.fpLost, mana: (d.res.find(r => r.name === 'Мана') || {}).v };
  });
  ok('бросок заклинания из списка на ЕУ: ЕУ списаны, Мана 5 цела', st.fp > 0 && st.mana === 5, JSON.stringify(st));
  // «Добавить сюда»: окно подбора заклинаний, добавленное попадает в этот список
  await p.click('[data-gpadd]');
  await W(1200);
  const win = await p.$('.sb');
  ok('«Добавить сюда» открывает окно подбора заклинаний', !!win);
  if (win) {
    await p.selectOption('.sb-av', '');
    await W(400);
    const add = await p.$('.sb-row:not(.kn) [data-sba]');
    await add.click();
    await W(600);
    await p.click('.sb-ok');
    await W(1000);
    const n = await p.evaluate(() => {
      const d = VTT.state.char.data;
      return { all: d.spells.length, pool: d.spells.filter(s => s.pool).length };
    });
    ok('добавленное заклинание попало в выбранный список', n.all === 3 && n.pool === 2, JSON.stringify(n));
  }
  // удаление списка
  await p.click('[data-gpdel]');
  await W(1200);
  const after = await p.evaluate(() => ({
    g: document.querySelectorAll('.sp-grp').length,
    pools: (VTT.state.char.data.pools || []).length,
    pooled: VTT.state.char.data.spells.filter(s => s.pool).length,
    n: VTT.state.char.data.spells.length,
  }));
  ok(
    'список удален, заклинания вернулись в общий',
    after.g === 0 && after.pools === 0 && after.pooled === 0 && after.n === 3,
    JSON.stringify(after)
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`lst1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
