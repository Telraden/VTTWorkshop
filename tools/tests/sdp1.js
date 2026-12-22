// «Снаряжение» (прежний вид листа) АвПП: руки, кисти, ноги и ступни — по сторонам, как в виде «Инвентарь» (замечание автора
// 15.12.2026 по снимку), у GURPS — как прежде; СП жизненно важных органов = СП торса, если броня записана только на торс
// (Basic Set, с. 282 и 399). Таблица «Подробно» и кукла; 1440 и 390; снимки notes/avpp-armor-split/sdp-*.png.
// Запуск (сервер на 8765): node tools/tests/sdp1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  for (const W of [1440, 390]) {
    const p = await b.newPage({ viewport: { width: W, height: W > 500 ? 1000 : 844 } });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(async () => {
      for (const sys of ['avpp', 'gurps4']) {
        const S = await Sys.get(sys);
        const d = GURPS4.blank(S);
        // мантия только на торс (как у вещи из GMentor или старой копии) и наруч на одну правую руку
        d.equip = [
          { name: 'Мантия', equipped: true, worn: true, quantity: 1, dr: [{ loc: ['torso'], n: 1 }] },
          { name: 'Наруч', equipped: true, worn: true, quantity: 1, dr: [{ loc: ['rarm'], n: 3 }] },
        ];
        await api.charSave({
          id: 'sdp-' + sys,
          system: sys,
          name: 'Стороны ' + sys,
          view: 'tabs', // проверка — про прежний вид листа
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        });
      }
    });
    await p.reload();
    await p.waitForTimeout(1500);
    for (const sys of ['avpp', 'gurps4']) {
      await p.click('#goHome');
      await p.waitForTimeout(400);
      await p.click(`[data-open="sdp-${sys}"]`);
      await p.waitForTimeout(1200);
      const tab = await p.$$eval('[data-ptab]', L => (L.find(x => /Снаряж/.test(x.textContent)) || {}).dataset?.ptab);
      if (tab) await p.click(`[data-ptab="${tab}"]`);
      await p.waitForTimeout(800);
      await p.evaluate(() => document.querySelectorAll('details.ar-more, details.ar-dollw').forEach(d => (d.open = true)));
      await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const rows = [...document.querySelectorAll('.ar-t tr')]
          .slice(1)
          .map(tr => [
            tr.cells[0].textContent.trim(),
            tr.cells[1].firstChild ? tr.cells[1].firstChild.textContent.trim() : '',
            tr.cells[2].textContent,
          ]);
        const slots = [...document.querySelectorAll('.ar-slot .ar-sh span')].map(x => x.textContent.trim());
        const badges = [...document.querySelectorAll('.ar-fig .ar-b')].map(g => [
          +g.querySelector('circle').getAttribute('cx'),
          +g.querySelector('circle').getAttribute('cy'),
        ]);
        return { rows, slots, badges };
      });
      const row = n => r.rows.find(x => x[0] === n) || [];
      ok(
        `${W} ${sys}: органы = торс (1)`,
        row('Торс')[1] === '1' && row('Жизненно важные органы')[1] === '1',
        JSON.stringify([row('Торс'), row('Жизненно важные органы')])
      );
      ok(
        `${W} ${sys}: у органов в «что дает» — мантия`,
        /Мантия/.test(row('Жизненно важные органы')[2] || ''),
        row('Жизненно важные органы')[2]
      );
      if (sys === 'avpp') {
        const want = [
          'Руки: правая',
          'Руки: левая',
          'Кисти: правая',
          'Кисти: левая',
          'Ноги: правая',
          'Ноги: левая',
          'Ступни: правая',
          'Ступни: левая',
        ];
        ok(
          `${W} avpp: в таблице стороны`,
          want.every(n => r.rows.some(x => x[0] === n)) && !r.rows.some(x => x[0] === 'Руки'),
          r.rows.map(x => x[0]).join(', ')
        );
        ok(
          `${W} avpp: наруч — только правая рука`,
          row('Руки: правая')[1] === '3' && row('Руки: левая')[1] === '0',
          JSON.stringify([row('Руки: правая'), row('Руки: левая')])
        );
        ok(
          `${W} avpp: слоты куклы по сторонам`,
          want.every(n => r.slots.includes(n)),
          r.slots.join(', ')
        );
        const dup = r.badges.filter((a, i) => r.badges.findIndex(b2 => Math.abs(b2[0] - a[0]) < 8 && Math.abs(b2[1] - a[1]) < 8) !== i);
        ok(`${W} avpp: отметки СП на кукле не наложены`, r.badges.length === 12 && !dup.length, JSON.stringify(r.badges));
      } else {
        ok(
          `${W} gurps4: таблица как прежде (Руки, Кисти, Ноги, Ступни)`,
          ['Руки', 'Кисти', 'Ноги', 'Ступни'].every(n => r.rows.some(x => x[0] === n)),
          r.rows.map(x => x[0]).join(', ')
        );
      }
      const el = await p.$('.ar-dollw');
      if (el) await el.screenshot({ path: `notes/avpp-armor-split/sdp-${sys}-${W}.png` });
      const t = await p.$('.ar-more');
      if (t) await t.screenshot({ path: `notes/avpp-armor-split/sdp-${sys}-${W}-table.png` });
    }
    await p.close();
  }
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`sdp1: ${res.filter(Boolean).length} из ${res.length}`);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
