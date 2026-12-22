// АвПП: миграция устаревших русских названий предметов у сохраненных персонажей (0.042d) и свежие данные рецептов в «Ремесле»;
// деньги ÷10 у прежних персонажей (0.042g).
// Запуск (нужен сервер на 8765): node tools/tests/mig1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1800);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  const r = await p.evaluate(() => {
    const S = state.sys,
      d = state.char.data;
    d.equip = [
      { id: 'av-5', name: 'Домашний вишневый пирог', qty: 1 },
      { id: 'x1', name: 'Трутница', qty: 1 },
      { id: 'av-82', name: 'Слабое лечебное зелье', qty: 1 },
      { id: 'av-81', name: 'Слабое лечебное зелье', qty: 1 },
      { id: 'x2', name: 'Слабое лечебное зелье', qty: 1 },
      { id: 'x3', name: 'Толстая кожа', qty: 1 },
      { id: 'av-143', name: 'Толстая кожа', qty: 1 },
      { id: 'x4', name: 'Рунная ткань', qty: 2, gcs: { x: 1 } },
      { id: 'x5', name: 'Рунная ткань', qty: 2 },
      { id: 'av-40', name: 'Нож для снятия шкур', qty: 1 },
    ];
    d.recipes = [
      {
        id: 'rr',
        item: 'av-66',
        name: 'Сумка из рунной ткани',
        prof: 'Портняжное дело',
        tier: 1,
        ings: [
          ['Рулон рунной ткани', 5],
          ['Рулон шерстяной ткани', 2],
        ],
      },
    ];
    delete d.nameMig;
    delete d.schema; // файл прежней версии: номера схемы нет, флаг переноса не стоит
    GURPS4.calc(d);
    const n = d.equip.map(e => e.name);
    const html = GURPS4.Craft ? '' : '';
    const stash = [{ name: 'Серый краситель' }, { name: 'Слабое лечебное зелье' }];
    GURPS4.renameList(S, stash);
    return { n, rec: d.recipes[0], flag: d.nameMig, stash: stash.map(x => x.name), html };
  });
  ok('по id: av-5 получил новое название', r.n[0] === 'Домашний пирог с вишней', r.n[0]);
  ok('без id, название однозначное: «Трутница» → «Кремень и трут»', r.n[1] === 'Кремень и трут', r.n[1]);
  ok('по id: av-82 «Слабое лечебное зелье» → «Простое лечебное зелье»', r.n[2] === 'Простое лечебное зелье', r.n[2]);
  ok('по id: av-81 «Слабое лечебное зелье» остался', r.n[3] === 'Слабое лечебное зелье', r.n[3]);
  ok(
    'без id «Слабое лечебное зелье» и «Толстая кожа» не тронуты',
    r.n[4] === 'Слабое лечебное зелье' && r.n[5] === 'Толстая кожа',
    r.n.slice(4, 6).join(',')
  );
  ok('по id: av-143 «Толстая кожа» → «Плотная кожа»', r.n[6] === 'Плотная кожа', r.n[6]);
  ok(
    'запись из файла (gcs) не меняется, обычная — меняется',
    r.n[7] === 'Рунная ткань' && r.n[8] === 'Руническая ткань',
    r.n.slice(7, 9).join(',')
  );
  ok('av-40 «Нож для снятия шкур» остался (имя теперь только у него)', r.n[9] === 'Нож для снятия шкур', r.n[9]);
  ok(
    'рецепт: название и ингредиенты переименованы, флаг миграции',
    r.rec.name === 'Сумка из рунической ткани' &&
      r.rec.ings[0][0] === 'Рулон рунической ткани' &&
      r.rec.ings[1][0] === 'Рулон шерсти' &&
      r.flag === 1,
    JSON.stringify(r.rec)
  );
  ok(
    'общий лут: однозначное имя заменено, «Слабое лечебное зелье» нет',
    r.stash[0] === 'Серая краска' && r.stash[1] === 'Слабое лечебное зелье',
    r.stash.join(',')
  );
  // деньги АвПП ÷10 (0.042g): прежний персонаж — кошелек и цены вещей делятся один раз; новый не трогается
  const c = await p.evaluate(() => {
    const S = state.sys,
      fresh = { money: state.char.data.money, flag: state.char.data.coinMig },
      d = {
        money: 87.5,
        moneyStart: 100,
        equip: [
          { id: 'av-1', name: 'x', value: 99, cur: 'с' },
          { id: 'zz', name: 'Свое', value: 12.34, cur: 'с' },
          { id: 'g', name: 'GCS', value: 50, gcs: { x: 1 } },
          { id: 'avg-19', name: 'Палаш', value: 999, cur: 'с', grade: { q: 'green', m: '' } },
        ],
      };
    GURPS4.calc(d);
    const lib = S.lib.equipment.find(e => e.id === 'av-1'),
      sw = S.lib.equipment.find(e => e.id === 'avg-19');
    const once = d.money;
    GURPS4.calc(d);
    return { fresh, d, lib: lib.value, once, green: Math.round(sw.value * 5 * 100) / 100 };
  });
  ok('новый персонаж АвПП помечен, деньги не делились', c.fresh.flag === 1 && c.fresh.money === 10, JSON.stringify(c.fresh));
  ok(
    'прежний персонаж: 87,5с → 8,75с, старт 100 → 10, один раз',
    c.d.money === 8.75 && c.d.moneyStart === 10 && c.once === 8.75 && c.d.coinMig === 1,
    JSON.stringify([c.d.money, c.d.moneyStart, c.once])
  );
  ok(
    'вещь библиотеки — нынешняя цена, своя ÷10, из файла GCS не тронута',
    c.d.equip[0].value === c.lib && c.d.equip[1].value === 1.23 && c.d.equip[2].value === 50,
    JSON.stringify(c.d.equip.map(e => e.value))
  );
  ok(
    'вещь с качеством — нынешняя цена с множителем (зеленый палаш ×5)',
    c.d.equip[3].value === c.green,
    c.d.equip[3].value + ' / ' + c.green
  );
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
