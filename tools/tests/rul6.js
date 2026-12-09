// Остаток аудита D&D, PF2e и GURPS 0.043a: бонусы магических предметов D&D по SRD 5.2.1 (Dwarven Plate, Demon Armor,
// Bracers of Defense, Robe of the Archmagi), таблица опыта D&D (SRD 5.2.1, Character Advancement, с. 23),
// группы оружия PF2e (Fighter Weapon Mastery 5 ур., Weapon Legend 13 ур.), три языка для Gift of Tongues и Gift of Letters
// (GURPS Magic, M46; GURPS и АвПП).
// Запуск: node tools/tests/serve.js (сервер на 8765), затем node tools/tests/rul6.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [],
    res = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const ok = (name, cond, info = '') => {
    res.push([!!cond, name]);
    console.log((cond ? 'OK   ' : 'FAIL ') + name + (info && !cond ? ' — ' + info : ''));
  };
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);

  // ---------- D&D: магические предметы и опыт ----------
  const dn = await p.evaluate(async () => {
    const S = await VTT.Sys.get('dnd2024');
    await VTT.DND.lib(S);
    const DND = VTT.DND,
      L = S.lib,
      o = {};
    const mag = name => {
        const m = L.magic.find(x => x.name === name);
        return { id: m.id, name: m.name, magic: true, rarity: m.rarity, cat: m.cat, attuned: true, equipped: true, qty: 1 };
      },
      base = id => ({ ...JSON.parse(JSON.stringify(L.equipment.find(x => x.id === id))), equipped: true, qty: 1 }),
      ch = (cls, n, equip, more = {}) => ({
        ...DND.blank(S),
        hist: Array.from({ length: n }, () => ({ cls })),
        base: { str: 10, dex: 14, con: 10, int: 16, wis: 10, cha: 10 },
        equip,
        ...more,
      }),
      K = d => DND.calc(S, d);
    // ЛОВ 14 → +2
    o.none = K(ch('fighter', 1, [])).ac; // 12
    o.plate = K(ch('fighter', 1, [base('plate-armor')])).ac; // 18
    o.dwarven = K(ch('fighter', 1, [base('plate-armor'), mag('Dwarven Plate')])).ac; // 20
    const dem = ch('fighter', 1, [base('chain-mail'), mag('Demon Armor')]),
      kd = K(dem);
    o.demon = kd.ac; // 16 + 1
    o.demonNote = kd.mg.notes.join(' | ');
    o.demonUa = DND.attacks(S, dem, kd)[0];
    o.bracers = K(ch('wizard', 1, [mag('Bracers of Defense')])).ac; // 12 + 2
    o.bracersArm = K(ch('wizard', 1, [base('leather-armor'), mag('Bracers of Defense')])).ac; // 11 + 2 = 13, без бонуса
    o.bracersSh = K(ch('wizard', 1, [base('shield'), mag('Bracers of Defense')])).ac; // 12 + 2 щит, без бонуса
    const rb = K(ch('wizard', 1, [mag('Robe of the Archmagi')])),
      w0 = K(ch('wizard', 1, []));
    o.robe = [rb.ac, rb.acSrc, rb.cast[0].dc - w0.cast[0].dc, rb.cast[0].atk - w0.cast[0].atk, rb.mg.notes.join(' | ')];
    o.robeArm = K(ch('wizard', 1, [base('leather-armor'), mag('Robe of the Archmagi')])).ac; // 11 + 2, базового 15 нет
    // не настроенный предмет бонуса не дает
    const na = mag('Bracers of Defense');
    na.attuned = false;
    o.bracersNa = K(ch('wizard', 1, [na])).ac;
    // Ioun Stone и Arrow-Catching Shield — без постоянного бонуса к КД
    o.ioun = K(ch('wizard', 1, [mag('Ioun Stone')])).ac;
    // опыт: таблица SRD 5.2.1 и подсказка «Уровень»
    o.xp = L.xp;
    const d3 = ch('fighter', 3, []);
    d3.xp = 2700;
    o.xpInfo = VTT.XpLevel.info(S, { xp: 2700, data: d3 });
    return o;
  });
  ok('D&D: без доспеха 10 + ЛОВ = 12, латы 18', dn.none === 12 && dn.plate === 18, JSON.stringify([dn.none, dn.plate]));
  ok('D&D: Dwarven Plate — +2 к КД (латы 18 → 20)', dn.dwarven === 20, String(dn.dwarven));
  ok(
    'D&D: Demon Armor — +1 к КД (кольчуга 16 → 17) и язык Abyssal',
    dn.demon === 17 && /Abyssal/.test(dn.demonNote),
    JSON.stringify([dn.demon, dn.demonNote])
  );
  ok(
    'D&D: Demon Armor — безоружный удар 1d8 Slashing, +1 к атаке и урону',
    dn.demonUa.base === '1d8' && dn.demonUa.type === 'Slashing' && dn.demonUa.mod === 1 && dn.demonUa.hit === 0 + 2 + 1,
    JSON.stringify(dn.demonUa)
  );
  ok('D&D: Bracers of Defense — +2 без доспеха и щита', dn.bracers === 14, String(dn.bracers));
  ok(
    'D&D: Bracers of Defense — с доспехом или щитом бонуса нет',
    dn.bracersArm === 13 && dn.bracersSh === 14,
    JSON.stringify([dn.bracersArm, dn.bracersSh])
  );
  ok('D&D: Bracers of Defense без настройки — без бонуса', dn.bracersNa === 12, String(dn.bracersNa));
  ok(
    'D&D: Robe of the Archmagi — КД 15 + ЛОВ, +2 к СЛ и атаке заклинаниями, преимущество против заклинаний пометкой',
    dn.robe[0] === 17 && dn.robe[2] === 2 && dn.robe[3] === 2 && /преимущество/.test(dn.robe[4]),
    JSON.stringify(dn.robe)
  );
  ok('D&D: Robe of the Archmagi в доспехе — базового 15 нет', dn.robeArm === 13, String(dn.robeArm));
  ok('D&D: Ioun Stone — бонус к КД не считается (вид камня не известен)', dn.ioun === 12, String(dn.ioun));
  ok(
    'D&D: xp.json по SRD 5.2.1 (с. 23): 300 … 355000',
    JSON.stringify(dn.xp) ===
      JSON.stringify([
        300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000,
        355000,
      ]),
    JSON.stringify(dn.xp)
  );
  ok(
    'D&D: 3 ур. с 2700 опыта — готов к 4 ур.',
    dn.xpInfo && dn.xpInfo.next === 2700 && dn.xpInfo.ready === true,
    JSON.stringify(dn.xpInfo)
  );

  // ---------- PF2e: группы оружия воина ----------
  const pf = await p.evaluate(async () => {
    const S = await VTT.Sys.get('pf2e');
    await VTT.PF2.lib(S);
    const PF2 = VTT.PF2,
      o = {};
    const mk = (level, choices = {}) => {
      const d = { ...PF2.blank(S), cls: 'fighter', level };
      d.choices = { ...(d.choices || {}), ...choices };
      ['longsword', 'dagger'].forEach(id => PF2.takeItem(S.lib, d, id, 1));
      (d.equip || []).forEach(e => (e.worn = true));
      return d;
    };
    const rk = d => Object.fromEntries(PF2.strikes(S, d).map(a => [a.name, (a.mods.find(m => m.type === 'proficiency') || {}).label]));
    o.groups = PF2.weaponGroups(S.lib);
    o.picks = PF2.groupPicks(S.lib, mk(1)).map(p => p.key + ':' + p.level);
    o.l4 = rk(mk(4, { wmGroup: 'sword' }));
    o.l5 = rk(mk(5, { wmGroup: 'sword' }));
    o.l5none = rk(mk(5));
    o.l13 = rk(mk(13, { wmGroup: 'sword', wlGroup: 'knife' }));
    o.l13b = rk(mk(13, { wlGroup: 'brawling' }));
    o.items = mk(1).equip.map(e => e.name + ':' + e.group + ':' + e.cat);
    // у других классов выбора группы нет
    o.rogue = PF2.groupPicks(S.lib, { ...PF2.blank(S), cls: 'rogue', level: 13 }).length;
    o.RANK = PF2.RANK;
    return o;
  });
  const R = pf.RANK;
  ok('PF2e: выбор группы у воина — 5 и 13 ур.', pf.picks.join() === 'wmGroup:5,wlGroup:13', pf.picks.join());
  ok(
    'PF2e: группы оружия без групп доспехов',
    pf.groups.includes('sword') && pf.groups.includes('brawling') && !pf.groups.includes('plate') && !pf.groups.includes('chain'),
    pf.groups.join()
  );
  const ls = Object.keys(pf.l5).find(n => /longsword/i.test(n)) || 'Longsword',
    dg = Object.keys(pf.l5).find(n => /dagger/i.test(n)) || 'Dagger';
  ok('PF2e: оружие для проверки (sword, knife)', /sword/.test(pf.items.join()) && /knife/.test(pf.items.join()), pf.items.join());
  ok('PF2e: 4 ур. — длинный меч эксперт (группа еще не действует)', pf.l4[ls] === R[2], JSON.stringify(pf.l4));
  ok(
    'PF2e: Fighter Weapon Mastery (5 ур., Sword) — длинный меч мастер, кинжал эксперт',
    pf.l5[ls] === R[3] && pf.l5[dg] === R[2],
    JSON.stringify(pf.l5)
  );
  ok('PF2e: без выбранной группы — эксперт', pf.l5none[ls] === R[2], JSON.stringify(pf.l5none));
  ok(
    'PF2e: Weapon Legend (13 ур., Knife) — кинжал легенда, длинный меч мастер',
    pf.l13[dg] === R[4] && pf.l13[ls] === R[3],
    JSON.stringify(pf.l13)
  );
  ok('PF2e: Weapon Legend по Brawling — кулак легенда', pf.l13b['Кулак'] === R[4], JSON.stringify(pf.l13b));
  ok('PF2e: у плута выбора группы нет', pf.rogue === 0, String(pf.rogue));

  // ---------- GURPS и АвПП: три языка для Gift of Tongues / Gift of Letters ----------
  const gu = await p.evaluate(async () => {
    const o = {};
    for (const sys of ['gurps4', 'avpp']) {
      const S = await VTT.Sys.get(sys),
        G = VTT.Sys.eng(S);
      await G.lib(S);
      const sp = n => S.lib.spells.find(x => x.name.trim() === n),
        lang = (name, spoken, written) => ({
          name: 'Language: ' + name,
          mods: [
            { name: 'Spoken', note: spoken, on: true },
            { name: 'Written', note: written, on: true },
          ],
        }),
        d = traits => ({
          total: 100,
          attrs: {},
          traits,
          skills: [],
          spells: [{ name: 'Borrow Language', college: ['Communication & Empathy'] }],
          equip: [],
          conds: [],
        }),
        chk = (n, traits) => {
          const dd = d(traits),
            C = GURPS4.calc(dd),
            r = GURPS4.preCheck(dd, C, sp(n).prereqs);
          return [r.ok, r.txt];
        };
      const three = [lang('Common', 'Native', 'Native'), lang('Elvish', 'Accented', 'Broken'), lang('Orcish', 'Accented', 'None')],
        threeW = [lang('Common', 'Native', 'Native'), lang('Elvish', 'Accented', 'Accented'), lang('Orcish', 'Broken', 'Accented')];
      o[sys] = {
        tongues3: chk('Gift of Tongues', three),
        tongues2: chk('Gift of Tongues', three.slice(0, 2)),
        letters1: chk('Gift of Letters', three), // письменность с акцентом и выше — только у одного
        letters3: chk('Gift of Letters', threeW),
        // без Borrow Language — не выполнено
        noBorrow: (() => {
          const dd = { ...d(three), spells: [] };
          return GURPS4.preCheck(dd, GURPS4.calc(dd), sp('Gift of Tongues').prereqs).ok;
        })(),
      };
    }
    return o;
  });
  for (const sys of ['gurps4', 'avpp']) {
    const x = gu[sys];
    ok(`${sys}: Gift of Tongues — три языка устно с акцентом и лучше`, x.tongues3[0] === true, JSON.stringify(x.tongues3));
    ok(
      `${sys}: Gift of Tongues — двух языков мало, в тексте «есть 2»`,
      x.tongues2[0] === false && /3 языка.*есть 2/.test(x.tongues2[1]),
      JSON.stringify(x.tongues2)
    );
    ok(`${sys}: Gift of Letters — письменность с акцентом только у одного языка`, x.letters1[0] === false, JSON.stringify(x.letters1));
    ok(`${sys}: Gift of Letters — три языка письменно с акцентом и лучше`, x.letters3[0] === true, JSON.stringify(x.letters3));
    ok(`${sys}: без Borrow Language — не выполнено`, x.noBorrow === false);
  }

  // ---------- PF2e: выбор группы в «Создании» ----------
  await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="pf2e"]');
  await p.waitForTimeout(2000);
  const step = async s => {
    await p.click(`[data-step="${s}"] >> nth=0`);
    await p.waitForTimeout(400);
    const t = s === 'class' && (await p.$('[data-wotab="class"]'));
    if (t) {
      await t.click();
      await p.waitForTimeout(200);
    }
  };
  await step('class');
  await p.click('[data-pcls="fighter"]');
  await p.waitForTimeout(400);
  await step('skills');
  const sel = await p.$$eval('[data-pgrp]', s => s.map(x => x.dataset.pgrp + ':' + x.options.length));
  await p.selectOption('[data-pgrp="wmGroup"]', 'sword');
  await p.waitForTimeout(400);
  const ch = await p.evaluate(() => (state.char.data.choices || {}).wmGroup);
  ok('PF2e «Создание»: у воина два списка групп оружия', sel.length === 2 && sel[0].startsWith('wmGroup:'), sel.join());
  ok('PF2e «Создание»: выбор группы сохраняется (wmGroup = sword)', ch === 'sword', String(ch));

  ok('нет ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r[0]);
  console.log(`\n${res.length - bad.length}/${res.length} OK`);
  process.exit(bad.length ? 1 : 0);
})();
