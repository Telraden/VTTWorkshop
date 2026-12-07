// Проверка гайда 1.22c и 1.22d после правок аудита: node pw2.js <файл.html>
// 16 вкладок на 1440 и 390, «Развернуть все» и все карточки раскрыты, ошибки JS, горизонтальная прокрутка,
// ссылки a.x[data-sec] (с «Класс: X» — карточка), поиск предметов, подпись «Развернуть все», пояснения качества.
const { chromium } = require('D:/Claude Projects/forge/node_modules/playwright');
(async () => {
  const f = process.argv[2];
  const url = 'file:///' + f.split(String.fromCharCode(92)).join('/');
  const b = await chromium.launch();
  const out = { errs: [] };
  for (const W of [1440, 390]) {
    const p = await b.newPage({ viewport: { width: W, height: 900 } });
    p.on('console', m => { if (m.type() === 'error') out.errs.push(W + ' console: ' + m.text()); });
    p.on('pageerror', e => out.errs.push(W + ' pageerror: ' + e.message));
    await p.goto(url);
    await p.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await p.goto(url);
    await p.waitForTimeout(700);
    if (W === 1440) {
      // подпись «Развернуть все» на вкладке 5 сразу после открытия
      out.tall5 = await p.evaluate(() => { document.querySelector('nav.tabs button[data-t="t5"]').click();
        const s = document.getElementById('t5'); const all = s.querySelectorAll('details.pt.sec');
        return { label: s.querySelector('h2 .tall').textContent, open: [...all].filter(d => d.open).length, all: all.length }; });
    }
    const tabs = await p.$$eval('nav.tabs button[data-t]', bs => bs.map(b => b.dataset.t));
    out['tabs' + W] = tabs.length;
    const wide = {};
    for (const t of tabs) {
      await p.evaluate(t => document.querySelector('nav.tabs button[data-t="' + t + '"]').click(), t);
      await p.waitForTimeout(120);
      await p.evaluate(t => { const s = document.getElementById(t);
        s.querySelectorAll('h2 .tall').forEach(b => { if (/Развернуть/.test(b.textContent)) b.click(); });
        s.querySelectorAll('details').forEach(d => (d.open = true));
        s.querySelectorAll('.tog').forEach(c => c.classList.add('open'));
        s.querySelectorAll('.icard[hidden]').forEach(c => (c.hidden = false)); }, t);
      await p.waitForTimeout(150);
      const r = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth;
        const over = [];
        if (sw > vw) document.querySelectorAll('section.tab:not([hidden]) *').forEach(e => { const r = e.getBoundingClientRect();
          if (r.width && r.right > vw + 0.5 && over.length < 6 && !e.closest('.tablewrap')) over.push((e.className || e.tagName) + ' ' + Math.round(r.right) + ' «' + (e.textContent || '').trim().slice(0, 20) + '»'); });
        return { vw, sw, over };
      });
      if (r.sw > r.vw) wide[t] = r;
    }
    out['wide' + W] = wide;
    if (W === 1440) {
      out.h3 = await p.evaluate(() => document.querySelectorAll('h3').length);
      out.links = await p.evaluate(() => { const bad = []; let n = 0;
        document.querySelectorAll('a.x[data-sec]').forEach(a => { n++; const sec = document.getElementById(a.dataset.tab), t = a.dataset.sec; let res = null;
          if (t.indexOf('Класс: ') === 0) sec.querySelectorAll('article.card .body>h3').forEach(h => { if (!res && h.textContent.trim() === t.slice(7)) res = h; });
          else sec.querySelectorAll('summary h3.sub,h4.th,summary b,summary').forEach(h => { if (res) return; const c = h.cloneNode(true); c.querySelectorAll('.num').forEach(x => x.remove()); if (c.textContent.replace(/\s+/g, ' ').trim() === t) res = h; });
          if (!res) bad.push(a.dataset.tab + ' / ' + t); });
        return { n, bad: [...new Set(bad)] }; });
      // переход «Класс: Друид» из вкладки 8
      await p.evaluate(() => { document.querySelectorAll('.tog.open').forEach(c => c.classList.remove('open')); document.querySelector('nav.tabs button[data-t="tsp"]').click(); });
      await p.evaluate(() => [...document.querySelectorAll('#tsp a.x')].find(a => a.dataset.sec === 'Класс: Друид').click());
      await p.waitForTimeout(500);
      out.toClass = await p.evaluate(() => { const s = [...document.querySelectorAll('section.tab')].find(s => !s.hidden);
        return { tab: s.id, open: [...s.querySelectorAll('article.card.open .body>h3')].map(h => h.textContent) }; });
      // поиск предметов
      out.search = {};
      for (const q of ['Тотем земли', 'Набор травника', 'Обучение верховой езде', 'Палаш', 'Рунический медный жезл', 'Длинный меч']) {
        out.search[q] = await p.evaluate(async q => { const i = document.getElementById('gs'); i.value = q; i.dispatchEvent(new Event('input'));
          await new Promise(r => setTimeout(r, 300)); const box = document.getElementById('gsr');
          return [...box.querySelectorAll('.gsg')].map(g => g.textContent).join(' | ') || box.textContent; }, q);
      }
      // качество: колчан, стрелы, жезл, доспех
      await p.evaluate(() => document.querySelector('nav.tabs button[data-t="t13"]').click());
      out.q = await p.evaluate(() => { const o = {};
        const pick = n => [...document.querySelectorAll('.it.gear')].find(x => x.querySelector('.inm').textContent.startsWith(n));
        for (const q of document.querySelectorAll('.gpanel .gq')) { q.click();
          o[q.textContent] = ['Колчан', 'Стрелы', 'Малый магический жезл', 'Комплект усиленной кольчуги', 'Укрепленный тарч', 'Палаш'].map(n => { const r = pick(n); if (!r) return n + ': нет';
            return n + ': ' + r.querySelector('.gp2').textContent + ' | ' + [...r.querySelectorAll('.dmv,.drv,.rgv,.wtv')].map(x => x.textContent).join(' / ') + ' | ' + (r.querySelector('.gdyn') || {}).textContent; }); }
        return o; });
      out.kit = await p.evaluate(() => [...document.querySelectorAll('#t13 .it')].filter(x => /Тотем земли|Камень возвращения|Обучение верховой|Набор травника/.test(x.querySelector('.inm').textContent))
        .map(x => x.closest('details').querySelector('summary').textContent + ' :: ' + x.querySelector('.inm').textContent + ' ' + x.querySelector('.ipr').textContent + ' :: ' + x.querySelector('.icard').textContent.replace(/\s+/g, ' ').slice(0, 260)));
    }
    await p.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
