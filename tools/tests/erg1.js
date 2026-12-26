// erg1 — эргономика листов и карточек (просьба автора 26.12.2026):
//   390: броски «Магии» GURPS, АвПП и D&D, «Атак» D&D и «Ударов» PF2e на экране без прокрутки вбок, карандаш не закрывает
//        название и броски, отборы «Подбора заклинаний» по два в ряд;
//   1440: заклинания GURPS — значок слева от названия, броски одной строкой; число у выбранной плашки читается;
//        PF2e — дистанция и тип урона по-русски; окно правки открывается на первом поле, «×» зависимости в ее строке.
// Запуск: node tools/tests/serve.js, затем node tools/tests/erg1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let bad = 0;
const ok = (n, v, i = '') => {
  if (!v) bad++;
  console.log(v ? 'OK  ' : 'FAIL', n, v ? '' : JSON.stringify(i));
};
const T = ms => new Promise(r => setTimeout(r, ms));
async function run(b, w) {
  const p = await (await b.newContext({ viewport: { width: w, height: 860 }, hasTouch: w < 600, isMobile: w < 600 })).newPage();
  p.on('pageerror', e => ok('ошибка страницы', false, e.message));
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.home');
  await T(900);
  const ids = await p.evaluate(async () => {
    document.querySelector('#wnCard')?.remove();
    const z = ms => new Promise(r => setTimeout(r, ms)),
      out = {};
    for (const sys of ['dnd2024', 'pf2e', 'gurps4', 'avpp']) {
      for (let k = 0; k < 6 && !document.querySelector('[data-sysgo]'); k++) {
        await VTT.go('home');
        await z(500);
        document.querySelector('[data-pick="new"]')?.click();
        await z(400);
      }
      document.querySelector(`[data-sysgo="${sys}"]`).click();
      for (let i = 0; i < 80 && !(VTT.state.char && VTT.state.char.system === sys); i++) await z(100);
      const c = VTT.state.char,
        S = await Sys.get(sys),
        d = c.data;
      delete c.wiz;
      if (sys === 'dnd2024') {
        d.hist = Array.from({ length: 5 }, () => ({ cls: 'wizard' }));
        d.spells = ['fire-bolt', 'light', 'magic-missile', 'scorching-ray', 'fireball'];
      } else if (sys === 'pf2e') {
        d.cls = 'wizard';
        d.spells = S.lib.spells.filter(s => /^(Electric Arc|Telekinetic Projectile|Light)$/.test(s.name)).map(s => s.id);
      } else {
        const lib = await GURPS4.lib(S);
        d.phase = 'play';
        const take = (L, re, type) => L.filter(x => re.test(x.name)).forEach(raw => GURPS4.take(S, c, { raw, type }));
        take(lib.spells, /^(Fireball|Ignite Fire|Shape Fire|Major Healing|Light)$/, 'spell');
        take(lib.skills, /^Broadsword$/, 'skill');
        take(lib.equipment, /^(Broadsword|Палаш)$/, 'item');
        d.equip.forEach(e => (e.worn = true));
      }
      await window.api.charSave(c);
      out[sys] = c.id;
    }
    return out;
  });
  const go = async (sys, page) => {
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), ids[sys]);
    await T(700);
    await p.evaluate(g => {
      const L = [...document.querySelectorAll(`#view [data-ptab="${g}"]`)];
      (L.find(x => x.offsetWidth) || L[0]).click();
    }, page);
    await T(500);
  };
  // кнопки броска таблицы: сколько видимых и сколько выходит за экран или за блок
  const rolls = sel =>
    p.evaluate(sel => {
      const t = document.querySelector('#view ' + sel);
      if (!t) return { n: 0 };
      const box = t.closest('.blk').getBoundingClientRect(),
        L = [...t.querySelectorAll('button')].filter(x => x.offsetWidth && !x.matches('.gy-pen')).map(x => x.getBoundingClientRect());
      return { n: L.length, out: L.filter(r => r.right > box.right || r.left < box.left).length };
    }, sel);
  // карандаш правки поверх букв названия или поверх кнопок строки
  const pens = sel =>
    p.evaluate(sel => {
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      let n = 0,
        bad = 0;
      for (const tr of document.querySelectorAll(`#view ${sel} tr`)) {
        const pen = tr.querySelector('.gy-pen');
        if (!pen || !pen.offsetWidth) continue;
        n++;
        const a = pen.getBoundingClientRect(),
          w = document.createTreeWalker(tr, 4);
        let hitAny = [...tr.querySelectorAll('button:not(.gy-pen), input')].some(x => x.offsetWidth && hit(a, x.getBoundingClientRect())),
          t;
        while ((t = w.nextNode())) {
          if (!t.data.trim()) continue;
          const r = document.createRange();
          r.selectNodeContents(t);
          if ([...r.getClientRects()].some(x => x.width && hit(a, x))) hitAny = true;
        }
        if (hitAny) bad++;
      }
      return { n, bad };
    }, sel);
  for (const sys of ['gurps4', 'avpp']) {
    await go(sys, 'mag');
    const r = await rolls('.g-spt'),
      q = await pens('.g-spt');
    ok(`${w} ${sys}: броски заклинаний на экране`, r.n >= 5 && !r.out, r);
    if (w < 600) ok(`${w} ${sys}: карандаш не закрывает строку заклинания`, q.n >= 4 && !q.bad, q);
    else {
      const g = await p.evaluate(() =>
        [...document.querySelectorAll('#view .g-spt tr')].slice(1).map(tr => {
          const ic = tr.querySelector('.g-skn > *').getBoundingClientRect(),
            nm = tr.querySelector('.g-skn > div').getBoundingClientRect(),
            tops = [...tr.lastElementChild.querySelectorAll('button')].map(x => x.getBoundingClientRect()).map(x => x.top + x.height / 2);
          return ic.right <= nm.left + 1 && Math.max(...tops) - Math.min(...tops) < 8;
        })
      );
      ok(`${w} ${sys}: значок слева, броски одной строкой`, g.length >= 4 && g.every(Boolean), g);
    }
    if (w < 600) {
      await go(sys, 'p4');
      const a = await pens('.g-wp');
      ok(`${w} ${sys}: карандаш не закрывает оружие`, a.n >= 1 && !a.bad, a);
    }
  }
  await go('dnd2024', 'p4');
  let r = await rolls('.d-spt');
  ok(`${w} D&D: броски заклинаний на экране`, r.n >= 4 && !r.out, r);
  await go('dnd2024', 'p3');
  r = await rolls('.d-atk');
  ok(`${w} D&D: броски атак на экране`, r.n >= 2 && !r.out, r);
  await go('pf2e', 'p3');
  r = await rolls('.p2-wp');
  ok(`${w} PF2e: броски ударов на экране`, r.n >= 4 && !r.out, r);
  await go('pf2e', 'p4');
  const tx = await p.evaluate(() => [...document.querySelectorAll('#view .d-ft > summary')].map(x => x.textContent).join('\n'));
  ok(`${w} PF2e: дистанция и урон по-русски`, /30 фт\./.test(tx) && /электричество/.test(tx) && !/feet|untyped|electricity/.test(tx), tx);
  // «Подбор заклинаний»
  await go('dnd2024', 'p4');
  await p.evaluate(() => [...document.querySelectorAll('#view button')].find(x => /Добавить заклинание/.test(x.textContent)).click());
  await p.waitForSelector('.sb-flt select', { state: 'attached' });
  // на узком экране отборы под кнопкой (решение автора 26.12.2026)
  if (w < 600) await p.click('.sb-fb');
  await T(400);
  const f = await p.evaluate(() => {
    const L = [...document.querySelectorAll('.sb-flt select')].map(x => Math.round(x.getBoundingClientRect().top)),
      on = document.querySelector('.sb-t.on');
    return { rows: new Set(L).size, n: L.length, same: getComputedStyle(on).color === getComputedStyle(on.querySelector('small')).color };
  });
  ok(`${w} подбор: отборы не столбиком`, f.rows <= Math.ceil(f.n / 2), f);
  ok(`${w} подбор: число у «Все» цветом надписи`, f.same, f);
  await p.keyboard.press('Escape');
  await T(300);
  // окно правки навыка
  await go('gurps4', 'p3');
  await p.evaluate(() => document.querySelector('#view .g-skt .gy-pen').click());
  await p.waitForSelector('.gy-r .gy-x');
  await T(200);
  const e = await p.evaluate(() => {
    const row = document.querySelector('.gy-r:has(.gy-x)'),
      a = row.querySelector('select').getBoundingClientRect(),
      x = row.querySelector('.gy-x').getBoundingClientRect();
    return { tag: document.activeElement.tagName, dy: Math.abs(a.top - x.top) };
  });
  ok(`${w} окно правки: фокус в первом поле`, e.tag === 'INPUT', e);
  ok(`${w} окно правки: «×» в строке зависимости`, e.dy < 16, e);
  if (w > 600) return;
  await p.keyboard.press('Escape');
  await T(300);
  // ряд сумок: под меню слота не лежит, на столе — над шторкой, а не поверх ее вкладок
  await go('gurps4', 'p1');
  const seen = () =>
    p.evaluate(() => {
      const e = document.querySelector('.bbar');
      return !!e && e.getClientRects().length > 0;
    });
  const was = await seen();
  await p.evaluate(() => [...document.querySelectorAll('#view [data-ptab]')].find(x => /Инвентарь/i.test(x.textContent)).click());
  await p.waitForSelector('#view [data-wvslot] [data-wvopen]');
  await T(500);
  await p.evaluate(() => document.querySelector('#view [data-wvslot] [data-wvopen]').click());
  await p.waitForSelector('.wv-pop');
  await T(200);
  ok(`${w} меню слота: ряд сумок убран`, was && !(await seen()), was);
  await p.evaluate(() => VTT.go('table'));
  await T(1400);
  await p.evaluate(id => {
    if (!document.querySelector(`[data-taddc="${id}"]`)) document.querySelector('[data-tui="left"]').click();
    document.querySelector(`[data-taddc="${id}"]`).click();
    const D = VTT.Table._dbg();
    D.ts.sel = D.sc.tokens.find(t => t.charId === id);
    if (!document.querySelector('.tb-l').hidden) document.querySelector('[data-tui="left"]').click();
    document.dispatchEvent(new Event('pointerup', { bubbles: true }));
  }, ids.gurps4);
  await T(900);
  const q = await p.evaluate(() => {
    const R = s => {
      const e = document.querySelector(s);
      return e && e.getClientRects().length ? e.getBoundingClientRect() : null;
    };
    const a = R('.bbar'),
      d = R('.tb-side');
    return { bar: a && [a.top, a.bottom], side: d && [d.top, d.bottom] };
  });
  ok(`${w} стол: ряд сумок не закрывает вкладки шторки`, q.bar && q.side && q.bar[1] <= q.side[0] + 1, q);
}
(async () => {
  const b = await chromium.launch();
  await Promise.all([run(b, 390), run(b, 1440)]);
  await b.close();
  console.log(bad ? `erg1: ошибок ${bad}` : 'erg1: ALL OK');
  process.exit(bad ? 1 : 0);
})();
