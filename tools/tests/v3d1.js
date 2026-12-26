// 3D-стол, вторая очередь (26.12.2026): этажи под открытым (3D и 2D), размытие, небо, «Следить», «Из глаз», силуэт за стеной,
// области заклинаний объемом, порог и высота, «Сразу в цели». Нужен сервер на 8765. Снимки — tools/tests/out/v3d1-*.png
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
      shot = k => p.screenshot({ path: path.join(__dirname, 'out', `v3d1-${w}-${k}.png`) });
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
    p.on('dialog', d => d.accept());
    await p.goto(URL0);
    await p.waitForTimeout(1200);
    await p.evaluate(() => {
      document.querySelector('#wnCard')?.remove();
      localStorage.removeItem('vtt:3d');
      localStorage.removeItem('vtt:tpl');
      VTT.go('table');
    });
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js'),
        { Map3DTable } = await import('./map-3d-table.js'),
        K = VTT.Table.kit,
        pic = f => {
          const c = document.createElement('canvas');
          c.width = 1400;
          c.height = 980;
          f(c.getContext('2d'));
          return c.toDataURL();
        },
        fill = (g, c, ...r) => ((g.fillStyle = c), g.fillRect(...r)),
        box = k =>
          [
            [280, 210, 1120, 210],
            [1120, 210, 1120, 770],
            [1120, 770, 280, 770],
            [280, 770, 280, 210],
          ].map((q, i) => ({ id: k + i, x1: q[0], y1: q[1], x2: q[2], y2: q[3] })),
        a = TS.sc;
      Object.assign(window, { __TS: TS, __M: Map3DTable, __sc: id => TS.store.scenes.find(s => s.id === id) });
      Object.assign(a, { w: 1400, h: 980, stack: 'Дом', floor: 0, name: 'Первый', fog: false, walls: box('a') });
      a.grid.size = 70;
      const copy = (id, floor, name) => ({ ...JSON.parse(JSON.stringify(a)), id, floor, name, tokens: [] }),
        up = copy('up', 1, 'Второй'),
        cel = copy('cel', -1, 'Подвал');
      a.map = pic(g => (fill(g, '#6b8a4a', 0, 0, 1400, 980), fill(g, '#8a6a48', 280, 210, 840, 560), g.clearRect(770, 420, 70, 70)));
      cel.map = pic(g => fill(g, '#304a80', 0, 0, 1400, 980));
      up.map = pic(g => (fill(g, '#a07a50', 280, 210, 840, 560), g.clearRect(560, 350, 280, 210)));
      const tok = (id, x, y, o) => ({ id, name: id, x: x * 70, y: y * 70, size: 1, side: 'ally', hp: { v: 9, max: 10 }, ...o });
      a.tokens = [tok('low', 9, 6, { fig: 'orc', side: 'enemy' })];
      up.tokens = [tok('hero', 5, 4, { fig: 'mage' }), tok('bat', 13, 8, { elev: 9 }), tok('rat', 14, 8)];
      TS.store.scenes.push(up, cel);
      TS.ui.below = true;
      K.goScene(up);
    });
    await p.waitForTimeout(700);
    // точка полотна 2D под точкой сцены
    const px = (x, y) =>
      p.evaluate(
        ([X, Y]) => {
          const V = __TS.view,
            d = devicePixelRatio;
          return [...__TS.ctx.getImageData(Math.round((X * V.s + V.x) * d), Math.round((Y * V.s + V.y) * d), 1, 1).data];
        },
        [x, y]
      );
    // точка сцены — в свободное место экрана
    const show = (x, y, k = 0.42) =>
      p
        .evaluate(
          ([X, Y, u]) => {
            const V = __TS.view,
              cv = __TS.cv;
            V.x = cv.clientWidth * (innerWidth > 600 ? 0.5 : 0.65) - X * V.s;
            V.y = cv.clientHeight * u - Y * V.s;
            if (__M._st()) __M._st().S.v.dirty = true;
            VTT.Table.kit.draw();
          },
          [x, y, k]
        )
        .then(() => p.waitForTimeout(250));
    await show(145, 145);
    let q = await px(145, 145);
    ok(`${w}: 2D — в прозрачном месте виден нижний этаж`, q[1] > q[0] && q[1] > q[2] + 20, q);
    await show(805, 455);
    q = await px(805, 455);
    ok(`${w}: 2D — сквозь два провала виден подвал`, q[2] > q[0] + 20, q);
    q = await p.evaluate(() => {
      const f = document.querySelector('.tb-fl'),
        R = [...f.children].map(z => z.getBoundingClientRect()),
        s = document.querySelector('.tb-sub').getBoundingClientRect(),
        r = f.getBoundingClientRect();
      return {
        one: Math.max(...R.map(z => z.top + z.height / 2)) - Math.min(...R.map(z => z.top + z.height / 2)),
        over: r.left < s.right && r.bottom > s.top && r.top < s.bottom,
        right: r.right,
      };
    });
    ok(`${w}: этажи одной строкой, не под панелью инструмента и на экране`, q.one < 6 && !q.over && q.right <= w, q);
    // 3D
    await p.click('.tb-3d [data-m3d]');
    await p.waitForFunction(() => __M._st() && __M._st().F, null, { timeout: 15000 });
    await p.waitForTimeout(1800);
    q = await p.evaluate(() => {
      const s = __M._st();
      return { n: s.F.length, vis: s.F.filter(f => f.root.visible).length, ids: s.F[0].ids(), walls: s.F[0].count().walls, up: s.P.ids() };
    });
    ok(`${w}: 3D — два этажа ниже, фигурка и стены на своем`, q.vis === 2 && q.ids.join() === 'low' && q.walls > 0 && q.up.length === 3, q);
    // цвет сцены 3D в точке карты на высоте up
    const at = (x, y, up) =>
      p.evaluate(
        ([X, Y, U]) => {
          const s = __M._st().S,
            g = s.R.getContext(),
            r = s.R.getPixelRatio(),
            [a, b] = s.project(X, Y, U),
            o = new Uint8Array(4);
          s.frame();
          g.readPixels(Math.round(a * r), Math.round((s.el.clientHeight - b) * r), 1, 1, g.RGBA, g.UNSIGNED_BYTE, o);
          return [...o];
        },
        [x, y, up]
      );
    await p.evaluate(() => __M._st().S.turn(0, 1));
    await show(145, 145);
    q = await at(145, 145, 0);
    ok(`${w}: 3D — двор первого этажа виден за краем второго`, q[1] > q[2] + 15, q);
    await shot('floors');
    await p.evaluate(() => ((__TS.ui.below = false), VTT.Table.kit.draw()));
    await p.waitForTimeout(300);
    ok(`${w}: без галочки нижних этажей нет`, await p.evaluate(() => __M._st().F.every(f => !f.root.visible)));
    // небо
    q = await p.evaluate(() => {
      const s = __M._st().S,
        d = s.scene.children.find(z => z.renderOrder === -10),
        r = [d.visible];
      s.sunAt(13);
      r.push(d.visible, d.material.uniforms.a.value.b > 0.4);
      s.sunAt(1);
      r.push(d.material.uniforms.a.value.b < 0.1);
      s.sunAt(null);
      return [...r, d.visible];
    });
    ok(`${w}: небо только у улицы, днем светлое, ночью темное`, q.join() === 'false,true,true,true,false', q);
    // следить
    const mid = id =>
      p.evaluate(i => {
        const t = __TS.sc.tokens.find(z => z.id === i),
          V = __TS.view;
        return Math.hypot((t.x + 35) * V.s + V.x - __TS.cv.clientWidth / 2, (t.y + 35) * V.s + V.y - __TS.cv.clientHeight / 2);
      }, id);
    const pick = id => p.evaluate(i => ((__TS.sel = __TS.sc.tokens.find(z => z.id === i)), VTT.Table.kit.draw()), id);
    await pick('rat');
    await p.waitForTimeout(700);
    ok(`${w}: без «Следить» камера стоит`, (await mid('rat')) > 40);
    await p.click('[data-m3="follow"]');
    await pick('hero');
    await p.waitForTimeout(900);
    ok(`${w}: «Следить» — камера над выбранным`, (await mid('hero')) < 2, await mid('hero'));
    await p.evaluate(() => {
      const c = __TS.sc.combat;
      Object.assign(c, { on: true, active: 'rat', list: [{ tid: 'hero' }, { tid: 'rat' }] });
      VTT.Table.kit.draw();
    });
    await p.waitForTimeout(900);
    ok(`${w}: «Следить» — камера ушла к тому, чей ход`, (await mid('rat')) < 2, await mid('rat'));
    await p.evaluate(() => ((__TS.sc.combat.on = false), (__TS.sc.combat.active = null), VTT.Table.kit.draw()));
    await p.click('[data-m3="follow"]');
    // из глаз
    await pick('hero');
    const cam = () =>
      p.evaluate(() => {
        const s = __M._st().S;
        return { eye: s.inEye(), y: s.cam.position.y, x: s.cam.position.x, pitch: s.v.pitch, zoom: __TS.view.s, ids: __M._st().P.ids() };
      });
    const c0 = await cam();
    await p.click('[data-m3="eye"]');
    await p.waitForTimeout(500);
    q = await cam();
    ok(
      `${w}: «Из глаз» — камера в голове героя, его фигурки не видно`,
      q.eye && Math.abs(q.x - 385) < 2 && q.y > 40 && q.y < 80 && !q.ids.includes('hero'),
      q
    );
    await shot('eye');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    q = await cam();
    ok(
      `${w}: Esc — прежний наклон и масштаб`,
      !q.eye && Math.abs(q.pitch - c0.pitch) < 0.01 && Math.abs(q.zoom - c0.zoom) < 0.001 && q.ids.includes('hero'),
      [c0, q]
    );
    // области
    q = await p.evaluate(() => {
      const K = VTT.Table.kit,
        T = { shape: 'circle', pts: [945, 595, 1100, 595] },
        L = o =>
          __TS.sc.tokens
            .filter(k => K.tpl.hits({ ...T, ...o }, k))
            .map(k => k.id)
            .join();
      const e = o =>
        K.tpl.hits(
          { shape: 'circle', pts: [1015 - 100, 595, 1015 - 10, 595], ...o },
          __TS.sc.tokens.find(k => k.id === 'rat')
        );
      return {
        flat: L({}),
        vol: L({ vol: 1, z: 0 }),
        high: L({ vol: 1, z: 9 }),
        part: [e({}), e({ part: 'touch' }), e({ part: '25' }), e({ part: '100' })],
      };
    });
    ok(
      `${w}: плоская область задевает и летящего, объемная — только своей высоты`,
      q.flat === 'bat,rat' && q.vol === 'rat' && q.high === 'bat',
      q
    );
    ok(`${w}: порог: край задевает только «хоть краем» и «на четверть»`, q.part.join() === 'false,true,true,false', q.part);
    await p.evaluate(() => {
      __TS.tool = 'measure';
      __TS.mShape = 'circle';
      __TS.mKeep = true;
      VTT.Table.kit.draw();
      document.querySelector('.tb-sub').morphHTML = VTT.Table.kit.subBar();
    });
    const has = await p.evaluate(() => ['part', 'el', 'auto', 'vol'].every(k => document.querySelector(`[data-tpo="${k}"]`)));
    ok(`${w}: настройки области есть в панели линейки`, has);
    if (has) {
      await p.evaluate(() => {
        const set = (k, v) => {
          const e = document.querySelector(`[data-tpo="${k}"]`);
          if (e.type === 'checkbox') e.checked = v;
          else e.value = v;
          e.dispatchEvent(new Event('change', { bubbles: true }));
        };
        set('el', 'fire');
        set('auto', true);
        set('vol', true);
      });
      ok(`${w}: «Объем» показывает поле высоты`, await p.evaluate(() => !!document.querySelector('[data-tpo="z"]')));
      // ставим область мышью вокруг крысы и летучей мыши
      await p.evaluate(() => (__M._st().S.v.pitch = 1.2));
      await show(1015, 595, 0.4);
      const S = await p.evaluate(() => {
        const r = __TS.cv.getBoundingClientRect(),
          f = (x, y) => {
            const q = __M._st().S.project(x, y);
            return [q[0] + r.left, q[1] + r.top];
          };
        return [f(1015, 595), f(1015, 595 - 105)];
      });
      await p.mouse.move(...S[0]);
      await p.mouse.down();
      await p.mouse.move(S[1][0], S[1][1] + 5, { steps: 4 });
      await p.mouse.move(...S[1], { steps: 2 });
      await p.mouse.up();
      await p.waitForTimeout(500);
      q = await p.evaluate(() => ({ t: (__TS.sc.templates || []).map(z => [z.el, z.vol, z.part]), g: __TS.tgts, v: __M._st().V.count() }));
      ok(
        `${w}: поставлена огненная область, крыса сразу в целях, летящего не задело`,
        JSON.stringify(q.t) === '[["fire",1,"mid"]]' && (q.g || []).join() === 'rat' && q.v === 1,
        q
      );
      await shot('fire');
      await p.click('[data-tmclr]').catch(() => 0);
      await p.waitForTimeout(400);
      ok(`${w}: «Убрать шаблоны» убирает и объем`, (await p.evaluate(() => __M._st().V.count())) === 0);
    }
    ok(`${w}: ошибок страницы нет`, !errs.length, errs.slice(0, 3));
    await p.close();
  }
  await b.close();
  console.log(`v3d1: ${n - bad} из ${n}${bad ? ' — ЕСТЬ ОШИБКИ' : ' OK'}`);
  process.exit(bad ? 1 : 0);
})();
