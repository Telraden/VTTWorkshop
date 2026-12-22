// Версия схемы данных (app/char-schema.js; решение автора 22.12.2026): переносы прежних данных по номеру, а не по флагам.
// Образцы прежних файлов: без номера и без флагов, с частью флагов, со всеми флагами; номер после переноса, повторный
// расчет и запись с чтением ничего не меняют; персонаж АвПП при загруженной системе GURPS не помечается пройденным;
// макет листа и общий инвентарь партии. С SCH_OLD=http://localhost:8766 (прежняя версия программы на другом порту) —
// еще и сверка: те же образцы в прежней и новой версии дают одинаковые данные.
// Запуск (нужен сервер на 8765): node tools/tests/sch1.js
const { chromium } = require('playwright');
const URL_NEW = 'http://localhost:8765/index.html',
  URL_OLD = process.env.SCH_OLD ? process.env.SCH_OLD.replace(/\/?$/, '/index.html') : '';
// образцы прежних файлов АвПП (деньги в прежних ценах, прежние названия, вес 0)
const SAMPLES = {
  // ни номера, ни флагов: файл до всех переносов
  bare: {},
  // переименования и деньги уже сделаны прежней версией
  part: { nameMig: 1, coinMig: 1 },
  // все флаги прежней версии
  full: { tplMig: 3, tplMark: 1, skMig: 1, nameMig: 1, coinMig: 1, wtMig: 2 },
};
const run = async (b, url) => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto(url);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const out = await p.evaluate(async SAMPLES => {
    const mk = flags => ({
      total: 150,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [],
      spells: [],
      money: 87.5,
      moneyStart: 100,
      equip: [
        { id: 'av-1', name: 'x', value: 99, cur: 'с', qty: 1 },
        { id: 'zz', name: 'Свое', value: 12.34, cur: 'с', qty: 1 },
        { id: 'x1', name: 'Трутница', qty: 1 },
        { id: 'y1', name: 'Strange Dust', en: 'Strange Dust', weight: '0', qty: 1 },
      ],
      ...flags,
    });
    const r = {};
    for (const [k, flags] of Object.entries(SAMPLES)) {
      const c = { id: 'sch-' + k, name: k, system: 'avpp', data: mk(flags), fields: {} };
      await api.charSave(c);
    }
    // персонаж GURPS без номера и флагов
    await api.charSave({ id: 'sch-g', name: 'g', system: 'gurps4', data: { ...mk({}), equip: [] }, fields: {} });
    // открыть лист: загружается система персонажа, расчет делает переносы
    for (const k of [...Object.keys(SAMPLES), 'g']) {
      await VTT.go('char', { charId: 'sch-' + k, tab: 'sheet' });
      await new Promise(q => setTimeout(q, 900));
      const c = VTT.state.char,
        d = c.data;
      const one = () => ({
        money: d.money,
        start: d.moneyStart,
        names: (d.equip || []).map(e => e.name),
        vals: (d.equip || []).map(e => e.value),
        wts: (d.equip || []).map(e => e.weight),
        schema: d.schema,
        lay: c.schema,
        pages: c.tpl.screen.pages.map(pg => pg.title),
      });
      const a = one();
      GURPS4.calc(d);
      const b2 = one();
      await api.charSave(c);
      r[k] = { a, again: JSON.stringify(a) === JSON.stringify(b2) };
    }
    // запись и чтение: номер в файле, второй раз ничего не делится
    await VTT.go('home');
    await VTT.go('char', { charId: 'sch-bare', tab: 'sheet' });
    await new Promise(q => setTimeout(q, 900));
    r.reload = { money: VTT.state.char.data.money, schema: VTT.state.char.data.schema, coin: VTT.state.char.data.coinMig };
    r.latest = window.VTT.Schema ? { g: VTT.Schema.latest('gurps'), l: VTT.Schema.latest('layout'), p: VTT.Schema.latest('party') } : null;
    return r;
  }, SAMPLES);
  out.errs = errs;
  // персонаж АвПП, расчет при загруженной системе GURPS: перенос ждет, пройденным не помечается
  if (url === URL_NEW) {
    out.wrong = await p.evaluate(async () => {
      await VTT.go('char', { charId: 'sch-g', tab: 'sheet' });
      await new Promise(q => setTimeout(q, 900));
      const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], money: 50, moneyStart: 100 };
      GURPS4.calc(d);
      const mid = { schema: d.schema, money: d.money };
      await VTT.go('char', { charId: 'sch-part', tab: 'sheet' });
      await new Promise(q => setTimeout(q, 900));
      GURPS4.calc(d);
      return { mid, schema: d.schema, money: d.money };
    });
    out.party = await p.evaluate(async () => {
      const P = VTT.Party,
        x = P && P.of ? P.of('sch-camp') : null;
      return x ? { schema: x.schema, n: x.nameMig, c: x.coinMig } : null;
    });
  }
  await p.context().close();
  return out;
};
(async () => {
  const b = await chromium.launch(),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const N = await run(b, URL_NEW),
    L = N.latest || {};
  ok('номера схем: данные GURPS 6 шагов, макет 3, партия 2', L.g === 6 && L.l === 3 && L.p === 2, JSON.stringify(L));
  ok(
    'файл без номера и флагов: деньги 87,5 → 8,75, старт 100 → 10, название заменено, вес из библиотеки',
    N.bare.a.money === 8.75 && N.bare.a.start === 10 && N.bare.a.names[2] === 'Кремень и трут' && N.bare.a.wts[3] !== '0',
    JSON.stringify(N.bare.a)
  );
  ok('после переноса у данных номер 6, у макета 3', N.bare.a.schema === 6 && N.bare.a.lay === 3, `${N.bare.a.schema} ${N.bare.a.lay}`);
  ok('повторный расчет ничего не меняет', N.bare.again && N.part.again && N.full.again);
  ok(
    'часть флагов: деньги и названия не трогаются, остальное переносится (вес)',
    N.part.a.money === 87.5 && N.part.a.names[2] === 'Трутница' && N.part.a.wts[3] !== '0' && N.part.a.schema === 6,
    JSON.stringify(N.part.a)
  );
  ok(
    'все флаги: ничего не меняется, номер ставится',
    N.full.a.money === 87.5 && N.full.a.names[2] === 'Трутница' && N.full.a.wts[3] === '0' && N.full.a.schema === 6,
    JSON.stringify(N.full.a)
  );
  ok(
    'запись и чтение: номер в файле, деньги второй раз не делятся, прежний флаг для версий до 0.051 стоит',
    N.reload.money === 8.75 && N.reload.schema === 6 && N.reload.coin === 1,
    JSON.stringify(N.reload)
  );
  ok('персонаж GURPS: деньги не делятся, перенос ждет шага сеттинга', N.g.a.money === 87.5 && N.g.a.schema < 6, JSON.stringify(N.g.a));
  ok(
    'данные АвПП при загруженной системе GURPS пройденными не помечаются; с системой АвПП — переносятся',
    N.wrong.mid.schema < 6 && N.wrong.mid.money === 50 && N.wrong.schema === 6 && N.wrong.money === 5,
    JSON.stringify(N.wrong)
  );
  ok('общий инвентарь партии: номер 2', N.party && N.party.schema === 2, JSON.stringify(N.party));
  ok('без ошибок страницы', !N.errs.length, N.errs.join(' | '));
  if (URL_OLD) {
    const O = await run(b, URL_OLD);
    for (const k of ['bare', 'part', 'full', 'g']) {
      const strip = x => JSON.stringify({ ...x.a, schema: 0, lay: 0 });
      ok(
        `сверка с прежней версией: образец «${k}» дает те же данные и те же страницы макета`,
        strip(N[k]) === strip(O[k]),
        strip(N[k]) + ' / ' + strip(O[k])
      );
    }
  }
  const good = res.filter(Boolean).length;
  console.log(`sch1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
