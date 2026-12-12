// Вид и клавиатура после ревизии 0.043a на 1440 и 390: блок «масштаб карты» на столе (вложенные карты, «+»/«−», крошки)
// и окно записи лора поверх стола. Блок на экране и не под панелью быстрых действий или нижней шторкой, кнопки нажимаются,
// «+» раскрывает список и фокус остается на «+», Esc закрывает список; окно лора в пределах экрана, фокус в тексте,
// подсказка [[Название]] не превращается в кнопку броска, Esc закрывает окно и возвращает фокус туда, откуда открыли.
// Отдельно: отметка пустого черновика «Создания» не пишется в файл персонажа (Fresh в util-base.js, а не поле freshSig).
// Снимки — tools/tests/out/nst2-*.png. Запуск (нужен сервер на 8765): node tools/tests/nst2.js
const { chromium } = require('playwright');
const O = __dirname + '/out/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  async function fresh(w, h, errs) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
    p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    return p;
  }
  // кнопка на экране и сверху (щелчок попадет в нее)
  const reach = (p, sel) =>
    p.evaluate(sel => {
      const x = document.querySelector(sel);
      if (!x) return 'нет';
      const r = x.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return 'нулевой размер';
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return 'за краем экрана';
      const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return t === x || x.contains(t) ? 'ok' : 'перекрыт: ' + (t ? t.tagName + '.' + t.className : '—');
    }, sel);
  const overlap = (p, a, b2) =>
    p.evaluate(
      ([a, b2]) => {
        const A = document.querySelector(a),
          B = document.querySelector(b2);
        if (!A || !B || getComputedStyle(B).display === 'none') return false;
        const r = A.getBoundingClientRect(),
          s = B.getBoundingClientRect();
        if (!s.width || !s.height) return false;
        return r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top;
      },
      [a, b2]
    );
  const focusIs = (p, sel) => p.evaluate(sel => !!document.activeElement && document.activeElement.matches(sel), sel);
  const sceneMap = p => p.evaluate(async () => (await import('./table-state.js')).TS.sc.mapId);

  for (const [w, h] of [
    [1440, 900],
    [390, 800],
  ]) {
    const errs = [],
      p = await fresh(w, h, errs),
      tag = String(w);
    // ---------- карты: мир → «Материк» и «Остров», «Материк» → «Зона» ----------
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(800);
    await p.evaluate(() => (VTT.askText = async () => 'Мир'));
    await p.click('[data-mmnew="world"]');
    await p.waitForTimeout(1200);
    const ids = await p.evaluate(async () => {
      const { Parts } = await import('./util.js');
      const D = VTT.Maps._dbg(),
        st = D.store,
        W = D.M;
      W.name = 'Мир';
      const mk = (name, kind, parent) => {
        const m = JSON.parse(JSON.stringify(W));
        m.id = 'nst2' + Math.random().toString(36).slice(2);
        Object.assign(m, { name, kind, parent });
        m.layers.forEach(L => (L.items = []));
        st.maps.push(m);
        return m;
      };
      const R = mk('Материк с очень длинным названием для проверки переноса', 'region', W.id),
        R2 = mk('Остров', 'region', W.id),
        Z = mk('Зона', 'battle', R.id);
      const area = (M, x, y, child) =>
        M.layers[0].items.push({
          id: 'a' + Math.random().toString(36).slice(2),
          t: 'area',
          pts: [
            [x, y],
            [x + 200, y],
            [x + 200, y + 150],
            [x, y + 150],
          ],
          child,
        });
      area(W, 100, 100, R.id);
      area(W, 600, 400, R2.id);
      area(R, 200, 200, Z.id);
      await Parts.save('maps', 'maps', st);
      return { W: W.id, R: R.id, R2: R2.id, Z: Z.id };
    });
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1500);
    await p.evaluate(async id => (await import('./map-nest-table.js')).MapNestTable.go(id), ids.W);
    await p.waitForTimeout(2500);
    ok(`${tag}: на столе блок «масштаб карты»`, !!(await p.$('.tb-nest')));
    ok(`${tag}: «−» у мира недоступен`, await p.$eval('[data-nsout]', x => x.disabled).catch(() => false));
    let r = await reach(p, '[data-nsin]');
    ok(`${tag}: «+» на экране и не перекрыт`, r === 'ok', r);
    ok(`${tag}: блок не заходит на панель быстрых действий`, !(await overlap(p, '.tb-nest', '.tb-hot')));
    await p.mouse.move(3, Math.round(h / 2));
    await p.focus('[data-nsin]');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(700);
    ok(`${tag}: «+» без привязки под курсором раскрыл список из двух карт`, (await p.$$('.tb-nest-l [data-nsgo]')).length === 2);
    ok(
      `${tag}: после раскрытия фокус на «+», aria-expanded`,
      (await focusIs(p, '[data-nsin]')) && (await p.$eval('[data-nsin]', x => x.getAttribute('aria-expanded'))) === 'true'
    );
    ok(`${tag}: раскрытый блок не заходит на панель быстрых действий`, !(await overlap(p, '.tb-nest', '.tb-hot')));
    ok(`${tag}: раскрытый блок не под нижней шторкой`, !(await overlap(p, '.tb-nest', '.tb.fv.tb2 .tb-side')) || w > 760);
    r = await reach(p, `.tb-nest-l [data-nsgo="${ids.R}"]`);
    ok(`${tag}: строка списка с длинным именем на экране`, r === 'ok', r);
    await p.screenshot({ path: O + `nst2-${tag}-nest.png` });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok(`${tag}: Esc закрыл список, фокус на «+»`, !(await p.$('.tb-nest-l')) && (await focusIs(p, '[data-nsin]')));
    ok(`${tag}: Esc не увел со стола`, (await p.evaluate(() => VTT.state.view)) === 'table');
    await p.click('[data-nsin]');
    await p.waitForTimeout(500);
    await p.click(`.tb-nest-l [data-nsgo="${ids.R}"]`);
    await p.waitForTimeout(2500);
    ok(`${tag}: щелчок по строке списка открыл «Материк»`, (await sceneMap(p)) === ids.R);
    const cr = await p.$eval('.tb-nest-cr', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(`${tag}: крошки «Мир › Материк…»`, /Мир › Материк/.test(cr), cr);
    r = await reach(p, '[data-nsout]');
    ok(`${tag}: «−» на экране и не перекрыт`, r === 'ok', r);
    await p.click('[data-nsin]');
    await p.waitForTimeout(2500);
    ok(`${tag}: «+» с одной вложенной картой сразу открыл «Зону»`, (await sceneMap(p)) === ids.Z);
    ok(`${tag}: у «Зоны» «+» недоступен`, await p.$eval('[data-nsin]', x => x.disabled).catch(() => false));
    await p.screenshot({ path: O + `nst2-${tag}-zone.png` });
    await p.click('[data-nsout]');
    await p.waitForTimeout(2500);
    ok(`${tag}: «−» вернул к «Материку»`, (await sceneMap(p)) === ids.R);
    await p.click(`.tb-nest-cr [data-nsgo="${ids.W}"]`);
    await p.waitForTimeout(2500);
    ok(`${tag}: крошка «Мир» вернула к миру`, (await sceneMap(p)) === ids.W);

    // ---------- окно записи лора поверх стола ----------
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      if (!TS.store.camp) TS.store.camp = VTT.Lore.newCampaign('Тестовая кампания', 'dnd2024').id;
      VTT.Table.kit.draw();
    });
    await p.click('[data-ttab="journal"]').catch(() => {});
    await p.waitForTimeout(700);
    const nb = await p.$('[data-tjnew]');
    ok(`${tag}: на столе есть «Новая запись»`, !!nb);
    if (nb) {
      await nb.focus();
      await p.keyboard.press('Enter');
      await p.waitForTimeout(800);
    }
    const lw = await p.evaluate(() => {
      const x = document.querySelector('.lw-win');
      if (!x) return null;
      const r = x.getBoundingClientRect(),
        t = x.querySelector('[data-lwt]').getBoundingClientRect(),
        c = x.querySelector('[data-lwc]').getBoundingClientRect();
      return {
        in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
        wide: t.width >= c.width - 1,
        rl: x.querySelectorAll('.lw-b p.muted .rl').length,
        code: x.querySelectorAll('.lw-b p.muted code').length,
        view: VTT.state.view,
      };
    });
    ok(`${tag}: окно записи открылось, стол на месте`, lw && lw.view === 'table', JSON.stringify(lw));
    ok(`${tag}: окно целиком на экране`, lw && lw.in);
    ok(`${tag}: поле «Название» не уже поля «Раздел»`, lw && lw.wide);
    ok(`${tag}: подсказка [[Название]] — образец, а не кнопка броска`, lw && lw.rl === 0 && lw.code === 2, lw && `${lw.rl}/${lw.code}`);
    ok(`${tag}: фокус в тексте записи`, await focusIs(p, '[data-lwe]'));
    for (const s of ['[data-lwx]', '[data-lwgo]', '[data-lwt]', '[data-lwp]']) {
      r = await reach(p, '.lw-win ' + s);
      ok(`${tag}: ${s} на экране и не перекрыт`, r === 'ok', r);
    }
    await p.waitForTimeout(400);
    await p.screenshot({ path: O + `nst2-${tag}-lore.png` });
    await p.keyboard.type('Строка из проверки.');
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    ok(`${tag}: Esc закрыл окно записи`, !(await p.$('.lw-win')));
    ok(`${tag}: фокус вернулся на «Новая запись»`, await focusIs(p, '[data-tjnew]'));
    const saved = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return VTT.Lore.book(TS.store.camp).pages.some(x => /Строка из проверки/.test(x.html || ''));
    });
    ok(`${tag}: текст записи сохранен`, saved);
    // открыть снова и закрыть крестиком
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const pg = VTT.Lore.book(TS.store.camp).pages.find(x => /Строка из проверки/.test(x.html || ''));
      VTT.Lore.openWindow({ book: TS.store.camp, id: pg.id });
    });
    await p.waitForTimeout(500);
    ok(
      `${tag}: запись открывается снова с текстом`,
      /Строка из проверки/.test(await p.$eval('[data-lwe]', x => x.textContent).catch(() => ''))
    );
    await p.click('.lw-win [data-lwx]');
    await p.waitForTimeout(300);
    ok(`${tag}: крестик закрыл окно`, !(await p.$('.lw-win')));
    ok(`${tag}: без ошибок страницы и консоли`, !errs.length, errs.join('; '));
    await p.context().close();
  }

  // ---------- черновик «Создания»: отметка вне файла персонажа ----------
  {
    const errs = [],
      p = await fresh(1440, 900, errs);
    const newDraft = async () => {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(900);
      await p.click('[data-pick="new"]');
      await p.waitForTimeout(400);
      await p.click('[data-sysgo="fom2"]');
      await p.waitForTimeout(1500);
      return p.evaluate(() => VTT.state.charId);
    };
    const file = id => p.evaluate(async id => await api.charLoad(id), id);
    const mark = id => p.evaluate(id => (JSON.parse(localStorage.getItem('vtt:fresh') || '{}') || {})[id] || null, id);
    const home = async () => {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(1200);
    };
    const has = id => p.evaluate(async id => (await api.charList()).some(x => x.id === id), id);
    let id = await newDraft();
    let c = await file(id);
    ok('черновик: в файле нет freshSig', c && !('freshSig' in c));
    ok('черновик: отметка в localStorage', !!(await mark(id)));
    await home();
    ok('нетронутый пустой черновик убран с главной, отметка снята', !(await has(id)) && !(await mark(id)));
    id = await newDraft();
    await p.evaluate(async () => {
      VTT.state.char.facts[0].v = '30';
      await api.charSave(VTT.state.char);
    });
    await home();
    c = await file(id);
    ok('измененный черновик остался, freshSig в файле нет, отметка снята', (await has(id)) && c && !('freshSig' in c) && !(await mark(id)));
    // персонажи прежних версий с полем freshSig
    const legacy = await p.evaluate(async () => {
      const { Fresh } = await import('./util-base.js');
      const base = await api.charLoad(VTT.state.charId);
      const a = JSON.parse(JSON.stringify(base)),
        z = JSON.parse(JSON.stringify(base));
      a.id = 'lgA' + Date.now();
      a.facts[0].v = '';
      a.freshSig = Fresh.sigOf(a);
      z.id = 'lgZ' + Date.now();
      z.freshSig = 'старый слепок';
      await api.charSave(a);
      await api.charSave(z);
      return { a: a.id, z: z.id };
    });
    await home();
    c = await file(legacy.z);
    ok('прежний нетронутый черновик с freshSig в файле убран', !(await has(legacy.a)));
    ok('у прежнего измененного freshSig из файла убран', (await has(legacy.z)) && c && !('freshSig' in c));
    const dup = await p.evaluate(async id => {
      const { cleanChar } = await import('./util.js');
      return cleanChar({ id, freshSig: 'x', texts: [], journal: [] });
    }, legacy.z);
    ok('cleanChar снимает freshSig (открытие листа, экспорт и копия с главной)', !('freshSig' in dup));
    ok('черновик: без ошибок страницы и консоли', !errs.length, errs.join('; '));
    await p.context().close();
  }
  const good = res.filter(Boolean).length;
  console.log(`nst2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
