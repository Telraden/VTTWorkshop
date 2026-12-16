// PF2e: «Перегружен» сам по массивности, руны (потенция, устойчивость, разящий удар) и импорт Pathbuilder, 1000 опыта на уровень,
// «Распределить по классу» в мастере. Запуск (нужен сервер на 8765): node tools/tests/pf3.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const w of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    const R = await p.evaluate(async () => {
      const S = await VTT.Sys.get('pf2e'),
        E = VTT.Sys.eng(S);
      await E.lib(S);
      const L = S.lib,
        it = id => JSON.parse(JSON.stringify((L.equipment || []).find(e => e.id === id)));
      const mk = (extra = {}) => {
        const d = E.blank(S);
        d.cls = 'fighter';
        d.anc = 'human';
        d.bg = (L.backgrounds[0] || {}).id;
        d.level = 5;
        d.boosts = {
          cls: 'str',
          anc: ['str', 'dex'],
          bg: ['str', 'con'],
          l1: ['str', 'dex', 'con', 'wis'],
          l5: ['str', 'dex', 'con', 'wis'],
        };
        d.equip = [];
        return Object.assign(d, extra);
      };
      const out = {};
      // перегруз: Сила 18 → 5 + 4 = 9; кладем 10 массивности
      const d0 = mk();
      const base = E.calc(S, d0);
      out.encAt = base.encAt;
      const heavy = { ...it('backpack'), id: 'junk', name: 'Груз', type: 'equipment', bulk: base.encAt + 1, qty: 1 };
      const d1 = mk({ equip: [heavy] });
      const c1 = E.calc(S, d1);
      out.over = [c1.bulk, !!(d1.conds || []).find(x => x.id === 'encumbered'), base.speed - c1.speed, c1.AC.v - base.AC.v];
      // сняли груз — состояние само снимается
      d1.equip = [];
      E.calc(S, d1);
      out.off = !(d1.conds || []).find(x => x.id === 'encumbered');
      // вручную поставленное не трогается
      const d2 = mk({ conds: [{ id: 'encumbered', n: 0, rounds: 0 }] });
      E.calc(S, d2);
      out.manual = !!(d2.conds || []).find(x => x.id === 'encumbered');
      // руны доспеха
      const arm = { ...it('leather-armor'), worn: true };
      const dA = mk({ equip: [arm] }),
        dB = mk({ equip: [{ ...arm, potency: 2, resilient: 1 }] });
      const a = E.calc(S, dA),
        bb = E.calc(S, dB);
      out.armor = [bb.AC.v - a.AC.v, bb.saves.fortitude.v - a.saves.fortitude.v, bb.saves.will.v - a.saves.will.v];
      // руны оружия: потенция в атаке, разящий — в кубах урона
      const wp = { ...it('longsword'), worn: true };
      const w0 = E.strikes(S, mk({ equip: [wp] })).find(s => /Longsword/i.test(s.name)),
        w1 = E.strikes(S, mk({ equip: [{ ...wp, potency: 1, striking: 1 }] })).find(s => /Longsword/i.test(s.name));
      out.weapon = [w1.hit - w0.hit, w0.dice, w1.dice];
      // импорт Pathbuilder: руны
      await window.__vttLazy.need('pathbuilder'); // импорт Pathbuilder грузится лениво (lazy.js)
      await VTT.PF2PB.load(S);
      const json = {
        success: true,
        build: {
          name: 'Тест',
          class: 'Fighter',
          level: 5,
          ancestry: 'Human',
          background: 'Acolyte',
          abilities: { str: 18, dex: 14, con: 14, int: 10, wis: 12, cha: 10 },
          weapons: [{ name: 'Longsword', qty: 1, pot: 1, str: 'Greater Striking', display: 'Longsword +1 greater striking' }],
          armor: [{ name: 'Leather Armor', qty: 1, worn: true, pot: 1, res: 'Resilient' }],
          equipment: [],
          money: {},
        },
      };
      const ch = VTT.PF2PB.toChar(json, S);
      const ew = ch.data.equip.find(e => /Longsword/i.test(e.name)),
        ea = ch.data.equip.find(e => /Leather Armor/i.test(e.name));
      out.imp = [ew && ew.potency, ew && ew.striking, ea && ea.potency, ea && ea.resilient];
      // опыт: 1000 на уровень
      const c = { data: mk({ level: 3 }), xp: 400 };
      const i0 = VTT.XpLevel.info(S, c);
      c.xp = 1250;
      const i1 = VTT.XpLevel.info(S, c);
      out.xp = [i0.need, i0.ready, i1.ready, i1.next];
      // повышение уровня списывает 1000, лишнее остается
      const cc = { data: mk({ level: 3 }), xp: 1250 };
      VTT.XpLevel.spend(S, cc);
      out.spent = cc.xp;
      return out;
    });
    console.log(w, JSON.stringify(R));
    ok(
      `[${w}] перегруз: массивность больше порога → Перегружен сам, скорость −10, КД ниже`,
      R.over[0] > R.encAt && R.over[1] && R.over[2] === 10 && R.over[3] < 0,
      JSON.stringify(R.over)
    );
    ok(`[${w}] сняли груз — состояние снялось само; вручную поставленное осталось`, R.off && R.manual);
    ok(
      `[${w}] руны доспеха: потенция +2 к КД, устойчивость +1 к спасброскам`,
      R.armor[0] === 2 && R.armor[1] === 1 && R.armor[2] === 1,
      JSON.stringify(R.armor)
    );
    ok(
      `[${w}] руны оружия: потенция +1 к атаке, «Разящий удар» — вторая кость`,
      R.weapon[0] === 1 && R.weapon[2] === R.weapon[1] + 1,
      JSON.stringify(R.weapon)
    );
    ok(
      `[${w}] Pathbuilder: потенция, разящий (улучшенный = 2), устойчивость в записях`,
      R.imp[0] === 1 && R.imp[1] === 2 && R.imp[2] === 1 && R.imp[3] === 1,
      JSON.stringify(R.imp)
    );
    ok(
      `[${w}] опыт PF2e: до уровня 600; 1250 — хватает; следующий уровень за 1000; после повышения 250`,
      R.xp[0] === 600 && R.xp[1] === false && R.xp[2] === true && R.xp[3] === 1000 && R.spent === 250,
      JSON.stringify([R.xp, R.spent])
    );
    // мастер: «Распределить по классу»
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="pf2e"]');
    await W(2200);
    await p.evaluate(async () => {
      const L = VTT.state.sys.lib,
        d = VTT.state.char.data;
      d.cls = 'fighter';
      d.anc = 'human';
      d.bg = L.backgrounds[0].id;
      await api.charSave(VTT.state.char);
    });
    await p.click('[data-step="abil"]').catch(() => {});
    await W(700);
    const btn = await p.$('[data-pdist]');
    ok(`[${w}] в мастере PF2e есть «Распределить по классу»`, !!btn);
    if (btn) {
      await btn.click();
      await W(700);
      const B = await p.evaluate(() => JSON.parse(JSON.stringify(VTT.state.char.data.boosts)));
      ok(
        `[${w}] ключевая первой, без повторов внутри шага, 4 повышения на уровне`,
        B.cls && B.l1.length === 4 && new Set(B.l1).size === 4 && B.l1[0] === B.cls,
        JSON.stringify(B)
      );
    }
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`pf3: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
