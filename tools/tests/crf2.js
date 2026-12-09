// Ремесло D&D 5.5e (SRD 5.2.1) и PF2e (Player Core): цифры правил, раздел «Ремесло» в листе, списание денег, вещь в снаряжении,
// ход работ в персонаже. Запуск (нужен сервер на 8765): node tools/tests/crf2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  let p;
  const newPage = async () => {
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
    p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  };
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const W = (ms = 400) => p.waitForTimeout(ms);
  await newPage();
  const findSec = async sel => {
    if (await p.$(sel)) return true;
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of tabs) {
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(200);
      if (await p.$(sel)) return true;
    }
    return false;
  };
  // ширина: раздел не выходит за правый край блока на 1440 и 900
  const widths = async (sel, tag) => {
    for (const w of [1440, 900]) {
      await p.setViewportSize({ width: w, height: 900 });
      await W(500);
      await findSec(sel);
      const over = await p.evaluate(s => {
        const x = document.querySelector(s);
        if (!x) return 'нет раздела';
        const par = x.closest('section').getBoundingClientRect();
        return (
          [...x.querySelectorAll('*')]
            .filter(e => e.offsetParent && e.getBoundingClientRect().right > par.right + 1)
            .map(e => e.tagName + '.' + e.className)
            .join(' ') || 'ok'
        );
      }, sel);
      ok(tag + ' ' + w + ': ничего не выходит за правый край', over === 'ok', over);
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await W(300);
  };
  const toSheet = async () => {
    await p.evaluate(async () => api.charSave(state.char));
    await p.click('[data-tab="sheet"]');
    await W(1200);
  };
  const coins = () => p.evaluate(() => ({ ...(state.char.data.coins || {}) }));
  const cp = m => (m.pp || 0) * 1000 + (m.gp || 0) * 100 + (m.ep || 0) * 50 + (m.sp || 0) * 10 + (m.cp || 0);
  const cnt = id =>
    p.evaluate(i => (state.char.data.equip || []).filter(e => e.id === i).reduce((s, e) => s + (Number(e.qty) || 1), 0), id);

  // ================= D&D 5.5e =================
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="dnd2024"]');
  await W(2000);
  const nums = await p.evaluate(() => {
    const S = state.sys,
      D = state.char.data,
      C = VTT.CraftDnd,
      P = o => {
        const r = C.plan(S, D, o);
        return r && { need: r.need, mat: r.mat, tools: r.tools };
      };
    return {
      plate: P({ kind: 'item', pick: 'plate-armor' }),
      hcb: P({ kind: 'item', pick: 'heavy-crossbow' }),
      club: P({ kind: 'item', pick: 'club' }),
      pot: P({ kind: 'potion' }),
      rare: P({ kind: 'magic', pick: 'potion-of-invisibility' }),
      ring: P({ kind: 'magic', pick: (S.lib.magic.find(x => x.cat === 'Rings' && x.rarity === 'Rare') || {}).id }),
      arm: P({ kind: 'magic', pick: 'adamantine-armor', base: 'plate-armor' }),
      noTool: C.toolsFor(S.lib.equipment.find(e => e.id === 'shield')),
    };
  });
  ok(
    'латы: материалы 750 ЗМ, 150 дней (SRD 5.2.1, с. 103)',
    nums.plate && nums.plate.mat === 75000 && nums.plate.need === 150,
    JSON.stringify(nums.plate)
  );
  ok('латы — кузнечные инструменты', nums.plate && nums.plate.tools.join() === 'smiths-tools', JSON.stringify(nums.plate));
  ok('тяжелый арбалет: 5 дней (пример SRD)', nums.hcb && nums.hcb.need === 5 && nums.hcb.mat === 2500, JSON.stringify(nums.hcb));
  ok(
    'дубинка 1 СМ: материалы 5 ММ, 1 день; плотник или резчик',
    nums.club && nums.club.mat === 5 && nums.club.need === 1 && nums.club.tools.length === 2,
    JSON.stringify(nums.club)
  );
  ok('зелье лечения: 25 ЗМ, 1 день', nums.pot && nums.pot.mat === 2500 && nums.pot.need === 1, JSON.stringify(nums.pot));
  ok(
    'редкое зелье (расходуемое): вдвое — 1000 ЗМ, 25 дней (с. 206)',
    nums.rare && nums.rare.mat === 100000 && nums.rare.need === 25,
    JSON.stringify(nums.rare)
  );
  ok(
    'редкое кольцо: 2000 ЗМ, 50 дней, ювелир',
    nums.ring && nums.ring.mat === 200000 && nums.ring.need === 50 && nums.ring.tools.join() === 'jewelers-tools',
    JSON.stringify(nums.ring)
  );
  ok(
    'адамантиновые латы: 200 ЗМ + цена лат 1500 ЗМ, 10 дней',
    nums.arm && nums.arm.mat === 20000 + 150000 && nums.arm.need === 10,
    JSON.stringify(nums.arm)
  );
  ok('щита в списках «Craft» нет — инструмент назначает ведущий', nums.noTool.length === 0, JSON.stringify(nums.noTool));
  // персонаж: 100 ЗМ, владение кузнечными инструментами отмечено вручную, самих инструментов пока нет
  await p.evaluate(() => {
    const D = state.char.data;
    D.coins = { gp: 100 };
    D.craft = { tools: ['smiths-tools'], formulas: [], jobs: [] };
    VTT.CraftDnd.st.kind = 'item';
    VTT.CraftDnd.st.pick = '';
    VTT.CraftDnd.st.help = 0;
  });
  await toSheet();
  ok('D&D: раздел «Ремесло» в листе', await findSec('.c5'));
  await p.selectOption('[data-c5pick]', 'longsword');
  await W(400);
  let info = await p.$eval('.c5-info', x => x.innerText).catch(() => '');
  ok('без инструментов в снаряжении «Начать» недоступна', /нет в снаряжении/.test(info) && (await p.$('[data-c5start][disabled]')), info);
  await p.evaluate(() => {
    const t = state.sys.lib.equipment.find(e => e.id === 'smiths-tools');
    state.char.data.equip.push({ ...t, uid: 'st1', qty: 1 });
    VTT.render && VTT.render();
  });
  await W(600);
  await findSec('.c5');
  info = await p.$eval('.c5-info', x => x.innerText).catch(() => '');
  ok('длинный меч: материалы 7 ЗМ 5 СМ, 2 дня', /материалы 7 ЗМ 5 СМ, время 2 дня/.test(info), info);
  const m0 = cp(await coins());
  await p.click('[data-c5start]:not([disabled])');
  await W(500);
  const m1 = cp(await coins()),
    jobs = await p.evaluate(() => state.char.data.craft.jobs.map(j => [j.name, j.need, j.done]));
  ok('«Начать»: списано 750 ММ', m0 - m1 === 750, `${m0} → ${m1}`);
  ok('работа сохранена в персонаже', jobs.length === 1 && jobs[0][1] === 2, JSON.stringify(jobs));
  const ls0 = await cnt('longsword');
  await p.click('[data-c5day]');
  await W(400);
  ok('после 1 дня вещи еще нет', (await cnt('longsword')) === ls0);
  const saved = await p.evaluate(async () => (await api.charLoad(state.char.id)).data.craft.jobs[0].done).catch(() => null);
  ok('ход работы записан в файл персонажа', saved === 1 || saved === null, String(saved));
  await p.click('[data-c5day]');
  await W(400);
  ok('после 2 дней длинный меч в снаряжении', (await cnt('longsword')) === ls0 + 1);
  ok('работа закрыта', (await p.evaluate(() => state.char.data.craft.jobs.length)) === 0);
  // помощник делит время: латы за деньги не по карману — проверим на щите? нет, на палице: 2 СМ -> 1 день; возьмем боевой молот 15 ЗМ (2 дня) с помощником — 1 день
  await p.fill('[data-c5help]', '1');
  await p.dispatchEvent('[data-c5help]', 'change');
  await W(300);
  await p.selectOption('[data-c5pick]', 'warhammer');
  await W(400);
  info = await p.$eval('.c5-info', x => x.innerText).catch(() => '');
  ok('с помощником время делится: 1 день (2 на одного)', /время 1 день \(2 дня на одного\)/.test(info), info);
  await p.click('[data-c5start]:not([disabled])');
  await W(400);
  await p.click('[data-c5day]');
  await W(400);
  ok('боевой молот за 1 день с помощником', (await cnt('warhammer')) === 1);
  // нехватка денег
  await p.evaluate(() => (state.char.data.coins = { gp: 1 }));
  await p.selectOption('[data-c5pick]', 'breastplate');
  await W(400);
  await p.click('[data-c5start]:not([disabled])');
  await W(400);
  ok('не хватает денег — работа не начата', (await p.evaluate(() => state.char.data.craft.jobs.length)) === 0);
  // незаконченная работа в таблице: проверка ширины
  await p.evaluate(() => (state.char.data.coins = { gp: 100 }));
  await p.selectOption('[data-c5pick]', 'longsword');
  await W(300);
  await p.click('[data-c5start]:not([disabled])');
  await W(400);
  await widths('.c5', 'D&D');

  // ================= PF2e =================
  await newPage();
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="pf2e"]');
  await W(2000);
  const pn = await p.evaluate(() => {
    const S = state.sys,
      D = state.char.data,
      C = VTT.CraftPf2;
    D.level = 3;
    D.skills = [...new Set([...(D.skills || []), 'crafting'])];
    D.feats = { ...(D.feats || {}), 'skill-2': 'alchemical-crafting' };
    D.equip = [...(D.equip || []), { ...S.lib.equipment.find(e => e.id === 'artisan-s-toolkit'), uid: 'tk', qty: 1 }];
    D.coins = { gp: 50 };
    D.craft = { tools: [], formulas: [], jobs: [] };
    const P = (id, n) => {
      const r = C.plan(S, D, id, n);
      return r && { dc: r.dc, mat: r.mat, setup: r.setup, n: r.n, qty: r.qty, ok: r.ok, why: r.why };
    };
    const unc = S.lib.equipment.find(
      e => e.rar === 'uncommon' && e.lvl === 1 && !(e.traits || []).includes('magical') && !(e.traits || []).includes('alchemical')
    );
    const hi = S.lib.equipment.find(e => e.lvl === 5);
    const cons = S.lib.equipment.find(
      e => e.lvl === 1 && e.rar === 'common' && (e.traits || []).includes('alchemical') && (e.traits || []).includes('consumable')
    );
    return {
      ls: P('longsword'),
      arrows: P('arrows'),
      unc: unc && P(unc.id),
      hi: hi && P(hi.id),
      cons: cons && P(cons.id, 9),
      rank: (PF2.calc(S, D).skills.find(s => s.id === 'crafting') || {}).rank,
      inc: [C.income(1, 1), C.income(3, 2), C.income(21, 4), C.income(10, 3)],
      deg: [
        C.degree(25, 15, 15),
        C.degree(15, 10, 15),
        C.degree(14, 10, 15),
        C.degree(5, 3, 15),
        C.degree(14, 20, 15),
        C.degree(16, 1, 15),
      ],
      dc: [C.DC[0], C.DC[1], C.DC[9], C.DC[17], C.DC[20]],
    };
  });
  ok('PF2e: Ремесло обучено', pn.rank === 1, String(pn.rank));
  ok('КС по уровню (GM Core, с. 52): 0→14, 1→15, 9→26, 17→36, 20→40', pn.dc.join() === '14,15,26,36,40', pn.dc.join());
  ok(
    'длинный меч 0 ур.: КС 14, материалы 50 ММ, подготовка 2 дня',
    pn.ls && pn.ls.dc === 14 && pn.ls.mat === 50 && pn.ls.setup === 2 && pn.ls.ok,
    JSON.stringify(pn.ls)
  );
  ok('стрелы (немагические боеприпасы): партия 10', pn.arrows && pn.arrows.qty === 10, JSON.stringify(pn.arrows));
  ok(
    'необычная вещь: КС +2 и нужна формула',
    pn.unc && pn.unc.dc === 17 && pn.unc.why.some(w => /формула/.test(w)),
    JSON.stringify(pn.unc)
  );
  ok('вещь выше уровня персонажа — нельзя', pn.hi && pn.hi.why.some(w => /выше уровня/.test(w)), JSON.stringify(pn.hi));
  ok(
    "алхимический расходуемый: партия до 4, нужен Alchemist's Lab",
    pn.cons && pn.cons.n === 4 && pn.cons.why.some(w => /Alchemist's Lab/.test(w)),
    JSON.stringify(pn.cons)
  );
  ok('доход за день (Player Core, с. 228): 2 СМ, 5 СМ, 300 ЗМ, 6 ЗМ', pn.inc.join() === '20,50,30000,600', pn.inc.join());
  ok('степени успеха: ±10, натуральные 20 и 1', pn.deg.join() === '3,2,1,0,2,1', pn.deg.join());
  await toSheet();
  ok('PF2e: раздел «Ремесло» в листе', await findSec('.p2c'));
  await p.selectOption('[data-p2pick]', 'longsword');
  await W(400);
  const pi = await p.$eval('.p2-info', x => x.innerText).catch(() => '');
  ok('длинный меч: КС 14, материалы 5 СМ', /КС 14/.test(pi) && /материалы 5 СМ/.test(pi), pi);
  const q0 = cp(await coins());
  await p.click('[data-p2start]:not([disabled])');
  await W(400);
  ok('«Начать»: списано 50 ММ', q0 - cp(await coins()) === 50, `${q0} → ${cp(await coins())}`);
  await p.click('[data-p2day]');
  await W(300);
  await p.click('[data-p2day]');
  await W(300);
  // проверка: натуральная 20 — критический успех
  await p.evaluate(() => (Math.random = () => 0.999));
  await p.click('[data-p2day]');
  await W(600);
  const j1 = await p.evaluate(
    () =>
      state.char.data.craft.jobs[0] && {
        st: state.char.data.craft.jobs[0].stage,
        deg: state.char.data.craft.jobs[0].deg,
        rem: state.char.data.craft.jobs[0].rem,
        per: state.char.data.craft.jobs[0].per,
      }
  );
  ok(
    'после подготовки — проверка; крит. успех: остаток 50 ММ, за день по 4 ур. (уровень 3 + 1, обучен) — 7 СМ',
    j1 && j1.st === 'work' && j1.deg === 3 && j1.rem === 50 && j1.per === 70,
    JSON.stringify(j1)
  );
  const ls1 = await cnt('longsword');
  await p.click('[data-p2day]');
  await W(400);
  ok(
    'день работы закрыл остаток — меч в снаряжении',
    (await cnt('longsword')) === ls1 + 1 && (await p.evaluate(() => state.char.data.craft.jobs.length)) === 0
  );
  // крит. провал: 10% материалов пропадает
  await p.selectOption('[data-p2pick]', 'longsword');
  await W(300);
  const k0 = cp(await coins());
  await p.click('[data-p2start]:not([disabled])');
  await W(300);
  await p.click('[data-p2day]');
  await W(200);
  await p.click('[data-p2day]');
  await W(200);
  await p.evaluate(() => (Math.random = () => 0));
  await p.click('[data-p2day]');
  await W(600);
  const k1 = cp(await coins());
  ok('критический провал: потеряно 10% материалов (5 ММ), остальное спасено', k0 - k1 === 5, `${k0} → ${k1}`);
  // доплата остатка
  await p.evaluate(() => (Math.random = () => 0.6));
  await p.click('[data-p2start]:not([disabled])');
  await W(300);
  for (let i = 0; i < 3; i++) {
    await p.click('[data-p2day]');
    await W(300);
  }
  const j2 = await p.evaluate(() => state.char.data.craft.jobs[0] || null);
  if (j2 && j2.stage === 'work') {
    const f0 = cp(await coins()),
      c0 = await cnt('longsword');
    await p.evaluate(() => (document.querySelector('#dice').hidden = true));
    await p.click('[data-p2fin]');
    await W(400);
    ok(
      '«Доплатить»: остаток списан, меч в снаряжении',
      f0 - cp(await coins()) === j2.rem && (await cnt('longsword')) === c0 + 1,
      JSON.stringify(j2)
    );
  } else ok('проверка с 0.6 дает успех', false, JSON.stringify(j2));
  // формула: подготовка 1 день
  await p.evaluate(() => (document.querySelector('#dice').hidden = true));
  await p.click('[data-p2formula]');
  await W(400);
  const ff = await p.evaluate(() => ({
    f: state.char.data.craft.formulas,
    p: VTT.CraftPf2.plan(state.sys, state.char.data, 'longsword').setup,
  }));
  ok('купленная формула: подготовка 1 день', ff.f.includes('longsword') && ff.p === 1, JSON.stringify(ff));
  await widths('.p2c', 'PF2e');
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
