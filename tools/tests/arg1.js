// Боевая панель стола (table-argon.js; решение автора 26.12.2026 по Argon Combat HUD: «чтобы панель со всем остальным ui не
// конфликтовала и была закрываемой»): показ в бою, закрытие и возврат, группы, наборы оружия у GURPS, АвПП, D&D и PF2e, маневр,
// путь за ход, конец хода, дальность под курсором, компактный вид, Esc, не накладывается на соседей на 390, 1280, 1440.
// Запуск: сервер на 8765, затем node tools/tests/arg1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    const mk = async (id, sys, equip) => {
      const S = await VTT.Sys.get(sys),
        E = VTT.Sys.eng(S);
      if (E.lib) await E.lib(S);
      const d = E.blank(S);
      d.equip = equip;
      await api.charSave({ id, name: 'Герой ' + sys, system: sys, data: d });
    };
    const gw = (name, ru, uid, w) => ({ name, ru, qty: 1, uid, weapons: [{ usage: 'Swung', damage: 'sw+1 cut', strength: '10', reach: '1', parry: '0', defaults: [{ type: 'dx', modifier: -5 }], ...w }] }); // prettier-ignore
    const G = () => [
      gw('Broadsword', 'Палаш', 'w1'),
      gw('Spear', 'Копье', 'w2', { reach: '1,2', damage: 'thr+2 imp' }),
      {
        name: 'Medium Shield',
        ru: 'Средний щит',
        qty: 1,
        uid: 'w3',
        db: 2,
        features: [{ type: 'conditional_modifier' }],
        tags: ['Shield'],
      },
      gw('Longbow', 'Длинный лук', 'w4', { usage: 'Shoot', ranged: true, range: '100/150', damage: 'thr+2 imp', accuracy: '3', rate_of_fire: '1' }), // prettier-ignore
    ];
    await mk('ag-g', 'gurps4', G());
    await mk('ag-a', 'avpp', G());
    await mk('ag-d', 'dnd2024', [
      { name: 'Longsword', uid: 'w1', dmg: '1d8', dt: 'рубящий', props: [], cats: ['martial-weapons'], qty: 1, equipped: true },
      { name: 'Longbow', uid: 'w4', dmg: '1d8', dt: 'колющий', props: [], cats: ['martial-weapons', 'martial-ranged-weapons', 'ranged-weapons'], range: { normal: 150, long: 600 }, qty: 1, equipped: true }, // prettier-ignore
    ]);
    await mk('ag-p', 'pf2e', [
      { name: 'Longsword', uid: 'w1', type: 'weapon', cat: 'martial', traits: [], dmg: { dice: 1, die: 'd8', damageType: 'slashing' }, qty: 1, worn: true }, // prettier-ignore
      { name: 'Longbow', uid: 'w4', type: 'weapon', cat: 'martial', traits: [], range: 100, dmg: { dice: 1, die: 'd8', damageType: 'piercing' }, qty: 1, worn: false }, // prettier-ignore
    ]);
    await go('table');
  });
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    const f = document.querySelector('.tb-first');
    if (f) f.remove();
    const K = VTT.Table.kit;
    window.AG = {
      z: ms => new Promise(r => setTimeout(r, ms)),
      ts: () => VTT.Table.now().ts,
      sc: () => VTT.Table._dbg().sc,
      el: () => document.querySelector('.tb-arg'),
      vis: () => !!(AG.el() && AG.el().getClientRects().length),
      txt: () => (AG.vis() ? AG.el().innerText.replace(/\s+/g, ' ') : ''),
      q: s => AG.el() && AG.el().querySelector(s),
      async click(s) {
        const e = AG.q(s);
        if (!e) return false;
        e.click();
        await AG.calm();
        return true;
      },
      async calm() {
        await AG.z(60);
        for (let i = 0; i < 60 && K.argon.busy; i++) await AG.z(30);
        await AG.z(320);
      },
      async sel(id) {
        AG.ts().sel = AG.sc().tokens.find(t => t.id === id) || null;
        K.panel();
        await AG.calm();
      },
      ch: id => AG.ts().chars[id],
    };
    const sc = AG.sc(),
      g = sc.grid.size;
    sc.csys = 'gurps4';
    sc.tokens = ['g', 'a', 'd', 'p'].map((k, i) => ({ id: 't' + k, name: 'Герой ' + k, charId: 'ag-' + k, side: 'pc', size: 1, x: g * (3 + i * 2), y: g * 3 })); // prettier-ignore
    sc.tokens.push({ id: 'tx', name: 'Гоблин', side: 'enemy', size: 1, x: g * 5, y: g * 5, hp: { v: 7, max: 10 } });
    K.save(true);
    await VTT.go('home');
    await go('table');
    await AG.z(1500);
    await AG.sel('tg');
  });
  const ev = (f, a) => p.evaluate(f, a);
  ok('без боя панели нет', !(await ev(() => AG.vis())));
  await ev(async () => {
    const sc = AG.sc();
    sc.combat = { ...sc.combat, on: true, mode: 'pass', round: 1, active: 'tg', list: sc.tokens.map(t => ({ tid: t.id, side: t.side })) };
    await AG.sel('tg');
  });
  let r = await ev(() => AG.txt());
  ok('в бою у выбранного токена панель есть', /Герой/.test(r) && /Атаки/.test(r) && /Маневр/.test(r) && /Закончить ход/.test(r), r);
  ok('атаки в строке', (await ev(() => AG.el().querySelectorAll('.arg-a .roll').length)) >= 2);
  ok(
    'путь за ход',
    /0 \/ \d/.test(await ev(() => (AG.q('.arg-mv') || {}).innerText || '')),
    await ev(() => (AG.q('.arg-mv') || {}).innerText)
  );
  // группы
  for (const k of await ev(() => [...AG.el().querySelectorAll('.arg-g')].map(x => x.dataset.argopen))) {
    await ev(q => AG.click(`.arg-g[data-argopen="${q}"]`), k);
    r = await ev(() => {
      const P = AG.q('.arg-pop'),
        x = P.getBoundingClientRect();
      return { t: P.innerText.length, in: x.left >= 0 && x.top >= 0 && x.right <= innerWidth, x: P.scrollWidth <= P.clientWidth + 1 };
    });
    ok('группа ' + k, r.t > 5 && r.in && r.x, r);
  }
  await p.keyboard.press('Escape');
  await ev(() => AG.calm());
  ok('Esc закрывает группу, панель остается', await ev(() => AG.vis() && AG.q('.arg-pop').hidden));
  // маневр
  await ev(() => AG.click('[data-argopen="man"]'));
  await ev(() => AG.click('[data-argman="attack"]'));
  ok('маневр выбран', (await ev(() => AG.sc().tokens[0].man)) === 'attack');
  // дальность
  r = await ev(async () => {
    const L = [...AG.el().querySelectorAll('.arg-a')],
      out = [];
    for (const a of L) {
      a.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      out.push(
        a.querySelector('small').innerText + ': ' + [...document.querySelectorAll('.arg-rng text')].map(t => t.textContent).join(' | ')
      );
    }
    AG.el().dispatchEvent(new PointerEvent('pointerleave'));
    return { out, left: !!document.querySelector('.arg-rng') };
  });
  ok('дальность под курсором и без следа после', r.out.some(x => /: [\d]/.test(x)) && !r.left, r);
  // бросок из панели
  r = await ev(async () => {
    let hit = null;
    const f = e => (hit = e.detail && e.detail.title);
    document.addEventListener('vtt-roll', f);
    AG.q('.arg-a .roll').click();
    await AG.z(900);
    document.removeEventListener('vtt-roll', f);
    return { hit, modal: !!document.querySelector('#mdl [data-roll], .rollwin, #mdl.on') };
  });
  ok('атака из панели бросается', !!(r.hit || r.modal), r);
  await p.keyboard.press('Escape');
  // наборы оружия у всех систем
  for (const k of ['g', 'a', 'd', 'p']) {
    r = await ev(async k => {
      await AG.sel('t' + k);
      const C = () => AG.ch('ag-' + k),
        hand = () => C().data.equip.filter(e => (k === 'd' ? e.equipped !== false : e.worn !== false)).map(e => e.uid).join(); // prettier-ignore
      const was = hand();
      await AG.click('[data-argset="0"]');
      const ed = !!AG.q('.arg-st');
      const mark = async (i, u) => {
        const c = AG.q(`[data-argmark="${i}|${u}"]`);
        if (!c) return;
        c.click();
        await AG.calm();
      };
      await mark(0, 'w1');
      if (k === 'g' || k === 'a') await mark(0, 'w3');
      await mark(1, 'w4');
      await AG.click('[data-argset="0"]');
      const a = hand();
      await AG.click('[data-argset="1"]');
      const b = hand(),
        saved = (await api.charLoad('ag-' + k)).data.wsets;
      return { was, ed, a, b, saved, atk: [...AG.el().querySelectorAll('.arg-a small')].map(x => x.innerText) };
    }, k);
    ok('наборы оружия: ' + k, r.ed && r.a === (k === 'g' || k === 'a' ? 'w1,w3' : 'w1') && r.b === 'w4' && r.saved && r.saved.cur === 1, r);
  }
  // статист, чужой ход, конец хода
  r = await ev(async () => {
    await AG.sel('tx');
    return AG.txt();
  });
  ok('статист: полоски и состояния, без атак', /7 \/ 10/.test(r) && /Состояния/.test(r) && !/Атаки|Закончить/.test(r), r);
  r = await ev(async () => {
    await AG.sel('tg');
    await AG.click('[data-tcnext]');
    return { a: AG.sc().combat.active, h: AG.sc().combat.list[0] };
  });
  ok('«Закончить ход» передает ход', r.a !== 'tg', r);
  await ev(async () => ((AG.sc().combat.active = 'tg'), await AG.sel('tg')));
  // соседи: 1440, 1280, 390
  const over = () =>
    ev(() => {
      const R = {};
      for (const s of ['.tb-arg', '.tb-hot', '.tb-c > .tb-3d', '.tb-clock', '.tb-rail', '.bbar', '.tb-users', '.tb-top', '.tb-side']) {
        const e = document.querySelector(s);
        // ячейки 1–0 — нижний ряд самой панели
        if (e && e.getClientRects().length && !e.closest('.arg-hot')) R[s] = e.getBoundingClientRect();
      }
      const a = R['.tb-arg'],
        out = [];
      if (!a) return ['нет панели'];
      const row = document.querySelector('.arg-row'),
        x = document.querySelector('[data-argx]').getBoundingClientRect();
      if (row.scrollWidth > row.clientWidth + 1) out.push('строка не помещается ' + [row.scrollWidth, row.clientWidth]);
      if (x.right > a.right) out.push('крестик за краем');
      if (a.left < 0 || a.right > innerWidth + 1 || a.bottom > innerHeight) out.push('за экраном ' + [a.left, a.right, a.bottom]);
      for (const [k, x] of Object.entries(R))
        if (
          k !== '.tb-arg' &&
          Math.min(a.right, x.right) - Math.max(a.left, x.left) > 1 &&
          Math.min(a.bottom, x.bottom) - Math.max(a.top, x.top) > 1
        )
          out.push(k);
      return out;
    });
  for (const [w, h] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    if (w === 390) {
      await ev(() => AG.calm());
      ok('390: при открытой шторке панель ждет', !(await ev(() => AG.vis())));
      await ev(() => document.querySelector('[data-tui="right"]').click());
    }
    await ev(() => AG.calm());
    for (const mini of [0, 1]) {
      await ev(async m => {
        if (AG.el().classList.contains('mini') !== !!m) await AG.click('[data-argsize]');
        await AG.z(400);
      }, mini);
      r = await over();
      ok(`${w}: ${mini ? 'компактный' : 'обычный'} вид ни на что не ложится`, !r.length, r);
      if (SH) await p.screenshot({ path: `${SH}/arg-${w}-${mini}.png` });
      const cells = () =>
        ev(() => {
          const h = document.querySelector('.arg-hot .tb-hot'),
            a = AG.el().getBoundingClientRect(),
            L = h && h.getClientRects().length ? [...h.querySelectorAll('.hot-s')].map(x => x.getBoundingClientRect()) : [];
          return {
            n: L.length,
            one: document.querySelectorAll('.tb-hot').length === 1,
            row: new Set(L.map(x => Math.round(x.top))).size,
            w: Math.round(Math.max(0, ...L.map(x => x.width)) - Math.min(...L.map(x => x.width), 999)),
            in: L.every(x => x.left >= a.left + 4 && x.right <= a.right - 4 && x.bottom <= a.bottom - 4),
          };
        });
      const fine = x => x.n === 10 && x.one && x.row === 1 && !x.w && x.in;
      r = await cells();
      if (w === 390) {
        ok('390: ячейки свернуты', !r.n && r.one, r);
        await ev(() => AG.click('[data-argcells]'));
        r = await cells();
        ok('390: кнопка «1–0» открывает ячейки в рамке', fine(r) && !(await over()).length, r);
        if (SH) await p.screenshot({ path: `${SH}/arg-390-${mini}-cells.png` });
        await ev(() => AG.click('[data-argcells]'));
      } else ok(`${w}: ячейки 1–0 в рамке панели, одним рядом и одной ширины`, fine(r), r);
    }
    await ev(() => AG.click('[data-argsize]'));
  }
  if (SH) {
    await ev(() => AG.click('[data-argopen="atk"]'));
    await p.screenshot({ path: `${SH}/arg-390-atk.png` });
    await p.setViewportSize({ width: 1440, height: 900 });
    await ev(() => AG.calm());
    await p.screenshot({ path: `${SH}/arg-1440-atk.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await ev(() => AG.calm());
  // нажатие в ячейке: бросок один, цифра с клавиатуры работает
  r = await ev(async () => {
    await VTT.Table && (await import('./table-hotbar.js')).Hotbar.put(0, { kind: 'roll', name: 'Проба', spec: { kind: 'expr', expr: '1d6', title: 'Проба' } }); // prettier-ignore
    await AG.z(300);
    let k = 0;
    const f = () => k++;
    document.addEventListener('vtt-roll', f);
    const go = async fn => {
      k = 0;
      fn();
      await AG.z(700);
      const y = document.querySelector('#mdl [data-rcgo], #mdl .btn');
      return { k, win: !!y };
    };
    const a = await go(() => document.querySelector('.arg-hot [data-hslot="0"]').click());
    G_close();
    await AG.z(300);
    const b = await go(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true })));
    G_close();
    document.removeEventListener('vtt-roll', f);
    return { a, b };
    function G_close() {
      const x = document.querySelector('#mdl [data-mclose]');
      if (x) x.click();
    }
  });
  ok('ячейка в рамке бросает щелчком и клавишей', (r.a.k === 1 || r.a.win) && (r.b.k === 1 || r.b.win), r);
  // закрыть и вернуть
  r = await ev(async () => {
    await AG.click('[data-argx]');
    const off = !AG.vis() && !!document.querySelector('.tb-c > .tb-hot');
    await AG.sel('ta');
    const still = !AG.vis();
    document.querySelector('[data-targon]').click();
    await AG.calm();
    return { off, still, back: AG.vis() };
  });
  ok('закрывается, сама не возвращается, кнопкой открывается', r.off && r.still && r.back, r);
  r = await ev(async () => {
    await VTT.go('home');
    await AG.z(600);
    return { vis: AG.vis(), hot: !!document.querySelector('.tb-hot') };
  });
  ok('вне стола нет ни панели, ни ячеек', !r.vis && !r.hot, r);
  r = await ev(async () => {
    await go('table');
    await AG.z(1500);
    await AG.sel('ta');
    return { n: document.querySelectorAll('.tb-hot').length, in: [...document.querySelectorAll('.arg-hot .hot-s')].length === 10 && [...document.querySelectorAll('.arg-hot .tb-hot button')].every(x => x.getBoundingClientRect().left >= AG.el().getBoundingClientRect().left) }; // prettier-ignore
  });
  ok('после возврата на стол ячейки снова в рамке, одни', r.n === 1 && r.in, r);
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
