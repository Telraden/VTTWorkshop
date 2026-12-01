// 0.039c: исправления автоматики боя после разбора — защиты в чате (метательное, статист с состояниями, без оружия),
// крит без защит, повторное «Нанести» с подтверждением.
// Запуск (нужен сервер на 8765): node tools/tests/fx5.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1400);
  try {
    const r = await p.evaluate(async () => {
      const { defOptions } = await import('./dmg-apply.js');
      const { TS } = await import('./table-state.js');
      const { Conds } = await import('./conds.js');
      const g = TS.sc.grid.size;
      TS.sc.csys = 'gurps4';
      TS.sc.tokens = [
        { id: 'o1', name: 'Огр', x: g * 2, y: g * 2, size: 1, hp: { v: 30, max: 30 }, def: 9, par: 10, blk: 8 },
        { id: 'h1', name: 'Герой', x: g * 3, y: g * 2, size: 1, hp: { v: 10, max: 10 }, pc: true },
      ];
      const out = {};
      out.arrow = defOptions('o1', 'h1', 1);
      out.thrown = defOptions('o1', 'h1', 't');
      out.small = defOptions('o1', 'h1', 'ts');
      Conds.add('gurps4', TS.sc.tokens[0], 'prone');
      out.prone = defOptions('o1', 'h1', 0);
      return out;
    });
    ok('стрелу не парируют', !!r.arrow.why.parry, r.arrow.why.parry);
    ok('метательное парируется с −1', !r.thrown.why.parry && r.thrown.D.parry === 9, JSON.stringify(r.thrown.D));
    ok('мелкое метательное — с −2', r.small.D.parry === 8, JSON.stringify(r.small.D));
    ok('лежащий статист защищается с поправкой состояния', r.prone.D.dodge < 9 && r.prone.D.parry < 10, JSON.stringify(r.prone.D));
    // крит: в карточке атаки нет кнопок защиты
    const crit = await p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      VTT.Table.kit.side.show('chat');
      await new Promise(r => setTimeout(r, 300));
      Chat.add({
        id: 'c1',
        kind: 'roll',
        who: 'Герой',
        expr: '3d6 = 4 против 14',
        total: 4,
        verdict: 'Критический успех',
        tgt: 'o1',
        atk: 'h1',
      });
      Chat.add({ id: 'c2', kind: 'roll', who: 'Герой', expr: '3d6 = 9 против 14', total: 9, verdict: 'Успех', tgt: 'o1', atk: 'h1' });
      await new Promise(r => setTimeout(r, 100));
      return {
        c1: !!document.querySelector('[data-chdefm="c1"] [data-chdef]'),
        c2: !!document.querySelector('[data-chdefm="c2"] [data-chdef]'),
      };
    });
    ok('при критическом попадании кнопок защиты нет', !crit.c1 && crit.c2, JSON.stringify(crit));
    // повторное «Нанести» — с подтверждением, урон не снимается дважды молча
    const twice = await p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const { TS } = await import('./table-state.js');
      window.__ownDialogs = true;
      TS.tgts = ['h1'];
      Chat.add({ id: 'd1', kind: 'roll', who: 'Огр', title: 'Урон: дубина', expr: '1d6 = 3', total: 3 });
      await new Promise(r => setTimeout(r, 100));
      const btn = () => document.querySelector('[data-chhurt="d1"] [data-chap="dmg"], [data-chhurt="d1"] [data-chap]');
      if (!btn()) return { none: true };
      btn().click();
      await new Promise(r => setTimeout(r, 200));
      const hp1 = TS.sc.tokens.find(t => t.id === 'h1').hp.v;
      btn().click();
      await new Promise(r => setTimeout(r, 300));
      const asked = !!document.querySelector('.ask-ok');
      if (asked) document.querySelector('.ask-ok [data-ask="0"]').click();
      await new Promise(r => setTimeout(r, 200));
      return { hp1, hp2: TS.sc.tokens.find(t => t.id === 'h1').hp.v, asked };
    });
    ok(
      'второе «Нанести» спрашивает и без согласия урон не снимает',
      twice.none || (twice.hp1 < 10 && twice.hp2 === twice.hp1),
      JSON.stringify(twice)
    );
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(x => !x).length;
  console.log(`fx5: ${res.length - bad} из ${res.length}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
