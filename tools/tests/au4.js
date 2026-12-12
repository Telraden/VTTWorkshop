// Исправления по аудиту 4 (notes/audit-4-2026-12-12.md). Запуск: node tools/tests/au4.js (нужен сервер на 8765).
// Критичное: фильтр «Редкость» в компендиуме PF2e (поле rar в данных); группы черт GURPS (group) — в gcs2 и gmx1.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  p.on('pageerror', e => errs.push('PE ' + e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(5000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  // ---------- PF2e: редкость ----------
  await step('new', () => p.click('[data-pick="new"]'));
  await step('pf2', () => p.click('[data-sysgo="pf2e"]'));
  await p.waitForTimeout(2200);
  await step('comp', () => p.click('#compBtn'));
  await p.waitForTimeout(800);
  await step('type', () => p.click('[data-cpty="spell"]'));
  await p.evaluate(() => document.querySelectorAll('.cp-more').forEach(d => (d.open = true)));
  const rars = await p.$$eval('.cp-rar option', o => o.map(x => x.value)).catch(() => []);
  eq(
    'PF2e: фильтр «Редкость» есть, в нем необычные и редкие',
    ['uncommon', 'rare'].every(x => rars.includes(x)),
    true
  );
  await step('rar', () => p.selectOption('.cp-rar', 'uncommon'));
  const n = await p.textContent('.cp-n').catch(() => '');
  eq('PF2e: необычных заклинаний больше 200', (parseInt(String(n).replace(/\D+/g, ''), 10) || 0) > 200, true);

  let bad = 0;
  for (const r of out) {
    if (!r.ok) bad++;
    console.log(
      (r.ok ? 'OK   ' : 'FAIL ') +
        r.name +
        (r.ok ? '' : `\n     получено ${JSON.stringify(r.got)}\n     ожидалось ${JSON.stringify(r.want)}`)
    );
  }
  if (errs.length) console.log('Ошибки:', errs);
  await b.close();
  console.log(bad || errs.length ? `ПРОВАЛ: ${bad}` : `au4: ${out.length} из ${out.length}`);
  process.exit(bad || errs.length ? 1 : 0);
})();
