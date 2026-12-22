// 0.039f: доработки стола и боя после разбора. Урон из листа GURPS по СП, состояния атакующего в атаке со стола,
// сопротивление D&D в «Нанести», финт в защите из чата, лечение снимает «Без сознания» от «Повержен автоматически»,
// умирающий D&D не теряет ход, инициатива GURPS — базовая скорость, «Закончить бой» снимает состояния с отсчетом,
// «Поставить всем» без чужих состояний, PageDown — следующий ход, враг из конструктора — в «Противниках», поля сети.
// Запуск (нужен сервер на 8765): node tools/tests/fx6.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонажи: GURPS-боец, GURPS-мишень, D&D-воин, враг из конструктора (метка «Враг»)
  const ids = await p.evaluate(async () => {
    const mk = async (sys, name, fn) => {
      const S = await VTT.Sys.get(sys),
        c = { id: 'c' + Math.random().toString(36).slice(2, 9), name, system: sys, data: {}, fields: {} };
      if (sys === 'gurps4') {
        const L = await GURPS4.lib(S);
        c.data = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] };
        const take = (list, n, o = {}) => {
          const x = L[list].find(e => e.name === n);
          const y = JSON.parse(JSON.stringify(x));
          delete y.src;
          y.id = Math.random().toString(36).slice(2);
          c.data[list === 'equipment' ? 'equip' : list].push({ ...y, ...o });
        };
        fn && fn(take, c);
      } else fn && fn(null, c);
      await api.charSave(c);
      return c.id;
    };
    return {
      a: await mk('gurps4', 'Боец', t => {
        t('skills', 'Broadsword', { points: 24 });
        t('equipment', 'Broadsword', { equipped: true, qty: 1 });
      }),
      d: await mk('gurps4', 'Мишень', t => t('equipment', 'Mail Shirt', { equipped: true, qty: 1 })),
      w: await mk('dnd2024', 'Воин', (t, c) => {
        c.data = { hist: [{ cls: 'fighter' }], base: { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } };
      }),
      foe: await mk('gurps4', 'Орк-враг', (t, c) => {
        c.npc = true;
        c.tags = ['Враг', 'гуманоид'];
      }),
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async ids => {
    const { TS } = await import('./table-state.js');
    for (const [k, n] of [
      ['a', 'Боец'],
      ['d', 'Мишень'],
      ['w', 'Воин'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'm1', name: 'Гоблин', x: g * 8, y: g * 3, size: 1, hp: { v: 10, max: 10 }, def: 8 });
    TS.sc.tokens.forEach((t, i) => i < 3 && ((t.x = g * (3 + i)), (t.y = g * 3)));
    await new Promise(r => setTimeout(r, 400));
  }, ids);
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('chat'));
  const tok = n =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js');
      return TS.sc.tokens.find(x => x.name === n).id;
    }, n);
  const T = { a: await tok('Боец'), d: await tok('Мишень'), w: await tok('Воин'), m: 'm1' };
  const lastMsg = kind =>
    p.evaluate(async kind => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === kind).at(-1);
      return m ? { id: m.id, title: m.title, text: m.text, hurt: m.hurt, total: m.total } : null;
    }, kind);
  // 1. урон из колонки «Урон» листа GURPS несет тип: «Нанести» считает по СП
  const dm = await p.evaluate(async () => {
    const { rollAny, gurpsHurt } = await import('./util.js');
    rollAny({ kind: 'expr', title: 'Урон: Широкий меч', expr: '2d6', hurt: gurpsHurt('2d cut', 'torso') });
    await new Promise(r => setTimeout(r, 150));
    return true;
  });
  void dm;
  const sheetBtn = await p.evaluate(async () => {
    const src = await (await fetch('sheet-gurps-rolls.js')).text();
    return /hurt: gurpsHurt\(str, 'torso'\)/.test(src);
  });
  const d1 = await lastMsg('roll');
  await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    TS.tgts = [t];
  }, T.d);
  await p.click(`[data-chhurt="${d1.id}"] [data-chap="dmg"]`);
  await W(300);
  const s1 = await lastMsg('sys');
  ok(
    'урон из листа GURPS: тип в записи, «Нанести» по СП кольчуги',
    sheetBtn && d1.hurt && d1.hurt.type === 'cut' && /СП \d/.test(s1.text),
    s1.text
  );
  // 2. состояния атакующего в атаке со стола (лежит: −4 в ближнем бою)
  const atk = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    const a = TS.sc.tokens.find(x => x.id === t.a),
      ch = TS.chars[a.charId];
    Conds.add('gurps4', ch.data, 'prone');
    a.tgt = t.m;
    TS.sel = a;
    await VTT.Table.kit.attack(a, 0);
    await new Promise(r => setTimeout(r, 200));
    Conds.remove(ch.data, 'prone');
    return document.querySelector('.tb-alog li')
      ? document.querySelector('.tb-alog li').innerText
      : JSON.stringify((TS.sc.atkLog || []).slice(-1));
  }, T);
  ok('атака со стола: поправка от состояний атакующего', /состояния −4|состояния -4/.test(atk), atk.slice(0, 200));
  // 3. D&D: сопротивление цели в «Нанести»
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const g = TS.sc.tokens.find(x => x.id === 'm1');
    g.dmul = 'half';
    g.hp.v = 10;
    TS.tgts = ['m1'];
    const { Chat } = await import('./chat.js');
    Chat.add({ id: 'h1', kind: 'roll', who: 'Воин', title: 'Урон: Длинный меч', expr: '1d8+3', total: 7 });
    await new Promise(r => setTimeout(r, 150));
  });
  await p.click('[data-chhurt="h1"] [data-chap="dmg"]');
  await W(300);
  const hv = await p.evaluate(async () => (await import('./table-state.js')).TS.sc.tokens.find(x => x.id === 'm1').hp.v);
  ok('D&D: сопротивление — урон 7 → 3', hv === 7, 'хиты ' + hv);
  // 4. финт в защите из чата
  const fe = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const { defOptions } = await import('./dmg-apply.js');
    const g = TS.sc.tokens.find(x => x.id === t.d);
    const before = defOptions(t.d, t.a, 0, 0).D.dodge;
    g.feint = { by: t.a, n: 3 };
    const o = defOptions(t.d, t.a, 0, 0);
    const { Chat } = await import('./chat.js');
    Chat.add({
      id: 'f1',
      kind: 'roll',
      who: 'Боец',
      title: 'Атака',
      expr: '3d6 против 14',
      total: 9,
      verdict: 'Успех',
      tgt: t.d,
      atk: t.a,
    });
    await new Promise(r => setTimeout(r, 200));
    const btn = document.querySelector('[data-chdefm="f1"] [data-chdef="dodge"]');
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 200));
    return { before, after: o.D.dodge, note: o.note, left: !!g.feint };
  }, T);
  ok(
    'финт: защита ниже на 3, после броска защиты финт израсходован',
    fe.after === fe.before - 3 && /Финт/.test(fe.note) && !fe.left,
    JSON.stringify(fe)
  );
  // 5. «Повержен автоматически»: 0 хитов — без сознания, лечение — снова в строю
  const ad = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    TS.sc.autoDown = true;
    const g = TS.sc.tokens.find(x => x.id === 'm1');
    VTT.Table.kit.hpTok(g, -50, true);
    const down = Conds.get(g).map(c => c.id);
    VTT.Table.kit.hpTok(g, 5, true);
    return { down, up: Conds.get(g).map(c => c.id), flag: g.autoDown || null };
  });
  ok('лечение снимает «Без сознания», поставленное автоматически', ad.down.some(x => !ad.up.includes(x)) && !ad.flag, JSON.stringify(ad));
  // 6. умирающий D&D не теряет ход
  const dy = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const w = TS.sc.tokens.find(x => x.id === t.w),
      ch = TS.chars[w.charId];
    ch.data.hp = { lost: 999, temp: 0 };
    ch.data.death = { s: 0, f: 1 };
    const S = VTT.Sys.now('dnd2024');
    return { hp: S && VTT.Sys.eng(S).defOf(S, ch.data), acts: VTT.Table.kit.multi.dyingActs(w) };
  }, T);
  ok('D&D на нуле хитов: ход не пропускается (спасбросок от смерти)', dy.acts, JSON.stringify(dy));
  // 7. бой: инициатива GURPS — базовая скорость; враг-персонаж — в «Противниках»; PageDown; «Закончить бой» снимает отсчет
  await p.evaluate(async foe => {
    const { TS } = await import('./table-state.js');
    const ch = await api.charLoad(foe);
    await VTT.Table.addExternal({ charId: foe, name: 'Орк-враг', side: 'enemy' });
    void ch;
    TS.sc.tokens.find(x => x.id === 'm1').hp.v = 10;
  }, ids.foe);
  await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('combat'));
  await W(300);
  const cb = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const btn = document.createElement('button');
    btn.dataset.tcstart = '1';
    const C = TS.sc.combat;
    C.on = true;
    C.round = 1;
    C.list = TS.sc.tokens.filter(t => !t.party).map(t => ({ tid: t.id, side: (VTT.combatSide || (() => ''))(t), acted: false }));
    return true;
  });
  void cb;
  const side = await p.evaluate(async () => {
    const { combatSide } = await import('./token-side.js');
    const { TS } = await import('./table-state.js');
    const o = TS.sc.tokens.find(x => x.name === 'Орк-враг'),
      w = TS.sc.tokens.find(x => x.name === 'Воин');
    return [combatSide(o), combatSide(w)];
  });
  ok('враг-персонаж — «Противники», герой — «Игроки»', side[0] === 'Противники' && side[1] === 'Игроки', side.join(' / '));
  const gi = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const C = TS.sc.combat;
    const r = C.list.find(x => x.tid === t.a);
    r.init = 575.123;
    r.gk = 1;
    VTT.Table.kit.panel();
    await new Promise(r => setTimeout(r, 200));
    const inp = document.querySelector(`[data-tcinit="${t.a}"]`);
    return inp ? inp.value : (document.querySelector('.tb-ct') || {}).innerText;
  }, T);
  ok('инициатива GURPS показана базовой скоростью', gi === '5.75', gi);
  const pg = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const C = TS.sc.combat;
    const a0 = C.active;
    document.querySelector('.tb-cv').focus && document.querySelector('.tb-cv').focus();
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', code: 'PageDown', bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return { a0, a1: C.active };
  });
  ok('PageDown передает ход', pg.a1 && pg.a1 !== pg.a0, JSON.stringify(pg));
  const end = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    const a = TS.sc.tokens.find(x => x.id === t.a),
      ch = TS.chars[a.charId];
    Conds.add('gurps4', ch.data, 'shock');
    const sh = Conds.has(ch.data, 'shock');
    if (sh) sh.rounds = 1;
    Conds.add('gurps4', ch.data, 'prone');
    const btn = document.createElement('button');
    btn.dataset.tcend = '1';
    await VTT.Table.kit.onClick({ target: btn });
    await new Promise(r => setTimeout(r, 300));
    return { on: TS.sc.combat.on, shock: !!Conds.has(ch.data, 'shock'), prone: !!Conds.has(ch.data, 'prone') };
  }, T);
  ok('«Закончить бой»: шок с отсчетом снят, «лежит» остался', !end.on && !end.shock && end.prone, JSON.stringify(end));
  // 8. «Поставить всем» на смешанной группе: у D&D нет «шока» GURPS — без «?»
  const mix = await p.evaluate(async t => {
    const { TS } = await import('./table-state.js');
    const { Conds } = await import('./conds.js');
    TS.sc.csys = 'gurps4';
    TS.multi = [TS.sc.tokens.find(x => x.id === t.a), TS.sc.tokens.find(x => x.id === t.w)];
    TS.gmC = 'mstun';
    const btn = document.createElement('button');
    btn.dataset.tgm = 'cond';
    await VTT.Table.kit.onClick({ target: btn });
    await new Promise(r => setTimeout(r, 300));
    const w = TS.chars[TS.sc.tokens.find(x => x.id === t.w).charId];
    return Conds.get(w.data).map(c => c.id);
  }, T);
  ok('«Поставить всем»: токен другой системы не получает чужое состояние', !mix.includes('mstun'), JSON.stringify(mix));
  // 9. поля атаки игрока уходят ведущему
  const nf = await p.evaluate(async () => {
    const a = await (await fetch('net.js')).text(),
      b = await (await fetch('table.js')).text();
    return ['tshots', 'tschool', 'tflank'].every(k => a.includes(`'${k}'`) && b.includes(`'${k}'`)) && !/'shots'/.test(a);
  });
  ok('сеть: «Выстрелов», школа и фланг игрока не сбрасываются', nf);
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nfx6: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
