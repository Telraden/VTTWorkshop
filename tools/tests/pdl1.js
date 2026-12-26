// Кукла D&D и PF2e (doll-d20.js) и комплекты снаряжения во всех системах (inv-sets.js); решение автора 26.12.2026 по Paper Doll.
// Запуск: сервер на 8765, node tools/tests/pdl1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 600)));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.setDefaultTimeout(5000);
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    const lib = async (s, ids) => {
      const L = await (await fetch(`systems/${s}/lib/equipment.json`)).json();
      return ids.map((id, i) => {
        const x = L.find(q => q.id === id);
        if (!x) throw new Error('нет вещи ' + id);
        return { ...JSON.parse(JSON.stringify(x)), uid: s[0] + i, qty: 1 };
      });
    };
    const own = (name, i) => ({ uid: 'w' + i, id: 'w' + i, name, qty: 1, wt: 1 });
    for (const [id, s, ids] of [
      ['d', 'dnd2024', ['longsword', 'shortsword', 'longbow', 'chain-mail', 'leather-armor', 'shield']],
      ['p', 'pf2e', ['longsword', 'shortsword', 'longbow', 'chain-mail', 'leather-armor', 'steel-shield']],
    ]) {
      const S = await api.sysGet(s),
        E = s === 'pf2e' ? VTT.PF2 : VTT.DND,
        d = E.blank(S),
        off = s === 'pf2e' ? 'worn' : 'equipped';
      const L = await lib(s, ids);
      L.push(...['Cloak of Protection', 'Boots of Speed', 'Ring of Warmth', 'Ring of Jumping', 'Rope'].map(own));
      L.forEach(e => (e[off] = false));
      (d.data || d).equip = L;
      await api.charSave({ id: s, name: 'Герой ' + id, system: s, data: d.data || d, texts: [], facts: [] });
    }
  });
  for (const s of ['dnd2024', 'pf2e']) {
    const fld = s === 'pf2e' ? 'worn' : 'equipped';
    await ev(async s => {
      await go('char', { charId: s, tab: 'sheet' });
      await Z(900);
      const t = [...document.querySelectorAll('[data-ptab]')].find(b => /снаряж|инвент/i.test(b.textContent));
      if (t && !document.querySelector('.dl20')) t.click();
      await Z(500);
      window.idx = nm => VTT.state.char.data.equip.findIndex(e => e.name === nm);
      window.it = nm => VTT.state.char.data.equip[idx(nm)];
    }, s);
    ok(s + ': кукла на листе, слоты пустые', await ev(() => document.querySelectorAll('.dl20 [data-dlslot]').length === 13 && !document.querySelector('.dl20 .wv-slot.on')), await ev(() => document.querySelectorAll('.dl20 .wv-slot.on').length)); // prettier-ignore
    // щелчок по слоту
    await p.click('[data-dlopen="rh"]');
    await p.waitForSelector('.dl20-pop');
    let r = await ev(() => [...document.querySelectorAll('.dl20-pop [role="menuitem"]')].map(x => x.textContent.trim()));
    ok(s + ': в правую руку — мечи, не лук и не щит', r.length === 2, r);
    await p.click('.dl20-pop [role="menuitem"]');
    await p.waitForTimeout(400);
    ok(s + ': меч надет', await ev(f => it('Longsword')[f] === true && it('Longsword').hand === 'r', fld));
    // перетаскивание строки на фигуру
    const drag = async (nm, to) => {
      const i = await ev(x => idx(x), nm);
      await ev(i => document.querySelector(`[data-invdrag="${i}"]`).scrollIntoView({ block: 'nearest' }), i);
      const A = await p.locator(`[data-invdrag="${i}"]`).first().boundingBox(),
        B = await p.locator(to).first().boundingBox();
      await p.mouse.move(A.x + 12, A.y + 10);
      await p.mouse.down();
      await p.mouse.move(A.x + 30, A.y + 14, { steps: 4 });
      await p.mouse.move(B.x + B.width / 2, B.y + B.height / 2, { steps: 5 });
      await p.mouse.up();
      await p.waitForTimeout(500);
    };
    await drag('Chain Mail', '.dl20 .wv-pic');
    ok(s + ': доспех перетащен на фигуру', await ev(f => it('Chain Mail')[f] === true, fld));
    const leather = await ev(() => VTT.state.char.data.equip.find(e => /^Leather/.test(e.name)).name);
    await drag(leather, '[data-dlslot="body"]');
    r = await ev(([f, l]) => [it('Chain Mail')[f], it(l)[f]], [fld, leather]);
    ok(s + ': другой доспех заменил прежний', r[0] === false && r[1] === true, r);
    await drag('Shortsword', '[data-dlslot="lh"]');
    await drag('Ring of Warmth', '.dl20 .wv-pic');
    await drag('Ring of Jumping', '.dl20 .wv-pic');
    await drag('Boots of Speed', '.dl20 .wv-pic');
    await drag('Cloak of Protection', '[data-dlslot="cloak"]');
    await drag('Rope', '.dl20 .wv-pic');
    r = await ev(() =>
      [...document.querySelectorAll('.dl20 .wv-slot.on')]
        .map(x => x.dataset.dlslot)
        .sort()
        .join()
    );
    ok(s + ': вторая рука, два кольца, сапоги и плащ — по местам', r === 'body,cloak,feet,lh,rh,ring1,ring2', r);
    await drag('Cloak of Protection', '[data-dlslot="feet"]');
    ok(s + ': плащ на ступни не лег', await ev(() => document.querySelector('[data-dlslot="cloak"]').classList.contains('on')));
    r = await ev(() => [...document.querySelectorAll('.dl20 .wv-cell img')].map(x => Math.round(x.getBoundingClientRect().width)));
    ok(s + ': картинки вещей внутри слотов', r.length === 7 && r.every(w => w > 10 && w < 60), r);
    if (SH) {
      await ev(() => document.querySelector('.dl20').scrollIntoView({ block: 'center' }));
      await p.screenshot({ path: `${SH}/pd-${s}.png` });
    }
    // комплекты
    await p.click('.dl20 [data-qol="invSets"]');
    await p.waitForSelector('.ivs-pop [data-ivsadd]');
    await p.click('[data-ivsadd]');
    await p.waitForTimeout(300);
    await p.keyboard.type('Бой');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    r = await ev(() => (VTT.state.char.data.sets || []).map(x => [x.n, x.on.length]));
    ok(s + ': комплект записан', r.length === 1 && /Бой/.test(r[0][0]) && r[0][1] === 7, r);
    await p.keyboard.press('Escape');
    // снять правым щелчком и вернуть комплектом
    await p.click('[data-dlopen="rh"]', { button: 'right' });
    await p.waitForTimeout(300);
    await p.click('[data-dlopen="body"]', { button: 'right' });
    await p.waitForTimeout(300);
    r = await ev(() => [...document.querySelectorAll('.dl20 .wv-slot.on')].length);
    ok(s + ': правый щелчок снимает', r === 5, r);
    await p.click('.dl20 [data-qol="invSets"]');
    await p.click('.ivs-pop [data-ivs]');
    await p.waitForTimeout(500);
    r = await ev(() =>
      [...document.querySelectorAll('.dl20 .wv-slot.on')]
        .map(x => x.dataset.dlslot)
        .sort()
        .join()
    );
    ok(s + ': комплект вернул все по местам', r === 'body,cloak,feet,lh,rh,ring1,ring2', r);
    r = await ev(async () => {
      const t = [...document.querySelectorAll('.ivs-pop [data-ivs]')].map(x => x.getAttribute('aria-pressed')).join();
      const c = await api.charLoad(VTT.state.char.id);
      return [t, c.data.sets.length, c.data.equip.filter(e => e.hand).length];
    });
    ok(s + ': текущий комплект отмечен, все записано', r[0] === 'true' && r[1] === 1 && r[2] === 2, r);
    await p.keyboard.press('Escape');
  }
  // GURPS и АвПП: комплект в «Инвентаре»
  for (const s of ['gurps4', 'avpp']) {
    const r = await ev(async s => {
      const S = await api.sysGet(s),
        d = VTT.GURPS4.blank(S),
        W = (id, name, x = {}) => ({ id, name, qty: 1, weapons: [{ reach: '1', damage: 'sw' }], equipped: true, worn: false, ...x });
      d.equip = [W('a', 'Топор', { worn: true, hand: 'r' }), W('b', 'Меч'), { id: 'h', name: 'Шлем', qty: 1, equipped: true, worn: true, dr: [{ loc: ['skull'], n: 2 }] }]; // prettier-ignore
      const c = { id: 't' + s, name: 'Герой', system: s, data: d, texts: [], facts: [] };
      await api.charSave(c);
      const m = (await window.__vttLazy.need('invSets')).InvSets,
        q = { id: 'x', n: 'Бой', on: m.now(c) };
      d.equip[0].worn = false;
      delete d.equip[0].hand;
      Object.assign(d.equip[1], { worn: true, hand: 'r' });
      Object.assign(d.equip[2], { worn: false, equipped: false });
      const z = m.wear(c, q);
      return { n: q.on.length, z, e: d.equip.map(e => [e.worn, e.hand || '', e.equipped]) };
    }, s);
    ok(s + ': комплект переодевает, рука и «с собой» возвращаются', r.n === 2 && r.z.on === 2 && r.z.off === 1 && JSON.stringify(r.e) === '[[true,"r",true],[false,"",true],[true,"",true]]', r); // prettier-ignore
  }
  await ev(async () => {
    const c = await api.charLoad('tavpp');
    (await import('./sys-ui.js')).sheetView(c, 'new');
    await api.charSave(c);
    await go('char', { charId: 'tavpp', tab: 'sheet' });
    await Z(1200);
    const t = [...document.querySelectorAll('[data-ptab]')].find(b => /инвент/i.test(b.textContent));
    if (t && !document.querySelector('.wv-hero')) t.click();
    await Z(500);
  });
  ok('кнопка «Комплекты» у фигуры «Инвентаря»', await ev(() => !!document.querySelector('.wv-art [data-qol="invSets"]')));
  if (SH) await p.screenshot({ path: SH + '/pd-avpp.png' });
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
