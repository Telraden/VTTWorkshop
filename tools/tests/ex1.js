const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text().slice(0, 200)));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  for (const sys of ['gurps4', 'fom2', 'dnd2024', 'pf2e']) {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(2200);
    await p.evaluate(async sys => {
      const c = state.char,
        S = state.sys;
      c.name = 'Экспорт ' + sys;
      if (sys === 'gurps4') {
        const L = S.lib;
        ['Broadsword', 'Mail Shirt', 'Longbow', 'Backpack, Small', 'Rope, 3/8", 10 yards'].forEach(n => {
          const x = L.equipment.find(e => e.name === n);
          x && GURPS4.take(S, c, { raw: x, type: 'item' });
        });
        ['Broadsword', 'Bow', 'Stealth', 'Climbing', 'First Aid', 'Acrobatics'].forEach(n => {
          const x = L.skills.find(e => e.name === n);
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          c.data.skills[c.data.skills.length - 1].points = 4;
        });
        ['Combat Reflexes', 'High Pain Threshold', 'Bad Temper', 'Acute Hearing'].forEach(n => {
          const x = L.traits.find(e => e.name === n);
          x && GURPS4.take(S, c, { raw: x, type: 'trait' });
        });
      }
      await api.charSave(c);
    }, sys);
    await p.click('[data-tab="sheet"]');
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      window.__h = '';
      api.saveText = async (n, t) => {
        window.__h = t;
        return n;
      };
    });
    await p.click('[data-tab="export"]');
    await p.waitForTimeout(400);
    await p.click('[data-ex="html"]');
    await p.waitForTimeout(1500);
    const html = await p.evaluate(() => window.__h);
    fs.writeFileSync(__dirname + `/ex_${sys}.html`, html);
    console.log(sys, 'html', html.length);
    const q = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await q.goto('file://' + __dirname + `/ex_${sys}.html`);
    await q.waitForTimeout(500);
    const m = await q.evaluate(() => {
      const W = [...document.querySelectorAll('.w')];
      const over = W.filter(w => {
        const r = w.getBoundingClientRect();
        return [...w.querySelectorAll('*')].some(x => {
          const q = x.getBoundingClientRect();
          return q.width > 2 && q.right > r.right + 3;
        });
      }).length;
      return {
        blocks: W.length,
        wide: document.querySelectorAll('.pwide').length,
        titles: document.querySelectorAll('.pg-title').length,
        over,
        h: document.documentElement.scrollHeight,
        sx: document.documentElement.scrollWidth,
      };
    });
    console.log('  ', JSON.stringify(m));
    await q.screenshot({ path: __dirname + `/ex_${sys}.png`, fullPage: false });
    await q.pdf({ path: __dirname + `/ex_${sys}.pdf`, preferCSSPageSize: true, printBackground: true });
    await q.close();
  }
  console.log(errs.join('\n') || 'OK');
  await b.close();
})();
