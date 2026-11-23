const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PE', e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const out = await p.evaluate(async () => {
    const r = {};
    {
      const S = await Sys.get('dnd2024'),
        d = DND.blank(S),
        L = S.lib;
      d.hist = [{ cls: 'fighter' }];
      d.species = 'human';
      d.bg = 'soldier';
      d.base = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
      d.bgAsi = { str: 2, con: 1 };
      d.skills = ['athletics', 'perception'];
      const eq = n => {
        const x = L.equipment.find(e => e.name === n);
        if (x) DND.take(S, { data: d }, { raw: x, type: 'item' });
      };
      ['Longsword', 'Chain Mail', 'Shield'].forEach(eq);
      d.equip.forEach(e => (e.equipped = true));
      const c = { id: 't-dnd', system: 'dnd2024', name: 'Проверка D&D', data: d, texts: [], facts: [] };
      r.dK = JSON.stringify(
        (k => ({ ac: k.ac, hp: k.hp, M: k.M, pb: k.pb, skills: k.skills.filter(s => s.prof).map(s => [s.id, s.v]) }))(DND.calc(S, d))
      );
      r.dnd = Foundry.dnd(S, c);
    }
    {
      const S = await Sys.get('pf2e'),
        d = PF2.blank(S),
        L = S.lib;
      d.cls = 'fighter';
      d.anc = 'human';
      d.her = (L.heritages.find(h => h.anc === 'human') || {}).id || '';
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
      const eq = n => {
        const x = L.equipment.find(e => e.name === n);
        if (x) PF2.take(S, { data: d }, { raw: x, type: 'item' });
      };
      ['Longsword', 'Chain Mail'].forEach(eq);
      d.equip.forEach(e => {
        e.equipped = true;
        e.worn = true;
      });
      const c = { id: 't-pf2', system: 'pf2e', name: 'Проверка PF2e', data: d, texts: [], facts: [] };
      const K = PF2.calc(S, d);
      r.pK = JSON.stringify({
        AC: K.AC.v,
        hp: K.hpMax,
        M: K.M,
        per: K.per.v,
        saves: Object.fromEntries(Object.entries(K.saves).map(([k, v]) => [k, v.v])),
        ath: (K.skills.find(s => s.id === 'athletics') || {}).v,
      });
      r.pf2 = Foundry.pf2(S, c);
    }
    return r;
  });
  console.log('D&D расчет приложения:', out.dK);
  console.log('PF2e расчет приложения:', out.pK);
  for (const k of ['dnd', 'pf2']) {
    const j = typeof out[k] === 'string' ? out[k] : JSON.stringify(out[k]);
    fs.writeFileSync(__dirname + '/fvx/' + k + '.json', j);
    console.log(k, j.length, j.slice(0, 300));
  }
  await b.close();
})();
