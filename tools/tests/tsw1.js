// Колющие мечи АвПП (задача автора 15.12.2026): в лавке три колющих варианта по Basic Set (с. 271) с теми же названиями,
// что и в данных (Колющий палаш, Колющий полуторный меч, Колющий клеймор) и без дублей; рецепты кузнеца по образцу обычного меча
// (tools/avpp-thrust-recipes.js) — в каталоге и изготавливаются; персонаж с колющим палашом переносится в GCS и обратно.
// Сверка чисел и названий с библиотекой GURPS — в unit.js («АвПП ↔ GURPS»). Запуск (нужен сервер на 8765): node tools/tests/tsw1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1500);
  const cid = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      d = GURPS4.blank(S),
      c = { id: 'tsw1', system: 'avpp', name: 'Кузнец', data: d, texts: [], facts: [], items: [], attacks: [], journal: [], fields: {} };
    const x = S.lib.skills.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing');
    GURPS4.take(S, c, { raw: x, type: 'skill' });
    d.skills[d.skills.length - 1].points = 40;
    await api.charSave(c);
    return c.id;
  });
  await p.click('#goHome');
  await p.waitForTimeout(400);
  await p.click(`[data-open="${cid}"]`);
  await p.waitForTimeout(900);
  // лавка: поиск «колющ» — три меча, у каждого по одной записи
  const list = await p.evaluate(async () => {
    VTT.Rules.compendium('Колющий', 'item', { side: true });
    await new Promise(r => setTimeout(r, 900));
    return [...document.querySelectorAll('#cpSide .cp-list .cp-nm b')].map(x => x.textContent.trim()).filter(x => /^Колющий/.test(x)); // поиск смотрит и в описания: другое оружие со словом «колющий» не считается
  });
  ok(
    'лавка: «Колющий клеймор», «Колющий палаш», «Колющий полуторный меч» — по одной записи',
    JSON.stringify([...list].sort()) === JSON.stringify(['Колющий клеймор', 'Колющий палаш', 'Колющий полуторный меч']),
    list.join(' | ')
  );
  await p.keyboard.press('Escape');
  // каталог рецептов и изготовление
  const r = await p.evaluate(async () => {
    const { Craft } = await import('./avpp-craft.js'),
      S = state.sys,
      D = state.char.data,
      cat = Craft.catalog(S).filter(x => /^Колющий/.test(x.name)),
      st = cat.find(x => x.name === 'Колющий палаш (сталь)');
    D.recipes = [JSON.parse(JSON.stringify(st))];
    const E = S.lib.equipment,
      give = (n, q) =>
        D.equip.push({ ...JSON.parse(JSON.stringify(E.find(x => x.name === n))), id: 'g' + Math.random(), qty: q, src: undefined });
    for (const [n, q] of st.ings) give(n, q * 3);
    let made = null;
    for (let i = 0; i < 3 && !made; i++) {
      await Craft.make(S, D, 0);
      await new Promise(r => setTimeout(r, 300));
      made = D.equip.find(e => e.name === 'Thrusting Broadsword' || /Колющий палаш/.test(GURPS4.ruName(S, 'e', e) || e.name));
    }
    const it = Craft.libItem(S, st);
    return {
      n: cat.length,
      names: cat.map(x => x.name),
      lib: it && it.id,
      made: made && {
        name: GURPS4.ruName(S, 'e', made) || made.name,
        id: made.id,
        gcs: !!(made.gcs || made.libId),
        mat: (made.grade || {}).m || '',
        dmg: (made.weapons || []).map(w => w.damage).join(','),
      },
    };
  });
  ok(
    'каталог: 18 рецептов колющих мечей (9 палаш, 9 клеймор), полуторного — нет',
    r.n === 18 && !r.names.some(n => /полуторн/i.test(n)),
    r.names.join(', ')
  );
  ok('рецепт «Колющий палаш (сталь)» — на вещь лавки Thrusting Broadsword', r.lib === 'eK1y_K-KcOfjA2InY', r.lib);
  ok(
    'изготовлен колющий палаш из стали: укол thr+2 imp',
    r.made && /Колющий палаш/.test(r.made.name) && r.made.mat === 'steel' && /thr\+2 imp/.test(r.made.dmg),
    JSON.stringify(r.made)
  );
  // GCS: туда и обратно
  const g = await p.evaluate(async () => {
    const S = state.sys,
      c = JSON.parse(JSON.stringify(state.char)),
      j = await GURPS4.toGCS(S, c),
      row = (j.equipment || []).find(x => /Thrusting Broadsword/.test(x.description || '')),
      back = GURPS4.fromGCS(S, JSON.parse(JSON.stringify(j))),
      e = back.data.equip.find(x => /Thrusting Broadsword|Колющий палаш/.test((x.name || '') + (GURPS4.ruName(S, 'e', x) || '')));
    return {
      row: row && row.description,
      w: row && (row.weapons || []).map(w => w.damage && (w.damage.st || '') + (w.damage.base || '') + ' ' + w.damage.type).join(','),
      back: e && (GURPS4.ruName(S, 'e', e) || e.name),
      dmg: e && (e.weapons || []).map(w => w.damage).join(','),
    };
  });
  ok('GCS: в файле — Thrusting Broadsword с уколом imp', g.row && /imp/.test(g.w || ''), JSON.stringify(g));
  ok(
    'GCS: обратно — «Колющий палаш», укол thr+2 imp',
    /Колющий палаш/.test(g.back || '') && /thr ?\+2 imp/.test(g.dmg || ''),
    JSON.stringify(g)
  );
  await p.evaluate(id => api.charDelete(id), cid);
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\ntsw1: ${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
