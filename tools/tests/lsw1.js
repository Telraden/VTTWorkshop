// Выключатели света и облики токена (table-lightsw.js, table-faces.js; решения автора 26.12.2026 по Lightswitch и Token Flip).
// Запуск: сервер на 8765, node tools/tests/lsw1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const { forPlayers } = require('../../net-view.js');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 500)));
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
    const S = await api.sysGet('gurps4');
    const pic = c => {
      const q = document.createElement('canvas');
      q.width = q.height = 32;
      const x = q.getContext('2d');
      x.fillStyle = c;
      x.fillRect(0, 0, 32, 32);
      return q.toDataURL();
    };
    window.pic = pic;
    await api.charSave({ id: 'cA', name: 'Рысь', system: 'gurps4', data: VTT.GURPS4.blank(S), portrait: pic('#a33'), looks: [{ id: 'lk', name: 'Зверь', img: pic('#3a3') }] }); // prettier-ignore
    await go('table');
    await Z(1200);
    window.TS = (await import('./table-state.js')).TS;
    window.T = VTT.Table.kit;
    const g = TS.sc.grid.size;
    await T.need(['cA']);
    TS.sc.tokens = [
      { id: 'a', name: 'Рысь', charId: 'cA', size: 1, x: g * 3, y: g * 3, vision: {}, light: {} },
      { id: 'b', name: 'Граф', size: 1, x: g * 12, y: g * 3, img: pic('#33a'), vision: {}, light: {} },
    ];
    TS.sc.lights = [
      { id: 'l1', x: g * 7.5, y: g * 5.5, bright: 2, dim: 4, sw: 'see' },
      { id: 'l2', x: g * 5.5, y: g * 3.5, bright: 2, dim: 4, sw: 'near' },
      { id: 'l3', x: g * 9.5, y: g * 8.5, bright: 2, dim: 4 },
    ];
    TS.sc.walls = [];
    T.save();
    T.fit();
    T.draw();
    await Z(300);
  });
  const at = (x, y) =>
    ev(
      ([cx, cy]) => {
        const r = TS.cv.getBoundingClientRect(),
          g = TS.sc.grid.size;
        return [r.left + cx * g * TS.view.s + TS.view.x, r.top + cy * g * TS.view.s + TS.view.y];
      },
      [x, y]
    );
  if (SH) await p.screenshot({ path: SH + '/lsw.png' });
  // ---------- свет ----------
  let q = await at(7.5, 5.5);
  await p.mouse.click(...q);
  await p.waitForTimeout(200);
  let r = await ev(() => ({ off: !!TS.sc.lights[0].off, lit: T.lsw.lit().length }));
  ok('ведущий гасит щелчком по значку, свет не считается', r.off && r.lit === 2, r);
  await p.mouse.click(...q);
  await p.waitForTimeout(200);
  ok('и зажигает', await ev(() => !TS.sc.lights[0].off));
  r = await ev(() => {
    const g = TS.sc.grid.size;
    return [T.lsw.at(g * 9.5, g * 8.5) === null, T.lsw.at(g * 5.5, g * 3.5).id];
  });
  ok('без разрешения значка нет', r[0] && r[1] === 'l2', r);
  r = await ev(async () => {
    const { zoneAsk } = await import('./net-zone.js'),
      g = TS.sc.grid.size,
      L = TS.sc.lights,
      ask = id => (zoneAsk({ id: 'lamp:' + id, charId: 'cA', name: 'Игрок', sid: TS.sc.id }), !!L.find(l => l.id === id).off);
    const o = { see: ask('l1'), far: ask('l2'), gm: ask('l3') };
    TS.sc.tokens[0].x = g * 4;
    o.near = ask('l2');
    TS.sc.walls = [{ id: 'w', x1: g * 6, y1: 0, x2: g * 6, y2: g * 12 }];
    o.wall = ask('l1');
    zoneAsk({ id: 'lamp:l2', charId: 'cX', name: 'Чужой', sid: TS.sc.id });
    o.alien = !!L[1].off;
    return o;
  });
  ok('игрок: видит — гасит, издалека и чужой нельзя, вплотную можно, сквозь стену нельзя', r.see && !r.far && !r.gm && r.near && r.wall && r.alien, r); // prettier-ignore
  r = await ev(async () => {
    TS.selLight = TS.sc.lights[2];
    TS.sel = null;
    T.setTool('light');
    TS.selLight = TS.sc.lights[2];
    T.panel();
    await Z(200);
    const s = document.querySelector('[data-tlsw="sw"]'),
      c = document.querySelector('[data-tlsw="on"]');
    if (!s || !c) return { no: 1 };
    s.value = 'near';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    const c2 = document.querySelector('[data-tlsw="on"]');
    c2.checked = false;
    c2.dispatchEvent(new Event('change', { bubbles: true }));
    T.setTool('select');
    return TS.sc.lights[2];
  });
  ok('кто переключает и «Горит» — в панели источника', r.sw === 'near' && r.off === true, r);
  // ---------- облики ----------
  r = await ev(() => T.faces.list(TS.sc.tokens[0]).map(f => f.name));
  ok('облики персонажа из хроники в списке', r.join() === 'Обычный,Зверь', r);
  r = await ev(async () => {
    const t = TS.sc.tokens[1];
    window.api.imgPick = async () => pic('#dd0');
    T.tokCfg.open(t, 'look');
    await Z(300);
    document.querySelector('[data-fcadd]').click();
    await Z(200);
    const as = document.querySelectorAll('[data-fcf="as"]')[1];
    as.value = 'Вампир';
    as.dispatchEvent(new Event('change', { bubbles: true }));
    const sz = document.querySelectorAll('[data-fcf="size"]')[1];
    sz.value = '2';
    sz.dispatchEvent(new Event('change', { bubbles: true }));
    return t.faces.map(f => [f.name, f.as, f.size]);
  });
  ok('добавить облик в настройках токена', JSON.stringify(r) === '[["Обычный","Граф",1],["Облик 2","Вампир",2]]', r);
  if (SH) await p.screenshot({ path: SH + '/faces-cfg.png' });
  await ev(() => {
    T.tokCfg.close();
    T.hud.open(TS.sc.tokens[1]);
  });
  await p.waitForTimeout(300);
  await p.click('[data-hud="face"]');
  await p.waitForTimeout(100);
  if (SH) await p.screenshot({ path: SH + '/faces-turn.png' });
  await p.waitForTimeout(400);
  r = await ev(() => [TS.sc.tokens[1].name, TS.sc.tokens[1].size]);
  ok('щелчок — следующий облик с именем и размером', r.join() === 'Вампир,2', r);
  const box = await p.locator('[data-hud="face"]').boundingBox();
  await p.mouse.move(box.x + 8, box.y + 8);
  await p.mouse.down();
  await p.waitForTimeout(600);
  await p.mouse.up();
  await p.waitForTimeout(200);
  if (SH) await p.screenshot({ path: SH + '/faces-list.png' });
  r = await ev(() => [document.querySelectorAll('.fcs-b').length, TS.sc.tokens[1].name]);
  ok('удержание — список, облик не меняется', r[0] === 2 && r[1] === 'Вампир', r);
  await p.locator('.fcs-b').first().click();
  await p.waitForTimeout(200);
  ok('выбор из списка', await ev(() => TS.sc.tokens[1].name === 'Граф' && TS.sc.tokens[1].size === 1));
  r = await ev(async () => {
    const { zoneAsk } = await import('./net-zone.js'),
      t = TS.sc.tokens[0],
      go = (perms, charId = 'cA') => (zoneAsk({ id: 'face:a:lk', charId, perms, name: 'И', sid: TS.sc.id }), t.fid || '');
    const o = [go({}), go({ look: true }, 'cX'), go({ look: true })];
    TS.sc.tokens[1].faces[1].gm = true;
    return { o, pub: JSON.parse(JSON.stringify({ scene: TS.sc })) };
  });
  ok('игрок меняет облик своего токена, если есть право', r.o.join() === ',,lk', r.o);
  ok('облик «только ведущему» игрокам не уходит', !JSON.stringify(forPlayers(r.pub)).includes('Вампир'));
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
