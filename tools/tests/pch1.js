// Замечания автора 27.12.2026: список «Персонажи» на столе — видимость папки целиком (и того, кого положили в нее потом),
// удаление персонажа с «Вернуть», у строки нет подсказки поверх списка; навык «Лук» или мушкет — сразу по расе (АвПП);
// стрелка направления — по линии шага; полоски токена в 3D не обрезаются сверху.
// Снимки — tools/tests/out/pch1-*.png. Нужен сервер на 8765
const { chromium } = require('playwright');
const path = require('path');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let n = 0,
  bad = 0;
const ok = (t, c, x = '') => {
  n++;
  if (!c) bad++;
  console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${c ? '' : ' ' + (typeof x === 'string' ? x : JSON.stringify(x))}`);
};
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const w of [1440, 390]) {
    const p = await b.newPage({ viewport: { width: w, height: w > 600 ? 900 : 800 } }),
      errs = [],
      W = ms => p.waitForTimeout(ms),
      shot = k => p.screenshot({ path: path.join(__dirname, 'out', `pch1-${w}-${k}.png`) });
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto(URL0);
    await W(1200);
    await p.evaluate(async () => {
      document.querySelector('#wnCard')?.remove();
      for (const k of ['ann', 'bob', 'cid'])
        await api.charSave({
          id: 'pch-' + k,
          name: 'Герой ' + k,
          system: 'gurps4',
          data: { attrs: {}, traits: [], skills: [], spells: [], equip: [] },
        });
      await VTT.go('table');
    });
    await W(1500);
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      window.__TS = TS;
      TS.store.dirs = {
        ...(TS.store.dirs || {}),
        actors: { f: [{ id: 'f1', name: 'Отряд', open: true }], of: { 'pch-ann': 'f1', 'pch-bob': 'f1' }, az: 0 },
      };
    });
    if (w < 600 && !(await p.isVisible('[data-ttab="actors"]'))) await p.click('[data-tui="right"]').catch(() => {});
    await p.evaluate(() => document.querySelector('[data-ttab="actors"]').click());
    await W(700);
    const acc = id => p.evaluate(async i => (await api.charLoad(i))?.netAccess || null, 'pch-' + id);
    ok(`${w}: у строки персонажа нет подсказки`, !(await p.$('.tb-actor[data-tip], .tb-actor[title]')));
    // видимость папки
    await p.evaluate(() => document.querySelector('[data-tactfacc="f1"]').click());
    await W(400);
    await shot('folder-access');
    await p.check('input[name="tacc"][value="all"]');
    await p.click('[data-taccok]');
    await W(600);
    ok(
      `${w}: папка видна всем — оба ее персонажа, третий прежний`,
      (await acc('ann'))?.mode === 'all' && (await acc('bob'))?.mode === 'all' && !(await acc('cid')),
      [await acc('ann'), await acc('bob'), await acc('cid')]
    );
    ok(`${w}: дверь папки подсвечена`, await p.$('[data-tactfacc="f1"].on'));
    await shot('list');
    // положили в папку — получил ее видимость
    await p.evaluate(async () => {
      const { Dir } = await import('./dir-list.js');
      window.__Dir = Dir;
      const el = document.querySelector('[data-tactor="pch-cid"]').closest('.dir-i, li'),
        f = document.querySelector('.dir-f'),
        dt = new DataTransfer(),
        ev = (t, e) => t.dispatchEvent(new DragEvent(e, { bubbles: true, cancelable: true, dataTransfer: dt }));
      const src = document.querySelector('[data-tactor="pch-cid"]');
      ev(src, 'dragstart');
      ev(f, 'dragover');
      ev(f, 'drop');
      ev(src, 'dragend');
      void el;
    });
    await W(700);
    ok(`${w}: персонаж, положенный в папку, получил ее видимость`, (await acc('cid'))?.mode === 'all', await acc('cid'));
    // удаление и «Вернуть»
    await p.evaluate(() => document.querySelector('[data-tactdel="pch-ann"]').click());
    await W(700);
    ok(`${w}: персонаж удален из списка`, !(await p.$('[data-tactor="pch-ann"]')) && !(await p.evaluate(() => api.charLoad('pch-ann'))));
    await p.click('.toast-undo');
    await W(700);
    ok(
      `${w}: «Вернуть» — персонаж снова в своей папке`,
      (await p.$('.dir-f [data-tactor="pch-ann"]')) && (await acc('ann'))?.mode === 'all'
    );
    if (w > 600) {
      // лук и мушкет
      const sk = await p.evaluate(async () => {
        const S = await VTT.Sys.get('avpp'),
          out = {};
        S.lib = S.lib || (await GURPS4.lib(S));
        for (const race of ['орк', 'дворф', 'гоблин']) {
          const d = {
            skMig: 1,
            origin: { race },
            traits: [],
            skills: [
              {
                id: 'x',
                name: 'Лук (дворфы и гоблины — Огнестрельное оружие (мушкет) ЛВ вместо Лука)',
                en: 'Bow',
                difficulty: 'dx/a',
                points: 4,
                tpl: 'class',
              },
            ],
          };
          GURPS4.fixBowRace(S, d);
          const q = d.skills[0];
          out[race] = [q.name, q.difficulty, q.points].join('|');
        }
        const syn = { skills: [{ id: 'z', name: 'Широкий меч', difficulty: 'dx/a', points: 1 }] };
        GURPS4.fixSkillSyn(S, syn);
        out.syn = [syn.skills[0].name, syn.skills[0].ru, (syn.skills[0].ruSrc || [])[0]].join('|');
        // импорт GCS: английское имя в name, русское с оговоркой в ru
        for (const race of ['эльф-крови', 'гоблин']) {
          const sk = {
            id: 'y',
            name: 'Bow',
            ru: 'Лук (дворфы и гоблины — Огнестрельное оружие (мушкет) ЛВ вместо Лука)',
            difficulty: 'dx/a',
            points: 4,
          };
          GURPS4.fixBowRace(S, { origin: { race }, skills: [sk] });
          out['gcs-' + race] = [sk.name, sk.ru || '', sk.points].join('|');
        }
        return out;
      });
      ok(
        'импорт GCS: оговорка убрана из русского имени',
        sk['gcs-эльф-крови'] === 'Bow|Лук|4' && sk['gcs-гоблин'] === 'Огнестрельное оружие (мушкет)||4',
        sk
      );
      ok('«Широкий меч» из файла — навык Палаша, прежнее название хранится', sk.syn === 'Broadsword|Палаш|Широкий меч', sk.syn);
      ok('орк — «Лук», очки прежние', sk.орк === 'Лук|dx/a|4', sk);
      ok(
        'дворф и гоблин — мушкет, ЛВ/Л',
        [sk.дворф, sk.гоблин].every(x => x === 'Огнестрельное оружие (мушкет)|dx/e|4'),
        sk
      );
      // стрелка: шаг в соседний гекс и на соседнюю клетку
      const f = await p.evaluate(async () => {
        const { Facing } = await import('./table-facing.js'),
          sc = __TS.sc,
          out = {};
        const t0 = { id: 'q', x: 0, y: 0, size: 1, face: 0 };
        for (const grid of ['hex', 'square']) {
          sc.grid.type = grid;
          out[grid] = [
            [100, 0],
            [50, 87],
            [100, 100],
          ].map(([x, y]) => {
            const t = { ...t0 };
            Facing.toward(t, 0, 0, x, y);
            return Math.round(t.face);
          });
        }
        return out;
      });
      console.log('стрелка:', JSON.stringify(f));
      ok('гексы: вправо — 90°, вниз-вправо — 150°', f.hex[0] === 90 && f.hex[1] === 150, f);
      ok('квадраты: по диагонали — 135°', f.square[2] === 135, f);
      // полоски в 3D
      await p.evaluate(async () => {
        const { Map3DTable } = await import('./map-3d-table.js');
        const sc = __TS.sc;
        sc.fog = false;
        sc.w = 700;
        sc.h = 500;
        const bars = { hp: { v: 2, max: 10 }, b2: { v: 10, max: 10 }, b3: { v: 4, max: 8 }, size: 1 };
        sc.tokens = [
          { id: 'a', name: 'А', x: 210, y: 210, side: 'ally', ...bars },
          { id: 'b', name: 'Б', x: 420, y: 210, side: 'enemy', fig: 'orc', ...bars },
        ];
        window.__M = Map3DTable;
        VTT.Table.kit.draw();
      });
      await p.click('.tb-3d [data-m3d]');
      await p.waitForFunction(() => __M._st() && __M._st().F, null, { timeout: 15000 });
      await W(3500);
      await shot('3d-bars');
      await p.evaluate(() => {
        __TS.sc.tokens[0].hp.v = 9;
        VTT.Table.kit.draw();
      });
      await W(800);
      await shot('3d-bars-2');
    }
    ok(`${w}: без ошибок страницы`, !errs.length, errs.join(' | '));
    await p.close();
  }
  await b.close();
  console.log(`pch1: ${n - bad} из ${n}`);
  process.exitCode = bad ? 1 : 0;
})();
