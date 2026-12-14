// Боковой быстрый лист (quick-side.js): блоки GURPS/АвПП и D&D, сворачивание и настройка с запоминанием, обновление по блокам,
// свои счетчики, закрепление навыков, последние броски, заметки в «Текстах», буквы в поиске не уходят в сочетания клавиш;
// снимки 1440 и 390 в трех оформлениях. Запуск (нужен сервер на 8765): node tools/tests/qsd1.js
const { chromium } = require('playwright');
const O = __dirname + '/qsd1/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const vw of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: vw > 500 ? 900 : 800 } })).newPage();
    p.on('pageerror', e => errs.push(vw + ': ' + e.message));
    p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(vw + ' CE ' + m.text()));
    p.on('dialog', d => d.accept());
    const W = (ms = 400) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    await p.evaluate(async () => {
      const A = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(A),
        cp = n => {
          const x = JSON.parse(JSON.stringify(n));
          delete x.src;
          x.points = 4;
          return x;
        },
        f = re => L.equipment.find(s => re.test(s.name || s.description || ''));
      const sk = ['Broadsword', 'Shield', 'Axe/Mace', 'Two-Handed Sword', 'Stealth', 'Riding']
          .map(n => L.skills.find(s => s.name === n))
          .filter(Boolean)
          .map(cp),
        sp = ['Minor Healing', 'Light']
          .map(n => L.spells.find(s => s.name === n))
          .filter(Boolean)
          .map(cp),
        eq = [f(/broadsword|палаш/i)].filter(Boolean).map(x => {
          x = JSON.parse(JSON.stringify(x));
          delete x.src;
          x.qty = 1;
          x.equipped = true;
          return x;
        });
      eq.push({ id: 'pot', name: 'Зелье лечения', qty: 3, weight: '1', equipped: true });
      const d = {
        total: 300,
        tl: 3,
        attrs: { st: 4, ht: 2 },
        traits: [],
        skills: sk,
        spells: sp,
        equip: eq,
        conds: [],
        money: 125,
        res: [{ name: 'Сила Света', v: 3, max: 5 }],
      };
      GURPS4.calc(d);
      await api.charSave({ id: 'qsd-c', name: 'Алькарин', system: 'avpp', data: d, updated: new Date().toISOString() });
      localStorage.setItem('vtt:lastChar', 'qsd-c');
      // окно «Что нового» не мешает
      localStorage.setItem('vtt:seenVer', String((window.APP || {}).version || ''));
    });
    await p.reload();
    await W(1500);
    await p.keyboard.press('Escape');
    await p.keyboard.press('Control+b');
    await W(900);
    const blocks = await p.$$eval('#quick .qs-list > [data-qsb]', x => x.map(y => y.dataset.qsb));
    ok(
      `${vw}: блоки GURPS`,
      ['res', 'cnd', 'fight', 'attr', 'skills', 'spells', 'gear', 'log', 'notes', 'links'].every(k => blocks.includes(k)),
      blocks.join()
    );
    ok(`${vw}: свой счетчик «Сила Света»`, /Сила Света/.test(await p.textContent('#quick [data-qsb="res"]')));
    ok(`${vw}: атаки с уроном`, (await p.$$('#quick [data-qsb="fight"] .qw-arow')).length > 0);
    ok(`${vw}: парирование и уклонение`, /Уклонение/.test(await p.textContent('#quick [data-qsb="fight"]')));
    ok(`${vw}: заклинания`, (await p.$$('#quick [data-qsb="spells"] .sp-row')).length === 2);
    ok(`${vw}: деньги и нагрузка`, /нагрузка/.test(await p.textContent('#quick [data-qsb="gear"]')));
    ok(
      `${vw}: кнопка «Книга заклинаний»`,
      !!(await p.$('#quick [data-qsb="spells"] [data-sbook]')) && !(await p.$('#quick [data-qsb="links"] [data-sbook]'))
    );
    // обновление по блокам: «−» у ЕЖ меняет число, узел блока «Навыки» остается тем же
    await p.evaluate(() => (document.querySelector('#quick [data-qsb="skills"] .qs-bd')._keep = 1));
    const hp0 = await p.textContent('#quick [data-qsb="res"] .q-tr .stepper b');
    await p.click('#quick [data-qhp="hpLost|1"]');
    await W();
    const hp1 = await p.textContent('#quick [data-qsb="res"] .q-tr .stepper b');
    ok(`${vw}: ЕЖ уменьшились`, Number(hp1) === Number(hp0) - 1, hp0 + '→' + hp1);
    ok(`${vw}: «Навыки» не перерисованы`, await p.evaluate(() => document.querySelector('#quick [data-qsb="skills"] .qs-bd')._keep === 1));
    // свой счетчик
    await p.click('#quick [data-qres="qsd-c|0|1"]');
    await W();
    ok(`${vw}: Сила Света +1`, /4/.test(await p.textContent('#quick [data-qsb="res"] .q-tr:nth-child(3) .stepper b')));
    // закрепление навыка
    const last = await p.$$eval('#quick .qs-sk', x => x[x.length - 1].dataset.qmn);
    await p.click('#quick .qs-sk:last-child .qs-pin');
    await W();
    ok(`${vw}: закрепленный навык сверху`, (await p.$eval('#quick .qs-sk', x => x.dataset.qmn)) === last, last);
    // поиск: буквы i, k, j, y, p — в поле, а не в сочетания клавиш
    await p.click('#quick [data-qmfind]');
    await p.keyboard.type('ikjyp');
    ok(`${vw}: буквы в поиске`, (await p.inputValue('#quick [data-qmfind]')) === 'ikjyp');
    await p.fill('#quick [data-qmfind]', 'щит');
    await p.dispatchEvent('#quick [data-qmfind]', 'input');
    await W(200);
    ok(`${vw}: поиск навыка`, (await p.$$eval('#quick .qs-sk:not([hidden])', x => x.length)) === 1);
    await p.fill('#quick [data-qmfind]', '');
    await p.dispatchEvent('#quick [data-qmfind]', 'input');
    // бросок попадает в «Последние броски»
    await p.click('#quick [data-qsb="attr"] [data-qg^="ИН|"]');
    await W(1500);
    await p.evaluate(() => document.querySelector('#dice') && (document.querySelector('#dice').hidden = true));
    ok(`${vw}: последние броски`, /ИН/.test(await p.textContent('#quick [data-qsb="log"]')));
    // заметки — в «Тексты» персонажа
    await p.fill('#quick [data-qsnote]', 'Должен 10 медяков трактирщику');
    await W(1000);
    const note = await p.evaluate(async () => ((await api.charLoad('qsd-c')).texts || []).find(t => t.title === 'Заметки'));
    ok(`${vw}: заметка сохранена в «Тексты»`, note && /трактирщику/.test(note.html));
    // сворачивание и настройка блоков помнятся
    await p.click('#quick [data-qstog="attr"]');
    await p.click('#quick [data-qstog="spells"]');
    await W(200);
    ok(`${vw}: «Книга заклинаний» в «Переходах», когда «Заклинания» свернуты`, !!(await p.$('#quick [data-qsb="links"] [data-sbook]')));
    await p.click('#quick [data-qscfg]');
    await W(200);
    await p.click('#quick [data-qsmv="links|-1"]');
    await W(200);
    await p.click('#quick input[data-qson="gear"]');
    await W(200);
    await p.click('#quick .qs-cfg [data-qscfg]');
    await W(200);
    await p.keyboard.press('Control+b');
    await W(200);
    await p.keyboard.press('Control+b');
    await W(900);
    const b2 = await p.$$eval('#quick .qs-list > [data-qsb]', x => x.map(y => y.dataset.qsb + (y.classList.contains('shut') ? '-' : '')));
    ok(
      `${vw}: свернуто, выключено и порядок помнятся`,
      b2.includes('attr-') && !b2.includes('gear') && b2.indexOf('links') < b2.indexOf('notes'),
      b2.join()
    );
    await p.click('#quick [data-qscfg]');
    await p.click('#quick [data-qsreset]');
    await W(400);
    for (const look of ['forged', 'quiet', 'soft']) {
      await p.evaluate(l => window.uiLook && window.uiLook.set(l), look);
      await W(300);
      await p.screenshot({ path: `${O}qs-${vw}-${look}.png` });
      // весь лист целиком (панель вытянута по высоте содержимого)
      await p.evaluate(() => {
        const q = document.querySelector('#quick');
        q.dataset.st = q.getAttribute('style') || '';
        q.style.position = 'absolute';
        q.style.bottom = 'auto';
        q.style.height = q.scrollHeight + 'px';
      });
      await p.locator('#quick').screenshot({ path: `${O}qs-${vw}-${look}-full.png` });
      await p.evaluate(() => {
        const q = document.querySelector('#quick');
        q.setAttribute('style', q.dataset.st);
      });
    }
    // D&D: разделы вида движка по блокам
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('dnd2024');
      await api.charSave({
        id: 'qsd-d',
        name: 'Тест D&D',
        system: 'dnd2024',
        data: { base: { str: 14, dex: 12, con: 13, int: 10, wis: 12, cha: 8 }, hist: [], hp: { lost: 0 }, conds: [] },
        updated: new Date().toISOString(),
      });
      return !!S;
    });
    await p.keyboard.press('Control+b');
    await W(200);
    await p.evaluate(() => localStorage.setItem('vtt:lastChar', 'qsd-d'));
    await p.reload();
    await W(1500);
    await p.keyboard.press('Escape');
    await p.keyboard.press('Control+b');
    await W(900);
    const bd = await p.$$eval('#quick .qs-list > [data-qsb]', x => x.map(y => y.dataset.qsb));
    ok(
      `${vw}: блоки D&D`,
      ['res', 'cnd', 'attr', 'log', 'notes', 'links'].every(k => bd.includes(k)),
      bd.join()
    );
    await p.screenshot({ path: `${O}qs-${vw}-dnd.png` });
    await p.close();
  }
  console.log(errs.length ? 'ОШИБКИ:\n' + errs.join('\n') : 'NO ERRORS');
  console.log(res.filter(Boolean).length + '/' + res.length);
  await b.close();
  process.exit(res.every(Boolean) && !errs.length ? 0 : 1);
})();
