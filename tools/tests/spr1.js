// Требования заклинаний по GURPS Magic: поправки app/gurps-bs.js (SPELL_FIX) там, где библиотека GCS расходится с книгой.
// Проверяются GURPS и АвПП (общая библиотека). Запуск: node tools/tests/spr1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1400, height: 1000 } }),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const res = {};
    for (const sys of ['gurps4', 'avpp']) {
      const S = await Sys.get(sys),
        G = Sys.eng(S);
      await G.lib(S);
      const sp = n => S.lib.spells.find(x => x.name.trim() === n),
        js = n => JSON.stringify((sp(n) || {}).prereqs || null),
        mag = n => [...js(n).matchAll(/"qualifier":"magery"\},"level":\{"compare":"at_least","qualifier":(\d+)/g)].map(m => +m[1]),
        has = (n, q) => js(n).includes(`"qualifier":"${q}"`);
      res[sys] = {
        bless: mag('Bless'),
        curse: mag('Curse'),
        wither: mag('Wither Limb'),
        drain: [has('Drain Mana', 'suspend mana'), has('Drain Mana', 'suspend magic')],
        dup: [has('Duplicate', 'create object'), has('Duplicate', 'create earth')],
        retro: [has('Retrogression', 'mind-search'), has('Retrogression', 'mind-reading'), has('Retrogression', 'mind-sending')],
        // не тронуто: Possession — Magery 1 и Control Person или Beast Possession (M49)
        poss: [mag('Possession'), has('Possession', 'control person'), has('Possession', 'beast possession')],
        // данные заклинаний по таблице и тексту GURPS Magic
        vh: ['Alter Terrain', 'Body of Stone', 'Weapon Self', 'Spit Acid'].map(n => sp(n).difficulty),
        col: [sp('Wraith').college, sp('Seek Magic').college, sp('Atmosphere Dome').college],
        res: ['Bravery', 'Choke', 'Decapitation'].map(n => sp(n).resist),
        time: ['Partial Petrification', 'Youth', 'Wraith'].map(n => sp(n).casting_time),
        maint: ['Water Jet', 'Steam Jet', 'Fireproof'].map(n => sp(n).maintenance_cost),
        dur: ['Awaken', 'Remove Curse', 'Terror', 'Lockmaster'].map(n => sp(n).duration),
        cls: sp('Control Air Elemental').spell_class,
        cnt: ['Burning Touch', 'Soul Jar', 'Lightning Armor', 'Pull'].map(n =>
          Math.max(...[...js(n).matchAll(/"at_least","qualifier":(\d+)/g)].map(m => +m[1]))
        ),
        forest: [has('Forest Warning', 'Sense Danger'), has('Forest Warning', 'sense danger')],
        poison: js('Neutralize Poison').includes('skill_prereq'),
        resto: js('Restoration').includes('"contains","qualifier":"restore"},"quantity":{"compare":"at_least","qualifier":2}'),
        plant: js('See Plant Health'),
        miss: (await import('./gurps-bs.js'))
          .spFixNames()
          .filter(n => !sp(n) && !((((S.lib.setting || {}).rules || {}).gurpsSpells || {}).drop || []).includes(n)), // АвПП убирает заклинания вне мира WoW
      };
    }
    return res;
  });
  for (const sys of ['gurps4', 'avpp']) {
    const x = r[sys];
    eq(`${sys}: Bless — Magery 2 (M129)`, x.bless, [2, 2]);
    eq(`${sys}: Curse — Magery 2 (M129)`, x.curse, [2, 2]);
    eq(`${sys}: Wither Limb — Magery 2 (M40)`, x.wither, [2, 2]);
    eq(`${sys}: Drain Mana — Suspend Mana, а не Suspend Magic (M127)`, x.drain, [true, false]);
    eq(`${sys}: Duplicate — Create Object, а не Create Earth (M98)`, x.dup, [true, false]);
    eq(`${sys}: Retrogression — Mind-Search и Mind-Sending (M47)`, x.retro, [true, false, true]);
    eq(`${sys}: Possession без изменений`, x.poss, [[1, 1], true, true]);
    eq(`${sys}: сложность VH по таблице Magic`, x.vh, ['iq/vh', 'iq/vh', 'iq/vh', 'iq/vh']);
    eq(`${sys}: вторая школа (M160, M102, M169)`, x.col, [
      ['Enchantment', 'Necromancy'],
      ['Knowledge', 'Meta'],
      ['Protection & Warning', 'Air'],
    ]);
    eq(`${sys}: сопротивление Bravery, Choke, Decapitation`, x.res, ['Will-1', 'HT', 'HT+2']);
    eq(`${sys}: время сотворения`, x.time, ['3 sec', '1 sec', 'Varies']);
    eq(`${sys}: струи и Fireproof не поддерживаются`, x.maint, ['-', '-', '-']);
    eq(`${sys}: длительность`, x.dur, ['Instant', 'Instant', 'Instant', 'Permanent']);
    eq(`${sys}: Control Air Elemental — особое (M28)`, x.cls, 'Special');
    eq(`${sys}: число заклинаний школы (M76, M154, M198, M146)`, x.cnt, [6, 6, 6, 4]);
    eq(`${sys}: Forest Warning — заклинание Sense Danger (M162)`, x.forest, [false, true]);
    eq(`${sys}: Neutralize Poison без навыка Poisons (M92)`, x.poison, false);
    eq(`${sys}: Restoration — любые два заклинания восстановления (M93)`, x.resto, true);
    eq(`${sys}: все заклинания из SPELL_FIX есть в библиотеке`, x.miss, []);
    eq(`${sys}: See Plant Health без требований (Plant Spells)`, x.plant, '{"type":"prereq_list","all":true,"prereqs":[]}');
  }
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : JSON.stringify(x.got) + ' ≠ ' + JSON.stringify(x.want));
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`spr1: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
