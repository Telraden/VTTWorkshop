// Лор (0.037): список страниц не прыгает наверх, открытая страница выделена, прокрутка, последняя страница и свернутые ветки
// помнятся по книге; на узком экране страница показывается вместо списка с кнопкой назад; поиск без учета «ё» (лор и Ctrl+K);
// граф большой книги: вписан в полотно, подписи не налезают, поиск и «только соседи» действуют на граф.
// Запуск (нужен сервер): node tools/tests/msc2.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  // книга на 222 страницы: «Страница 001…220» по цепочке ссылок, «Черный замок», «Ёлка», ветка «Родитель» → «Ребенок»
  const start = async vp => {
    const p = await (await b.newContext({ viewport: vp })).newPage();
    p.on('pageerror', e => errs.push(vp.width + ': ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(5000);
    await p.goto(URL);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Большая книга');
      const pg = (id, title, html, extra = {}) => ({ id, title, cat: bk.cats[0], html, tags: [], img: '', gm: false, ...extra });
      const nn = i => String(i).padStart(3, '0');
      for (let i = 1; i <= 220; i++)
        bk.pages.push(pg('p' + nn(i), 'Страница ' + nn(i), i < 220 ? `<p>Дальше [[Страница ${nn(i + 1)}]].</p>` : '<p>Конец.</p>'));
      bk.pages.push(pg('blk', 'Черный замок', '<p>Замок.</p>'), pg('elk', 'Ёлка', '<p>Дерево.</p>'));
      bk.pages.push(pg('aaa', 'Аа Родитель', '<p>Ветка.</p>'), pg('aab', 'Ребенок', '<p>Лист.</p>', { parent: 'aaa' }));
      L.save();
      await L.flush();
      return bk.id;
    });
    return { p, bid };
  };
  try {
    // ================= 1440 =================
    {
      const { p, bid } = await start({ width: 1440, height: 900 });
      await p.evaluate(id => VTT.go('lore', { loreBook: id, lorePage: null }), bid);
      await p.waitForTimeout(700);
      await p.$eval('.lr-l', e => (e.scrollTop = 2500));
      await p.waitForTimeout(100);
      // страница посередине видимой части списка
      const pick = await p.evaluate(() => {
        const L = document.querySelector('.lr-l').getBoundingClientRect();
        const x = [...document.querySelectorAll('.lr-list [data-lp]')].find(e => {
          const r = e.getBoundingClientRect();
          return r.top > L.top + L.height / 2 && r.bottom < L.bottom;
        });
        return x && x.dataset.lp;
      });
      const st0 = await p.$eval('.lr-l', e => e.scrollTop);
      await p.click(`.lr-list [data-lp="${pick}"]`);
      await p.waitForTimeout(500);
      const st1 = await p.$eval('.lr-l', e => e.scrollTop);
      ok('список не прыгает наверх после открытия страницы', Math.abs(st1 - st0) < 4 && st1 > 1000, st0 + ' → ' + st1);
      ok('открытая страница выделена в списке', await p.$eval(`.lr-list [data-lp="${pick}"]`, e => e.classList.contains('on')));
      // переход по ссылке на странице: новая открытая страница видна в списке
      await p.$eval('.lr-l', e => (e.scrollTop = 0));
      await p.click('.lr-m a[data-lk]');
      await p.waitForTimeout(500);
      const vis = await p.evaluate(() => {
        const L = document.querySelector('.lr-l').getBoundingClientRect(),
          r = document.querySelector('.lr-list .on').getBoundingClientRect();
        return r.top >= L.top && r.bottom <= L.bottom;
      });
      ok('после перехода по ссылке открытая страница видна в списке', vis);
      const last = await p.$eval('.lr-list .on', e => e.dataset.lp);
      // свернуть ветку
      await p.$eval('.lr-l', e => (e.scrollTop = 0));
      await p.click('[data-lfold="aaa"]');
      await p.waitForTimeout(300);
      ok('ветка свернута', !(await p.$('.lr-list [data-lp="aab"]')));
      await p.$eval('.lr-list .on', e => e.scrollIntoView({ block: 'center' }));
      await p.waitForTimeout(200);
      const keepTop = await p.$eval('.lr-l', e => e.scrollTop);
      await p.waitForTimeout(700);
      // перезапуск: книга открывается на последней странице, с той же прокруткой и свернутой веткой
      await p.reload();
      await p.waitForTimeout(1300);
      await p.evaluate(() => VTT.go('lore'));
      await p.waitForTimeout(600);
      await p.click(`[data-lgo="${bid}"]`);
      await p.waitForTimeout(700);
      const on = await p.$eval('.lr-list .on', e => e.dataset.lp).catch(() => null);
      ok('после перезапуска открыта последняя страница книги', on === last, on + ' / ' + last);
      ok('после перезапуска ветка все еще свернута', !(await p.$('.lr-list [data-lp="aab"]')));
      const st2 = await p.$eval('.lr-l', e => e.scrollTop);
      if (process.env.MSC_DBG)
        console.log(
          await p.evaluate(async () => JSON.stringify((await api.kvGet('lore:ui')).scroll)),
          await p.$eval('.lr-l', e => [e.scrollHeight, e.clientHeight])
        );
      ok('прокрутка списка помнится', keepTop > 500 && Math.abs(st2 - keepTop) < 80, keepTop + ' / ' + st2);

      // поиск: «ё» = «е», регистр не важен
      const q = async s => {
        await p.fill('.lr-q', s);
        await p.waitForTimeout(450);
        return p.$$eval('.lr-list [data-lp] b', a => a.map(x => x.textContent));
      };
      ok('лор: «чёрн» находит «Черный замок»', (await q('чёрн')).includes('Черный замок'));
      ok('лор: «ЕЛКА» находит «Ёлка»', (await q('ЕЛКА')).includes('Ёлка'));

      // граф: поиск сужает граф
      await q('Страница 01');
      await p.click('[data-lgraph="1"]');
      await p.waitForTimeout(800);
      const nq = Number(await p.getAttribute('.lg-box', 'data-nodes'));
      ok('граф: поиск по книге действует и на граф', nq >= 10 && nq <= 12, 'узлов ' + nq);
      await p.fill('.lr-q', '');
      await p.waitForTimeout(1200);
      const G = await p.evaluate(() => {
        const box = document.querySelector('.lg-box'),
          g = box._g,
          out = g.N.filter(n => {
            const x = n.x * g.view.s + g.view.x,
              y = n.y * g.view.s + g.view.y;
            return x < 0 || x > g.W || y < 0 || y > g.H;
          }).length;
        return { n: g.N.length, out, labels: Number(box.dataset.labels) };
      });
      ok('граф большой книги вписан в полотно (верх не обрезан)', G.n > 200 && G.out === 0, JSON.stringify(G));
      ok('граф: подписи не у всех узлов (не налезают)', G.labels > 0 && G.labels < G.n, G.labels + ' из ' + G.n);
      // подписи не перекрываются: рамки подписей проверяются по самой отрисовке нельзя — проверяем, что при приближении их больше
      const box = await p.$('.lg-box canvas'),
        bb = await box.boundingBox();
      await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
      for (let i = 0; i < 8; i++) await p.mouse.wheel(0, -200);
      await p.waitForTimeout(300);
      const lz = Number(await p.getAttribute('.lg-box', 'data-labels'));
      ok('граф: при приближении подписей больше', lz > G.labels, G.labels + ' → ' + lz);
      await p.click('[data-lgfit]');
      // соседи открытой страницы
      await p.evaluate(id => VTT.go('lore', { loreBook: id, lorePage: 'p050' }), bid);
      await p.waitForTimeout(600);
      await p.click('[data-lgraph="1"]');
      await p.waitForTimeout(600);
      await p.check('[data-lgf="near"]');
      await p.waitForTimeout(600);
      const nn = Number(await p.getAttribute('.lg-box', 'data-nodes'));
      ok('граф: «только соседи открытой страницы»', nn === 3, 'узлов ' + nn);

      // Ctrl+K: «ё» = «е»
      await p.keyboard.press('Escape');
      await p.keyboard.press('Control+k');
      await p.waitForSelector('.jp-q');
      await p.fill('.jp-q', 'чёрный');
      await p.waitForTimeout(300);
      const j1 = await p.$$eval('.jp-l b', a => a.map(x => x.textContent));
      await p.fill('.jp-q', 'ЕЛКА');
      await p.waitForTimeout(300);
      const j2 = await p.$$eval('.jp-l b', a => a.map(x => x.textContent));
      ok(
        'Ctrl+K: «чёрный» и «ЕЛКА» находят страницы',
        j1.includes('Черный замок') && j2.includes('Ёлка'),
        j1.join(',') + ' | ' + j2.join(',')
      );
      await p.keyboard.press('Escape');
    }
    // ================= 390 =================
    {
      const { p, bid } = await start({ width: 390, height: 844 });
      await p.evaluate(id => VTT.go('lore', { loreBook: id, lorePage: null }), bid);
      await p.waitForTimeout(700);
      await p.$eval('.lr-list [data-lp="p150"]', e => e.scrollIntoView({ block: 'center' }));
      await p.waitForTimeout(200);
      const y0 = await p.evaluate(() => scrollY);
      await p.click('.lr-list [data-lp="p150"]');
      await p.waitForTimeout(600);
      const s = await p.evaluate(() => ({
        list: getComputedStyle(document.querySelector('.lr-l')).display,
        top: Math.round(document.querySelector('.lr-m').getBoundingClientRect().top),
        h: document.querySelector('.lr-m h2, .lr-m h1, .lr-m .lr-ttl') ? 1 : 0,
        back: getComputedStyle(document.querySelector('.lr-back')).display,
      }));
      ok('390: открытая страница видна сразу, вместо списка', s.list === 'none' && s.top >= 0 && s.top < 844 / 2, JSON.stringify(s));
      ok('390: есть кнопка «← Список страниц»', s.back !== 'none');
      ok('390: на экране текст открытой страницы', /Дальше/.test(await p.textContent('.lr-m')));
      await p.click('.lr-back');
      await p.waitForTimeout(600);
      const y1 = await p.evaluate(() => scrollY),
        lv = await p.$eval('.lr-l', e => getComputedStyle(e).display);
      ok('390: назад — список на том же месте', lv !== 'none' && Math.abs(y1 - y0) < 60, y0 + ' / ' + y1);
      ok('390: нет сдвига вбок', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
  } catch (e) {
    ok('сценарий', false, e.message.split('\n').slice(0, 6).join(' '));
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `НЕ ПРОШЛО: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
