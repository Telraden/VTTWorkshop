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
  }
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : JSON.stringify(x.got) + ' ≠ ' + JSON.stringify(x.want));
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`spr1: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
