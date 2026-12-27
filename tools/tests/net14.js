// Размер и поза врага в броске атаки игрока по сети (замечание автора 27.12.2026: «размер 3 врага не учло»).
// Две копии приложения из исходников, порт 8765 не нужен. Лист врага игроку не уходит: размер (SM) и поза — готовыми полями токена.
// - заклинание-снаряд, выстрел: дальность, размер и поза отдельными строками, цель броска сходится; ближний бой — только размер;
// - поза не считается при ударе в голову (Basic Set, с. 548); статист с размером в токене; листа и состояний врага у игрока нет;
// - у ведущего тот же бросок дает те же слагаемые.
// Запуск: node tools/tests/net14.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30995;
(async () => {
  const ud = k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net14-' + k)),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const nap = ms => new Promise(r => setTimeout(r, ms));
  const wait = async (f, ms = 10000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await f().catch(() => false)) return true;
      await nap(100);
    }
    return false;
  };
  const [host, pl] = await Promise.all(
    ['h-', 'p-'].map(k => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud(k)])))
  );
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    for (const [w, k] of [[h, 'ведущий'], [p, 'игрок']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, p].map(w => w.waitForSelector('.home', { timeout: 30000 })));
    await h.evaluate(async () => {
      const mk = (id, name, data, mode) => api.charSave({ id, name, system: 'gurps4', data: { total: 150, ...data }, fields: {}, netAccess: { mode, who: [] } }); // prettier-ignore
      await mk('n-hero', 'Герой', {}, 'all');
      await mk('n-abom', 'Поганище', { sm: 3, conds: [{ id: 'prone' }, { id: 'stun' }] }, 'hidden');
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
      const T = VTT.Table.kit,
        sc = VTT.Table._dbg().sc,
        g = sc.grid.size;
      sc.w = g * 20;
      sc.h = g * 12;
      sc.bg = '#3b5a3b';
      sc.grid.unit = 1;
      sc.grid.unitName = 'ярд.';
      sc.tokens.push(
        { id: 'hero', name: 'Герой', charId: 'n-hero', x: g * 2, y: g * 5, size: 1 },
        { id: 'abom', name: 'Поганище', charId: 'n-abom', side: 'enemy', x: g * 11, y: g * 5, size: 1 },
        { id: 'rat', name: 'Крыса', side: 'enemy', x: g * 4, y: g * 5, size: 1, sm: -2, hp: { v: 5, max: 9 } }
      );
      await T.need(['n-hero', 'n-abom']);
      T.draw();
      T.save();
    });
    await h.evaluate(port => api.netHostStart({ port, pw: '1', name: 'Мастер' }), PORT);
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    await wait(() => p.evaluate(() => !!document.querySelector('.home')), 3000);
    await p.evaluate(() => api.netPick('n-hero'));
    await p.evaluate(() => VTT.go('table'));
    const got = await wait(() => p.evaluate(() => VTT.Table.now().sc.tokens.some(t => t.id === 'abom')), 10000);
    ok('игрок видит врага на столе', got);
    const foe = await p.evaluate(() => {
      const D = VTT.Table.now(),
        t = D.sc.tokens.find(q => q.id === 'abom');
      return {
        sm: t.sm,
        pose: t.pose,
        extra: ['charId', 'conds', 'hp'].filter(k => t[k] && t[k].length !== 0),
        sheet: !!(D.chars || {})['n-abom'],
      };
    });
    ok('врагу у игрока: размер 3, лежит; листа, состояний и здоровья нет', foe.sm === 3 && foe.pose === 'prone' && !foe.extra.length && !foe.sheet, JSON.stringify(foe)); // prettier-ignore
    const shot = (w, tgt, spec) =>
      w.evaluate(
        async ([tgt, spec]) => {
          VTT.Table.now().ts.tgts = [tgt];
          VTT.rollAny({ kind: 'gurps', target: 12, cid: 'n-hero', ...spec });
          await new Promise(r => setTimeout(r, 400));
          const m = VTT.Chat.msgs.find(x => x.title && x.title.startsWith(spec.title));
          return { expr: m.expr, mods: (m.mods || []).map(x => `${x.n} ${x.v > 0 ? '+' : ''}${x.v}`).join('; ') };
        },
        [tgt, spec]
      );
    // 9 ярдов — между 7 и 10 по таблице: −4; размер +3; лежит −2
    for (const [w, k] of [
      [p, 'игрок'],
      [h, 'ведущий'],
    ]) {
      // prettier-ignore
      let r = await shot(w, 'abom', { title: `Стрела ${k}`, tags: ['ratk', 'dx'], ranged: 1, rng: 1, noParry: 1, sd: 'Magelock' });
      ok(`${k}, заклинание-снаряд: −4, +3, −2 отдельно, против 9`, r.mods === 'дальность 9 ярд. -4; размер цели +3; цель лежит -2' && / 9$/.test(r.expr), JSON.stringify(r)); // prettier-ignore
      r = await shot(w, 'abom', { title: `Лук в голову ${k}`, tags: ['ratk'], ranged: 1, rng: 1, dloc: 'skull', mods: [{ n: 'череп', v: -7, loc: 1 }] }); // prettier-ignore
      ok(`${k}, выстрел в голову: позы нет, против 4`, !/лежит/.test(r.mods) && /размер цели \+3/.test(r.mods) && / 4$/.test(r.expr), JSON.stringify(r)); // prettier-ignore
      r = await shot(w, 'abom', { title: `Меч ${k}`, tags: ['atk'] });
      ok(`${k}, ближний бой: только размер, против 15`, r.mods === 'размер цели +3' && / 15$/.test(r.expr), JSON.stringify(r));
      r = await shot(w, 'rat', { title: `Крыса ${k}`, tags: ['ratk'], ranged: 1, rng: 1 });
      ok(`${k}, статист с размером −2 в двух ярдах: против 10`, r.mods === 'размер цели -2' && / 10$/.test(r.expr), JSON.stringify(r));
    }
    await p.evaluate(async () => {
      if (!document.querySelector('#chat')) await VTT.Chat.toggle();
    });
    // модификатор «±0» у игрока: колесико на панели и «−» в чате, бросок кнопкой окна персонажа («колесико и минусы не учитываются»)
    await nap(500);
    await p.hover('.hot-bsk');
    await p.mouse.wheel(0, 100);
    await p.mouse.wheel(0, 100);
    await nap(200);
    await p.evaluate(() => (VTT.Table.now().ts.tgts = [])); // без цели: размер крысы в счет не идет
    await p.evaluate(() => VTT.Quick.win('n-hero'));
    await p.waitForSelector('[data-wroll*="gurps"]', { timeout: 6000 });
    const byBtn = async () => {
      const base = await p.evaluate(() => {
        const b = document.querySelector('[data-wroll*="gurps"]');
        const t = JSON.parse(b.dataset.wroll).target;
        b.click();
        return t;
      });
      await nap(500);
      const q = w => w.evaluate(() => VTT.Chat.msgs.slice().sort((x, y) => y.t - x.t)[0].expr);
      return [base, Number((await q(p)).split(' ').pop()), Number((await q(h)).split(' ').pop())];
    };
    let q = await byBtn();
    ok('игрок: колесико на панели −2 вошло в бросок у него и у ведущего', q[1] === q[0] - 2 && q[2] === q[1], JSON.stringify(q));
    await p.click('[data-chdmod="-1"]');
    q = await byBtn();
    ok('игрок: «−» в чате вошел в бросок у него и у ведущего', q[1] === q[0] - 1 && q[2] === q[1], JSON.stringify(q));
    await nap(600);
    await p.screenshot({ path: path.join(__dirname, 'out', 'net14-player.png') });
    ok('ошибок на страницах нет', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('проверка дошла до конца', false, e.stack);
  } finally {
    await Promise.all([host, pl].map(x => x.close().catch(() => {})));
  }
  const bad = res.filter(x => !x).length;
  console.log(`net14: ${res.length - bad} из ${res.length}`);
  process.exitCode = bad ? 1 : 0;
})();
