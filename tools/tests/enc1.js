// Бюджет встречи на экране ведущего (D&D по SRD 5.2.1, PF2e по GM Core) и правила путешествия D&D:
// дневная норма темпа, предельный темп по местности, хорошая дорога; очень трудная местность PF2e.
// Запуск (нужен сервер на 8765): node tools/tests/enc1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  try {
    // расчеты напрямую
    const r = await p.evaluate(async () => {
      const { ENC, judge } = await import('./encounter-rules.js');
      const { TRAVEL } = await import('./travel-rules.js');
      const D = ENC.dnd2024,
        P = ENC.pf2e;
      const fast = TRAVEL.dnd2024.paces.find(x => x.id === 'fast'),
        slow = TRAVEL.dnd2024.paces.find(x => x.id === 'slow');
      return {
        d1: judge(D, [1, 1, 1, 1], 1, [{ n: 1, v: '1' }]),
        d2: judge(D, [3, 3, 3, 3, 3], 3, [
          { n: 2, v: '2' },
          { n: 9, v: '1/8' },
        ]),
        d3: judge(D, [15, 15, 15, 15, 15, 15], 15, [
          { n: 2, v: '17' },
          { n: 2, v: '9' },
        ]),
        p1: judge(P, [5, 5, 5, 5], 5, [{ n: 1, v: '7' }]),
        p2: judge(P, [5, 5, 5, 5, 5], 5, [{ n: 3, v: '5' }]),
        p3: judge(P, [5, 5, 5], 5, [{ n: 1, v: '10' }]),
        fastH: fast.day / fast.mph,
        slowH: slow.day / slow.mph,
        from: TRAVEL.dnd2024.extraFrom(slow),
        r2: TRAVEL.pf2e.rough2,
        gm: [
          TRAVEL.gurps4.mulOf({ gterr: 'vbad' }),
          TRAVEL.gurps4.mulOf({ gterr: 'vbad', groad: 'road' }),
          TRAVEL.gurps4.mulOf({ gterr: 'good', gwx: 'rain' }),
          TRAVEL.gurps4.mulOf({ groad: 'dirt', gwx: 'rain' }),
          TRAVEL.gurps4.mulOf({ groad: 'best', ghike: true }),
        ],
        gmph: TRAVEL.gurps4.toMph(5),
      };
    });
    ok(
      'D&D: четверо 1-го уровня, один CR 1 — 200 опыта, низкая',
      r.d1.total === 200 && r.d1.at === 0 && r.d1.B[0] === 200,
      JSON.stringify(r.d1)
    );
    ok(
      'D&D: пример SRD — 2 друида и 9 стиражей на пятерых 3-го — 1125, умеренная',
      r.d2.total === 1125 && r.d2.at === 1 && r.d2.B[1] === 1125
    );
    ok(
      'D&D: пример SRD — 2 взрослых красных дракона и 2 огненных великана на шестерых 15-го — 46000, высокая',
      r.d3.total === 46000 && r.d3.at === 2 && r.d3.B[2] === 46800
    );
    ok('PF2e: четверо 5-го, противник 7-го — 80, умеренная', r.p1.total === 80 && r.p1.at === 2);
    ok(
      'PF2e: пятеро — бюджеты с поправкой (низкая 80, тяжелая 150); 120 — тяжелая',
      r.p2.B[1] === 80 && r.p2.B[3] === 150 && r.p2.total === 120 && r.p2.at === 3
    );
    ok('PF2e: противник выше уровня партии + 4 — вне таблицы', r.p3.off === 1 && r.p3.total === 0);
    ok('D&D: быстрый темп — 7,5 ч в день (30 миль), медленный — 9 ч (18 миль)', r.fastH === 7.5 && r.slowH === 9);
    ok('D&D: лишние часы медленного темпа считаются после 9 ч', r.from === 9);
    ok('PF2e: очень трудная местность — треть пути', Math.abs(r.r2 - 1 / 3) < 1e-9);
    // GURPS, Basic Set с. B351: 10 × Move миль в день, местность, дороги, дождь, Hiking +20%
    ok('GURPS: Move 5 — 50 миль за день (8 ч хода)', r.gmph * 8 === 50);
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    ok(
      'GURPS: горы ×0,2; дорога в горах ×1; дождь на хорошей местности ×0,625; грунтовка в дождь ×0,2; лучшая дорога и Hiking ×1,5',
      near(r.gm[0], 0.2) && near(r.gm[1], 1) && near(r.gm[2], 0.625) && near(r.gm[3], 0.2) && near(r.gm[4], 1.5),
      JSON.stringify(r.gm)
    );

    // карточка на экране ведущего
    await p.keyboard.press('Control+g');
    await p.waitForTimeout(600);
    ok('экран ведущего открылся', await p.$('#gmscreen'));
    await p.selectOption('[data-gs="add"]', 'enc');
    await p.waitForTimeout(600);
    const card = '#gmscreen [data-cid]:last-child';
    ok('карточка «Бюджет встречи» добавлена', /Бюджет встречи/.test(await p.textContent(card)));
    await p.fill(`${card} [data-gc="lv"]`, '1, 1, 1, 1');
    await p.dispatchEvent(`${card} [data-gc="lv"]`, 'change');
    await p.waitForTimeout(600);
    let t = await p.textContent(card);
    ok('D&D в карточке: 200 опыта — низкая', /Опыт: 200/.test(t) && /Низкая или легче/.test(t), t.slice(0, 300));
    await p.click(`${card} [data-gk="fadd"]`);
    await p.waitForTimeout(500);
    await p.selectOption(`${card} [data-gc="fv"][data-i="1"]`, '2');
    await p.waitForTimeout(600);
    t = await p.textContent(card);
    ok('второй противник CR 2 — 650 опыта, выше высокой (400)', /Опыт: 650/.test(t) && /выше порога/.test(t), t.slice(0, 400));
    await p.selectOption(`${card} [data-gc="sys"]`, 'pf2e');
    await p.waitForTimeout(600);
    await p.fill(`${card} [data-gc="lv"]`, '3, 3, 3, 3');
    await p.dispatchEvent(`${card} [data-gc="lv"]`, 'change');
    await p.waitForTimeout(600);
    t = await p.textContent(card);
    ok('PF2e в карточке: противник уровня партии — 40, пустяковая', /Опыт: 40/.test(t) && /Пустяковая/.test(t), t.slice(0, 400));
    ok('в карточке указан источник', /GM Core/.test(t));
    await p.keyboard.press('Escape');
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('ошибок страницы нет', !errs.length, errs.join('; '));
  const bad = res.filter(x => !x.ok).length;
  console.log(bad ? `ЕСТЬ ОШИБКИ: ${bad} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
