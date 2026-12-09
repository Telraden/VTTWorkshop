// Заклинания и техники в бою GURPS: урон боевых заклинаний по книге (энергия → кости, тип), цена по умению (B236),
// списание ЕУ или своего ресурса (успех, провал, критический успех), мини-лист с заклинаниями, техниками и разделами,
// ссылка на окно персонажа двойным щелчком по токену.
// Запуск (нужен сервер на 8765): node tools/tests/spl1.js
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
  p.on('dialog', d => d.accept());
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // таблица заклинаний: данные урона по книге
  const T = await p.evaluate(async () => {
    const m = await import('./spell-dmg.js'),
      f = n => m.spellDmg({ en: n, name: n });
    return {
      fb: [f('Fireball').d, f('Fireball').t, m.dmgFor(f('Fireball'), 3)],
      bf: [f('Breathe Fire').d, m.dmgFor(f('Breathe Fire'), 2)],
      lt: [f('Lightning').d, m.dmgFor(f('Lightning'), 3)],
      ef: [m.dmgFor(f('Explosive Fireball'), 5), m.dmgFor(f('Explosive Fireball'), 1)],
      cut: [m.costCut(14), m.costCut(15), m.costCut(20), m.costCut(25), m.costCut(30)],
      gen: m.spellDmg({ name: 'Неизвестный', spell_class: 'Missile' }).d,
      none: m.spellDmg({ name: 'Light', spell_class: 'Regular' }),
    };
  });
  ok(
    'Shuriken Leaf (Plant Spells): 1d рубящего',
    (await p.evaluate(async () => (await import('./spell-dmg.js')).spellDmg({ en: 'Shuriken Leaf' }).t)) === 'cut'
  );
  ok('Fireball: 1d ожог, 3 энергии = 3d', T.fb.join() === '1d,burn,3d', T.fb.join());
  ok('Breathe Fire: 1d+1 за энергию (2 → 2d+2)', T.bf.join() === '1d+1,2d+2', T.bf.join());
  ok('Lightning: 1d−1 за энергию (3 → 3d−3)', T.lt.join() === '1d-1,3d-3', T.lt.join());
  ok('Взрывной шар: 1d за каждые 2 энергии, 1 энергия — урона нет', T.ef[0] === '2d' && T.ef[1] === '', T.ef.join());
  ok('снижение цены: 15 → 1, 20 → 2, 25 → 3, 30 → 4', T.cut.join() === '0,1,2,3,4', T.cut.join());
  ok('снаряд без записи — 1d за энергию (B240); обычное заклинание — не боевое', T.gen === '1d' && T.none === null);
  // персонаж-маг: Магичность 3, ИН высокий; Огненный шар; свой ресурс «Мана»
  const mk = async iq => {
    return p.evaluate(async iq => {
      const S = await VTT.Sys.get('gurps4'),
        L = await GURPS4.lib(S),
        cp = n => {
          const x = JSON.parse(JSON.stringify(n));
          delete x.src;
          return x;
        };
      const sp = cp(L.spells.find(s => s.name === 'Fireball'));
      sp.points = 8;
      sp.local_notes = '';
      const mg = cp(L.traits.find(t => /^Magery/.test(t.name)));
      mg.levels = 3;
      const d = {
        total: 300,
        tl: 3,
        attrs: { iq },
        traits: [mg],
        skills: [],
        spells: [sp],
        equip: [],
        conds: [],
        res: [{ name: 'Мана', v: 10, max: 10 }],
      };
      const ch = { id: 'spl-c', name: 'Маг', system: 'gurps4', data: d };
      await api.charSave(ch);
      VTT.state.view = 'char';
      VTT.state.charId = ch.id;
      VTT.state.sys = S;
      VTT.state.char = ch;
      window.__ch = ch;
      window.__S = S;
      return GURPS4.skillLevel(d, { ...sp, _spell: true }, GURPS4.calc(d)).lvl;
    }, iq);
  };
  const lvl = await mk(8);
  const row = await p.evaluate(() => VTT.SpellCast.rowSpecs(window.__S, __ch, __ch.data.spells[0]));
  ok(
    'строка заклинания: бросок, энергия до 3 секунд (Магичность 3 → до 9), атака',
    row && row.cast && row.atk && row.rg && row.rg.max === 9 && row.rg.sec === 3,
    JSON.stringify(row && row.rg) + ' ур.' + lvl
  );
  ok(
    'атака: Врожденной атаки нет — ЛВ−4, дальняя, без парирования',
    row.atk.ranged === 1 && row.atk.noParry === 1 && /ЛВ/.test(row.atk.detail),
    row.atk.detail
  );
  ok('урон атаки по книге: 1 энергия — 1d burn', /^1d burn$/.test(row.atk.dmg), row.atk.dmg);
  // списание: подставные кубики
  const cast = (dice, energy, pay) =>
    p.evaluate(
      async ({ dice, energy, pay }) => {
        const real = Math.random,
          q = dice.map(x => (x - 1) / 6 + 0.01);
        Math.random = () => (q.length ? q.shift() : real());
        const c = VTT.state.char,
          s = c.data.spells[0];
        if (pay) s.spend = pay;
        else delete s.spend;
        const R = VTT.SpellCast.rowSpecs(window.__S, c, s),
          sp = { ...R.cast, pay: { ...R.cast.pay, full: pay && pay.n != null ? pay.n : energy } };
        c.data.fpLost = 0;
        c.data.res[0].v = 10;
        window.__ev = [];
        document.addEventListener('vtt-roll', e => __ev.push(e.detail), { once: true });
        VTT.rollAny(sp);
        await new Promise(r => setTimeout(r, 300));
        Math.random = real;
        return { fp: c.data.fpLost, mana: c.data.res[0].v, v: (__ev[0] || {}).verdict, tgt: R.cast.target };
      },
      { dice, energy, pay }
    );
  // уровень 16 (снижение цены на 1): успех — 3 − 1 = 2; уровень 13 (без снижения): успех — полная цена 3
  const cutOf = l => (l >= 20 ? 2 + Math.floor((l - 20) / 5) : l >= 15 ? 1 : 0);
  const hi = await mk(2);
  let r = await cast([1, 1, 1], 3);
  ok('критический успех (3) — энергия не тратится', r.fp === 0 && /Критический успех/.test(r.v || ''), JSON.stringify(r));
  r = await cast([3, 3, 2], 3);
  ok(
    `успех при умении ${hi}: цена 3 − ${cutOf(hi)} = ${3 - cutOf(hi)} ЕУ`,
    r.fp === 3 - cutOf(hi) && /Успех/.test(r.v || ''),
    JSON.stringify(r)
  );
  r = await cast([6, 6, 5], 3);
  ok('обычный провал — 1 ЕУ', r.fp === 1 && /Провал/.test(r.v || '') && !/Критический/.test(r.v || ''), JSON.stringify(r));
  r = await cast([6, 6, 6], 3);
  ok('критический провал — полная цена 3 ЕУ', r.fp === 3 && /Критический провал/.test(r.v || ''), JSON.stringify(r));
  r = await cast([3, 3, 2], 3, { res: 'Мана' });
  ok('свой ресурс «Мана» вместо ЕУ: списана Мана, ЕУ целы', r.mana === 10 - (3 - cutOf(hi)) && r.fp === 0, JSON.stringify(r));
  r = await cast([3, 3, 2], 3, { res: 'Мана', n: 4 });
  ok('фиксированная цена 4 минус снижение, если задана', r.mana === 10 - Math.max(0, 4 - cutOf(hi)), JSON.stringify(r));
  const lo = await mk(-1);
  r = await cast([3, 3, 2], 3);
  ok(`умение ${lo} (ниже 15): цена без снижения, 3 ЕУ`, r.fp === 3 && /Успех/.test(r.v || ''), JSON.stringify(r));
  // энергия из поля: урон и цена из окна
  const html = await p.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'splBox';
    d.innerHTML = VTT.SpellCast.controls(window.__S, VTT.state.char, VTT.state.char.data.spells[0], 0);
    document.body.appendChild(d);
    return d.innerHTML.length;
  });
  ok(
    'элементы заклинания собраны (поле энергии, бросок, атака, ресурс)',
    html > 200 && (await p.$$('#splBox .sp-en, #splBox .roll, #splBox [data-gspend]')).length === 4
  );
  await p.evaluate(() => (document.querySelector('#splBox .sp-en').value = '3'));
  const dm = await p.evaluate(() => {
    window.__d = null;
    document.addEventListener('vtt-roll', e => (window.__d = e.detail), { once: true });
    document.querySelector('#splBox .sp-atk').click();
    return new Promise(r =>
      setTimeout(() => r(window.__d && { dmg: window.__d.dmg, hurt: window.__d.hurt, title: window.__d.title }), 400)
    );
  });
  ok('атака при энергии 3: урон 3d burn', dm && dm.dmg === '3d burn', JSON.stringify(dm));
  // мини-лист: заклинания и разделы
  const qh = await p.evaluate(() => VTT.SpellCast.winHtml(window.__S, VTT.state.char) + VTT.QuickMore.html(window.__S, VTT.state.char));
  ok(
    'мини-лист: заклинания, броски, ресурсы',
    /qw-sp/.test(qh) && /qw-more/.test(qh) && /data-qres/.test(qh) && /qm-grid/.test(qh),
    qh.length + ' знаков'
  );
  await p.evaluate(() => document.querySelector('#splBox') && document.querySelector('#splBox').remove());
  // стол: двойной щелчок по токену персонажа открывает его окно (мини-лист с заклинаниями)
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const pos = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      ch = VTT.state.char,
      g = TS.sc.grid.size;
    TS.chars = TS.chars || {};
    TS.chars[ch.id] = ch;
    TS.sc.tokens = [{ id: 'mage', name: 'Маг', x: g * 3, y: g * 3, size: 1, charId: ch.id, hp: { v: 10, max: 10 }, conds: [] }];
    TS.sel = null;
    VTT.Table.kit.draw();
    const cv = document.querySelector('.tb-cv'),
      r = cv.getBoundingClientRect(),
      v = TS.view;
    return { x: r.left + v.x + g * 3.5 * v.s, y: r.top + v.y + g * 3.5 * v.s };
  });
  await p.mouse.dblclick(pos.x, pos.y);
  await W(1200);
  const qw = await p.evaluate(() => {
    const w = document.querySelector('.qwin');
    return (
      w && {
        sp: !!w.querySelector('.qw-sp'),
        more: !!w.querySelector('.qw-more'),
        rows: w.querySelectorAll('.sp-row').length,
        w: Math.round(w.getBoundingClientRect().width),
      }
    );
  });
  ok(
    'двойной щелчок по токену открывает окно персонажа с заклинаниями и разделами',
    qw && qw.sp && qw.more && qw.rows >= 1,
    JSON.stringify(qw)
  );
  await p.screenshot({ path: 'tools/tests/out/spl1-win.png' });
  // значок синхронизации вместо всплывающих «Сохранено» и сообщений сети
  const sy = await p.evaluate(() => {
    VTT.syncMark('ok', 'Лист сохранен');
    const d = document.getElementById('syncDot'),
      a = d && d.className;
    VTT.syncMark('bad', 'Нет связи с ведущим');
    return {
      ok: /ok/.test(a || ''),
      bad: /bad/.test(d.className),
      title: d.title,
      fixed: getComputedStyle(document.getElementById('saved') || document.body).display,
    };
  });
  ok(
    'значок синхронизации: зеленый — записано, красный — ошибка, сообщения в подсказке',
    sy.ok && sy.bad && /Нет связи/.test(sy.title) && /Лист сохранен/.test(sy.title),
    JSON.stringify(sy)
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`spl1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
