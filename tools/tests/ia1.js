// Врожденная атака по Basic Set (с. 61): доли кубика (каждая ±1 к урону — ±0,3 кубика), атака на 1 единицу урона (0,25 кубика
// при любом уровне), цена округляется вверх; строка атаки в оружии: урон от уровня, тип, делитель брони, ближний бой с досягаемостью.
// Плюс цветные значки предметов во всех системах. Запуск: node tools/tests/ia1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      G = Sys.eng(S);
    await G.lib(S);
    const t = JSON.parse(JSON.stringify(S.lib.traits.find(x => x.name === 'Innate Attack (Impaling)'))),
      d = G.blank(S);
    d.traits = [t];
    t.levels = 2;
    const on = n => (t.mods.find(m => m.name === n || m.name.startsWith(n)).on = true),
      st = () => {
        const w = G.weapons(d).find(x => x.natural && /imp/.test(x.damage));
        return [G.traitCost(t), w ? w.damage : '', w ? w.reach || w.range : ''];
      },
      res = {};
    res.base = st();
    on('+1 к урону');
    res.plus1 = st();
    on('Armor Divisor (2)');
    res.ad2 = st();
    on('Melee Attack, Reach C,1');
    res.melee = st();
    t.mods.forEach(m => (m.on = false));
    on('−2 к урону');
    res.minus2 = st();
    t.mods.forEach(m => (m.on = false));
    t.levels = 3;
    on('1 единица урона');
    res.one = st();
    // крушащая 1к+2 = 1,6 кубика × 5 = 8 оч. (пример из книги)
    const c = JSON.parse(JSON.stringify(S.lib.traits.find(x => x.name === 'Innate Attack (Crush)')));
    c.levels = 1;
    c.mods.find(m => m.name === '+2 к урону (доли кубика)').on = true;
    res.crush = G.traitCost(c);
    res.kinds = S.lib.traits.filter(x => /^Innate Attack \(/.test(x.name) && x.mods.some(m => /доли кубика/.test(m.name))).length;
    // значки предметов: у всех предметов всех систем есть рисунок
    const G4 = G;
    res.art = {};
    for (const id of ['gurps4', 'avpp', 'dnd2024', 'pf2e']) {
      const X = await Sys.get(id),
        E = Sys.eng(X);
      if (E && E.lib) await E.lib(X);
      const L = [...(X.lib.equipment || []), ...(X.lib.magic || [])];
      res.art[id] = L.filter(x => {
        const h = x.icon ? 'own' : /gurps|avpp/.test(id) ? E.iconOf(X, 'e', x) : G4.artOf(x);
        return !(h === 'own' || /assets\/items\/|#i-u-music/.test(h));
      }).length;
    }
    // лук, арбалет и стрелы — не коробка патронов
    const bow = n =>
      G.iconOf(
        S,
        'e',
        S.lib.equipment.find(x => x.name === n)
      ).match(/items\/([\w-]+)/)[1];
    res.bows = [bow('Crossbow'), bow('Crossbow Bolt'), bow('Arrow'), bow('Longbow')];
    return res;
  });
  eq('2 уровня: 16 оч., 2к прон., дальний бой', r.base, [16, '2d imp', '10/100']);
  eq('+1 к урону: 2,3 кубика × 8 = 18,4 → 19 оч.', r.plus1, [19, '2d+1 imp', '10/100']);
  eq('делитель брони (2) +50%: 28 оч.', r.ad2, [28, '2d+1 (2) imp', '10/100']);
  eq('ближний бой C,1 −20%: 24 оч., досягаемость C,1', r.melee, [24, '2d+1 (2) imp', 'C,1']);
  eq('−2 к урону: 1,4 кубика × 8 = 11,2 → 12 оч.', r.minus2, [12, '2d-2 imp', '10/100']);
  eq('1 единица урона при уровне 3: 0,25 × 8 = 2 оч.', r.one, [2, '1 imp', '10/100']);
  eq('пример книги: дробящая 1к+2 — 8 оч.', r.crush, 8);
  eq('доли кубика у всех 11 видов атаки', r.kinds, 11);
  eq('предметы без рисунка: нет ни в одной системе', r.art, { gurps4: 0, avpp: 0, dnd2024: 0, pf2e: 0 });
  eq('арбалет, болт, стрела, лук — свои рисунки', r.bows, ['crossbow', 'bolts', 'arrows', 'bow-long']);
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : JSON.stringify(x.got) + ' ≠ ' + JSON.stringify(x.want));
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`ia1: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
