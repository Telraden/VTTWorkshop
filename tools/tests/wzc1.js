// «Создание» 0.038f: шаг «Концепция» в две колонки с вкладками «Раса | Класс» (АвПП), «Класс | Вид» (D&D),
// «Класс | Народ» (PF2e); описания черт шаблонов целиком; черты шаблонов расы и класса АвПП нельзя убрать (корзина,
// отметка «раса», меню записи), они собраны группами; в библиотеке черт — только приемы своего класса и перки своей
// расы; материал, который предмету не подходит, помечен. Запуск: node tools/tests/wzc1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(2000);
  // АвПП
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  ok('АвПП: нет отдельного шага «Раса и класс»', !(await p.$('.wz-s[data-step="origin"]')));
  ok('АвПП: «Концепция» — две колонки с вкладками', !!(await p.$('.wz-cc .wz-cc-l')) && !!(await p.$('.wz-cc-r [data-wotab="race"]')));
  await p.click('[data-avrace="орк"]');
  await W(600);
  const full = await p.evaluate(() => {
    const R = state.sys.lib.setting.races.find(r => r.id === 'орк'),
      long = R.traits.reduce((a, t) => ((t.text || '').length > (a.text || '').length ? t : a), {});
    return { len: (long.text || '').length, shown: [...document.querySelectorAll('.av-tlr > p')].some(s => s.textContent === long.text) };
  });
  ok('АвПП: описание черты расы целиком (в раскрывающейся строке)', full.shown, JSON.stringify(full));
  await p.click('[data-wotab="class"]');
  await W(400);
  await p.click('[data-avcls="шаман"]');
  await W(600);
  await p.click('.wz-s[data-step="traits"]');
  await W(1200);
  const grp = await p.evaluate(() => ({
    groups: [...document.querySelectorAll('.g-tgrp > summary b')].map(x => x.textContent),
    delInGroups: document.querySelectorAll('.g-tgrp [data-tdel], .g-tgrp [data-trace]').length,
    raceInList: [...document.querySelectorAll('.g-mine:not(.g-tlock) > li')].some(li => /Кровавое неистовство/.test(li.textContent)),
  }));
  ok(
    'АвПП: черты шаблонов — группами «Раса: Орк» и «Класс: Шаман»',
    grp.groups.join('|') === 'Раса: Орк|Класс: Шаман',
    grp.groups.join('|')
  );
  ok('АвПП: в группах нет корзины и отметки «раса»', grp.delInGroups === 0 && !grp.raceInList, JSON.stringify(grp));
  // попытки убрать: щелчок по корзине через данные, меню записи
  const lock = await p.evaluate(async () => {
    const d = state.char.data,
      i = d.traits.findIndex(t => t.tpl === 'race'),
      n0 = d.traits.length;
    const btn = document.createElement('button');
    btn.dataset.tdel = String(i);
    document.querySelector('.wz-body').appendChild(btn);
    btn.click();
    await new Promise(r => setTimeout(r, 300));
    const afterDel = state.char.data.traits.length;
    const b2 = document.createElement('button');
    b2.dataset.trace = String(state.char.data.traits.findIndex(t => t.tpl === 'race'));
    document.querySelector('.wz-body').appendChild(b2);
    b2.click();
    await new Promise(r => setTimeout(r, 300));
    return { n0, afterDel, stillRace: state.char.data.traits.filter(t => t.tpl === 'race').length };
  });
  // черты расы и класса только прокачиваются (решение автора 12.12.2026): ни корзина, ни отметка «раса» их не трогают
  ok('АвПП: черту расы убрать и отметку расы снять нельзя', lock.afterDel === lock.n0 && lock.stillRace > 0, JSON.stringify(lock));
  const li = await p.$('.g-tgrp [data-grec]');
  await p.evaluate(() => document.querySelectorAll('.g-tgrp').forEach(d => (d.open = true)));
  await li.click({ button: 'right' });
  await W(300);
  const mn = await p.$$eval('.gx-menu [data-gxa]', x => x.map(y => y.dataset.gxa));
  ok('АвПП: в меню черты шаблона нет «Убрать» и «Отвязать»', mn.length && !mn.includes('del') && !mn.includes('unlink'), mn.join(','));
  await p.mouse.click(5, 5);
  await W(200);
  // библиотека: приемы только шамана, перки — только орка
  const lib = await p.evaluate(() => [...document.querySelectorAll('.g-lib li')].map(x => x.textContent));
  const L = lib.join('\n');
  ok('АвПП: приемов воина в библиотеке нет', !/\(Воин\)/.test(L));
  ok('АвПП: прием шамана есть', /\(Шаман\)/.test(L));
  ok('АвПП: расовый перк дворфов скрыт у орка, общий перк есть', !/Чутье на сокровища/.test(L) && /Ветка инженерии/.test(L));
  // материал, который не подходит
  await p.click('.wz-s[data-step="equip"]');
  await W(1000);
  const mat = await p.$('[data-grm]');
  if (mat) {
    const vals = await p.$$eval('[data-grm] option', x => x.map(o => o.value).filter(Boolean));
    await p.selectOption('[data-grm]', vals[vals.length - 1]);
    await W(500);
  }
  ok('АвПП: неподходящий материал помечен в списке', !!(await p.$('.g-buyrow .gr-no')));
  // D&D и PF2e
  for (const [sys, tab] of [
    ['dnd2024', 'sp'],
    ['pf2e', 'anc'],
  ]) {
    await p.evaluate(() => VTT.go('home'));
    await W(600);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2200);
    ok(
      `${sys}: «Концепция» — две колонки, вкладки, нет шага «origin»`,
      !!(await p.$('.wz-cc')) && !!(await p.$(`[data-wotab="${tab}"]`)) && !(await p.$('.wz-s[data-step="origin"]'))
    );
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  const bad = out.filter(x => !x.ok).length;
  console.log(`wzc1: ${out.length - bad} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
