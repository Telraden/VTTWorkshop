// Стол на телефоне (390×844): карта на весь экран и вписана по высоте, левая панель не выше половины и убирается после добавления,
// панель токена — выдвижная снизу, страница не листается вбок; подписи токенов читаемого размера.
// Запуск (нужен сервер на 8765): node tools/tests/tbl2.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const OUT = __dirname + '/tbl2.png';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.setDefaultTimeout(5000);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(() => api.charSave({ id: 'mf', name: 'Фейт', system: 'fom2', data: {} }));
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    const cv = await p.$eval('.tb-cv', c => c.getBoundingClientRect().height);
    ok('полотно занимает почти весь экран по высоте', cv > 600, String(Math.round(cv)));
    const m = await p.evaluate(() => {
      const { view, sc } = VTT.Table._dbg(),
        c = document.querySelector('.tb-cv');
      return { mapH: sc.h * view.s, cvH: c.clientHeight };
    });
    ok('карта вписана по высоте, без пустой полосы внизу', m.mapH > m.cvH * 0.8, JSON.stringify(m));
    await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);
    const lh = await p.$eval('.tb-l', l => l.getBoundingClientRect().height),
      ch = await p.$eval('.tb-c', c => c.getBoundingClientRect().height);
    ok('левая панель закрывает не больше половины карты', lh <= ch * 0.55, `${Math.round(lh)} из ${Math.round(ch)}`);
    await p.click('[data-taddc="mf"]');
    await p.waitForTimeout(400);
    ok('после добавления левая панель убрана', await p.$eval('.tb-l', l => l.hidden));
    const vis = await p.evaluate(() => {
      const { view, sc } = VTT.Table._dbg(),
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        t = sc.tokens[0],
        x = r.left + view.x + (t.x + 35) * view.s,
        y = r.top + view.y + (t.y + 35) * view.s;
      return x > 0 && x < innerWidth && y > r.top && y < r.bottom;
    });
    ok('новый токен виден на экране', vis);
    // 0.037: на телефоне боковая панель (вкладки и панель токена) — выдвижная снизу поверх карты
    const rp = await p.$eval('.tb-side', r => {
      const b = r.getBoundingClientRect(),
        s = getComputedStyle(r);
      return { pos: s.position, h: Math.round(b.height), bottom: Math.round(b.bottom), vh: innerHeight };
    });
    ok(
      'панель токена — выдвижная снизу поверх карты',
      rp.pos === 'absolute' && rp.h <= rp.vh * 0.5 && Math.abs(rp.bottom - rp.vh) < 40,
      JSON.stringify(rp)
    );
    await p.click('[data-tui="right"]');
    await p.waitForTimeout(200);
    ok('кнопка справа вверху прячет панель токена', await p.$eval('.tb-r', r => getComputedStyle(r).display === 'none'));
    await p.click('[data-tui="right"]');
    ok('страница не листается вбок', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    // подпись токена: не мельче 11 px на экране даже на мелком масштабе
    await p.evaluate(() => {
      const d = VTT.Table._dbg(),
        ctx = document.querySelector('.tb-cv').getContext('2d'),
        orig = ctx.fillText;
      d.view.s = 0.3;
      window.__lp = [];
      ctx.fillText = function (txt, ...a) {
        if (txt === 'Фейт') window.__lp.push(parseFloat((/([0-9.]+)px/.exec(ctx.font) || [0, 0])[1]) * d.view.s);
        return orig.call(this, txt, ...a);
      };
    });
    // перерисовка: колесо над картой
    const c = await p.$eval('.tb-cv', c => {
      const r = c.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + 80];
    });
    await p.mouse.move(...c);
    await p.mouse.wheel(0, 1);
    await p.waitForTimeout(300);
    const lp = await p.evaluate(() => window.__lp);
    ok('подпись токена на мелком масштабе — не меньше 10 px на экране', lp.length && lp[0] >= 10, JSON.stringify(lp));
    await p.screenshot({ path: OUT });
  } catch (e) {
    errs.push('THROW ' + e.message.split('\n')[0]);
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
