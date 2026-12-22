// Правила D&D 5.5e (SRD 5.2.1) и PF2e (Player Core, ORC) по разбору: повышения рангов классов PF2e по особенностям
// (Perception/Will Expertise, Weapon Tricks, доктрины жреца), три «Пути к совершенству» монаха, «смертоносное» с рунами,
// урон по стабильному и мгновенная смерть на нуле хитов D&D, крит Чемпиона на столе, заговоры друида, урон заговора
// со стола, магические предметы (Rod of Alertness, Staff of Power), концентрация и окаменение, лежачая цель вплотную.
// Запуск: node tools/tests/serve.js (сервер на 8765), затем node tools/tests/rul5.js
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

  // ---------- PF2e: ранги ----------
  const pf = await p.evaluate(async () => {
    const S = await VTT.Sys.get('pf2e'),
      PF2 = VTT.PF2,
      R = (cls, level, more = {}) => PF2.ranks(S.lib, { ...PF2.blank(S), cls, level, ...more }),
      o = {};
    o.cl5 = R('cleric', 5).perception;
    o.cl4 = R('cleric', 4).perception;
    o.monk5 = R('monk', 5).perception;
    o.druid3 = R('druid', 3).perception;
    ['sorcerer', 'wizard', 'witch', 'champion'].forEach(c => (o[c] = [R(c, 10).perception, R(c, 11).perception]));
    const al = R('alchemist', 9);
    o.alch = [R('alchemist', 6).will, R('alchemist', 7).will, R('alchemist', 8).perception, al.perception];
    o.ranger = [R('ranger', 2).will, R('ranger', 3).will];
    const r5 = R('rogue', 5),
      r13 = R('rogue', 13);
    o.rogue = [R('rogue', 4).martial, r5.simple, r5.martial, r5.unarmed, r13.simple, r13.martial, r13.unarmed];
    o.swash = [R('swashbuckler', 10).perception, R('swashbuckler', 11).perception];
    o.inv = [
      R('investigator', 7).perception,
      R('investigator', 13).perception,
      R('investigator', 19).light,
      R('investigator', 19).unarmored,
    ];
    // доктрины жреца: по умолчанию «Затворник»
    const c = (lv, doctrine) => R('cleric', lv, doctrine ? { doctrine } : {});
    o.clo = [c(3).fortitude, c(7).spell, c(11).simple, c(11).martial, c(15).spell, c(19).spell, c(1).light];
    o.war = [
      c(1, 'warpriest').fortitude,
      c(1, 'warpriest').light,
      c(1, 'warpriest').medium,
      c(3, 'warpriest').martial,
      c(7, 'warpriest').martial,
      c(7, 'warpriest').spell,
      c(11, 'warpriest').spell,
      c(13, 'warpriest').medium,
      c(15, 'warpriest').fortitude,
      c(19, 'warpriest').spell,
    ];
    // монах: три пути — разные выборы
    const m = (lv, saveChoice) => {
      const r = R('monk', lv, { saveChoice });
      return [r.fortitude, r.reflex, r.will];
    };
    o.monk = [
      m(11, ['reflex', 'will']),
      m(15, ['reflex', 'will', 'will']),
      m(11, []),
      m(11, ['will', 'will']),
      m(15, ['reflex', 'will', 'fortitude']),
    ];
    // смертоносное: 1 кость, 2 — больший разящий, 3 — высший
    const d = PF2.blank(S);
    PF2.takeItem(S.lib, d, 'rapier', 1);
    const w = d.equip[d.equip.length - 1];
    o.deadly = [0, 1, 2, 3].map(n => {
      w.striking = n;
      return PF2.strikes(S, d).find(x => x.name === w.name).crit;
    });
    // массивность: вещь с количеством 0 не весит и не дает «Перегружен»
    const e = PF2.blank(S);
    e.equip = [{ name: 'Груз', type: 'gear', bulk: 9, qty: 0 }];
    const Ke = PF2.calc(S, e);
    o.bulk0 = [Ke.bulk, (e.conds || []).some(x => x.id === 'encumbered')];
    return o;
  });
  ok('PF2: Perception Expertise жреца на 5 ур. (на 4 — обучен)', pf.cl5 === 2 && pf.cl4 === 1, JSON.stringify([pf.cl4, pf.cl5]));
  ok('PF2: Perception Expertise монаха 5 и друида 3', pf.monk5 === 2 && pf.druid3 === 2, JSON.stringify([pf.monk5, pf.druid3]));
  ok(
    'PF2: Perception Expertise на 11 ур. — чародей, волшебник, ведьма, чемпион',
    ['sorcerer', 'wizard', 'witch', 'champion'].every(c => pf[c][0] === 1 && pf[c][1] === 2),
    JSON.stringify(pf)
  );
  ok('PF2: алхимик — Will Expertise 7, Perception Expertise 9', JSON.stringify(pf.alch) === '[1,2,1,2]', JSON.stringify(pf.alch));
  ok('PF2: следопыт — Will Expertise 3', JSON.stringify(pf.ranger) === '[1,2]', JSON.stringify(pf.ranger));
  ok(
    'PF2: плут — Weapon Tricks 5 (эксперт), Master Tricks 13 (мастер)',
    JSON.stringify(pf.rogue) === '[1,2,2,2,3,3,3]',
    JSON.stringify(pf.rogue)
  );
  ok('PF2: фехтовальщик — Vigilant Senses 11 (мастер Восприятия)', JSON.stringify(pf.swash) === '[2,3]', JSON.stringify(pf.swash));
  ok(
    'PF2: сыщик — Vigilant Senses 7, Incredible Senses 13, Light Armor Mastery 19',
    JSON.stringify(pf.inv) === '[3,4,3,3]',
    JSON.stringify(pf.inv)
  );
  ok(
    'PF2: жрец-затворник — Стойкость 3, заклинания 7/15/19, оружие 11; без доспехов',
    JSON.stringify(pf.clo) === '[2,2,2,0,3,4,0]',
    JSON.stringify(pf.clo)
  );
  ok(
    'PF2: боевой жрец — Стойкость эксперт и доспехи с 1, воинское 3 и 7, заклинания 11 и 19, средний доспех 13, Стойкость 15',
    JSON.stringify(pf.war) === '[2,1,1,1,2,1,2,2,3,3]',
    JSON.stringify(pf.war)
  );
  ok(
    'PF2: монах — второй путь к совершенству на другой спасбросок, третий — легендарный из выбранных',
    JSON.stringify(pf.monk) === '[[2,3,3],[2,3,4],[3,3,2],[3,2,3],[2,4,3]]',
    JSON.stringify(pf.monk)
  );
  ok('PF2: вещь с количеством 0 без массивности и без «Перегружен»', pf.bulk0[0] === 0 && !pf.bulk0[1], JSON.stringify(pf.bulk0));
  ok(
    'PF2: смертоносное — 1 кость, 2 при большем разящем ударе, 3 при высшем',
    /\+1d8$/.test(pf.deadly[0]) && /\+1d8$/.test(pf.deadly[1]) && /\+2d8$/.test(pf.deadly[2]) && /\+3d8$/.test(pf.deadly[3]),
    JSON.stringify(pf.deadly)
  );

  // ---------- D&D ----------
  const dn = await p.evaluate(async () => {
    const S = await VTT.Sys.get('dnd2024');
    await VTT.DND.lib(S);
    const DND = VTT.DND,
      o = {},
      ch = (cls, n, more = {}) => ({ ...DND.blank(S), hist: Array.from({ length: n }, () => ({ cls })), ...more });
    // урон по стабильному на нуле хитов
    let d = ch('fighter', 3);
    const K = DND.calc(S, d);
    d.hp.lost = K.hp;
    d.death = { s: 3, f: 1 };
    DND.damage(S, d, 1);
    o.stable = { ...d.death };
    // мгновенная смерть: урон на нуле не меньше максимума
    d = ch('fighter', 3);
    d.hp.lost = K.hp;
    o.big = DND.damage(S, d, K.hp);
    o.bigD = { ...d.death };
    d = ch('fighter', 3);
    d.hp.lost = K.hp;
    o.small = DND.damage(S, d, K.hp - 1);
    o.smallD = { ...d.death };
    // Чемпион: Improved Critical в строках стола
    const fi = S.lib.classes.find(c => c.id === 'fighter'),
      sub = (fi.subs || []).find(s => JSON.stringify(s).includes('Improved Critical'));
    d = ch('fighter', 3, { subs: { fighter: sub && sub.id } });
    o.critAt = DND.strikeList(S, d).map(x => x.critAt);
    o.critAt1 = DND.strikeList(S, ch('fighter', 1)).map(x => x.critAt);
    // заговоры друида по таблице SRD 5.2.1: 2, 3 с 4-го, 4 с 10-го
    o.druid = S.lib.classes.find(c => c.id === 'druid').levels.map(l => l.sp.cantrips);
    // магические предметы
    const { DndX } = await import('./dnd-extra.js');
    const mg = name => {
      const m = S.lib.magic.find(x => x.name === name);
      const r = DndX.magic(
        S.lib,
        { equip: [{ id: m.id, name: m.name, magic: true, rarity: m.rarity, cat: m.cat, attuned: true }] },
        null,
        null
      );
      return [r.ac, r.save, r.spell];
    };
    o.rod = mg('Rod of Alertness');
    o.staff = mg('Staff of Power');
    o.cloak = mg('Cloak of Protection');
    // заговор со стола: урон по уровню персонажа (Fire Bolt 2d10 на 5 ур.)
    const fb = S.lib.spells.find(s => s.id === 'fire-bolt' || s.name === 'Fire Bolt');
    const c = { id: 'rul5-w', name: 'Маг', system: 'dnd2024', data: ch('wizard', 5, { spells: [fb.id] }) };
    const said = [],
      add0 = VTT.Chat.add;
    VTT.Chat.add = m => (said.push(m.text), add0.call(VTT.Chat, m));
    const btn = document.createElement('button');
    btn.dataset.sc5 = 'cast';
    btn.dataset.sid = fb.id;
    const r0 = Math.random;
    Math.random = () => 0.5;
    try {
      VTT.SpellCast5.click(S, c, btn);
    } finally {
      VTT.Chat.add = add0;
      Math.random = r0;
    }
    o.fb = said.join(' | ');
    o.fbSheet = DND.spellDmg(fb, 5);
    // временные хиты на нуле: все поглотили — провала нет; остаток дошел до хитов — провал
    d = ch('fighter', 3);
    d.hp = { lost: K.hp, temp: 5 };
    DND.damage(S, d, 3);
    o.tmp1 = { ...d.death, temp: d.hp.temp };
    DND.damage(S, d, 4);
    o.tmp2 = { ...d.death, temp: d.hp.temp };
    // покупка характеристик: одна цена у мастера и в сводке, вне 8–15 — «вне таблицы»
    const pbD = ch('fighter', 1, { method: 'pointbuy', base: { str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } });
    o.pb = DND.pbSpent(pbD.base);
    o.pbV = DND.validate(S, pbD, { name: 'Т' }).find(x => /Покупка характеристик/.test(x.text));
    o.pbOk = DND.pbSpent({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 });
    return o;
  });
  ok(
    'D&D: урон на нуле по стабильному — стабильность снята, спасброски заново (1 провал)',
    dn.stable.s === 0 && dn.stable.f === 1,
    JSON.stringify(dn.stable)
  );
  ok(
    'D&D: урон на нуле хитов не меньше максимума — смерть',
    dn.big === 'dead' && dn.bigD.instant && dn.bigD.f === 3,
    JSON.stringify([dn.big, dn.bigD])
  );
  ok(
    'D&D: меньший урон на нуле — только провал',
    !dn.small && dn.smallD.f === 1 && !dn.smallD.instant,
    JSON.stringify([dn.small, dn.smallD])
  );
  ok(
    'D&D: Чемпион 3 ур. — крит с 19 в строках стола, без подкласса — 20',
    dn.critAt.every(x => x === 19) && dn.critAt1.every(x => x === 20),
    JSON.stringify([dn.critAt, dn.critAt1])
  );
  ok(
    'D&D: заговоры друида 2 / 3 с 4 ур. / 4 с 10 ур.',
    dn.druid.every((n, i) => n === (i + 1 >= 10 ? 4 : i + 1 >= 4 ? 3 : 2)),
    JSON.stringify(dn.druid)
  );
  ok('D&D: на нуле урон ушел во временные хиты — провала нет', dn.tmp1.f === 0 && dn.tmp1.temp === 2, JSON.stringify(dn.tmp1));
  ok('D&D: на нуле урон прошел сквозь временные хиты — провал', dn.tmp2.f === 1 && dn.tmp2.temp === 0, JSON.stringify(dn.tmp2));
  ok(
    'D&D: покупка — СИЛ 16 «вне таблицы» (не 0 и не 99); 27 очков в таблице — в норме',
    dn.pb.spent === 0 &&
      dn.pb.out.join() === 'str' &&
      !dn.pb.ok &&
      dn.pbV &&
      !dn.pbV.ok &&
      /0 из 27.*вне таблицы: СИЛ 16/.test(dn.pbV.text) &&
      dn.pbOk.ok &&
      dn.pbOk.spent === 27,
    JSON.stringify([dn.pb, dn.pbV, dn.pbOk])
  );
  ok('D&D: Rod of Alertness не дает +1 к КД и спасброскам сам по себе', dn.rod.join() === '0,0,0', JSON.stringify(dn.rod));
  ok('D&D: Staff of Power — +2 к КД, спасброскам и атакам заклинаниями', dn.staff.join() === '2,2,2', JSON.stringify(dn.staff));
  ok('D&D: Cloak of Protection — по-прежнему +1 к КД и спасброскам', dn.cloak.join() === '1,1,0', JSON.stringify(dn.cloak));
  ok(
    'D&D: заговор со стола — урон по уровню персонажа (как на листе)',
    dn.fbSheet === '2d10' && /урон 2d10/.test(dn.fb),
    JSON.stringify([dn.fbSheet, dn.fb])
  );

  // ---------- D&D: атака на столе (лежачая цель, крит с 19) ----------
  const at = await p.evaluate(async () => {
    const { d20Strike } = await import('./attack-d20.js');
    const run = (a, gc, roll, far = false) => {
      const L = [],
        s = {},
        seq = [roll, roll];
      const r0 = Math.random;
      Math.random = () => ((seq.length ? seq.shift() : 10) - 0.5) / 20;
      try {
        d20Strike({
          t: { x: 0, y: 0 },
          i: 0,
          g: { x: far ? 5 : 1, y: 0, ac: 12, conds: gc.map(id => ({ id })) },
          ch: { data: {} },
          a: { kind: 'd20', hit: 2, dmg: '1d8+2', type: 'Piercing', ...a },
          gch: null,
          def: {},
          bs: 0,
          L,
          AN: 'Атака',
          note: '',
          nm: 'Тест',
          E: {},
          S: {},
          s,
          h: {
            T: { lookAt: () => null },
            tc: o => [o.x, o.y],
            cellsD: (dx, dy) => Math.max(Math.abs(dx), Math.abs(dy)),
            mapCover: () => null,
            mapFlank: () => null,
          },
        });
      } finally {
        Math.random = r0;
      }
      return { L: L.join(' '), crit: !!s.dndCrit };
    };
    return {
      proneNear: run({ ranged: true }, ['prone'], 12),
      proneFar: run({ ranged: true }, ['prone'], 12, true),
      c19: run({ critAt: 19 }, [], 19),
      c19no: run({}, [], 19),
    };
  });
  ok('D&D: дальнобойная атака вплотную по лежачему — преимущество', /преимущество/.test(at.proneNear.L), at.proneNear.L);
  ok('D&D: дальше 5 футов по лежачему — помеха', /помеха/.test(at.proneFar.L), at.proneFar.L);
  ok(
    'D&D: крит со стола с 19 при critAt 19, без него — обычное попадание',
    at.c19.crit && !at.c19no.crit,
    JSON.stringify([at.c19, at.c19no])
  );

  // ---------- D&D: концентрация и окаменение ----------
  const cc = await p.evaluate(async () => {
    // слушатель урона (ongoing.js) приходит вместе со столом: стол грузится лениво (аудит 7)
    await VTT.Lazy.need('table');
    const { TS } = await import('./table-state.js');
    const sc0 = TS.sc;
    TS.sc = { ...(sc0 || {}), csys: 'dnd2024' };
    // без открытого стола: запись и перерисовка стола не нужны
    const tb = VTT.Table,
      k0 = tb && tb.kit;
    if (tb) tb.kit = null;
    const t = { name: 'Камень', hp: { v: 10, max: 10 }, conds: [{ id: 'concentration' }, { id: 'petrified' }] };
    try {
      VTT.bus.emit('damage', { t, inj: 4, lines: [], o: {} });
    } finally {
      TS.sc = sc0;
      if (tb) tb.kit = k0;
    }
    return t.conds.map(c => c.id);
  });
  ok('D&D: окаменение прерывает концентрацию при уроне', !cc.includes('concentration'), JSON.stringify(cc));

  ok('Ошибок страницы нет', !errs.length, errs.join(' | '));
  const fail = res.filter(r => !r[0]);
  console.log(`\n${res.length - fail.length} из ${res.length} проверок пройдено`);
  await b.close();
  process.exit(fail.length ? 1 : 0);
})();
