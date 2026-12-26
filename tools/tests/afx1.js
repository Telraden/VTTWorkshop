// Эффекты атак сами (table-autofx.js; решение автора 26.12.2026 по Automated Animations «1 да»): вид по оружию, цвет по типу
// урона, попадание и промах, атака со стола и бросок из листа, скрытый токен, настройка, метка по сети, рисование всех видов.
// Запуск: сервер на 8765, node tools/tests/afx1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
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
  const ev = (f, a) => p.evaluate(f, a);
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    const S = await VTT.Sys.get('gurps4'),
      E = VTT.Sys.eng(S),
      c = { id: 'afx-h', name: 'Бруно', system: 'gurps4', data: E.blank(S) };
    for (const [k, t] of [['skills', 'skill']]) void [k, t];
    E.take(S, c, { raw: S.lib.skills.find(e => e.name === 'Knife'), type: 'skill' });
    c.data.skills.at(-1).points = 24;
    E.take(S, c, { raw: S.lib.equipment.find(e => e.name === 'Large Knife'), type: 'item' });
    await api.charSave(c);
    await go('table');
    await Z(1200);
    await VTT.Table.addExternal({ charId: 'afx-h', name: 'Бруно' });
    await VTT.Table.addExternal({ name: 'Орк' });
    await Z(500);
    const { TS } = await import('./table-state.js'),
      { AutoFx } = await import('./table-autofx.js'),
      { Vfx } = await import('./table-vfx.js');
    Object.assign(window, { TS, AutoFx, Vfx });
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (4 + i * 2)), (t.y = g * 4)));
    [window.A, window.B] = TS.sc.tokens;
    B.hp = { v: 40, max: 40 };
    B.side = 'foe';
    window.LAST = () => (TS.sc._fx || []).at(-1);
    window.TRY = (a, hit = true) => (AutoFx.strike(A, B, a, hit), LAST());
  });
  const kinds = await ev(() => [
    TRY({ type: 'cut', name: 'Axe' }),
    TRY({ type: 'imp', name: 'Spear' }),
    TRY({ type: 'cr', name: 'Mace' }),
    TRY({ type: 'imp', name: 'Longbow', ranged: true }),
    TRY({ type: 'pi', name: 'Auto Pistol', ranged: true, shots: 3 }),
    TRY({ type: 'Slashing', name: 'Longsword' }),
    TRY({ type: 'fire', name: 'Torch' }),
    TRY({ type: '1d6 cold', name: 'Ice claws' }),
  ].map(e => [e.k, e.el, e.n, e.h])); // prettier-ignore
  ok(
    'вид по оружию, цвет по урону',
    JSON.stringify(kinds.map(x => x[0] + ':' + x[1])) ===
      JSON.stringify([
        'slash:steel',
        'thrust:steel',
        'blunt:steel',
        'arrow:steel',
        'shot:steel',
        'slash:steel',
        'blunt:fire',
        'blunt:frost',
      ]) && kinds[4][2] === 3,
    kinds
  );
  let r = await ev(() => {
    const T = VTT.Table.kit,
      [x, y] = T.tc(B),
      h = TRY({ type: 'imp', name: 'Longbow', ranged: true }),
      m = TRY({ type: 'imp', name: 'Longbow', ranged: true }, false),
      g = TS.sc.grid.size;
    return { hit: [h.x2 === x, h.y2 === y, h.h], miss: [m.h, Math.abs(m.y2 - y) > g * 0.5, m.x2 > x] };
  });
  ok('попал — в цель, промах — мимо', r.hit.every(Boolean) && r.miss[0] === 0 && r.miss[1] && r.miss[2], r);
  r = await ev(() => {
    const k0 = TS.sc._fx.length;
    A.hidden = true;
    AutoFx.strike(A, B, { type: 'cut', name: 'Axe' }, true);
    A.hidden = false;
    return { d: TS.sc._fx.length - k0, busy: Vfx.busy() };
  });
  ok('скрытый токен: игрокам эффект не уходит, у ведущего играет', r.d === 0 && r.busy, r);
  // настоящая атака со стола и бросок из листа
  r = await ev(async () => {
    const { bus } = await import('./reg.js'),
      got = [];
    bus.on('strike', e => void got.push([e.att.id === A.id, e.tgt.id === B.id, e.hit]));
    TS.sel = A;
    TS.tgts = [B.id];
    A.tgt = B.id;
    TS.sc._fx = [];
    await VTT.Table.kit.attack(A, 0);
    await Z(200);
    const t = (LAST() || {}).k;
    TS.sc._fx = [];
    bus.emit('roll', {
      spec: { tgt: B.id, atk: 'x', cid: 'afx-h', tags: ['atk'], title: 'Large Knife: удар', hurt: { type: 'cut' } },
      v: 'успех',
    });
    const s = (LAST() || {}).k;
    TS.sc._fx = [];
    bus.emit('roll', { spec: { tgt: B.id, cid: 'afx-h', tags: ['dmg'], title: 'Урон' }, v: '' });
    return { got, t, s, dmg: TS.sc._fx.length };
  });
  ok('атака со стола дает эффект', r.got.length === 1 && r.got[0][0] && r.got[0][1] && ['slash', 'thrust'].includes(r.t), r);
  ok('бросок атаки из листа дает эффект, бросок урона — нет', r.s === 'slash' && r.dmg === 0, r);
  r = await ev(() => {
    VTT.Qol.set('autoFx', false);
    TS.sc._fx = [];
    const x = AutoFx.strike(A, B, { type: 'cut' }, true);
    VTT.Qol.set('autoFx', true);
    return { x, n: TS.sc._fx.length };
  });
  ok('настройка выключает эффекты', r.x === null && r.n === 0, r);
  r = await ev(() => {
    const k0 = TS.sc._fx.length,
      m0 = TS.marks.length;
    VTT.Table.mark({ x: 1, y: 1, fx: { k: 'arrow', el: '<b>', x: 'a', y: 5, x2: 400, y2: 400, n: 99, h: 1 } });
    VTT.Table.mark({ x: 1, y: 1, fx: { k: 'constructor', x: 1 } });
    return { fx: TS.sc._fx.length - k0, marks: TS.marks.length - m0, busy: Vfx.busy() };
  });
  ok('эффект из сети: играет здесь, метки не ставит, чужое не пускает', r.fx === 0 && r.marks === 0 && r.busy, r);
  // все виды рисуются без ошибок
  await p.waitForTimeout(1700);
  for (const [k, a] of Object.entries({
    slash: { type: 'cut', name: 'Axe' },
    thrust: { type: 'imp', name: 'Spear' },
    blunt: { type: 'fire', name: 'Torch' },
    arrow: { type: 'imp', name: 'Longbow', ranged: true },
    shot: { type: 'pi', name: 'Auto Pistol', ranged: true, shots: 3 },
  })) {
    await ev(a => (TRY(a), 1), a);
    await p.waitForTimeout(110);
    const x = await ev(() => Vfx.busy());
    if (SH) {
      const c = await ev(() => {
        const q = TS.cv.getBoundingClientRect(),
          [x, y] = VTT.Table.kit.tc(A);
        return [q.left + x * TS.view.s + TS.view.x, q.top + y * TS.view.s + TS.view.y];
      });
      await p.screenshot({ path: `${SH}/afx-${k}.png`, clip: { x: c[0] - 80, y: c[1] - 100, width: 320, height: 200 } });
    }
    ok('рисуется: ' + k, x);
    await p.waitForTimeout(500);
  }
  await p.waitForTimeout(1500);
  ok('эффекты догорели, кадры остановились', !(await ev(() => Vfx.busy())));
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
