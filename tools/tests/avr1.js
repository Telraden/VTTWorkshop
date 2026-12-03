// Ресурсы классов АвПП копятся сами (avpp-res.js): Ярость воина, Концентрация охотника, Кураж разбойника, Осколки души чернокнижника; сгорание после боя.
// Запуск (нужен сервер на 8765): node tools/tests/avr1.js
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
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  // четыре персонажа АвПП и статист
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const S = await VTT.Sys.get('avpp');
    await VTT.GURPS4.lib(S);
    const mk = (id, name, res, extra = {}) => {
      const data = {
        total: 150,
        tl: 3,
        attrs: {},
        traits: [
          {
            id: 't',
            name: `Запас сил (${res})`,
            en: `Energy Reserve (${res})`,
            levels: 5,
            base_points: 3,
            can_level: true,
            points_per_level: 3,
            tags: ['Advantage'],
          },
        ],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
        res: [],
        ...extra,
      };
      VTT.GURPS4.calc(data);
      for (const r of data.res) r.v = 0;
      return { id, name, system: 'avpp', data };
    };
    const C = [
      mk('ar-w', 'Воин', 'Rage'),
      mk('ar-h', 'Охотник', 'Focus'),
      mk('ar-r', 'Разбойник', 'Pluck'),
      mk('ar-k', 'Чернокнижник', 'Soul shards'),
    ];
    // имена запасов по-русски: приложение строит их из черты; приводим к тем, что в правилах
    const ru = { 'ar-w': 'Ярость', 'ar-h': 'Концентрация', 'ar-r': 'Кураж', 'ar-k': 'Осколки души' };
    for (const c of C) {
      c.data.traits[0].name = `Запас сил (${ru[c.id]})`;
      VTT.GURPS4.calc(c.data);
      for (const r of c.data.res) r.v = 0;
      await api.charSave(c);
      TS.chars[c.id] = c;
      TS.sc.tokens.push({
        id: 'tk-' + c.id,
        name: c.name,
        charId: c.id,
        x: 100 + TS.sc.tokens.length * 80,
        y: 100,
        size: 1,
        color: '#4da3ff',
      });
    }
    TS.sc.tokens.push({ id: 'tk-foe', name: 'Бандит', x: 500, y: 300, size: 1, color: '#e0453f', hp: { v: 10, max: 10 }, tags: ['Враг'] });
    TS.sc.tokens.push({ id: 'tk-zom', name: 'Зомби', x: 600, y: 300, size: 1, color: '#7a8', hp: { v: 10, max: 10 }, tags: ['нежить'] });
    TS.sc.combat = { round: 1, list: [] };
  });
  const val = (id, name) =>
    p.evaluate(
      async ([id, name]) => {
        const { TS } = await import('./table-state.js');
        return ((TS.chars[id].data.res || []).find(r => r.name === name) || {}).v;
      },
      [id, name]
    );
  const tok = id => p.evaluate(id => 'tk-' + id, id);
  const bus = (ev, d) =>
    p.evaluate(
      async ([ev, d]) => {
        const { bus } = await import('./reg.js');
        const { TS } = await import('./table-state.js');
        const get = k => TS.sc.tokens.find(t => t.id === k);
        const o = { ...d };
        for (const k of ['att', 'tgt']) if (typeof o[k] === 'string') o[k] = get(o[k]);
        bus.emit(ev, o);
      },
      [ev, d]
    );
  const names = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return Object.values(TS.chars)
      .filter(c => /^ar-/.test(c.id))
      .map(c => c.id + ':' + c.data.res.map(r => r.name).join('/'))
      .join(' | ');
  });
  ok('запасы классов созданы по чертам', /ar-w:Ярость/.test(names) && /ar-k:Осколки души/.test(names), names);
  // воин: Ярость
  await bus('attackRoll', { att: 'tk-ar-w', tgt: 'tk-foe', hit: true });
  await bus('attackRoll', { att: 'tk-ar-w', tgt: 'tk-foe', hit: false });
  ok('Ярость: +1 за раунд, сколько бы ударов ни было', (await val('ar-w', 'Ярость')) === 1, String(await val('ar-w', 'Ярость')));
  await bus('attackRoll', { att: 'tk-foe', tgt: 'tk-ar-w', hit: false });
  ok('по воину били в том же раунде: еще очко не дается', (await val('ar-w', 'Ярость')) === 1);
  await p.evaluate(async () => {
    (await import('./table-state.js')).TS.sc.combat.round = 2;
  });
  await bus('attackRoll', { att: 'tk-foe', tgt: 'tk-ar-w', hit: false });
  ok('новый раунд: по воину били — +1', (await val('ar-w', 'Ярость')) === 2, String(await val('ar-w', 'Ярость')));
  // охотник
  await p.evaluate(async () => {
    (await import('./table-state.js')).TS.sc.tokens.find(t => t.id === 'tk-ar-h').man = 'aim';
  });
  await bus('turnEnd', { tid: 'tk-ar-h' });
  await p.evaluate(async () => {
    (await import('./table-state.js')).TS.sc.tokens.find(t => t.id === 'tk-ar-h').man = 'attack';
  });
  await bus('turnEnd', { tid: 'tk-ar-h' });
  ok(
    'Концентрация: +1 за «Прицеливание», за «Атаку» нет',
    (await val('ar-h', 'Концентрация')) === 1,
    String(await val('ar-h', 'Концентрация'))
  );
  // разбойник
  await bus('attackLanded', { att: 'tk-ar-r', tgt: 'tk-foe', dmg: 4 });
  await bus('attackLanded', { att: 'tk-ar-r', tgt: 'tk-foe', dmg: 3 });
  ok('Кураж: +1 за каждую атаку, прошедшую защиту', (await val('ar-r', 'Кураж')) === 2, String(await val('ar-r', 'Кураж')));
  // чернокнижник: враг умер от его заклинания
  await p.evaluate(async () => {
    const util = await import('./util.js');
    util.Dice.cur = { spec: { spell: 1, cid: 'ar-k', title: 'Огненный шар' } };
    document.dispatchEvent(new CustomEvent('vtt-roll', { detail: { title: 'Огненный шар', total: 9, vis: 'open', who: 'Чернокнижник' } }));
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    Conds.add(
      'gurps4',
      TS.sc.tokens.find(t => t.id === 'tk-foe'),
      'dead'
    );
  });
  await W(200);
  ok(
    'Осколки души: +1, когда враг умер от заклинания',
    (await val('ar-k', 'Осколки души')) === 1,
    String(await val('ar-k', 'Осколки души'))
  );
  await p.evaluate(async () => {
    const util = await import('./util.js');
    util.Dice.cur = { spec: { spell: 1, cid: 'ar-k', title: 'Огненный шар' } };
    document.dispatchEvent(new CustomEvent('vtt-roll', { detail: { title: 'Огненный шар', total: 9, vis: 'open', who: 'Чернокнижник' } }));
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    Conds.add(
      'gurps4',
      TS.sc.tokens.find(t => t.id === 'tk-zom'),
      'dead'
    );
  });
  await W(200);
  ok('нежить души не дает', (await val('ar-k', 'Осколки души')) === 1, String(await val('ar-k', 'Осколки души')));
  // конец боя
  await bus('combatEnd', {});
  ok(
    'конец боя: Ярость, Концентрация и Кураж сгорают',
    (await val('ar-w', 'Ярость')) === 0 && (await val('ar-h', 'Концентрация')) === 0 && (await val('ar-r', 'Кураж')) === 0
  );
  ok('Осколки души после боя остаются', (await val('ar-k', 'Осколки души')) === 1);
  // настройка выключает накопление
  await p.evaluate(() => VTT.Qol && VTT.Qol.set && VTT.Qol.set('avRes', false));
  await bus('attackLanded', { att: 'tk-ar-r', tgt: 'tk-foe', dmg: 4 });
  const off = await val('ar-r', 'Кураж');
  await p.evaluate(() => VTT.Qol && VTT.Qol.set && VTT.Qol.set('avRes', true));
  ok('настройка «Копить ресурсы класса сами» выключает накопление', off === 0, String(off));
  // предел запаса
  for (let i = 0; i < 9; i++) await bus('attackLanded', { att: 'tk-ar-r', tgt: 'tk-foe', dmg: 4 });
  ok('выше размера запаса (5) не растет', (await val('ar-r', 'Кураж')) === 5, String(await val('ar-r', 'Кураж')));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`avr1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
