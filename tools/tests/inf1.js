// Навыки влияния GURPS (Basic Set, с. 359, 202): к броску Запугивания и других навыков влияния прибавляются личные модификаторы реакции
// персонажа: Внешность (с. 21), Харизма, Социальное клеймо, расовые черты АвПП («±N к реакции…»); ситуационные — по флажку;
// Неустрашимая цель — провал; групповое запугивание −1 за каждые 5 человек.
// Запуск (нужен сервер на 8765): node tools/tests/inf1.js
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
  // персонаж GURPS: Внешность (Красивый) +2, Социальное клеймо −2, Харизма 1 (+1), Репутация (ситуационная)
  const mk = async sys =>
    p.evaluate(async sys => {
      const S = await VTT.Sys.get(sys);
      const c = {
        id: 'inf-' + sys,
        name: 'Влиятельный',
        system: sys,
        data: {
          total: 150,
          tl: 3,
          attrs: {},
          origin: {},
          skills: [],
          spells: [],
          equip: [],
          conds: [],
          traits: [
            { id: 't1', name: 'Appearance', en: 'Appearance', base_points: 12, modifiers: [{ name: 'Handsome' }] },
            {
              id: 't2',
              name: 'Social Stigma (Minority Group)',
              en: 'Social Stigma (Minority Group)',
              base_points: -10,
              features: [{ type: 'reaction_bonus', situation: 'from others', amount: -2 }],
            },
            {
              id: 't3',
              name: 'Charisma',
              en: 'Charisma',
              levels: 1,
              can_level: true,
              base_points: 5,
              features: [
                { type: 'reaction_bonus', situation: 'from sapient being with whom you actively interact', amount: 1, per_level: true },
                { type: 'reaction_bonus', situation: 'to Influence rolls', amount: 1, per_level: true },
              ],
            },
            {
              id: 't4',
              name: 'Good Reputation',
              en: 'Good Reputation',
              levels: 1,
              features: [{ type: 'reaction_bonus', situation: 'from others aware of your reputation', amount: 1, per_level: true }],
            },
          ],
        },
      };
      await api.charSave(c);
      VTT.state.charId = c.id;
      VTT.state.char = c;
      VTT.state.sys = S;
      VTT.state.view = 'char';
      return true;
    }, sys);
  await mk('gurps4');
  const roll = (title, target, extra = {}) =>
    p.evaluate(
      async ([title, target, extra]) => {
        const { rollAny } = await import('./util.js');
        const out = { mods: [], toast: '' };
        const h = e => (out.d = e.detail);
        document.addEventListener('vtt-roll', h, { once: true });
        const r = rollAny({ kind: 'gurps', title, target, tags: ['skill', 'will'], cid: 'inf-gurps4', ...extra });
        out.r = r;
        await new Promise(x => setTimeout(x, 450));
        out.t = (document.querySelector('#toast') || {}).textContent || '';
        return out;
      },
      [title, target, extra]
    );
  const o = await roll('Intimidation', 12);
  const m = ((o.d || {}).mods || []).map(x => x.n + ' ' + x.v).join(' | ');
  ok(
    'Запугивание 12: Внешность Handsome +2, клеймо −2, Харизма +1 (без дубля «to Influence») → цель 13',
    o.d && o.d.target === 13,
    `${(o.d || {}).target} | ${m}`
  );
  ok(
    'в записи перечислены реакции: Харизма, Внешность, клеймо',
    /Харизма|Charisma/.test(m) && /Appearance|Внешность/.test(m) && /Stigma|клеймо/.test(m),
    m
  );
  ok(
    'ситуационная Репутация не применена и названа в пояснении',
    !/Reputation|Репутац/.test(m) && /Реакция не применена/.test((o.d || {}).detail || ''),
    (o.d || {}).detail
  );
  // не навык влияния: без изменений
  const o2 = await roll('Stealth', 12);
  ok(
    'другой навык (Скрытность) не меняется',
    o2.d && /против 12$/.test(o2.d.expr) && !(o2.d.mods || []).length,
    JSON.stringify(o2.d && o2.d.expr)
  );
  // русское название
  const o3 = await roll('Запугивание', 12);
  ok('русское название «Запугивание» тоже влияние', o3.d && o3.d.target === 13, JSON.stringify([o3.r, o3.t, o3.d && o3.d.target]));
  const o4 = await roll('Diplomacy', 10);
  ok('Дипломатия: те же модификаторы', o4.d && o4.d.target === 11, String(o4.d && o4.d.target));
  // флажок ситуационной реакции
  await p.evaluate(async () => {
    const c = VTT.state.char;
    const L = await import('./gurps-influence.js');
    const rl = L.Influence.reactionList(c.data).find(x => /Reputation/.test(x.src));
    c.data.infl = { on: { [rl.k]: true } };
    await api.charSave(c);
  });
  const o5 = await roll('Intimidation', 12);
  ok('включенная Репутация +1: цель 14', o5.d && o5.d.target === 14, String(o5.d && o5.d.target));
  // групповое запугивание: 11 человек → −3
  await p.evaluate(async () => ((await import('./gurps-influence.js')).Influence.State.group = 11));
  const o6 = await roll('Intimidation', 12);
  ok('группа из 11 человек: −3 (по −1 за пять или неполные пять)', o6.d && o6.d.target === 11, String(o6.d && o6.d.target));
  ok(
    'группа сбрасывается после броска',
    (await p.evaluate(async () => (await import('./gurps-influence.js')).Influence.State.group)) === 0
  );
  // неустрашимая цель
  await p.evaluate(async () => ((await import('./gurps-influence.js')).Influence.State.unfaz = true));
  const o7 = await roll('Intimidation', 12);
  ok('Неустрашимая цель: Запугивание не бросается (провал)', o7.r === null && !o7.d, o7.t);
  // окно «Модификаторы к броску»: раздел «Влияние и реакция»
  await p.evaluate(async () => {
    const B = (await import('./reg.js')).G$.Basket;
    await B.toggle();
  });
  await W(300);
  const sec = await p.$('#inflSec');
  ok('в окне «Модификаторы к броску» есть раздел «Влияние и реакция»', !!sec);
  if (sec) {
    await p.evaluate(() => (document.getElementById('inflSec').open = true));
    const n = await p.$$eval('#inflSec [data-infl="tg"]', x => x.length);
    ok('в разделе все реакции персонажа флажками (5: Внешность с добавкой)', n === 5, String(n));
  }
  // АвПП: расовая черта с текстом «−2 к реакции от не-…» и «+1 к реакции окружающих»
  await p.evaluate(async () => {
    const c = VTT.state.char;
    c.data.traits = [
      { id: 'a1', name: 'Привлекательная внешность', local_notes: '+1 к реакции окружающих', base_points: 4 },
      { id: 'a2', name: 'Социальная дискриминация (меньшинство)', local_notes: '−2 к реакции от не-дренеев', base_points: -10 },
      { id: 'a3', name: 'Упрямство', local_notes: '−1 к реакции окружающих, когда упрямится', base_points: -5 },
      { id: 'a4', name: 'Репутация −1 (жадные пройдохи)', local_notes: '−1 к реакции у всех, кто знает гоблинов', base_points: -5 },
    ];
    c.data.infl = {};
    await api.charSave(c);
    const { Influence } = await import('./gurps-influence.js');
    Influence.State.unfaz = false;
  });
  const o8 = await roll('Intimidation', 12);
  ok(
    'расовые черты АвПП: +1 окружающих, −2 от не-своих; ситуационные не применены → цель 11',
    o8.d && o8.d.target === 11,
    String(o8.d && o8.d.target)
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`inf1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
