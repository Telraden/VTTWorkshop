// Библиотека заклинаний: Plant Spells (45 записей) дописаны к GCS, русские названия, требования, фильтры окна «Добавить»
// (школа, вид, сложность, требования открытого персонажа).
// Запуск (нужен сервер на 8765): node tools/tests/spl2.js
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
  const L = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      lib = await GURPS4.lib(S),
      A = await VTT.Sys.get('avpp'),
      la = await GURPS4.lib(A),
      pl = lib.spells.filter(s => s.src === 'PS'),
      bg = lib.spells.find(s => s.name === 'Blade of Grass');
    return {
      all: lib.spells.length,
      ps: pl.length,
      avpp: la.spells.filter(s => s.src === 'PS').length,
      ru: GURPS4.ruName(S, 'p', bg),
      cost: bg.casting_cost,
      pre: JSON.stringify(bg.prereqs).includes('shape plant'),
      noDup: new Set(lib.spells.map(s => s.name)).size === lib.spells.length,
      bad: pl.filter(s => !s.ru || !s.casting_time || !s.difficulty || !s.college || !s.reference).map(s => s.name),
      cls: [...new Set(pl.map(s => s.spell_class))].sort().join(),
    };
  });
  ok('Plant Spells дописаны к библиотеке (45), без повторов', L.ps === 45 && L.noDup, `PS ${L.ps}, всего ${L.all}`);
  ok('у АвПП та же библиотека заклинаний', L.avpp === 45);
  ok('русское имя и требование из книги', L.ru === 'Травяной клинок' && L.pre, L.ru);
  ok('у всех записей есть цена, время, школа, страница', L.bad.length === 0, L.bad.join());
  // окно «Добавить заклинание»: фильтры
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      lib = await GURPS4.lib(S),
      cp = n => {
        const x = JSON.parse(JSON.stringify(n));
        delete x.src;
        return x;
      },
      mg = cp(lib.traits.find(t => /^Magery/.test(t.name)));
    mg.levels = 1;
    const sp = [cp(lib.spells.find(s => s.name === 'Shape Plant'))];
    sp[0].points = 1;
    const ch = {
      id: 'spl2-c',
      name: 'Друид',
      system: 'gurps4',
      data: { total: 200, tl: 3, attrs: {}, traits: [mg], skills: [], spells: sp, equip: [], conds: [] },
    };
    await api.charSave(ch);
    VTT.state.view = 'char';
    VTT.state.charId = ch.id;
    VTT.state.sys = S;
    VTT.state.char = ch;
    VTT.Rules.compendium('', 'spell', { side: true });
  });
  await W(1500);
  const has = sel => p.$(sel);
  ok(
    'в окне есть фильтры: школа, вид, сложность, требования',
    (await has('.cp-col')) && (await has('.cp-scl')) && (await has('.cp-df')) && (await has('.cp-pre'))
  );
  const count = () => p.$$eval('.cp-li', x => x.length);
  const names = () => p.$$eval('.cp-li .cp-nm b', x => x.map(y => y.textContent));
  await p.selectOption('.cp-col', 'Plant');
  await W(500);
  const pl = await names();
  ok(
    'школа «Растения»: Plant Spells на месте',
    pl.length > 40 && pl.some(n => /Травяной клинок|Blade of Grass/.test(n)),
    pl.length + ' записей'
  );
  await p.selectOption('.cp-df', 'vh');
  await W(400);
  const vh = await names();
  ok('сложность «Очень трудное» сужает список', vh.length > 0 && vh.length < pl.length, vh.length + ' из ' + pl.length);
  await p.selectOption('.cp-df', '');
  await p.selectOption('.cp-scl', 'Blocking');
  await W(400);
  const bl = await names();
  ok(
    'вид «Защитное»: Защита леса, Прыжок на верхушку',
    bl.some(n => /Защита леса|Forest Defense/.test(n)) && bl.some(n => /Прыжок на верхушку|Treetop Blink/.test(n)),
    bl.join(' | ')
  );
  await p.selectOption('.cp-scl', '');
  await p.selectOption('.cp-pre', 'ok');
  await W(500);
  const okp = await names();
  ok(
    '«Требования выполнены»: есть Магия 1 и Shape Plant — Травяной клинок доступен, Ловчие лозы нет',
    okp.some(n => /Травяной клинок|Blade of Grass/.test(n)) && !okp.some(n => /Хватающие лозы|Capturing Vines/.test(n)),
    okp.length + ' записей'
  );
  await p.selectOption('.cp-pre', 'no');
  await W(500);
  const no = await names();
  ok(
    '«Пока не выполнены»: Хватающие лозы в списке, Травяного клинка нет',
    no.some(n => /Хватающие лозы|Capturing Vines/.test(n)) && !no.some(n => /Травяной клинок|Blade of Grass/.test(n)),
    no.length + ' записей'
  );
  void count;
  // доступность: по умолчанию — только доступные персонажу
  const cnt = async () => {
    await p.selectOption('.cp-pre', '');
    await p.selectOption('.cp-col', '');
    await W(400);
    return Number(await p.$eval('.cp-n', x => x.textContent.replace(/[^0-9]/g, '')).catch(() => 0));
  };
  ok('фильтр «Доступность» есть и по умолчанию — «Доступные персонажу»', (await p.$eval('.cp-av', x => x.value)) === 'mine');
  const mine = await cnt();
  await p.selectOption('.cp-av', '');
  await W(500);
  const all = await cnt();
  ok(
    '«Все заклинания» показывает больше, чем «Доступные персонажу»... или столько же без классов',
    all >= mine && all > 300,
    `${mine} из ${all}`
  );
  // без магических черт заклинания закрыты
  await p.evaluate(async () => {
    VTT.state.char.data.traits = [];
    VTT.Rules.compendium('', 'spell', { side: true });
  });
  await W(1500);
  const none = await cnt();
  ok('без Магичности и других магических черт доступных заклинаний нет', none === 0, String(none));
  // АвПП: список класса
  await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      lib = await GURPS4.lib(A),
      K = lib.setting.classes.find(k => k.name === 'Шаман'),
      pi = JSON.parse(JSON.stringify(lib.traits.find(t => /^Power Investiture/.test(t.name))));
    delete pi.src;
    pi.levels = 1;
    const ch = {
      id: 'spl2-a',
      name: 'Шаман',
      system: 'avpp',
      data: {
        total: 200,
        tl: 3,
        attrs: {},
        traits: [pi],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
        origin: { race: 'дворф', cls: K.id },
      },
    };
    await api.charSave(ch);
    VTT.state.sys = A;
    VTT.state.charId = ch.id;
    VTT.state.char = ch;
    VTT.Rules.compendium('', 'spell', { side: true });
  });
  await W(1800);
  const shN = Number(await p.$eval('.cp-n', x => x.textContent.replace(/[^0-9]/g, '')));
  await p.selectOption('.cp-col', 'Mind Control');
  await W(400);
  const shFire = await names();
  await p.selectOption('.cp-av', '');
  await W(500);
  const allFire = await names();
  await p.selectOption('.cp-col', '');
  await W(300);
  const shAllN = Number(await p.$eval('.cp-n', x => x.textContent.replace(/[^0-9]/g, '')));
  ok(
    'АвПП, шаман: «Доступные» — список класса (меньше всех); школа «Контроль разума» шаману закрыта',
    shN > 40 && shN < shAllN && shFire.length === 0 && allFire.length > 20,
    `${shN} из ${shAllN}`
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`spl2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
