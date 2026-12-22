// Травма GURPS по Basic Set, поправки 0.042: бросок от падения и оглушения при ударе с шоком в голову и жизненно важные
// органы (B420), провал на 5+ и критический — без сознания, однородные и рассеянные без поправок частей тела (B400),
// тупая травма и школы урона АвПП (B379), взрыв по рассеянному (B380), пах (B399), берсерк статиста, флаги боевых заклинаний
// (броня не защищает, только уклонение, оглушение молнией), огнестрел: без блока и бонуса щита (B374–375, B549); атака со стола:
// оглушение молнией у статиста, поза цели в панели атаки — только по торсу, паху и ногам (B548).
// Запуск (нужен сервер на 8765): node tools/tests/inj2.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  // ---------- расчет травмы ----------
  const r = await p.evaluate(() => {
    const G = GURPS4,
      I = o => G.injury({ dr: 0, hp: 10, ...o }),
      out = {};
    // 1. бросок от падения: удар с шоком в лицо, череп, жизненно важные органы — даже без тяжелой раны
    out.face = I({ dmg: 3, type: 'cr', loc: 'face' });
    out.vit = I({ dmg: 1, type: 'imp', loc: 'vitals' });
    out.torso = I({ dmg: 3, type: 'cr', loc: 'torso' });
    out.skullTox = I({ dmg: 3, type: 'tox', loc: 'skull' });
    out.faceNone = I({ dmg: 3, type: 'cr', loc: 'face', dr: 5 });
    // 2. исход броска
    out.k = [
      [10, 15],
      [10, 14],
      [16, 18],
      [12, 17],
      [16, 17],
      [8, 4],
    ].map(([tg, roll]) => G.kdOutcome(tg, roll));
    // 3. однородный и рассеянный: без поправок частей тела
    out.hNeck = I({ dmg: 4, type: 'cr', loc: 'neck', tol: 'homog' });
    out.hNeckCut = I({ dmg: 4, type: 'cut', loc: 'neck', tol: 'homog' });
    out.dFace = I({ dmg: 4, type: 'cor', loc: 'face', tol: 'diffuse', hp: 30 });
    out.hSkull = I({ dmg: 5, type: 'cr', loc: 'skull', tol: 'homog', hp: 30 });
    out.lNeck = I({ dmg: 4, type: 'cut', loc: 'neck' });
    // 4. тупая травма и школа урона: решает урон до сопротивления школе
    out.bRes = I({ dmg: 10, type: 'cr', dr: 8, flex: true, sres: 5, hp: 20 });
    out.bNoPen = I({ dmg: 6, type: 'cr', dr: 8, flex: true, hp: 20 });
    out.bImm = I({ dmg: 6, type: 'cr', dr: 8, flex: true, simm: true, hp: 20 });
    // 5. рассеянный: предел 2 ЕЖ, но взрыв и площадь — без предела
    out.dif = I({ dmg: 20, type: 'cr', tol: 'diffuse', hp: 30 });
    out.difArea = I({ dmg: 20, type: 'cr', tol: 'diffuse', hp: 30, area: true });
    // 6. пах: двойной шок от дробящего (до −8) и −5; женщине — как торс; пол не указан — заметка
    out.gM = I({ dmg: 3, type: 'cr', loc: 'groin', sex: 'm' });
    out.gBig = I({ dmg: 5, type: 'cr', loc: 'groin', sex: 'm', hp: 12 });
    out.gF = I({ dmg: 3, type: 'cr', loc: 'groin', sex: 'f' });
    out.gU = I({ dmg: 3, type: 'cr', loc: 'groin' });
    out.sex = [G.sexOf({ gender: 'f' }), G.sexOf({ facts: [{ k: 'Пол', v: 'мужской' }] }), G.sexOf({})];
    return JSON.parse(JSON.stringify(out));
  });
  ok('лицо, шок без тяжелой раны — бросок от падения −5', r.face.kdRoll && !r.face.major && r.face.kd === -5, JSON.stringify(r.face));
  ok('жизненно важные органы с шоком — бросок', r.vit.kdRoll && r.vit.kd === -5);
  ok('торс без тяжелой раны — броска нет', !r.torso.kdRoll);
  ok('яд в череп — броска нет', !r.skullTox.kdRoll);
  ok('не пробило лицо — броска нет', !r.faceNone.kdRoll);
  const K = r.k;
  ok('провал на 5 — без сознания', !K[0].ok && K[0].out);
  ok('провал на 4 — только оглушен', !K[1].ok && !K[1].out);
  ok('18 — критический провал', K[2].crit && K[2].out);
  ok('17 при цели 12 — критический провал', K[3].crit && K[3].out);
  ok('17 при цели 16 — обычный провал', !K[4].ok && !K[4].crit && !K[4].out);
  ok('4 — успех при любой цели', K[5].ok);
  ok('однородный: шея дробящим ×1', r.hNeck.inj === 4 && r.hNeck.m === 1, JSON.stringify([r.hNeck.inj, r.hNeck.m]));
  ok('однородный: шея рубящим ×1,5 по типу урона (без ×2 за шею)', r.hNeckCut.inj === 6, r.hNeckCut.inj);
  ok('живой: шея рубящим ×2', r.lNeck.inj === 8);
  ok('рассеянный: коррозия в лицо без ×1,5', r.dFace.m === 1);
  ok('однородный: череп без ×4 и без −10, броска от удара нет', r.hSkull.inj === 3 && r.hSkull.kd === 0 && !r.hSkull.kdRoll);
  ok('школа сняла пробивший урон — тупой травмы нет', r.bRes.inj === 0 && r.bRes.blunt === 0, JSON.stringify([r.bRes.inj, r.bRes.blunt]));
  ok('не пробило гибкую броню — тупая травма 1', r.bNoPen.blunt === 1 && r.bNoPen.inj === 1);
  ok('неуязвим к школе — тупой травмы нет', r.bImm.inj === 0 && r.bImm.blunt === 0);
  ok('рассеянный: не больше 2 ЕЖ', r.dif.inj === 2);
  ok('рассеянный: взрыв или площадь — полная травма', r.difArea.inj === 20, r.difArea.inj);
  ok('пах мужчине: шок вдвое, −5', r.gM.shock === 6 && r.gM.groinX && r.gM.kd === -5, JSON.stringify([r.gM.shock, r.gM.kd]));
  ok('пах: двойной шок не больше −8', r.gBig.shock === 8, r.gBig.shock);
  ok('пах женщине: шок обычный, без −5', r.gF.shock === 3 && r.gF.kd === 0 && !r.gF.groinX);
  ok('пах, пол не указан: как мужчине, с пометкой', r.gU.kd === -5 && r.gU.note.some(n => /пол цели не указан/.test(n)));
  ok('пол: из куклы и из поля «Пол»', r.sex.join() === 'f,m,', r.sex.join());
  // ---------- стол: броски, состояния, заклинания, защиты ----------
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const t = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const { applyHurt, defOptions, safeHurt } = await import('./dmg-apply.js');
    const { applyStrikeHurt: atkHurt } = await import('./attack-hurt.js');
    const { Conds } = await import('./conds.js');
    const { Chat } = await import('./chat.js');
    const { rollAny } = await import('./util-dice.js');
    const G = GURPS4,
      out = {},
      has = (h, id) => (h.conds || []).some(c => c && c.id === id);
    const real = Math.random;
    // первое случайное число берет всплывающий текст над токеном (table-float.js), дальше — кубики
    const dice = (vals, lead = [0.5]) => {
      const q = [...lead, ...vals.flatMap(v => [v[0], v[1], v[2]].map(x => (x - 1) / 6 + 0.01))];
      Math.random = () => (q.length ? q.shift() : real());
    };
    const g = TS.sc.grid.size;
    TS.sc.csys = 'gurps4';
    const mk = (id, o = {}) => ({
      id,
      name: id,
      x: g * 2,
      y: g * 2,
      size: 1,
      hp: { v: 20, max: 20 },
      ht: 10,
      def: 8,
      par: 9,
      blk: 9,
      ...o,
    });
    TS.sc.tokens = [mk('a1'), mk('a2'), mk('a3'), mk('a4', { dr: 5 }), mk('a5', { dr: 5 }), mk('a6'), mk('a7'), mk('a8')];
    const T = id => TS.sc.tokens.find(x => x.id === id);
    // 1–2. «Нанести» из чата: удар в лицо без тяжелой раны — бросок; провал на 5+ — без сознания
    dice([[6, 6, 4]]);
    out.l1 = applyHurt(3, { g: 1, type: 'cr', div: 1, loc: 'face' }, 'dmg', ['a1']).join(' | ');
    out.a1 = [has(T('a1'), 'unconscious'), has(T('a1'), 'prone')];
    dice([[2, 3, 3]]);
    applyHurt(3, { g: 1, type: 'cr', div: 1, loc: 'face' }, 'dmg', ['a2']);
    out.a2 = [has(T('a2'), 'stun'), has(T('a2'), 'prone'), has(T('a2'), 'unconscious')];
    // торс, рана 3 из 20 — броска нет
    dice([[6, 6, 6]]);
    out.l3 = applyHurt(3, { g: 1, type: 'cr', div: 1, loc: 'torso' }, 'dmg', ['a3']).join(' | ');
    out.a3 = has(T('a3'), 'stun') || has(T('a3'), 'unconscious');
    // 7. заклинания: Shocking Touch — броня не защищает, молния оглушает (бросок 6,6,6 против ЗД 10 − 3)
    dice([[6, 6, 6]]);
    out.l4 = applyHurt(6, { g: 1, type: 'burn', div: 1, loc: 'torso', sd: 'Shocking Touch' }, 'dmg', ['a4']).join(' | ');
    out.a4 = [T('a4').hp.v, has(T('a4'), 'stun')];
    // Lightning по СП 5: СП работает, в тексте — пометка о металлической броне
    dice([[1, 1, 1]]);
    out.l5 = applyHurt(8, { g: 1, type: 'burn', div: 1, loc: 'torso', sd: 'Lightning' }, 'dmg', ['a5']).join(' | ');
    out.a5 = T('a5').hp.v;
    out.safe = [safeHurt({ g: 1, type: 'burn', sd: 'Lightning' }).sd, safeHurt({ g: 1, type: 'burn', sd: 'нет такого' }).sd];
    // 6. пах статисту: шок вдвое через общий путь урона
    applyHurt(3, { g: 1, type: 'cr', div: 1, loc: 'groin' }, 'dmg', ['a6']);
    out.a6 = (T('a6').conds.find(c => c.id === 'shock') || {}).n;
    // 6. берсерк статиста: при атаке со стола броска от падения нет
    Conds.add('gurps4', T('a7'), 'berserk');
    const L = [];
    dice([[6, 6, 6]]);
    await atkHurt(
      { t: T('a1'), g: T('a7'), a: { kind: 'gurps' }, gch: null, GE: G, GS: null, L, nm: 'a7', h: { T: VTT.Table.kit } },
      { dmg: 12, track: '', gInj: G.injury({ dmg: 12, type: 'cr', loc: 'torso', hp: 20 }) },
      {}
    );
    out.a7 = [L.join(' | '), has(T('a7'), 'stun'), has(T('a7'), 'unconscious')];
    // без ярости — бросок; 6,6,6 — без сознания
    const L2 = [];
    dice([[6, 6, 6]]);
    await atkHurt(
      { t: T('a1'), g: T('a8'), a: { kind: 'gurps' }, gch: null, GE: G, GS: null, L: L2, nm: 'a8', h: { T: VTT.Table.kit } },
      { dmg: 12, track: '', gInj: G.injury({ dmg: 12, type: 'cr', loc: 'torso', hp: 20 }) },
      {}
    );
    out.a8 = [L2.join(' | '), has(T('a8'), 'unconscious')];
    // молния со стола (attack-hurt.js): тот же бросок ЗД, что у «Нанести» из чата; 6 ЕЖ — −3
    TS.sc.tokens.push(mk('a9'));
    const L3 = [];
    // урон идет через T.injure (аудит 8, В10): всплывающий текст теперь после броска ЗД — шестерки без первого числа и с запасом
    dice(
      [
        [6, 6, 6],
        [6, 6, 6],
      ],
      []
    );
    await atkHurt(
      { t: T('a1'), g: T('a9'), a: { kind: 'gurps' }, gch: null, GE: G, GS: null, L: L3, nm: 'a9', h: { T: VTT.Table.kit } },
      { dmg: 6, track: '', gInj: { ...G.injury({ dmg: 6, type: 'burn', loc: 'torso', hp: 20 }), stun: true } },
      {}
    );
    out.a9 = [L3.join(' | '), has(T('a9'), 'stun')];
    Math.random = real;
    // защиты: только уклонение (Acid Jet), огнестрел — без блока
    out.acid = defOptions('a3', 'a1', 1, 0, 0, { sd: 'Acid Jet' });
    out.gun = defOptions('a3', 'a1', 1, 0, 0, { gun: 1 });
    out.melee = defOptions('a3', 'a1', 0, 0, 0, {});
    // персонаж со щитом: против огнестрела бонус щита снимается
    const S = await VTT.Sys.get('gurps4'),
      Lb = await G.lib(S),
      sh = (Lb.equipment || []).find(e => /^Medium Shield$/i.test(e.name || ''));
    if (sh) {
      const x = JSON.parse(JSON.stringify(sh));
      delete x.src;
      x.equipped = true;
      const ch = {
        id: 'chS',
        name: 'Щитоносец',
        system: 'gurps4',
        data: { total: 100, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [x], conds: [] },
      };
      TS.chars.chS = ch;
      TS.sc.tokens.push(mk('pc1', { charId: 'chS', hp: undefined }));
      const db = (G.defOf(S, ch.data) || {}).db;
      out.shield = { db, melee: defOptions('pc1', 'a1', 0, 0, 0, {}), gun: defOptions('pc1', 'a1', 1, 0, 0, { gun: 1 }) };
    }
    // панель атаки на столе: поза цели «лежит» — стрелку −2 по торсу, по черепу без поправки
    TS.chars.chA = {
      id: 'chA',
      name: 'Стрелок',
      system: 'gurps4',
      data: { total: 100, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
    };
    TS.sc.tokens.push(mk('pA', { charId: 'chA', hp: undefined, x: 0, tgt: 'pr' }), mk('pr', { conds: [{ id: 'prone' }] }));
    const pA = T('pA'),
      box = loc => {
        pA.tloc = loc;
        const d = document.createElement('div');
        d.innerHTML = VTT.Table.kit.targetBox(pA);
        const b = d.querySelector('[data-ttb="r"]');
        return { btn: b ? b.textContent.trim() : '', post: (d.textContent.match(/цель лежит[^)]*\)/) || [''])[0] };
      };
    out.box = { torso: box('torso'), skull: box('skull'), limb: box('limb') };
    // огнестрел из названия броска: запись чата получает пометку
    VTT.Table.kit.side.show('chat');
    await new Promise(r => setTimeout(r, 200));
    TS.tgts = ['a5'];
    rollAny({ kind: 'gurps', title: 'Пистолет: Guns (Pistol)', target: 12, tags: ['ratk'], tgt: 'a5', atk: 'a6', rng: 1 });
    rollAny({ kind: 'gurps', title: 'Acid Jet: атака', target: 12, tags: ['ratk'], tgt: 'a5', atk: 'a6', rng: 1, sd: 'Acid Jet' });
    await new Promise(r => setTimeout(r, 400));
    const rolls = Chat.msgs.filter(m => m.kind === 'roll');
    out.chat = rolls.slice(-2).map(m => ({ gun: m.gun, sd: m.sd, title: m.title }));
    out.nChat = rolls.length;
    return JSON.parse(JSON.stringify(out));
  });
  ok('чат: удар в лицо без тяжелой раны — бросок ЗД', /голову или жизненно важные органы, бросок ЗД/.test(t.l1), t.l1);
  ok('провал на 5+ — без сознания и лежит', t.a1[0] && t.a1[1], JSON.stringify(t.a1));
  ok('провал меньше чем на 5 — оглушен и лежит', t.a2[0] && t.a2[1] && !t.a2[2], JSON.stringify(t.a2));
  ok('торс без тяжелой раны — броска нет', !t.a3 && !/бросок ЗД/.test(t.l3), t.l3);
  ok('Shocking Touch: броня не защищает', t.a4[0] === 14 && /броня не защищает/.test(t.l4), t.l4);
  ok('молния: бросок ЗД с −1 за 2 ЕЖ, провал — оглушен', t.a4[1] && /против 7/.test(t.l4), t.l4);
  ok('Lightning: СП считается, пометка о металлической броне', t.a5 === 17 && /металлическ/.test(t.l5), t.l5);
  ok('сетевая запись урона хранит только известное заклинание', t.safe[0] === 'Lightning' && !t.safe[1], JSON.stringify(t.safe));
  ok('пах статисту (20 ЕЖ): шок вдвое', t.a6 === 2, t.a6);
  ok('берсерк статиста: броска от тяжелой раны нет', !/бросок ЗД/.test(t.a7[0]) && !t.a7[1] && !t.a7[2], JSON.stringify(t.a7));
  ok('статист без ярости: тяжелая рана, провал на 5+ — без сознания', /Тяжелая рана/.test(t.a8[0]) && t.a8[1], JSON.stringify(t.a8));
  ok(
    'молния со стола: бросок ЗД с −3, провал — оглушен',
    /молния, бросок ЗД 3d6 = 18 против 7/.test(t.a9[0]) && t.a9[1],
    JSON.stringify(t.a9)
  );
  {
    const n = x => Number((x.btn.match(/[−+-]\d+/) || ['0'])[0].replace('−', '-'));
    ok(
      'панель атаки: поза цели −2 по торсу и ногам, по черепу — без поправки',
      n(t.box.torso) === n(t.box.skull) - 2 &&
        n(t.box.limb) === n(t.box.torso) &&
        /без поправки/.test(t.box.skull.post) &&
        /−2/.test(t.box.torso.post),
      JSON.stringify(t.box)
    );
  }
  ok('Acid Jet: только уклонение', !!t.acid.why.parry && !!t.acid.why.block && !t.acid.why.dodge, JSON.stringify(t.acid.why));
  ok('огнестрел: блок недоступен', /блокируют/.test(t.gun.why.block || ''), JSON.stringify(t.gun.why));
  ok('ближний бой: блок доступен', !t.melee.why.block, JSON.stringify(t.melee.why));
  if (t.shield)
    ok(
      'щит: против огнестрела без бонуса щита',
      t.shield.db > 0 && t.shield.gun.D.dodge === t.shield.melee.D.dodge - t.shield.db && /без бонуса щита/.test(t.shield.gun.note),
      JSON.stringify({ db: t.shield.db, m: t.shield.melee.D, g: t.shield.gun.D })
    );
  else ok('щит в библиотеке найден', false);
  ok(
    'запись чата: огнестрел и заклинание',
    t.chat.length === 2 && t.chat[0].gun === 1 && t.chat[1].sd === 'Acid Jet',
    JSON.stringify(t.chat) + ' ' + t.nChat
  );
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\ninj2: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
