// Состояния токенов работают числами (0.042b): позы и состояния меняют Ход GURPS (Basic Set, с. 354, 364, 387), штрафы входят
// в бросок со строкой «Состояния: −N (название)», Ослеплен рубит зрение токена на столе, D&D и PF2e (SRD, ORC).
// Запуск (нужен сервер на 8765): node tools/tests/cnd2.js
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
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1200);
  // ---------- GURPS: Ход по позе ----------
  const M = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4');
    await GURPS4.lib(S);
    const mk = conds => ({
      total: 150,
      tl: 3,
      attrs: { bm: 5 },
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      conds: conds.map(id => ({ id })),
    });
    const mv = (...c) => {
      const D = GURPS4.defOf(S, mk(c));
      return { m: D.move, f: D.moveFull, why: D.movePost };
    };
    return {
      std: mv(),
      crouch: mv('crouch'),
      kneel: mv('kneel'),
      crawl: mv('crawl'),
      prone: mv('prone'),
      sit: mv('sit'),
      stun: mv('stun'),
      mstun: mv('mstun'),
      sprint: mv('sprinting'),
      reel: mv('reeling'),
      kneelReel: mv('kneel', 'reeling'),
    };
  });
  const m0 = M.std.m;
  ok('Ход стоя больше 3', m0 > 3, JSON.stringify(M.std));
  ok('Пригнувшись: ×2/3 вниз', M.crouch.m === Math.floor((m0 * 2) / 3) && /пригнувшись/.test(M.crouch.why), JSON.stringify(M.crouch));
  ok('На коленях: ×1/3 вниз', M.kneel.m === Math.max(1, Math.floor(m0 / 3)) && /на коленях/.test(M.kneel.why), JSON.stringify(M.kneel));
  ok('Ползком: ×1/3 вниз', M.crawl.m === Math.max(1, Math.floor(m0 / 3)), JSON.stringify(M.crawl));
  ok('Лежа: один гекс', M.prone.m === 1 && /лежа/.test(M.prone.why), JSON.stringify(M.prone));
  ok('Сидя: двигаться нельзя', M.sit.m === 0, JSON.stringify(M.sit));
  ok('Оглушен (тело и разум): ход 0', M.stun.m === 0 && M.mstun.m === 0, JSON.stringify([M.stun, M.mstun]));
  ok('Спринт: +20%, не меньше +1', M.sprint.m === Math.max(m0 + 1, Math.floor(m0 * 1.2)), JSON.stringify(M.sprint));
  ok('Шатается: ход вдвое', M.reel.m === Math.ceil(m0 / 2), JSON.stringify(M.reel));
  ok(
    'На коленях и шатается: поза считается от уже сниженного хода',
    M.kneelReel.m === Math.max(1, Math.floor(Math.ceil(m0 / 2) / 3)),
    JSON.stringify(M.kneelReel)
  );
  // ---------- GURPS: штрафы к броскам и строка «Состояния» ----------
  const G = await p.evaluate(() => {
    const C = VTT.Conds,
      h = ids => ({ conds: ids.map(id => (typeof id === 'string' ? { id } : id)) });
    return {
      prone: [C.gurps(h(['prone']), 'atk', 'dx'), C.gurps(h(['prone']), 'def', '')],
      kneel: [C.gurps(h(['kneel']), 'atk', 'dx'), C.gurps(h(['kneel']), 'def', '')],
      crouch: [C.gurps(h(['crouch']), 'atk', 'dx'), C.gurps(h(['crouch']), 'def', '')],
      sit: [C.gurps(h(['sit']), 'atk', 'dx'), C.gurps(h(['sit']), 'def', '')],
      blind: [C.gurps(h(['blind']), 'atk', 'dx'), C.gurps(h(['blind']), 'ratk', 'dx'), C.gurps(h(['blind']), 'def', '')],
      blindness: [C.gurps(h(['blindness']), 'atk', 'dx'), C.gurps(h(['blindness']), 'ratk', 'dx'), C.gurps(h(['blindness']), 'def', '')],
      stun: C.gurps(h(['stun']), 'def', ''),
      shock: [C.gurps(h([{ id: 'shock', n: 3 }]), 'skill', 'dx'), C.gurps(h([{ id: 'shock', n: 6 }]), 'skill', 'iq')],
      grappled: C.gurps(h(['grappled']), 'skill', 'dx'),
      bad: C.gurps(h([{ id: 'badthing', n: 2 }]), 'skill', 'st'),
      worst: C.gurps(h(['prone', 'kneel']), 'def', ''),
      why: C.gurpsWhy(h(['prone', { id: 'shock', n: 2 }]), 'atk', 'dx'),
      whyDef: C.gurpsWhy(h(['blind', 'stun']), 'def', ''),
    };
  });
  ok('Лежа: атака −4, защита −3 (B547, B549)', G.prone[0] === -4 && G.prone[1] === -3, JSON.stringify(G.prone));
  ok('На коленях: атака −2, защита −2', G.kneel[0] === -2 && G.kneel[1] === -2, JSON.stringify(G.kneel));
  ok('Пригнувшись: атака −2, защита 0', G.crouch[0] === -2 && G.crouch[1] === 0, JSON.stringify(G.crouch));
  ok('Сидя: атака −2, защита −2', G.sit[0] === -2 && G.sit[1] === -2, JSON.stringify(G.sit));
  ok(
    'Слепота (привык): атака −6, защита −4',
    G.blindness[0] === -6 && G.blindness[1] === -6 && G.blindness[2] === -4,
    JSON.stringify(G.blindness)
  );
  ok('Ослеплен: попадание −10, защита −4', G.blind[0] === -10 && G.blind[1] === -10 && G.blind[2] === -4, JSON.stringify(G.blind));
  ok('Оглушен: защита −4', G.stun === -4, G.stun);
  ok('Шок −3 к ЛВ, не больше −4 к ИН', G.shock[0] === -3 && G.shock[1] === -4, JSON.stringify(G.shock));
  ok('Схвачен: ЛВ −4', G.grappled === -4, G.grappled);
  ok('«Плохо 2»: −2 ко всем броскам', G.bad === -2, G.bad);
  ok('Позы не складываются: берется худшая', G.worst === -3, G.worst);
  ok('Причина в строке: Лежа −4, Шок −2', /Лежа −4/.test(G.why) && /Шок −2/.test(G.why), G.why);
  ok('Причина защиты: Слепой и Оглушен', /Слепой −4/.test(G.whyDef) && /Оглушен −4/.test(G.whyDef), G.whyDef);
  // ---------- зрение на столе ----------
  const V = await p.evaluate(() => {
    const TV = VTT.TableVision,
      mk = (id, conds) => ({ id, size: 1, x: 100, y: 100, pc: true, conds: conds.map(i => ({ id: i })) });
    const a = TV.sightOf(mk('a', [])),
      b = TV.sightOf(mk('b', ['blind'])),
      d = TV.sightOf(mk('d', ['blinded'])),
      bn = TV.sightOf(mk('n', ['blindness'])),
      e = TV.sightOf({ ...mk('e', ['blind']), vision: { dark: 60, range: 30 } }),
      off = TV.sightOf({ ...mk('f', ['blind']), conds: [{ id: 'blind', off: true }] });
    return {
      bn: !!bn.blind,
      a: !!a.blind,
      b,
      d,
      e,
      off: !!off.blind,
      fn: TV.isBlind(mk('g', ['blind'])),
      fn0: TV.isBlind(mk('h', ['deaf'])),
    };
  });
  ok('Зрячий не слепой', V.a === false && V.fn0 === false);
  ok(
    'Ослеплен (GURPS): виден только свой круг, темное зрение не помогает',
    V.b.blind && V.b.dark === 0 && V.b.range === 1,
    JSON.stringify(V.b)
  );
  ok('Слепота: зрение режется так же', V.bn);
  ok('Ослеплен (D&D, PF2e): то же', V.d.blind && V.d.dark === 0 && V.d.range === 1, JSON.stringify(V.d));
  ok('Свое темное зрение и дальность слепого не спасают', V.e.blind && V.e.dark === 0 && V.e.range === 1, JSON.stringify(V.e));
  ok('Выключенное состояние не слепит', V.off === false);
  ok('isBlind видит состояние', V.fn === true);
  // слепой токен на сцене: туман пересчитывается без ошибок и видимость около токена
  const T = await p.evaluate(() => {
    const D = VTT.Table._dbg(),
      sc = D.sc;
    sc.tokens.push({ id: 'cnd2', name: 'Слепой', pc: true, x: 400, y: 400, size: 1, conds: [{ id: 'blind' }] });
    sc.fog = true;
    D.seen && D.seen(0, 0);
    const TS = D.ts,
      K = TS.FK,
      g = (x, y) => (TS.visC ? TS.visC.getContext('2d').getImageData(Math.floor(x * K), Math.floor(y * K), 1, 1).data[3] : -1);
    const cell = sc.grid.size || 50;
    return { near: g(400 + cell / 2, 400 + cell / 2), far: g(400 + cell * 8, 400) };
  });
  ok('Слепой не видит вдали', T.far <= 5, JSON.stringify(T));
  // ---------- D&D 5.5e и PF2e ----------
  const O = await p.evaluate(() => {
    const C = VTT.Conds,
      h = ids => ({ conds: ids.map(id => ({ id })) });
    const fxs = id => C.fx('dnd2024', h([id]));
    return {
      blindAtk: C.dnd(h(['blinded']), 'atk', '').adv,
      proneAtk: C.dnd(h(['prone']), 'atk', '').adv,
      poisAtk: C.dnd(h(['poisoned']), 'atk', '').adv,
      poisChk: C.dnd(h(['poisoned']), 'chk', '').adv,
      grappled0: fxs('grappled').speed0,
      restr0: fxs('restrained').speed0,
      exh: C.fx('dnd2024', { conds: [{ id: 'exhaustion', n: 3 }] }),
      stunSave: C.dnd(h(['stunned']), 'save', 'dex').fail,
      pfBlind: C.pf2(h(['blinded'])),
      pfProne: C.pf2(h(['prone'])),
      pfFright: C.pf2({ conds: [{ id: 'frightened', n: 2 }] }),
    };
  });
  ok('D&D: ослеплен — помеха на атаки', O.blindAtk === -1, O.blindAtk);
  ok('D&D: лежит — помеха на атаки', O.proneAtk === -1, O.proneAtk);
  ok('D&D: отравлен — помеха на атаки и проверки', O.poisAtk === -1 && O.poisChk === -1);
  ok('D&D: схвачен и опутан — скорость 0', O.grappled0 && O.restr0);
  ok('D&D: истощение 3 — d20 −6, скорость −15', O.exh.d20 === -6 && O.exh.speed === -15, JSON.stringify([O.exh.d20, O.exh.speed]));
  ok('D&D: оглушен — автопровал спасброска Ловкости', O.stunSave === true);
  ok(
    'PF2e: ослеплен — статусный −4 к Восприятию',
    O.pfBlind.some(x => x.type === 'status' && x.sel.includes('perception') && x.v === -4),
    JSON.stringify(O.pfBlind)
  );
  ok(
    'PF2e: лежит — −2 к атакам и КД',
    O.pfProne.some(x => x.sel.includes('attack') && x.v === -2) && O.pfProne.some(x => x.sel.includes('ac') && x.v === -2)
  );
  ok(
    'PF2e: напуган 2 — −2 ко всем проверкам',
    O.pfFright.some(x => x.sel.includes('all') && x.v === -2),
    JSON.stringify(O.pfFright)
  );
  // ---------- GURPS: состояния с цифрами из Basic Set (0.042b, второй заход) ----------
  const B = await p.evaluate(async () => {
    const C = VTT.Conds,
      h = ids => ({ conds: ids.map(id => ({ id })) });
    const { TS } = await import('./table-state.js');
    const { Ongoing } = await import('./ongoing.js');
    const g = TS.sc.grid.size;
    TS.sc.csys = 'gurps4';
    const tk = { id: 'bn1', name: 'Горелый', x: g * 6, y: g * 6, size: 1, hp: { v: 40, max: 40 }, def: 8, conds: [] };
    TS.sc.tokens.push(tk);
    const added = C.add('gurps4', tk, 'burning'),
      added2 = C.add('gurps4', tk, 'burning2');
    // начало хода десять раз: ЕЖ не растут, хоть раз падают (1d−4 и 1d−1 бросаются сами)
    let lo = 40,
      up = false,
      msgs = 0;
    const n0 = VTT.Chat.msgs.length;
    for (let i = 0; i < 12; i++) {
      const before = tk.hp.v;
      Ongoing.startOf(TS.sc, tk);
      if (tk.hp.v > before) up = true;
      lo = Math.min(lo, tk.hp.v);
    }
    msgs = VTT.Chat.msgs.slice(n0).filter(m => /Горит/.test(m.text || '')).length;
    // старый токен без записанной формулы тоже берет ее из книги
    const old = { id: 'bn2', name: 'Старый', x: g * 7, y: g * 6, size: 1, hp: { v: 40, max: 40 }, def: 8, conds: [{ id: 'burning2' }] };
    TS.sc.tokens.push(old);
    for (let i = 0; i < 12; i++) Ongoing.startOf(TS.sc, old);
    // падение: 17 ярдов — скорость 19 (с. 431), ЕЖ 10 ×2 → 4d, как в примере книги
    const fl = { id: 'bn3', name: 'Падающий', x: g * 8, y: g * 6, size: 1, hp: { v: 10, max: 10 }, def: 8, conds: [] };
    TS.sc.tokens.push(fl);
    TS.sel = fl;
    TS.multi = [];
    const m0 = VTT.Chat.msgs.length;
    await VTT.Commands.run('/fall 17');
    const fm = VTT.Chat.msgs
      .slice(m0)
      .map(m => m.text || '')
      .join(' | ');
    const fl2 = { id: 'bn4', name: 'Мягкий', x: g * 9, y: g * 6, size: 1, hp: { v: 10, max: 10 }, def: 8, conds: [] };
    TS.sc.tokens.push(fl2);
    TS.sel = fl2;
    const m1 = VTT.Chat.msgs.length;
    await VTT.Commands.run('/fall 17 мягкая');
    const fm2 = VTT.Chat.msgs
      .slice(m1)
      .map(m => m.text || '')
      .join(' | ');
    return {
      d1: [added.dmg, added.dtype],
      d2: [added2.dmg],
      bAtk: C.gurps(h(['burning']), 'atk', 'dx'),
      b2Atk: C.gurps(h(['burning2']), 'atk', 'dx'),
      cough: [C.gurps(h(['coughing']), 'skill', 'dx'), C.gurps(h(['coughing']), 'skill', 'iq')],
      up,
      lo,
      msgs,
      oldHp: old.hp.v,
      fm,
      fm2,
      desc: ['burning', 'burning2', 'bleeding', 'poisoned', 'suffocating', 'falling', 'pinned', 'sneaking', 'deaf', 'mute'].map(id => [
        id,
        /B\d+/.test(C.def('gurps4', id).desc),
      ]),
    };
  });
  ok('Горит: ЛВ −2, Горит вся одежда: ЛВ −3', B.bAtk === -2 && B.b2Atk === -3, [B.bAtk, B.b2Atk]);
  ok('Кашель: ЛВ −3, ИН −1', B.cough[0] === -3 && B.cough[1] === -1, JSON.stringify(B.cough));
  ok('Состояние берет формулу из книги: 1d6-4 и 1d6-1', B.d1[0] === '1d6-4' && B.d2[0] === '1d6-1', JSON.stringify([B.d1, B.d2]));
  ok('Горение бросает урон в начале хода и ЕЖ не растут', !B.up && B.lo < 40, JSON.stringify([B.up, B.lo]));
  ok('Токен без записанной формулы горит по книге', B.oldHp < 40, B.oldHp);
  ok(
    '/fall 17: скорость 19, ЕЖ ×2 → 4d (пример книги, с. 431)',
    /скорость 19/.test(B.fm) && /твердая/.test(B.fm) && /4d/.test(B.fm),
    B.fm.slice(0, 200)
  );
  ok('/fall 17 мягкая: ЕЖ не удваиваются → 2d', /мягкая/.test(B.fm2) && /2d/.test(B.fm2), B.fm2.slice(0, 200));
  ok(
    'У состояний из книги в описании номера страниц',
    B.desc.every(x => x[1]),
    JSON.stringify(B.desc.filter(x => !x[1]))
  );
  ok('Без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `${bad} из ${res.length} не прошли` : `все ${res.length} проверок прошли`);
  process.exit(bad ? 1 : 0);
})();
