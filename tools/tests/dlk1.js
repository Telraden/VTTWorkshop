// Вид кубов (dice-look.js, dice-win.js; решение автора 26.12.2026 по Polyhedron): общий и свой у персонажа, материалы, цвет цифр
// и шрифт, цвет по типу урона, чужие броски своим видом. Запуск: сервер на 8765, node tools/tests/dlk1.js [--shots <папка>].
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 500)));
};
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => (localStorage.clear(), localStorage.setItem('vtt:d3test', '1')));
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    window.U = await import('./util.js');
    window.LK = await import('./dice-look.js');
    VTT.Qol.set('d3speed', 'turbo');
    VTT.Qol.set('d3mode', '2d');
    window.rl = async s => {
      let dl = '';
      document.addEventListener('vtt-roll', e => (dl = e.detail.dl), { once: true });
      U.rollAny(s);
      for (let i = 0; i < 60 && !(window.__vttD3 && window.__vttD3.busy()); i++) await Z(50);
      const l = window.__vttD3.last().look;
      window.__vttD3.stop();
      return { dl, look: l };
    };
    const S = await api.sysGet('gurps4');
    await api.charSave({ id: 'cA', name: 'Рысь', system: 'gurps4', data: VTT.GURPS4.blank(S) });
  });
  ok('при запуске окно вида не загружено', await ev(() => !window.__vttLazy.loaded().includes('diceWin')));
  let r = await ev(() => rl({ kind: 'expr', expr: '2d6' }));
  ok('без настроек — общий вид', r.look.color === '#1f6fb2' && r.look.mat === 'plastic' && r.dl === '#1f6fb2|plastic||sans', r);
  // окно: общий вид
  await ev(() => window.__vttLazy.need('diceWin').then(m => m.DiceWin.open()));
  await p.waitForSelector('.dwn [data-dw="mat"]');
  await p.click('[data-dw="mat"][data-v="marble"]');
  await p.click('[data-dw="color"][data-v="#16857e"]');
  await p.click('[data-dw="ink"][data-v="#e9c65a"]');
  await p.click('[data-dw="font"][data-v="serif"]');
  r = await ev(() => ['d3mat', 'd3color', 'd3ink', 'd3font'].map(k => VTT.Qol.get(k)).join());
  ok('окно меняет общий вид', r === 'marble,#16857e,#e9c65a,serif', r);
  if (SH) await p.screenshot({ path: SH + '/dl-win.png' });
  await p.keyboard.press('Escape');
  // свои кубы персонажа
  r = await ev(async () => {
    const c = await api.charLoad('cA');
    await go('char', { charId: 'cA', tab: 'sheet' });
    await Z(500);
    const m = await window.__vttLazy.need('diceWin');
    m.DiceWin.open(VTT.state ? VTT.state.char || c : c);
    await Z(500);
    return document.querySelector('[data-dwb]').hasAttribute('inert');
  });
  ok('у персонажа своих кубов сначала нет', r === true);
  await p.click('[data-dwon]');
  await p.click('[data-dw="mat"][data-v="wood"]');
  await p.click('[data-dw="color"][data-v="#7a4a26"]');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  r = await ev(async () => ({ c: (await api.charLoad('cA')).dice, own: await rl({ kind: 'gurps', target: 12, cid: 'cA', title: 'Скрытность' }), other: await rl({ kind: 'expr', expr: '1d6', who: 'Кто-то' }), q: VTT.Qol.get('d3mat') })); // prettier-ignore
  ok('вид сохранен у персонажа, общий не тронут', r.c.on && r.c.mat === 'wood' && r.q === 'marble', r);
  ok('бросок персонажа — его кубами, чужой — общими', r.own.look.mat === 'wood' && r.other.look.mat === 'marble', r);
  // урон
  r = await ev(async () => ({
    fire: await rl({ kind: 'expr', expr: '3d6', title: 'Урон: Огненный шар', cid: 'cA' }),
    burn: await rl({ kind: 'expr', expr: '3d6', title: 'Струя', hurt: { g: 1, type: 'burn' } }),
    cut: await rl({ kind: 'expr', expr: '2d6', title: 'Урон: Меч', hurt: { g: 1, type: 'cut' }, cid: 'cA' }),
    // «снаряд» — не яд
    ammo: await rl({ kind: 'expr', expr: '2d6', title: 'Урон: снаряд', cid: 'cA' }),
    off: (VTT.Qol.set('d3dmg', false), await rl({ kind: 'expr', expr: '3d6', title: 'Урон: Огненный шар', cid: 'cA' })),
  }));
  ok('урон огнем красит кубы, рубящий и снаряд — нет', r.fire.look.mat === 'glow' && r.burn.look.color === '#c8421a' && r.cut.look.mat === 'wood' && r.ammo.look.mat === 'wood', r); // prettier-ignore
  ok('выключено — кубы персонажа', r.off.look.mat === 'wood', r.off);
  // чужой бросок по сети
  r = await ev(async () => {
    const { Dice3D } = await window.__vttLazy.need('dice3d'),
      x = {
        parts: U.rollExpr ? U.rollExpr('2d6').parts : (await import('./util-dice.js')).rollExpr('2d6').parts,
        net: 1,
        dl: '#8a1c2b|gem||sans',
      },
      out = [];
    for (const [d, v] of [
      [x.dl, true],
      [x.dl, false],
      ['<b>|нет|x|y', true],
    ]) {
      // prettier-ignore
      VTT.Qol.set('d3their', v);
      await Dice3D.play({ ...x, dl: d });
      out.push(Dice3D.last().look.mat);
      Dice3D.stop();
    }
    return out;
  });
  ok('чужие кубы — их видом, выключено или мусор — своим', r.join() === 'gem,marble,marble', r);
  // запись чата несет вид
  r = await ev(async () => {
    for (let i = 0; i < 50; i++) {
      if (JSON.stringify((await api.kvGet('chat-log')) || '').includes('|wood|')) return true;
      await Z(100);
    }
    return false;
  });
  ok('вид кубов уходит с записью чата', r);
  // все материалы в 3D
  r = await ev(async () => {
    const { Dice3D } = await window.__vttLazy.need('dice3d'),
      out = {};
    VTT.Qol.set('d3mode', '3d');
    for (const m of Object.keys(LK.MATS)) {
      await Dice3D.test(`#1f6fb2|${m}||serif`);
      await Z(80);
      out[m] = Dice3D.last().mode + Dice3D.last().look.mat;
      Dice3D.stop();
    }
    return out;
  });
  ok('девять материалов рисуются через видеокарту', Object.entries(r).length === 9 && Object.entries(r).every(([k, v]) => v === '3d' + k), r); // prettier-ignore
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
