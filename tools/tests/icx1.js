// Значки предметов 0.039i: исправленные по обходу всех систем (кольчуга и ринг-мейл — не кольцо, чешуйчатая броня — не весы, часы — не перчатки,
// дубинка Sap, ножны, слуховой аппарат и др.) и общая проверка: у предметов всех систем есть цветной рисунок.
// Запуск (нужен сервер на 8765): node tools/tests/icx1.js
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
  await p.waitForTimeout(2500);
  const want = [
    ['dnd2024', 'Ring Mail', /body-ringmail/],
    ['dnd2024', 'Chain Mail', /body-mail/],
    ['pf2e', 'Elven Chain (High-Grade)', /body-mail/],
    ['dnd2024', 'Adamantine Armor', /body-plate/],
    ['gurps4', 'Scale Armor', /body-scale/],
    ['gurps4', 'Scale Leggings', /legs-scale/],
    ['gurps4', 'Wristwatch', /watch-wrist/],
    ['gurps4', 'SAW, 5.56mm', /lmg-light/],
    ['gurps4', 'Sap', /baton/],
    ['gurps4', 'Plate Arms', /bracers-steel/],
    ['dnd2024', 'Arrow-Catching Shield', /shield-round/],
    ['pf2e', "Explorer's Yurt", /tent/],
    ['pf2e', 'Matchstick', /matches/],
    ['pf2e', 'Taper of Sanctification', /candle/],
    ['pf2e', 'Hearing Aid', /headphones/],
    ['pf2e', 'Wheelchair', /camp-chair/],
    ['dnd2024', 'Goggles of Night', /nvg/],
    ['dnd2024', 'Barrel', /chest/],
    ['dnd2024', 'Ink', /bottle/],
    ['gurps4', 'Plate Legs', /legs/],
    ['gurps4', 'Rapier', /blade-rapier/],
    ['gurps4', 'Longbow', /bow-long/],
  ];
  const R = await p.evaluate(async want => {
    const G = VTT.GURPS4 || G$.GURPS4,
      out = [],
      cache = {};
    for (const [sys, name] of want) {
      if (!cache[sys]) {
        const S = await Sys.get(sys),
          E = Sys.eng(S);
        if (E && E.lib) await E.lib(S);
        cache[sys] = { S, E, L: [...(S.lib.equipment || []), ...(S.lib.magic || []), ...(S.lib.items || []), ...(S.lib.gear || [])] };
      }
      const { S, E, L } = cache[sys],
        x = L.find(i => i.name === name);
      if (!x) {
        out.push([sys, name, 'нет в библиотеке']);
        continue;
      }
      const ru = (E && (E.ruName ? E.ruName(S, 'e', x) : '')) || x.ru || '';
      const h = E && E.iconOf && /gurps|avpp/.test(sys) ? E.iconOf(S, 'e', x) : G.artOf(x, ru);
      out.push([sys, name, (/assets\/items\/([\w-]+)\.webp/.exec(h) || [])[1] || '']);
    }
    return out;
  }, want);
  R.forEach(([sys, name, pic], i) => ok(`[${sys}] ${name} → ${pic || '—'}`, want[i][2].test(pic)));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`icx1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
