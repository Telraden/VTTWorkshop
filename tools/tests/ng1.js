// Случайные имена (namegen.js, names/names.json): библиотека по полу и расе. Группа по расе (русской и английской),
// мужские и женские имена не путаются; кубик в «Концепции» берет пол из поля «Пол» и расу персонажа; слоговые стили
// по-прежнему работают. Запуск: node tools/tests/ng1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(2000);
  const r = await p.evaluate(async () => {
    const NG = VTT.NameGen;
    await NG.load();
    const L = await api.assetJson('names/names.json'),
      G = L.groups,
      res = {};
    res.groups = Object.keys(G).length;
    res.map = [
      'Орк',
      'Ночной эльф',
      'Эльф крови',
      'Дворф',
      'dwarf',
      'Таурен',
      'Отрекшийся',
      'Тифлинг',
      'tiefling',
      'human',
      'Неведомый народ',
    ].map(x => NG.groupOf(x));
    const all = (g, s) => new Set(G[g][s]);
    let bad = 0;
    for (let i = 0; i < 300; i++) {
      if (!all('orc', 'f').has(NG.make('lib', { sex: 'f', race: 'Орк' }))) bad++;
      if (!all('elf', 'm').has(NG.make('lib', { sex: 'm', race: 'Эльф крови' }))) bad++;
    }
    res.bad = bad;
    // без пола — и мужские, и женские
    const seen = new Set();
    for (let i = 0; i < 200; i++) seen.add(all('dwarf', 'm').has(NG.make('lib', { race: 'Дворф' })) ? 'm' : 'f');
    res.both = seen.size;
    res.syl = NG.make('hard');
    res.yo = /ё/.test(JSON.stringify(L));
    return res;
  });
  ok('библиотека: 13 групп', r.groups === 13, r.groups);
  ok(
    'группа по расе (русской и английской), неизвестная — люди',
    r.map.join() === 'orc,elf,elf,dwarf,dwarf,tauren,undead,tiefling,tiefling,human,human',
    r.map.join()
  );
  ok('пол и раса соблюдаются (600 имен)', r.bad === 0, r.bad);
  ok('без пола — и мужские, и женские', r.both === 2);
  ok('слоговой стиль по-прежнему работает', /^[А-Я][а-я]+/.test(r.syl), r.syl);
  ok('буква «е» вместо «ё»', !r.yo);
  // кубик в «Концепции» АвПП: раса орк, пол женский
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await p.waitForTimeout(2200);
  await p.evaluate(() => {
    state.char.data.raceName = 'Орк';
  });
  await p.selectOption('[data-gsex]', 'f');
  await p.waitForTimeout(300);
  const names = [];
  for (let i = 0; i < 8; i++) {
    await p.click('#cv .wz-body [data-ngb]');
    await p.waitForTimeout(60);
    names.push(await p.inputValue('#cv .wz-body input[data-c="name"]'));
  }
  const of = await p.evaluate(async () => (await api.assetJson('names/names.json')).groups.orc.f);
  ok(
    'кубик в «Концепции»: женские орочьи имена',
    names.every(n => of.includes(n)),
    names.join(', ')
  );
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  const bad = out.filter(x => !x.ok).length;
  console.log(`ng1: ${out.length - bad} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
