// Части доспеха АвПП (просьба автора 15.12.2026: комплекты — на части по слотам фигуры, левая и правая рука, кисть, нога,
// ступня — отдельные части тела со своей броней; пара берется сразу на обе стороны; «разбивки чисто для вариативности»).
// Данные (tools/avpp-armor-split.js): у каждого комплекта есть части, сумма веса частей равна весу комплекта, цена частей не
// ниже цены комплекта, СП по каждой части тела то же. Миграция (gurps-armor-parts.js, GURPS4.calc): комплект у персонажа
// разворачивается в части, «надето», качество, материал, количество, заметки и сумка сохраняются; повторная миграция ничего
// не меняет; СП по каждой части тела и общий вес до и после совпадают. Стороны: одна сторона пары — половина цены и веса, СП
// только на свою сторону; пара закрывает обе; случайная часть тела со стороной; урон по стороне берет ее СП; надеть пару —
// снимается одна сторона под ней. Лавка: «Купить весь комплект» добавляет все части, «Купить пару» — пару, «Только левую
// сторону» — левую. Выгрузка GCS: сторона уходит в third_party и возвращается при загрузке; GMentor — общая часть.
// Запуск (нужен сервер на 8765): node tools/tests/arp1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(10000);
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1500);
  const R = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A),
      G = GURPS4,
      P = G.Parts,
      cl = x => JSON.parse(JSON.stringify(x)),
      by = n => L.equipment.find(e => e.name === n),
      num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0,
      LOCS = ['torso', 'vitals', 'groin', 'skull', 'neck', 'rarm', 'larm', 'rhand', 'lhand', 'rleg', 'lleg', 'rfoot', 'lfoot'],
      drMap = d => LOCS.map(l => l + ':' + G.drGcs(d, l, '') + '/' + G.drGcs(d, l, 'cr')).join(' '),
      wSum = d => Math.round((d.equip || []).reduce((s, e) => s + G.lbs(e.weight) * (Number(e.qty) || 1), 0) * 1000) / 1000,
      vSum = d => Math.round((d.equip || []).reduce((s, e) => s + num(e.value) * (Number(e.qty) || 1), 0) * 100) / 100,
      blank = eq => ({
        total: 150,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: eq,
        conds: [],
        origin: { race: 'человек', cls: 'воин' },
      }),
      take = it => {
        const o = cl(it);
        delete o.src;
        o.id = 'id-' + Math.random().toString(36).slice(2, 9);
        o.qty = 1;
        o.equipped = true;
        return o;
      };
    G._S = A;
    const GK = await import('./gurps-gear-kind.js');
    const out = {};
    // ---------- данные ----------
    const sets = L.equipment.filter(e => (e.set || []).length);
    out.sets = sets.length;
    out.parts = sets.reduce((n, s) => n + s.set.length, 0);
    out.bad = [];
    for (const s of sets) {
      const T = s.set.map(id => L.equipment.find(e => e.id === id));
      if (T.some(x => !x)) {
        out.bad.push(s.name + ': нет части');
        continue;
      }
      const w = Math.round(T.reduce((n, x) => n + G.lbs(x.weight), 0) * 1000) / 1000,
        v = T.reduce((n, x) => n + num(x.value), 0);
      if (Math.abs(w - Math.round(G.lbs(s.weight) * 1000) / 1000) > 0.002) out.bad.push(`${s.name}: вес ${w} ≠ ${G.lbs(s.weight)}`);
      if (v + 1e-9 < num(s.value)) out.bad.push(`${s.name}: цена частей ${v} < ${s.value}`);
      if (v - num(s.value) > 0.1) out.bad.push(`${s.name}: цена частей ${v} заметно выше ${s.value}`);
      const d1 = blank([{ ...take(s), worn: true }]),
        d2 = blank(T.map(x => ({ ...take(x), worn: true })));
      delete d1.equip[0].set; // без развертывания: СП самого комплекта
      d1.equip[0].en = 'x';
      d1.equip[0].name = 'x';
      if (drMap(d1) !== drMap(d2)) out.bad.push(`${s.name}: СП частей ${drMap(d2)} ≠ ${drMap(d1)}`);
      if (T.some(x => x.mat !== s.mat || x.kind !== 'armor' || !x.part)) out.bad.push(s.name + ': материал или вид части');
      // фильтры лавки: материал и часть тела
      const gk = GK.gearOf(T[1], A);
      if (gk && gk.mat !== s.mat) out.bad.push(s.name + ': фильтр материала');
    }
    // ---------- миграция ----------
    const plate = by('Латный комплект'),
      steel = G.Grade.make(A, plate, 'green', 'steel'),
      bag = { ...take(by('Рюкзак') || L.equipment.find(e => /рюкзак/i.test(e.name))), box: true },
      // прежний персонаж: комплект без поля set (купленный до разбивки), надет, качество и материал, своя заметка, 2 штуки
      a = { ...take(steel), worn: true, notes: 'Наследство отца', qty: 2 },
      // комплект в сумке, не надет; у него свой uid
      c = { ...take(by('Комплект из дубленой кожи')), uid: 'u-kit', inside: bag.id, worn: false },
      // вещь внутри комплекта (как в контейнере) переходит к торсу
      x = { ...take(by('Простая рубаха') || by('Вязаная туника')), inside: 'u-kit' };
    delete a.set;
    delete c.set;
    const d = blank([bag, a, c, x]);
    const before = { dr: drMap(cl(d)), w: wSum(d), v: vSum(d) };
    // СП до миграции — без развертывания (то же, что видел бы прежний лист)
    {
      const P0 = G.Parts;
      G.Parts = null;
      const d0 = cl(d);
      G.calc(d0);
      before.dr = drMap(d0);
      G.Parts = P0;
    }
    G.calc(d);
    const once = JSON.stringify(d.equip);
    G.calc(d);
    G.calc(d);
    out.mig = {
      n: d.equip.length,
      plateParts: d.equip.filter(e => e.part && e.part.of === plate.id).length,
      worn: d.equip.filter(e => e.part && e.part.of === plate.id).every(e => e.worn === true && e.equipped === true),
      grade: d.equip.filter(e => e.part && e.part.of === plate.id).every(e => e.grade && e.grade.q === 'green' && e.grade.m === 'steel'),
      qty: d.equip.filter(e => e.part && e.part.of === plate.id).every(e => e.qty === 2),
      notes: d.equip.filter(e => e.part && e.part.of === plate.id).every(e => /Наследство отца/.test(e.notes || '')),
      bag: d.equip.filter(e => e.part && e.part.of === 'avg-53').every(e => e.inside === bag.id && e.worn === false),
      kid: (d.equip.find(e => e.name === x.name) || {}).inside,
      kitTorso: (d.equip.find(e => e.part && e.part.of === 'avg-53' && e.part.k === 'body') || {}).uid,
      ids: new Set(d.equip.map(e => e.uid || e.id)).size === d.equip.length,
      same: once === JSON.stringify(d.equip),
      after: { dr: drMap(d), w: wSum(d), v: vSum(d) },
      before,
      names: d.equip.filter(e => e.part).map(e => e.name),
    };
    // прежний комплект только по названию (без en и set) — тоже разворачивается
    {
      const o = take(by('Грубый кожаный комплект'));
      delete o.set;
      delete o.en;
      const d3 = blank([o]);
      G.calc(d3);
      out.byName = d3.equip.map(e => e.name);
    }
    // ---------- стороны ----------
    const glovesPair = take(by('Кожаные перчатки жителя холмов')),
      gauntL = P.sideOf(take(L.equipment.find(e => e.id === 'avg-60-hand')), 'l');
    out.pair = P.isPair(glovesPair);
    out.sideL = {
      name: gauntL.name,
      v: gauntL.value,
      w: gauntL.weight,
      dr: JSON.stringify(gauntL.dr),
      pairV: L.equipment.find(e => e.id === 'avg-60-hand').value,
    };
    const ds = blank([
      { ...glovesPair, worn: true },
      { ...gauntL, worn: true },
    ]);
    G.calc(ds);
    out.sides = [G.drGcs(ds, 'rhand', ''), G.drGcs(ds, 'lhand', ''), G.drGcs(ds, 'hand', ''), G.drSidesTxt(ds, 'hand', '')];
    out.drAt = ['rhand', 'lhand', 'ext'].map(l => G.drAt(ds, l, ''));
    // урон по стороне: СП своей стороны, правила кисти (предел травмы ЕЖ/3 + 1, B399)
    const oL = G.injOpts(null, ds, 'lhand', 'cut'),
      oR = G.injOpts(null, ds, 'rhand', 'cut'),
      wL = G.injury({ ...oL, dmg: 20 }),
      wR = G.injury({ ...oR, dmg: 20 });
    out.inj = { drL: oL.dr, drR: oR.dr, injL: wL.inj, injR: wR.inj, crip: wL.crip, hp: oL.hp };
    out.loc = [G.LOC.larm && G.LOC.larm[1], G.LOC.rfoot && G.LOC.rfoot[1], G.locKind('lleg'), G.locKind('rhand')];
    const CB = await import('./combat.js');
    out.rnd = [6, 8, 12, 14, 15, 16].map(r => CB.randPart(r, 2)).concat([15, 16].map(r => CB.randPart(r, 5)));
    // надеть пару поверх одной стороны: сторона снимается; одну сторону поверх пары — пара остается
    const { Wear } = await import('./gurps-wear.js');
    const sl = P.sideOf(take(L.equipment.find(e => e.id === 'avg-58-arm')), 'l'),
      pr = take(L.equipment.find(e => e.id === 'avg-58-arm')),
      dw = blank([
        { ...sl, worn: true },
        { ...pr, worn: false },
      ]);
    Wear.wear(G, dw.equip, dw.equip[1]);
    out.wear1 = [dw.equip[0].worn, dw.equip[1].worn];
    Wear.wear(G, dw.equip, dw.equip[0]);
    out.wear2 = [dw.equip[0].worn, dw.equip[1].worn];
    out.cov = [Wear.covers(G, sl, ['arm']), Wear.covers(G, sl, ['rarm']), Wear.covers(G, sl, ['larm']), Wear.covers(G, pr, ['rarm'])];
    // ---------- выгрузка ----------
    const ch = { id: 'arp1-x', name: 'Проверка частей', system: 'avpp', data: blank([{ ...gauntL, worn: true }]), facts: [] };
    G.calc(ch.data);
    const J = await G.toGCS(A, ch),
      e0 = (J.equipment || []).find(e => /левая сторона/.test(e.description || e.name || '')) || (J.equipment || [])[0],
      back = G.fromGCS(A, JSON.parse(JSON.stringify(J)));
    out.gcs = {
      loc: JSON.stringify(((e0 || {}).features || []).map(f => f.locations)),
      tp: !!(((e0 || {}).third_party || {}).vtt || {}).dr,
      back: JSON.stringify(((back.data.equip || []).find(e => (e.dr || []).length) || {}).dr),
    };
    const X = G.toGMX ? G.toGMX(A, ch) : '';
    out.gmx = /<location>hands<\/location>/.test(String(X)) && !/lhand/.test(String(X));
    return out;
  });
  ok(
    `данные: ${R.sets} комплектов, ${R.parts} частей; вес, цена, СП, материал`,
    R.sets >= 12 && R.parts >= 53 && !R.bad.length,
    R.bad.join('\n')
  );
  const M = R.mig;
  ok('миграция: Латный комплект → 5 частей, все надеты', M.plateParts === 5 && M.worn, JSON.stringify(M.names));
  ok('миграция: качество, материал, количество и заметка у частей те же', M.grade && M.qty && M.notes);
  ok(
    'миграция: комплект в сумке → части в той же сумке, не надеты; вещь внутри комплекта — у торса',
    M.bag && M.kid === M.kitTorso,
    `${M.kid} ${M.kitTorso}`
  );
  ok('миграция: id частей разные', M.ids);
  ok('повторная миграция ничего не меняет', M.same);
  ok('СП по каждой части тела до и после одинаковое', M.before.dr === M.after.dr, `${M.before.dr}\n${M.after.dr}`);
  ok('общий вес до и после одинаковый', Math.abs(M.before.w - M.after.w) < 0.005, `${M.before.w} → ${M.after.w}`);
  ok('цена частей не ниже цены комплекта', M.after.v + 1e-9 >= M.before.v, `${M.before.v} → ${M.after.v}`);
  ok(
    'прежний комплект по одному названию тоже разворачивается',
    R.byName.length === 4 && R.byName.every(n => /^Грубый кожаный комплект: /.test(n)),
    R.byName.join()
  );
  ok('пара перчаток — парная вещь (обе стороны сразу)', R.pair);
  ok(
    'одна сторона: «— левая сторона», половина цены (вверх) и веса, СП только на левую кисть',
    /левая сторона$/.test(R.sideL.name) &&
      R.sideL.v === Math.ceil(R.sideL.pairV * 50 - 1e-6) / 100 &&
      /^0\.625 kg$/.test(R.sideL.w) &&
      /lhand/.test(R.sideL.dr) &&
      !/"hand"/.test(R.sideL.dr),
    JSON.stringify(R.sideL)
  );
  ok(
    'СП сторон раздельно: правая 2 (перчатки), левая 2 + 6; общая часть — меньшее; подпись сторон',
    R.sides.join() === '2,8,2,правая 2, левая 8',
    R.sides.join()
  );
  ok(
    'СП для атаки: правая кисть 2, левая 8, «кисть или стопа» — меньшее из кистей и ступней (ступни 0)',
    R.drAt.join() === '2,8,0',
    R.drAt.join()
  );
  ok(
    'урон по стороне берет ее СП; правила кисти (предел ЕЖ/3 + 1)',
    R.inj.drL === 8 && R.inj.drR === 2 && R.inj.injR === Math.floor(R.inj.hp / 3) + 1 && R.inj.crip,
    JSON.stringify(R.inj)
  );
  ok('части тела со стороной: −2 и −4, вид раны «конечность» и «кисть или стопа»', R.loc.join() === '-2,-4,limb,ext', R.loc.join());
  ok(
    'случайная часть тела со стороной (B552; кисть и ступня — по 1d)',
    R.rnd.join() === 'rleg,rarm,larm,lleg,rhand,rfoot,lhand,lfoot',
    R.rnd.join()
  );
  ok('надеть пару поверх левой стороны: левая снимается', R.wear1.join() === 'false,true', R.wear1.join());
  ok('надеть левую поверх пары: пара остается (слои)', R.wear2.join() === 'true,true', R.wear2.join());
  ok('слот «Руки» принимает одну сторону; сторона — только свою; пара — обе', R.cov.join() === 'true,false,true,true', R.cov.join());
  ok(
    'GCS: в свойствах общая часть, сторона — в third_party и возвращается при загрузке',
    R.gcs.loc === '[["hand"]]' && R.gcs.tp && /lhand/.test(R.gcs.back),
    JSON.stringify(R.gcs)
  );
  ok('GMentor: общая часть (стороны в формате нет)', R.gmx);
  // ---------- лавка ----------
  const S2 = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp');
    const d = {
      total: 150,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      money: 100000,
      moneyStart: 100000,
      coinMig: 1,
      origin: { race: 'человек', cls: 'воин' },
    };
    await api.charSave({ id: 'arp1-shop', name: 'Покупатель', system: 'avpp', data: d, facts: [], updated: new Date().toISOString() });
    return true;
  });
  ok('персонаж для лавки', S2);
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('char', { charId: 'arp1-shop', tab: 'sheet' }));
  await p.waitForTimeout(1500);
  const shopOpen = async q => {
    await p.evaluate(q => VTT.Rules.compendium(q, 'item', { side: true }), q);
    await p.waitForTimeout(900);
    await p.evaluate(q => {
      const b = [...document.querySelectorAll('#cpSide .cp-list .cp-nm b')].find(x => x.textContent.trim() === q);
      b && b.click();
    }, q);
    await p.waitForTimeout(600);
  };
  const shop = { opened: true };
  await shopOpen('Латный комплект');
  shop.setBtn = await p.evaluate(() => (document.querySelector('#cpSide [data-buy]') || {}).textContent || '');
  shop.setNote = await p.evaluate(() => !!document.querySelector('#cpSide .buy-set'));
  if (shop.setBtn) {
    await p.click('#cpSide [data-buy]');
    await p.waitForTimeout(800);
  }
  shop.afterSet = await p.evaluate(() => VTT.state.char.data.equip.map(e => e.name));
  await shopOpen('Кожаные перчатки жителя холмов');
  shop.pairBtn = await p.evaluate(() => (document.querySelector('#cpSide [data-buy]') || {}).textContent || '');
  shop.sideBtns = await p.evaluate(() => [...document.querySelectorAll('#cpSide [data-buyside]')].map(x => x.textContent));
  if (shop.pairBtn) {
    await p.click('#cpSide [data-buy]');
    await p.waitForTimeout(800);
  }
  if ((shop.sideBtns || []).length) {
    await p.click('#cpSide [data-buyside="l"]');
    await p.waitForTimeout(800);
  }
  shop.afterPair = await p.evaluate(() => VTT.state.char.data.equip.map(e => e.name + '|' + JSON.stringify((e.dr || []).map(z => z.loc))));
  await p.screenshot({ path: require('path').join(__dirname, 'arp1-shop.png') });
  ok('лавка открыта на персонаже', shop.opened, JSON.stringify(shop));
  ok(
    'у комплекта кнопка «Купить весь комплект» и список частей',
    /Купить весь комплект/.test(shop.setBtn || '') && shop.setNote,
    shop.setBtn
  );
  ok(
    '«Купить весь комплект» добавляет 5 частей',
    (shop.afterSet || []).filter(n => /^Латный комплект: /.test(n)).length === 5 && !(shop.afterSet || []).includes('Латный комплект'),
    JSON.stringify(shop.afterSet)
  );
  ok(
    'у пары кнопка «Купить пару» и «Только правую/левую сторону»',
    /Купить пару/.test(shop.pairBtn || '') && (shop.sideBtns || []).length === 2,
    JSON.stringify(shop)
  );
  ok(
    'куплены пара (обе кисти) и левая сторона (только левая кисть)',
    (shop.afterPair || []).some(x => /^Кожаные перчатки жителя холмов\|\[\["hand"\]\]$/.test(x)) &&
      (shop.afterPair || []).some(x => /левая сторона\|\[\["lhand"\]\]$/.test(x)),
    JSON.stringify(shop.afterPair)
  );
  await p.evaluate(async () => {
    try {
      await api.charDelete('arp1-shop');
    } catch (e) {}
  });
  ok('без ошибок страницы', !errs.length, errs.join('\n'));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`arp1: ${n} из ${res.length} OK`);
  process.exit(n === res.length ? 0 : 1);
})();
