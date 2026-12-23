// hfit1: шапка экрана в виде «А» (меню поверх экрана) в одну строку (app-menu.js barFit, 14.12.2026): кнопки экрана
// (#topAct) не переносятся, не влезшие уходят в «⋯» сразу за ними; строка поиска сжимается до лупы раньше; меню «⋯»
// открывается, пункт нажимает настоящую кнопку, Esc закрывает; на главной «⋯» нет; на 390 — шапка в один ряд, лишнее в «⋯» (17.12.2026).
// Листы GURPS, АвПП, D&D, PF2e на 1920, 1440, 1280. Запуск (нужен сервер на 8765): node tools/tests/hfit1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 300)));
  };
  const errs = [];
  const geo = p =>
    p.evaluate(() => {
      const t = document.querySelector('#topAct'),
        top = document.querySelector('header.top'),
        more = document.querySelector('.mnu-bmore'),
        vis = [...t.children].filter(k => k.getClientRects().length),
        tops = [...new Set(vis.map(k => Math.round(k.getBoundingClientRect().top)))],
        gh = document.querySelector('#goHome').getBoundingClientRect(),
        th = document.querySelector('#appTheme').getBoundingClientRect();
      return {
        rows: tops.length,
        oneLine: Math.abs(gh.top - th.top) < 8 && (!vis.length || Math.abs(t.getBoundingClientRect().top - gh.top) < 12),
        hidden: [...t.children].filter(k => k.classList.contains('mnu-ovh')).length,
        more: !!(more && !more.hidden && more.getClientRects().length),
        moreNext: !!(more && t.nextElementSibling === more),
        over: t.scrollWidth > t.clientWidth + 1,
        h: Math.round(top.getBoundingClientRect().height),
        qic: !!document.querySelector('#hdrSearch.ic'),
      };
    });
  for (const w of [1920, 1440, 1280]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    const h0 = await geo(p);
    ok(`${w} главная: «⋯» нет, шапка в одну строку`, !h0.more && h0.oneLine && !h0.hidden, JSON.stringify(h0));
    for (const sys of ['gurps4', 'avpp', 'dnd2024', 'pf2e']) {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(500);
      await p.click('[data-pick="new"]');
      await p.click(`[data-sysgo="${sys}"]`);
      await p.waitForTimeout(2000);
      for (const tab of ['sheet', 'wizard']) {
        if (tab !== 'sheet') {
          await p.evaluate(t => VTT.go('char', { charId: VTT.state.char.id, tab: t }), tab);
          await p.waitForTimeout(900);
        }
        const g = await geo(p);
        ok(
          `${w} ${sys} ${tab}: кнопки экрана в одну строку, не вылезают, «⋯» — когда что-то спрятано`,
          g.rows === 1 && g.oneLine && !g.over && g.more === g.hidden > 0 && (!g.more || g.moreNext) && (!g.hidden || g.qic),
          JSON.stringify(g)
        );
      }
    }
    // меню «⋯»: пункты — спрятанные кнопки; пункт нажимает настоящую; Esc закрывает
    const g = await geo(p);
    if (g.more) {
      await p.click('.mnu-bmb');
      await p.waitForTimeout(200);
      const items = await p.$$eval('.mnu-bmenu:not([hidden]) > button', l => l.map(x => x.textContent.trim()));
      ok(`${w}: «⋯» открывает меню из ${g.hidden} пунктов`, items.length === g.hidden && items.every(Boolean), items.join(' | '));
      const focused = await p.evaluate(() => document.activeElement && document.activeElement.closest('.mnu-bmenu') !== null);
      ok(`${w}: фокус на первом пункте`, focused);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(150);
      ok(
        `${w}: Esc закрывает меню, фокус на «⋯»`,
        (await p.$('.mnu-bmenu[hidden]')) && (await p.evaluate(() => document.activeElement.classList.contains('mnu-bmb')))
      );
      await p.evaluate(() => {
        const k = [...document.querySelectorAll('#topAct > .mnu-ovh')].pop();
        k.addEventListener('click', () => (window._hfit = 1), { once: true });
      });
      await p.click('.mnu-bmb');
      await p.waitForTimeout(150);
      await p.click('.mnu-bmenu > button:last-child');
      await p.waitForTimeout(400);
      ok(`${w}: пункт меню нажимает настоящую кнопку`, await p.evaluate(() => window._hfit === 1));
      await p.keyboard.press('Escape');
      await p.waitForTimeout(200);
      // кнопки экрана — значками всегда (15.12.2026): на 1440 и шире все влезает, «⋯» нужен с 1280
    } else ok(`${w}: на листе D&D/PF2e/Создании есть что спрятать в «⋯»`, w >= 1440, JSON.stringify(g));
    await p.close();
  }
  // 390: шапка в один ряд (решение автора 17.12.2026) — лишнее уходит в «⋯», страница не шире экрана
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await m.goto('http://localhost:8765/index.html');
  await m.evaluate(() => localStorage.clear());
  await m.reload();
  await m.waitForTimeout(1200);
  await m.click('[data-pick="new"]');
  await m.click('[data-sysgo="gurps4"]');
  await m.waitForTimeout(2000);
  const g3 = await geo(m);
  ok(
    '390: кнопки шапки в один ряд, спрятанное — в «⋯», страница не шире экрана',
    (await m.evaluate(() => {
      const mb = document.querySelector('#menuBtn').getBoundingClientRect();
      const row = [...document.querySelectorAll('header.top > button:not(.top-fold), header.top > .mnu-bmore, #topAct > *')].filter(
        e => e.offsetWidth > 0
      );
      return document.body.classList.contains('ui-row1') && row.every(e => Math.abs(e.getBoundingClientRect().top - mb.top) < 14);
    })) &&
      g3.more === g3.hidden > 0 &&
      (await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)),
    JSON.stringify(g3)
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nhfit1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
