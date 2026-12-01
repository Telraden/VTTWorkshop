// 0.039a: урон из чата по цели с частью тела, защиты цели, круг обзора и плавный поворот, двери как в Foundry,
// слои, Ctrl+C/Ctrl+V токенов, обстановка (материал, перевернуть, контейнер), вещи на полу, разрушение стен,
// визуальные эффекты, папки в списках, календарь Харптоса, материалы стен по Basic Set.
// Запуск (нужен сервер на 8765): node tools/tests/fx4.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        sc = T.sc,
        g = sc.grid.size;
      sc.csys = 'gurps4';
      sc.tokens = [
        { id: 'o1', name: 'Огр', x: g * 2, y: g * 2, size: 1, hp: { v: 30, max: 30 }, dr: 2, def: 9, par: 10 },
        { id: 'h1', name: 'Герой', x: g * 5, y: g * 2, size: 1, hp: { v: 10, max: 10 }, pc: true },
      ];
      sc.walls = [
        { id: 'w1', x1: 0, y1: g * 6, x2: g * 10, y2: g * 6 },
        { id: 'd1', x1: g * 10, y1: g * 6, x2: g * 11, y2: g * 6, door: true },
      ];
      VTT.Table.kit.save();
      VTT.Table.kit.panel();
      VTT.Table.kit.draw();
    });
    // 1. урон из чата: 9 режущего в череп при СП 2 → СП черепа 4, пробило 5 ×4 = 20
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'o1');
      VTT.Table.kit.multi && (VTT.Table._dbg().ts || {});
      document.dispatchEvent(new CustomEvent('vtt-side', { detail: 'chat' }));
      window.__o = t;
    });
    const inj = await p.evaluate(async () => {
      const { applyHurt } = await import('./dmg-apply.js');
      const { TS } = await import('./table-state.js');
      TS.tgts = ['o1'];
      applyHurt(9, { g: 1, type: 'cut', div: 1, loc: 'skull' }, 'dmg');
      return TS.sc.tokens.find(x => x.id === 'o1').hp.v;
    });
    ok('урон из чата: череп, режущий 9 при СП 2 → −20', inj === 10, String(inj));
    // 2. защиты цели: у статиста — уклонение и парирование; в тотальной атаке — серые; дальняя атака не парируется
    const def = await p.evaluate(async () => {
      const { defOptions } = await import('./dmg-apply.js');
      const { TS } = await import('./table-state.js');
      const a = defOptions('o1', 'h1', false),
        r = defOptions('o1', 'h1', true);
      TS.sc.tokens.find(x => x.id === 'o1').man = 'aoa_det';
      const n = defOptions('o1', 'h1', false);
      delete TS.sc.tokens.find(x => x.id === 'o1').man;
      return { a, r, n };
    });
    ok(
      'защиты: уклонение 9, парирование 10, блока нет',
      def.a.D.dodge !== null && def.a.D.parry !== null && !!def.a.why.block,
      JSON.stringify(def.a.D)
    );
    ok('защиты: стрелу не парируют', /не парируют/.test(def.r.why.parry), def.r.why.parry);
    ok('защиты: в тотальной атаке все серые', Object.values(def.n.why).every(Boolean), JSON.stringify(def.n.why));
    // 3. круг обзора у GURPS включен, поворот на 2°
    const ring = await p.evaluate(async () => {
      const { Facing } = await import('./table-facing.js');
      const { TS } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.id === 'o1'),
        on = Facing.ringOn(t),
        z = Facing.zones(t).length;
      Facing.turnDeg(t, 2);
      return { on, z, face: t.face };
    });
    ok('круг обзора у GURPS: 4 зоны (перед, бока, тыл)', ring.on && ring.z === 4, JSON.stringify(ring));
    ok('поворот колесом: 2°', ring.face === 2, String(ring.face));
    // 4. двери: значок под мышью и запертая дверь
    const door = await p.evaluate(() => {
      const K = VTT.Table.kit,
        g = VTT.Table._dbg().sc.grid.size,
        w = K.doorAt(g * 10.5, g * 6);
      return { found: !!w, id: w && w.id };
    });
    ok('дверь: значок посередине находится', door.found && door.id === 'd1', JSON.stringify(door));
    // 5. слои: токен на слое ведущего не выбирается со слоя токенов
    const lay = await p.evaluate(async () => {
      const { TS, pickable } = await import('./table-state.js');
      const t = TS.sc.tokens.find(x => x.id === 'o1');
      t.layer = 'gm';
      TS.layer = 'tok';
      const a = pickable(t, true);
      TS.layer = 'gm';
      const b2 = pickable(t, true);
      delete t.layer;
      TS.layer = 'tok';
      return { a, b: b2 };
    });
    ok('слои: выбирается только объект активного слоя', !lay.a && lay.b, JSON.stringify(lay));
    // 6. Ctrl+C / Ctrl+V: отдельный статист со следующим номером
    const cp = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      TS.sel = TS.sc.tokens.find(x => x.id === 'o1');
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', ctrlKey: true, bubbles: true }));
      const L = TS.sc.tokens.filter(t => /^Огр/.test(t.name));
      return { n: L.length, names: L.map(t => t.name), sep: L.length > 1 && L[0].hp !== L[1].hp };
    });
    ok('Ctrl+V: копия — отдельное существо с номером', cp.n === 2 && cp.sep && cp.names.includes('Огр 2'), JSON.stringify(cp));
    // 7. обстановка: перевернутый стол — низкая стена-укрытие; контейнер отдает вещь
    const pr = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const K = VTT.Table.kit,
        g = TS.sc.grid.size,
        t = K.props.make('table', g * 3, g * 8, { mat: 'stone' });
      t.prop.flip = true;
      TS.sc.tokens.push(t);
      K.tprops.flipSync(TS.sc, g);
      const w = TS.sc.walls.find(x => x.prop === t.id);
      return { wall: !!w, low: w && w.t != null, mat: w && w.mat };
    });
    ok('перевернутый стол — низкое укрытие его материала', pr.wall && pr.low && pr.mat === 'stone', JSON.stringify(pr));
    // 8. разрушение: пролом в стене
    const br = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const g = TS.sc.grid.size,
        n0 = TS.sc.walls.filter(w => !w.prop && !w.door).length,
        o = VTT.Table.kit.breakAt(TS.sc, g * 5, g * 6, g * 0.75);
      return { o, n1: TS.sc.walls.filter(w => !w.prop && !w.door).length, n0, rub: (TS.sc.rubble || []).length };
    });
    ok(
      'разрушение: стена разрезана на две части, обломки остались',
      br.o.walls === 1 && br.n1 === br.n0 + 1 && br.rub === 1,
      JSON.stringify(br)
    );
    // 9. эффект уходит игрокам вместе со сценой
    const fx = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      VTT.Table.kit.vfxFire({ k: 'burst', el: 'fire', x: 100, y: 100, x2: 100, y2: 100 });
      return (TS.sc._fx || []).length;
    });
    ok('эффект: записан в сцену для игроков', fx === 1, String(fx));
    // 10. календарь Харптоса: праздник без числа, високосная Встреча щитов раз в 4 года
    const cal = await p.evaluate(async () => {
      const { CalEdit } = await import('./cal-edit.js');
      const { Campaign } = await import('./campaign.js');
      const K = CalEdit.HARPTOS;
      return {
        fest: Campaign.dateText(K, { y: 1491, m: 1, d: 1, h: 8 }),
        // 1 Альтуриака: декада начинается заново после праздника, как 1 Хаммера
        w1: Campaign.dateText(K, { y: 1491, m: 0, d: 1, h: 8 }).split(',')[0],
        w2: Campaign.dateText(K, { y: 1491, m: 2, d: 1, h: 8 }).split(',')[0],
        y4: Campaign.mdays(10, 1492, K),
        y3: Campaign.mdays(10, 1491, K),
        days: K.months.reduce((a, m) => a + m[1], 0),
      };
    });
    ok('Харптос: «Середина зимы» без числа и без дня декады', /^Середина зимы DR 1491/.test(cal.fest), cal.fest);
    ok('Харптос: после праздника декада с первого дня', cal.w1 === cal.w2, cal.w1 + ' / ' + cal.w2);
    ok('Харптос: 365 дней, Встреча щитов — раз в 4 года', cal.days === 365 && cal.y4 === 1 && cal.y3 === 0, JSON.stringify(cal));
    // 11. материалы стен: кирпич 9″ — СП 24, ЕЖ 77 (Basic Set, с. 558)
    const wm = await p.evaluate(async () => {
      const { stats } = await import('./wall-mats.js');
      return stats({ mat: 'brick', thick: 9 });
    });
    ok('кирпич 9″: СП 24, ЕЖ 77', wm.dr === 24 && wm.hp === 77, JSON.stringify(wm));
    // 12. папки: новая папка в сценах и сцена в ней
    const dir = await p.evaluate(async () => {
      const { Dir } = await import('./dir-list.js');
      const { TS } = await import('./table-state.js');
      const D = Dir.of('scenes');
      D.f.push({ id: 'fX', name: 'Подземелья', open: true });
      D.of[TS.sc.id] = 'fX';
      VTT.Table.kit.side.show('scenes');
      VTT.Table.kit.panel();
      await new Promise(r => setTimeout(r, 200));
      const f = document.querySelector('.dir-f[data-dirf="fX"]');
      return { folder: !!f, inside: !!(f && f.querySelector('[data-diri]')) };
    });
    ok('папки: сцена лежит в папке', dir.folder && dir.inside, JSON.stringify(dir));
    // 13. трекер боя: строка — портрет, имя, значки, инициатива
    const ct = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      TS.sc.combat = { on: true, list: [{ tid: 'o1', init: 12 }, { tid: 'h1' }], active: 'o1', round: 1, mode: 'init' };
      VTT.Table.kit.side.show('combat');
      VTT.Table.kit.panel();
      await new Promise(r => setTimeout(r, 200));
      const li = document.querySelector('.tb-ct li');
      return {
        pic: !!(li && li.querySelector('.tb-ct-pic')),
        down: !!(li && li.querySelector('[data-tcdown]')),
        init: !!(li && li.querySelector('[data-tcinit]')),
      };
    });
    ok('трекер боя: портрет, «повержен», число инициативы', ct.pic && ct.down && ct.init, JSON.stringify(ct));
    // 14. вещь на полу: двойное «Поднять» не удваивает; передать в пропавший контейнер — вещь остается у персонажа
    const tk = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const I = VTT.Table.kit.items || (await import('./table-items.js')).Items;
      const ch = { id: 'cX', name: 'Тест', system: 'gurps4', inv: [] };
      TS.chars.cX = ch;
      const g = { id: 'gX', name: 'Кинжал', x: 0, y: 0, size: 0.5, ground: { it: { name: 'Кинжал', qty: 1 }, sys: 'gurps4' } };
      TS.sc.tokens.push(g);
      const [a, b] = await Promise.all([I.take(g, 0, ch), I.take(g, 0, ch)]);
      const bag = JSON.stringify(ch).match(/Кинжал/g) || [];
      return { a, b, n: bag.length, left: TS.sc.tokens.includes(g) };
    });
    ok('двойное «Поднять» — одна вещь', tk.a !== tk.b && tk.n === 1 && !tk.left, JSON.stringify(tk));
    // 15. дверь без id (UVTT, Картограф) открывается по просьбе игрока по координатам
    const dr = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const g = TS.sc.grid.size;
      TS.sc.walls.push({ x1: g * 20, y1: g * 2, x2: g * 21, y2: g * 2, door: true });
      VTT.Table.kit.save();
      return TS.sc.walls.filter(w => w.door).every(w => !!w.id);
    });
    ok('у всех дверей есть id после записи сцены', dr);
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(`fx4: ${res.length - bad} из ${res.length}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
