// au5roll: броски игроков по сети в чате ведущего (решение автора 14.12.2026, аудит 5, п. 21): пометка «по сети» и
// сверка итога с гранями — честный бросок без предупреждения, подделанный итог — с предупреждением. Свои броски ведущего
// без пометки. Нужен сервер на 8765 (node tools/tests/serve.js). Запуск: node tools/tests/au5roll.js
const { chromium } = require('playwright');
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    // грани так, как их рисует util-dice.js partsHTML
    const die = v => `<span class="face num">${v}</span>`;
    const add = m =>
      p.evaluate(async m => {
        await VTT.Chat.add(m, true);
        await new Promise(r => setTimeout(r, 250));
        const li = [...document.querySelectorAll('#chat .ch-roll')].pop();
        return {
          net: !!(li && li.querySelector('.ch-netroll')),
          bad: li && li.querySelector('.ch-netbad') ? li.querySelector('.ch-netbad').textContent : '',
        };
      }, m);
    const base = { kind: 'roll', vis: 'open', who: 'Гаррошка', net: 'Аня', t: Date.now() };
    let r = await add({ ...base, id: 'r1', title: 'Сила', expr: '3d6 против 12', parts: die(3) + die(4) + die(2), total: '9/12' });
    ok('бросок игрока без пометки «по сети» (убрана автором 27.12.2026)', !r.net, JSON.stringify(r));
    ok('честный бросок GURPS — без предупреждения', !r.bad, r.bad);
    r = await add({ ...base, id: 'r2', title: 'Сила', expr: '3d6 против 12', parts: die(6) + die(6) + die(5), total: '3/12' });
    ok('подделанный итог GURPS — предупреждение с суммой граней', /не сходится/.test(r.bad) && /17/.test(r.bad), r.bad);
    r = await add({
      ...base,
      id: 'r3',
      title: 'Урон',
      expr: '2d6+1',
      parts: die(2) + die(5) + '<span class="dmod">+1</span>',
      total: 8,
    });
    ok('бросок по выражению с поправкой — без предупреждения', !r.bad, JSON.stringify(r));
    r = await add({ ...base, id: 'r4', title: 'Урон', expr: '2d6+1', parts: die(2) + die(5) + '<span class="dmod">+1</span>', total: 20 });
    ok('подделанный итог выражения — предупреждение', /не сходится/.test(r.bad), r.bad);
    r = await add({ ...base, id: 'r5', title: 'Атака', expr: 'd20', parts: die(11), total: 16 });
    ok('d20 с поправкой листа не сверяется (поправки нет в гранях)', !r.bad, r.bad);
    r = await add({ ...base, id: 'r6', expr: '3d6 против 12', parts: die(3) + die(4) + die(2), total: 9, diceBad: 1, net: '' });
    ok('свой бросок ведущего без пометки «по сети»', !r.net && !r.bad, JSON.stringify(r));
    // настоящие броски приложения (GURPS, выражение с отбрасыванием) как будто от игрока — без предупреждения
    const real = await p.evaluate(async () => {
      const got = [];
      const on = e => got.push(e.detail);
      document.addEventListener('vtt-roll', on);
      VTT.rollAny({ kind: 'gurps', target: 12, title: 'Сила' });
      VTT.rollAny({ kind: 'expr', expr: '4d6kh3+2', title: 'Характеристика' });
      VTT.rollAny({ kind: 'expr', expr: '2d6-1d4', title: 'Разность' });
      await new Promise(r => setTimeout(r, 300));
      document.removeEventListener('vtt-roll', on);
      const out = [];
      for (const [i, d] of got.entries()) {
        await VTT.Chat.add({ ...d, kind: 'roll', id: 'real' + i, net: 'Аня', who: 'Гаррошка' }, true);
        await new Promise(r => setTimeout(r, 150));
        const m = VTT.Chat.msgs.find(x => x.id === 'real' + i);
        out.push({ t: d.total, e: d.expr, bad: m && m.diceBad });
      }
      return out;
    });
    ok(
      'настоящие броски приложения (3 шт.) — без предупреждения',
      real.length === 3 && real.every(x => x.bad === undefined),
      JSON.stringify(real)
    );
    ok('без ошибок страницы', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await b.close();
  }
  console.log(bad ? `au5roll: ошибок ${bad}` : 'au5roll: ALL OK');
  process.exit(bad ? 1 : 0);
})();
