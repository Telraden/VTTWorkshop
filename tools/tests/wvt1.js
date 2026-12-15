// Вид листа «Новый»: кнопки всех разделов сразу (отзыв игрока, присланный автором 15.12.2026: «лучше, когда видны кнопки
// для всех вкладок»). Все разделы видны на экране, на широком экране — одной строкой, текущий выделен, щелчок открывает раздел,
// [ и ] листают, Y — «Навыки», смена раздела не пересоздает строку разделов (правило «без мигания»). АвПП и GURPS; 1440, 1280,
// 390; темная и светлая тема; снимки notes/wv-tabs-shots. Запуск (сервер на 8765): node tools/tests/wvt1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  for (const W of [1440, 1280, 390])
    for (const theme of ['dark', 'light']) {
      const p = await b.newPage({ viewport: { width: W, height: W > 500 ? 900 : 844 } });
      p.on('pageerror', e => errs.push(e.message));
      await p.goto('http://localhost:8765/index.html');
      await p.evaluate(t => {
        localStorage.clear();
        localStorage.setItem('vtt:appTheme', t);
      }, theme);
      await p.reload();
      await p.waitForTimeout(1500);
      await p.evaluate(async () => {
        for (const sys of ['avpp', 'gurps4']) {
          const S = await Sys.get(sys);
          await api.charSave({
            id: 'wvt-' + sys,
            system: sys,
            view: 'witcher',
            name: 'Разделы ' + sys,
            data: GURPS4.blank(S),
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
        const lab = `${W} ${theme} ${sys}`;
        await p.click('#goHome');
        await p.waitForTimeout(400);
        await p.click(`[data-open="wvt-${sys}"]`);
        await p.waitForTimeout(1500);
        const r = await p.evaluate(() => {
          const T = [...document.querySelectorAll('.sheet.wv .wv-nav .wv-tab')],
            R = T.map(x => x.getBoundingClientRect()),
            nav = document.querySelector('.sheet.wv .wv-nav');
          return {
            n: T.length,
            names: T.map(x => x.textContent.trim()),
            on: T.filter(x => x.classList.contains('on')).map(x => x.textContent.trim()),
            sel: T.filter(x => x.getAttribute('aria-selected') === 'true').length,
            rows: new Set(R.map(x => Math.round(x.top))).size,
            inView: R.every(x => x.left >= 0 && x.right <= innerWidth + 0.5 && x.width > 20),
            over: R.some((a, i) =>
              R.some((b2, j) => j > i && a.left < b2.right - 1 && b2.left < a.right - 1 && a.top < b2.bottom - 1 && b2.top < a.bottom - 1)
            ),
            old: !!document.querySelector('.wv-nav .wv-arr, .wv-nav .wv-dot, .wv-nav .wv-nt'),
            h: nav ? Math.round(nav.getBoundingClientRect().height) : 0,
          };
        });
        ok(
          `${lab}: кнопки всех разделов (${r.n}), стрелок и точек нет`,
          r.n > 3 && !r.old && r.names.includes('Инвентарь'),
          JSON.stringify(r.names)
        );
        ok(`${lab}: все на экране, не наложены`, r.inView && !r.over, JSON.stringify(r));
        if (W >= 1280) ok(`${lab}: одной строкой`, r.rows === 1, String(r.rows));
        ok(`${lab}: текущий выделен (Инвентарь), aria-selected один`, r.on.join() === 'Инвентарь' && r.sel === 1, JSON.stringify(r.on));
        if (theme === 'dark' || W === 1440) {
          const nav = await p.$('.sheet.wv .wv-nav');
          await nav.screenshot({ path: `notes/wv-tabs-shots/nav-${W}-${theme}-${sys}.png` });
        }
        // щелчок по разделу: открылся, строка разделов та же (не пересоздана)
        const target = r.names.find(n => /Бой|Навык/.test(n)) || r.names[0];
        await p.evaluate(() => (window.__nav = document.querySelector('.sheet.wv .wv-nav .wv-tabs')));
        await p.click(`.sheet.wv .wv-tab:text-is("${target}")`);
        await p.waitForTimeout(700);
        const s1 = await p.evaluate(() => ({
          on: (document.querySelector('.wv-tab.on') || {}).textContent,
          same: window.__nav === document.querySelector('.sheet.wv .wv-nav .wv-tabs') && window.__nav.isConnected,
        }));
        ok(`${lab}: щелчок открывает «${target}», строка разделов та же`, s1.on === target && s1.same, JSON.stringify(s1));
        if (W === 1440 && theme === 'dark') await p.screenshot({ path: `notes/wv-tabs-shots/page-${W}-${sys}.png` });
        // [ и ] листают по кругу
        await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
        await p.keyboard.press(']');
        await p.waitForTimeout(600);
        const k1 = await p.$eval('.wv-tab.on', x => x.textContent);
        await p.keyboard.press('[');
        await p.waitForTimeout(600);
        const k2 = await p.$eval('.wv-tab.on', x => x.textContent);
        ok(`${lab}: ] и [ листают (${k1})`, k1 !== target && k2 === target, k1 + ' / ' + k2);
      }
      await p.close();
    }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`wvt1: ${res.filter(Boolean).length} из ${res.length}`);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
