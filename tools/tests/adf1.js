// Формы добавления «кнопка + окно» (askForm в util-base.js, решение автора 14.12.2026): на странице — только кнопка
// «Добавить …», поля — в окне. Проверка на блоке «Ресурсы» листа GURPS: открытие, фокус в первом поле, Esc, проверка ввода
// с сообщением у поля, Enter, точечное обновление (блок «Ресурсы» не создается заново), фокус обратно на кнопку, повтор
// названия. Плюс «Своя черта», «Свой навык», «Свой предмет» в «Создании» GURPS. Без ошибок в консоли.
// Запуск (сервер на 8765): node tools/tests/adf1.js [--shots папка]  — снимки блока и окна на 1440 и 390;
// снимок «до»: --before файл — лист GURPS подменяется прежним sheet-gurps.js (строка полей на странице), только снимки
require('./oldview'); // блок «Ресурсы» — в прежнем виде листа (с вкладками)
const path = require('path');
const { chromium } = require('playwright');
const fs = require('fs');
const URL0 = 'http://localhost:8765/index.html';
const si = process.argv.indexOf('--shots'),
  SHOTS = si > 0 ? process.argv[si + 1] : '',
  bi = process.argv.indexOf('--before'),
  BEFORE = bi > 0 ? process.argv[bi + 1] : '',
  TAG = BEFORE ? 'before' : 'after';
(async () => {
  const b = await chromium.launch();
  let fails = 0;
  const ok = (m, c, x) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m, x !== undefined ? JSON.stringify(x) : '')));
  for (const W of SHOTS ? [1440, 390] : [1440]) {
    const p = await (await b.newContext({ viewport: { width: W, height: W > 600 ? 900 : 844 } })).newPage();
    const errs = [];
    p.on('pageerror', e => errs.push('PE ' + e.message));
    p.on('console', m => m.type() === 'error' && !/favicon|ERR_FILE/.test(m.text()) && errs.push('CE ' + m.text()));
    if (BEFORE)
      await p.route('**/sheet-gurps.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(BEFORE, 'utf8') }));
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        d = GURPS4.blank(S);
      await api.charSave({
        id: 'adf-g',
        system: 'gurps4',
        name: 'Проверка ресурсов',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      });
    });
    await p.click('#goHome').catch(() => {});
    await p.waitForTimeout(300);
    await p.click('[data-open="adf-g"]');
    await p.waitForSelector('#view .sheet', { timeout: 8000 });
    await p.waitForTimeout(600);
    // блок «Ресурсы» закрыт, пока ресурсов нет: раскрываем
    await p.evaluate(() => {
      const d = document.querySelector('#cv details.g-res');
      if (d) d.open = true;
    });
    await p.waitForTimeout(200);
    const res = p.locator('#cv details.g-res');
    await res.scrollIntoViewIfNeeded().catch(() => {});
    if (SHOTS) await res.screenshot({ path: path.join(SHOTS, `res-${TAG}-${W}.png`) });
    if (TAG === 'before') {
      await p.close();
      continue;
    }
    const st = await p.evaluate(() => ({
      inputs: document.querySelectorAll('#cv .g-res input:not([type=checkbox])').length,
      btn: (document.querySelector('#cv [data-gresadd]') || {}).textContent || '',
    }));
    ok('на листе нет полей ресурса, только кнопка', st.inputs === 0, st);
    ok('кнопка называется «Добавить ресурс»', /Добавить ресурс/.test(st.btn), st.btn);
    // открытие и Esc
    await p.click('#cv [data-gresadd]');
    await p.waitForSelector('.ask-form', { timeout: 3000 });
    const f1 = await p.evaluate(() => ({
      role: document.querySelector('.ask-form .mdl-b').getAttribute('role'),
      lab: (document.getElementById(document.querySelector('.ask-form .mdl-b').getAttribute('aria-labelledby')) || {}).textContent,
      foc: document.activeElement && document.activeElement.dataset.askf,
      hints: document.querySelectorAll('.ask-form .ask-hint').length,
      btns: [...document.querySelectorAll('.ask-form .ask-act button')].map(x => x.textContent.trim()),
    }));
    ok('окно: роль dialog, имя по заголовку', f1.role === 'dialog' && f1.lab === 'Новый ресурс', f1);
    ok('фокус в первом поле', f1.foc === 'name', f1.foc);
    ok('подсказки под полями', f1.hints >= 2, f1.hints);
    ok('кнопки «Отмена» и «Добавить»', f1.btns.join('|') === 'Отмена|Добавить', f1.btns);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `dialog-${W}.png`) });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(250);
    const e1 = await p.evaluate(() => ({
      open: !!document.querySelector('.ask-form'),
      n: (state.char.data.res || []).length,
      foc: document.activeElement && document.activeElement.dataset.gresadd,
    }));
    ok('Esc закрыл окно, ничего не добавлено', !e1.open && e1.n === 0, e1);
    ok('фокус вернулся на кнопку', e1.foc === '1', e1.foc);
    // проверка ввода
    await p.click('#cv [data-gresadd]');
    await p.waitForSelector('.ask-form');
    await p.click('.ask-form [data-ask="1"]');
    await p.waitForTimeout(150);
    const v1 = await p.evaluate(() => ({
      open: !!document.querySelector('.ask-form'),
      err: (document.querySelector('.ask-form [id$="-name-e"]') || {}).textContent,
      inv: document.querySelector('.ask-form [data-askf="name"]').getAttribute('aria-invalid'),
      foc: document.activeElement && document.activeElement.dataset.askf,
    }));
    ok(
      'пустое название: окно остается, сообщение у поля',
      v1.open && /название/i.test(v1.err || '') && v1.inv === 'true' && v1.foc === 'name',
      v1
    );
    await p.fill('.ask-form [data-askf="name"]', 'Мана');
    const v1b = await p.evaluate(() => document.querySelector('.ask-form [id$="-name-e"]').hidden);
    ok('ошибка уходит, когда поле поправили', v1b, v1b);
    await p.fill('.ask-form [data-askf="max"]', '-3');
    await p.fill('.ask-form [data-askf="th"]', 'мало');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(150);
    const v2 = await p.evaluate(() => ({
      max: document.querySelector('.ask-form [id$="-max-e"]').textContent,
      foc: document.activeElement && document.activeElement.dataset.askf,
    }));
    ok('максимум меньше 0: сообщение и фокус на поле', /не меньше 0/.test(v2.max) && v2.foc === 'max', v2);
    await p.fill('.ask-form [data-askf="max"]', '20');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(150);
    const v3 = await p.evaluate(() => document.querySelector('.ask-form [id$="-th-e"]').textContent);
    ok('порог без числа: понятное сообщение', /число, двоеточие, подпись/.test(v3), v3);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `dialog-error-${W}.png`) });
    await p.fill('.ask-form [data-askf="th"]', '0: нет сил; 3: мало');
    // метка на блоке: точечное обновление оставляет прежний узел
    await p.evaluate(() => (document.querySelector('#cv details.g-res')._adf = 1));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    const a1 = await p.evaluate(() => ({
      open: !!document.querySelector('.ask-form'),
      res: state.char.data.res,
      row: [...document.querySelectorAll('#cv .g-res-r b')].map(x => x.textContent),
      same: (document.querySelector('#cv details.g-res') || {})._adf === 1,
    }));
    ok(
      'Enter добавил ресурс и закрыл окно',
      !a1.open &&
        a1.res.length === 1 &&
        a1.res[0].name === 'Мана' &&
        a1.res[0].v === 20 &&
        a1.res[0].max === 20 &&
        a1.res[0].th === '0: нет сил; 3: мало',
      a1
    );
    ok('строка ресурса на листе', a1.row.includes('Мана'), a1.row);
    ok('блок «Ресурсы» не создан заново (точечное обновление)', a1.same, a1.same);
    if (SHOTS) {
      await res.scrollIntoViewIfNeeded().catch(() => {});
      await res.screenshot({ path: path.join(SHOTS, `res-after-add-${W}.png`) });
    }
    // повтор названия и пустой максимум
    await p.click('#cv [data-gresadd]');
    await p.waitForSelector('.ask-form');
    await p.fill('.ask-form [data-askf="name"]', 'мана');
    await p.click('.ask-form [data-ask="1"]');
    await p.waitForTimeout(150);
    const d1 = await p.evaluate(() => document.querySelector('.ask-form [id$="-name-e"]').textContent);
    ok('повтор названия: сообщение', /уже есть/.test(d1), d1);
    await p.fill('.ask-form [data-askf="name"]', 'Заряды');
    await p.click('.ask-form [data-ask="1"]');
    await p.waitForTimeout(400);
    const d2 = await p.evaluate(() => state.char.data.res[1]);
    ok('пустой максимум: без предела, начинается с 0', d2 && d2.v === 0 && d2.max === null, d2);
    // щелчок мимо окна — отмена
    await p.click('#cv [data-gresadd]');
    await p.waitForSelector('.ask-form');
    await p.mouse.click(3, 3);
    await p.waitForTimeout(200);
    ok('щелчок мимо закрыл окно', !(await p.$('.ask-form')));

    // «Создание» GURPS: своя черта, навык, предмет
    if (W === 1440) {
      await p.click('#goHome').catch(() => {});
      await p.waitForTimeout(300);
      await p.click('[data-pick="new"]');
      await p.click('[data-sysgo="gurps4"]');
      await p.waitForTimeout(1500);
      const wz = async (step, btn, fill, title) => {
        await p.click(`.wz-s[data-step="${step}"]`);
        await p.waitForTimeout(500);
        const pg = await p.evaluate(
          b2 => ({ btn: !!document.querySelector(`[${b2}]`), pick: document.querySelectorAll('#view details.pickbox input').length }),
          btn
        );
        ok(`«Создание», ${title}: кнопка вместо полей`, pg.btn && pg.pick === 0, pg);
        await p.click(`[${btn}]`);
        await p.waitForSelector('.ask-form');
        for (const [k, v] of fill) await p.fill(`.ask-form [data-askf="${k}"]`, v);
        await p.click('.ask-form [data-ask="1"]');
        await p.waitForTimeout(500);
      };
      await wz(
        'traits',
        'data-tcustom',
        [
          ['name', 'Чутье на ловушки'],
          ['pts', '7'],
        ],
        'своя черта'
      );
      await wz('skills', 'data-scustom', [['name', 'Наука!']], 'свой навык');
      await wz(
        'equip',
        'data-ecustom',
        [
          ['name', 'Фляга'],
          ['w', '1'],
          ['cost', '3'],
        ],
        'свой предмет'
      );
      const wd = await p.evaluate(() => {
        const d = state.char.data;
        return {
          t: (d.traits.find(x => x.name === 'Чутье на ловушки') || {}).base_points,
          s: (d.skills.find(x => x.name === 'Наука!') || {}).difficulty,
          e: (d.equip.find(x => x.name === 'Фляга') || {}).value,
        };
      });
      ok('черта, навык и предмет добавлены из окна', wd.t === 7 && wd.s === 'iq/a' && wd.e === '3', wd);
    }
    ok(`без ошибок в консоли (${W})`, !errs.length, errs);
    await p.close();
  }
  await b.close();
  console.log(fails ? `FAILS: ${fails}` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
