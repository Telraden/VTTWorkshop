// erg2 — внедренные предложения 26.12.2026 («Все, но выравнивание не забываем»), 1440 и 390, GURPS, АвПП и D&D:
//   выравнивание: очки и броски навыков, попадание и урон мини-листа, цена черт стоят столбцами, заголовки над числами,
//        подписи «Карточки» на одной линии; ничего не шире экрана;
//   поведение: карточка навыка и черты (бросок, очки, уровень, «Изменить», «Убрать»), плотные строки на 390, свернутая
//        таблица ран, ЕЖ и ЕУ на виду, вкладки в один ряд, звезда «Избранного», спасброски D&D одной группой, ряд сумок не
//        виден в «Инвентаре», «Дата и время» по кнопке, одна золотая кнопка «Экспорта», отборы «Подбора» под кнопкой,
//        текст по левому краю на 390, мини-лист: маневр один раз, атаки раньше состояний, «Куда» помнится.
// Запуск: node tools/tests/serve.js, затем node tools/tests/erg2.js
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
    for (const sys of ['dnd2024', 'gurps4', 'avpp']) {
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
        take(lib.skills, /^(Broadsword|Stealth|Climbing|Observation|Diplomacy|First Aid)$/, 'skill');
        take(lib.equipment, /^(Broadsword|Палаш)$/, 'item');
        take(lib.traits, /^(Charisma|Bad Temper)$/, 'trait');
        d.equip.forEach(e => (e.worn = true));
      }
      await window.api.charSave(c);
      out[sys] = c.id;
    }
    return out;
  });
  const tab = async (sys, re) => {
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), ids[sys]);
    await T(700);
    const has = await p.evaluate(re => {
      const b = [...document.querySelectorAll('#view [data-ptab]')].find(x => new RegExp(re).test(x.textContent) && x.offsetWidth);
      if (b) b.click();
      scrollTo(0, 0);
      return !!b;
    }, re);
    if (!has) ok(`${w} ${sys}: вкладка ${re}`, false);
    await T(500);
  };
  // уникальные координаты с допуском 1 px
  const uniq = L => L.map(Math.round).filter((x, i, a) => !a.slice(0, i).some(y => Math.abs(x - y) <= 1));
  for (const sys of ['gurps4', 'avpp']) {
    const N = `${w} ${sys}`;
    await tab(sys, 'Навыки');
    const sk = await p.evaluate(() => {
      const R = [...document.querySelectorAll('.g-skt tr[data-grec]')].filter(x => x.offsetHeight),
        c = e => {
          const r = e.getBoundingClientRect();
          return (r.left + r.right) / 2;
        },
        H = [...document.querySelectorAll('.g-skt thead tr')].filter(x => x.offsetHeight);
      return {
        n: R.length,
        roll: R.map(x => c(x.querySelector('.roll'))),
        pts: R.map(x => {
          const g = document.createRange();
          g.selectNodeContents(x.children[2]);
          return c(g);
        }),
        head: H.map(x => c(x.children[2])),
        h: Math.max(...R.map(x => x.offsetHeight)),
        pen: R.some(x => x.querySelector('.g-del') && x.querySelector('.g-del').offsetWidth),
        sw: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const cols = w < 600 ? 1 : 2;
    ok(`${N}: навыки есть`, sk.n >= 6, sk);
    ok(`${N}: броски навыков столбцом`, uniq(sk.roll).length <= cols, sk.roll);
    ok(`${N}: очки навыков столбцом`, uniq(sk.pts).length <= cols, sk.pts);
    ok(
      `${N}: заголовок «Оч.» над числами`,
      sk.pts.every(x => sk.head.some(y => Math.abs(x - y) <= 3)),
      [sk.pts, sk.head]
    );
    ok(`${N}: лист не шире экрана`, sk.sw <= 0, sk.sw);
    if (w < 600) ok(`${N}: строка навыка плотная, без «×»`, sk.h <= 56 && !sk.pen, sk);
    // карточка навыка
    const at = () =>
      p.evaluate(() => {
        const b = document.querySelector('.ipop');
        return b && { roll: (b.querySelector('.rc-roll') || {}).textContent, inf: (b.querySelector('.rc-inf') || {}).textContent };
      });
    await p.evaluate(() => document.querySelector('.g-skt tr[data-grec] .nm2').click());
    await T(300);
    const a = await at();
    ok(`${N}: карточка навыка с броском и очками`, a && /^Бросить \d+$/.test(a.roll) && /1 очко/.test(a.inf), a);
    await p.evaluate(() => document.querySelector('.ipop [data-ges$="|1"]').click());
    await T(500);
    const a2 = await at();
    ok(`${N}: «+ очки» меняет карточку на месте`, a2 && /2 очка/.test(a2.inf) && a2.roll !== a.roll, [a, a2]);
    await p.evaluate(() => document.querySelector('.ipop [data-ges$="|-1"]').click());
    await T(500);
    await p.evaluate(() => document.querySelector('.ipop [data-rcedit]').click());
    await T(600);
    ok(
      `${N}: «Изменить» открывает правку`,
      await p.evaluate(() => !!document.querySelector('.gy-dlg') && !document.querySelector('.ipop'))
    );
    await p.keyboard.press('Escape');
    await T(300);
    const n0 = sk.n;
    await p.evaluate(() => document.querySelector('.g-skt tr[data-grec] .nm2').click());
    await T(300);
    await p.evaluate(() => document.querySelector('.ipop [data-gedel]').click());
    await T(500);
    const n1 = await p.evaluate(() => [...document.querySelectorAll('.g-skt tr[data-grec]')].filter(x => x.offsetHeight).length);
    ok(`${N}: «Убрать» убирает навык и закрывает карточку`, n1 === n0 - 1 && !(await at()), [n0, n1]);
    // черты
    await tab(sys, 'Черты');
    const tr = await p.evaluate(() => {
      const L = [...document.querySelectorAll('.g-tr li[data-grec]')].filter(x => x.offsetHeight);
      return {
        n: L.length,
        by: [...document.querySelectorAll('.g-tr')].map(u =>
          [...u.querySelectorAll('li[data-grec] > b')].map(b => b.getBoundingClientRect().right)
        ),
        extra: L.some(x => [...x.querySelectorAll('.gy-pen, .g-del, .g-td')].some(y => y.offsetWidth)),
      };
    });
    ok(`${N}: цена черт столбцом`, tr.n >= 2 && tr.by.every(L => uniq(L).length <= 1), tr);
    if (w < 600) ok(`${N}: в строке черты нет карандаша, «×» и «описание»`, !tr.extra, tr);
    const lv = await p.evaluate(async () => {
      const z = ms => new Promise(r => setTimeout(r, ms)),
        li = [...document.querySelectorAll('.g-tr li[data-grec]')].find(x => /Харизма/.test(x.textContent));
      li.querySelector('.nm2').click();
      await z(300);
      const t0 = document.querySelector('.ipop .rc-inf').textContent;
      document.querySelector('.ipop [data-gtl$="|1"]').click();
      await z(500);
      const t1 = document.querySelector('.ipop .rc-inf').textContent;
      document.querySelector('.ipop [data-ipx]').click();
      return [t0, t1, !!document.querySelector('.ipop')];
    });
    ok(`${N}: карточка черты: «+ уровень»`, /уровень 1$/.test(lv[0]) && /уровень 2$/.test(lv[1]) && !lv[2], lv);
    // «Карточка»
    await tab(sys, 'Карточка');
    const cd = await p.evaluate(() => {
      const D = [...document.querySelectorAll('.g-card .g-der > *')].filter(x => x.offsetHeight),
        rows = {};
      D.forEach(x => {
        const r = x.getBoundingClientRect(),
          s = (x.querySelector('small, span') || x).getBoundingClientRect();
        (rows[Math.round(r.top / 4)] = rows[Math.round(r.top / 4)] || []).push(Math.round(s.top));
      });
      const tb = [...document.querySelectorAll('#view .wv-tab, #view .stab')].filter(x => x.offsetHeight && x.dataset.ptab),
        on = tb.find(x => x.classList.contains('on')),
        r = on && on.getBoundingClientRect();
      return {
        n: D.length,
        rows: Object.values(rows),
        wnd: [...document.querySelectorAll('.g-wnd')].some(x => x.open),
        tabs: new Set(tb.map(x => Math.round(x.getBoundingClientRect().top))).size,
        on: r && r.left >= 0 && r.right <= innerWidth,
        star: !!document.querySelector('.shead .sh-fav'),
        sw: document.documentElement.scrollWidth - innerWidth,
      };
    });
    ok(`${N}: «Карточка»: подписи ряда на одной линии`, cd.n >= 6 && cd.rows.every(L => Math.max(...L) - Math.min(...L) <= 1), cd);
    ok(`${N}: таблица ран свернута`, !cd.wnd, cd);
    ok(`${N}: вкладки одним рядом, выбранная видна`, cd.tabs === 1 && cd.on, cd);
    ok(`${N}: пустое «Избранное» — звезда`, cd.star, cd);
    await p.evaluate(() => document.querySelector('.shead .sh-fav').click());
    await T(200);
    const h0 = await at();
    await p.evaluate(() => VTT.go('home'));
    await T(1200);
    ok(
      `${N}: подсказка «Избранного» закрывается со сменой экрана, звезды на главной нет`,
      h0 && !(await at()) && !(await p.$('.sh-fav')),
      h0
    );
    await tab(sys, 'Карточка');
    const bar = () => p.evaluate(() => !!(document.querySelector('.bbar') || {}).offsetWidth);
    const b0 = await bar();
    // место под ряд сумок возвращается и после «Инвентаря»
    await tab(sys, 'Инвентарь');
    await tab(sys, 'Карточка');
    ok(`${N}: конец листа выше ряда сумок после смены вкладки`, await p.evaluate(() => document.body.classList.contains('bb-on')));
    if (w < 600) {
      await p.evaluate(() => scrollTo(0, 500));
      await T(400);
      const hd = await p.evaluate(() => {
        const L = [...document.querySelectorAll('.shead .sh-rs b')].filter(x => x.offsetHeight).map(x => x.getBoundingClientRect());
        return { n: L.length, t: L.map(r => Math.round(r.top)), out: L.some(r => r.right > innerWidth || r.top < 0 || r.top > 260) };
      });
      ok(`${N}: ЕЖ и ЕУ на виду при прокрутке, одной строкой`, hd.n >= 2 && !hd.out && Math.max(...hd.t) - Math.min(...hd.t) <= 1, hd);
    }
    await tab(sys, 'Инвентарь');
    ok(`${N}: ряд сумок виден на «Карточке» и не виден в «Инвентаре»`, b0 && !(await bar()), b0);
  }
  // D&D: спасброски одной группой, «Подбор» под кнопкой
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), ids.dnd2024);
  await T(800);
  const sv = await p.evaluate(() => {
    const L = [...document.querySelectorAll('.shead .sh-sv button')]
      .filter(x => x.offsetHeight)
      .map(x => Math.round(x.getBoundingClientRect().top));
    return { n: L.length, rows: new Set(L).size };
  });
  if (w > 600) ok(`${w} D&D: шесть спасбросков одной строкой`, sv.n === 6 && sv.rows === 1, sv);
  await tab('dnd2024', 'Магия|Заклинания');
  await p.evaluate(() => [...document.querySelectorAll('#view button')].find(x => /Добавить заклинание/.test(x.textContent)).click());
  await p.waitForSelector('.sb-flt', { state: 'attached' });
  await T(400);
  const f = () => p.evaluate(() => [!!document.querySelector('.sb-fb').offsetWidth, !!document.querySelector('.sb-flt').offsetWidth]);
  const f0 = await f();
  if (w < 600) {
    await p.click('.sb-fb');
    const f1 = await f();
    await p.selectOption('.sb-kn', 'hide');
    const n = await p.textContent('.sb-fn');
    ok(`${w} подбор: отборы под кнопкой, на ней число измененных`, f0[0] && !f0[1] && f1[1] && /\(1\)/.test(n), [f0, f1, n]);
  } else ok(`${w} подбор: отборы видны, кнопки нет`, !f0[0] && f0[1], f0);
  await p.keyboard.press('Escape');
  await T(300);
  // «Экспорт», «Журнал», выравнивание текста
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'export' }), ids.gurps4);
  await T(700);
  const ex = await p.evaluate(
    () => [...document.querySelectorAll('.ex-tab .btn')].filter(x => x.offsetWidth && !x.classList.contains('ghost')).length
  );
  ok(`${w} «Экспорт»: одна золотая кнопка`, ex === 1, ex);
  await tab('gurps4', 'Журнал');
  const cal = await p.evaluate(async () => {
    const q = () => !!document.querySelector('.cal-setbox'),
      a = q(),
      b = document.querySelector('[data-calopen="1"]');
    if (!b) return [a, 'нет кнопки'];
    b.click();
    await new Promise(r => setTimeout(r, 400));
    return [a, q()];
  });
  ok(`${w} «Журнал»: дата открывается по кнопке`, cal[0] === false && cal[1] === true, cal);
  const ta = await p.evaluate(() => {
    const e = document.createElement('p');
    document.querySelector('#view').append(e);
    const v = getComputedStyle(e).textAlign;
    e.remove();
    return v;
  });
  ok(`${w} текст ${w < 600 ? 'по левому краю' : 'по ширине'}`, ta === (w < 600 ? 'left' : 'justify'), ta);
  // мини-лист
  await p.evaluate(async id => {
    const z = ms => new Promise(r => setTimeout(r, ms));
    await VTT.go('table');
    await z(1200);
    const b = document.querySelector(`[data-taddc="${id}"]`);
    if (b) b.click();
    await z(500);
    const t = VTT.Table._dbg().sc.tokens.find(x => x.charId === id);
    if (t) VTT.Table.kit.mini.open(t);
    await z(1000);
  }, ids.gurps4);
  const ms = await p.evaluate(async () => {
    const m = document.querySelector('.mns');
    if (!m) return null;
    const top = s => (m.querySelector(s) ? m.querySelector(s).getBoundingClientRect().top : null),
      R = [...m.querySelectorAll('.mns-atk .qw-arow')].map(r => [...r.querySelectorAll('.roll')].map(x => x.getBoundingClientRect())),
      L = m.querySelector('[data-qwloc]');
    const out = {
      man: m.querySelectorAll('[data-ttman], [data-cman]').length,
      a: Math.round(top('[data-ttman]')),
      b: Math.round(top('[data-ttgt]')),
      atk: top('.mns-atk'),
      cnd: top('[data-cndadd]'),
      hit: R.map(x => x[0].left),
      dmg: R.filter(x => x[1]).map(x => x[1].left),
      right: R.filter(x => x[1]).map(x => x[1].right),
    };
    L.value = 'skull';
    L.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 800));
    out.loc = document.querySelector('.mns [data-qwloc]').value;
    return out;
  });
  ok(`${w} мини-лист: маневр один раз, рядом с целью`, ms && ms.man === 1 && ms.a === ms.b, ms);
  ok(`${w} мини-лист: атаки раньше состояний`, ms && ms.atk < ms.cnd, ms);
  ok(
    `${w} мини-лист: попадание и урон столбцами`,
    ms && ms.hit.length >= 3 && [ms.hit, ms.dmg, ms.right].every(L => uniq(L).length === 1),
    ms
  );
  ok(`${w} мини-лист: «Куда» помнится`, ms && ms.loc === 'skull', ms);
  await p.context().close();
}
(async () => {
  const b = await chromium.launch();
  // обе ширины сразу: страницы независимы
  await Promise.all([1440, 390].map(w => run(b, w).catch(e => ok(`${w} сбой`, false, e.message))));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'NO ERRORS');
  process.exit(bad ? 1 : 0);
})();
