// Ревизия интерфейса 0.037d (общее): палитра Ctrl+K с действиями и клавишами, выбор фактуры из палитры,
// всплывающее сообщение под шапкой и плотное, компендиум сразу с первой записью, кнопка «±0» на узком экране,
// подписи Картографа. Запуск: node tools/tests/ux3.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    out = [];
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  // палитра
  await p.keyboard.press('Control+KeyK');
  await p.waitForTimeout(800);
  const pal = await p.evaluate(() => {
    const L = [...document.querySelectorAll('.jp-l button')];
    return {
      n: L.length,
      comp: L.some(x => /Компендиум/.test(x.textContent) && /Ctrl\+Q/.test((x.querySelector('kbd') || {}).textContent || '')),
      newc: L.some(x => /Новый персонаж/.test(x.textContent)),
      bg: getComputedStyle(document.querySelector('.jp-b')).backgroundColor,
    };
  });
  ok('палитра: действия есть, у «Компендиума» подписано Ctrl+Q', pal.comp && pal.newc, JSON.stringify(pal));
  // действие палитры выполняется по Enter (фактуры под стеклом убраны 22.12.2026 — проверяется смена темы)
  await p.keyboard.type('темная тема');
  await p.waitForTimeout(300);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  ok('палитра: «Светлая или темная тема» переключает тему', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await p.evaluate(() => VTT.Act.run('theme'));
  // всплывающее сообщение: под шапкой, не у нижнего края
  await p.evaluate(async () => (await import('./util.js')).toast('Проверка сообщения'));
  await p.waitForTimeout(500);
  const t = await p.evaluate(() => {
    const r = document.querySelector('.toast.show').getBoundingClientRect(),
      top = document.querySelector('.top').getBoundingClientRect();
    return { y: r.top, bottom: r.bottom, topB: top.bottom, h: innerHeight };
  });
  ok('сообщение — сверху под шапкой (не закрывает кнопки внизу)', t.y >= t.topB && t.bottom < t.h / 2, JSON.stringify(t));
  // компендиум: справа сразу первая запись
  await p.evaluate(() => VTT.Rules.compendium('', 'item', { sys: 'gurps4' }));
  await p.waitForTimeout(1500);
  const cp = await p.evaluate(() => ({
    h3: (document.querySelector('.cp-r h3') || {}).textContent || '',
    on: !!document.querySelector('.cp-list button.on'),
  }));
  ok('компендиум: первая запись открыта сразу и отмечена в списке', cp.h3 && cp.on, JSON.stringify(cp));
  await p.keyboard.press('Escape');
  // Картограф: понятные подписи
  await p.evaluate(() => VTT.go('maps'));
  await p.waitForTimeout(1200);
  const mm = await p.evaluate(() => document.body.innerHTML.includes('Узоры ×') || document.body.innerHTML.includes('Клетка ='));
  ok('Картограф: нет подписей «Узоры ×» и «Клетка =»', !mm);
  await p.close();
  // узкий экран: «±0» в верхней строке рядом с кубами (0.043a; прежде — в правом нижнем углу, закрывал лист)
  const q = await b.newPage({ viewport: { width: 390, height: 844 } });
  q.on('pageerror', e => errs.push(e.message));
  await q.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await q.waitForTimeout(1500);
  const bsk = await q.evaluate(() => {
    const e = document.querySelector('#bskBtn');
    if (!e) return null;
    // кнопка может быть скрыта на главной — проверяется ее место по стилю
    const cs = getComputedStyle(e);
    return { pos: cs.position, inTop: !!e.closest('header.top') };
  });
  ok('390: «±0 к броску» в верхней строке, не поверх листа', bsk && bsk.pos === 'static' && bsk.inTop, JSON.stringify(bsk));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`ux3: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
