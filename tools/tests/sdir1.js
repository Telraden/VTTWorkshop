// Раскладка сохранений по папкам (app/save-dirs.js): кампания персонажа, игроки и враги, папка персонажа на столе,
// листы PDF и токены по имени, чат и хроника по месяцу, без кампании — «Общее» (пустая кампания), раздел настроек.
// Запуск (нужен сервер на 8765): node tools/tests/sdir1.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const W = VTT.SaveDirs.where,
      ym = new Date().toISOString().slice(0, 7);
    return {
      ym,
      hero: W('char', { char: { id: 'h', name: 'Герой', campaign: 'Пустоши' } }),
      foe: W('char', { char: { id: 'f', name: 'Орк', campaign: 'Пустоши', npc: true, tags: ['Враг'] } }),
      pdf: W('pdf', { char: { name: 'Герой', campaign: 'Пустоши' } }),
      tok: W('token', { name: 'Гоблин' }),
      chat: W('chat'),
      none: W('map'),
    };
  });
  ok(
    'персонаж: кампания и «Персонажи игроков»',
    r.hero.camp === 'Пустоши' && r.hero.kind === 'char' && r.hero.sub[0] === 'Персонажи игроков',
    JSON.stringify(r.hero)
  );
  ok('враг: «НПС и враги»', r.foe.sub[0] === 'НПС и враги', JSON.stringify(r.foe));
  ok('лист PDF: папка по имени персонажа', r.pdf.kind === 'pdf' && r.pdf.sub[0] === 'Герой', JSON.stringify(r.pdf));
  ok('токен: папка по имени', r.tok.sub[0] === 'Гоблин');
  ok('чат: папка по месяцу', r.chat.sub[0] === r.ym);
  ok('без кампании — пустая (в main.js станет «Общее»)', r.none.camp === '' && r.none.sub[0] === 'Картограф', JSON.stringify(r.none));
  // папка персонажа на столе
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const d = await p.evaluate(async () => {
    const T = VTT.Table._dbg();
    T.store.dirs = T.store.dirs || {};
    T.store.dirs.actors = { f: [{ id: 'f1', name: 'Таверна' }], of: { h: 'f1' } };
    return VTT.SaveDirs.where('char', { char: { id: 'h', name: 'Герой' } });
  });
  ok('папка персонажа на столе — подпапка', d.sub.join('/') === 'Персонажи игроков/Таверна', d.sub.join('/'));
  // настройки: раздел есть (в браузере — пояснение, что только в приложении)
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(300);
  await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
  await p.waitForTimeout(800);
  ok('в настройках раздел «Сохранения на компьютер»', !!(await p.$('#saveDirs h2')));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nsdir1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
