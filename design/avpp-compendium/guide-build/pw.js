const { chromium } = require('D:/Claude Projects/forge/node_modules/playwright');
(async () => {
  const f = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto('file:///' + f.split(String.fromCharCode(92)).join('/'));
  await p.waitForTimeout(800);
  const tabs = await p.$$eval('[role=tab][data-t]', bs => bs.map(b => b.dataset.t));
  const res = {};
  for (const t of [...new Set(tabs)]) {
    await p.evaluate(t => { const b = document.querySelector('[role=tab][data-t="' + t + '"]'); b.click(); }, t);
    await p.waitForTimeout(150);
    await p.evaluate(() => { document.querySelectorAll('section.tab:not([hidden]) button.tall').forEach(b => b.click()); });
    await p.waitForTimeout(100);
    res[t] = await p.evaluate(t => { const s = document.getElementById(t); s.querySelectorAll('details').forEach(d => d.open = true);
      s.querySelectorAll('.tog').forEach(c => { try { c.click(); } catch (e) {} });
      return { visible: !s.hidden, h3: s.querySelectorAll('h3').length, det: s.querySelectorAll('details').length }; }, t);
  }
  // предметы: строки, качество, материалы
  await p.evaluate(() => document.querySelector('[role=tab][data-t="t13"]').click());
  await p.waitForTimeout(200);
  const rows = await p.evaluate(() => { const r = document.querySelectorAll('#t13 .irow'); r.forEach(b => b.click()); return r.length; });
  const qm = await p.evaluate(() => {
    const out = {};
    const qs = [...document.querySelectorAll('.gpanel .gq')], ms = [...document.querySelectorAll('.gpanel .gm')];
    const pick = n => { const r = [...document.querySelectorAll('.it.gear')].find(x => x.querySelector('.inm').textContent.startsWith(n)); return r; };
    const snap = n => { const r = pick(n); if (!r) return n + ': нет'; return n + ': ' + r.querySelector('.gp2').textContent + ' | ' + [...r.querySelectorAll('.dmv,.drv,.rgv,.wtv')].map(x => x.textContent).join(' / ') + ' | ' + r.querySelector('.gdyn').textContent; };
    const items = ['Длинный меч', 'Короткий лук', 'Мушкет дворфов', 'Укрепленный тарч', 'Каменный молот', 'Дротик', 'Кольчужный комплект', 'Вязаный комплект'];
    for (const q of qs) for (const m of [ms[0], ms[2], ms[5]]) { q.click(); m.click(); out[q.textContent + '/' + m.textContent] = items.map(snap); }
    return out;
  });
  const links = await p.evaluate(() => { const bad = []; let n = 0;
    document.querySelectorAll('a.x[data-sec]').forEach(a => { n++; const sec = document.getElementById(a.dataset.tab); let res = null;
      sec.querySelectorAll('summary h3.sub,h4.th,summary b,summary').forEach(h => { if (res) return; const c = h.cloneNode(true); c.querySelectorAll('.num').forEach(x => x.remove()); if (c.textContent.replace(/\s+/g, ' ').trim() === a.dataset.sec) res = h; });
      if (!res) bad.push(a.dataset.tab + ' / ' + a.dataset.sec); });
    return { n, bad: [...new Set(bad)] }; });
  // клик по ссылке «Список заклинаний» из карточки мага
  await p.evaluate(() => document.querySelector('[role=tab][data-t="t4"]').click());
  await p.evaluate(() => [...document.querySelectorAll('#t4 a.x')].find(a => a.dataset.sec === 'Заклинания: Маг').click());
  await p.waitForTimeout(400);
  const jump = await p.evaluate(() => ({ tab: [...document.querySelectorAll('section.tab')].find(s => !s.hidden).id, open: [...document.querySelectorAll('#tsp details.sec')].filter(d => d.open).map(d => d.querySelector('summary').textContent) }));
  // поиск
  const srch = await p.evaluate(() => { const i = document.querySelector('.gs input, #gsi, input[type=search]'); return !!i; });
  await p.setViewportSize({ width: 390, height: 800 });
  await p.waitForTimeout(300);
  console.log(JSON.stringify({ errs, links, jump, res, rows, srch, qm }, null, 1));
  await b.close();
})();
