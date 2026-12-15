// АвПП: сверка с путеводителем 1.22d — цена ремесла с качеством (11.2–11.3), провал на белом — серое (11.6),
// ступень Мастер недоступна (9.2), школа урона заклинаний из библиотеки (10.3, 7.3), нет сопротивления Свету (10.3),
// Цепное исцеление только у шамана (7.3), бес 37 очков (решение автора 06.12.2026).
// Запуск (нужен сервер на 8765): node tools/tests/avx1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(2000);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());

  // ---------- правила без интерфейса: школы, списки классов, бес ----------
  const r = await p.evaluate(async () => {
    const S = await Sys.get('avpp');
    const G = Sys.eng(S);
    await G.lib(S);
    const { AvSchools: A } = await import('./avpp-schools.js');
    const out = {};
    // заклинание из библиотеки GURPS (без пометки «Школа урона») у персонажа класса
    const sch = (cls, en) => {
      const L = S.lib.spells.find(x => x.name === en) || { name: en };
      const sp = JSON.parse(JSON.stringify(L));
      delete sp.local_notes;
      const ch = { system: 'avpp', data: { origin: { cls }, spells: [sp], equip: [], traits: [] } };
      return A.schoolOf({}, { name: en }, ch);
    };
    out.sch = {
      druidSun: sch('друид', 'Sunbolt'),
      priestSun: sch('жрец', 'Sunbolt'),
      palSun: sch('паладин', 'Sunbolt'),
      shamLight: sch('шаман', 'Lightning'),
      shamFrost: sch('шаман', 'Frostbite'),
      warFlame: sch('чернокнижник', 'Flame Jet'),
      mageFire: sch('маг', 'Explosive Fireball'),
      priestPain: sch('жрец', 'Pain'),
      druidWind: sch('друид', 'Windstorm'),
      light: sch('жрец', 'Light'),
    };
    // в GURPS без сеттинга правило не действует
    out.g4 = A.spellSchool({ name: 'Sunbolt' }, { system: 'gurps4', data: {} });
    // ручной выбор главнее
    out.manual = A.schoolOf(
      { tschool: 'fire' },
      { name: 'Sunbolt' },
      { system: 'avpp', data: { origin: { cls: 'жрец' }, spells: [{ name: 'Sunbolt' }] } }
    );
    // сопротивления Свету нет
    out.noRes = [A.noRes('Сопротивление школе (Свет)'), A.noRes('Сопротивление школе (Огонь)')];
    const tg = {
      system: 'avpp',
      data: {
        traits: [
          { name: 'Сопротивление школе (Свет)', levels: 3 },
          { name: 'Сопротивление школе (Огонь)', levels: 2 },
        ],
      },
    };
    out.res = [A.targetVs({}, tg, 'holy').res, A.targetVs({}, tg, 'fire').res];
    // Цепное исцеление: только шаман
    const ch = S.lib.spells.find(x => x.name === 'Chain Heal');
    out.chain = ['шаман', 'жрец', 'друид', 'паладин'].map(k => !!G.classSpells(S, { origin: { cls: k } }).ok(ch));
    out.minor = ['жрец', 'друид'].map(
      k => !!G.classSpells(S, { origin: { cls: k } }).ok(S.lib.spells.find(x => x.name === 'Minor Healing'))
    );
    // бес по путеводителю 7.1
    const R = G.buildAlly(S, 'бес'),
      C = G.calc(R.d);
    out.imp = {
      spent: C.pts.spent,
      miss: R.miss,
      traits: R.d.traits.map(t => (t.ru || t.name) + ':' + (t.levels || '') + ':' + G.traitCost(t)),
      skills: R.d.skills.map(k => G.skillLevel(R.d, k).lvl + '/' + k.points),
      hp: C.hp,
    };
    out.impSrc = /1\.22d/.test(
      S.lib.setting.allies ? JSON.stringify((await (await fetch('systems/avpp/lib/allies.json')).json()).src) : ''
    );
    // ступень Мастер недоступна: 16 очков — Искусник
    out.tier = [VTT.Craft.tierOf(16), VTT.Craft.tierOf(12), VTT.Craft.TIERS[VTT.Craft.tierOf(20)][0]];
    return out;
  });
  const s = r.sch;
  ok('Sunbolt у друида — Тайная магия (Лунный огонь, 7.3)', s.druidSun === 'arcane', s.druidSun);
  ok('Sunbolt у жреца и паладина — Свет', s.priestSun === 'holy' && s.palSun === 'holy', s.priestSun + ' ' + s.palSun);
  ok('Молния шамана — Природа, Обморожение — Лед', s.shamLight === 'nature' && s.shamFrost === 'frost', JSON.stringify(s));
  ok('Струя огня и Разрывной огненный шар — Огонь', s.warFlame === 'fire' && s.mageFire === 'fire', JSON.stringify(s));
  ok('Боль — Тьма, Буря (Ураган) друида — Природа', s.priestPain === 'shadow' && s.druidWind === 'nature', JSON.stringify(s));
  ok('неопределимое (Свет, Light) — физический, как раньше', s.light === 'phys', s.light);
  ok('в GURPS без сеттинга школы нет', r.g4 === '', r.g4);
  ok('ручной выбор школы главнее', r.manual === 'fire', r.manual);
  ok('«Сопротивление школе (Свет)» не берется', r.noRes[0] === true && r.noRes[1] === false, JSON.stringify(r.noRes));
  ok('сопротивление Свету не действует, Огню — действует', r.res[0] === 0 && r.res[1] === 2, JSON.stringify(r.res));
  ok(
    'Цепное исцеление: шаман да; жрец, друид, паладин — нет',
    JSON.stringify(r.chain) === '[true,false,false,false]',
    JSON.stringify(r.chain)
  );
  ok('Малое лечение жрецу и друиду по-прежнему открыто', JSON.stringify(r.minor) === '[true,true]', JSON.stringify(r.minor));
  const im = r.imp;
  // бес — 37 очков по решению автора 06.12.2026 (свободные 9 очков сверх шаблона [28] путеводителя 7.1 распределены)
  ok('бес: 37 очков (решение автора)', im.spent === 37, im.spent);
  ok('бес: все записи из библиотеки', !im.miss.length, im.miss.join(', '));
  ok(
    'бес: Дополнительные ЕЖ 2, ЕЖ 8',
    im.traits.some(t => /Дополнительные ЕЖ|Extra Hit/.test(t)) && im.hp === 8,
    im.traits.join(' | ') + ' ЕЖ ' + im.hp
  );
  ok('бес: Природная атака 14 [4], Скрытность 13 [4], Заговаривание зубов 11 [2]', im.skills.join() === '14/4,13/4,11/2', im.skills.join());
  ok(
    '16+ очков — все еще Искусник (Мастер пока недоступна)',
    r.tier[0] === 3 && r.tier[1] === 3 && r.tier[2] === 'Искусник',
    JSON.stringify(r.tier)
  );

  // ---------- ремесло в листе ----------
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  await p.click('[data-avrace="дворф"]');
  await W(500);
  await p.click('[data-wotab="class"]');
  await W(300);
  await p.click('[data-avcls="воин"]');
  await W(500);
  await p.evaluate(async () => {
    state.char.name = 'Кузнец';
    const L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing' || s.name === 'Blacksmithing');
    GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 8;
    d.money = 100000;
    d.equip.push({ id: 'tk1', name: 'Набор кузнеца', qty: 1 });
    // оружие сеттинга с качеством: свой рецепт (материалы покупаются за половину цены)
    const it = state.sys.lib.equipment.find(
      e => e.src === 'S' && (e.weapons || []).length && /Металл/.test(e.notes || '') && Number(e.value) > 0
    );
    window.__wpn = it.name;
    d.recipes = [
      { id: 'rw', item: it.id, name: it.name, prof: 'Кузнечное дело', tier: 0, ings: [], own: true },
      { id: 'rm', item: it.id, name: it.name + ' (М)', prof: 'Кузнечное дело', tier: 4, ings: [], own: true },
    ];
    d.recStart = ['Кузнечное дело'];
    await api.charSave(state.char);
  });
  await p.click('[data-tab="sheet"]');
  await W(1200);
  // ремесло — в книге профессий (раздела «Ремесло» в листе нет с 15.12.2026): профессия и рецепт номер i в D.recipes
  let curProf = '';
  const findCraft = async (prof = curProf, i = 0) => {
    curProf = prof;
    if (!(await p.$('.bf-win .pw-cols'))) {
      await p.evaluate(pr => VTT.ProfWin.open(null, null, pr), prof);
      await W(500);
    }
    await p.click(`[data-pwsel="i:${i}"]`).catch(() => {});
    await W(250);
    return !!(await p.$('[data-pwmake]'));
  };
  ok('книга профессий: рецепт кузнеца с «Создать»', await findCraft('Кузнечное дело'));
  await p.check('[data-pwbuy]');
  await p.selectOption('[data-pwt]', 'basic');
  await W(200);
  const rowTxt = () => p.$eval('.pw-facts', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
  const w0 = await rowTxt();
  await p.selectOption('[data-pwq]', 'green');
  await W(400);
  const w1 = await rowTxt();
  ok('карточка рецепта: материалы и время растут с качеством', w0 && w1 && w0 !== w1, w0 + ' → ' + w1);
  const cost = await p.evaluate(() => {
    const S = state.sys,
      D = state.char.data,
      r = D.recipes[0],
      it = S.lib.equipment.find(e => e.id === r.item);
    return {
      w: VTT.Craft.costOf(S, r, it, ''),
      g: VTT.Craft.costOf(S, r, it, 'green'),
      b: VTT.Craft.costOf(S, r, it, 'blue'),
      gray: VTT.Craft.costOf(S, r, it, 'gray'),
    };
  });
  ok(
    'цена по рецепту: белое × 5 = зеленое, × 20 = синее (11.2)',
    Math.abs(cost.g - cost.w * 5) < 1e-6 && Math.abs(cost.b - cost.w * 20) < 1e-6,
    JSON.stringify(cost)
  );
  // броски с заданными кубиками: dice — значения трех кубиков
  const makeWith = async (q, dice) => {
    await findCraft();
    // у зелья выбора качества нет — выбранное раньше качество все равно стоит (проверка, что оно не действует)
    if (await p.$('[data-pwq]')) await p.selectOption('[data-pwq]', q);
    else await p.evaluate(v => (VTT.Craft.st.q = v), q);
    await W(100);
    const before = await p.evaluate(() => ({ m: state.char.data.money, n: state.char.data.equip.length }));
    await p.evaluate(d => {
      window.__rnd = Math.random;
      let i = 0;
      Math.random = () => (i < d.length ? (d[i++] - 0.5) / 6 : window.__rnd());
    }, dice);
    await p.click('[data-pwmake]');
    await W(800);
    await p.evaluate(() => (Math.random = window.__rnd));
    const txt = await p.textContent('#toast').catch(() => '');
    const after = await p.evaluate(() => {
      const e = state.char.data.equip[state.char.data.equip.length - 1];
      return {
        m: state.char.data.money,
        n: state.char.data.equip.length,
        last: { name: e.name, q: (e.grade || {}).q || '', v: Number(e.value) },
      };
    });
    await findCraft();
    return { before, after, txt };
  };
  const lvl = await p.evaluate(() => VTT.Craft.profsOf(state.sys, state.char.data).find(x => x.ru === 'Кузнечное дело').lvl);
  ok('уровень кузнеца для броска ≤ 13 (для проверки провала)', lvl >= 6 && lvl <= 13, lvl);
  // успех зеленого: 3+3+3 = 9 при умении −2 за зеленое
  // три кубика с заданной суммой
  const split = sum => {
    const a = Math.min(6, sum - 2),
      b2 = Math.min(6, sum - a - 1);
    return [a, b2, sum - a - b2];
  };
  const g = await makeWith('green', split(Math.max(5, Math.min(lvl - 2, 10))));
  const spentG = Math.round((g.before.m - g.after.m) * 100) / 100;
  ok('зеленое: успех, вещь зеленая', /Успех/.test(g.txt) && g.after.last.q === 'green', g.txt);
  ok(
    'зеленое: материалы — половина цены зеленой вещи',
    Math.abs(spentG - Math.ceil((cost.g / 2) * 100 - 1e-6) / 100) < 0.011,
    spentG + ' / ' + cost.g
  );
  ok('зеленое: цена готовой вещи — по качеству', Math.abs(g.after.last.v - cost.g) < 0.02, g.after.last.v + ' / ' + cost.g);
  ok('время работы — по цене с качеством (день за 2с)', /Время:/.test(g.txt), g.txt);
  // провал белого: сумма кубиков = умение + 1 (не критический) → серое
  const d3 = split(lvl + 1);
  const f = await makeWith('', d3);
  const spentF = Math.round((f.before.m - f.after.m) * 100) / 100;
  ok(
    'провал на белом: вещь серая (11.6)',
    /Провал: вещь на ступень хуже — серое/.test(f.txt) && f.after.last.q === 'gray',
    f.txt + ' ' + JSON.stringify(d3)
  );
  ok(
    'провал на белом: материалы потрачены полностью (вещь есть)',
    Math.abs(spentF - Math.ceil((cost.w / 2) * 100 - 1e-6) / 100) < 0.011,
    spentF
  );
  // рецепт ступени Мастер: «Сделать» недоступна
  await findCraft('Кузнечное дело', 1);
  const mst = await p.evaluate(() => {
    const b = document.querySelector('[data-pwmake]');
    return { why: b ? b.dataset.pwwhy || '' : '', txt: document.querySelector('.pw-right').innerText };
  });
  ok('рецепт ступени Мастер: «Создать» объясняет, почему нельзя', /Мастер пока недоступна/.test(mst.why), mst.why);
  ok('в карточке: «Мастер (пока недоступна)»', /Мастер \(пока недоступна\)/.test(mst.txt), '');
  // зелье (без качества): провал — пропадает половина материалов
  await p.evaluate(async () => {
    const d = state.char.data,
      L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Алхимия' || s.en === 'Alchemy');
    GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
    d.skills[d.skills.length - 1].points = 8;
    const it = state.sys.lib.equipment.find(e => e.name === 'Слабое лечебное зелье');
    d.recipes.unshift({ id: 'rp', item: it.id, name: it.name, prof: 'Алхимия', tier: 0, ings: [], own: true });
    d.recStart = [...(d.recStart || []), 'Алхимия'];
    await api.charSave(state.char);
  });
  await p.evaluate(() => VTT.render && VTT.render());
  await W(600);
  await p.evaluate(() => VTT.ProfWin.close());
  await W(300);
  await findCraft('Алхимия', 0);
  await p.check('[data-pwbuy]');
  await p.selectOption('[data-pwt]', 'basic');
  const lvA = await p.evaluate(() => VTT.Craft.profsOf(state.sys, state.char.data).find(x => x.ru === 'Алхимия').lvl);
  const pc = await p.evaluate(() => {
    const S = state.sys,
      r = state.char.data.recipes[0];
    return VTT.Craft.costOf(
      S,
      r,
      S.lib.equipment.find(e => e.id === r.item),
      'green'
    );
  });
  const dA = split(lvA + 1);
  // качество у зелья не действует, даже если выбрано зеленое
  const pf = await makeWith('green', dA);
  const spentP = Math.round((pf.before.m - pf.after.m) * 100) / 100;
  ok('зелье: провал — хуже некуда, пропала половина материалов', /хуже некуда/.test(pf.txt) && pf.after.n === pf.before.n, pf.txt);
  ok(
    'зелье: качество на цену не влияет, списана четверть цены',
    Math.abs(spentP - Math.ceil((pc / 4) * 100 - 1e-6) / 100) < 0.011,
    spentP + ' / ' + pc
  );
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
