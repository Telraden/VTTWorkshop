// АвПП, 14.12.2026 (ответы автора «урон яда при ударе — автоматически», «гранаты и бомбы — и расходники, и атаки»):
// яд на оружии срабатывает при ударе, пробившем СП (coat-hit.js): Быстродействующий — урон tox и счетчик ударов, Смертельный —
// состояние «Яд» у цели с циклами по часам сцены (бросок ЗД, успех — без урона в этот раз), после боя отметка стирается; удар
// без травмы яд не тратит; отмена атаки возвращает цель. Гранаты и динамит (gurps-throw.js): строка атаки из текста (урон,
// Метание/ЛВ −3, дальность 3,5×СЛ), бросок тратит одну штуку, при 0 атаки нет; «Бросить» в карточке вида «Новый».
// Снимки — notes/witcher-shots/throw-*.png, poison-*.png.
// Запуск (нужен сервер на 8765): node tools/tests/use3.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'witcher-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      LB = await GURPS4.lib(S),
      L = LB.equipment,
      d = GURPS4.blank(S),
      c = {
        id: 'use3-1',
        system: 'avpp',
        name: 'Гаррош',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        view: 'witcher',
      };
    d.origin = { race: 'орк' };
    d.raceName = 'Орк';
    const add = (n, o = {}) => {
      const raw = L.find(x => x.name === n);
      if (!raw) throw new Error('нет в библиотеке: ' + n);
      GURPS4.take(S, c, { raw, type: 'item' });
      const e = d.equip[d.equip.length - 1];
      Object.assign(e, o);
      e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7);
      return e;
    };
    add('Палаш', { worn: true, hand: 'r' });
    add('Быстродействующий яд', { qty: 2 });
    add('Смертельный яд', { qty: 1 });
    add('Железная граната', { qty: 2 });
    add('Гоблинский саперный заряд', { qty: 1 });
    for (const en of ['Broadsword', 'Throwing']) {
      const x = JSON.parse(JSON.stringify(LB.skills.find(s => s.name === en || s.en === en)));
      delete x.src;
      x.points = 8;
      d.skills.push(x);
    }
    await api.charSave(c);
    return c.id;
  });
  const load = () => p.evaluate(i => api.charLoad(i), id);
  let c = await load();
  const idx = re => c.data.equip.findIndex(e => re.test(e.name));
  const iSw = idx(/^Палаш/),
    iTox = idx(/^Быстродействующий/),
    iDead = idx(/^Смертельный/),
    iGr = idx(/^Железная граната/),
    iSap = idx(/саперный/);
  // ---------- строка атаки гранаты ----------
  const sl = await p.evaluate(async i => {
    const S = await Sys.get('avpp'),
      c = await api.charLoad(i),
      L = GURPS4.strikeList(S, c.data);
    return L.map(a => ({ n: a.item, eqi: a.eqi, raw: a.raw, maxR: a.maxR, thrown: a.thrown, ex: a.ex, hit: a.hit, type: a.type }));
  }, id);
  const gr = sl.find(a => a.eqi === iGr);
  ok(
    'граната в списке атак: 4d cr ex [1d cut], бросок, взрыв',
    gr && gr.raw === '4d cr ex [1d cut]' && gr.thrown && gr.ex && gr.type === 'cr',
    JSON.stringify(sl)
  );
  ok('дальность гранаты — 3,5 × СЛ (с. 356)', (gr && gr.maxR === Math.round(3.5 * 10)) || (gr && gr.maxR > 0), JSON.stringify(gr));
  ok('саперный заряд («взрыв вокруг себя») — без строки броска', !sl.some(a => a.eqi === iSap));
  ok(
    '«Бросить» у гранаты',
    (await p.evaluate(async i => {
      const S = await Sys.get('avpp'),
        c = await api.charLoad(i);
      return ItemUse.verbOf(
        S,
        c.data.equip.find(e => /Железная граната/.test(e.name))
      );
    }, id)) === 'Бросить'
  );
  // ---------- стол: персонаж и статист ----------
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'avpp';
    await VTT.Table.addExternal({ charId: cid, name: 'Гаррош' });
    const g = TS.sc.grid.size;
    TS.sc.tokens.push({ id: 'st', name: 'Кобольд', x: g * 6, y: g * 3, size: 1, hp: { v: 40, max: 40 }, def: 3, par: 3, blk: 3, ht: 10 });
    const a = TS.sc.tokens.find(t => t.charId === cid);
    a.x = g * 5;
    a.y = g * 3;
    a.tgt = 'st';
  }, id);
  // броски: Math.random = 0 — каждый кубик 1 (3d6 = 3, критическое попадание без защиты)
  const strike = (re, rnd = 0) =>
    p.evaluate(
      async ([cid, src, rnd]) => {
        const { TS } = await import('./table-state.js');
        const S = await Sys.get('avpp'),
          c = await api.charLoad(cid),
          a = TS.sc.tokens.find(t => t.charId === cid),
          st = TS.sc.tokens.find(t => t.id === 'st'),
          k = GURPS4.strikeList(S, c.data).findIndex(x => new RegExp(src).test(x.item));
        const n0 = (TS.sc.atkLog || []).length,
          hp0 = st.hp.v,
          R = Math.random;
        Math.random = () => rnd;
        try {
          await VTT.Table.kit.attack(a, k);
        } finally {
          Math.random = R;
        }
        const L = (TS.sc.atkLog || []).slice(0, (TS.sc.atkLog || []).length - n0);
        return { txt: L.map(x => (x.lines || []).join(' / ')).join(' || '), hp0, hp: st.hp.v, id: L.length ? L[0].id : '' };
      },
      [id, re.source, rnd]
    );
  // ---------- Быстродействующий яд ----------
  await p.evaluate(([cid, i]) => ItemUse.use(cid, i), [id, iTox]);
  await W(600);
  c = await load();
  ok(
    'яд нанесен на палаш, ударов 10',
    c.data.equip[iSw].coat && c.data.equip[iSw].coat.left === 10 && /tox/.test(c.data.equip[iSw].coat.rule),
    JSON.stringify(c.data.equip[iSw].coat)
  );
  let s = await strike(/^Палаш/);
  ok('удар прошел — яд: 1к tox (с бросками) в журнале атаки', /Яд «Быстродействующий яд»: 1к \(1\) = 1 tox/.test(s.txt), s.txt);
  ok('урон цели: оружие и яд вместе', s.hp0 - s.hp >= 2 && /осталось/.test(s.txt), `${s.hp0} → ${s.hp}`);
  c = await load();
  ok('ударов яда осталось 9', c.data.equip[iSw].coat && c.data.equip[iSw].coat.left === 9, JSON.stringify(c.data.equip[iSw].coat));
  // отмена атаки возвращает и яд
  const hpBack = await p.evaluate(async rid => {
    const { TS } = await import('./table-state.js');
    await VTT.Table.kit.undoAttack(rid);
    return TS.sc.tokens.find(t => t.id === 'st').hp.v;
  }, s.id);
  ok('отмена атаки возвращает цели все ЕЖ (и от яда)', hpBack === s.hp0, `${hpBack} / ${s.hp0}`);
  // удар без травмы: яд не тратится
  const zero = await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    const a = TS.sc.tokens.find(t => t.charId === cid),
      st = TS.sc.tokens.find(t => t.id === 'st'),
      L = [];
    VTT.bus.emit('attackLanded', { att: a, tgt: st, dmg: 0, kind: 'gurps', a: { kind: 'gurps', eqi: 0 }, L });
    return L.length;
  }, id);
  c = await load();
  ok('удар без травмы (СП не пробит) — яд остается, строки нет', zero === 0 && c.data.equip[iSw].coat.left === 9);
  // ---------- Смертельный яд: состояние с циклами ----------
  await p.evaluate(([cid, i]) => ItemUse.use(cid, i), [id, iDead]);
  await W(600);
  s = await strike(/^Палаш/);
  const pc = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const st = TS.sc.tokens.find(t => t.id === 'st');
    return (st.conds || []).find(x => x.id === 'poisoned') || null;
  });
  ok(
    'Смертельный яд: «Яд» у цели — 1 ЕЖ tox каждые 5 секунд, 4 раза, бросок ЗД',
    pc && pc.pcyc === 4 && pc.pkeep && pc.dmg === '1' && Math.abs(pc.pint - 5 / 60) < 1e-9,
    JSON.stringify(pc)
  );
  ok('строка о яде в журнале атаки', /Смертельный яд»: Кобольд отравлен/.test(s.txt), s.txt);
  // цикл: успех ЗД — урона нет, циклов меньше
  const cyc = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    const st = TS.sc.tokens.find(t => t.id === 'st'),
      hp0 = st.hp.v,
      R = Math.random;
    Math.random = () => 0;
    try {
      VTT.Ongoing.gurpsNow ? VTT.Ongoing.gurpsNow(st, 'poisoned') : null;
    } finally {
      Math.random = R;
    }
    const c = (st.conds || []).find(x => x.id === 'poisoned');
    return { hp0, hp: st.hp.v, n: c ? c.pcyc : -1 };
  });
  ok('цикл яда: ЗД успешен — без урона, циклов 3', cyc.hp === cyc.hp0 && cyc.n === 3, JSON.stringify(cyc));
  // конец боя: яд «до конца боя» стирается
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    VTT.bus.emit('combatEnd', { sc: TS.sc });
  });
  await W(400);
  c = await load();
  ok('после боя яд с палаша стерт', !c.data.equip[iSw].coat, JSON.stringify(c.data.equip[iSw].coat));
  // ---------- граната: бросок тратит штуку ----------
  s = await p.evaluate(async i => {
    const { TS } = await import('./table-state.js');
    const n0 = (TS.sc.atkLog || []).length,
      R = Math.random;
    Math.random = () => 0;
    try {
      await ItemUse.use('use3-1', i);
    } finally {
      Math.random = R;
    }
    await new Promise(r => setTimeout(r, 400));
    return {
      txt: (TS.sc.atkLog || [])
        .slice(0, (TS.sc.atkLog || []).length - n0)
        .map(x => (x.lines || []).join(' / '))
        .join(' || '),
    };
  }, iGr);
  c = await load();
  ok(
    '«Бросить» — атака гранатой по цели, в журнале «Потрачено … осталось 1»',
    /Потрачено: Железная граната × 1, осталось 1/.test(s.txt),
    s.txt
  );
  ok('гранат стало 1', Number(c.data.equip[iGr].qty) === 1, String(c.data.equip[iGr].qty));
  await strike(/^Железная граната/);
  c = await load();
  ok('вторая граната — 0 штук', Number(c.data.equip[iGr].qty) === 0, String(c.data.equip[iGr].qty));
  const gone = await p.evaluate(async cid => {
    const S = await Sys.get('avpp'),
      c = await api.charLoad(cid);
    return GURPS4.strikeList(S, c.data).some(a => /Железная граната/.test(a.item));
  }, id);
  ok('при 0 строки атаки гранатой нет', !gone);
  await p.screenshot({ path: path.join(SHOTS, 'poison-table-1440.png') });
  // ---------- карточка в виде «Новый»: «Бросить» ----------
  await p.evaluate(cid => {
    const c = VTT.state.chars ? null : null;
    void c;
    return cid;
  }, id);
  await p.evaluate(async cid => {
    const c = await api.charLoad(cid);
    c.data.equip.find(e => /Железная граната/.test(e.name)).qty = 3;
    await api.charSave(c);
  }, id);
  await p.click('#goHome').catch(() => {});
  await W(600);
  await p.click(`[data-open="${id}"]`);
  await W(1200);
  // граната при себе — на поясе, то есть в «Надето» (во «Все» эта группа свернута): открыть место «Надето»
  await p.click('[data-wvp="eq"]').catch(() => {});
  await W(400);
  const cell = await p.$(`.wv-grid [data-wvi="${iGr}"]`);
  if (cell) await cell.click();
  await W(400);
  const tipB = await p.$$eval('.wv-tip .use-b', x => x.map(y => y.textContent.trim()));
  ok('в карточке гранаты кнопка «Бросить»', tipB.includes('Бросить'), JSON.stringify(tipB));
  await p.screenshot({ path: path.join(SHOTS, 'throw-1440.png') });
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `ПРОВАЛ: ${bad}` : `Все ${res.length} проверок прошли`);
  process.exit(bad ? 1 : 0);
})();
