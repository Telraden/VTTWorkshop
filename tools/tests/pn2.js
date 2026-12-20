// Записки партии на столе ведущего (0.046, party-notes.js): вкладка «Журналы» — «+ Записка», «+ Журнал», записка в журнал,
// окно записки (название, текст сам сохраняется в книгу кампании, номер версии растет), окно «Кто видит и правит»
// (Esc закрывает), «В лор кампании», «Удалить» с подтверждением; окно на экране на 1440 и 390, без ошибок.
// Запуск (нужен сервер на 8765): node tools/tests/pn2.js [ширина]
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const W = Number(process.argv[2]) || 1440;
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const p = await (await b.newContext({ viewport: { width: W, height: W < 600 ? 800 : 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(6000);
  // askOk под управлением проверки — системный запрос: соглашаемся
  p.on('dialog', d => d.accept());
  const wait = ms => p.waitForTimeout(ms);
  try {
    await p.goto(BASE);
    await p.waitForSelector('.home', { timeout: 20000 });
    const camp = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const B = L.newCampaign('Записки на столе', 'gurps4');
      L.save();
      await L.flush();
      return B.id;
    });
    await p.evaluate(async id => (await VTT.go('table', { tableCamp: id }), VTT.Table.openAll()), camp);
    await wait(1200);
    const tab = await p.$('.tb-tabs [data-ttab="journal"]');
    if (tab) await tab.click();
    await wait(400);
    ok(
      'вкладка «Журналы»: раздел «Записки партии» с кнопками',
      !!(await p.$('[data-tpane="journal"] .pn-box [data-pnnew="note"]')) && !!(await p.$('[data-tpane="journal"] [data-pnnew="journal"]'))
    );
    ok('пустой список — фраза', /Записок пока нет/.test(await p.textContent('[data-tpane="journal"] .pn-box')));
    // журнал и записка в нем
    await p.click('[data-tpane="journal"] [data-pnnew="journal"]');
    await wait(400);
    ok('«+ Журнал» открывает окно', !!(await p.$('.pn-win')));
    await p.fill('.pn-win [data-pnt]', 'Дорога на север');
    await wait(600);
    await p.click('.pn-win [data-pnx]');
    await wait(300);
    const jr = await p.evaluate(c => VTT.PNotes.notesOf(VTT.Lore.book(c)).find(x => x.nk === 'journal'), camp);
    ok(
      'журнал в книге кампании, раздел «Записки партии»',
      jr && jr.title === 'Дорога на север' && jr.cat === 'Записки партии' && jr.own.see === 'all'
    );
    await p.click(`[data-tpane="journal"] [data-pnpar="${jr.id}"]`);
    await wait(400);
    await p.fill('.pn-win [data-pnt]', 'Привал');
    await p.click('.pn-win .pn-ed');
    await p.keyboard.type('Костер у реки.');
    await wait(700);
    const nt = await p.evaluate(c => VTT.PNotes.notesOf(VTT.Lore.book(c)).find(x => x.title === 'Привал'), camp);
    ok('записка внутри журнала, текст сохранен сам', nt && nt.parent === jr.id && /Костер у реки/.test(nt.html), nt && nt.html);
    ok('номер версии вырос после правки', nt && nt.rev > 1, nt && String(nt.rev));
    const r = await p.$eval('.pn-win', w => {
      const R = w.getBoundingClientRect();
      return [R.left, R.top, R.right, R.bottom];
    });
    ok('окно записки на экране', r[0] >= 0 && r[1] >= 0 && r[2] <= W + 1, r.join());
    ok(
      'дерево: записка под журналом',
      await p
        .$eval('[data-tpane="journal"] .pn-list', u => [...u.querySelectorAll('[data-pnopen]')].map(x => x.textContent).join('|'))
        .then(t => /Дорога на север.*Привал/.test(t))
    );
    // права
    await p.click('.pn-win [data-pnown]');
    await wait(300);
    ok('окно «Кто видит и правит»', !!(await p.$('.pn-own')));
    await p.selectOption('.pn-own [data-pnk="see"]', 'own');
    await p.keyboard.press('Escape');
    await wait(200);
    ok(
      'Esc закрывает окно прав без изменений',
      !(await p.$('.pn-own')) &&
        (await p.evaluate(([c, id]) => VTT.PNotes.notesOf(VTT.Lore.book(c)).find(x => x.id === id).own.see, [camp, nt.id])) === 'all'
    );
    ok('окно записки осталось', !!(await p.$('.pn-win')));
    await p.click('.pn-win [data-pnown]');
    await wait(300);
    await p.selectOption('.pn-own [data-pnk="see"]', 'own');
    await p.selectOption('.pn-own [data-pnk="edit"]', 'all');
    await p.click('.pn-own [data-ask="1"]');
    await wait(300);
    const o2 = await p.evaluate(([c, id]) => VTT.PNotes.notesOf(VTT.Lore.book(c)).find(x => x.id === id).own, [camp, nt.id]);
    ok('права сохранены', o2.see === 'own' && o2.edit === 'all', JSON.stringify(o2));
    ok('права видны в окне', /видят ведущий и владелец/.test(await p.textContent('.pn-win .pn-meta')));
    // в лор
    await p.click('.pn-win [data-pnlore]');
    await wait(300);
    await wait(400);
    const lp = await p.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id), [camp, nt.id]);
    ok('«В лор кампании»: обычная страница без прав', lp && !lp.own && !lp.rev && lp.cat !== 'Записки партии', lp && lp.cat);
    ok(
      'окно закрылось, в списке записки нет',
      !(await p.$('.pn-win')) && !/Привал/.test(await p.textContent('[data-tpane="journal"] .pn-box'))
    );
    // удалить
    await p.click(`[data-tpane="journal"] [data-pnopen="${jr.id}"]`);
    await wait(300);
    await p.click('.pn-win [data-pndel]');
    await wait(300);
    await wait(400);
    ok('«Удалить» убирает журнал', !(await p.evaluate(([c, id]) => VTT.Lore.book(c).pages.some(x => x.id === id), [camp, jr.id])));
    // корзина ведущего: вернуть со всеми правами, удалить насовсем
    ok(
      'удаленный журнал — в корзине',
      await p.evaluate(([c, id]) => (VTT.Lore.book(c).notesTrash || []).some(x => x.id === id && x.del), [camp, jr.id])
    );
    ok('кнопка «Корзина (1)»', /Корзина \(1\)/.test(await p.textContent('[data-tpane="journal"] [data-pntrash]')));
    await p.click('[data-tpane="journal"] [data-pntrash]');
    await wait(300);
    ok('окно корзины: запись, кто удалил', /Дорога на север[\s\S]*удалил ведущий/.test(await p.textContent('.pn-tr')));
    await p.keyboard.press('Escape');
    await wait(200);
    ok('Esc закрывает корзину', !(await p.$('.pn-tr')));
    await p.click('[data-tpane="journal"] [data-pntrash]');
    await wait(300);
    await p.click(`.pn-tr [data-pnres="${jr.id}"]`);
    await wait(400);
    const back = await p.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id), [camp, jr.id]);
    ok(
      '«Вернуть»: журнал снова в записках с правами и новым номером',
      back && back.own && back.own.see === 'all' && back.cat === 'Записки партии' && !back.del && back.rev > jr.rev,
      back && String(back.rev)
    );
    ok('корзина пуста — фраза', /Корзина пуста/.test(await p.textContent('.pn-tr')));
    await p.click('.pn-tr [data-ask="0"]');
    await wait(200);
    ok('журнал снова в списке на столе', /Дорога на север/.test(await p.textContent('[data-tpane="journal"] .pn-box')));
    // удалить из «Лора» — тоже в корзину; затем насовсем
    await p.evaluate(
      ([c, id]) =>
        VTT.PNotes.trash(
          VTT.Lore.book(c),
          VTT.Lore.book(c).pages.find(x => x.id === id)
        ),
      [camp, jr.id]
    );
    await wait(300);
    await p.click('[data-tpane="journal"] [data-pntrash]');
    await wait(300);
    await p.click(`.pn-tr [data-pnkill="${jr.id}"]`);
    await wait(400);
    ok(
      '«Удалить навсегда»: в корзине и в книге записи нет',
      await p.evaluate(
        ([c, id]) => {
          const B = VTT.Lore.book(c);
          return !(B.notesTrash || []).some(x => x.id === id) && !B.pages.some(x => x.id === id);
        },
        [camp, jr.id]
      )
    );
    await p.keyboard.press('Escape');
    await wait(200);
    ok(
      'Esc закрывает окно записки',
      await (async () => {
        await p.click('[data-tpane="journal"] [data-pnnew="note"]');
        await wait(300);
        await p.keyboard.press('Escape');
        await wait(200);
        return !(await p.$('.pn-win'));
      })()
    );
    ok('без ошибок на странице', !errs.length, errs.join(' | ').slice(0, 300));
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(bad ? `ОШИБОК: ${bad} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
