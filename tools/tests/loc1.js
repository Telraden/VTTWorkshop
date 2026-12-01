// Части тела и типы урона GURPS по Basic Set (с. 398–399): множители раны, СП черепа, глаз и жизненно важные органы
// только для колющего и пробивающего, ограничение раны конечности, поправка к броску от падения.
// Запуск (нужен сервер на 8765): node tools/tests/loc1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext()).newPage(),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1500);
  // [часть тела, тип, базовый урон, ожидаемая травма] при СП 0 и 20 ЕЖ
  const C = [
    ['torso', 'cut', 10, 15],
    ['torso', 'imp', 10, 20],
    ['torso', 'pi-', 10, 5],
    ['torso', 'pi', 10, 10],
    ['torso', 'pi+', 10, 15],
    ['torso', 'pi++', 10, 20],
    ['torso', 'cr', 10, 10],
    ['torso', 'burn', 10, 10],
    ['skull', 'cr', 10, 32],
    ['skull', 'cut', 10, 32],
    ['skull', 'tox', 10, 10],
    ['eye', 'imp', 10, 40],
    ['eye', 'pi', 10, 40],
    ['eye', 'cut', 10, 15],
    ['eye', 'cr', 10, 10],
    ['face', 'cor', 10, 15],
    ['face', 'cut', 10, 15],
    ['neck', 'cr', 10, 15],
    ['neck', 'cor', 10, 15],
    ['neck', 'cut', 10, 20],
    ['neck', 'imp', 10, 20],
    ['vitals', 'imp', 10, 30],
    ['vitals', 'pi', 10, 30],
    ['vitals', 'pi-', 10, 30],
    ['vitals', 'cut', 10, 15],
    ['vitals', 'cr', 10, 10],
    ['groin', 'cr', 10, 10],
    ['limb', 'imp', 6, 6],
    ['limb', 'pi++', 6, 6],
    ['limb', 'cut', 6, 9],
    ['limb', 'cut', 10, 11],
    ['ext', 'cut', 4, 6],
    ['ext', 'cut', 10, 7],
  ];
  const R = await p.evaluate(
    C =>
      C.map(([loc, type, dmg]) => {
        const w = GURPS4.injury({ dmg, type, dr: 0, loc, hp: 20 });
        return { inj: w.inj, loc: w.loc, kd: w.kd, crip: w.crip, note: w.note.join('; ') };
      }),
    C
  );
  C.forEach(([loc, type, dmg, want], i) =>
    ok(`${loc} ${type} ${dmg}: травма ${want}`, R[i].inj === want, `${R[i].inj} (${R[i].loc}) ${R[i].note}`)
  );
  ok('череп: поправка к броску от падения −10, яд — без нее', R[8].kd === -10 && R[10].kd === 0);
  ok('дробящий в жизненно важные органы — как в торс, без −5', R[25].kd === 0 && R[25].loc === 'torso');
  ok('конечность: рана больше ЕЖ/2 калечит, лишнее теряется', R[30].crip && R[30].inj === 11);
  ok('кисть или стопа: больше ЕЖ/3 калечит', R[32].crip && R[32].inj === 7);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nloc1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
