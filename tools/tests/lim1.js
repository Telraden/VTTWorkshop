// Лист GURPS и АвПП: желтые и красные значения (пределы Basic Set с учетом расы, снижение ранами, усталостью, нагрузкой),
// пороги «Раны и усталость», эффект направленного заклинания на столе. Снимки — tools/tests/out/lim1-*.png
// Запуск (нужен сервер на 8765): node tools/tests/lim1.js
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  fs.mkdirSync('tools/tests/out', { recursive: true });
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // расчет: пределы и снижения
  const L = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    await GURPS4.lib(S);
    const d = {
      total: 300,
      tl: 3,
      attrs: { dx: 11, will: -4, hp: 5, bm: 3 },
      tplAttr: { r1: { kind: 'race', attrs: { dx: 1 } } },
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      hpLost: 13,
      fpLost: 8,
      conds: [{ id: 'reeling' }, { id: 'tired' }],
    };
    const K = GURPS4.calc(d),
      M = GURPS4.limits(d, K),
      T = GURPS4.thresholds(K);
    return {
      K: {
        dx: K.dx,
        dodge: K.dodge,
        dodge0: K.dodge0,
        move: K.move,
        move0: K.move0,
        st: K.st,
        stE: K.stE,
        reeling: K.reeling,
        tired: K.tired,
      },
      M,
      T,
    };
  });
  ok('ЛВ 21 при расовой прибавке +1 — на пределе (желтое)', L.M.dx && L.M.dx.lv === 'y', JSON.stringify(L.M.dx));
  ok('Воля ИН −4 — на пределе (желтое)', L.M.will && L.M.will.lv === 'y', JSON.stringify(L.M.will));
  ok('ЕЖ +5 при СЛ 10 — больше 30% (красное)', L.M.hp && L.M.hp.lv === 'r', JSON.stringify(L.M.hp));
  ok('Базовый ход +3 — на пределе (желтое)', L.M.bm && L.M.bm.lv === 'y', JSON.stringify(L.M.bm));
  ok(
    'Измотан и Устал: ход и уклонение вчетверо, СЛ вдвое',
    L.K.reeling && L.K.tired && L.K.dodge === Math.max(1, Math.ceil(Math.ceil(L.K.dodge0 / 2) / 2)) && L.K.stE === 5,
    JSON.stringify(L.K)
  );
  ok('снижение уклонения и хода — красное, СЛ — красное', L.M.dodge.lv === 'r' && L.M.move.lv === 'r' && L.M.st.lv === 'r');
  ok('пороги ран при ЕЖ 15: 11, 15, 30 … 90', L.T.hp.map(x => x[0]).join(',') === '11,15,30,45,60,75,90', L.T.hp.map(x => x[0]).join(','));
  // лист: классы и таблица порогов
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await W(2200);
  await p.evaluate(async () => {
    const c = state.char;
    c.name = 'Пределы';
    Object.assign(c.data.attrs, { dx: 10, will: -4, hp: 5 });
    c.data.hpLost = 11;
    c.data.fpLost = 8;
    c.data.conds = [{ id: 'reeling' }, { id: 'tired' }];
    c.data.total = 1000;
    // лист с вкладками («Старый» вид, C.view = 'tabs'): «Новый» вид по умолчанию с 20.12.2026 открывается на «Инвентаре»
    c.view = 'tabs';
    await api.charSave(c);
  });
  await p.click('#goHome');
  await W(500);
  await p.click('.copen >> text=Пределы');
  await W(900);
  await p.click('[data-tab="sheet"]');
  await W(1500);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
  let found = (await p.$('.g-wnd')) ? 'main' : null;
  for (const t of found ? [] : tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    if (await p.$('.g-wnd')) {
      found = t;
      break;
    }
  }
  await p.screenshot({ path: 'tools/tests/out/lim1-sheet.png' });
  ok('в листе есть «Раны и усталость»', !!found, found);
  const dom = await p.evaluate(() => ({
    y: document.querySelectorAll('.lim-y').length,
    r: document.querySelectorAll('.lim-r').length,
    cur: [...document.querySelectorAll('.g-wnd-t tr.cur td:last-child')].map(x => x.textContent),
    tip: (x => (x ? x.dataset.tip || x.title || '' : ''))(document.querySelector('.lim-r')),
  }));
  ok(
    'в листе есть желтые и красные значения с подсказкой',
    dom.y > 0 && dom.r > 0 && dom.tip.length > 5,
    JSON.stringify(dom).slice(0, 300)
  );
  ok(
    'текущий порог ран и усталости выделен',
    dom.cur.length === 2 && /Измотан/.test(dom.cur[0]) && /Устал/.test(dom.cur[1]),
    dom.cur.join(' | ')
  );
  const box = await p.$('.g-wnd');
  if (box) {
    await box.scrollIntoViewIfNeeded();
    const r = await box.boundingBox();
    await p.screenshot({
      path: 'tools/tests/out/lim1-wounds.png',
      clip: { x: 0, y: Math.max(0, r.y - 260), width: 1440, height: Math.min(900, r.height + 320) },
    });
  }
  // заклинание по цели на столе: эффект снаряда
  const fx = await p.evaluate(async () => {
    const sp = state.sys.lib.spells.find(s => s.name === 'Fireball');
    // эффекты заклинаний — со столом (ленивый модуль table, app/lazy.js)
    await VTT.Lazy.need('table');
    return sp ? VTT.SpellFx.spellFx(sp) : null;
  });
  ok('Огненный шар — снаряд огня', fx && fx.k === 'rocket' && fx.el === 'fire', JSON.stringify(fx));
  const cid = await p.evaluate(() => state.char.id);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const played = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.addExternal({ charId: cid, name: 'Пределы' });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'tg', name: 'Мишень', x: g * 9, y: g * 3, size: 1, hp: { v: 10, max: 10 } });
    TS.tgts = ['tg'];
    const n0 = (TS.sc._fx || []).length;
    let ok = false;
    for (let i = 0; i < 12 && !ok; i++) {
      const { rollAny } = await import('./util.js');
      rollAny({ kind: 'gurps', title: 'Fireball', target: 16, tags: ['skill'], fx: { k: 'rocket', el: 'fire' }, cid });
      ok = (TS.sc._fx || []).length > n0;
    }
    return { ok, n: (TS.sc._fx || []).length, last: (TS.sc._fx || []).slice(-1)[0] };
  }, cid);
  ok(
    'успешный бросок заклинания — снаряд от заклинателя к цели',
    played.ok && played.last && played.last.k === 'rocket',
    JSON.stringify(played).slice(0, 200)
  );
  // оружие из снаряжения эффект не запускает
  const weap = await p.evaluate(() => VTT.SpellFx.spellFx({ name: 'Broadsword' }));
  ok('меч — без эффекта заклинания', !weap);
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nlim1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
