// bst1: бестиарий и НПС на столе (просьба автора 13.12.2026, «как в Ведьмаке 3»). Ведущий: существа мира и кампании,
// группы по типам и их переименование, «Уязвим к» (метки, из черт Vulnerability листа GURPS), «На стол» — новая копия
// твари (заготовка) и один токен НПС, «В бестиарий» с токена, перетаскивание на карту. Игрокам — только открытое и только
// отмеченные части (копия книги playersBook: скрытая запись, скрытая группа, картинка, закрытый секрет не уходят).
// Записи игроков — записки партии nk 'bst' (поля чистит ведущий). Экспорт → импорт без потерь, проверка файла.
// Снимки 1440 и 390 в двух темах — notes/shots/bst1-*.png.
// Запуск (нужен сервер на 8765): node tools/tests/bst1.js
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', '..', 'notes', 'shots');
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : typeof info === 'string' ? info : JSON.stringify(info));
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|404/.test(m.text()) && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1300);
  // кампания GURPS с миром из комплекта (в мире уже есть страницы «Существа»)
  const camp = await p.evaluate(async () => {
    await VTT.Lore.load();
    const S = await VTT.Lore.stdBook('wow'),
      B = VTT.Lore.newCampaign('Поход', 'gurps4');
    B.parent = S.id;
    VTT.Lore.persist();
    return B.id;
  });
  const openTable = async () => {
    await p.evaluate(c => VTT.go('table', { tableCamp: c }), camp);
    await W(1500);
    await p.click('[data-ttab="journal"]');
    await W(400);
  };
  await openTable();
  ok('кнопка «Бестиарий» во вкладке «Журналы»', !!(await p.$('[data-bstopen]')));
  await p.click('[data-bstopen]');
  await W(700);
  const E = () =>
    p.evaluate(() =>
      VTT.Bestiary.entries().map(e => ({
        id: e.id,
        title: e.title,
        grp: e.grp,
        kind: e.kind,
        world: !!e.world,
        pub: e.pub,
        by: e.by,
        vuln: e.vuln.map(v => v.t),
      }))
    );
  let L = await E();
  ok('существа мира из «Лора» в бестиарии', L.filter(e => e.world).length >= 5, L.filter(e => e.world).length);
  ok('группы по типам ставятся сами', new Set(L.map(e => e.grp)).size >= 2, [...new Set(L.map(e => e.grp))]);
  // ---------- новая запись ----------
  await p.click('[data-bstnew="beast"]');
  await W(300);
  await p.fill('[data-bstf="title"]', 'Упырь');
  await p.press('[data-bstf="title"]', 'Tab');
  await W(300);
  await p.fill('[data-bstvin]', 'Серебро');
  await p.click('[data-bstvadd]');
  await W(300);
  L = await E();
  let u = L.find(e => e.title === 'Упырь');
  ok('новое существо: группа «Нежить» сама, уязвимость', u && u.grp === 'Нежить' && u.vuln.join() === 'Серебро', u);
  ok('новая запись скрыта от игроков', u && !u.pub);
  const uid = u.id;
  // ---------- группы ----------
  await p.click('[data-bstgrp]');
  await W(300);
  await p.fill('[data-bstgren="Нежить"]', 'Мертвецы');
  await p.press('[data-bstgren="Мертвецы"], [data-bstgren="Нежить"]', 'Enter').catch(() => {});
  await p.dispatchEvent('[data-bstgren="Нежить"]', 'change').catch(() => {});
  await W(300);
  L = await E();
  u = L.find(e => e.id === uid);
  ok('переименование группы меняет запись', u.grp === 'Мертвецы', u.grp);
  await p.click('[data-bstgrp]');
  // ---------- «На стол»: простой токен, заготовка (копии), НПС (один) ----------
  await p.click(`[data-bstsel="${uid}"]`);
  await W(200);
  await p.click('[data-bstspawn]');
  await W(400);
  const toks = () =>
    p.evaluate(() => VTT.Table._dbg().sc.tokens.map(t => ({ id: t.id, name: t.name, charId: t.charId || '', from: t.from || '' })));
  ok(
    '«На стол» без заготовки — простой токен',
    (await toks()).some(t => t.name === 'Упырь')
  );
  // статист → «В бестиарий» → две копии
  const mk = await p.evaluate(() => {
    const T = VTT.Table.kit,
      t = T.addToken({ name: 'Волк', hp: { v: 8, max: 8 }, tags: ['зверь'], size: 1 }, [300, 300]);
    return t.id;
  });
  await p.evaluate(id => {
    const t = VTT.Table._dbg().sc.tokens.find(x => x.id === id);
    VTT.Table._dbg().ts.sel = t;
    VTT.Table.openAll();
    VTT.Table.kit.panel();
  }, mk);
  await p.click('[data-ttab="token"]').catch(() => {});
  await W(300);
  ok('кнопка «В бестиарий» в панели токена', !!(await p.$('[data-bstfrom]')));
  await p.$eval('[data-bstfrom]', x => x.click());
  await W(500);
  L = await E();
  const wolf = L.find(e => e.title === 'Волк');
  ok('статист занесен: заготовка, группа «Звери»', wolf && wolf.grp === 'Звери', wolf);
  await p.click('[data-bstspawn]');
  await W(300);
  await p.click('[data-bstspawn]');
  await W(300);
  let T = await toks();
  const wolves = T.filter(t => /^Волк/.test(t.name) && t.from);
  ok(
    'тварь ставится новой копией каждый раз',
    wolves.length === 2 && new Set(wolves.map(t => t.name)).size === 2,
    wolves.map(t => t.name)
  );
  // НПС с листом GURPS и чертой Vulnerability
  const cid = await p.evaluate(async () => {
    const c = {
      id: 'bst-npc1',
      name: 'Капитан Ворн',
      system: 'gurps4',
      data: { traits: [{ name: 'Уязвимость (Серебро ×2, Нечастая)', en: 'Vulnerability (Silver x2, Occasional)' }, { name: 'Хромота' }] },
      fields: {},
    };
    await api.charSave(c);
    const T = VTT.Table.kit;
    await T.multi.dropAdd(c.id, '', 500, 300);
    const t = VTT.Table._dbg().sc.tokens.find(x => x.charId === c.id);
    VTT.Table._dbg().ts.sel = t;
    VTT.Table.openAll();
    T.panel();
    return c.id;
  });
  await p.click('[data-ttab="token"]').catch(() => {});
  await W(400);
  await p.$eval('[data-bstfrom]', x => x.click());
  await W(600);
  L = await E();
  const npc = L.find(e => e.title === 'Капитан Ворн');
  ok(
    'персонаж занесен как НПС, уязвимость из черты Vulnerability',
    npc && npc.kind === 'npc' && npc.grp === 'НПС' && npc.vuln.join() === 'Серебро ×2',
    npc
  );
  await p.click('[data-bstspawn]');
  await W(400);
  await p.click('[data-bstspawn]');
  await W(400);
  T = await toks();
  ok('НПС — токен своего листа, один на игру', T.filter(t => t.charId === cid).length === 1, T.filter(t => t.charId === cid).length);
  // перетаскивание на карту
  const n0 = (await toks()).length;
  await p.click(`[data-bstsel="${wolf.id}"]`);
  await W(200);
  await p
    .dragAndDrop(`[data-bstsel="${wolf.id}"]`, '.tb-cv', { targetPosition: { x: 120, y: 520 } })
    .catch(e => errs.push('drag ' + e.message));
  await W(500);
  ok('перетаскивание записи на карту ставит копию', (await toks()).length === n0 + 1, n0 + ' → ' + (await toks()).length);
  // ---------- что уходит игрокам ----------
  const pb = await p.evaluate(
    async ([cp, uid, wid]) => {
      const { playersBook } = await import('./net-lore.js');
      const B = VTT.Lore.book(cp),
        S = VTT.Lore.book(B.parent),
        U = B.pages.find(x => x.id === uid),
        Wf = B.pages.find(x => x.id === wid);
      U.img = 'systems/avpp/art/races/r7.webp';
      U.html = '<p>Живет на кладбищах.</p><div data-secret="s1"></div><div data-secret="s2"></div>';
      U.secrets = { s1: { html: '<p>ТАЙНА-ЗАКРЫТА</p>', open: false }, s2: { html: '<p>Боится огня.</p>', open: true } };
      U.bst.pub = true;
      U.bst.show = { name: true, img: false, desc: true, vuln: true };
      Wf.img = 'systems/avpp/art/races/r3.webp';
      Wf.bst.pub = true;
      // группа «Звери» скрыта от игроков
      B.bstG = { Звери: { pub: false } };
      VTT.Lore.persist();
      const o = playersBook(B, {}, [], S);
      return { bst: o.bst, pages: o.pages.map(x => x.id), json: JSON.stringify(o) };
    },
    [camp, uid, wolf.id]
  );
  const ub = pb.bst.find(e => e.id === uid);
  ok(
    'игрокам: открытая запись уходит',
    !!ub,
    pb.bst.map(e => e.title)
  );
  ok('игрокам: скрытая часть (картинка) не уходит', ub && !ub.img && !pb.json.includes('r7.webp'));
  ok('игрокам: закрытый секрет не уходит, открытый — да', !pb.json.includes('ТАЙНА-ЗАКРЫТА') && ub && /Боится огня/.test(ub.html));
  ok('игрокам: уязвимости уходят', ub && ub.vuln.length === 1 && ub.vuln[0].t === 'Серебро');
  ok('игрокам: запись скрытой группы не уходит', !pb.bst.some(e => e.id === wolf.id) && !pb.json.includes('r3.webp'));
  ok('игрокам: скрытые записи (НПС, мир) не уходят', !pb.bst.some(e => e.id === npc.id) && pb.bst.length === 1, pb.bst.length);
  ok('страница бестиария «только ведущему» не уходит в страницы лора', !pb.pages.includes(uid));
  // ---------- записи игроков (записки партии nk 'bst') ----------
  const pn = await p.evaluate(async cp => {
    const P = VTT.PNotes || (await import('./party-notes.js')).PNotes;
    let r = null;
    await P.apply(
      {
        who: 'Ира',
        key: 'k-ira',
        act: 'new',
        nk: 'bst',
        title: 'Гуль',
        html: '<p>Видела у моста</p><button data-x="1">x</button>',
        bst: { grp: 'Нежить', vuln: [{ t: 'огонь' }], pub: true, src: { k: 'char', id: 'x' } },
        own: { see: 'all', edit: 'own' },
      },
      cp,
      (ok, text, more) => (r = { ok, text, ...more })
    );
    const B = VTT.Lore.book(cp),
      n = B.pages.find(x => x.id === r.nid),
      fn = P.forNet(B).find(x => x.id === r.nid);
    return { r, bst: n.bst, nk: n.nk, html: n.html, fn, panel: P.panel(cp, false) };
  }, camp);
  ok('запись игрока создана запиской nk «bst»', pn.r.ok && pn.nk === 'bst', pn.r);
  ok(
    'поля записи игрока очищены (без pub и src, без кнопок)',
    !('pub' in pn.bst) && !('src' in pn.bst) && pn.bst.grp === 'Нежить' && !/button/.test(pn.html),
    pn.bst
  );
  ok('запись игрока уходит игрокам с полями бестиария', pn.fn && pn.fn.nk === 'bst' && pn.fn.bst.vuln[0].t === 'огонь');
  ok('запись игрока не в списке записок партии', !pn.panel.includes('Гуль'));
  await W(1700);
  L = await E();
  ok(
    'ведущий видит запись игрока с автором',
    L.some(e => e.title === 'Гуль' && e.by === 'Ира')
  );
  // ---------- экспорт → импорт без потерь ----------
  const rt = await p.evaluate(() => {
    const X = VTT.Bestiary,
      norm = d => JSON.stringify(d.entries.map(e => ({ ...e })).sort((a, b) => a.id.localeCompare(b.id))),
      d0 = X.exportData(),
      j = JSON.stringify(d0);
    // портим записи и возвращаем из файла
    for (const e of X.entries()) {
      if (!e.p) continue;
      e.p.title = 'испорчено';
      e.p.html = '';
      if (e.p.bst) e.p.bst.vuln = [];
    }
    const chk = X.checkData(JSON.parse(j)),
      r = X.applyData(chk),
      d1 = X.exportData();
    const bad = X.checkData({ format: 'vtt-bestiary', entries: [{ title: '' }, { title: 'Ок', img: 'http://x/y.png' }, 7] });
    return {
      same: norm(d0) === norm(d1),
      r,
      n: d0.entries.length,
      err: chk.err,
      bad: bad.err,
      wrong: X.checkData({ format: 'other' }).err,
      g0: JSON.stringify(d0.groups),
      g1: JSON.stringify(d1.groups),
      hasAbout: !!d0.about,
    };
  });
  ok('экспорт → импорт без потерь', rt.same && rt.g0 === rt.g1, rt.r);
  ok('импорт обновил все записи файла', rt.r.upd === rt.n && rt.r.add === 0, rt.r);
  ok('проверка файла: ошибки по записям', rt.bad.length === 3 && /картинка/.test(rt.bad[1]) && rt.wrong.length === 1, rt.bad);
  ok('в файле есть пояснение полей', rt.hasAbout);
  // импорт новой записи в чистую кампанию
  const imp2 = await p.evaluate(() => {
    const X = VTT.Bestiary,
      d = {
        format: 'vtt-bestiary',
        v: 1,
        entries: [
          {
            title: 'Кикимора',
            kind: 'beast',
            group: 'Болотные',
            text: 'Живет в трясине.\n\nБоится соли.',
            vuln: [{ t: 'соль' }],
            pub: true,
          },
        ],
      };
    const r = X.applyData(X.checkData(d)),
      e = X.entries().find(x => x.title === 'Кикимора');
    return { r, grp: e && e.grp, html: e && e.p.html, pub: e && e.pub };
  });
  ok(
    'импорт новой записи из простого текста',
    imp2.r.add === 1 && imp2.grp === 'Болотные' && /<p>Живет в трясине\.<\/p><p>Боится соли\.<\/p>/.test(imp2.html) && imp2.pub,
    imp2
  );
  // ---------- снимки ведущего ----------
  const snap = async (w, theme, name) => {
    await p.setViewportSize({ width: w, height: w > 500 ? 900 : 844 });
    await p.evaluate(t => localStorage.setItem('vtt:appTheme', t), theme);
    await p.reload();
    await W(1300);
    await openTable();
    await p.$eval('[data-bstopen]', x => x.click());
    await W(700);
    await p.evaluate(id => (VTT.Bestiary.st.sel = id), uid);
    await p.$eval(`[data-bstsel="${uid}"]`, x => x.click()).catch(() => {});
    await W(400);
    const ov = await p.evaluate(() => {
      const w = document.querySelector('.bst-win'),
        r = w.getBoundingClientRect();
      return { right: Math.round(r.right - innerWidth), wide: w.scrollWidth - w.clientWidth };
    });
    ok(`окно ${w} ${theme}: в пределах экрана`, ov.right <= 1 && ov.wide <= 1, ov);
    await p.screenshot({ path: path.join(OUT, `bst1-${name}-${w}-${theme}.png`) });
  };
  for (const theme of ['dark', 'light']) for (const w of [1440, 390]) await snap(w, theme, 'gm');
  // ---------- вид игрока: копия книги от ведущего и записки ----------
  const book = await p.evaluate(async cp => {
    const { playersBook } = await import('./net-lore.js');
    const B = VTT.Lore.book(cp);
    const P = VTT.PNotes || (await import('./party-notes.js')).PNotes;
    return { b: playersBook(B, {}, [], VTT.Lore.book(B.parent)), notes: P.forNet(B) };
  }, camp);
  const q = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  q.on('pageerror', e => errs.push('player ' + e.message));
  await q.goto('http://localhost:8765/index.html');
  await q.evaluate(() => localStorage.clear());
  await q.reload();
  await q.waitForTimeout(1300);
  const pv = await q.evaluate(async bk => {
    await VTT.Lore.load();
    await VTT.Lore.putNet(bk.b, { gm: 'Ведущий', t: Date.now() });
    const P = VTT.PNotes || (await import('./party-notes.js')).PNotes;
    await P.netSet(
      bk.notes.map(n => ({ ...n, own: { by: n.own.by, see: n.own.see, edit: n.own.edit } })),
      'Ведущий'
    );
    VTT.Bestiary.open({ mode: 'copy' });
    await new Promise(r => setTimeout(r, 500));
    return {
      E: VTT.Bestiary.entries().map(e => ({ t: e.title, img: !!e.img, by: e.by })),
      gm: !!document.querySelector('.bst-win [data-bstnew="npc"], .bst-win [data-bstspawn], .bst-win [data-bstexp]'),
    };
  }, book);
  ok(
    'игрок видит открытое и записи игроков',
    pv.E.some(e => e.t === 'Упырь' && !e.img) && pv.E.some(e => e.t === 'Гуль' && e.by === 'Ира') && pv.E.some(e => e.t === 'Кикимора'),
    pv.E
  );
  ok('у игрока нет скрытого (Волк, Капитан, мир)', !pv.E.some(e => /Волк|Капитан/.test(e.t)) && pv.E.length === 3, pv.E.length);
  ok('у игрока нет кнопок ведущего', !pv.gm);
  await q.click(`.bst-win [data-bstsel]:has-text("Упырь")`).catch(() => {});
  await q.waitForTimeout(300);
  await q.screenshot({ path: path.join(OUT, 'bst1-player-1440.png') });
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED ' + res.filter(x => !x).length);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
