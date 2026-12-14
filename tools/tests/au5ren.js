// Названия разделов листа (решение автора 14.12.2026): «Основа» → «Карточка», «Журнал и время» → «Журнал» —
// во встроенных макетах всех систем и у прежних персонажей (app.js ensureTpl). Запуск (сервер на 8765): node tools/tests/au5ren.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  let fails = 0;
  const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));
  const SYS = path.join(__dirname, '..', '..', 'app', 'systems');
  for (const s of ['gurps4', 'dnd2024', 'pf2e', 'fom2']) {
    const S = JSON.parse(fs.readFileSync(path.join(SYS, s, 'system.json'), 'utf8')),
      titles = (S.templates || []).flatMap(t => (t.pages || []).map(p => p.title));
    ok(!titles.includes('Основа') && !titles.includes('Журнал и время'), `${s}: в макетах нет «Основа» и «Журнал и время»`);
    ok(titles.includes('Журнал'), `${s}: есть раздел «Журнал»`);
  }
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // прежний персонаж: свой макет с прежними названиями
  await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      d = GURPS4.blank(S),
      t = JSON.parse(JSON.stringify(S.templates.find(x => x.kind === 'screen')));
    t.pages.forEach(pg => {
      if (pg.title === 'Карточка') pg.title = 'Основа';
      if (pg.title === 'Журнал') pg.title = 'Журнал и время';
    });
    await api.charSave({
      id: 'rn-1',
      system: 'gurps4',
      name: 'Прежний',
      data: d,
      texts: [],
      facts: [],
      items: [],
      attacks: [],
      journal: [],
      fields: {},
      tpl: { screen: t },
    });
  });
  await p.click('#goHome').catch(() => {});
  await p.waitForTimeout(400);
  await p.click('[data-open="rn-1"]');
  await p.waitForTimeout(1200);
  const tabs = await p.$$eval('.sheet nav.stabs .stab', x => x.map(e => e.textContent.trim()));
  ok(tabs.includes('Карточка') && !tabs.includes('Основа'), 'прежний персонаж: вкладка «Карточка» (' + tabs.join(', ') + ')');
  ok(tabs.includes('Журнал') && !tabs.includes('Журнал и время'), 'прежний персонаж: вкладка «Журнал»');
  await b.close();
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
