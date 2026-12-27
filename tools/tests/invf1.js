// Вид «Инвентарь»: то, чего не проверяют wv1, wv2, use2 (проверка автора 15.12.2026 «в особенности инвентарь»):
// граната — «Бросить», яд — «Нанести», зелье — «Применить» в карточке; прочность поврежденной вещи в карточке;
// колчан — что внутри; числа оружия в карточке (урон, навык); СП части тела подробно (что дает, против видов урона);
// огнестрел GURPS — выстрелы; «Переименовать» сумку; веса у вкладок полки и нагрузка. АвПП и GURPS, 1440 и 390.
// Снимки — notes/inv-check/f-*.png. Запуск (сервер на 8765): node tools/tests/invf1.js
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const W = ms => new Promise(r => setTimeout(r, ms));
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(async () => {
    for (const sys of ['avpp', 'gurps4']) {
      const S = await Sys.get(sys),
        L = (await GURPS4.lib(S)).equipment,
        d = GURPS4.blank(S),
        c = {
          id: 'invf-' + sys,
          system: sys,
          name: 'Проба ' + sys,
          view: 'witcher',
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      d.origin = { race: 'человек' };
      const add = (n, o = {}) => {
        const raw = L.find(x => x.name === n);
        if (!raw) throw new Error('нет вещи ' + n);
        GURPS4.take(S, c, { raw, type: 'item' });
        const e = d.equip[d.equip.length - 1];
        e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7);
        Object.assign(e, o);
        return e;
      };
      if (sys === 'avpp') {
        add('Палаш', { worn: false });
        add('Гибельный кожаный доспех', { worn: false, hpLost: 3 });
        add('Гибельный кожаный доспех', { worn: true });
        // расходники и колчан — в рюкзаке (на поясе и в слоте «Боеприпасы» они в фигуре, а не в списке)
        const bag = add('Рюкзак', { box: true });
        add('Железная граната', { qty: 2, inside: bag.uid });
        add('Быстродействующий яд', { qty: 1, inside: bag.uid });
        add('Слабое лечебное зелье', { qty: 3, inside: bag.uid });
        const q = add('Колчан (на 100 стрел)', { box: true, inside: bag.uid });
        add('Стрелы, 20 шт', { inside: q.uid });
        add('Медная руда', { inside: bag.uid, qty: 4 });
      } else {
        add('Mail Hauberk', { worn: true });
        add('Mail Hauberk', { worn: false, hpLost: 2 });
        add('Assault Rifle, 5.56mm', { worn: false });
        const bag = add('Backpack, Frame', { box: true });
        add('Bandages', { qty: 2, inside: bag.uid });
        add('Torch', { inside: bag.uid });
      }
      await api.charSave(c);
    }
  });
  const open = async id => {
    await p.click('#goHome');
    await W(500);
    await p.click(`[data-open="${id}"]`);
    await W(1500);
  };
  // номер вещи, у которой есть ячейка в списке вещей (надетое на пояс и в фигуру — не в списке)
  const iOf = re =>
    p.evaluate(s => {
      const re = new RegExp(s, 'i'),
        L = VTT.state.char.data.equip;
      return (
        L.map((e, i) => i).filter(
          i => (re.test(L[i].ru || '') || re.test(L[i].name)) && document.querySelector(`.wv-inv [data-wvi="${i}"]`)
        )[0] ?? -1
      );
    }, re.source);
  const card = async re => {
    const i = await iOf(re);
    await p.evaluate(() => document.querySelector('.wv-cx') && document.querySelector('.wv-cx').click());
    await W(200);
    const sel = `.wv-inv [data-wvi="${i}"]`;
    if (!(await p.$(sel))) return 'нет в списке: ' + i;
    await p.click(sel);
    await W(500);
    if (!(await p.$('.wv-card'))) {
      await p.click(sel);
      await W(400);
    }
    return (await p.$('.wv-card')) ? p.$$eval('.wv-card', l => l.map(x => x.innerText).join(' | ')) : '';
  };
  for (const [w, h] of [
    [1440, 1000],
    [390, 844],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    // ---------- АвПП ----------
    await open('invf-avpp');
    let t = await card(/граната/);
    ok(`${w} АвПП: граната — в карточке «Бросить»`, /Бросить/.test(t), t.slice(0, 200));
    if (w === 1440) await p.screenshot({ path: path.join(SHOTS, `f-${w}-avpp-grenade.png`) });
    t = await card(/яд/);
    ok(`${w} АвПП: яд — в карточке «Нанести»`, /Нанести/.test(t), t.slice(0, 200));
    t = await card(/зелье/);
    ok(`${w} АвПП: зелье — в карточке «Применить»`, /Применить/.test(t), t.slice(0, 200));
    t = await card(/Гибельный/);
    ok(`${w} АвПП: поврежденный доспех — строка «Прочность» с ЕЖ`, /Прочность[\s\S]{0,12}ЕЖ \d+\/\d+/.test(t), t.slice(0, 300));
    if (w === 1440) await p.screenshot({ path: path.join(SHOTS, `f-${w}-avpp-durability.png`) });
    t = await card(/Палаш/);
    if (w === 1440) await p.screenshot({ path: path.join(SHOTS, `f-${w}-avpp-sword.png`) });
    ok(`${w} АвПП: палаш — урон и СЛ в карточке`, /(sw|thr|\dd|\dк)[+-]?\d* (реж|дроб)/.test(t) && /СЛ \d+/.test(t), t.slice(0, 300));
    t = await card(/Колчан/);
    ok(`${w} АвПП: колчан — в карточке что внутри (стрелы)`, /Стрел/.test(t), t.slice(0, 300));
    if (w === 1440) await p.screenshot({ path: path.join(SHOTS, `f-${w}-avpp-quiver.png`) });
    await p.evaluate(() => document.querySelector('.wv-cx') && document.querySelector('.wv-cx').click());
    // веса у вкладок полки и нагрузка
    const rail = await p.$$eval('.wv-rtb', l => l.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(
      `${w} АвПП: у вкладок полки вес (Все, Надето, Инвентарь, Рюкзак, Не с собой)`,
      rail.length >= 4 && rail.every(x => /\d/.test(x)),
      JSON.stringify(rail)
    );
    ok(`${w} АвПП: нагрузка в строке сверху`, /нагрузка/.test(await p.$eval('.wv-page', x => x.innerText)));
    // СП торса подробно
    await p.click('[data-wvlimb="torso"]');
    await W(400);
    const dd = (await p.$('.wv-drd')) ? await p.$eval('.wv-drd', x => x.innerText) : '';
    ok(
      `${w} АвПП: СП торса подробно — в таблице «Что дает» Гибельный кожаный доспех`,
      /Что дает.*Гибельн/.test(dd.replace(/\s+/g, ' ')),
      dd
    );
    if (w === 1440) await p.locator('.wv-side').screenshot({ path: path.join(SHOTS, `f-${w}-avpp-dr.png`) });
    await p.click('[data-wvlimb="torso"]');
    // «Переименовать» сумку
    if (w === 1440) {
      const ren = await p.$('[data-wvren]');
      ok('АвПП: у сумки есть «Переименовать»', !!ren);
      if (ren) {
        await ren.click();
        await W(400);
        const inp = await p.$('.mdl:not([hidden]) input, dialog[open] input');
        if (inp) {
          await inp.fill('Котомка');
          await p.keyboard.press('Enter');
          await W(600);
        }
        ok('АвПП: сумка переименована — «Котомка» на полке', /Котомка/.test(await p.$eval('.wv-page', x => x.innerText)));
        await p.screenshot({ path: path.join(SHOTS, `f-${w}-avpp-rename.png`) });
      }
    }
    // ---------- GURPS ----------
    await open('invf-gurps4');
    t = await card(/Assault Rifle/);
    ok(
      `${w} GURPS: штурмовая винтовка — в карточке выстрелы и урон`,
      /Выстрел|выстрел|Shots|30/.test(t) && /\dd|\dк/.test(t),
      t.slice(0, 400)
    );
    if (w === 1440) await p.screenshot({ path: path.join(SHOTS, `f-${w}-gurps-rifle.png`) });
    t = await card(/Mail Hauberk/);
    ok(`${w} GURPS: поврежденная кольчуга — строка «Прочность»`, /Прочность[\s\S]{0,12}ЕЖ \d+\/\d+/.test(t), t.slice(0, 300));
    t = await card(/Bandages/);
    ok(`${w} GURPS: бинты — «Применить»`, /Применить/.test(t), t.slice(0, 200));
    await p.evaluate(() => document.querySelector('.wv-cx') && document.querySelector('.wv-cx').click());
    await p.click('[data-wvlimb="torso"]');
    await W(400);
    const dg = ((await p.$('.wv-drd')) ? await p.$eval('.wv-drd', x => x.innerText) : '').replace(/\s+/g, ' ');
    ok(
      `${w} GURPS: СП торса подробно — кольчуга и против видов урона (дробящий)`,
      /Что дает.*(Mail|Кольчу)/i.test(dg) && /против: дроб\./.test(dg),
      dg
    );
    if (w === 1440) await p.locator('.wv-side').screenshot({ path: path.join(SHOTS, `f-${w}-gurps-dr.png`) });
    if (w < 500) await p.screenshot({ path: path.join(SHOTS, `f-${w}-gurps.png`), fullPage: true });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`invf1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
