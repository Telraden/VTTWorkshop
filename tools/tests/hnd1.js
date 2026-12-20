// GURPS и АвПП: занятые руки (gurps-hands.js): двуручное, щит, баклер, лук, СЛ 1,5× и 2×, дополнительные руки; значок в блоке «Снаряжение».
// Запуск (нужен сервер на 8765): node tools/tests/hnd1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const run = (equip, st = 10, traits = []) =>
    p.evaluate(
      async ([equip, st, traits]) => {
        const S = await VTT.Sys.get('gurps4');
        await VTT.GURPS4.lib(S);
        const data = { total: 150, tl: 3, attrs: { st: st - 10 }, traits, skills: [], spells: [], equip, conds: [] };
        const h = G$h().handsOf(data, S);
        return { total: h.total, arms: h.arms, over: h.over, names: h.used.map(u => u.name + ':' + u.n + (u.note ? ' ' + u.note : '')) };
        function G$h() {
          return window.__reg.G$.Hands;
        }
      },
      [equip, st, traits]
    );
  await p.evaluate(async () => (window.__reg = await import('./reg.js')));
  const sword = {
    id: 'a',
    name: 'Broadsword',
    qty: 1,
    equipped: true,
    weapons: [{ usage: 'Swung', strength: '12', damage: 'sw+1 cut', defaults: [{ type: 'skill', name: 'Broadsword' }] }],
  };
  const great = {
    id: 'b',
    name: 'Greatsword',
    qty: 1,
    equipped: true,
    weapons: [{ usage: 'Swung', strength: '12†', damage: 'sw+3 cut', defaults: [{ type: 'skill', name: 'Two-Handed Sword' }] }],
  };
  const shield = { id: 'c', name: 'Medium Shield', qty: 1, equipped: true, db: 2 };
  const buckler = { id: 'd', name: 'Buckler', qty: 1, equipped: true, db: 1 };
  const bow = {
    id: 'e',
    name: 'Longbow',
    qty: 1,
    equipped: true,
    weapons: [{ usage: 'Shoot', strength: '11†', damage: 'thr+2 imp', defaults: [{ type: 'skill', name: 'Bow' }] }],
  };
  let r = await run([sword, shield]);
  ok('меч и щит: 2 руки из 2', r.total === 2 && !r.over, JSON.stringify(r));
  r = await run([great, shield]);
  ok('двуручный меч и щит: 3 руки — не хватает', r.total === 3 && r.over, JSON.stringify(r));
  r = await run([great]);
  ok('двуручный меч: 2 руки', r.total === 2 && !r.over);
  r = await run([great, shield], 18);
  ok(
    'СЛ 18 = 1,5 × 12: двуручный в одной руке (после атаки не готов), со щитом 2',
    r.total === 2 && !r.over && /не готово/.test(r.names.join()),
    JSON.stringify(r)
  );
  r = await run([great, shield], 24);
  ok('СЛ 24 = 2 × 12: одной рукой без штрафа', r.total === 2 && /вдвое/.test(r.names.join()), JSON.stringify(r));
  r = await run([bow, buckler]);
  ok('лук (две руки) и баклер: не хватает', r.total === 3 && r.over, JSON.stringify(r));
  r = await run([sword, sword, shield]);
  ok('два меча и щит: 3 руки — не хватает', r.over, JSON.stringify(r));
  r = await run([great, shield], 10, [{ id: 'x', name: 'Дополнительные руки 1', en: 'Extra Arms', levels: 1, tags: ['Advantage'] }]);
  ok('Дополнительные руки 1: рук 3, двуручное и щит помещаются', r.arms === 3 && !r.over, JSON.stringify(r));
  // надетое на кисти и тело рук не занимает (замечание автора 19.12.2026: «Пулезащитные перчатки» считались щитом по «щит» внутри слова)
  const gloves = { id: 'g', name: 'Пулезащитные перчатки', qty: 1, equipped: true };
  const helm = { id: 'h', name: 'Защитный шлем', qty: 1, equipped: true, tags: ['Headgear'], dr: [{ loc: 'skull', v: 4 }] };
  const gaunt = {
    id: 'i',
    name: 'Gauntlets',
    qty: 1,
    equipped: true,
    tags: ['Gloves'],
    dr: [{ loc: 'hands', v: 4 }],
    weapons: [{ usage: 'Punch', strength: '', damage: 'thr cr', defaults: [{ type: 'dx' }] }],
  };
  const rifle = {
    id: 'j',
    name: 'Автомат 7.62мм',
    qty: 1,
    equipped: true,
    weapons: [{ usage: 'Shoot', strength: '10†', damage: '7d pi', defaults: [{ type: 'skill', name: 'Guns' }] }],
  };
  r = await run([rifle, gloves, helm, gaunt]);
  ok('автомат, перчатки, шлем, латные рукавицы: 2 руки из 2', r.total === 2 && !r.over && r.names.length === 1, JSON.stringify(r));
  r = await run([sword, { id: 'k', name: 'Малый щит', qty: 1, equipped: true }]);
  ok('«Малый щит» без DB по названию — щит', r.total === 2, JSON.stringify(r));
  // значок в листе
  await p.evaluate(
    async ([g, s]) => {
      const S = await VTT.Sys.get('gurps4');
      const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [g, s], conds: [] };
      // лист с вкладками («Старый» вид): значок рук в строке снаряжения; «Новый» вид по умолчанию — на «Инвентаре»
      const c = { id: 'hnd-c', name: 'Руки', system: 'gurps4', view: 'tabs', data: d };
      await api.charSave(c);
      VTT.state.char = c;
      VTT.state.charId = c.id;
      VTT.state.sys = S;
      VTT.state.view = 'char';
      VTT.state.tab = 'sheet';
    },
    [great, shield]
  );
  await p.evaluate(() => VTT.go('char'));
  await W(1500);
  let chip = '';
  const tabs = await p.$$eval('.stabs [data-ptab]', x => x.map(y => y.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    chip = await p.evaluate(() => {
      const e = document.querySelector('[data-hands]');
      return e ? e.dataset.hands + '|' + e.textContent.trim().slice(0, 80) : '';
    });
    if (chip) break;
  }
  ok('в листе значок «Рук не хватает»', /over\|Рук не хватает/.test(chip), chip);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`hnd1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
