// Лор и хроника (0.034): секреты в странице лора, граф ссылок, улики по правилу трех улик, оракул и часы прогресса.
// Запуск (нужен сервер): node tools/tests/lrx1.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    // ---------- данные: кампания с тремя страницами, идущей сессией и нитью ----------
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Туманы');
      const pg = (id, title, html, extra = {}) => ({ id, title, cat: bk.cats[0], html, tags: [], img: '', gm: false, ...extra });
      bk.pages.push(
        pg('t1', 'Таверна', '<p>Шумное место у [[Мост|моста]].</p><p>Хозяин — шпион барона.</p>', { ptype: 'place', tags: ['город'] }),
        pg('t2', 'Мост', '<p>Старый мост.</p>', { ptype: 'place' }),
        pg('t3', 'Сирота', '<p>Ни на кого не ссылается.</p>', { ptype: 'person' })
      );
      bk.chron = {
        sess: [{ id: 's1', n: 1, title: 'Сессия 1', status: 'playing', html: '<p>Начали.</p>', gm: '', min: 0 }],
        threads: [{ id: 'th1', title: 'Кто отравил колодец', status: 'active', tension: 2, text: '', refs: [] }],
      };
      L.save();
      // окно игроков в браузере получает показ через BroadcastChannel — слушаем его
      window.__ho = [];
      new BroadcastChannel('vtt-table').onmessage = e => e.data && e.data.handout && window.__ho.push(e.data.handout);
      api.saveText = async (n, t) => (window.__md = t);
      VTT.go('lore', { loreBook: bk.id, lorePage: 't1' });
      return bk.id;
    });
    await p.waitForTimeout(900);

    // ---------- 1. секрет ----------
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(300);
    // курсор во второй абзац и кнопка «Секрет»
    await p.evaluate(() => {
      const el = document.querySelectorAll('.lr-ed p')[1],
        r = document.createRange();
      r.setStart(el.firstChild, 3);
      r.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await p.click('[data-lfmt="secret"]');
    await p.waitForTimeout(200);
    const raw = await p.evaluate(b => {
      const x = VTT.Lore.book(b).pages.find(q => q.id === 't1');
      return { html: x.html, sec: Object.values(x.secrets || {}) };
    }, bid);
    ok(
      'секрет: текст ушел из p.html, осталась пустая метка',
      raw.sec.length === 1 && /шпион/.test(raw.sec[0].html) && !/шпион/.test(raw.html) && /data-secret/.test(raw.html),
      raw.html
    );
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(300);
    ok('секрет: ведущий видит блок с пометкой и кнопкой', !!(await p.$('.lr-v .lr-sec [data-lsecopen]')));
    await p.click('[data-lshow="1"]');
    await p.waitForTimeout(400);
    let ho = await p.evaluate(() => window.__ho.slice(-1)[0]);
    ok('секрет: «Игрокам» не отправляет закрытый секрет', ho && /Шумное/.test(ho.html) && !/шпион/.test(ho.html), ho && ho.html);
    await p.click('.lr-l [data-lbook]');
    await p.waitForTimeout(400);
    await p.click('[data-lexp="mdp"]');
    await p.waitForTimeout(300);
    const md = await p.evaluate(() => window.__md || '');
    ok('секрет: Markdown для игроков без закрытого секрета', /Шумное/.test(md) && !/шпион/.test(md));
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 't1' }), bid);
    await p.waitForTimeout(500);
    await p.click('[data-lsecopen]');
    await p.waitForTimeout(400);
    await p.click('[data-lshow="1"]');
    await p.waitForTimeout(400);
    ho = await p.evaluate(() => window.__ho.slice(-1)[0]);
    ok('секрет: после «Открыть секрет» игроки его видят', ho && /шпион/.test(ho.html), ho && ho.html);
    const sh = await p.evaluate(b => VTT.Lore.book(b).chron.sess[0].html, bid);
    ok('секрет: раскрытие записано в итоги идущей сессии', /Раскрыто:.*Таверна.*шпион/.test(sh), sh);

    // ---------- 2. граф ссылок ----------
    await p.click('[data-lgraph="1"]');
    await p.waitForTimeout(500);
    const g = await p.evaluate(() => {
      const x = document.querySelector('.lg-box'),
        cv = x && x.querySelector('canvas');
      return x && { ...x.dataset, w: cv.width, orph: document.querySelector('.lg-orph') && document.querySelector('.lg-orph').textContent };
    });
    ok('граф: узлы и ребра', g && g.nodes === '3' && g.edges === '1' && g.w > 0, JSON.stringify(g));
    ok('граф: сирота выделена', g && g.orphans === '1' && /Сирота/.test(g.orph || ''), g && g.orph);
    await p.selectOption('[data-lgf="type"]', 'place');
    await p.waitForTimeout(300);
    ok('граф: фильтр по типу', (await p.getAttribute('.lg-box', 'data-nodes')) === '2');
    await p.selectOption('[data-lgf="type"]', '');
    await p.waitForTimeout(300);
    await p.click('.lg-orph [data-lgp]');
    await p.waitForTimeout(400);
    ok('граф: щелчок по сироте открывает страницу', /Сирота/.test(await p.textContent('.lr-h h2')));

    // ---------- 3. улики ----------
    await p.evaluate(b => VTT.go('chron', { chronBook: b, chronSec: 'plan' }), bid);
    await p.waitForTimeout(700);
    await p.click('[data-thedit="th1"]');
    await p.waitForTimeout(200);
    await p.click('[data-cl^="add|th1"]');
    await p.waitForTimeout(200);
    await p.fill('[data-clf^="th1|"]', 'Отравитель — аптекарь');
    for (let i = 0; i < 2; i++) {
      await p.click('[data-cl^="kadd|th1|"]');
      await p.waitForTimeout(150);
    }
    ok('улики: при двух уликах предупреждение', /Улик 2 из 3/.test(await p.textContent('.cl-box')));
    const sel = await p.$$('select[data-cuf$="|ref"]');
    await sel[0].selectOption(`p:${bid}/t2`);
    await p.waitForTimeout(200);
    await p.click('[data-cl^="kadd|th1|"]');
    await p.waitForTimeout(150);
    ok('улики: при трех предупреждения нет', !(await p.$('.cl-box .cl-warn')));
    await p.click('[data-thdone="1"]');
    await p.waitForTimeout(200);
    await p.check('.cl-card input[data-cuf$="|found"]');
    await p.waitForTimeout(300);
    const prog = await p.textContent('.ch-th .cl-prog');
    ok('улики: прогресс на нити', /найдено 1 из 3/.test(prog) && /выводов на руках 1 из 1/.test(prog), prog);
    ok('улики: ссылка на страницу лора', /Мост/.test(await p.textContent('.cl-card .cl-at')));

    // ---------- 4. оракул и часы ----------
    await p.click('[data-cs="play"]');
    await p.waitForTimeout(300);
    await p.fill('[data-orq]', 'Стража уже здесь?');
    await p.selectOption('[data-orl]', 'high');
    await p.waitForTimeout(200);
    await p.click('[data-pl="ask"]');
    await p.waitForTimeout(400);
    const or = await p.evaluate(b => VTT.Lore.book(b).chron.oracle[0], bid);
    ok(
      'оракул: ответ записан в журнал',
      or && or.q === 'Стража уже здесь?' && or.lk === 'high' && or.roll >= 1 && or.roll <= 100 && /^(да|нет)/.test(or.res),
      JSON.stringify(or)
    );
    ok('оракул: ответ виден в журнале раздела', (await p.textContent('.or-log')).includes(or.res));
    await p.click('[data-pl="cnew"]');
    await p.waitForTimeout(200);
    await p.selectOption('select[data-ckf$="|seg"]', '6');
    await p.waitForTimeout(200);
    await p.click('[data-clk$="|2"]');
    await p.waitForTimeout(200);
    let ck = await p.evaluate(b => VTT.Lore.book(b).chron.clocks[0], bid);
    ok('часы: щелчок по третьей доле закрашивает три из шести', ck.seg === 6 && ck.fill === 3, JSON.stringify(ck));
    ok('часы: закрашено на рисунке', (await p.$$('.ck-w.on')).length === 3);
    await p.click('[data-clk$="|2"]');
    await p.waitForTimeout(200);
    ck = await p.evaluate(b => VTT.Lore.book(b).chron.clocks[0], bid);
    ok('часы: повторный щелчок снимает последнюю долю', ck.fill === 2);
    const api = await p.evaluate(b => {
      const L = VTT.Chron.clocks(b),
        s = VTT.Chron.clockSet(b, L[0].id, 6);
      return { n: L.length, fill: s.fill, svg: VTT.Chron.clockSVG(s).match(/ck-w on/g).length };
    }, bid);
    ok('часы: Chron.clocks и clockSet для стола', api.n === 1 && api.fill === 6 && api.svg === 6, JSON.stringify(api));
  } catch (e) {
    ok('сценарий без исключений', false, e.message);
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ОШИБОК: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
