// Карточка «Что нового» (welcome.js newsCard, замечание автора 15.12.2026: длинный текст не влезал, кнопки уходили за край):
// карточка не выше окна, список прокручивается внутри, кнопки «Весь список…» и «Понятно» видны; 1440 и 390, низкое окно.
// Снимки — notes/whatsnew-shots/. Запуск: node tools/tests/wn1.js (сервер на 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const res = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, i));
  for (const [w, h] of [
    [1440, 900],
    [1440, 520],
    [1280, 720],
    [390, 844],
    [390, 560],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto('http://localhost:8765/index.html');
    await p.waitForTimeout(2000);
    await p.evaluate(async () => {
      document.querySelector('#wnCard') && document.querySelector('#wnCard').remove();
      const { Welcome } = await import('./welcome.js');
      await Welcome.newsCard();
    });
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const c = document.querySelector('#wnCard');
      if (!c) return null;
      const R = s => c.querySelector(s).getBoundingClientRect(),
        cb = c.querySelector('.wn-cb'),
        hd = document.querySelector('header, .topbar, #top');
      return {
        top: c.getBoundingClientRect().top,
        bottom: c.getBoundingClientRect().bottom,
        hdr: hd ? hd.getBoundingClientRect().bottom : 0,
        all: R('[data-wn="all"]').bottom,
        x: R('.wn-ft [data-wn="x"]').bottom,
        long: cb.scrollHeight > cb.clientHeight + 1,
        scroll: getComputedStyle(cb).overflowY,
      };
    });
    const lab = `${w}×${h}`;
    ok(`${lab}: карточка в окне и не заходит на шапку`, r && r.top >= r.hdr && r.bottom <= h, JSON.stringify(r));
    ok(`${lab}: кнопки «Весь список…» и «Понятно» видны`, r && r.all <= h && r.x <= h);
    ok(`${lab}: длинный список прокручивается внутри`, r && (!r.long || r.scroll === 'auto'));
    await p.screenshot({ path: `notes/whatsnew-shots/card-${w}x${h}.png` });
    if (r && r.long) {
      await p.evaluate(() => (document.querySelector('#wnCard .wn-cb').scrollTop = 1e6));
      const end = await p.evaluate(() => {
        const cb = document.querySelector('#wnCard .wn-cb');
        return cb.scrollTop > 0;
      });
      ok(`${lab}: прокрутка доходит до конца`, end);
    }
    await p.click('#wnCard .wn-ft [data-wn="x"]');
    ok(`${lab}: «Понятно» закрывает`, !(await p.$('#wnCard')));
    // «Весь список и прошлые версии» — окно со списком версий: в окне, закрывается
    await p.evaluate(async () => {
      const { Welcome } = await import('./welcome.js');
      await Welcome.whatsNew();
    });
    await p.waitForTimeout(500);
    const d = await p.evaluate(() => {
      const m = [...document.querySelectorAll('dialog[open], .modal, [role="dialog"]')].find(x => x.querySelector('.wn-m'));
      if (!m) return null;
      const r = m.getBoundingClientRect(),
        bt = [...m.querySelectorAll('button')]
          .filter(x => x.offsetParent)
          .pop()
          .getBoundingClientRect();
      return { top: r.top, bottom: Math.min(r.bottom, 1e9), btn: bt.bottom, sc: m.scrollHeight > m.clientHeight };
    });
    ok(`${lab}: окно «Что нового» целиком — в окне браузера`, d && d.top >= 0 && d.bottom <= h + 1, JSON.stringify(d));
    await p.screenshot({ path: `notes/whatsnew-shots/all-${w}x${h}.png` });
    await p.keyboard.press('Escape');
    await p.close();
  }
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`wn1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
