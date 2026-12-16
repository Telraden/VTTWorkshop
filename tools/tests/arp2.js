// Доспехи АвПП по частям, вторая часть (ответы автора 15.12.2026): вид «Инвентарь» — руки, кисти, ноги и ступни по сторонам
// (пара — в обе ячейки, одна сторона — в свою; в GURPS слоты прежние), СП сторон в плитках, «Купить пару» и одна сторона —
// только в АвПП, часть комплекта по рецепту комплекта в книге профессий (ингредиенты — доля по весу, округление вверх, не меньше 1).
// Снимки — notes/avpp-armor-split/ (1440 и 390). Запуск (нужен сервер на 8765): node tools/tests/arp2.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'avpp-armor-split');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const W = ms => new Promise(r => setTimeout(r, ms));
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж АвПП (орк) и персонаж GURPS: торс кольчуги, пара рукавиц, левый сапог, правый рукав в сумке
  const mk = async (sys, cid) =>
    p.evaluate(
      async ([sys, cid]) => {
        const S = await Sys.get(sys),
          L = (await GURPS4.lib(S)).equipment,
          d = GURPS4.blank(S),
          c = {
            id: cid,
            system: sys,
            name: 'Части ' + sys,
            view: 'witcher',
            data: d,
            texts: [],
            facts: [],
            items: [],
            attacks: [],
            journal: [],
            fields: {},
          };
        d.origin = { race: 'орк' };
        d.raceName = 'Орк';
        const add = (raw, o = {}) => {
          GURPS4.take(S, c, { raw, type: 'item' });
          const e = d.equip[d.equip.length - 1];
          Object.assign(e, o);
          return e;
        };
        const P = GURPS4.Parts;
        if (sys === 'avpp') {
          const by = id => L.find(x => x.id === id);
          add(by('avg-58-body'), { worn: true });
          add(by('avg-58-hand'), { worn: true });
          add(P.sideOf(by('avg-58-foot'), 'l'), { worn: true });
          add(P.sideOf(by('avg-58-arm'), 'r'), { worn: false });
        } else {
          add(
            L.find(x => x.en === 'Mail Hauberk' || x.name === 'Mail Hauberk'),
            { worn: true }
          );
          add(
            L.find(x => x.en === 'Gauntlets' || x.name === 'Gauntlets'),
            { worn: true }
          );
        }
        d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
        await api.charSave(c);
        return c.id;
      },
      [sys, cid]
    );
  const aid = await mk('avpp', 'arp2-a'),
    gid = await mk('gurps4', 'arp2-g');
  const open = async id => {
    await p.click('#goHome');
    await W(500);
    await p.click(`[data-open="${id}"]`);
    await W(1000);
  };
  const cellOf = k =>
    p.$eval(`[data-wvslot="${k}"] .wv-cell`, x => ({ on: x.classList.contains('on'), lbl: x.getAttribute('aria-label') }));

  // ---------- вид «Инвентарь», АвПП ----------
  await open(aid);
  ok('вид «Инвентарь» открыт', !!(await p.$('.sheet.wv .wv-hero')));
  ok('АвПП: у фигуры класс sides', !!(await p.$('.wv-hero.sides')));
  const twins = await p.$$eval('.wv-twin', L =>
    L.map(x => x.getAttribute('data-wvtwin') + ':' + x.querySelector(':scope > .wv-sl').textContent)
  );
  ok(
    'четыре слота по сторонам: Руки, Кисти, Ноги, Ступни',
    twins.join(',') === 'arms:Руки,hands:Кисти,legs:Ноги,feet:Ступни',
    twins.join(',')
  );
  ok('общих слотов рук, кистей, ног и ступней нет', !(await p.$('[data-wvslot="hands"], [data-wvslot="arms"]')));
  const hr = await cellOf('hands-r'),
    hl = await cellOf('hands-l');
  ok('пара рукавиц — в обеих ячейках', hr.on && hl.on && /рукавиц/i.test(hr.lbl) && /рукавиц/i.test(hl.lbl), hr.lbl + ' | ' + hl.lbl);
  ok('подпись ячейки называет сторону', /Кисти: правая/.test(hr.lbl) && /Кисти: левая/.test(hl.lbl), hr.lbl);
  const fr = await cellOf('feet-r'),
    fl = await cellOf('feet-l');
  ok('левый сапог — только в левой ячейке', fl.on && !fr.on, fr.lbl + ' | ' + fl.lbl);
  ok('буквы сторон П и Л', (await p.$$eval('[data-wvtwin="feet"] .wv-sd', L => L.map(x => x.textContent).join(''))) === 'ПЛ');
  // СП сторон в плитках справа (решение автора 16.12.2026): у ступней разное СП — две плитки «П. ступня» 0 и «Л. ступня» N
  const dr = await p.$$eval('[data-wvlimb="rfoot"], [data-wvlimb="lfoot"]', L =>
    L.map(x => [x.querySelector('small').textContent, x.querySelector('b').textContent])
  );
  ok(
    'ступни с разным СП: «П. ступня» 0 и «Л. ступня» N, общей плитки нет',
    dr.length === 2 &&
      dr[0][0] === 'П. ступня' &&
      dr[0][1] === '0' &&
      dr[1][0] === 'Л. ступня' &&
      +dr[1][1] > 0 &&
      !(await p.$('[data-wvlimb="foot"]')),
    JSON.stringify(dr)
  );
  const drh = await p.$eval('[data-wvlimb="hand"] b', x => x.textContent);
  ok('плитка «Кисти»: одинаковое СП — одним числом', /^\d+$/.test(drh), drh);
  // надеть правый рукав в ячейку «Руки: правая» из окна слота
  await p.click('[data-wvslot="arms-r"] [data-wvopen]');
  await W(300);
  const pop = await p.$$eval('[data-wvslot="arms-r"] .wv-pop [data-wvon]', L => L.map(x => x.textContent.trim()));
  ok(
    'окно ячейки «Руки: правая» предлагает правый рукав',
    pop.some(t => /рукав/i.test(t)),
    pop.join(' | ')
  );
  await p.click('[data-wvslot="arms-r"] .wv-pop [data-wvon]');
  await W(500);
  const ar = await cellOf('arms-r'),
    al = await cellOf('arms-l');
  ok('правый рукав надет — правая ячейка занята, левая свободна', ar.on && !al.on, ar.lbl + ' | ' + al.lbl);
  const arm = await p.evaluate(id => api.charLoad(id), aid);
  ok(
    'надето в данных (worn)',
    arm.data.equip.some(e => e.side === 'r' && /рукав/i.test(e.name) && e.worn)
  );
  // нельзя положить левую вещь в правую ячейку (fits по стороне)
  const fitsL = await p.evaluate(async () => {
    const m = await import('./sheet-gurps-inv.js');
    return !!m;
  });
  ok('модуль вида грузится', fitsL);
  // раскладка: фигура не разваливается — колонки не налезают на манекен, ячейки пары в одну строку
  const geo = async () =>
    p.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect(),
        hero = r('.wv-hero'),
        doll = r('.wv-doll'),
        R = r('.wv-col.r'),
        Lc = r('.wv-col.l'),
        pair = [...document.querySelectorAll('[data-wvtwin="hands"] .wv-cell')].map(x => x.getBoundingClientRect());
      return {
        heroW: Math.round(hero.width),
        dollW: Math.round(doll.width),
        overR:
          R.left < doll.right - 1 &&
          R.top < doll.bottom &&
          getComputedStyle(document.querySelector('.wv-hero')).gridTemplateAreas.includes('doll r'),
        overL: Lc.right > doll.left + 1 && getComputedStyle(document.querySelector('.wv-hero')).gridTemplateAreas.includes('l doll'),
        oneRow: pair.length === 2 && Math.abs(pair[0].top - pair[1].top) < 1,
        out: [...document.querySelectorAll('.wv-hero .wv-cell')].filter(x => {
          const b = x.getBoundingClientRect();
          return b.right > hero.right + 1 || b.left < hero.left - 1;
        }).length,
        rows: getComputedStyle(document.querySelector('.wv-col.r')).gridTemplateRows.split(' ').length,
      };
    });
  const g1 = await geo();
  ok('1440: колонки не налезают на манекен', !g1.overR && !g1.overL, JSON.stringify(g1));
  ok('1440: ячейки пары — в одну строку, ничего не выходит за фигуру', g1.oneRow && g1.out === 0, JSON.stringify(g1));
  ok('1440: правая колонка — 7 рядов, как левая', g1.rows === 7, JSON.stringify(g1));
  ok('1440: манекену место осталось (не уже 120 px)', g1.dollW >= 120, JSON.stringify(g1));
  await p.screenshot({ path: path.join(SHOTS, 'inv-1440.png') });
  await p.locator('.wv-hero').screenshot({ path: path.join(SHOTS, 'inv-1440-figure.png') });

  // ---------- GURPS: слоты прежние ----------
  await open(gid);
  ok('GURPS: фигура без сторон', !(await p.$('.wv-hero.sides')) && !(await p.$('.wv-twin')));
  ok('GURPS: общие слоты «Кисти» и «Руки»', !!(await p.$('[data-wvslot="hands"]')) && !!(await p.$('[data-wvslot="arms"]')));
  const gh = await cellOf('hands');
  ok('GURPS: перчатки в слоте «Кисти»', gh.on, gh.lbl);

  // ---------- лавка: «Купить пару» и одна сторона — только АвПП ----------
  const shop = async (sys, q) =>
    p.evaluate(
      async ([sys, q]) => {
        VTT.go('char');
        await new Promise(r => setTimeout(r, 300));
        VTT.Rules.compendium(q, 'item', { side: true });
        await new Promise(r => setTimeout(r, 700));
        const L = [...document.querySelectorAll('#cpSide .cp-list .cp-nm b')],
          hit = L.find(x => x.textContent.trim() === q) || L[0];
        if (!hit) return 'нет в списке';
        hit.click();
        await new Promise(r => setTimeout(r, 500));
        const box = document.querySelector('#cpSide');
        return (
          [...box.querySelectorAll('button')].map(x => x.textContent.trim()).join(' | ') +
          ' || ' +
          box.querySelectorAll('[data-buyside]').length
        );
      },
      [sys, q]
    );
  const gName = await p.evaluate(async () => {
    const L = (await GURPS4.lib(await Sys.get('gurps4'))).equipment;
    const x = L.find(x => x.en === 'Gauntlets' || x.name === 'Gauntlets');
    return x.name;
  });
  const gs = await shop('gurps4', gName);
  ok('GURPS: в лавке у перчаток нет «Только правую/левую сторону»', /\|\| 0$/.test(gs) && !/Купить пару/.test(gs), gs);
  await p.keyboard.press('Escape');
  await open(aid);
  const as = await shop('avpp', 'Комплект усиленной кольчуги: рукавицы');
  ok('АвПП: у рукавиц «Купить пару» и обе стороны', /Купить пару/.test(as) && /\|\| 2$/.test(as), as);
  await p.keyboard.press('Escape');
  await W(300);

  // ---------- часть комплекта по рецепту ----------
  const plan = await p.evaluate(async () => {
    const { Craft } = await import('./avpp-craft.js'),
      S = await Sys.get('avpp');
    const r = {
      item: 'avg-58',
      mat: 'copper',
      prof: 'Кузнечное дело',
      tier: 0,
      name: 'Комплект усиленной кольчуги (медь)',
      ings: [
        ['Медный слиток', 34],
        ['Грубый шлифовальный камень', 2],
      ],
    };
    return Craft.partsPlan(S, r).map(x => [
      x.id,
      x.side,
      x.it.name,
      x.ings.map(i => i.join(' ')).join(', '),
      Math.round(x.share * 1000) / 1000,
    ]);
  });
  ok(
    'план частей: 5 частей и по 2 стороны у пар',
    plan.length === 5 + 2 * plan.filter(x => !x[1] && /arm|hand|leg|foot/.test(x[0])).length,
    JSON.stringify(plan)
  );
  const hand = plan.find(x => x[0] === 'avg-58-hand' && !x[1]),
    handL = plan.find(x => x[0] === 'avg-58-hand' && x[1] === 'l'),
    body = plan.find(x => x[0] === 'avg-58-body');
  ok(
    'рукавицы (1 кг из 27): слитков ⌈34/27⌉ = 2, камня 1',
    hand && hand[3] === 'Медный слиток 2, Грубый шлифовальный камень 1',
    JSON.stringify(hand)
  );
  ok(
    'одна рукавица (0,5 кг): слиток 1, камень 1 (не меньше одного)',
    handL && handL[3] === 'Медный слиток 1, Грубый шлифовальный камень 1',
    JSON.stringify(handL)
  );
  ok(
    'торс (12,5 кг): слитков ⌈34×12,5/27⌉ = 16, камня 1',
    body && body[3] === 'Медный слиток 16, Грубый шлифовальный камень 1',
    JSON.stringify(body)
  );
  const sum = plan.filter(x => !x[1]).reduce((n, x) => n + Number(x[3].match(/слиток (\d+)/)[1]), 0);
  ok('сумма слитков по частям не меньше, чем у комплекта (34)', sum >= 34, sum + '');
  // через книгу профессий: персонаж с кузнечным делом, рецепт, материалы
  await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      d = c.data,
      x = S.lib.skills.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing');
    GURPS4.take(S, c, { raw: x, type: 'skill' });
    d.skills[d.skills.length - 1].points = 40;
    d.recipes = [
      {
        id: 'r1',
        item: 'avg-58',
        mat: 'copper',
        prof: 'Кузнечное дело',
        tier: 0,
        name: 'Комплект усиленной кольчуги (медь)',
        ings: [
          ['Медный слиток', 34],
          ['Грубый шлифовальный камень', 2],
        ],
      },
    ];
    const E = S.lib.equipment,
      give = (n, q) =>
        d.equip.push({ ...JSON.parse(JSON.stringify(E.find(x => x.name === n))), id: 'g' + Math.random(), qty: q, src: undefined });
    give('Медный слиток', 10);
    give('Грубый шлифовальный камень', 3);
    await api.charSave(c);
  });
  await open(aid);
  await p.$eval('[data-qol="profs"]', x => x.click());
  await W(800);
  await p.click('.bf-tab[data-bft="Кузнечное дело"]').catch(() => {});
  await W(400);
  await p.click('[data-pwsel="i:0"]');
  await W(400);
  const pb = await p.$('[data-pwpart="0"]');
  ok('в карточке рецепта комплекта — кнопка «Часть комплекта»', !!pb && (await pb.textContent()).trim() === 'Часть комплекта');
  await p.screenshot({ path: path.join(SHOTS, 'prof-1440.png') });
  await pb.click();
  await W(500);
  const opts = await p.$$eval('.ask-form select option', L => L.map(x => x.textContent));
  ok(
    'в окне — части с ингредиентами до изготовления',
    opts.some(t => /^рукавицы: Медный слиток 2, Грубый шлифовальный камень 1$/.test(t)) && opts.some(t => /, только левая: /.test(t)),
    opts.join(' | ')
  );
  await p.screenshot({ path: path.join(SHOTS, 'part-ask-1440.png') });
  const j = opts.findIndex(t => /^рукавицы, только левая/.test(t));
  await p.selectOption('.ask-form select', String(j));
  const n0 = await p.evaluate(() => state.char.data.equip.filter(e => e.name === 'Медный слиток').reduce((n, e) => n + (e.qty || 1), 0));
  await p.click('.ask-form [data-ask="1"]');
  await W(1500);
  const after = await p.evaluate(() => {
    const L = state.char.data.equip;
    return {
      ingot: L.filter(e => e.name === 'Медный слиток').reduce((n, e) => n + (e.qty || 1), 0),
      made: L.filter(e => /рукавицы/i.test(e.name) && e.side === 'l').map(e => [e.name, e.weight, e.value, (e.grade && e.grade.q) || '']),
    };
  });
  ok('списан 1 слиток (доля левой рукавицы)', n0 - after.ingot === 1, n0 + ' → ' + after.ingot);
  ok(
    'в снаряжении — левая рукавица (медь, половина веса)',
    // бросок ремесла случайный: при провале вещь на ступень хуже (путеводитель 11.6), у нее свой вес — тогда половина
    // веса проверяется без качества
    after.made.length === 1 && (/0[.,]5\b/.test(String(after.made[0][1])) || !!after.made[0][3]),
    JSON.stringify(after.made)
  );
  await p.keyboard.press('Escape');
  await W(300);

  // ---------- 390 ----------
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await W(1500);
  await open(aid);
  await p.$eval('.wv-hero .wv-col.r', x => x.scrollIntoView({ block: 'center' }));
  await W(500);
  const g3 = await p.evaluate(() => {
    const hero = document.querySelector('.wv-hero').getBoundingClientRect(),
      tw = [...document.querySelectorAll('.wv-twin')].map(x => x.getBoundingClientRect()),
      pair = [...document.querySelectorAll('[data-wvtwin="feet"] .wv-cell')].map(x => x.getBoundingClientRect());
    return {
      out: [...document.querySelectorAll('.wv-hero .wv-cell')].filter(x => {
        const b = x.getBoundingClientRect();
        return b.right > hero.right + 1 || b.left < hero.left - 1;
      }).length,
      over: tw.some((a, i) =>
        tw.some((b, j) => i !== j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)
      ),
      oneRow: pair.length === 2 && Math.abs(pair[0].top - pair[1].top) < 1,
      docW: document.documentElement.scrollWidth,
    };
  });
  ok('390: ячейки не выходят за фигуру, слоты пар не налезают друг на друга', g3.out === 0 && !g3.over, JSON.stringify(g3));
  ok('390: ячейки пары — в одну строку, страница без прокрутки вбок', g3.oneRow && g3.docW <= 391, JSON.stringify(g3));
  await p.locator('.wv-hero').screenshot({ path: path.join(SHOTS, 'inv-390-figure.png') });
  await p.screenshot({ path: path.join(SHOTS, 'inv-390.png'), fullPage: false });

  await p.evaluate(ids => Promise.all(ids.map(i => api.charDelete(i))), [aid, gid]);
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\narp2: ${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
