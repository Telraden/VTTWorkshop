// Список состояний по системам (14.12.2026, замечание автора «в АвПП попало быстрое лечение из PF2e»):
// в GURPS и АвПП нет «Регенерации», «Быстрого лечения», «Ранен», второго «Оглушен», «Ослеплен» и второго «Без сознания»;
// ни в одной системе нет двух состояний с одним названием; убранные из списка у носителя читаются и снимаются.
// Снимки окна «Состояние» — notes/conds-shots/ (1440). Запуск (нужен сервер на 8765): node tools/tests/cnd4.js
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const R = await p.evaluate(() => {
    const C = VTT.Conds,
      o = {};
    for (const e of ['gurps4', 'dnd2024', 'pf2e', 'fom2']) {
      const L = C.list(e),
        nm = L.map(x => x.name);
      o[e] = { ids: L.map(x => x.id), dup: nm.filter((n, i) => nm.indexOf(n) !== i) };
    }
    const h = { conds: [{ id: 'fheal', n: 3 }, { id: 'down' }, { id: 'shock', n: 1 }] },
      hp = { conds: [{ id: 'burning' }, { id: 'persistent', dmg: '2d6', dtype: 'огонь' }] };
    o.pf = { burning: C.def('pf2e', 'burning').name, chips: C.chips('pf2e', hp), regen: C.def('gurps4', 'regen').desc };
    o.legacy = {
      fheal: C.def('gurps4', 'fheal').name,
      down: C.def('gurps4', 'down').name,
      downD: C.def('gurps4', 'down').desc,
      with: C.listWith('gurps4', h).map(x => x.id),
      chips: C.chips('gurps4', h),
    };
    C.remove(h, 'fheal');
    o.legacy.left = h.conds.map(x => x.id);
    return o;
  });
  const G = R.gurps4.ids;
  for (const id of ['fheal', 'wounded', 'stunned', 'blinded', 'down', 'hidden', 'concentration'])
    ok(`GURPS и АвПП: нет ${id}`, !G.includes(id));
  for (const id of ['shock', 'stun', 'unconscious', 'dead', 'pain', 'berserk', 'm-red', 'invisible'])
    ok(`GURPS и АвПП: есть ${id}`, G.includes(id));
  for (const e of ['gurps4', 'dnd2024', 'pf2e', 'fom2']) ok(`${e}: нет двух с одним названием`, !R[e].dup.length, R[e].dup.join(', '));
  for (const e of ['gurps4', 'dnd2024', 'pf2e']) ok(`${e}: нет общего down`, !R[e].ids.includes('down'));
  ok('GURPS и АвПП: своя «Регенерация» по черте B80', G.includes('regen') && /B80/.test(R.pf.regen));
  for (const id of ['wounded', 'burning', 'bleeding']) ok(`D&D: нет ${id}`, !R.dnd2024.ids.includes(id));
  ok('D&D: концентрация осталась', R.dnd2024.ids.includes('concentration'));
  for (const id of ['poisoned', 'burning', 'bleeding', 'concentration']) ok(`PF2e: нет ${id}`, !R.pf2e.ids.includes(id));
  ok('PF2e: есть «Недуг» и «Продолжительный урон»', R.pf2e.ids.includes('affliction') && R.pf2e.ids.includes('persistent'));
  ok('PF2e: старое «Горит» читается', R.pf.burning === 'Горит');
  ok('PF2e: у продолжительного урона видны кубики и вид', /2d6 огонь/.test(R.pf.chips) && /data-cnd="burning\|x"/.test(R.pf.chips));
  ok('PF2e: есть fheal и regen', R.pf2e.ids.includes('fheal') && R.pf2e.ids.includes('regen'));
  ok('D&D: regen есть, fheal нет', R.dnd2024.ids.includes('regen') && !R.dnd2024.ids.includes('fheal'));
  ok('Прочие (FoM2): общий список с down', R.fom2.ids.includes('down') && R.fom2.ids.includes('fheal'));
  ok('Старое fheal читается', R.legacy.fheal === 'Быстрое лечение');
  ok('Старое down — как свое unconscious', R.legacy.down === 'Без сознания' && /Выбыл/.test(R.legacy.downD), R.legacy.downD);
  ok('listWith: старые в конце списка', R.legacy.with.includes('fheal') && R.legacy.with.includes('down'));
  ok('chips: старое с кнопкой снять', /data-cnd="fheal\|x"/.test(R.legacy.chips) && /Быстрое лечение/.test(R.legacy.chips));
  ok('Старое снимается', !R.legacy.left.includes('fheal') && R.legacy.left.includes('shock'));
  // окно «Состояние» по системам
  const dir = path.join(__dirname, '..', '..', 'notes', 'conds-shots');
  require('fs').mkdirSync(dir, { recursive: true });
  for (const [nm, e] of [
    ['avpp', 'gurps4'],
    ['gurps4', 'gurps4'],
    ['pf2e', 'pf2e'],
    ['dnd2024', 'dnd2024'],
  ]) {
    await p.evaluate(e => VTT.Conds.pick(e, () => {}), e);
    await p.waitForTimeout(400);
    const box = await p.$('#mdl .pop, #mdl [role="dialog"], #mdl');
    // окно помнит прокрутку прошлого (ui-keep): первый снимок — с начала списка
    await p.evaluate(() => {
      const l = document.querySelector('#mdl .cnd-p');
      if (l) l.scrollTop = 0;
    });
    await p.waitForTimeout(200);
    const txt = await p.evaluate(() => [...document.querySelectorAll('#mdl [data-cpk]')].map(x => x.dataset.cpk));
    ok(`окно ${nm}: столько же, сколько в списке`, txt.length === R[e].ids.length, `${txt.length}`);
    await (box || p).screenshot({ path: path.join(dir, `conds-${nm}-1440.png`) });
    // конец списка (там прежде были общие «Регенерация», «Быстрое лечение» и второе «Без сознания»)
    await p.evaluate(() => {
      const l = document.querySelector('#mdl .cnd-p');
      if (l) l.scrollTop = l.scrollHeight;
    });
    await p.waitForTimeout(200);
    await (box || p).screenshot({ path: path.join(dir, `conds-${nm}-1440-end.png`) });
    await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`${res.filter(Boolean).length}/${res.length}`);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
