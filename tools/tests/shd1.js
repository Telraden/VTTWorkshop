// Шапка листа (14.12.2026): закрепленные броски не сжимаются в столбик и не наезжают на ресурсы и кнопки отдыха
// («Передышка», «Короткий», «Долгий», «Отдых»). Все системы (FoM2, GURPS, АвПП, D&D, PF2e) на 1440, 1280 и 390.
// Нужен сервер на 8765. Снимки шапки — в папку из аргумента (по умолчанию не пишутся).
const { chromium } = require('playwright');
const SHOTS = process.argv[2] || '';
let n = 0,
  bad = 0;
const ok = (name, v, x = '') => {
  n++;
  if (!v) bad++;
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + x));
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await W(1500);
  const ids = {};
  for (const sys of ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e']) {
    await p.evaluate(() => VTT.go('home'));
    await W(700);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2200);
    ids[sys] = await p.evaluate(async () => {
      const c = state.char;
      c.name = 'Шапкин Длинноименный';
      if (window.GURPS4 && c.data && GURPS4.setPhase && /gurps|avpp/.test(c.system)) GURPS4.setPhase(c.data, 'play');
      delete c.wiz;
      await api.charSave(c);
      return c.id;
    });
  }
  // FoM2 с ресурсами во всю строку — Сартас, если он есть
  const sartas = await p.evaluate(async () => !!(await api.charLoad('sartas')));
  if (sartas) ids.sartas = 'sartas';
  for (const w of [1440, 1280, 390]) {
    await p.setViewportSize({ width: w, height: 900 });
    for (const [sys, id] of Object.entries(ids)) {
      await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
      await W(1500);
      const r = await p.evaluate(() => {
        const h = document.querySelector('.shead');
        if (!h) return { none: 1 };
        const box = e => e.getBoundingClientRect();
        const rl = h.querySelector('.sh-rl');
        const rolls = rl ? [...rl.children].filter(x => x.offsetWidth) : [];
        const others = [
          ...h.querySelectorAll('.sh-rs button, .sh-rs .btn, [data-act="rest"], [data-drest], [data-prest], .sh-nm, .sh-pic'),
        ].filter(x => x.offsetWidth);
        const hit = [];
        for (const a of rolls)
          for (const o of others) {
            const A = box(a),
              B = box(o);
            if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1)
              hit.push(a.textContent.trim() + ' × ' + o.textContent.trim());
          }
        const rows = new Set(rolls.map(x => Math.round(box(x).top))).size;
        return { hit, rows, n: rolls.length, rlw: rl ? Math.round(box(rl).width) : 0 };
      });
      if (r.none) {
        ok(`${w} ${sys}: шапка листа есть`, false);
        continue;
      }
      ok(`${w} ${sys}: броски не наезжают на ресурсы и кнопки`, !r.hit.length, r.hit.join('; '));
      // столбик — каждый бросок в своей строке
      ok(`${w} ${sys}: броски не столбиком (${r.n} в ${r.rows} строк)`, r.n < 3 || r.rows < r.n, JSON.stringify(r));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/shd-${sys}-${w}.png`, clip: { x: 0, y: 0, width: w, height: 300 } });
    }
  }
  await p.evaluate(async ids => {
    for (const [k, id] of Object.entries(ids)) if (k !== 'sartas') await api.charDelete(id);
  }, ids);
  ok('без ошибок на странице', !errs.length, errs.join('; '));
  console.log(`shd1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
