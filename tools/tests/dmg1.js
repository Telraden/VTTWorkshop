// Урон оружия GURPS и АвПП (замечание автора 19.12.2026 «перепроверь подсчет урона», «Топор»): таблица СЛ (B17), топор sw+2 cut
// (B271), отличное качество (+1 к режущему, цена ×10 у топора, B274), точило и грузило АвПП на оружии (+1 к режущему и проникающему,
// +1 к дробящему до конца боя), Мастер оружия (B99: +1 или +2 за кубик), перевод прибавок в кубики (B269, как в GMentor:
// 2к+5 → 3к+1; выключатель Qol dieAdds), травма режущим (×1,5, конечность, шея).
// Запуск (нужен сервер на 8765): node tools/tests/dmg1.js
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
  const r = await p.evaluate(async () => {
    const G = VTT.GURPS4,
      S = await VTT.Sys.get('gurps4'),
      SA = await VTT.Sys.get('avpp');
    await G.lib(S);
    await G.lib(SA);
    const IU = (await import('./item-use.js')).ItemUse;
    const axe = JSON.parse(JSON.stringify(S.lib.equipment.find(x => x.name === 'Axe')));
    const mk = (st, equip, extra = {}) => ({
      total: 250,
      tl: 3,
      attrs: { st: st - 10, dx: 2 },
      traits: [],
      skills: [{ name: 'Axe/Mace', difficulty: 'dx/a', points: 4 }],
      spells: [],
      equip,
      conds: [],
      ...extra,
    });
    const wear = e => ({ ...JSON.parse(JSON.stringify(e)), qty: 1, equipped: true, worn: true, hand: 'r' });
    const dmgOf = d => (G.weapons(d).find(w => w.item === 'Axe') || {}).damage;
    const out = {};
    // таблица СЛ: замах при 10, 16, 20, 27
    out.sw = [10, 16, 20, 27].map(st => G.calc(mk(st, [])).sw);
    out.axe16 = dmgOf(mk(16, [wear(axe)]));
    const Q = VTT.Qol;
    // отличный топор Виктора из GMentor: sw+3 при СЛ 16 — 2к+5, по B269 — 3к+1
    const vik = wear(axe);
    vik.weapons[0].damage = 'sw+3 cut';
    out.vik = dmgOf(mk(16, [vik]));
    Q.set('dieAdds', false);
    out.vikRaw = dmgOf(mk(16, [vik]));
    out.axe16raw = dmgOf(mk(16, [wear(axe)]));
    Q.set('dieAdds', true);
    // отличное качество при покупке: цена и урон (B274)
    const Gr = G.Grade,
      fe = Gr && Gr.effect ? Gr.effect(S, axe, 'fine', '') : null;
    out.fineMult = fe && fe.mult;
    out.fineDmg = fe && fe.dmg;
    // точило и грузило АвПП
    const it = n => [...(SA.lib.items || []), ...((SA.lib.setting || {}).items || [])].find(x => x.name === n);
    out.stone = IU.effectsOf(SA, it('Грубое точило'));
    out.weight = IU.effectsOf(SA, it('Массивное грузило'));
    const sharp = wear(axe);
    sharp.coat = { name: 'Грубое точило', dmg: out.stone[0] && out.stone[0].dmg, rule: 'до конца первого боя' };
    out.axeStone = dmgOf(mk(16, [sharp]));
    const heavy = wear(axe);
    heavy.coat = { name: 'Массивное грузило', dmg: out.weight[0] && out.weight[0].dmg };
    out.axeWeight = dmgOf(mk(16, [heavy]));
    // Мастер оружия: навык Топор/Булава ЛВ+1 (4 очка, средний) — +1 за кубик; ЛВ+2 (8 очков) — +2 за кубик; чужая специализация — нет
    const wm = sp => [{ name: `Weapon Master (${sp})`, points: 20 }];
    out.wm1 = dmgOf(mk(16, [wear(axe)], { traits: wm('Axe/Mace') }));
    const d2 = mk(16, [wear(axe)], { traits: wm('Axe/Mace') });
    d2.skills[0].points = 8;
    out.wm2 = dmgOf(d2);
    out.wmOther = dmgOf(mk(16, [wear(axe)], { traits: wm('Broadsword') }));
    out.wmTpl = dmgOf(mk(16, [wear(axe)], { traits: wm('@Specialty@') }));
    // строка атаки на столе: кубы и тип
    const a = G.strikeList(S, mk(16, [wear(axe)])).find(x => x.item === 'Axe');
    out.strike = a && [a.dmg, a.type];
    // травма: 12 режущего по торсу без СП — 18; по руке при 16 ЕЖ — не больше 9; по шее — ×2
    out.inj = [
      G.injury({ dmg: 12, type: 'cut', dr: 0, loc: 'torso', hp: 16 }).inj,
      G.injury({ dmg: 12, type: 'cut', dr: 0, loc: 'rarm', hp: 16 }).inj,
      G.injury({ dmg: 12, type: 'cut', dr: 0, loc: 'neck', hp: 16 }).inj,
      G.injury({ dmg: 1, type: 'cut', dr: 3, loc: 'torso', hp: 16 }).inj,
    ];
    return out;
  });
  ok('замах по СЛ (B17): 10 → 1d, 16 → 2d+2, 20 → 3d+2, 27 → 5d+1', r.sw.join(',') === '1d,2d+2,3d+2,5d+1', r.sw.join(','));
  ok('топор при СЛ 16: sw+2 = 2d+4, по B269 — 3d cut', r.axe16 === '3d cut', r.axe16);
  ok('отличный топор Виктора (sw+3): 3d+1 cut, как в GMentor', r.vik === '3d+1 cut', r.vik);
  ok('перевод в кубики выключен: 2d+5 и 2d+4', r.vikRaw === '2d+5 cut' && r.axe16raw === '2d+4 cut', r.vikRaw + ' ' + r.axe16raw);
  ok(
    'отличный топор: цена ×10, +1 к режущему (B274)',
    r.fineMult === 10 && r.fineDmg && r.fineDmg.cut === 1,
    JSON.stringify([r.fineMult, r.fineDmg])
  );
  ok(
    '«Грубое точило» наносится на оружие: +1 cut и imp',
    r.stone[0] && r.stone[0].k === 'coat' && r.stone[0].dmg.cut === 1 && r.stone[0].dmg.imp === 1
  );
  ok('«Массивное грузило» наносится на оружие: +2 cr', r.weight[0] && r.weight[0].k === 'coat' && r.weight[0].dmg.cr === 2);
  ok('топор с точилом: 2d+5 → 3d+1 cut', r.axeStone === '3d+1 cut', r.axeStone);
  ok('топор с грузилом: урон прежний (грузило — только дробящему)', r.axeWeight === '3d cut', r.axeWeight);
  ok('Мастер оружия (Axe/Mace), навык ЛВ+1: +1 за кубик — 2d+6 → 3d+2', r.wm1 === '3d+2 cut', r.wm1);
  ok('Мастер оружия, навык ЛВ+2: +2 за кубик — 2d+8 → 4d+1', r.wm2 === '4d+1 cut', r.wm2);
  ok('Мастер оружия другой специализации — без прибавки', r.wmOther === '3d cut', r.wmOther);
  ok('Мастер оружия без специализации — без прибавки', r.wmTpl === '3d cut', r.wmTpl);
  ok('строка атаки на столе: 3d6 cut', r.strike && r.strike[0] === '3d6' && r.strike[1] === 'cut', JSON.stringify(r.strike));
  ok('травма режущим: торс ×1,5, рука не больше ЕЖ/2+1, шея ×2, мимо СП — 0', r.inj.join(',') === '18,9,24,0', r.inj.join(','));
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
