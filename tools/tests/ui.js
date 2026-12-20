// Проверки интерфейса с утверждениями: создание персонажа в каждой системе, вкладки листа, компендиум,
// боковая панель добавления, стол и атака по цели с отменой. Запуск (нужен сервер на 8765, см. README):
//   node -r ./tools/tests/nodbg.js tools/tests/ui.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    if (process.env.V) console.log(cond ? '  +' : '  -', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  ok('В окне нет отладочных имен модулей', await p.evaluate(() => typeof window.Table === 'undefined' && typeof window.VTT === 'object'));
  // вид по умолчанию «Кованый» (ui-look.js, 14.12.2026): управление — Inter; «Старый интерфейс» — прежний Roboto
  ok(
    'Шрифт приложения по умолчанию — Inter (вид «Кованый»)',
    /^"?Inter/.test(await p.evaluate(() => getComputedStyle(document.body).fontFamily))
  );
  const bad = async () => /Ошибка в приложении|Что-то пошло не так/.test((await p.textContent('#toast').catch(() => '')) || '');
  const SYS = ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e'];
  for (const sys of SYS) {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(2200);
    ok(`${sys}: создание открылось`, await p.$('[data-step]'));
    // правила предупреждают, но не запрещают: новый персонаж с нарушениями (пустой мастер) открывает лист с предупреждением
    await p.click('[data-tab="sheet"]');
    await p.waitForTimeout(500);
    ok(
      `${sys}: лист открывается и при нарушениях правил, число замечаний на значке`,
      !(await p.$('[data-step]')) && !!(await p.$('[data-act="choices"] .badge.bad'))
    );
    // дальше проверяется сам лист: персонаж считается уже созданным
    await p.evaluate(async s => {
      state.char.name = 'Проверка ' + s;
      delete state.char.wiz;
      await api.charSave(state.char);
    }, sys);
    await p.click('[data-tab="sheet"]');
    await p.waitForTimeout(600);
    // GURPS и АвПП: у нового персонажа по умолчанию «Новый» вид листа (решение автора 20.12.2026); дальше проверяется
    // «Старый» (лист с вкладками), выбранный явно, как в «Макете» → «Вид листа»
    if (sys === 'gurps4' || sys === 'avpp') {
      ok(`${sys}: по умолчанию «Новый» вид листа`, await p.evaluate(() => document.getElementById('view').classList.contains('sh-wv')));
      await p.evaluate(async () => {
        VTT.GSheet.setView(state.char, '');
        await api.charSave(state.char);
      });
      await p.click('[data-tab="texts"]').catch(() => {});
      await p.waitForTimeout(300);
      await p.click('[data-tab="sheet"]');
      await p.waitForTimeout(600);
    }
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    ok(`${sys}: лист с вкладками`, tabs.length >= 2, String(tabs.length));
    let blocks = 0;
    for (const t of tabs) {
      await p.click(`.stabs [data-ptab="${t}"]`);
      await p.waitForTimeout(150);
      blocks += await p.$$eval('#view section, #view .blk, #view .card', x => x.length);
    }
    ok(`${sys}: на вкладках есть блоки`, blocks > tabs.length, String(blocks));
    ok(`${sys}: без сообщения об ошибке`, !(await bad()));
    // вид: вкладку листа можно скрыть и вернуть, блок — свернуть; выбор переживает перерисовку
    if (tabs.length > 2) {
      await p.click('.stabs-m > summary');
      const last = tabs[tabs.length - 1];
      await p.uncheck(`[data-ptabh="${last}"]`);
      await p.click(`.stabs [data-ptab="${tabs[0]}"]`);
      await p.waitForTimeout(250);
      const shown = await p.$$eval('.stab[data-ptab]', x => x.filter(y => !y.hidden).length);
      ok(`${sys}: вкладка листа скрывается`, shown === tabs.length - 1, String(shown));
      const hd = await p.$('.tg > .w > .w-in > .blk > h3:first-child');
      if (hd) {
        await hd.click({ position: { x: 4, y: 6 } });
        await p.click('[data-tab="wizard"]');
        await p.waitForTimeout(300);
        await p.click('[data-tab="sheet"]');
        await p.waitForTimeout(500);
        ok(`${sys}: свернутый блок остается свернутым`, (await p.$$eval('.tg .folded', x => x.length)) === 1);
        await p.click('.tg .folded h3', { position: { x: 4, y: 6 } });
      }
      await p.click('.stabs-m > summary');
      await p.check(`[data-ptabh="${last}"]`);
      await p.click('h1, .brand, body', { position: { x: 5, y: 5 } }).catch(() => {});
      ok(`${sys}: вкладка листа возвращается`, (await p.$$eval('.stab[data-ptab]', x => x.filter(y => !y.hidden).length)) === tabs.length);
    }
    // компендиум
    await p.keyboard.press('Control+q');
    await p.waitForTimeout(700);
    const n = await p.$$eval('.cp-list [data-cpe]', x => x.length);
    ok(`${sys}: компендиум показывает записи`, n > 0, String(n));
    if (n) {
      await p.click('.cp-list [data-cpe] >> nth=0');
      await p.waitForTimeout(200);
      ok(`${sys}: карточка записи с названием`, (await p.textContent('.cp-r h3').catch(() => '')).length > 0);
    }
    if (sys === 'gurps4' && n) {
      // поиск идет по обоим названиям, в списке русское, под ним английское
      const top = async q => {
        await p.fill('.cp-q', q);
        await p.waitForTimeout(600);
        return p.$$eval('.cp-list [data-cpe] .cp-nm', x => (x[0] ? x[0].innerText.replace(/\s+/g, ' ') : ''));
      };
      const ru = await top('чувство опасн'),
        en = await top('danger sense');
      ok(
        'gurps4: компендиум ищет по русскому и по английскому названию',
        /Чувство опасности/.test(ru) && /Danger Sense/.test(ru) && ru === en,
        ru + ' | ' + en
      );
      await p.fill('.cp-q', '');
    }
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    if (await p.$('#mdl, .modal')) await p.click('.modal .x, #mdl .x').catch(() => {});
    // боковая панель добавления (кроме FoM2: там трюки добавляются своей кнопкой)
    const key = { gurps4: 'gadd', avpp: 'gadd', dnd2024: 'dadd', pf2e: 'padd' }[sys];
    if (key) {
      for (const t of tabs) {
        await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
        await p.waitForTimeout(150);
        if (await p.$(`[data-${key}="item"]`)) break;
      }
      const before = await p.evaluate(() => (state.char.data.equip || []).length);
      await p.click(`[data-${key}="item"]`);
      await p.waitForTimeout(700);
      ok(`${sys}: боковая панель открылась`, await p.$('#cpSide'));
      await p.click('.cp-add >> nth=0');
      await p.waitForTimeout(500);
      ok(`${sys}: «+» добавил предмет`, (await p.evaluate(() => (state.char.data.equip || []).length)) === before + 1);
      ok(`${sys}: отметка «есть»`, (await p.$$eval('.cp-have', x => x.length)) >= 1);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(200);
      ok(`${sys}: Esc закрыл панель`, !(await p.$('#cpSide')));
    }
  }
  // таблицы мастера создания: заголовки столбцов стоят над своими столбцами
  for (const [sys, stepName] of [
    ['gurps4', 'Атрибуты'],
    ['dnd2024', 'Характеристики'],
  ]) {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(900);
    await p.click(`.wz-s:has-text("${stepName}")`);
    await p.waitForTimeout(400);
    const off = await p.evaluate(() =>
      Math.max(
        0,
        ...[...document.querySelectorAll('table')]
          .filter(
            t => t.tHead && t.tBodies[0] && t.tBodies[0].rows[0] && t.tHead.rows[0].cells.length === t.tBodies[0].rows[0].cells.length
          )
          .flatMap(t =>
            [...t.tHead.rows[0].cells].map((c, i) =>
              Math.abs(c.getBoundingClientRect().left - t.tBodies[0].rows[0].cells[i].getBoundingClientRect().left)
            )
          )
      )
    );
    ok(`${sys}: заголовки столбцов над столбцами (шаг «${stepName}»)`, off < 2, 'сдвиг ' + off);
  }
  // PF2e, мастер: «взять предмет» на шаге снаряжения (после выноса мастера из движка тут путались две функции с одним именем)
  {
    await p.click('#goHome');
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="pf2e"]');
    await p.waitForTimeout(900);
    await p.click('.wz-s:has-text("Снаряжение")');
    await p.waitForTimeout(500);
    const before = errs.length;
    await p.click('[data-peadd] >> nth=0');
    await p.waitForTimeout(500);
    ok(
      'PF2e: предмет из библиотеки берется на шаге «Снаряжение»',
      errs.length === before && (await p.evaluate(() => (VTT.state.char.data.equip || []).length)) === 1
    );
  }
  // экспорт: альбомный PDF и HTML-файл листа (HTML собирается и проверяется на месте)
  await p.click('#goHome');
  await p.click('.copen >> nth=0');
  await p.waitForTimeout(900);
  // первый в списке может быть еще в создании (тогда открывается мастер): здесь проверяется экспорт листа
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await p.click('[data-tab="sheet"]');
  await p.waitForTimeout(600);
  const sheetTabs = await p.$$eval('.stab[data-ptab]', x => x.map(y => y.textContent));
  await p.click('[data-tab="export"]');
  await p.waitForTimeout(400);
  ok('Экспорт: есть альбомный PDF и HTML', (await p.$('[data-ex="landpdf"]')) && (await p.$('[data-ex="html"]')));
  await p.evaluate(() => {
    window.__html = '';
    api.saveText = async (n, t) => {
      window.__html = t;
      return n;
    };
  });
  await p.click('[data-ex="html"]');
  await p.waitForTimeout(1500);
  const html = await p.evaluate(() => window.__html);
  ok(
    'HTML-файл собран целиком',
    html.startsWith('<!doctype html>') &&
      html.includes('class="pf-head"') &&
      html.includes('<style>') &&
      !/<button(?![^>]*class="(?:stab|exb))/.test(html.split('<body')[1] || ''),
    String(html.length)
  );
  ok(
    'HTML-файл: картинки приложения вложены, ссылок на файлы приложения нет',
    !/(?:systems|assets)\/[\w./-]+\.(?:png|jpe?g|webp|svg)/.test(html)
  );
  ok('HTML-файл: блоки листа и заголовки вкладок на месте', (html.match(/class="w[ "]/g) || []).length >= 5 && html.includes('pg-title'));
  // файл открывается отдельно: вкладки те же, что на листе, и переключаются
  {
    const q = await b.newPage();
    await q.setContent(html);
    const tabs = await q.$$eval('.stab', x => x.map(y => y.textContent));
    await q.click('.stab:nth-child(2)');
    const on = await q.$$eval('.ex-pg', x => x.map(y => (y.offsetHeight > 0 ? 1 : 0)).join(''));
    ok(
      'HTML-файл: вкладки как на листе и переключаются',
      tabs.length >= 2 && tabs.join('|') === sheetTabs.join('|') && /^01/.test(on) && on.replace(/0/g, '') === '1',
      tabs.join('|') + ' ' + on
    );
    await q.close();
  }
  // стол: два персонажа GURPS, цель, атака
  await p.click('#goHome');
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(2200);
  await p.evaluate(async () => {
    state.char.name = 'Боец стола';
    const S = state.sys;
    GURPS4.take(S, state.char, { raw: S.lib.equipment.find(e => e.name === 'Broadsword'), type: 'item' });
    await api.charSave(state.char);
  });
  await p.click('#goHome');
  await p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]'));
  await p.waitForTimeout(900);
  ok('Стол открылся', await p.$('.tb-cv'));
  await p.click('[data-tui="left"]');
  for (const nm of ['Боец стола', 'Проверка gurps4']) await p.click(`[data-taddc] >> text=${nm}`);
  await p.click('[data-tui="left"]');
  ok('Два токена на сцене', (await p.evaluate(() => Table._dbg().sc.tokens.length)) === 2);
  const pos = await p.evaluate(() => {
    const { view, sc } = Table._dbg(),
      r = document.querySelector('.tb-cv').getBoundingClientRect(),
      t = sc.tokens[0];
    return [r.x + view.x + (t.x + 35) * view.s, r.y + view.y + (t.y + 35) * view.s];
  });
  await p.mouse.click(pos[0], pos[1]);
  await p.waitForTimeout(900);
  // щелчок только выбирает токен (0.047a): мини-лист с выбором цели — кнопкой «Мини-лист» справа
  if (await p.$('[data-tmini]')) await p.click('[data-tmini]');
  await p.waitForTimeout(500);
  if (!(await p.$('[data-ttgt]'))) {
    await p.waitForTimeout(1500);
    await p.mouse.click(pos[0], pos[1]);
    await p.waitForTimeout(500);
  }
  ok('Панель токена с выбором цели', await p.$('[data-ttgt]'));
  await p.selectOption('[data-ttgt]', { label: 'Проверка gurps4' });
  await p.waitForTimeout(400);
  ok('Есть кнопки атак', (await p.$$eval('[data-tatk]', x => x.length)) > 0);
  await p.click('[data-tatk] >> nth=0');
  await p.waitForTimeout(500);
  ok('Атака записана в журнал', (await p.$$eval('.tb-alog li', x => x.length)) >= 1);
  ok('Стол: без сообщения об ошибке', !(await bad()));
  await p.click('[data-tcround]').catch(() => {});
  ok('Нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  let n = 0;
  for (const r of res) {
    if (!r.ok) {
      n++;
      console.log('ОШИБКА', r.name, r.info ? '| ' + r.info : '');
    }
  }
  console.log(`ui: ${res.length - n} из ${res.length}` + (n ? ' — ЕСТЬ ОШИБКИ' : ' OK'));
  await b.close();
  process.exit(n ? 1 : 0);
})().catch(e => {
  console.log('ui: сценарий оборвался —', e.message.split('\n')[0]);
  process.exit(1);
});
