// GURPS и АвПП: руки (gurps-hands.js): что держишь — решает атака; двуручное, щит, баклер, лук, СЛ 1,5× и 2×, дополнительные руки;
// все оружие при себе остается в «Атаках», бросок атаки ставит оружие «в руках», парирование — надетым или тем, что в руках.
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
  // в руках — первое оружие списка (им атаковали)
  const run = (equip, st = 10, traits = []) =>
    p.evaluate(
      async ([equip, st, traits]) => {
        const S = await VTT.Sys.get('gurps4');
        await VTT.GURPS4.lib(S);
        const data = {
          total: 150,
          tl: 3,
          attrs: { st: st - 10 },
          traits,
          skills: [],
          spells: [],
          equip,
          inHand: (equip.find(e => (e.weapons || []).length) || {}).id,
          conds: [],
        };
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
  r = await run([sword, great, bow, shield]);
  ok('меч, двуручный меч, лук и щит надеты: считается то, чем атакуешь, — 2 из 2', r.total === 2 && !r.over, JSON.stringify(r));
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
  // лист: ненадетое оружие при себе не пропадает из «Атак», бросок ставит его «в руках»
  const hit = e => ({ ...e, weapons: e.weapons.map(w => ({ ...w, parry: /Shoot/.test(w.usage) ? '' : '0', defaults: [{ type: 'dx' }] })) });
  for (const sys of ['gurps4', 'avpp']) {
    await p.evaluate(
      async ([sys, E]) => {
        const S = await VTT.Sys.get(sys),
          d = { ...VTT.GURPS4.blank(S), equip: E };
        const c = { id: 'hnd-' + sys, name: 'Руки ' + sys, system: sys, view: 'witcher', data: d, fields: {} };
        for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
        await api.charSave(c);
        Object.assign(VTT.state, { char: c, charId: c.id, sys: S, view: 'char' });
        VTT.go('char');
      },
      [
        sys,
        [
          { ...hit(sword), worn: true },
          { ...hit(great), worn: false },
          { ...hit(bow), worn: false },
          { ...shield, worn: true },
          { ...great, id: 'z', name: 'Halberd', worn: false, inside: 'bx' },
          { id: 'bx', name: 'Мешок', box: true, qty: 1, equipped: true },
        ],
      ]
    );
    await W(1500);
    const tab = await p.$$eval('.wv-nav .wv-tab', B => B.find(x => /Инвентарь/.test(x.textContent)).dataset.ptab);
    await p.click(`.wv-nav .wv-tab[data-ptab="${tab}"]`);
    await W(500);
    const atk = () => p.$$eval('.wv-atk', A => A.map(x => x.innerText.replace(/\s+/g, ' ')));
    let a = await atk();
    ok(sys + ': в «Атаках» все оружие при себе, кроме лежащего в мешке', a.length === 3, a.join(' | '));
    ok(sys + ': до атаки в руках ничего не отмечено', !a.some(x => /в руках/.test(x)));
    const par = () =>
      p.evaluate(() => {
        const c = VTT.state.char.data;
        return VTT.GURPS4.weapons(c, VTT.GURPS4.calc(c)).map(w => `${w.item}:${w.parry == null || w.parry === '' ? 'нет' : 'да'}`);
      });
    ok(
      sys + ': не надетым мечом до атаки не парируют',
      /Broadsword:да Greatsword:нет/.test((await par()).join(' ')),
      (await par()).join(' ')
    );
    await p.locator('.wv-atk').nth(1).locator('.roll').first().click();
    await W(900);
    await p.keyboard.press('Escape');
    await W(300);
    a = await atk();
    const st = await p.evaluate(() => VTT.state.char.data.inHand);
    ok(
      sys + ': после броска двуручным мечом он «в руках»',
      st === 'b' && a.filter(x => /в руках/.test(x)).length === 1,
      st + ' ' + a.join(' | ')
    );
    ok(sys + ': ничего из «Атак» не пропало', a.length === 3);
    ok(
      sys + ': парирует надетое и то, что в руках, но не лук',
      /Broadsword:да Greatsword:да Longbow:нет/.test((await par()).join(' ')),
      (await par()).join(' ')
    );
    ok(sys + ': плашки «Руки заняты» нет', !(await p.$('.wv-hands, [data-hands]')));
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`hnd1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
