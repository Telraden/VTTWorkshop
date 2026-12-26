// Окно подбора заклинаний и список заклинаний на листе: вкладки школ с числами, фильтры (вид, сложность, доступность, требования,
// известные), поиск, «Добавить», «✓ известно», живой поиск и вкладки школ в списке листа; размеры окна и отсутствие прокрутки вбок.
// Запуск (нужен сервер на 8765): node tools/tests/sb1.js
const { chromium } = require('playwright');
require('./oldview'); // лист с вкладками («Старый» вид) у персонажей без выбранного вида
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 800],
  ]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    // друид АвПП: Дарованная сила 2, три заклинания разных школ
    await p.evaluate(async () => {
      const A = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(A),
        K = L.setting.classes.find(k => k.name === 'Друид'),
        cp = n => {
          const x = JSON.parse(JSON.stringify(n));
          delete x.src;
          x.points = 1;
          return x;
        },
        pi = cp(L.traits.find(t => /^Power Investiture/.test(t.name)));
      pi.levels = 2;
      delete pi.points;
      const names = ['Heal Plant', 'Plant Growth', 'Minor Healing', 'Shape Plant', 'Identify Plant', 'Seek Plant', 'Beast-Soother'];
      const d = {
        total: 300,
        tl: 3,
        attrs: { iq: 4 },
        traits: [pi],
        skills: [],
        spells: names
          .map(n => L.spells.find(s => s.name === n))
          .filter(Boolean)
          .map(cp),
        equip: [],
        conds: [],
        origin: { race: 'ночной-эльф', cls: K.id },
      };
      await api.charSave({ id: 'sb1-c', name: 'Друидка', system: 'avpp', data: d, updated: new Date().toISOString() });
    });
    await p.reload();
    await W(1500);
    await p.click('.copen >> text=Друидка');
    await W(1200);
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    let found = false;
    for (const t of ['', ...tabs]) {
      if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(250);
      if (await p.$('[data-gadd="spell"]')) {
        found = true;
        break;
      }
    }
    ok(`[${w}] на листе есть «Добавить заклинание»`, found);
    // панель поиска в списке листа (6+ заклинаний)
    ok(`[${w}] над списком — поиск и вкладки школ`, !!(await p.$('[data-spq]')) && (await p.$$('.sp-chips .sb-t')).length >= 2);
    const rowsAll = await p.$$eval('tr[data-grec]', x => x.length);
    await p.fill('[data-spq]', 'plant');
    await W(300);
    const vis = await p.$$eval('tr[data-grec]', x => x.filter(r => !r.hidden).length);
    ok(`[${w}] поиск прячет лишние строки на месте`, vis > 0 && vis < rowsAll, `${vis} из ${rowsAll}`);
    await p.fill('[data-spq]', '');
    await p.click('.sp-chips .sb-t >> nth=1');
    await W(800);
    const filt = await p.$$eval('tr[data-grec]', x => x.length);
    ok(`[${w}] вкладка школы сужает список`, filt > 0 && filt < rowsAll, `${filt} из ${rowsAll}`);
    await p.click('.sp-chips .sb-t >> nth=0');
    await W(700);
    // окно подбора
    await p.click('[data-gadd="spell"]');
    await W(1500);
    ok(`[${w}] окно подбора открылось`, !!(await p.$('.sb')));
    const dims = await p.evaluate(() => {
      const b = document.querySelector('.sb').getBoundingClientRect();
      return {
        w: Math.round(b.width),
        right: Math.round(b.right),
        vw: innerWidth,
        sx: document.documentElement.scrollWidth > innerWidth + 2,
      };
    });
    ok(`[${w}] окно помещается в экран, без прокрутки вбок`, dims.right <= dims.vw + 1 && !dims.sx, JSON.stringify(dims));
    const tab = await p.$$eval('.sb .sb-t', x => x.map(y => y.textContent.trim()));
    ok(
      `[${w}] вкладки школ с числами: Все, Растения, Лечение…`,
      tab[0].startsWith('Все') && tab.some(t => t.startsWith('Растения')) && tab.some(t => t.startsWith('Лечение')),
      tab.slice(0, 6).join(' | ')
    );
    const nMine = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    if (await p.isVisible('.sb-fb')) await p.click('.sb-fb'); // узкий экран: отборы под кнопкой
    await p.selectOption('.sb-av', '');
    await W(400);
    const nAll = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    ok(`[${w}] «Доступные персонажу» уже, чем «Все заклинания»`, nMine > 20 && nMine < nAll, `${nMine} из ${nAll}`);
    await p.selectOption('.sb-av', 'mine');
    await W(300);
    await p.selectOption('.sb-df', 'vh');
    await W(400);
    const vh = await p.$$eval('.sb-row .sb-chip:first-of-type', x => x.every(c => c.textContent.trim() === 'ОТ'));
    ok(`[${w}] сложность «Очень трудное» оставляет только ОТ`, vh);
    await p.selectOption('.sb-df', '');
    await p.selectOption('.sb-kn', 'only');
    await W(400);
    const knN = await p.$$eval('.sb-row', x => x.length);
    ok(`[${w}] «Только известные» — то, что уже на листе`, knN >= 5 && knN <= 7, String(knN));
    await p.selectOption('.sb-kn', 'hide');
    await p.fill('.sb-q', 'травяной');
    await W(500);
    const addBtn = await p.$('.sb-row [data-sba]');
    ok(`[${w}] поиск находит заклинание, есть «Добавить»`, !!addBtn);
    const before = await p.evaluate(() => VTT.state.char.data.spells.length);
    if (addBtn) {
      await addBtn.click();
      await W(500);
    }
    const after = await p.evaluate(() => VTT.state.char.data.spells.length);
    ok(
      `[${w}] «Добавить» кладет заклинание персонажу, окно остается`,
      after === before + 1 && !!(await p.$('.sb')),
      `${before} → ${after}`
    );
    await p.fill('.sb-q', '');
    await p.selectOption('.sb-kn', '');
    await p.selectOption('.sb-pre', 'no');
    await W(500);
    const offAll = await p.$$eval(
      '.sb-row',
      x => x.length === 0 || x.every(r => r.classList.contains('off') || /не выполнено/.test(r.textContent))
    );
    ok(`[${w}] «Требования: не выполнены» — только строки с причиной`, offAll);
    await p.screenshot({ path: `tools/tests/out/sb1-${w}.png` });
    await p.click('.sb-ok');
    await W(900);
    ok(`[${w}] «Готово» закрывает окно, список листа обновился`, !(await p.$('.sb')) && (await p.$$('tr[data-grec]')).length === after);
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`sb1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
