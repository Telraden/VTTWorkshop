// Головоломки-замки (puzzle*.js, table-puz.js; решение автора 26.12.2026 по Puzzle Locks): правила девяти видов, окна, тайна, игрок.
// Запуск: сервер на 8765, node tools/tests/puz1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const { forPlayers } = require('../../net-view.js');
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
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  // ---------- правила ----------
  let r = await ev(async () => {
    const K = await import('./puzzle-kinds.js'),
      mk = (k, o) => K.build({ k, o: { ...K.KINDS[k].def, ...o } }, 'x'),
      out = {};
    const code = mk('code', { code: '48-15' });
    out.code = K.check(code, '4815') && !K.check(code, '4816') && code.pub.n === 4 && !JSON.stringify(code.pub).includes('4815');
    const cr = mk('cryptex', { word: 'Ёлка' });
    out.cryptex = K.check(cr, 'елка') && !K.check(cr, cr.pub.start);
    out.sudoku = [4, 6, 9].every(q => {
      const z = mk('sudoku', { n: q, lvl: 'hard' }),
        s = [];
      return (
        K.solve([...z.pub.given], q, 2, s) === 1 && s.join('') === z.ans && z.pub.given.includes(0) && !K.check(z, z.pub.given.join(''))
      );
    });
    // тумблеры: перебор нажатий всегда находит решение
    out.levers = Array.from({ length: 30 }, () => mk('levers', { n: 6 })).every(z => {
      for (let m = 0; m < 64; m++) {
        const s = [...z.pub.start];
        for (let i = 0; i < 6; i++) if (m & (1 << i)) for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < 6) s[j] ^= 1;
        if (K.check(z, s.join(''))) return true;
      }
      return false;
    });
    // пятнашки: четность перестановки — собирается
    out.fifteen = Array.from({ length: 30 }, (_, i) => mk('fifteen', { n: 3 + (i % 2) })).every(z => {
      const s = z.pub.start,
        q = z.pub.n,
        a = s.filter(Boolean);
      let inv = 0;
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) inv++;
      const row = q - Math.floor(s.indexOf(0) / q);
      return (q % 2 ? inv % 2 === 0 : (inv + row) % 2 === 1) && !K.check(z, s.join(','));
    });
    const ring = mk('rings', { n: 4, link: true });
    out.rings = ring.pub.start.some(Boolean) && K.check(ring, '0,0,0,0') && !K.check(ring, ring.pub.start.join());
    const le = mk('letters', { text: 'Г[о]л[о]с' });
    out.letters = K.check(le, 'ОО') && !K.check(le, 'ОА') && le.pub.cells.filter(x => x === 0).length === 2;
    const no = mk('notes', { mel: 'До Ми 5', hear: false });
    out.notes = K.check(no, '024') && !K.check(no, '042') && no.pub.mel === null;
    const pa = mk('pairs', { rows: 'солнце = день\nлуна = ночь\nсвеча = ночь' }),
      right = pa.ans.split('\n'),
      used = [];
    const ans = right.map(w => (used.push(pa.pub.r.findIndex((x, i) => x === w && !used.includes(i))), used[used.length - 1]));
    out.pairs = K.check(pa, ans.join()) && !K.check(pa, [...ans].reverse().join() === ans.join() ? '9,9,9' : '0,0,0');
    out.err = ['code', 'cryptex', 'letters', 'notes', 'pairs'].every(k => {
      try {
        mk(k, {});
        return false;
      } catch (e) {
        return !!e.message;
      }
    });
    return out;
  });
  for (const [k, v] of Object.entries(r)) ok('правила: ' + k, v);
  // ---------- стол ----------
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    const S = await api.sysGet('gurps4');
    await api.charSave({ id: 'cA', name: 'Рысь', system: 'gurps4', data: VTT.GURPS4.blank(S) });
    await go('table');
    await Z(1200);
    window.TS = (await import('./table-state.js')).TS;
    window.T = VTT.Table.kit;
    const g = TS.sc.grid.size;
    await T.need(['cA']);
    TS.sc.tokens = [
      { id: 'a', name: 'Рысь', charId: 'cA', size: 1, x: g * 3, y: g * 3, vision: {}, light: {} },
      { id: 'box', name: 'Ларец', size: 1, x: g * 8, y: g * 3, cont: true, items: [{ it: { name: 'Рубин', qty: 1 }, sys: 'gurps4' }], loot: [{ name: 'Жемчуг', qty: 2 }], vision: {}, light: {} }, // prettier-ignore
    ];
    TS.sc.walls = [{ id: 'dr', x1: g * 5, y1: g * 3, x2: g * 5, y2: g * 4, door: true, locked: true }];
    TS.sc.notes = [{ id: 'nt', x: g * 10, y: g * 6, title: 'Свиток', text: 'Клад под дубом', gm: false }];
    T.save();
    T.fit();
    TS.sel = null;
    TS.selWall = TS.sc.walls[0];
    T.setTool('walls');
    TS.selWall = TS.sc.walls[0];
    T.panel();
    T.draw();
    await Z(300);
  });
  await p.click('[data-tpuz="d:dr"]');
  await p.waitForTimeout(500);
  await p.fill('[data-pzo="code"]', '1207');
  await p.fill('[data-pzb="title"]', 'Замок часовщика');
  await p.fill('[data-pzb="hint"]', 'День и месяц коронации');
  await p.fill('[data-pzb="max"]', '3');
  if (SH) await p.screenshot({ path: SH + '/puz-edit.png' });
  await p.click('[data-pzsave]');
  await p.waitForTimeout(400);
  ok('ведущий ставит головоломку на дверь', await ev(() => TS.sc.walls[0].puz.ans === '1207' && TS.sc.walls[0].locked));
  await ev(() => {
    T.setTool('select');
    T.draw();
  });
  const at = await ev(() => {
    const q = TS.cv.getBoundingClientRect(),
      g = TS.sc.grid.size;
    return [q.left + 5 * g * TS.view.s + TS.view.x, q.top + 3.5 * g * TS.view.s + TS.view.y];
  });
  await p.mouse.click(...at);
  await p.waitForTimeout(500);
  const type = async s => {
    for (const c of s) await p.click(`.pz-keys [data-k="${c}"]`);
    await p.click('[data-pz="go"]');
    await p.waitForTimeout(350);
  };
  await type('1111');
  r = await ev(() => ({ t: TS.sc.walls[0].puz.tries, s: document.querySelector('.pz-st').textContent }));
  ok('щелчок по двери — окно; неверный ответ тратит попытку', r.t === 1 && /Не подошло.*2/.test(r.s), r);
  if (SH) await p.screenshot({ path: SH + '/puz-code.png' });
  await type('1207');
  r = await ev(() => [TS.sc.walls[0].puz.done, TS.sc.walls[0].locked, TS.sc.walls[0].open]);
  ok('верный — дверь открыта', r[0] === true && !r[1] && r[2] === true, r);
  await p.waitForTimeout(1300);
  ok('окно закрылось', await ev(() => !document.querySelector('#mdl')));
  // ---------- тайна и игрок ----------
  r = await ev(async () => {
    const K = await import('./puzzle-kinds.js'),
      mk = (k, o, x = {}) => K.build({ k, o: { ...K.KINDS[k].def, ...o }, ...x }, 'z' + k);
    TS.sc.walls[0] = { ...TS.sc.walls[0], locked: true, open: false, puz: mk('code', { code: '5566' }, { max: 2 }) };
    TS.sc.tokens[1].puz = mk('cryptex', { word: 'ДУБ' });
    TS.sc.notes[0].puz = mk('letters', { text: 'к[о]т' });
    return JSON.parse(JSON.stringify({ scene: TS.sc }));
  });
  let q = forPlayers(r),
    js = JSON.stringify(q);
  ok('ответы и закрытое содержимое игрокам не уходят', !/5566|ДУБ|Рубин|Жемчуг|Клад/.test(js) && q.scene.tokens[1].puz.pub.n === 3 && q.scene.walls[0].puz.k === 'code', js); // prettier-ignore
  r = await ev(async () => {
    const { zoneAsk } = await import('./net-zone.js'),
      g = TS.sc.grid.size,
      w = TS.sc.walls[0],
      ask = async (ref, z, ans) => (zoneAsk({ id: `puz:${ref}:${z.id}`, ans, charId: 'cA', name: 'Игрок', sid: TS.sc.id }), await Z(250));
    const o = {};
    await ask('d:dr', w.puz, '5566');
    o.far = !!w.puz.done;
    TS.sc.tokens[0].x = g * 4;
    await ask('d:dr', w.puz, '0000');
    await ask('d:dr', w.puz, '0001');
    await ask('d:dr', w.puz, '5566');
    o.jam = [w.puz.tries, !!w.puz.done];
    w.puz.tries = 0;
    await ask('d:dr', w.puz, '5566');
    o.done = !!w.puz.done && w.open;
    await ask('n:nt', TS.sc.notes[0].puz, 'о');
    o.note = TS.sc.notes[0].puz.done;
    VTT.TableItems.netTake('box', 0, 'cA', 'Игрок');
    await Z(150);
    o.box = TS.sc.tokens[1].items.length;
    return { o, pub: JSON.parse(JSON.stringify({ scene: TS.sc })) };
  });
  ok('игрок издалека не решает, после предела попыток замок заклинен', !r.o.far && r.o.jam.join() === '2,false', r.o);
  ok('ответ игрока открывает; текст заметки становится виден', r.o.done && r.o.note && JSON.stringify(forPlayers(r.pub)).includes('Клад'), r.o); // prettier-ignore
  ok('из запертого головоломкой контейнера вещь не взять', r.o.box === 1, r.o);
  // ---------- поля всех видов: решить руками ----------
  r = await ev(async () => {
    const K = await import('./puzzle-kinds.js'),
      U = await import('./puzzle-ui.js'),
      el = document.createElement('div'),
      mk = (k, o) => K.build({ k, o: { ...K.KINDS[k].def, ...o } }, 'u' + k),
      out = {};
    document.body.appendChild(el);
    const run = async (k, z, f) => {
      let got = null;
      U.draw(el, z, v => (got = v));
      await f(z);
      await Z(450);
      out[k] = K.check(z, got) || got;
    };
    const cl = s => el.querySelector(s).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await run('rings', mk('rings', { n: 3, link: true }), z => {
      const a = [...z.pub.start];
      for (let i = 0; i < 3; i++)
        while (a[i]) {
          cl(`[data-r="${i}"]`);
          a[i] = (a[i] + 1) % 12;
          if (i < 2) a[i + 1] = (a[i + 1] + 1) % 12;
        }
    });
    await run('levers', mk('levers', { n: 5 }), z => {
      for (let m = 0; m < 32; m++) {
        const s = [...z.pub.start];
        for (let i = 0; i < 5; i++) if (m & (1 << i)) for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < 5) s[j] ^= 1;
        if (s.every(Boolean)) return [0, 1, 2, 3, 4].forEach(i => m & (1 << i) && cl(`[data-i="${i}"]`));
      }
    });
    await run('sudoku', mk('sudoku', { n: 4 }), z =>
      z.pub.given.forEach((v, i) => {
        if (v) return;
        cl(`[data-i="${i}"]`);
        cl(`[data-v="${z.ans[i]}"]`);
      })
    );
    const f = mk('fifteen', { n: 3 });
    f.pub.start = [1, 2, 3, 4, 5, 6, 7, 0, 8];
    await run('fifteen', f, () => cl('[data-i="8"]'));
    await run('notes', mk('notes', { mel: '1 3 5' }), () => [0, 2, 4].forEach(i => cl(`[data-i="${i}"]`)));
    await run('letters', mk('letters', { text: 'к[о]т и к[и]т' }), () => {
      el.querySelectorAll('.pz-ch').forEach((x, i) => (x.value = 'ои'[i]));
      cl('[data-pz]');
    });
    await run('pairs', mk('pairs', { rows: 'а = 1\nб = 2\nв = 3' }), z =>
      z.ans.split('\n').forEach((w, i) => {
        cl(`[data-l="${i}"]`);
        cl(`[data-r="${z.pub.r.indexOf(w)}"]`);
      })
    );
    const c = mk('cryptex', { word: 'КОТ' });
    await run('cryptex', c, z => {
      [...'КОТ'].forEach((q, i) => {
        while (el.querySelectorAll('.pz-wheel b')[i].textContent !== q) cl(`[data-w="${i}"][data-d="1"]`);
      });
      cl('[data-pz]');
      void z;
    });
    el.remove();
    return out;
  });
  for (const [k, v] of Object.entries(r)) ok('поле решается: ' + k, v === true, v);
  if (SH)
    for (const [k, o] of Object.entries({
      cryptex: { word: 'РАССВЕТ' },
      rings: { n: 5 },
      levers: { n: 6 },
      fifteen: { n: 4 },
      sudoku: { n: 9 },
      letters: { text: 'Г[о]вори, друг, и вх[о]ди' },
      notes: { mel: '1 3 5 3' },
      pairs: { rows: 'солнце = день\nлуна = ночь\nогонь = зола' },
    })) {
      // prettier-ignore
      await ev(
        async ([k, o]) => {
          const K = await import('./puzzle-kinds.js');
          TS.sc.notes[0].puz = K.build({ k, hint: 'Подсказка для игроков', o: { ...K.KINDS[k].def, ...o } }, 's' + k);
          T.puz.play(TS.sc.notes[0]);
          await Z(500);
        },
        [k, o]
      );
      await p.locator('#mdl .mdl-b').screenshot({ path: `${SH}/puz-${k}.png` });
    }
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
