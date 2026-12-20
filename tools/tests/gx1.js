const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PE', e.message));
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const out = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      d = GURPS4.blank(S),
      L = S.lib,
      c = { id: 't-g', system: 'gurps4', name: 'Проверка GURPS', data: d, texts: [], facts: [] };
    Object.assign(d.attrs, { st: 2, dx: 2, iq: 1, ht: 1 });
    d.wealth = 'avg';
    const T = n => {
        const x = L.traits.find(e => e.name === n);
        if (x) GURPS4.take(S, c, { raw: x, type: 'trait' });
        return !!x;
      },
      Sk = (n, pts) => {
        const x = L.skills.find(e => e.name === n);
        if (x) {
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          d.skills[d.skills.length - 1].points = pts;
        }
        return !!x;
      },
      Sp = n => {
        const x = L.spells.find(e => e.name === n);
        if (x) GURPS4.take(S, c, { raw: x, type: 'spell' });
        return !!x;
      },
      It = n => {
        const x = L.equipment.find(e => e.name === n);
        if (x) GURPS4.take(S, c, { raw: x, type: 'item' });
        return !!x;
      };
    const ok = [
      T('Combat Reflexes'),
      T('High Pain Threshold'),
      T('Bad Temper'),
      T('Magery'),
      Sk('Broadsword', 8),
      Sk('Shield', 4),
      Sk('Stealth', 2),
      Sk('First Aid', 1),
      Sp('Ignite Fire'),
      Sp('Light'),
      It('Broadsword'),
      It('Medium Shield'),
      It('Mail Shirt'),
    ];
    const C = GURPS4.calc(d);
    const W = GURPS4.weapons(d, C);
    return {
      ok,
      calc: {
        st: C.st,
        dx: C.dx,
        iq: C.iq,
        ht: C.ht,
        hp: C.hp,
        fp: C.fp,
        will: C.will,
        per: C.per,
        bs: C.bs,
        move: C.move,
        dodge: C.dodge,
        bl: C.bl,
        thr: C.thr,
        sw: C.sw,
        pts: C.pts.spent,
        enc: C.enc,
      },
      skills: d.skills.map(s => [s.name, s.points, GURPS4.skillLevel(d, s, C).lvl]),
      spells: d.spells.map(s => [s.name, s.points, (GURPS4.skillLevel(d, s, C) || {}).lvl]),
      weapons: JSON.stringify(W).slice(0, 700),
      traits: d.traits.map(t => [t.name, GURPS4.traitCost(t)]),
      gcs: await GURPS4.toGCS(S, c),
    };
  });
  const g = typeof out.gcs === 'string' ? out.gcs : JSON.stringify(out.gcs);
  delete out.gcs;
  console.log(JSON.stringify(out));
  fs.mkdirSync(__dirname + '/fvx', { recursive: true });
  fs.writeFileSync(__dirname + '/fvx/gurps.gcs', g);
  console.log('gcs', g.length);
  await b.close();
})();
