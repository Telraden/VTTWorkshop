// «Камень возвращения» АвПП весит 0,5 кг (решение автора 14.12.2026): в данных и у прежних персонажей, если вес не правили
// вручную (GURPS4.migrateWeights при расчете листа); нагрузка считает его. С версии 2 — еще 23 вещи с весом 0 (нитки, тотемы,
// кольца, подвески, перчатки, пыль, субстанция), и у персонажей, уже проверенных версией 1. Запуск (сервер на 8765): node tools/tests/au5wt.js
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
      v2: (() => {
        const N = [
          'Coarse Thread',
          'Earth Totem',
          'Tigerseye Band',
          'Malachite Pendant',
          "Hillman's Leather Gloves",
          'Strange Dust',
          'Lesser Magic Essence',
        ];
        const lw = N.map(n => (L.equipment.find(x => x.en === n) || {}).weight);
        const d = GURPS4.blank(S);
        d.wtMig = 1; // проверен прежней версией
        d.equip = N.map((n, i) => ({ id: 'y' + i, name: n, en: n, weight: i === 2 ? '0.02 kg' : i % 2 ? '0' : '', qty: 1 }));
        C(d);
        return { lw, got: d.equip.map(e => e.weight), mig: d.wtMig };
      })(),
    };
  });
  ok(/^0\.5 kg$/.test(r.lib || ''), 'в библиотеке АвПП: 0.5 kg (' + r.lib + ')');
  ok(r.old === '0.5 kg' && r.mig === 2, 'прежний персонаж (вес пустой): стал 0.5 kg');
  ok(r.hand === '0.2 kg', 'вес, исправленный вручную, остался (' + r.hand + ')');
  ok(
    r.v2.lw.every(w => /^0\.(05|1|5) kg$/.test(w || '')),
    'версия 2: вес в библиотеке ' + r.v2.lw.join(', ')
  );
  ok(
    r.v2.mig === 2 && r.v2.got.every((w, i) => (i === 2 ? w === '0.02 kg' : w === r.v2.lw[i])),
    'версия 2: у персонажа после версии 1 вес из библиотеки, ручной (0.02 kg) остался: ' + r.v2.got.join(', ')
  );
  ok(r.load[1] > r.load[0], 'нагрузка считает камень: ' + JSON.stringify(r.load) + ' фнт.');
  await b.close();
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
