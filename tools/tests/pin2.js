// Ярлыки шапки листа слиты с «Избранным» (решение автора 22.12.2026): области ярлыков в шапке нет, прежние ярлыки
// (kv «ui-view» → pins) переносятся сами: с ключом броска — сразу, без ключа — когда откроют их вкладку листа.
// Запуск (нужен сервер на 8765): node tools/tests/pin2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const W = ms => p.waitForTimeout(ms);
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж PF2e (у его бросков шапки ключа нет: такие ярлыки искали кнопку по подписи) и прежние данные:
  // ярлык с ключом броска, ярлык без ключа, ярлык другой вкладки, ярлык пропавшей кнопки и одно избранное
  const pre = await p.evaluate(async () => {
    document.querySelector('#mdl') && document.querySelector('#mdl').remove();
    await VTT.Act.run('char.new');
    document.querySelector('[data-sysgo="pf2e"]').click();
    await new Promise(r => setTimeout(r, 1800));
    const c = VTT.state.char;
    await VTT.go('char', { charId: c.id, tab: 'sheet' });
    await new Promise(r => setTimeout(r, 800));
    const L = [...document.querySelectorAll('#cv .sheet button.roll')].filter(x => VTT.Fav.sig(x)),
      t = x => VTT.Fav.sig(x),
      tab = (document.querySelector('.stabs .stab.on') || { dataset: {} }).dataset.ptab || '';
    // подпись, как ее запоминал ярлык
    const lab = x => {
      const tr = x.closest('tr'),
        c0 = tr && tr.cells[0] && tr.cells[0] !== x.closest('td') ? tr.cells[0].innerText : '';
      return (c0 + ' | ' + (x.title || x.dataset.tip || '') + ' | ' + x.innerText)
        .replace(/[-+−]?\d+([.,]\d+)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    };
    // ярлык без ключа находится по подписи: берем кнопку, подпись которой на вкладке одна
    const d = L.find(x => L.filter(y => lab(y) === lab(x)).length === 1),
      e = L.find(x => x !== d);
    if (!d || !e) return { n: 0 };
    await api.kvSet('ui-view', {
      dense: true,
      pins: {
        [c.id]: [
          { tab, label: 'Сила', text: 'Ярлык с ключом', val: '+2', key: 'Сила', idx: 0 },
          { tab, label: lab(d), text: 'Ярлык без ключа', val: '', key: '', idx: 1 },
          { tab: 'нет-такой', label: 'x', text: 'Чужая вкладка', key: '' },
          { tab, label: 'такой подписи нет', text: 'Пропал', key: '' },
        ],
      },
    });
    await api.kvSet('favs', { [c.id]: [{ k: t(e), name: 'Было в избранном', val: '', tab, hot: null }] });
    return { id: c.id, keys: ['w:Сила', t(d), t(e)], n: L.length };
  });
  ok('на листе PF2e есть броски, один — с единственной подписью', pre.n >= 2, String(pre.n));
  await p.reload();
  await W(1500);
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), pre.id);
  await W(1200);
  const r2 = await p.evaluate(async id => {
    const F = await api.kvGet('favs', null);
    return {
      L: (F[id] || []).map(x => x.k),
      pend: ((F._pend || {})[id] || []).map(x => x.text),
      chips: [...document.querySelectorAll('#favBox .fav-run')].map(x => x.textContent.trim()),
      pins: !!document.querySelector('.sh-pins, [data-pin]'),
      hot: (F[id] || []).filter(x => x.hot).length,
      v: F._v,
    };
  }, pre.id);
  ok('лист открыт: ярлык без ключа найден по подписи и перенесен', r2.L.includes(pre.keys[1]) && r2.L.length === 3, JSON.stringify(r2.L));
  ok(
    'ярлык с пропавшей кнопкой убран, ярлык другой вкладки ждет',
    r2.pend.length === 1 && r2.pend[0] === 'Чужая вкладка',
    r2.pend.join(',')
  );
  ok(
    'ярлык с ключом и прежнее избранное на месте, версия хранилища 2',
    r2.v === 2 && r2.L.includes(pre.keys[0]) && r2.L.includes(pre.keys[2]),
    JSON.stringify(r2.L)
  );
  ok('блок «Избранное» показывает три броска, области ярлыков в шапке нет', r2.chips.length === 3 && !r2.pins, r2.chips.join(' | '));
  // бросок из «Избранного»
  const rolled = await p.evaluate(async () => {
    const n0 = document.querySelectorAll('.dice, .roll-res, #chatLog > *, .chat-m').length;
    document.querySelector('#favBox .fav-run').click();
    await new Promise(r => setTimeout(r, 900));
    return [
      n0,
      document.querySelectorAll('.dice, .roll-res, #chatLog > *, .chat-m').length,
      !!document.querySelector('.dice, #mdl, .rollw'),
    ];
  });
  ok('бросок из «Избранного» выполняется', rolled[1] > rolled[0] || rolled[2], JSON.stringify(rolled));
  // повторный запуск ничего не дублирует
  await p.reload();
  await W(1500);
  const r3 = await p.evaluate(async id => ((await api.kvGet('favs', null))[id] || []).length, pre.id);
  ok('повторный запуск: без дублей', r3 === 3, String(r3));
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const good = res.filter(Boolean).length;
  console.log(`pin2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
