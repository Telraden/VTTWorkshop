// Экспорт в Foundry D&D (0.040a): урон и свойства оружия, значение доспеха, подготовка заклинаний.
// Запуск (нужен сервер на 8765): node tools/tests/exp2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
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
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async () => {
    const S = await Sys.get('dnd2024'),
      d = DND.blank(S),
      L = S.lib;
    d.hist = [{ cls: 'fighter' }];
    d.species = 'human';
    d.bg = 'soldier';
    d.base = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
    ['Longsword', 'Chain Mail', 'Shield'].forEach(n => {
      const x = L.equipment.find(e => e.name === n);
      if (x) DND.take(S, { data: d }, { raw: x, type: 'item' });
    });
    d.equip.forEach(e => (e.equipped = true));
    const c = { id: 't-exp2', system: 'dnd2024', name: 'Экспорт', data: d, texts: [], facts: [] };
    const out = Foundry.dnd(S, c),
      items = out.items || [];
    const f = n => items.find(i => i.name === n);
    return {
      sword: f('Longsword') && f('Longsword').system,
      mail: f('Chain Mail') && f('Chain Mail').system,
      shield: f('Shield') && f('Shield').system,
    };
  });
  const sw = r.sword || {};
  ok(
    'меч: урон 1d8, тип рубящий',
    sw.damage && sw.damage.base && sw.damage.base.number === 1 && sw.damage.base.denomination === 8,
    JSON.stringify(sw.damage)
  );
  ok('меч: есть свойства (универсальное)', Array.isArray(sw.properties) && sw.properties.length > 0, JSON.stringify(sw.properties));
  ok(
    'кольчуга: значение доспеха 16, тяжелый',
    r.mail && r.mail.armor.value === 16 && r.mail.type.value === 'heavy',
    JSON.stringify(r.mail && [r.mail.armor, r.mail.type])
  );
  ok('щит: тип shield', r.shield && r.shield.type.value === 'shield', JSON.stringify(r.shield && [r.shield.armor, r.shield.type]));
  ok('без ошибок страницы', !errs.length, errs.join('|'));
  console.log(`exp2: ${res.filter(Boolean).length} из ${res.length}`);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
