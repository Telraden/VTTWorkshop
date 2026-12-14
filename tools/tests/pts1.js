// Выдача очков GURPS и АвПП без заранее вписанного числа (14.12.2026: «всем по 5 очков выдалось»).
// Окно «+ очки» на листе: поле «Сколько» пустое, пустое не выдает ничего, до записи — подтверждение «кому и сколько»,
// отказ — ничего не меняет, согласие — запись в журнал выдач. pts-grant.js: число, доля поровну, текст подтверждения,
// выдача нескольким (GURPS — журнал, D&D — опыт). Запуск (нужен сервер на 8765): node tools/tests/pts1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [],
    asked = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  let refuse = false;
  p.on('dialog', d => {
    asked.push(d.message());
    return refuse ? ((refuse = false), d.dismiss()) : d.accept();
  });
  p.setDefaultTimeout(6000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // ---- модель ----
  const m = await p.evaluate(async () => {
    const { PtsGrant: P } = await import('./pts-grant.js');
    return {
      empty: P.num(''),
      zero: P.num('0'),
      comma: P.num('3,0'),
      neg: P.num('-2'),
      split: P.each(10, 3, true),
      noSplit: P.each(10, 3, false),
      txt: P.confirmText(
        [
          { name: 'Тирианор', system: 'avpp', data: {} },
          { name: 'Сарет', system: 'avpp', data: {} },
        ],
        3,
        'За сессию'
      ),
    };
  });
  ok(
    'пустое поле и ноль — не число, «3,0» → 3, минус можно',
    m.empty === null && m.zero === null && m.comma === 3 && m.neg === -2,
    JSON.stringify(m)
  );
  ok('поровну — целая доля, иначе каждому столько', m.split === 3 && m.noSplit === 10);
  ok('подтверждение называет каждого и число', /Тирианор \+3 оч\., Сарет \+3 оч\. — «За сессию»\?/.test(m.txt), m.txt);
  // выдача двоим: GURPS (журнал выдач) и D&D (опыт)
  const g = await p.evaluate(async () => {
    const { PtsGrant: P } = await import('./pts-grant.js');
    await Sys.get('dnd2024').catch(() => {});
    const a = { id: 'pt1a', name: 'Первый', system: 'avpp', data: { total: 150 } },
      d = { id: 'pt1d', name: 'Второй', system: 'dnd2024', data: { xp: 100 } };
    const r1 = await P.give([a, d], null, 'x');
    const r2 = await P.give([a, d], 4, 'За сессию');
    const A = await api.charLoad('pt1a');
    return { r1, r2, total: A && A.data.total, log: A && A.data.ptsLog, xp: d.data.xp };
  });
  ok('без числа ничего не выдается', g.r1 === false);
  ok(
    'двоим по 4: у АвПП — 154 и запись в журнале, у D&D — опыт 104',
    g.r2 && g.total === 154 && g.log.length === 1 && g.log[0].pts === 4 && g.log[0].why === 'За сессию' && g.xp === 104,
    JSON.stringify(g)
  );
  // ---- лист АвПП: окно «+ очки» ----
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  await p.evaluate(async () => {
    const c = state.char;
    c.name = 'Очков';
    c.data.origin = { race: 'человек', cls: 'воин' };
    GURPS4.applyOrigin(state.sys, c.data);
    GURPS4.setPhase(c.data, 'play');
    delete c.wiz;
    await api.charSave(c);
    state.tab = 'sheet';
    render();
  });
  await W(1000);
  const base = await p.evaluate(() => ({ total: state.char.data.total, log: (state.char.data.ptsLog || []).length }));
  await p.click('[data-gpts]');
  await W(400);
  const v0 = await p.$eval('[data-gpn]', x => x.value);
  ok('в окне «+ очки» поле «Сколько» пустое (не 5)', v0 === '', JSON.stringify(v0));
  // Enter в пустом поле и «Выдать» без числа — ничего
  await p.focus('[data-gpn]');
  await p.keyboard.press('Enter');
  await W(300);
  const n0 = asked.length;
  if (await p.$('[data-gpok]')) await p.click('[data-gpok]');
  await W(300);
  const s1 = await p.evaluate(() => ({ total: state.char.data.total, log: (state.char.data.ptsLog || []).length }));
  ok(
    'пустое поле: ни вопроса, ни очков',
    asked.length === n0 && s1.total === base.total && s1.log === base.log,
    JSON.stringify({ base, s1 })
  );
  // вписали 3, отказались в подтверждении — ничего
  await p.fill('[data-gpn]', '3');
  refuse = true;
  await p.click('[data-gpok]');
  await W(400);
  const s2 = await p.evaluate(() => ({ total: state.char.data.total, log: (state.char.data.ptsLog || []).length }));
  ok('подтверждение «кому и сколько» спрошено', /Очков \+3 оч\./.test(asked[asked.length - 1] || ''), asked[asked.length - 1]);
  ok('отказ — очки не выданы', s2.total === base.total && s2.log === base.log, JSON.stringify(s2));
  // согласие — +3 и запись в журнал
  if (!(await p.$('[data-gpn]'))) {
    await p.click('[data-gpts]');
    await W(400);
  }
  await p.fill('[data-gpn]', '3');
  await p.fill('[data-gpw]', 'Сессия 13.12');
  await p.click('[data-gpok]');
  await W(600);
  const s3 = await p.evaluate(() => ({ total: state.char.data.total, last: (state.char.data.ptsLog || []).slice(-1)[0] }));
  ok(
    'согласие — +3 в «Заработано», в журнале «Сессия 13.12»',
    s3.total === base.total + 3 && s3.last && s3.last.pts === 3 && s3.last.why === 'Сессия 13.12',
    JSON.stringify(s3)
  );
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `FAIL ${bad} из ${res.length}` : `ALL OK ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
