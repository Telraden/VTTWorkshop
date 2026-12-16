// Значки шапки и кубы «Свободного броска» (15.12.2026, решение автора): кнопки шапки — значками с aria-label и подсказкой
// ui-tip (2 с), без текстовых «±0» и «?»; этап персонажа — значок; кнопки экрана (#topAct) — значками всегда в новом
// интерфейсе, подпись — в aria-label и подсказке; «±» показывает число рядом, когда модификаторы есть; «Свободный бросок» —
// ряд кубов d4–d100 со своими значками, щелчок бросает куб. 1440 и 390. Запуск: node tools/tests/hic1.js (сервер на 8765).
const { chromium } = require('playwright');
const out = [],
  errs = [];
const ok = (n, c, d) => out.push((c ? 'OK   ' : 'FAIL ') + n + (d !== undefined && !c ? ' ' + d : ''));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(async () => {
      const x = document.querySelector('#wnCard');
      if (x) x.remove();
      const S = await VTT.Sys.get('gurps4');
      await api.charSave({
        id: 'hic1',
        system: 'gurps4',
        name: 'Значки шапки',
        data: GURPS4.blank(S),
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      });
      VTT.go('char', { charId: 'hic1', tab: 'sheet' });
    });
    await p.waitForTimeout(1500);
    // ---------- шапка ----------
    const hd = await p.evaluate(() => {
      const vis = e => e && e.offsetWidth > 0;
      const txt = e =>
        [...e.childNodes]
          .filter(n => n.nodeType === 3)
          .map(n => n.textContent)
          .join('')
          .trim();
      const L = [...document.querySelectorAll('header.top button')].filter(vis);
      return {
        // кнопки шапки только с текстом, без значка (кроме названия приложения, вкладок кампаний и «Меню»)
        textOnly: L.filter(
          e =>
            !e.querySelector('svg, img') &&
            e.textContent.trim() &&
            !e.closest('#goHome, .tabs-bar, .tab-bar, .ctabs') &&
            !e.classList.contains('mnu-bmb') && // «⋯» — знак-значок меню спрятанных кнопок
            !/tab-/.test(e.className)
        ).map(e => (e.id || e.className) + ':' + e.textContent.trim()),
        menu: (e =>
          e ? { txt: e.textContent.trim(), al: e.getAttribute('aria-label'), tip: e.dataset.tip, svg: !!e.querySelector('svg') } : null)(
          document.querySelector('#menuBtn')
        ),
        bsk: ['#bskBtn', '#helpBtn'].map(s => {
          const e = document.querySelector(s);
          return e
            ? {
                s,
                svg: !!e.querySelector('svg'),
                txt: txt(e),
                al: e.getAttribute('aria-label'),
                tip: e.dataset.tip || e.getAttribute('title'),
              }
            : { s };
        }),
        phase: (e =>
          e ? { svg: !!e.querySelector('svg'), al: e.getAttribute('aria-label'), tip: e.dataset.tip, txt: e.textContent.trim() } : null)(
          document.querySelector('.g-phase')
        ),
        topIc: document.querySelector('#topAct').classList.contains('ta-ic'),
        tabs: [...document.querySelectorAll('#topAct > .tab, #topAct > .btn.f-ic')].filter(vis).map(e => ({
          al: e.getAttribute('aria-label'),
          tip: e.dataset.tip,
          fs: getComputedStyle(e).fontSize,
        })),
        fit: document.body.classList.contains('ui-fit'),
      };
    });
    ok(`${w} в шапке нет кнопок только с текстом`, !hd.textOnly.length, hd.textOnly.join(', '));
    ok(
      `${w} «Меню» — значок, aria-label «Меню», подсказка «Меню (Tab)»`,
      hd.menu && hd.menu.svg && !hd.menu.txt && hd.menu.al === 'Меню' && hd.menu.tip === 'Меню (Tab)',
      JSON.stringify(hd.menu)
    );
    ok(
      `${w} «±» и «?» — значки с aria-label и подсказкой`,
      hd.bsk.every(x => x.svg !== false && (!x.svg || (x.al && x.tip && !x.txt))),
      JSON.stringify(hd.bsk)
    );
    ok(
      `${w} этап персонажа — значок, этап в aria-label и подсказке`,
      hd.phase && hd.phase.svg && /Этап/.test(hd.phase.al) && /Этап/.test(hd.phase.tip) && !hd.phase.txt,
      JSON.stringify(hd.phase)
    );
    if (hd.fit)
      ok(
        `${w} кнопки экрана — значками, подпись в aria-label и подсказке`,
        hd.topIc && hd.tabs.length > 3 && hd.tabs.every(t => t.al && t.tip && t.fs === '0px'),
        JSON.stringify(hd.tabs)
      );
    // подсказка ui-tip у вкладки-значка: не раньше 2 с
    if (hd.fit) {
      const tb = await p.$('#topAct > .tab:not(.on)');
      const r = await tb.boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await p.waitForTimeout(500);
      const t0 = await p.$('.ui-tip');
      await p.waitForTimeout(900);
      const t1 = await p.evaluate(() => (document.querySelector('.ui-tip') || {}).textContent || '');
      ok(`${w} подсказка вкладки-значка — через 1 с`, !t0 && !!t1, t1);
      await p.mouse.move(5, h - 5);
    }
    // «±»: число появляется, когда есть модификатор
    if (await p.$eval('#bskBtn', e => e.offsetWidth > 0)) {
      await p.evaluate(() => {
        Basket.items = [{ name: 'Проба', v: 2 }];
        Basket.paint();
      });
      const bk = await p.evaluate(() => {
        const e = document.querySelector('#bskBtn');
        return { txt: e.textContent.trim(), al: e.getAttribute('aria-label'), svg: !!e.querySelector('svg') };
      });
      ok(`${w} «±» с модификатором: значок и «+2»`, bk.svg && bk.txt === '+2' && /\+2/.test(bk.al), JSON.stringify(bk));
      await p.evaluate(() => {
        Basket.items = [];
        Basket.paint();
      });
    }
    // ---------- «Свободный бросок»: кубы ----------
    await p.evaluate(() => {
      const t = document.querySelector('#tray');
      if (!t || t.hidden) document.querySelector('#trayBtn').click();
    });
    await p.waitForTimeout(400);
    const dice = await p.evaluate(() => {
      const t = document.querySelector('#tray'),
        R = t.getBoundingClientRect();
      const L = [...t.querySelectorAll('.tr-die')];
      return {
        names: L.map(x => x.textContent.trim()),
        svg: L.every(x => x.querySelector('svg')),
        inside: L.every(x => {
          const r = x.getBoundingClientRect();
          return r.left >= R.left - 1 && r.right <= R.right + 1 && r.width >= 24 && r.height >= 24;
        }),
        oneRow: new Set(L.map(x => Math.round(x.getBoundingClientRect().top))).size === 1,
      };
    });
    ok(`${w} кубы d4–d100 со значками`, dice.names.join() === 'd4,d6,d8,d10,d12,d20,d100' && dice.svg, JSON.stringify(dice));
    ok(`${w} кубы в одну строку внутри окна, не меньше 24 px`, dice.inside && dice.oneRow, JSON.stringify(dice));
    // набор: d6 дважды, d20 один раз, Shift+щелчок убирает d6 → «1d6+1d20»; видимость «Только ведущему» → /gmroll
    await p.click('#tray [data-trd="6"]');
    await p.click('#tray [data-trd="6"]');
    await p.click('#tray [data-trd="20"]');
    await p.waitForTimeout(150);
    const pool1 = await p.evaluate(() => ({
      n6: document.querySelector('#tray [data-trd="6"] .tr-dn').textContent,
      cmd: document.querySelector('#trCmd').textContent,
    }));
    ok(`${w} набор: числа на кубах и команда /roll`, pool1.n6 === '2' && pool1.cmd === '/roll 2d6+1d20', JSON.stringify(pool1));
    await p.click('#tray [data-trd="6"]', { modifiers: ['Shift'] });
    await p.click('#tray [data-trv="gm"]');
    await p.waitForTimeout(150);
    const cmd2 = await p.$eval('#trCmd', e => e.textContent);
    ok(`${w} Shift+щелчок убирает куб, «Только ведущему» → /gmroll`, cmd2 === '/gmroll 1d6+1d20', cmd2);
    const before = await p.$$eval('#trayLog li', L => L.length);
    await p.click('#tray [data-tray="pool"]');
    await p.waitForTimeout(600);
    const log = await p.$$eval('#trayLog li', L => L.map(x => x.textContent));
    const after = await p.evaluate(() => ({
      hidden: document.querySelector('#tray .tr-pool').hidden,
      on: document.querySelectorAll('#tray .tr-die.on').length,
    }));
    ok(
      `${w} «Бросить» — бросок набора в журнале, набор очищен`,
      (log.length > before || /1d6\+1d20/.test(log[0] || '')) && after.hidden && !after.on,
      JSON.stringify([log.slice(0, 1), after])
    );
    require('fs').mkdirSync(__dirname + '/hic1', { recursive: true });
    await p.screenshot({ path: __dirname + `/hic1/sheet-${w}.png` });
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`hic1: ${out.length - f} из ${out.length}`);
  await b.close();
  process.exit(f ? 1 : 0);
})();
