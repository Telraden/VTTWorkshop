// 0.039i: зона «урон» со спасброском цели; предупреждение, когда ресурса на заклинание GURPS не хватает; заклинания D&D и PF2 в окне
// персонажа на столе (ячейки, фокус, отказ при пустых).
// Запуск (нужен сервер на 8765): node tools/tests/zsp1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [],
    asked = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  let answer = true;
  p.on('dialog', d => {
    asked.push(d.message());
    return answer ? d.accept() : d.dismiss();
  });
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);

  // ---------- персонажи ----------
  const ids = await p.evaluate(async () => {
    const out = {};
    // D&D: маг 3 уровня (ячейки 4 и 2), заговор с атакой, заклинания 1 и 2 круга
    const SD = await VTT.Sys.get('dnd2024'),
      LD = await VTT.DND.lib(SD),
      d = {
        ...VTT.DND.blank(),
        hist: [{ cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }],
        base: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 8 },
        species: 'human',
      };
    const pick = (f, n) =>
      LD.spells
        .filter(f)
        .slice(0, n)
        .map(s => s.id);
    d.spells = [
      ...pick(s => s.level === 0 && s.atk, 1),
      ...pick(s => s.level === 1 && s.classes.includes('wizard'), 2),
      ...pick(s => s.level === 2 && s.classes.includes('wizard'), 1),
    ];
    await api.charSave({ id: 'zsp-d', name: 'Маг', system: 'dnd2024', data: d, updated: new Date().toISOString() });
    out.d = d.spells;
    // PF2: свои ячейки 1 ранга (2 шт.) и 1 очко фокуса
    const SP = await VTT.Sys.get('pf2e');
    if (VTT.PF2.lib) await VTT.PF2.lib(SP);
    const p2 = VTT.PF2.blank(SP),
      L2 = SP.lib.spells,
      r1 = L2.find(s => s.rank === 1 && !s.focus && !s.cantrip && s.save),
      fo = L2.find(s => s.focus && !s.cantrip),
      ct = L2.find(s => s.cantrip && !s.focus);
    p2.spells = [r1.id, fo.id, ct.id];
    p2.slots = { 1: 2 };
    p2.focus = { max: 1, used: 0 };
    await api.charSave({ id: 'zsp-p', name: 'Жрец', system: 'pf2e', data: p2, updated: new Date().toISOString() });
    out.p = { r1: r1.id, fo: fo.id, ct: ct.id };
    // GURPS: маг с Огненным шаром
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      cp = n => {
        const x = JSON.parse(JSON.stringify(n));
        delete x.src;
        return x;
      },
      sp = cp(L.spells.find(s => s.name === 'Fireball')),
      mg = cp(L.traits.find(t => /^Magery/.test(t.name)));
    sp.points = 4;
    mg.levels = 2;
    const g = { total: 300, tl: 3, attrs: { iq: 4 }, traits: [mg], skills: [], spells: [sp], equip: [], conds: [] };
    await api.charSave({ id: 'zsp-g', name: 'Огнемаг', system: 'gurps4', data: g, updated: new Date().toISOString() });
    return out;
  });

  // ---------- заклинания D&D в окне персонажа ----------
  const dnd = async () =>
    p.evaluate(async () => {
      const S = await VTT.Sys.get('dnd2024');
      await VTT.DND.lib(S);
      const c = window.__c && window.__c.id === 'zsp-d' ? window.__c : await api.charLoad('zsp-d');
      window.__c = c;
      window.__S = S;
      document.getElementById('sc5')?.remove();
      document.body.insertAdjacentHTML('beforeend', '<div id="sc5">' + VTT.SpellCast5.winHtml(S, c) + '</div>');
      return {
        n: document.querySelectorAll('#sc5 [data-sc5="cast"]').length,
        dis: document.querySelectorAll('#sc5 [data-sc5="cast"][disabled]').length,
        used: c.data.slotsUsed || [],
        head: (document.querySelector('#sc5 p.small') || {}).textContent,
      };
    });
  let r = await dnd();
  ok('D&D: в окне персонажа строки заклинаний с «Сотворить»', r.n === 4, JSON.stringify(r));
  ok(
    'D&D: сводка ячеек и СЛ над списком',
    /СЛ \d+/.test(r.head || '') && /1: 4\/4/.test(r.head || '') && /2: 2\/2/.test(r.head || ''),
    r.head
  );
  const cast = (sid, lvlKey) =>
    p.evaluate(
      ({ sid, lvlKey }) => {
        const row = document.querySelector(`#sc5 [data-sc5row="${sid}"]`),
          btn = row.querySelector('[data-sc5="cast"]'),
          sel = row.querySelector('[data-sc5l]');
        if (sel && lvlKey) sel.value = lvlKey;
        const ch = VTT.SpellCast5.click(window.__S, window.__c, btn);
        return { ch, used: window.__c.data.slotsUsed, pact: window.__c.data.pactUsed };
      },
      { sid, lvlKey }
    );
  const cant = ids.d[0],
    lv1 = ids.d[1];
  r = await cast(cant);
  ok('D&D: заговор не тратит ячейку', r.ch === true && !(r.used || []).some(Number), JSON.stringify(r.used));
  r = await cast(lv1);
  ok('D&D: заклинание 1 круга списывает ячейку 1 круга', r.ch === true && (r.used || [])[0] === 1, JSON.stringify(r.used));
  for (let i = 0; i < 3; i++) r = await cast(lv1);
  ok('D&D: 4 ячейки 1 круга израсходованы', (r.used || [])[0] === 4, JSON.stringify(r.used));
  await dnd();
  ok(
    'D&D: при пустых ячейках 1 круга предлагается ячейка 2 круга',
    await p.$eval(`#sc5 [data-sc5row="${lv1}"] [data-sc5l]`, s => /2 кр/.test(s.textContent)).catch(() => false)
  );
  r = await cast(lv1);
  ok(
    'D&D: улучшение — списана ячейка 2 круга',
    r.ch === true && (r.used || [])[1] === 1 && (r.used || [])[0] === 4,
    JSON.stringify(r.used)
  );
  await cast(lv1);
  await dnd();
  r = await cast(lv1);
  ok(
    'D&D: все ячейки израсходованы — отказ, расход не меняется',
    r.ch === false && (r.used || [])[0] === 4 && (r.used || [])[1] === 2,
    JSON.stringify(r.used)
  );
  r = await dnd();
  ok('D&D: «Сотворить» у заклинаний с ячейками отключена, заговор доступен', r.dis === 3 && r.n === 4, JSON.stringify(r));

  // ---------- заклинания PF2 ----------
  const pf = async () =>
    p.evaluate(async () => {
      const S = await VTT.Sys.get('pf2e');
      await VTT.PF2.lib(S);
      const c = window.__pc && window.__pc.id === 'zsp-p' ? window.__pc : await api.charLoad('zsp-p');
      window.__pc = c;
      window.__pS = S;
      document.getElementById('sc5')?.remove();
      document.body.insertAdjacentHTML('beforeend', '<div id="sc5">' + VTT.SpellCast5.winHtml(S, c) + '</div>');
      return {
        n: document.querySelectorAll('#sc5 [data-sc5="cast"]').length,
        head: (document.querySelector('#sc5 p.small') || {}).textContent,
      };
    });
  r = await pf();
  ok(
    'PF2: строки заклинаний и сводка (КС, ячейки, фокус)',
    r.n === 3 && /КС \d+/.test(r.head) && /1: 2\/2/.test(r.head) && /фокус 1\/1/.test(r.head),
    JSON.stringify(r)
  );
  const pcast = sid =>
    p.evaluate(sid => {
      const btn = document.querySelector(`#sc5 [data-sc5row="${sid}"] [data-sc5="cast"]`),
        ch = VTT.SpellCast5.click(window.__pS, window.__pc, btn);
      return { ch, used: window.__pc.data.slotsUsed, foc: window.__pc.data.focus };
    }, sid);
  r = await pcast(ids.p.ct);
  ok('PF2: чары не тратят ячейку', r.ch === true && !(r.used && r.used[1]), JSON.stringify(r));
  r = await pcast(ids.p.r1);
  ok('PF2: заклинание 1 ранга — ячейка 1 ранга', r.ch === true && r.used && r.used[1] === 1, JSON.stringify(r));
  r = await pcast(ids.p.fo);
  ok('PF2: фокус-заклинание тратит очко фокуса, а не ячейку', r.ch === true && r.foc.used === 1 && r.used[1] === 1, JSON.stringify(r));
  r = await pcast(ids.p.fo);
  ok('PF2: очков фокуса нет — отказ', r.ch === false && r.foc.used === 1, JSON.stringify(r));
  await pcast(ids.p.r1);
  r = await pcast(ids.p.r1);
  ok('PF2: ячейки закончились — отказ', r.ch === false && r.used[1] === 2, JSON.stringify(r));

  // ---------- GURPS: не хватает ЕУ ----------
  const g = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      c = await api.charLoad('zsp-g');
    window.__g = c;
    VTT.state.view = 'char';
    VTT.state.charId = c.id;
    VTT.state.sys = S;
    VTT.state.char = c;
    const K = GURPS4.calc(c.data);
    c.data.fpLost = K.fp; // ЕУ нет
    document.getElementById('sc5')?.remove();
    document.body.insertAdjacentHTML('beforeend', '<div id="sc5">' + VTT.SpellCast.winHtml(S, c) + '</div>');
    window.__rolls = 0;
    document.addEventListener('vtt-roll', () => window.__rolls++);
    return { fp: K.fp, cur: GURPS4.calc(c.data).fpCur, btns: document.querySelectorAll('#sc5 [data-wroll]').length };
  });
  ok('GURPS: строка заклинания есть, ЕУ нет', g.btns >= 2 && g.cur === 0, JSON.stringify(g));
  await p.evaluate(() => {
    const i = document.querySelector('#sc5 [data-en]');
    if (i) i.value = i.max || 3;
  });
  asked.length = 0;
  answer = false;
  await p.click('#sc5 .sp-ctl > .roll:not(.sp-atk)');
  await W(500);
  const nr = await p.evaluate(() => window.__rolls);
  ok(
    'GURPS: не хватает ресурса — вопрос, при «Нет» броска нет',
    asked.some(m => /не хватает/.test(m)) && nr === 0,
    JSON.stringify({ asked, nr })
  );
  answer = true;
  asked.length = 0;
  await p.click('#sc5 .sp-ctl > .roll:not(.sp-atk)');
  await W(700);
  const nr2 = await p.evaluate(() => window.__rolls);
  ok('GURPS: при «Да» бросок идет как обычно', asked.some(m => /не хватает/.test(m)) && nr2 === 1, JSON.stringify({ asked, nr2 }));
  await p.evaluate(() => {
    window.__g.data.fpLost = 0;
    window.__rolls = 0;
  });
  asked.length = 0;
  await p.click('#sc5 .sp-ctl > .roll:not(.sp-atk)');
  await W(600);
  ok(
    'GURPS: ресурса хватает — вопроса нет',
    !asked.some(m => /не хватает/.test(m)) && (await p.evaluate(() => window.__rolls)) === 1,
    JSON.stringify(asked)
  );

  // ---------- зона «урон» со спасброском ----------
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const Z = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    for (const [id, n] of [
      ['zsp-d', 'Маг'],
      ['zsp-p', 'Жрец'],
      ['zsp-g', 'Огнемаг'],
    ])
      await VTT.Table.addExternal({ charId: id, name: n });
    await new Promise(r => setTimeout(r, 500));
    const g = TS.sc.grid.size,
      K = VTT.Table.kit,
      out = {};
    TS.sc.tokens.forEach((t, i) => ((t.x = g * 2 + i * g * 6), (t.y = g * 2)));
    const mk = (id, txt, x) => ({
      id,
      type: 'rect',
      name: 'Зона ' + id,
      pts: [
        [x, 0],
        [x + g * 3, g * 5],
      ],
      color: '#f55',
      width: 2,
      when: 'turnEnd',
      trig: 'hurt',
      thurt: txt,
    });
    const hpOf = t => {
      const a = VTT.Actor ? VTT.Actor.actorOf(t) : null,
        h = a && a.hp();
      return h ? h.cur : null;
    };
    const t0 = TS.sc.tokens.find(t => t.charId === 'zsp-d'),
      t1 = TS.sc.tokens.find(t => t.charId === 'zsp-p');
    const fire = (tok, txt, rnd) => {
      TS.sc.drawings = [mk('z' + Math.random(), txt, tok.x - g)];
      const hh = TS.chars[tok.charId].data;
      hh.hp = { ...(hh.hp || {}), lost: 0 };
      const real = Math.random;
      if (rnd != null) Math.random = () => rnd;
      const before = hpOf(tok);
      const texts = [],
        orig = VTT.Chat.add;
      VTT.Chat.add = m => (texts.push(m.text), orig.call(VTT.Chat, m));
      K.zonesWhen('turnEnd', tok);
      VTT.Chat.add = orig;
      Math.random = real;
      return { before, after: hpOf(tok), texts };
    };
    out.dFail = fire(t0, '10 КС 30 Лов', 0);
    out.dOk = fire(t0, '10 КС 5 Лов', 0.99);
    out.dPlain = fire(t0, '3');
    out.pCrit = fire(t1, '10 КС 5 Реакция', 0.99);
    out.pFail = fire(t1, '10 КС 40 Реакция', 0.5);
    const t2 = TS.sc.tokens.find(t => t.charId === 'zsp-g');
    out.gFail = fire(t2, '3 ЗД', 0.99);
    out.gOk = fire(t2, '3 ЗД', 0);
    return out;
  });
  const lost = o => (o && o.before != null && o.after != null ? o.before - o.after : null);
  ok('зона: D&D, провал спасброска — урон целиком (10)', lost(Z.dFail) === 10, JSON.stringify(Z.dFail));
  ok('зона: D&D, успех спасброска — половина (5)', lost(Z.dOk) === 5, JSON.stringify(Z.dOk));
  ok('зона: без КС — как раньше, урон целиком', lost(Z.dPlain) === 3, JSON.stringify(Z.dPlain));
  ok('зона: PF2, критический успех — урона нет', lost(Z.pCrit) === 0, JSON.stringify(Z.pCrit));
  ok(
    'зона: PF2, провал — урон есть, в записи чата степень успеха',
    lost(Z.pFail) >= 1 && (Z.pFail.texts || []).some(t => /провал/.test(t) && /КС 40/.test(t)),
    JSON.stringify(Z.pFail)
  );
  ok(
    'зона: D&D, в записи чата бросок спасброска против КС',
    (Z.dOk.texts || []).some(t => /Спасбросок Ловкость/.test(t) && /против КС 5/.test(t) && /успех/.test(t)),
    JSON.stringify(Z.dOk.texts)
  );
  ok(
    'зона: GURPS «3 ЗД», провал броска — урон целиком',
    lost(Z.gFail) === 3 && (Z.gFail.texts || []).some(t => /ЗД \d+ против/.test(t) && /провал/.test(t)),
    JSON.stringify(Z.gFail)
  );
  ok('зона: GURPS, успех броска — урона нет', lost(Z.gOk) === 0, JSON.stringify(Z.gOk));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`zsp1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
