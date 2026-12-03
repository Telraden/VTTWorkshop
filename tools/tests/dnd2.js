// D&D 5.5e: ресурсы класса из таблиц, отдых, Ярость, Скрытая атака, Боевые искусства, эффекты вида и черт, магические предметы (+N, настройка),
// владение доспехом, снятие прежнего доспеха, черта «Умелый». Запуск (нужен сервер на 8765): node tools/tests/dnd2.js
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
    const W = (ms = 400) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    const R = await p.evaluate(async () => {
      const S = await VTT.Sys.get('dnd2024'),
        E = VTT.Sys.eng(S);
      await E.lib(S);
      const L = S.lib,
        eq = id => {
          const x = (L.equipment || []).find(e => e.id === id);
          return x ? JSON.parse(JSON.stringify(x)) : { id, name: id };
        };
      const mk = (hist, extra = {}) => ({
        ...E.blank(),
        base: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 14 },
        hist,
        bg: 'soldier',
        ...extra,
      });
      const H = (cls, n) => Array.from({ length: n }, () => ({ cls, hp: 6 }));
      const out = {};
      // варвар 5 уровня: Ярость, короткий и долгий отдых
      const bar = mk(H('barbarian', 5), { equip: [{ ...eq('greataxe'), equipped: true }] });
      let C = E.calc(S, bar);
      const rage = C.res.find(r => r.id === 'rage');
      out.rage = rage && [rage.max, rage.short, rage.long];
      out.rageDmg = C.cn.rageDmg;
      bar.cres = { rage: 3 };
      const lines = E.shortRest(S, bar);
      out.afterShort = bar.cres.rage;
      bar.cres = { rage: 3 };
      bar.rage = true;
      E.longRest(bar);
      out.afterLong = [bar.cres.rage || 0, !!bar.rage];
      // урон Ярости в строке атаки
      bar.rage = true;
      const A = E.attacks(S, bar);
      const ax = A.find(a => /Greataxe/i.test(a.name));
      out.axe = ax && [ax.mod, ax.rage];
      bar.rage = false;
      out.axe0 = E.attacks(S, bar).find(a => /Greataxe/i.test(a.name)).mod;
      // воин: Второе дыхание
      const ft = mk(H('fighter', 3));
      const sw = E.calc(S, ft).res.find(r => r.id === 'wind');
      out.wind = sw && [sw.max, sw.short, sw.long];
      // монах 5: очки фокуса, кость боевых искусств, скорость
      const mo = mk(H('monk', 5));
      const Cm = E.calc(S, mo);
      out.monk = [Cm.res.find(r => r.id === 'focus').max, Cm.cn.dieMA, Cm.speed];
      out.punch = E.attacks(S, mo)[0].base;
      // плут 5: Скрытая атака в строке атаки (Фехтование)
      const ro = mk(H('rogue', 5), { equip: [{ ...eq('rapier'), equipped: true }] });
      out.sneak = E.attacks(S, ro).find(a => /Rapier/i.test(a.name)).sneak;
      // дварф: хиты (+1 за уровень)
      const base = mk(H('fighter', 4), { species: 'human' });
      const dw = mk(H('fighter', 4), { species: 'dwarf' });
      out.dwarfHp = E.calc(S, dw).hp - E.calc(S, base).hp;
      // Защита и Стрельба
      const arm = { ...eq('leather-armor'), equipped: true },
        lb = { ...eq('longbow'), equipped: true };
      const f1 = mk(H('fighter', 4), { equip: [arm, lb], feats: [] });
      const f2 = mk(H('fighter', 4), { equip: [arm, lb], feats: [{ id: 'defense' }, { id: 'archery' }] });
      out.defense = E.calc(S, f2).ac - E.calc(S, f1).ac;
      const hb = d => E.attacks(S, d).find(a => /Longbow/i.test(a.name)).hit;
      out.archery = hb(f2) - hb(f1);
      // Дикий атакующий
      out.savage = E.attacks(
        S,
        mk(H('fighter', 1), { equip: [{ ...eq('longsword'), equipped: true }], feats: [{ id: 'savage-attacker' }] })
      ).find(a => /Longsword/i.test(a.name)).savage;
      // магические предметы: Кольцо защиты (настройка), Доспех +1 (по имени)
      const rp = (L.magic || []).find(m => m.id === 'ring-of-protection');
      const ring = { id: rp.id, name: rp.name, magic: true, rarity: rp.rarity, attune: true, cat: rp.cat, equipped: true };
      const m0 = mk(H('fighter', 4), { equip: [arm, { ...ring }] });
      const m1 = mk(H('fighter', 4), { equip: [arm, { ...ring, attuned: true }] });
      const c0 = E.calc(S, m0),
        c1 = E.calc(S, m1);
      out.ring = [c1.ac - c0.ac, c1.svb, c0.svb, c0.mg.need.length];
      const pl = mk(H('fighter', 4), { equip: [{ ...eq('chain-mail'), name: 'Chain Mail +1', equipped: true }] });
      const pl0 = mk(H('fighter', 4), { equip: [{ ...eq('chain-mail'), equipped: true }] });
      out.plusArmor = E.calc(S, pl).ac - E.calc(S, pl0).ac;
      const w1 = mk(H('fighter', 4), { equip: [{ ...eq('longsword'), name: 'Longsword +2', equipped: true }] });
      const w0 = mk(H('fighter', 4), { equip: [{ ...eq('longsword'), equipped: true }] });
      const aw = E.attacks(S, w1).find(a => /Longsword/i.test(a.name)),
        aw0 = E.attacks(S, w0).find(a => /Longsword/i.test(a.name));
      out.plusWeapon = [aw.hit - aw0.hit, aw.mod - aw0.mod];
      // настройка: больше трех
      const four = mk(H('fighter', 4), {
        equip: ['a', 'b', 'c', 'd'].map(n => ({ ...ring, name: 'Ring ' + n, id: 'x' + n, attuned: true })),
      });
      out.attn = [E.calc(S, four).mg.attuned, E.calc(S, four).mg.over];
      // владение доспехом
      const X = VTT.DndX;
      out.untrained = [
        X.untrained(eq('plate-armor'), E.calc(S, mk(H('wizard', 1))).profs),
        X.untrained(eq('plate-armor'), E.calc(S, mk(H('fighter', 1))).profs),
      ];
      // Умелый: владение навыком
      const sk = mk(H('fighter', 4), { feats: [{ id: 'skilled' }], skilledSkills: ['arcana', 'history', 'nature'] });
      const sk0 = mk(H('fighter', 4), { feats: [{ id: 'skilled' }] });
      const sv = d => E.calc(S, d).skills.find(s => s.id === 'arcana').v;
      out.skilled = sv(sk) - sv(sk0);
      return out;
    });
    console.log(w, JSON.stringify(R));
    ok(
      `[${w}] варвар 5: Ярость 3 раза/день (таблица), короткий отдых возвращает одно, долгий все`,
      R.rage && R.rage[0] === 3 && R.rage[1] === 'one' && R.rage[2] === 'all',
      JSON.stringify(R.rage)
    );
    ok(
      `[${w}] короткий отдых: 3 → 2 потрачено, долгий: 0 и Ярость кончилась`,
      R.afterShort === 2 && R.afterLong[0] === 0 && R.afterLong[1] === false,
      JSON.stringify([R.afterShort, R.afterLong])
    );
    ok(
      `[${w}] урон Ярости из таблицы класса (+2 на 5 уровне) в строке атаки топором`,
      R.rageDmg === 2 && R.axe && R.axe[0] - R.axe0 === 2 && R.axe[1] === true,
      JSON.stringify([R.rageDmg, R.axe, R.axe0])
    );
    ok(
      `[${w}] воин 3: Второе дыхание 2 раза, короткий отдых — одно`,
      R.wind && R.wind[0] === 2 && R.wind[1] === 'one' && R.wind[2] === 'all',
      JSON.stringify(R.wind)
    );
    ok(
      `[${w}] монах 5: очки фокуса 5, кость боевых искусств d8, бег`,
      R.monk && R.monk[0] === 5 && R.monk[1] === 8 && R.punch === '1d8',
      JSON.stringify([R.monk, R.punch])
    );
    ok(`[${w}] плут 5: Скрытая атака 3d6 у рапиры`, R.sneak === '3d6', R.sneak);
    ok(`[${w}] дварф 4: Стойкость дварфа +4 хита`, R.dwarfHp === 4, String(R.dwarfHp));
    ok(
      `[${w}] Защита: +1 КД в доспехе; Стрельба: +2 к дальним атакам`,
      R.defense === 1 && R.archery === 2,
      JSON.stringify([R.defense, R.archery])
    );
    ok(`[${w}] Дикий атакующий отмечен в строке атаки`, R.savage === true);
    ok(
      `[${w}] Кольцо защиты: без настройки не действует, с настройкой +1 КД и +1 к спасброскам`,
      R.ring[0] === 1 && R.ring[1] === 1 && R.ring[2] === 0 && R.ring[3] === 1,
      JSON.stringify(R.ring)
    );
    ok(
      `[${w}] «Chain Mail +1»: +1 КД; «Longsword +2»: +2 к атаке и урону`,
      R.plusArmor === 1 && R.plusWeapon[0] === 2 && R.plusWeapon[1] === 2,
      JSON.stringify([R.plusArmor, R.plusWeapon])
    );
    ok(`[${w}] настроено 4 предмета — предел 3 превышен`, R.attn[0] === 4 && R.attn[1] === true, JSON.stringify(R.attn));
    ok(
      `[${w}] волшебник в латах: нет владения (тяжелый доспех); воин — есть`,
      R.untrained[0] === 'heavy-armor' && R.untrained[1] === '',
      JSON.stringify(R.untrained)
    );
    ok(`[${w}] «Умелый»: выбранные навыки дают владение`, R.skilled > 0, String(R.skilled));
    // лист: блок «Ресурсы класса», Ярость, короткий и долгий отдых, предупреждение о доспехе, снятие прежнего доспеха
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="dnd2024"]');
    await W(2200);
    await p.evaluate(async () => {
      const S = VTT.state.sys,
        d = VTT.state.char.data,
        L = S.lib,
        eq = id => JSON.parse(JSON.stringify(L.equipment.find(e => e.id === id)));
      delete VTT.state.char.wiz;
      d.hist = Array.from({ length: 5 }, () => ({ cls: 'barbarian', hp: 7 }));
      d.base = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 };
      d.species = 'dwarf';
      d.bg = 'soldier';
      d.equip = [
        { ...eq('chain-mail'), equipped: true },
        { ...eq('plate-armor'), equipped: false },
        { ...eq('greataxe'), equipped: true },
      ];
      d.cls0 = 1;
      await api.charSave(VTT.state.char);
    });
    await p.click('[data-tab="sheet"]');
    await W(1500);
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of tabs) {
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(250);
      if (await p.$('.d-cres')) break;
    }
    ok(`[${w}] на листе блок «Ресурсы класса» с Яростью`, !!(await p.$('.d-cres [data-dres="rage|1"]')));
    await p.click('[data-drage="1"]');
    await W(400);
    const st1 = await p.evaluate(() => [VTT.state.char.data.rage, VTT.state.char.data.cres.rage]);
    ok(`[${w}] «Войти в Ярость»: Ярость идет, одно использование потрачено`, st1[0] === true && st1[1] === 1, JSON.stringify(st1));
    await p.click('[data-dres="rage|1"]');
    await W(300);
    ok(`[${w}] кнопка «−»: потрачено 2`, (await p.evaluate(() => VTT.state.char.data.cres.rage)) === 2);
    await p.click('[data-drest="short"]').catch(async () => {
      await p.evaluate(() => document.querySelector('[data-drest="short"]').click());
    });
    await W(400);
    ok(
      `[${w}] короткий отдых: возвращено одно использование (осталось потрачено 1)`,
      (await p.evaluate(() => VTT.state.char.data.cres.rage)) === 1
    );
    ok(
      `[${w}] предупреждение: нет владения тяжелым доспехом у варвара в кольчуге`,
      /нет владения/i.test(await p.evaluate(() => document.body.innerText))
    );
    // надеваем латы: кольчуга снимается
    const idx = await p.evaluate(() => VTT.state.char.data.equip.findIndex(e => e.id === 'plate-armor'));
    for (const t of tabs) {
      if (await p.$(`[data-geon="${idx}"]`)) break;
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(250);
    }
    await p.evaluate(i => {
      const el = document.querySelector(`[data-geon="${i}"]`);
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, idx);
    await W(500);
    const worn = await p.evaluate(() => VTT.state.char.data.equip.filter(e => e.ac && e.equipped !== false).map(e => e.id));
    ok(`[${w}] надел латы — прежняя кольчуга снята`, worn.join() === 'plate-armor', worn.join());
    await p.evaluate(() => document.querySelector('[data-drest="long"]').click());
    await W(400);
    ok(
      `[${w}] долгий отдых: все использования и Ярость сброшены`,
      await p.evaluate(() => !VTT.state.char.data.rage && !(VTT.state.char.data.cres || {}).rage)
    );
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`dnd2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
