// Одна активная обойма в «Инвентаре» и в бою (замечание автора 26.12.2026: «если я где-то обойму снял или поменял, это в
// обоих местах должно отражаться»; Ammo.load, Ammo.unload, слот «Боеприпасы»). Поставить, сменить, вынуть, убрать в сумку
// в «Инвентаре» — видно в «Бою», и наоборот; стол ведущего — туда и обратно. GURPS и АвПП, 1440 и 390.
// Запуск (сервер на 8765): node tools/tests/magn2.js
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const run = async (w, h, sys) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }),
      p = await ctx.newPage(),
      T = `${w} ${sys}:`,
      W = ms => p.waitForTimeout(ms);
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    await p.evaluate(async sys => {
      const S = await Sys.get(sys),
        d = GURPS4.blank(S),
        clip = (id, cur, inside = '') => ({
          id,
          name: 'Обойма ' + id,
          qty: 1,
          weight: '1 lb',
          equipped: true,
          inside,
          mag: { cap: 21, cur, wpn: 'gun' },
        }),
        pat = (id, inside, qty) => ({ id, name: 'Патроны 7.62mm', tags: ['Ammo'], qty, weight: '0.06 lb', equipped: true, inside });
      d.origin = { race: 'человек' };
      d.equip = [
        { id: 'bx', name: 'Разгрузка', box: true, qty: 1, weight: '1 lb', equipped: true },
        clip('c1', 15),
        pat('p1', 'c1', 15),
        clip('c2', 21, 'bx'),
        pat('p2', 'c2', 21),
        clip('c3', 9, 'bx'),
        pat('p3', 'c3', 9),
        {
          id: 'gun',
          name: 'Автомат 7.62мм',
          qty: 1,
          weight: '9 lb',
          equipped: true,
          worn: true,
          loaded: 'c1',
          weapons: [{ ranged: true, damage: '7d pi', range: '1000/4200', shots: '21(3)', rate_of_fire: '10', defaults: [{ type: 'dx' }] }],
        },
      ];
      const c = { id: 'magn', system: sys, name: 'Проба', view: 'witcher', data: d, fields: {} };
      for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
      await api.charSave(c);
    }, sys);
    const openChar = async () => {
        await p.click('#goHome');
        await W(500);
        await p.click('[data-open="magn"]');
        await p.waitForSelector('.wv-nav');
        await W(600);
      },
      tab = async re => {
        const id = await p.$$eval(
          '.wv-nav .wv-tab',
          (B, re) => (B.find(x => new RegExp(re, 'i').test(x.textContent)) || {}).dataset?.ptab,
          re
        );
        await p.click(`.wv-nav .wv-tab[data-ptab="${id}"]`);
        await W(500);
      },
      inv = () => tab('Инвентарь'),
      fight = () => tab('^\\s*Бой'),
      slot = async (n, v) => {
        await inv();
        const s = await p.evaluate(() => (document.querySelector('[data-wvslot="ammo"] .wv-cell .wv-q') || {}).textContent || '');
        ok(`${T} ${n} → слот «Боеприпасы»: ${v || 'пусто'}`, s === v, s);
      },
      atk = async (n, v) => {
        await fight();
        const s = await p.evaluate(() => (document.querySelector('.g-ammo .am-c') || {}).textContent || '');
        ok(`${T} ${n} → «Бой»: ${v}`, s.trim() === v, s);
      },
      data = () =>
        p.evaluate(() => {
          const E = VTT.state.char.data.equip,
            f = i => E.find(x => x.id === i);
          return { ld: f('gun').loaded || '', c1: f('c1').inside || '', c2: f('c2').inside || '', c3: f('c3').inside || '' };
        }),
      pop = async (attr, id) => {
        await inv();
        await p.click('[data-wvslot="ammo"] [data-wvopen]');
        await W(300);
        const i = await p.evaluate(id => VTT.state.char.data.equip.findIndex(x => x.id === id), id);
        await p.click(`[data-wvslot="ammo"] .wv-pop [${attr}="${attr === 'data-wvunl' ? '' : 'ammo|'}${i}"]`);
        await W(500);
      };
    await openChar();
    await slot('начало', '15');
    await atk('начало', '15/21');
    await inv();
    await p.click('[data-wvslot="ammo"] [data-wvopen]');
    await W(300);
    const L = await p.$$eval('[data-wvslot="ammo"] .wv-pop [role="menuitem"] span', A => A.map(x => x.textContent));
    ok(
      `${T} окно слота: вынуть, убрать, зарядить две`,
      L.length === 4 && /^Вынуть/.test(L[0]) && /^Зарядить: Обойма c2 — 21\/21/.test(L[2]),
      JSON.stringify(L)
    );
    await p.screenshot({ path: path.join(SHOTS, `magn2-${w}-${sys}.png`) });
    await p.keyboard.press('Escape');
    await W(200);
    if (await p.$('.wv-pop [data-wvclose]')) await p.click('.wv-pop [data-wvclose]');
    await pop('data-wvon', 'c2');
    await atk('в «Инвентаре» поставлена c2', '21/21');
    await p.selectOption('.g-ammo [data-am-sel]', 'c3');
    await p.click('.g-ammo [data-am^="load"]');
    await W(400);
    await slot('в «Бою» сменили на c3', '9');
    let d = await data();
    ok(`${T} c3 при себе, прежняя c2 в разгрузке`, d.ld === 'c3' && !d.c3 && d.c2 === 'bx', JSON.stringify(d));
    await fight();
    await p.click('.g-ammo [data-am^="unload"]');
    await W(400);
    await slot('в «Бою» вынули', '');
    await pop('data-wvon', 'c1');
    await atk('в «Инвентаре» поставлена c1', '15/21');
    await pop('data-wvunl', 'c1');
    await atk('в «Инвентаре» вынули', 'не заряжено');
    await pop('data-wvon', 'c1');
    await pop('data-wvoff', 'c1');
    await atk('в «Инвентаре» убрали в сумку', 'не заряжено');
    await pop('data-wvon', 'c2');
    // карточка оружия: какой магазин стоит, вынуть и сменить; у обоймы — в каком она оружии
    await inv();
    const card = async id => {
        if (await p.$('.wv-card')) await p.click('.wv-card .wv-cx');
        const f = await p.$('.wv-inv [data-wvfold="eq"][aria-expanded="false"]');
        if (f) await f.click();
        await W(300);
        const i = await p.evaluate(id => VTT.state.char.data.equip.findIndex(x => x.id === id), id);
        await p.click(`.wv-inv [data-wvi="${i}"]`);
        await W(400);
      },
      mag = () => p.innerText('.wv-card .wv-mag');
    await card('gun');
    ok(`${T} карточка оружия: в нем c2, 21/21`, /Обойма c2\s*21\/21/.test(await p.innerText('.wv-card .wv-mag .wv-insb')), await mag());
    const geo = await p.evaluate(() => {
      const r = document.querySelector('.wv-card').getBoundingClientRect();
      return [...document.querySelectorAll('.wv-card .wv-mag *')]
        .map(x => x.getBoundingClientRect())
        .filter(x => x.width)
        .every(a => a.left >= r.left + 4 && a.right <= r.right - 4);
    });
    ok(`${T} ничего не выходит за карточку`, geo);
    await p.locator('.wv-card .wv-mag').scrollIntoViewIfNeeded();
    await p.locator('.wv-card').screenshot({ path: path.join(SHOTS, `magn2-card-${w}-${sys}.png`) });
    await p.click('.wv-card [data-wvunl]');
    await W(400);
    ok(`${T} вынули в карточке: не заряжено`, /не заряжено/.test(await mag()), await mag());
    await p.selectOption('.wv-card [data-wvmag]', {
      label: await p.$$eval('.wv-card [data-wvmag] option', O => O.map(o => o.label).find(t => /Обойма c2 — 21\/21/.test(t))),
    });
    await W(400);
    ok(`${T} зарядили в карточке`, /Обойма c2\s*21\/21/.test(await p.innerText('.wv-card .wv-mag .wv-insb')));
    await card('c2');
    ok(`${T} карточка обоймы: стоит в автомате`, /Стоит в оружии\s*Автомат/i.test(await p.innerText('.wv-card')));
    await p.click('.wv-card .wv-cx');
    // уйти на другой экран и вернуться: записано то же
    await W(500);
    await openChar();
    await slot('после выхода и возврата', '21');
    await atk('после выхода и возврата', '21/21');
    // стол: смена магазина у стола видна на листе (та же функция, что у кнопки «Сменить магазин»)
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js'),
        { makeAmmo } = await import('./attack-ammo.js'),
        c = await api.charLoad('magn');
      TS.chars.magn = c;
      TS.sc = TS.sc || { tokens: [], combat: {} };
      const f = () => {};
      await makeAmmo({ gurpsTok: () => true, panel: f, save: f, draw: f }).swapMag({ charId: 'magn', name: 'Проба' }, 'gun');
    });
    await openChar();
    d = await data();
    await slot('на столе сменили магазин', d.ld === 'c1' ? '15' : '9');
    await atk('на столе сменили магазин', d.ld === 'c1' ? '15/21' : '9/21');
    ok(`${T} на столе стоит уже не c2`, d.ld === 'c1' || d.ld === 'c3', JSON.stringify(d));
    await ctx.close();
  };
  await Promise.all([run(1440, 1000, 'gurps4'), run(1440, 1000, 'avpp'), run(390, 844, 'gurps4'), run(390, 844, 'avpp')]);
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`magn2: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})().catch(e => (console.log('СБОЙ', e.message), process.exit(1)));
