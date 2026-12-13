// Путешествие партии по карте: состав, маршрут щелчками, движение со временем, «Стоп», дневной переход, привал.
// Запуск (нужен сервер на 8765): node tools/tests/tv1.js
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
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
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(() => api.charSave({ id: 'tv-a', name: 'Странник', system: 'fom2', data: {} }));
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddp]');
    await p.waitForTimeout(500);
    ok('у токена партии есть блок «Путешествие»', await p.$('.tv'));
    await p.evaluate(() => (document.querySelector('.tv').open = true));
    await p.waitForTimeout(600);
    // состав: персонаж в партию
    await p.selectOption('[data-tvadd]', 'tv-a');
    await p.click('[data-tv="add"]');
    await p.waitForTimeout(400);
    ok('персонаж добавлен в партию', /Странник/.test(await p.textContent('.tv-m')));
    // масштаб и скорость (у системы без правил путешествия — задает ведущий)
    await p.fill('[data-tvf="mi"]', '6');
    await p.locator('[data-tvf="mi"]').dispatchEvent('change');
    await p.fill('[data-tvf="mph"]', '3');
    await p.locator('[data-tvf="mph"]').dispatchEvent('change');
    await p.waitForTimeout(300);
    // маршрут: три щелчка по карте
    await p.click('[data-tv="route"]');
    const cv = await p.$('.tb-cv'),
      r = await cv.boundingBox();
    const pts = [
      [0.45, 0.4],
      [0.6, 0.45],
      [0.7, 0.6],
    ];
    for (const [u, v] of pts) {
      await p.mouse.click(r.x + r.width * u, r.y + r.height * v);
      await p.waitForTimeout(150);
    }
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    const route = await p.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.party).tv.route.length);
    ok('маршрут из трех точек', route === 3, String(route));
    ok(
      'длина и время пути посчитаны',
      /Осталось .* миль · в движении .* ч · ночевок: \d+ · прибытие: день \d+/.test(await p.textContent('.tv')),
      (await p.textContent('.tv')).match(/Осталось[^.]*/)?.[0]
    );
    // в путь: 8 часов игры в секунду
    await p.selectOption('[data-tvf="rate"]', '8');
    const x0 = await p.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.party).x);
    await p.click('[data-tv="go"]');
    await p.waitForTimeout(500);
    await p.click('[data-tv="stop"]');
    await p.waitForTimeout(300);
    const s1 = await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(t => t.party);
      return { x: t.x, on: t.tv.on, dayH: t.tv.dayH };
    });
    ok('токен идет по маршруту, время течет', s1.x !== x0 && s1.dayH > 0, JSON.stringify(s1));
    ok('«Стоп» останавливает время', !s1.on);
    await p.waitForTimeout(500);
    ok('после «Стоп» токен стоит', (await p.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.party).x)) === s1.x);
    // дневной переход: 1 час в день — быстро упирается в привал
    await p.fill('[data-tvf="day"]', '1');
    await p.locator('[data-tvf="day"]').dispatchEvent('change');
    await p.click('[data-tv="go"]');
    await p.waitForTimeout(1200);
    const s2 = await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(t => t.party);
      return { on: t.tv.on, dayH: t.tv.dayH };
    });
    ok('в конце дневного перехода — привал', !s2.on && s2.dayH >= 1, JSON.stringify(s2) + ' ' + (await p.textContent('#toast')));
    await p.click('[data-tv="camp"]');
    await p.waitForTimeout(400);
    ok('«Привал до утра» обнуляет дневной переход', (await p.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.party).tv.dayH)) === 0);
    // ---------- кампания D&D: темпы из SRD 5.2.1 и календарь кампании ----------
    await p.click('#goHome');
    await p.evaluate(() => VTT.go('lore'));
    await p.waitForTimeout(800);
    await p.click('[data-lnb="campaign"]');
    await p.waitForTimeout(600);
    const camp = await p.evaluate(() => {
      const b = VTT.Lore.books().find(x => x.kind === 'campaign');
      VTT.Lore.book(b.id).sys = 'dnd2024';
      VTT.Lore.save();
      return b.id;
    });
    await p.evaluate(id => api.kvSet('cal:' + id, { y: 1490, m: 0, d: 1, h: 8, log: [] }), camp);
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    // сцена кампании: свой токен партии, масштаб и маршрут
    await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('scenes'));
    await p.waitForTimeout(300);
    await p.selectOption('[data-tcamp]', camp);
    await p.waitForTimeout(800);
    if (!(await p.isVisible('[data-taddp]'))) await p.click('[data-tui="left"]');
    await p.click('[data-taddp]');
    await p.waitForTimeout(600);
    await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('token'));
    await p.waitForTimeout(300);
    await p.evaluate(() => (document.querySelector('.tv').open = true));
    await p.fill('[data-tvf="mi"]', '6');
    await p.locator('[data-tvf="mi"]').dispatchEvent('change');
    await p.click('[data-tv="route"]');
    const r2 = await (await p.$('.tb-cv')).boundingBox();
    await p.mouse.click(r2.x + r2.width * 0.8, r2.y + r2.height * 0.5);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await p.selectOption('[data-tvf="rate"]', '8');
    const paces = await p.$$eval('[data-tvf="pace"] option', o => o.map(x => x.textContent)).catch(() => []);
    ok(
      'D&D: темпы из SRD (4, 3, 2 мили в час)',
      paces.join('|') === 'Быстрый — 4 миль/ч|Обычный — 3 миль/ч|Медленный — 2 миль/ч',
      paces.join('|')
    );
    await p.click('[data-tv="go"]');
    await p.waitForTimeout(700);
    await p.click('[data-tv="stop"]');
    await p.waitForTimeout(600);
    const cal = await p.evaluate(id => api.kvGet('cal:' + id, null), camp);
    ok('время в пути сдвигает календарь кампании', cal && cal.h > 8, JSON.stringify(cal && { d: cal.d, h: cal.h }));
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: 'tools/tests/tv1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
