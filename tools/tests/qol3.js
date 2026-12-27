// Удобства 0.036h, часть 1 — игрок и общее: избранное на листе, история версий, шпаргалка боя, случайное имя в «Создании»,
// автокопии, тур, пробная кампания, «Что нового», масштаб и размер текста листа, «Без анимаций», крупные значки, контраст.
// Запуск (нужен сервер на 8765): node tools/tests/qol3.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const path = require('path');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  const toast = () => p.$eval('#toast', x => x.textContent).catch(() => '');
  const wait = ms => p.waitForTimeout(ms);
  const closeMdl = async () => {
    await p.evaluate(() => document.querySelectorAll('#mdl, .cs-win').forEach(x => x.remove()));
    await wait(100);
  };
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await wait(1500);
  try {
    // ---------- персонажи: GURPS и D&D ----------
    await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        E = Sys.eng(S),
        // лист с вкладками («Старый» вид): звезды избранного у бросков навыков; «Новый» вид по умолчанию — на «Инвентаре»
        c = { id: 'qg', name: 'Проба', system: 'gurps4', view: 'tabs', data: E.blank(S) };
      for (const n of ['Broadsword', 'Stealth']) {
        E.take(S, c, { raw: S.lib.skills.find(x => x.name === n), type: 'skill' });
        c.data.skills[c.data.skills.length - 1].points = 4;
      }
      E.take(S, c, { raw: S.lib.equipment.find(x => x.name === 'Broadsword'), type: 'item' });
      await api.charSave(c);
      const S2 = await Sys.get('dnd2024'),
        E2 = Sys.eng(S2);
      await api.charSave({ id: 'qd', name: 'Дэнд', system: 'dnd2024', data: E2.blank(S2) });
    });
    await p.evaluate(() => go('char', { charId: 'qg', tab: 'sheet', char: null }));
    await wait(1500);
    // ---------- 1. избранное ----------
    ok(
      'избранное: пока пусто — одна звезда в шапке, без строки над листом',
      !!(await p.$('.shead .sh-fav')) && !/\S/.test(await p.$eval('#favBox', x => x.textContent).catch(() => ''))
    );
    const rollSel = '#cv .sheet button.roll[data-wroll]';
    await p.hover(rollSel);
    await wait(150);
    ok('избранное: звезда появляется у броска под мышью', await p.$('.fav-st'));
    const stKey = await p.$eval(rollSel, x => JSON.parse(x.dataset.wroll).title);
    await p.click('.fav-st');
    await wait(300);
    ok(
      'избранное: бросок попал в блок',
      (await p.$$eval('#favBox .fav-run', L => L.map(x => x.textContent))).some(t => t.includes(stKey.slice(0, 6))),
      stKey
    );
    ok('избранное: хранится по персонажу в kv favs', (await p.evaluate(() => api.kvGet('favs', null))).qg.length === 1);
    ok('избранное: файл персонажа не изменился', !JSON.stringify(await p.evaluate(() => api.charLoad('qg'))).includes('fav'));
    // звезда с клавиатуры: фокус на броске, Tab — звезда. Tab после щелчка мышью открывает меню (app-menu.js, 20.12.2026),
    // по кнопкам Tab ходит, когда обход уже идет с клавиатуры: Shift+Tab начинает обход
    await p.keyboard.press('Shift+Tab');
    const second = await p.evaluateHandle(() => [...document.querySelectorAll('#cv .sheet button.roll[data-wroll]')][1]);
    await second.focus();
    await wait(100);
    await p.keyboard.press('Tab');
    ok('избранное: звезда достижима с клавиатуры', await p.evaluate(() => document.activeElement.classList.contains('fav-st')));
    await p.keyboard.press('Enter');
    await wait(300);
    ok('избранное: второй бросок добавлен с клавиатуры', (await p.$$('#favBox .fav-run')).length === 2);
    // бросок из блока
    const before = await p.evaluate(() => rollLog.length);
    await p.click('#favBox .fav-run');
    await wait(500);
    const mdlBtn = await p.$('#mdl .btn:not(.ghost)');
    if (mdlBtn) await mdlBtn.click();
    await wait(400);
    ok('избранное: нажатие в блоке бросает', (await p.evaluate(() => rollLog.length)) > before || (await p.$('#bsk:not([hidden]), #mdl')));
    await p.evaluate(() => {
      document.querySelector('#dice').hidden = true;
      const m = document.querySelector('#mdl');
      if (m) m.remove();
    });
    await p.click('#favBox .fav-x');
    await wait(300);
    ok('избранное: крестик убирает бросок', (await p.$$('#favBox .fav-run')).length === 1);
    await p.evaluate(() => render());
    await wait(900);
    ok('избранное: блок переживает перерисовку листа', (await p.$$('#favBox .fav-run')).length === 1);
    ok('избранное: окно персонажа на столе получает блок', /fav-q/.test(await p.evaluate(() => Fav.quickHtml('qg'))));
    // ---------- 2. история версий ----------
    await p.click('[data-qol="versions"]');
    await wait(400);
    ok('версии: пустое состояние с подсказкой', /Версий пока нет/.test(await p.$eval('#mdl', x => x.textContent)));
    await p.fill('#verNote', 'до боя');
    await p.click('[data-ver="save"]');
    await wait(500);
    ok('версии: ручная версия с заметкой в списке', /до боя/.test(await p.$eval('.ver-l', x => x.textContent).catch(() => '')));
    ok('версии: лежат отдельно от файла персонажа', (await p.evaluate(() => api.histGet('qg'))).length === 1);
    await closeMdl();
    // правка: потеря ЕЖ и рост очков (опыт) — автоснимок «уровень или опыт»
    await p.evaluate(async () => {
      state.char.data.hpLost = 3;
      await api.charSave(state.char);
      await render();
      await new Promise(r => setTimeout(r, 300));
      state.char.data.total = 160;
      await api.charSave(state.char);
      await render();
    });
    await wait(900);
    let H = await p.evaluate(() => api.histGet('qg'));
    ok(
      'версии: изменение очков персонажа дает автоснимок прежнего состояния',
      H.some(v => v.kind === 'level' && JSON.parse(v.j).data.total === 150 && JSON.parse(v.j).data.hpLost === 3)
    );
    await p.click('[data-qol="versions"]');
    await wait(400);
    await p.click('.ver-l li:last-child [data-ver="view"]');
    await wait(300);
    const dtxt = await p.$eval('#verDiff', x => x.textContent);
    ok(
      'версии: «Посмотреть» показывает, какие числа изменились',
      /Очки персонажа/.test(dtxt) && /150/.test(dtxt) && /160/.test(dtxt),
      dtxt.slice(0, 120)
    );
    await p.click('.ver-l li:last-child [data-ver="back"]');
    await wait(900);
    const cur = await p.evaluate(() => api.charLoad('qg'));
    ok('версии: «Вернуть эту версию» возвращает данные', cur.data.total === 150 && !cur.data.hpLost);
    H = await p.evaluate(() => api.histGet('qg'));
    ok(
      'версии: перед возвратом текущее состояние сохранено снимком',
      H.some(v => v.kind === 'back' && JSON.parse(v.j).data.total === 160)
    );
    // предел 30
    await p.evaluate(async () => {
      for (let i = 0; i < 34; i++) await Versions.snap(state.char, 'manual', 'n' + i);
    });
    ok('версии: хранятся последние 30', (await p.evaluate(() => api.histGet('qg'))).length === 30);
    // первая правка за день
    await p.evaluate(async () => {
      await api.histSet('qd', []);
    });
    await p.evaluate(() => go('char', { charId: 'qd', tab: 'sheet', char: null }));
    await wait(1200);
    await p.evaluate(async () => {
      state.char.data.xp = 0;
      await Versions.changed(state.char);
    });
    await wait(300);
    const Hd = await p.evaluate(() => api.histGet('qd'));
    ok('версии: первая правка за день — снимок состояния до нее', Hd.length === 1 && Hd[0].kind === 'day');
    await p.evaluate(() => Versions.changed(state.char));
    await wait(200);
    ok('версии: второй раз за день снимок не делается', (await p.evaluate(() => api.histGet('qd'))).length === 1);
    // ---------- 4. шпаргалка боя ----------
    await p.click('#topAct [data-qol="cheat"]');
    await wait(500);
    ok('шпаргалка: с листа D&D открывается на D&D', (await p.$eval('.cs-body', x => x.dataset.cseng)) === 'dnd2024');
    const dnd = await p.$eval('.cs-body', x => x.textContent);
    ok(
      'шпаргалка D&D: укрытие и состояния из данных, действия по SRD 5.2.1',
      /половинное/.test(dnd) && /Ослеплен/.test(dnd) && /Уклонение/.test(dnd) && !/в данных приложения нет/.test(dnd)
    );
    await p.click('[data-cssys="gurps4"]');
    await wait(400);
    const man = await p.$$eval('[data-cs="man"] tr', L => L.length - 1),
      manN = await p.evaluate(async () => Object.keys((await import('./combat.js')).MAN).filter(Boolean).length);
    ok('шпаргалка GURPS: маневры — все из combat.js', man === manN && man > 15, `${man}/${manN}`);
    const gt = await p.$eval('.cs-body', x => x.textContent);
    ok('шпаргалка GURPS: число выстрелов и дальность взяты из функций правил', /5–8/.test(gt) && /до 2/.test(gt) && /с\. 373/.test(gt));
    await p.fill('.cs-q', 'прицел');
    await wait(200);
    ok('шпаргалка: поиск оставляет подходящие строки', (await p.$$eval('[data-cs="man"] tr:not([hidden])', L => L.length)) === 2);
    for (const k of ['pf2e', 'fate-fom2']) {
      await p.click(`[data-cssys="${k}"]`);
      await wait(400);
      ok('шпаргалка ' + k + ': открывается, состояния есть', (await p.$$('.cs-c > div')).length > 5);
    }
    await closeMdl();
    await p.keyboard.press('F1');
    await wait(300);
    ok('справка: кнопки тура, «Что нового», примера и шпаргалки', (await p.$$('#mdl .qol-help [data-qol]')).length === 4);
    await closeMdl();
    // ---------- 6. случайное имя в «Создании» ----------
    await p.evaluate(() => go('char', { charId: 'qd', tab: 'wizard', char: null, step: 'name' }));
    await wait(1200);
    ok('имя: кнопка у поля имени в «Создании»', await p.$('.wz-body input[data-c="name"] + .ng-b'));
    await p.click('.wz-body .ng-b');
    await wait(400);
    const nm1 = await p.$eval('.wz-body input[data-c="name"]', x => x.value);
    ok('имя: кнопка вписывает имя из слогов', nm1.length >= 2 && nm1 !== 'Дэнд', nm1);
    await wait(700);
    ok('имя: имя сохранено персонажу', (await p.evaluate(() => api.charLoad('qd'))).name === nm1);
    ok(
      'имя: встроенные слоговые стили — короткие слоги',
      await p.evaluate(() => NameGen.DEF.every(s => s.a.split(' ').every(w => w.length <= 5)))
    );
    // стили в настройках
    await p.evaluate(() => go('about'));
    await wait(700);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    ok('настройки: раздел «Удобства»', await p.$('[data-qset="scale"]'));
    await p.click('#view [data-qol="names"]');
    await wait(300);
    await p.fill('.ng-s textarea[data-ngf="a"]', 'Зю Жа');
    await p.fill('.ng-s textarea[data-ngf="b"]', '');
    await p.fill('.ng-s textarea[data-ngf="c"]', 'к');
    await wait(300);
    // основной способ — библиотека имен; проверяется слоговой стиль: он выбирается основным
    await p.check('.ng-s input[data-ngcur]:not([data-ngcur="lib"])');
    await wait(300);
    const made = await p.evaluate(() => Array.from({ length: 8 }, () => NameGen.make()));
    ok(
      'имя: свои слоги стиля работают и хранятся в kv',
      made.every(n => /^(Зюк|Жак)$/.test(n)) && (await p.evaluate(() => api.kvGet('namegen', null))).styles[0].a === 'Зю Жа',
      made.join(',')
    );
    await closeMdl();
    // ---------- 13. масштаб и размер текста ----------
    const setRange = (k, v) =>
      p.$eval(
        `#view [data-qset="${k}"]`,
        (el, v) => {
          el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        },
        v
      );
    await setRange('scale', 120);
    await wait(400);
    ok('масштаб: 120% применен (в браузере — CSS zoom)', (await p.evaluate(() => document.documentElement.style.zoom)) === '1.2');
    ok(
      'масштаб: подсказка про Ctrl+колесо и Ctrl+0',
      /Ctrl\+колесо/.test(await p.$eval('#view', x => x.textContent)) && /Ctrl\+0/.test(await p.$eval('#view', x => x.textContent))
    );
    await p.reload();
    await wait(1500);
    ok(
      'масштаб: запомнен после перезапуска',
      (await p.evaluate(() => document.documentElement.style.zoom)) === '1.2' && (await p.evaluate(() => Qol.get('scale'))) === 120
    );
    await p.evaluate(() => Qol.set('scale', 100));
    await wait(300);
    ok('масштаб: 100% возвращает обычный размер', (await p.evaluate(() => document.documentElement.style.zoom)) === '');
    await p.evaluate(() => go('about'));
    await wait(500);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await wait(700);
    await setRange('sheetText', 130);
    await wait(300);
    await p.evaluate(() => go('char', { charId: 'qg', tab: 'sheet', char: null }));
    await wait(1200);
    ok(
      'размер текста листа: 130% действует только на лист',
      (await p.$eval('#cv .sheet', x => getComputedStyle(x).zoom)) === '1.3' &&
        (await p.$eval('.top', x => getComputedStyle(x).zoom)) === '1'
    );
    await p.evaluate(() => Qol.set('sheetText', 100));
    // ---------- 14. доступность ----------
    ok(
      'без анимаций: по умолчанию как в системе (выключено)',
      !(await p.evaluate(() => document.documentElement.classList.contains('no-anim')))
    );
    await p.evaluate(() => Qol.set('noAnim', true));
    await wait(100);
    ok(
      'без анимаций: переходы отключены',
      (await p.evaluate(() => document.documentElement.classList.contains('no-anim'))) &&
        parseFloat(await p.$eval('#toast', x => getComputedStyle(x).transitionDuration)) < 0.001
    );
    await p.evaluate(() => Qol.set('noAnim', null));
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await wait(200);
    ok('без анимаций: уважает prefers-reduced-motion', await p.evaluate(() => document.documentElement.classList.contains('no-anim')));
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.evaluate(() => Qol.set('bigConds', true));
    const rBig = await p.evaluate(() => {
      const calls = [];
      const ctx = new Proxy(
        {},
        {
          get: (t, k) => (k === 'arc' ? (x, y, r) => calls.push(r) : typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : undefined),
          set: () => true,
        }
      );
      Conds.drawOn(ctx, 'gurps4', { conds: [{ id: 'stun', n: 0, rounds: 0 }] }, 100, 0, 70);
      Qol.set('bigConds', false);
      Conds.drawOn(ctx, 'gurps4', { conds: [{ id: 'stun', n: 0, rounds: 0 }] }, 100, 0, 70);
      return calls;
    });
    ok(
      'крупные значки состояний: на токене в полтора раза больше',
      rBig.length === 2 && Math.abs(rBig[0] / rBig[1] - 1.5) < 0.01,
      rBig.join('/')
    );
    ok(
      'значки состояний различаются рисунком, не только цветом',
      await p.evaluate(() => new Set(Conds.list('gurps4').map(c => Conds.icoOf(c.id) || c.sym)).size > 20)
    );
    let cOut = '';
    try {
      cOut = execFileSync('node', [path.join(__dirname, '..', 'contrast.js'), '--check'], { encoding: 'utf8' });
    } catch (e) {
      cOut = String(e.stdout || e.message);
    }
    ok('контраст подписей на темах по умолчанию не ниже 4,5:1', /контраст: OK/.test(cOut), cOut.split('\n').pop());
    // ---------- 10. автокопии ----------
    await p.evaluate(() => go('about'));
    await wait(500);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await wait(800);
    ok('автокопии: пустой список с подсказкой', /Копий пока нет/.test(await p.$eval('#qolBak', x => x.textContent)));
    await p.click('[data-qol="bakNow"]');
    await wait(600);
    ok(
      'автокопии: копия в списке с датой и размером',
      /\d\d\.\d\d\.\d{4} \d\d:\d\d/.test(await p.$eval('.bak-l', x => x.textContent)) &&
        /КБ|МБ/.test(await p.$eval('.bak-l', x => x.textContent))
    );
    const bk = await p.evaluate(() => JSON.parse(localStorage.getItem('forge:bak'))[0].data);
    ok(
      'автокопии: вид файла как у ручной копии',
      bk.app === 'VTT Workshop' &&
        bk.kind === 'backup' &&
        Array.isArray(bk.chars) &&
        Array.isArray(bk.templates) &&
        'fragments' in bk &&
        'store' in bk
    );
    // вернуть: меняем персонажа, восстанавливаем
    await p.evaluate(async () => {
      const c = await api.charLoad('qg');
      c.name = 'Испорчен';
      await api.charSave(c);
    });
    await p.click('.bak-l [data-qol="bakRestore"]');
    await wait(2500);
    ok('автокопии: «Восстановить» возвращает данные', (await p.evaluate(() => api.charLoad('qg'))).name === 'Проба');
    const L2 = await p.evaluate(() => api.bakList());
    ok(
      'автокопии: перед восстановлением сделана копия текущего состояния',
      L2.some(x => !x.auto) &&
        (await p.evaluate(
          () =>
            JSON.parse(localStorage.getItem('forge:bak'))
              .find(x => !x.auto)
              .data.chars.find(c => c.id === 'qg').name
        )) === 'Испорчен'
    );
    await p.evaluate(async () => {
      for (let i = 0; i < 12; i++) await api.bakAuto();
    });
    ok('автокопии: остаются последние 10', (await p.evaluate(() => api.bakList())).filter(x => x.auto).length === 10);
    ok(
      'автокопии: в автопроверке сами не идут, выключаются настройкой',
      (await p.evaluate(() => Qol.auto())) === false && (await p.evaluate(() => Qol.DEF.bak)) === true
    );
    await p.evaluate(() => {
      localStorage.setItem('vtt:qolAuto', '1');
      localStorage.removeItem('forge:bak');
    });
    await p.evaluate(() => Backups.tick(true));
    await wait(500);
    ok('автокопии: по расписанию копия делается (браузер)', (await p.evaluate(() => api.bakList())).length === 1);
    await p.evaluate(() => Qol.set('bak', false));
    await p.evaluate(() => Backups.tick(true));
    await wait(400);
    ok('автокопии: выключенные не делаются', (await p.evaluate(() => api.bakList())).length === 1);
    await p.evaluate(() => {
      Qol.set('bak', true);
      localStorage.removeItem('forge:bak');
      localStorage.removeItem('vtt:qolAuto');
    });
    // ---------- 12. «Что нового» ----------
    const wn = await p.evaluate(() => api.assetJson('whatsnew.json'));
    const ver = await p.evaluate(() => APP.version);
    // выпуски бывают разного размера (0.049c — 3 пункта, 0.050b — 11, 0.052a — 15): проверяется, что список есть и читается за раз
    ok('что нового: в whatsnew.json 3–15 пунктов текущей версии', wn[ver] && wn[ver].length >= 3 && wn[ver].length <= 15, ver);
    await p.evaluate(() => Welcome.newsCard());
    await wait(400);
    ok(
      'что нового: карточка с пунктами версии',
      (await p.$$('#wnCard .wn-l li')).length === 4 && (await p.$eval('#wnCard', x => x.textContent)).includes(ver)
    );
    await p.click('#wnCard .btn:not(.ghost)');
    await wait(300);
    ok('что нового: закрытая карточка запоминает версию', !(await p.$('#wnCard')) && (await p.evaluate(() => Qol.get('seenVer'))) === ver);
    await p.evaluate(() => Qol.run('whatsnew'));
    await wait(400);
    ok('что нового: полный список из справки', (await p.$$('#mdl .wn-l li')).length === wn[ver].length);
    await closeMdl();
    // автопоказ после смены версии
    await p.evaluate(async () => {
      localStorage.setItem('vtt:qolAuto', '1');
      await api.kvSet('qol', { seenVer: '0.001a', tourDone: true, bak: false });
    });
    await p.reload();
    await wait(2200);
    ok('что нового: после смены версии карточка показывается сама', await p.$('#wnCard'));
    await p.click('#wnCard [data-wn="x"]');
    await p.reload();
    await wait(2000);
    ok('что нового: второй раз не показывается', !(await p.$('#wnCard')));
    // ---------- 11. тур и пробная кампания ----------
    await p.evaluate(() => Qol.run('tour'));
    await wait(600);
    ok(
      'тур: карточка и подсветка настоящей кнопки',
      (await p.$('.tour-card')) && /Шаг 1 из 7/.test(await p.$eval('.tour-n', x => x.textContent))
    );
    const hole = await p.$eval('.tour-hole', x => x.getBoundingClientRect().toJSON()),
      tg = await p.$eval('[data-pick="new"]', x => x.getBoundingClientRect().toJSON());
    ok('тур: рамка стоит на кнопке «Новый персонаж»', Math.abs(hole.left + 6 - tg.left) < 2 && Math.abs(hole.top + 6 - tg.top) < 2);
    await p.keyboard.press('ArrowRight');
    await wait(250);
    ok('тур: клавиша → ведет дальше', /Шаг 2 из 7/.test(await p.$eval('.tour-n', x => x.textContent)));
    for (let i = 0; i < 5; i++) {
      await p.click('[data-tour="next"]');
      await wait(200);
    }
    ok(
      'тур: на последнем шаге — «Создать пробную кампанию»',
      /Шаг 7 из 7/.test(await p.$eval('.tour-n', x => x.textContent)) && (await p.$('.tour [data-qol="sample"]'))
    );
    await p.click('[data-tour="next"]');
    await wait(300);
    ok('тур: после «Готово» закрыт и отмечен пройденным', !(await p.$('.tour')) && (await p.evaluate(() => Qol.get('tourDone'))) === true);
    await p.evaluate(() => Qol.run('tour'));
    await wait(500);
    await p.keyboard.press('Escape');
    await wait(300);
    ok('тур: Esc пропускает', !(await p.$('.tour')));
    // сам тур — только на пустой программе
    await p.evaluate(async () => {
      for (const c of await api.charList()) await api.charDelete(c.id);
      await api.kvSet('qol', { tourDone: false, bak: false });
    });
    await p.reload();
    await wait(2500);
    ok('тур: на пустой программе начинается сам', await p.$('.tour-card'));
    await p.click('[data-tour="skip"]');
    await wait(300);
    await p.reload();
    await wait(2000);
    ok('тур: после «Пропустить» больше не показывается', !(await p.$('.tour')) && !(await p.$('#wnCard')));
    await p.evaluate(() => localStorage.removeItem('vtt:qolAuto'));
    // пробная кампания
    const n0 = (await p.evaluate(() => api.charList())).length;
    ok('пример: без нажатия ничего не создается', n0 === 0 && !(await p.evaluate(() => api.kvGet('sample', null))));
    await p.keyboard.press('F1');
    await wait(300);
    await p.click('#mdl [data-qol="sample"]');
    await wait(2500);
    const smp = await p.evaluate(() => api.kvGet('sample', null)),
      chars = await p.evaluate(() => api.charList()),
      sysN = await p.evaluate(async () => (await api.sysList()).filter(s => ENGINES[s.engine]).length);
    ok(
      'пример: по пустому персонажу на каждую систему, все с пометкой «Пример»',
      chars.length === sysN && chars.every(c => /^Пример: /.test(c.name)),
      `${chars.length}/${sysN}`
    );
    ok('пример: кампания «Пример» в лоре', await p.evaluate(id => !!Lore.book(id) && /^Пример/.test(Lore.book(id).name), smp.book));
    const sc = await p.evaluate(async id => (await Parts.load('table', 'scenes')).scenes.find(s => s.id === id), smp.scene);
    ok(
      'пример: пустая сцена с сеткой, привязана к кампании',
      sc && sc.grid && sc.grid.size > 0 && !sc.tokens.length && sc.camp === smp.book
    );
    await closeMdl();
    await p.evaluate(() => go('about'));
    await wait(500);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await wait(900);
    ok(
      'пример: кнопка в настройках стала «Удалить пробную кампанию»',
      /Удалить пробную кампанию/.test(await p.$eval('#qolIntro', x => x.textContent))
    );
    await p.click('#qolIntro [data-qol="sample"]');
    await wait(2000);
    ok(
      'пример: удаляется одним действием целиком',
      (await p.evaluate(() => api.charList())).length === 0 &&
        !(await p.evaluate(id => Lore.book(id), smp.book)) &&
        !(await p.evaluate(
          async id => ((await Parts.load('table', 'scenes')) || { scenes: [] }).scenes.some(s => s.id === id),
          smp.scene
        )) &&
        !(await p.evaluate(() => api.kvGet('sample', null)))
    );
    // ---------- узкий экран ----------
    await p.setViewportSize({ width: 390, height: 800 });
    await p.evaluate(() => Qol.run('tour'));
    await wait(500);
    const card = await p.$eval('.tour-card', x => x.getBoundingClientRect().toJSON());
    ok('390 px: карточка тура целиком на экране', card.left >= 0 && card.right <= 390 && card.bottom <= 800);
    await p.keyboard.press('Escape');
    await p.evaluate(() => Qol.run('cheat'));
    await wait(500);
    const cs = await p.$eval('.cs-win', x => x.getBoundingClientRect().toJSON());
    ok('390 px: шпаргалка помещается по ширине', cs.width <= 390 && (await p.evaluate(() => document.documentElement.scrollWidth)) <= 392);
    await closeMdl();
    await p.evaluate(() => go('about'));
    await wait(500);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await wait(700);
    ok('390 px: настройки удобств без горизонтальной прокрутки', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 392);
  } catch (e) {
    ok('сценарий дошел до конца', false, e.message.split('\n').slice(0, 14).join(' / '));
  }
  ok('нет ошибок в консоли', !errs.length, errs.slice(0, 4).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(`\nqol3: ${res.length - bad.length} из ${res.length} OK`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
