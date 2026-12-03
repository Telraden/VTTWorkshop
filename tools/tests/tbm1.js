// Автоматизация стола: укрытие GURPS по карте (ручной выбор — поверх), множественный штраф атаки PF2e (счет ударов за ход, «реакция» без штрафа),
// остаток хода в панели, подтверждение при превышении движения (один раз за ход, отказ возвращает токен), оглушение → маневр «Ничего не делать».
// Запуск (нужен сервер на 8765): node tools/tests/tbm1.js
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
  let ask = 0,
    answer = false;
  p.on('dialog', d => {
    ask++;
    answer ? d.accept() : d.dismiss();
  });
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await W(1500);
  const ids = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S);
    const mk = async (name, fn) => {
      const c = {
        id: 'c' + Math.random().toString(36).slice(2, 9),
        name,
        system: 'gurps4',
        data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
        fields: {},
      };
      const take = (list, n, o = {}) => {
        const y = JSON.parse(JSON.stringify(L[list].find(e => e.name === n)));
        delete y.src;
        y.id = Math.random().toString(36).slice(2);
        c.data[list === 'equipment' ? 'equip' : list].push({ ...y, ...o });
      };
      fn(take);
      await api.charSave(c);
      return c.id;
    };
    // PF2e: боец с длинным мечом
    const P = await VTT.Sys.get('pf2e'),
      d = PF2.blank(P),
      PL = P.lib;
    d.cls = 'fighter';
    d.anc = 'human';
    d.her = (PL.heritages.find(h => h.anc === 'human') || {}).id || '';
    d.bg = 'scout';
    d.boosts = {
      anc: ['str', 'con'],
      alt: false,
      flaw: [],
      bg: ['dex', 'str'],
      cls: 'str',
      l1: ['str', 'dex', 'con', 'wis'],
      l5: [],
      l10: [],
      l15: [],
      l20: [],
    };
    d.skills = ['athletics', 'stealth'];
    PF2.take(P, { data: d }, { raw: PL.equipment.find(e => e.name === 'Longsword'), type: 'item' });
    d.equip.forEach(e => ((e.equipped = true), (e.worn = true)));
    const pc = { id: 'pf-' + Math.random().toString(36).slice(2, 7), system: 'pf2e', name: 'Фехтовальщик', data: d, texts: [], facts: [] };
    await api.charSave(pc);
    return {
      a: await mk(
        'Метатель',
        t => (t('skills', 'Throwing', { points: 8 }), t('equipment', 'Small Throwing Knife', { equipped: true, qty: 3 }))
      ),
      d: await mk('Мишень', () => {}),
      pf: pc.id,
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async ids => {
    for (const [k, n] of [
      ['a', 'Метатель'],
      ['d', 'Мишень'],
      ['pf', 'Фехтовальщик'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    await new Promise(r => setTimeout(r, 500));
    const { TS } = await import('./table-state.js'),
      g = TS.sc.grid.size,
      T = n => TS.sc.tokens.find(t => t.name === n);
    T('Метатель').x = g * 3;
    T('Метатель').y = g * 3;
    T('Мишень').x = g * 7;
    T('Мишень').y = g * 3;
    T('Фехтовальщик').x = g * 3;
    T('Фехтовальщик').y = g * 9;
    TS.sel = null;
    VTT.Table.kit.draw();
  }, ids);
  const where = n =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js'),
        { view } = Table._dbg(),
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        t = TS.sc.tokens.find(x => x.name === n),
        s = (Number(t.size) || 1) * TS.sc.grid.size;
      return [r.x + view.x + (t.x + s / 2) * view.s, r.y + view.y + (t.y + s / 2) * view.s];
    }, n);
  const sel = async n => {
    const [x, y] = await where(n);
    await p.mouse.click(x, y);
    await W(800);
  };
  const lastLog = () => p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ')).catch(() => '');
  const need = s => Number((/против (-?\d+)/.exec(s) || [])[1]);

  // ---------- п.2: укрытие GURPS по карте ----------
  await sel('Метатель');
  await p.selectOption('[data-ttgt]', { label: 'Мишень' });
  await W(400);
  const o0 = await p.$eval('[data-ttgcov] option[value=""]', x => x.textContent);
  ok('без преград в списке укрытий: «по карте: нет»', /по карте: нет/.test(o0), o0);
  await p.click('[data-tatk="0"]');
  await W(500);
  const n0 = need(await lastLog());
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      g = TS.sc.grid.size;
    TS.sc.walls.push({ x1: g * 5, y1: 0, x2: g * 5, y2: g * 20 });
    TS.dirtyVis = true;
  });
  await sel('Метатель');
  const o1 = await p.$eval('[data-ttgcov] option[value=""]', x => x.textContent);
  ok('со стеной на линии выстрела: «по карте: −2» с причиной', /по карте: −2 \(закрыто/.test(o1), o1);
  await p.click('[data-tatk="0"]');
  await W(500);
  const n1 = need(await lastLog());
  ok('укрытие по карте снижает цель броска на 2', n0 - n1 === 2, `${n0} → ${n1}`);
  await p.$eval('[data-ttgcov]', x => {
    x.value = 'none';
    x.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await W(300);
  await p.click('[data-tatk="0"]');
  await W(500);
  const n2 = need(await lastLog());
  ok('«нет (не учитывать карту)» — ручной выбор поверх карты', n2 === n0, `${n2}`);
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.walls.length = 0;
    TS.sc.tokens.find(t => t.name === 'Метатель').tgcov = 'half';
  });
  await sel('Метатель');
  await p.click('[data-tatk="0"]');
  await W(500);
  ok('ручное «наполовину» работает и без стены (−2)', n0 - need(await lastLog()) === 2);

  // ---------- п.4: множественный штраф атаки PF2e ----------
  const pf = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      a = TS.sc.tokens.find(t => t.name === 'Фехтовальщик'),
      g = TS.sc.tokens.find(t => t.name === 'Мишень'),
      out = [];
    TS.sel = a;
    a.tgt = g.id;
    TS.tgts = [g.id];
    for (let i = 0; i < 3; i++) {
      const n0 = (TS.sc.atkLog || []).length;
      await VTT.Table.kit.attack(a, 0);
      await new Promise(r => setTimeout(r, 250));
      out.push(((TS.sc.atkLog || []).slice(0, (TS.sc.atkLog || []).length - n0)[0] || {}).lines || []);
    }
    return { out: out.map(l => l.join(' / ')), n: VTT.TurnAct.ta(a).atk };
  });
  ok(
    'первый удар за ход — без множественного штрафа',
    pf.out[0] && !/множественный штраф/.test(pf.out[0]),
    (pf.out[0] || '').slice(0, 160)
  );
  // первый вид удара в списке — «Кулак» (ловкий): −4 и −8; у обычного оружия −5 и −10 (Player Core, с. 415)
  ok(
    'второй удар: множественный штраф −4 (ловкое) или −5',
    /множественный штраф [−-][45]: удар 2/.test(pf.out[1] || ''),
    (pf.out[1] || '').slice(0, 200)
  );
  ok('третий удар: −8 (ловкое) или −10', /множественный штраф [−-](8|10): удар 3/.test(pf.out[2] || ''), (pf.out[2] || '').slice(0, 200));
  ok('удары за ход считаются в t.mod.turn.atk', pf.n === 3, String(pf.n));
  await sel('Фехтовальщик');
  ok('в панели PF2e — отметка «Реакция: без штрафа»', !!(await p.$('[data-ttnomap]')));
  await p.check('[data-ttnomap]');
  const re = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      a = TS.sc.tokens.find(t => t.name === 'Фехтовальщик'),
      n0 = (TS.sc.atkLog || []).length;
    await VTT.Table.kit.attack(a, 0);
    await new Promise(r => setTimeout(r, 250));
    return {
      l: (((TS.sc.atkLog || []).slice(0, (TS.sc.atkLog || []).length - n0)[0] || {}).lines || []).join(' / '),
      n: VTT.TurnAct.ta(a).atk,
      f: !!a.tnomap,
    };
  });
  ok('«Реакция»: без штрафа, счет не растет', re.f && re.n === 3 && !/множественный штраф/.test(re.l), JSON.stringify(re).slice(0, 200));

  // ---------- п.9: остаток хода, подтверждение движения, оглушение ----------
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      a = TS.sc.tokens.find(t => t.name === 'Метатель');
    TS.sc.combat.on = true;
    TS.sc.combat.active = a.id;
    TS.sc.combat.round = 1;
    a.x = TS.sc.grid.size * 2;
    a.y = TS.sc.grid.size * 14;
    delete a.tgcov;
  });
  await sel('Метатель');
  const tl = await p.$eval('.tb-turnrem', x => x.textContent).catch(() => '');
  ok('в панели токена в бою — строка «Ход: движение 0 из …»', /Ход: движение 0 из \d+/.test(tl) && /осталось/.test(tl), tl);
  const drag = async cells => {
    const [x, y] = await where('Метатель'),
      k = await p.evaluate(() => Table._dbg().view.s * Table._dbg().sc.grid.size);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + (cells * k) / 2, y, { steps: 4 });
    await p.mouse.move(x + cells * k, y, { steps: 4 });
    await p.mouse.up();
    await W(700);
  };
  const pos = () =>
    p.evaluate(async () => {
      const { TS } = await import('./table-state.js'),
        a = TS.sc.tokens.find(t => t.name === 'Метатель');
      return { x: a.x, moved: VTT.TurnAct.ta(a).moved || 0, ok: !!VTT.TurnAct.ta(a).moveOk };
    });
  const p0 = await pos();
  ask = 0;
  answer = false;
  await drag(9);
  const p1 = await pos();
  ok('превышение движения: спросили подтверждение', ask === 1, String(ask));
  ok('отказ вернул токен на место и откатил счет', p1.x === p0.x && p1.moved === 0, JSON.stringify(p1));
  answer = true;
  await drag(9);
  const p2 = await pos();
  ok('согласие оставляет токен и копит пройденное', p2.x > p0.x && p2.moved >= 9 && p2.ok, JSON.stringify(p2));
  ask = 0;
  await drag(-3);
  ok('после согласия в этот ход больше не спрашивают', ask === 0, String(ask));
  const st = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      { Conds } = await import('./conds.js'),
      a = TS.sc.tokens.find(t => t.name === 'Метатель'),
      m = TS.sc.tokens.find(t => t.name === 'Мишень');
    a.man = 'attack';
    m.man = 'attack';
    Conds.add('gurps4', TS.chars[m.charId].data, 'stun');
    return { sx: a.man, cx: m.man };
  });
  ok('оглушение (персонаж): маневр «Ничего не делать» выставлен сам', st.cx === 'nothing' && st.sx === 'attack', JSON.stringify(st));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  await p.screenshot({ path: 'tools/tests/out/tbm1.png' });
  const good = res.filter(Boolean).length;
  console.log(`tbm1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
