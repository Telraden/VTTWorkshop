// Список заклинаний на листе D&D: поиск и плашки кругов над таблицей, кнопка «Добавить заклинание» открывает окно подбора.
// Запуск (нужен сервер на 8765): node tools/tests/dsp1.js
const { chromium } = require('playwright');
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
  p.on('dialog', d => d.accept());
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('dnd2024'),
      L = await VTT.DND.lib(S),
      d = {
        ...VTT.DND.blank(),
        hist: [{ cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }],
        base: { str: 8, dex: 12, con: 12, int: 16, wis: 10, cha: 8 },
        species: 'human',
      };
    d.spells = L.spells
      .filter(s => s.classes.includes('wizard') && s.level <= 2)
      .slice(0, 12)
      .map(s => s.id);
    await api.charSave({ id: 'dsp1-c', name: 'Маг пятый', system: 'dnd2024', data: d, updated: new Date().toISOString() });
  });
  await p.reload();
  await W(1500);
  await p.click('.copen >> text=Маг пятый');
  await W(1500);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
  let found = false;
  for (const t of ['', ...tabs]) {
    if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    if (await p.$('[data-dspq]')) {
      found = true;
      break;
    }
  }
  ok('над списком заклинаний есть поиск и плашки кругов', found && (await p.$$('[data-dspl]')).length >= 3);
  const all = await p.$$eval('.d-spt tr[data-lv]', x => x.length);
  await p.fill('[data-dspq]', 'fire');
  await W(300);
  const vis = await p.$$eval('.d-spt tr[data-lv]', x => x.filter(r => !r.hidden).length);
  ok('поиск прячет лишние строки на месте', vis < all, `${vis} из ${all}`);
  await p.fill('[data-dspq]', '');
  await p.dispatchEvent('[data-dspq]', 'input');
  await p.click('[data-dspl="1"]');
  await W(800);
  const lv = await p.$$eval('.d-spt tr[data-lv]', x => x.filter(r => !r.hidden).map(r => r.dataset.lv));
  ok('плашка «1 круг» оставляет только первый круг', lv.length > 0 && lv.every(v => v === '1'), lv.join());
  await p.click('[data-dspl=""]');
  await W(600);
  await p.click('[data-dadd="spell"]');
  await W(1200);
  ok('«Добавить заклинание» открывает окно подбора', !!(await p.$('.sb .sb-lv')));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`dsp1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
