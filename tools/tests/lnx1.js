// Лор по разбору vvd.world (13.12.2026): другие имена страниц и ссылки по падежам, упоминания без ссылки.
// Запуск (нужен сервер): node tools/tests/lnx1.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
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
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Скалы');
      const pg = (id, title, html, extra = {}) => ({ id, title, cat: bk.cats[0], html, tags: [], img: '', gm: false, ...extra });
      bk.pages.push(
        pg('k1', 'Кабестан', '<p>Город на скале.</p>', { aliases: ['Город-на-Скале'] }),
        pg('k2', 'Гильдия воров', '<p>Сидят в [[Кабестана|Кабестане]], у них [[Город-на-Скале]].</p>'),
        pg('k3', 'Дневник', '<p>Мы прибыли в Кабестан, потом говорили с гильдией воров.</p>'),
        pg('k4', 'Тайник', '<p>Только ведущему.</p>', { gm: true, aliases: ['Тайное имя'] }),
        pg('k5', 'Слухи', '<p>Говорят про [[Тайное имя]] и [[Кабестаном|город]].</p>')
      );
      L.save();
      VTT.go('lore', { loreBook: bk.id, lorePage: 'k3' });
      return bk.id;
    });
    await p.waitForTimeout(900);
    // ---------- 1. ссылки по падежам и другим именам ----------
    const r1 = await p.evaluate(b => {
      const L = VTT.Lore;
      return {
        a: (L.resolve(b, 'Кабестана') || {}).id,
        b: (L.resolve(b, 'Город-на-Скале') || {}).id,
        c: (L.resolve(b, 'гильдией воров') || {}).id,
        d: (L.resolve(b, 'Кабестанский') || {}).id || '',
      };
    }, bid);
    ok('ссылка по падежу и другому имени', r1.a === 'k1' && r1.b === 'k1' && r1.c === 'k2' && !r1.d, JSON.stringify(r1));
    // ---------- 2. тихие ссылки на странице и «Сделать ссылками» ----------
    const soft = await p.$$eval('.lr-v a.lk.soft', A => A.map(a => a.textContent + '>' + a.dataset.lk));
    ok(
      'упоминания без ссылки видны пунктиром',
      soft.includes('Кабестан>Кабестан') && soft.includes('гильдией воров>Гильдия воров'),
      soft.join(', ')
    );
    await p.click('[data-lsoft]');
    await p.waitForTimeout(300);
    const h3 = await p.evaluate(b => VTT.Lore.book(b).pages.find(x => x.id === 'k3').html, bid);
    ok('«Сделать ссылками» пишет [[…]] с формой', /\[\[Кабестан\]\]/.test(h3) && /\[\[Гильдия воров\|гильдией воров\]\]/.test(h3), h3);
    // ---------- 3. обратные ссылки по падежу и упоминания без ссылки ----------
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 'k1' }), bid);
    await p.waitForTimeout(500);
    const bl = await p.$$eval('h4', H => {
      const h = H.find(x => x.textContent === 'Ссылаются сюда');
      return h ? h.nextElementSibling.textContent : '';
    });
    ok('«Ссылаются сюда» видит ссылки по падежу и другому имени', /Гильдия воров/.test(bl) && /Слухи/.test(bl) && /Дневник/.test(bl), bl);
    await p.evaluate(b => {
      const x = VTT.Lore.book(b).pages.find(y => y.id === 'k3');
      x.html = '<p>Снова в Кабестане.</p>';
    }, bid);
    await p.click('[data-lmentq]');
    await p.waitForTimeout(300);
    const ment = await p.$$eval('.lr-ment li', L => L.map(x => x.textContent));
    ok(
      '«Найти упоминания без ссылки» — по падежу',
      ment.some(x => /Дневник/.test(x)),
      ment.join(' | ')
    );
    await p.click('[data-lment="k3"]');
    await p.waitForTimeout(300);
    const h3b = await p.evaluate(b => VTT.Lore.book(b).pages.find(x => x.id === 'k3').html, bid);
    ok('упоминание на другой странице стало ссылкой', /\[\[Кабестан\|Кабестане\]\]/.test(h3b), h3b);
    // ---------- 4. поле «Другие имена» ----------
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(300);
    await p.fill('[data-lf="aliases"]', 'Город-на-Скале, Кабестан, город-на-скале ; Скальный город');
    await p.waitForTimeout(200);
    const al = await p.evaluate(b => VTT.Lore.book(b).pages.find(x => x.id === 'k1').aliases, bid);
    ok('другие имена: без повторов и без названия', JSON.stringify(al) === '["Город-на-Скале","Скальный город"]', JSON.stringify(al));
    // ---------- 5. игрокам: ссылки названием, другие имена не уходят ----------
    const pb = await p.evaluate(async b => {
      const { playersBook } = await import('./net-lore.js');
      return playersBook(VTT.Lore.book(b), {}, []);
    }, bid);
    const g = pb.pages.find(x => x.id === 'k2'),
      s = pb.pages.find(x => x.id === 'k5');
    ok(
      'копия игроков: ссылки по другим именам и падежам — названием, без других имен',
      /\[\[Кабестан\|Кабестане\]\]/.test(g.html) &&
        /\[\[Кабестан\|Город-на-Скале\]\]/.test(g.html) &&
        !JSON.stringify(pb).includes('aliases'),
      g.html
    );
    ok(
      'ссылка на страницу ведущего у игрока не раскрывает ее название',
      /\[\[Тайное имя\]\]/.test(s.html) && !JSON.stringify(pb).includes('Тайник'),
      s.html
    );

    // ---------- 6. история версий страницы ----------
    await p.click('[data-ledit="0"]');
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 'k2' }), bid);
    await p.waitForTimeout(400);
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(300);
    await p.evaluate(() => {
      const ed = document.querySelector('.lr-ed');
      ed.innerHTML = '<p>Новый текст гильдии.</p>';
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.waitForTimeout(300);
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(300);
    await p.click('[data-lhist0]');
    await p.waitForTimeout(400);
    const vl = await p.$$eval('.ver-l li', L => L.map(x => x.textContent.replace(/\s+/g, ' ')));
    ok(
      'история: снимок перед правкой, автор — ведущий',
      vl.length === 1 && /перед правкой/.test(vl[0]) && /автор: ведущий/.test(vl[0]),
      vl.join(' | ')
    );
    await p.click('.ver-l [data-lh="view"]');
    await p.waitForTimeout(200);
    const vv = await p.textContent('.lh-v');
    ok('история: «Посмотреть» показывает прежний текст', /Сидят в/.test(vv), vv.slice(0, 120));
    await p.click('.ver-l [data-lh="back"]');
    await p.waitForTimeout(500);
    const back = await p.evaluate(b => VTT.Lore.book(b).pages.find(x => x.id === 'k2').html, bid);
    ok('история: «Вернуть» возвращает текст', /Сидят в/.test(back), back);
    const n2 = await p.evaluate(async () => (await api.histGet('lore-k2')).length);
    ok('история: текущий текст перед возвратом сохранен отдельно', n2 === 2, 'версий: ' + n2);
    // ---------- 7. история записки партии: правка игрока по сети ----------
    const nh = await p.evaluate(async b => {
      const B = VTT.Lore.book(b),
        PN = VTT.PNotes || window.G$?.PNotes;
      const r = [];
      // записка ведущего, которую правят все
      await PN.apply(
        { who: 'Вася', act: 'new', title: 'Улики', html: '<p>Первая улика.</p>', own: { see: 'all', edit: 'all' } },
        b,
        (ok, t, m) => r.push(m)
      );
      const id = r[0].nid,
        n = B.pages.find(x => x.id === id);
      await PN.apply({ who: 'Петя', act: 'put', nid: id, base: n.rev, html: '<p>Вторая улика.</p>' }, b, () => {});
      const L = await api.histGet('lore-' + id);
      return { html: n.html, L: L.map(v => [v.kind, v.by, JSON.parse(v.j).html]) };
    }, bid);
    ok(
      'история записки: перед правкой Пети — версия Васи',
      nh.L.length === 1 && nh.L[0][1] === 'Вася' && /Первая/.test(nh.L[0][2]) && /Вторая/.test(nh.html),
      JSON.stringify(nh)
    );

    // ---------- 8. заметка на карте стола со страницей лора ----------
    await p.evaluate(b => {
      const x = VTT.Lore.book(b).pages.find(y => y.id === 'k1');
      x.html = '<p>Город на скале.</p><div data-secret="s1"></div>';
      x.secrets = { s1: { html: '<p>Под городом — пещеры контрабандистов.</p>', open: false } };
      VTT.Lore.save();
    }, bid);
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    await p.evaluate(b => {
      VTT.Table._dbg().store.camp = b;
    }, bid);
    const at = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const d = VTT.Table._dbg(),
            r = document.querySelector('.tb-cv').getBoundingClientRect();
          return [r.left + d.view.x + x * d.view.s, r.top + d.view.y + y * d.view.s];
        },
        [x, y]
      );
    await p.click('[data-ttool="note"]');
    await p.mouse.click(...(await at(400, 400)));
    await p.waitForTimeout(300);
    await p.click('.tb-note [data-tnlore="pick"]');
    await p.waitForTimeout(300);
    await p.fill('.mdl.ask .tpl-name', 'Город-на');
    await p.waitForTimeout(150);
    await p.click('.mdl.ask [data-lp]');
    await p.waitForTimeout(300);
    const nt = await p.evaluate(() => JSON.parse(JSON.stringify(VTT.Table._dbg().sc.notes[0])));
    ok(
      'заметка связана со страницей, название — по странице',
      nt.lore && nt.lore.page === 'k1' && nt.title === 'Кабестан',
      JSON.stringify(nt)
    );
    ok(
      'карточка ведущего: «Открыть», «Другая страница», «Отвязать»',
      !!(await p.$('.tb-note [data-tnlore="open"]')) && !!(await p.$('.tb-note [data-tnlore="off"]'))
    );
    // заметку видят игроки
    await p.uncheck('.tb-note [data-tnf="gm"]');
    await p.click('.tb-note [data-tnx]');
    await p.waitForTimeout(200);
    await p.hover('.tb-pin');
    await p.waitForTimeout(600);
    const pv = await p.textContent('#lkPv').catch(() => '');
    ok(
      'наведение на булавку — превью страницы без секрета',
      /Кабестан/.test(pv) && /Город на скале/.test(pv) && !/контрабандист/.test(pv),
      pv
    );
    // перетаскивание записи из «Журналов» на карту — заметка со ссылкой
    const dropped = await p.evaluate(async b => {
      const B = VTT.Lore.book(b),
        pg = B.pages.find(x => x.id === 'k2'),
        cv = document.querySelector('.tb-cv'),
        r = cv.getBoundingClientRect(),
        dt = new DataTransfer();
      dt.setData('text/vtt-lore', JSON.stringify({ book: b, page: pg.id, title: pg.title }));
      cv.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: r.left + 200, clientY: r.top + 200, bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      const n = VTT.Table._dbg().sc.notes.find(x => x.lore && x.lore.page === 'k2');
      document.querySelector('.tb-note [data-tnx]') && document.querySelector('.tb-note [data-tnx]').click();
      return n ? n.title : '';
    }, bid);
    ok('запись лора, брошенная на карту, — заметка со ссылкой', dropped === 'Гильдия воров', dropped);
    await p.evaluate(() => VTT.Table.save && VTT.Table.save());
    await p.waitForTimeout(400);
    // окно игроков: текст страницы — без закрытого секрета
    const pl = await p.context().newPage();
    pl.on('pageerror', e => errs.push('PL ' + e.message));
    await pl.goto(URL.replace(/index\.html.*$/, 'index.html') + '?player=1');
    await pl.waitForTimeout(1500);
    const plPins = await pl.$$eval('.tb-pin', L => L.map(x => x.textContent));
    await pl.click('.tb-pin:has-text("Кабестан")').catch(() => {});
    await pl.waitForTimeout(600);
    const plTxt = await pl.textContent('.tb-note').catch(() => '');
    ok(
      'игрок читает страницу заметки без закрытого секрета',
      /Город на скале/.test(plTxt) && !/контрабандист/.test(plTxt),
      plPins.join(',') + ' | ' + plTxt.slice(0, 160)
    );
    await pl.close();

    // ---------- 9. путешествие: ночевки, прибытие, транспорт на отрезке ----------
    await p.evaluate(() => api.charSave({ id: 'tv-a', name: 'Странник', system: 'fom2', data: {} }));
    await p.evaluate(() => (VTT.Table._dbg().store.camp = ''));
    await p.click('[data-tui="left"]').catch(() => {});
    await p.waitForTimeout(300);
    await p.click('[data-taddp]');
    await p.waitForTimeout(500);
    await p.evaluate(() => (document.querySelector('.tv').open = true));
    const P1 = await p.evaluate(() => {
      const TS = VTT.Table._dbg().ts,
        t = TS.sc.tokens.find(q => q.party),
        c = VTT.Table.kit.cell(),
        [x, y] = VTT.Table.kit.tc(t);
      TS.sc.tvMi = 10;
      TS.sc.tvUnit = 'mi';
      t.tv.mph = 3;
      t.tv.dayMax = 8;
      t.tv.dayH = 0;
      // 100 миль пешком, затем 200 миль кораблем 4 мили в час круглые сутки
      t.tv.route = [
        [x + 10 * c, y],
        [x + 30 * c, y, 'ship'],
      ];
      t.tv.tr = { ship: { mph: 4, h: 24 } };
      TS.tvHour = 8;
      return VTT.Table.kit.travel.plan(t, 8);
    });
    // пешком 33⅓ ч по 8 ч в день: 4 ночевки, к пристани день 5 в 8:20; дальше 50 ч без ночевок — день 7, 10:20
    ok(
      'план пути: ночевки и прибытие с кораблем на втором отрезке',
      P1.nights.length === 4 && P1.day === 7 && Math.abs(P1.hour - 10.333) < 0.02 && Math.abs(P1.move - 83.333) < 0.02,
      JSON.stringify({ n: P1.nights.length, day: P1.day, hour: P1.hour, move: P1.move })
    );
    await p.evaluate(() => VTT.Table._dbg().panel());
    await p.waitForTimeout(300);
    const lt = await p.textContent('[data-tvleft]');
    ok('строка пути: ночевки и «прибытие: день 7, утром»', /ночевок: 4/.test(lt) && /прибытие: день 7, утром \(около 10 ч\)/.test(lt), lt);
    if (process.env.LNX_SHOT) await p.screenshot({ path: process.env.LNX_SHOT });
    const legs = await p.$$eval('[data-tvf^="leg|"]', L => L.map(s => s.value));
    ok('отрезки маршрута со своим транспортом', legs.join(',') === ',ship' && !!(await p.$('[data-tvf="trm|ship"]')), legs.join(','));
    // транспорт отрезка меняется в панели
    await p.selectOption('[data-tvf="leg|0"]', 'horse');
    await p.waitForTimeout(300);
    const lt2 = await p.textContent('[data-tvleft]');
    ok('без скорости транспорта — просьба задать ее', /Задай скорость транспорта «Верхом»/.test(lt2), lt2);

    // ---------- 10. «Как видит игрок» ----------
    await p.evaluate(b => {
      const B = VTT.Lore.book(b);
      B.pages.find(x => x.id === 'k5').html = '<p>Говорят про [[Тайное имя]] и [[Кабестаном|город]].</p><div data-secret="z"></div>';
      B.pages.find(x => x.id === 'k5').secrets = { z: { html: '<p>Барон — вор.</p>', open: false } };
      B.pages.find(x => x.id === 'k5').pf = { '': ['x'] };
      VTT.go('lore', { loreBook: b, lorePage: 'k5' });
    }, bid);
    await p.waitForTimeout(600);
    await p.click('[data-lpview="1"]');
    await p.waitForTimeout(300);
    const pv5 = await p.evaluate(() => {
      const v = document.querySelector('.lr-pview');
      return {
        t: v ? v.textContent : '',
        miss: [...document.querySelectorAll('.lr-pview .lk.miss')].map(x => x.textContent),
        ok: [...document.querySelectorAll('.lr-pview a.lk')].map(x => x.textContent),
      };
    });
    ok(
      '«Как видит игрок»: без секрета, скрытое перечислено, ссылка на страницу ведущего — без страницы',
      /Так страницу видят игроки/.test(pv5.t) &&
        !/Барон/.test(pv5.t) &&
        /закрытые секреты \(1\)/.test(pv5.t) &&
        pv5.miss.includes('Тайное имя') &&
        pv5.ok.includes('город'),
      JSON.stringify(pv5)
    );
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 'k4' }), bid);
    await p.waitForTimeout(400);
    ok('«Как видит игрок» у страницы ведущему', /Игроки эту страницу не видят/.test(await p.textContent('.lr-pview')));
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL ${bad} из ${res.length}` : `ALL OK ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
