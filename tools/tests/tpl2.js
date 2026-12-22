// Уровневые черты шаблона АвПП (Магичность, Запас сил, Дарованная сила): настоящие записи с уровнями, кнопки ±, слияние с добавленной из библиотеки
// и со старой плоской записью, нижний предел — уровень шаблона; заклинания энергии у мага. Запуск (нужен сервер на 8765): node tools/tests/tpl2.js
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
    const S = await VTT.Sys.get('avpp');
    S.lib = null;
    const lib = await GURPS4.lib(S);
    const mk = (race, cls) => {
      const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [], origin: { race, cls } };
      GURPS4.applyOrigin(S, d);
      return d;
    };
    const cost = d => GURPS4.traitCost;
    const out = {};
    // 1. маг: уровневая Магичность и Запас сил
    const d = mk('человек', 'маг');
    const mg = d.traits.find(t => t.en === 'Magery'),
      er = d.traits.find(t => t.en === 'Energy Reserve');
    out.mg = mg && {
      name: mg.name,
      ru: mg.ru,
      lv: GURPS4.lv(mg),
      lv0: mg.lv0,
      can: !!mg.can_level,
      pts: GURPS4.traitCost(mg),
      tpl: mg.tpl,
    };
    out.er = er && { name: er.name, ru: er.ru, lv: GURPS4.lv(er), pts: GURPS4.traitCost(er), tpl: er.tpl };
    GURPS4.calc(d);
    out.res0 = (d.res || []).filter(x => x.rsv).map(x => x.name + ':' + x.max);
    out.fp0 = GURPS4.calc(d).fp;
    // 2. повысить уровень шаблонной Магичности: 15 → 25
    mg.levels = 2;
    out.mg2 = GURPS4.traitCost(mg);
    mg.levels = 1;
    // 3. добавление из библиотеки: Magery и Energy Reserve сливаются, второй записи нет
    const n0 = d.traits.length;
    GURPS4.take(S, { data: d }, { type: 'trait', raw: lib.traits.find(t => t.name === 'Magery') });
    out.afterMg = { n: d.traits.length - n0, lv: GURPS4.lv(mg), count: d.traits.filter(t => /magery/i.test(t.en || t.name)).length };
    GURPS4.take(S, { data: d }, { type: 'trait', raw: lib.traits.find(t => t.name === 'Energy Reserve') });
    GURPS4.calc(d);
    out.afterEr = {
      n: d.traits.filter(t => t.en === 'Energy Reserve').length,
      lv: GURPS4.lv(er),
      res: (d.res || []).filter(x => x.rsv).map(x => x.name + ':' + x.max),
      fp: GURPS4.calc(d).fp,
    };
    out.magery = GURPS4.calc(d).magery;
    // 4. старая плоская запись + библиотечная → одна при открытии
    const old = {
      total: 150,
      tl: 3,
      attrs: {},
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      origin: { cls: 'маг' },
      traits: [
        { id: 'a', name: 'Магичность 1', base_points: 15, tpl: 'class', tags: ['Advantage', 'Класс: Маг'], local_notes: 'x' },
        { id: 'b', name: 'Magery', can_level: true, base_points: 5, points_per_level: 10, levels: 2, tags: ['Advantage'] },
        { id: 'c', name: 'Запас сил 1 (Мана)', base_points: 3, tpl: 'class', tags: ['Advantage', 'Класс: Маг'] },
      ],
    };
    GURPS4.calc(old);
    const m = old.traits.filter(t => /magery|магичн/i.test(t.en || t.name));
    out.old = {
      n: old.traits.length,
      mg: m.map(t => [t.id, GURPS4.lv(t), t.tpl]),
      er: old.traits.filter(t => t.en === 'Energy Reserve').length,
      res: (old.res || []).filter(x => x.rsv).map(x => x.name + ':' + x.max),
    };
    // 5. разные запасы не складываются (чернокнижник: Мана и Осколки души)
    const wl = mk('человек', 'чернокнижник');
    GURPS4.calc(wl);
    out.wl = (wl.res || []).filter(x => x.rsv).map(x => x.name + ':' + x.max);
    // 6. Магичность 0 у высшего эльфа
    const he = mk('высший-эльф', 'воин');
    const m0 = he.traits.find(t => t.en === 'Magery');
    out.he = m0 && { lv: GURPS4.lv(m0), pts: GURPS4.traitCost(m0), magery: GURPS4.calc(he).magery };
    // 7. заклинания энергии открыты магу, остальное Лечение — нет
    const cs = GURPS4.classSpells(S, d);
    const sp = n => lib.spells.find(s => s.name === n);
    out.sp = {
      lend: !!sp('Lend Energy') && cs.ok(sp('Lend Energy')),
      rec: !!sp('Recover Energy') && cs.ok(sp('Recover Energy')),
      minor: cs.ok(sp('Minor Healing')),
    };
    return out;
  });
  ok(
    'шаблонная Магичность — запись с уровнем: en Magery, уровень 1, 15 очков, шаблон',
    r.mg && r.mg.lv === 1 && r.mg.pts === 15 && r.mg.can && r.mg.tpl === 'class' && r.mg.lv0 === 1,
    JSON.stringify(r.mg)
  );
  ok('показывается как «Магичность»', r.mg && r.mg.ru === 'Магичность');
  ok(
    'Запас сил (Мана) — запись с уровнем 1, 3 очка',
    r.er && r.er.lv === 1 && r.er.pts === 3 && /Мана/.test(r.er.ru),
    JSON.stringify(r.er)
  );
  ok('запас Мана: 1, к ЕУ не прибавляется', r.res0.join() === 'Мана:1', r.res0.join() + ' ЕУ ' + r.fp0);
  ok('повышение уровня: Магичность 2 = 25 очков', r.mg2 === 25, String(r.mg2));
  ok(
    'добавленная из библиотеки Magery складывается с шаблонной: записей не прибавилось, уровень 2',
    r.afterMg.n === 0 && r.afterMg.lv === 2 && r.afterMg.count === 1,
    JSON.stringify(r.afterMg)
  );
  ok(
    'добавленный Energy Reserve складывается: одна запись, запас Мана 2, ЕУ те же',
    r.afterEr.n === 1 && r.afterEr.lv === 2 && r.afterEr.res.join() === 'Мана:2' && r.afterEr.fp === r.fp0,
    JSON.stringify(r.afterEr)
  );
  ok('магичность считается по сумме уровней (2)', r.magery === 2, String(r.magery));
  ok(
    'старая плоская запись и библиотечная: одна Magery уровня 3 с признаком шаблона',
    r.old.mg.length === 1 && r.old.mg[0][1] === 3 && r.old.mg[0][2] === 'class',
    JSON.stringify(r.old)
  );
  ok(
    'старый «Запас сил 1 (Мана)» стал уровневой записью, запас Мана:1',
    r.old.er === 1 && r.old.res.join() === 'Мана:1',
    JSON.stringify(r.old)
  );
  ok(
    'у чернокнижника запасы Мана и Осколки души — раздельные',
    r.wl.length === 2 && /Мана:1/.test(r.wl.join()) && /Осколки души:1/.test(r.wl.join()),
    r.wl.join()
  );
  ok(
    'Магичность 0 высшего эльфа: 5 очков, прибавки нет',
    r.he && r.he.lv === 0 && r.he.pts === 5 && r.he.magery === 0,
    JSON.stringify(r.he)
  );
  ok(
    'магу открыты Передача энергии и Восстановление энергии, прочее Лечение закрыто',
    r.sp.lend && r.sp.rec && !r.sp.minor,
    JSON.stringify(r.sp)
  );
  // лист: кнопки ± у шаблонной Магичности
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await p.waitForTimeout(2000);
  await p.click('[data-avrace="человек"]').catch(() => {});
  await p.waitForTimeout(400);
  await p.click('[data-wotab="class"]').catch(() => {});
  await p.click('[data-avcls="маг"]').catch(() => {});
  await p.waitForTimeout(600);
  await p.evaluate(async () => {
    delete VTT.state.char.wiz;
    await api.charSave(VTT.state.char);
  });
  await p.click('[data-tab="sheet"]');
  await p.waitForTimeout(1500);
  const tabs = await p.$$eval('[data-ptab]', x => x.map(y => y.dataset.ptab));
  let found = null;
  for (const t of tabs) {
    await p.click(`[data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    found = await p.evaluate(() => {
      const li = [...document.querySelectorAll('[data-grec^="t|"]')].find(
        x => /Магичность/.test(x.innerText) && x.querySelector('[data-gtl]')
      );
      return li ? li.dataset.grec : null;
    });
    if (found) break;
  }
  ok('в листе у шаблонной Магичности есть кнопки ±', !!found, String(found));
  if (found) {
    await p.click(`[data-grec="${found}"] [data-gtl$="|1"]`);
    await p.waitForTimeout(500);
    const lv = await p.evaluate(() => VTT.state.char.data.traits.find(t => t.en === 'Magery').levels);
    ok('«+» поднял уровень до 2', lv === 2, String(lv));
    await p.click(`[data-grec="${found}"] [data-gtl$="|-1"]`);
    await p.waitForTimeout(300);
    // на уровне шаблона «−» выключен: второе нажатие не должно пройти (без ожидания, пока кнопка включится)
    await p.click(`[data-grec="${found}"] [data-gtl$="|-1"]`, { force: true, timeout: 1500 }).catch(() => {});
    await p.waitForTimeout(300);
    const lv2 = await p.evaluate(() => VTT.state.char.data.traits.find(t => t.en === 'Magery').levels);
    ok('ниже уровня шаблона (1) не опускается', lv2 === 1, String(lv2));
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`tpl2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
