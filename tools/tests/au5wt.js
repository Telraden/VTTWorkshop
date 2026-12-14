// «Камень возвращения» АвПП весит 0,5 кг (решение автора 14.12.2026): в данных и у прежних персонажей, если вес не правили
// вручную (GURPS4.migrateWeights при расчете листа); нагрузка считает его. Запуск (сервер на 8765): node tools/tests/au5wt.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let fails = 0;
  const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));
  const p = await b.newPage();
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = await GURPS4.lib(S),
      lib = L.equipment.find(x => x.en === 'Hearthstone');
    const mk = w => {
      const d = GURPS4.blank(S);
      d.equip = [{ id: 'x1', name: 'Камень возвращения', en: 'Hearthstone', weight: w, qty: 1, worn: false }];
      return d;
    };
    const old = mk(''),
      hand = mk('0.2 kg'),
      bare = GURPS4.blank(S);
    GURPS4._S = S;
    const C = d => GURPS4.calc(d);
    const c0 = C(bare),
      c1 = C(old);
    C(hand);
    return {
      lib: lib && lib.weight,
      old: old.equip[0].weight,
      mig: old.wtMig,
      hand: hand.equip[0].weight,
      load: [c0 && c0.wt, c1 && c1.wt],
      keys: Object.keys(c1 || {}).filter(k => /carr|load|weight|enc/i.test(k)),
    };
  });
  ok(/^0\.5 kg$/.test(r.lib || ''), 'в библиотеке АвПП: 0.5 kg (' + r.lib + ')');
  ok(r.old === '0.5 kg' && r.mig === 1, 'прежний персонаж (вес пустой): стал 0.5 kg');
  ok(r.hand === '0.2 kg', 'вес, исправленный вручную, остался (' + r.hand + ')');
  ok(r.load[1] > r.load[0], 'нагрузка считает камень: ' + JSON.stringify(r.load) + ' фнт.');
  await b.close();
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
