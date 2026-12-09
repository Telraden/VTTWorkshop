// «Шпаргалка» по системам: списки действий PF2e (actions.json, ORC) и FoM2 (действия умений из system.json), окно, механики и техники GURPS, разделы, булавки,
// D&D (actions.json по SRD 5.2.1), поиск, «подробнее», ширина 390 px.
// GURPS Martial Arts: разделы атак, защит, сверх-усилия и частей тела, страницы MA, пометка «По MA (опционально)», поиск, булавка, свертка.
// Запуск (нужен сервер на 8765): node tools/tests/chs1.js
/* eslint-env browser */
/* global VTT, __S, api, Qol */ // код внутри page.evaluate выполняется в окне приложения
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const ROOT = path.join(__dirname, '..', '..');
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
  p.setDefaultTimeout(5000);
  const wait = ms => p.waitForTimeout(ms);
  // разделы шпаргалки свернуты по умолчанию: для проверок содержимого раскрываются щелчком по заголовку
  const unfold = async () => {
    for (const h of await p.$$('.cs-body > .cs-s.cs-fold > h3.cs-hd')) await h.click();
    await wait(150);
  };
  const tab = async k => {
    await p.click(`[data-cssys="${k}"]`);
    await wait(500);
    await unfold();
  };
  try {
    // данные: разбираются, без «е с точками», только ORC и нужные книги
    const A = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/systems/pf2e/lib/actions.json'), 'utf8'));
    const raw = fs.readFileSync(path.join(ROOT, 'app/systems/pf2e/lib/actions.json'), 'utf8');
    ok('PF2e actions.json: есть записи', A.list.length >= 30, A.list.length);
    ok(
      'PF2e actions.json: только ORC из Player Core / GM Core',
      A.list.every(a => a.lic === 'ORC' && /^(Player Core( 2)?|GM Core)$/.test(a.src))
    );
    ok(
      'PF2e actions.json: у каждой записи имя, русское имя, цена и пересказ',
      A.list.every(a => a.id && a.name && a.ru && a.cost && a.sum)
    );
    ok('PF2e actions.json: без буквы «е с точками»', !/[\u0451\u0401]/.test(raw));
    const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/systems/fom2/system.json'), 'utf8'));
    const fomN = ['Преодоление', 'Преимущество', 'Атака', 'Защита'].map(
      k =>
        S.skills.filter(x => {
          const t = ((((x.info || {}).acts || []).find(a => a[0] === k) || [])[1] || '').trim();
          return t && !/^Не используется\.?$/i.test(t);
        }).length
    );

    await p.goto(BASE);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await wait(1500);
    await p.evaluate(() => Qol.run('cheat'));
    await wait(600);
    ok('шпаргалка открывается', await p.$('.cs-body'));
    // разделы — раскрывающиеся группы: свернуты, заголовок с клавиатуры раскрывает
    const f0 = await p.evaluate(() => {
      const L = Array.from(document.querySelectorAll('.cs-body > .cs-s:not(.cs-pinned)'));
      return { n: L.length, fold: L.filter(x => x.classList.contains('cs-fold')).length };
    });
    ok('разделы свернуты по умолчанию', f0.n > 3 && f0.fold === f0.n, JSON.stringify(f0));
    await p.focus('.cs-body > .cs-s.cs-fold > h3.cs-hd');
    await p.keyboard.press('Enter');
    await wait(150);
    const f1 = await p.evaluate(() => {
      const s = document.activeElement.parentElement;
      return {
        open: !s.classList.contains('cs-fold'),
        exp: document.activeElement.getAttribute('aria-expanded'),
        vis: Array.from(s.children).some(x => x.tagName !== 'H3' && x.offsetHeight > 0),
      };
    });
    ok('Enter по заголовку раскрывает раздел', f1.open && f1.exp === 'true' && f1.vis, JSON.stringify(f1));
    await p.fill('.cs-q', 'шок');
    await wait(200);
    ok(
      'при поиске найденное видно и в свернутых разделах',
      await p.evaluate(
        () =>
          document.querySelector('.cs-win').classList.contains('cs-all') &&
          Array.from(
            document.querySelectorAll(
              '.cs-body > .cs-s:not([hidden]) tr:not([hidden]), .cs-body > .cs-s:not([hidden]) [data-csrow]:not([hidden])'
            )
          ).some(x => x.offsetHeight > 0)
      )
    );
    await p.fill('.cs-q', '');
    await wait(150);
    await unfold();

    // PF2e
    await tab('pf2e');
    ok('PF2e: вкладка выбрана', (await p.$eval('.cs-body', x => x.dataset.cseng)) === 'pf2e');
    const pfRows = await p.$$eval('.cs-body tr[data-csact]', L => L.length);
    ok('PF2e: в окне все действия из actions.json', pfRows === A.list.length, `${pfRows}/${A.list.length}`);
    const pfText = await p.$eval('.cs-body', x => x.textContent);
    ok(
      'PF2e: группы, цена, укрытие и состояния',
      /Основные/.test(pfText) && /реакция/.test(pfText) && /Укрытие/.test(pfText) && (await p.$$('.cs-c > div')).length > 5
    );
    ok('PF2e: пометки «нет в данных» больше нет', !/в данных приложения нет/.test(pfText));
    ok('PF2e: лицензия ORC в подписи', /лицензия ORC/.test(await p.$eval('.cs-win', x => x.textContent)));
    await p.click('tr[data-csact="strike"] .cs-more summary');
    await wait(150);
    ok(
      'PF2e: «подробнее» раскрывает признаки и книгу',
      /Признаки: атака.*Player Core/.test(await p.$eval('tr[data-csact="strike"] .cs-more', x => x.textContent))
    );
    ok(
      'PF2e: при раскрытии строка сути прячется',
      await p.$eval('tr[data-csact="strike"] .cs-one', x => getComputedStyle(x).display === 'none')
    );
    // полный текст книги: перевод на виду, кнопка «Оригинал» показывает английский
    const full = async id =>
      p.$eval(`tr[data-csact="${id}"] .cs-more`, x => {
        const v = s => {
          const e = x.querySelector(s);
          return e && getComputedStyle(e).display !== 'none' ? e.textContent : '';
        };
        return { ru: v('.tr-ru'), en: v('.tr-en'), btn: !!x.querySelector('.tr-btn') };
      });
    let f = await full('strike');
    ok(
      'PF2e: «подробнее» — полный русский текст и кнопка «Оригинал»',
      f.btn && /Критический успех.*двойной урон/.test(f.ru) && !f.en,
      f.ru.slice(0, 80)
    );
    await p.click('tr[data-csact="strike"] .tr-btn');
    await wait(100);
    f = await full('strike');
    ok('PF2e: «Оригинал» показывает текст книги', /Critical Success.*double damage/.test(f.en) && !f.ru, f.en.slice(0, 80));
    await p.click('tr[data-csact="strike"] .tr-btn');
    await wait(100);
    ok('PF2e: повторный щелчок возвращает перевод', /Критический успех/.test((await full('strike')).ru));
    for (const [q, id, no] of [
      ['Ответного удара', 'step', 'stride'],
      ['double damage', 'strike', 'stand'],
    ]) {
      await p.fill('.cs-q', q);
      await wait(200);
      const v = await p.$$eval('.cs-body tr[data-csact]:not([hidden])', L => L.map(x => x.dataset.csact));
      ok(`PF2e: поиск «${q}» по полному тексту`, v.includes(id) && !v.includes(no), v.join(','));
    }
    await p.fill('.cs-q', '');
    await wait(150);
    await p.fill('.cs-q', 'Атлетика');
    await wait(200);
    const vis = await p.$$eval('.cs-body tr[data-csact]:not([hidden])', L => L.map(x => x.dataset.csact));
    ok(
      'PF2e: поиск «Атлетика» оставляет атаки Атлетикой',
      vis.includes('grapple') && vis.includes('trip') && !vis.includes('stride'),
      vis.join(',')
    );
    await p.fill('.cs-q', '');
    await wait(150);

    // FoM2
    await tab('fate-fom2');
    const fomRows = await p.$$eval('[data-cs^="fom-"]', T => T.map(t => t.querySelectorAll('tr[data-csact]').length));
    ok('FoM2: четыре действия, умения по данным system.json', JSON.stringify(fomRows) === JSON.stringify(fomN), `${fomRows} / ${fomN}`);
    const ft = await p.$eval('.cs-body', x => x.textContent);
    ok('FoM2: исходы броска', /успех со стилем/.test(ft) && /ничья/.test(ft) && /провал/.test(ft));
    ok('FoM2: пометки «нет в данных» больше нет', !/Списка действий для FoM2/.test(ft));
    ok('FoM2: лестница и состояния на месте', /Лестница/.test(ft) && (await p.$$('.cs-c > div')).length > 5);
    await p.fill('.cs-q', 'парировать');
    await wait(200);
    const fv = await p.$$eval('[data-cs^="fom-"] tr[data-csact]:not([hidden])', L => L.length);
    ok('FoM2: поиск сужает список', fv >= 1 && fv < fomN.reduce((a, b) => a + b, 0), fv);
    await p.fill('.cs-q', '');

    // D&D — действия по SRD 5.2.1
    const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/systems/dnd2024/lib/actions.json'), 'utf8'));
    ok(
      'D&D actions.json: 12 действий глоссария и страницы SRD',
      D.list.filter(a => a.grp === 'act').length === 12 && D.list.every(a => a.id && a.name && a.ru && a.sum && /^\d/.test(a.page))
    );
    // полный текст книги в desc и перевод каждого действия (lib/tr/actions.ru.json, список в lib/tr/index.json)
    for (const [sn, X, sys] of [
      ['PF2e', A, 'pf2e'],
      ['D&D', D, 'dnd2024'],
    ]) {
      const T = JSON.parse(fs.readFileSync(path.join(ROOT, `app/systems/${sys}/lib/tr/actions.ru.json`), 'utf8'));
      const I = JSON.parse(fs.readFileSync(path.join(ROOT, `app/systems/${sys}/lib/tr/index.json`), 'utf8'));
      const miss = X.list.filter(a => !a.desc || a.desc.length < 15 || !T[a.id] || !T[a.id].desc).map(a => a.id);
      ok(
        `${sn}: у всех действий полный текст и перевод`,
        !miss.length && (Array.isArray(I) ? I : I.files).includes('actions'),
        miss.join(',')
      );
      ok(
        `${sn}: перевод без «е с точками» и без ссылок Foundry`,
        !/[ёЁ]|@UUID|@Check|@Template|\[\[\//.test(JSON.stringify(T) + X.list.map(a => a.desc).join(''))
      );
    }
    ok(
      'D&D actions.json: без буквы «е с точками»',
      !/[\u0451\u0401]/.test(fs.readFileSync(path.join(ROOT, 'app/systems/dnd2024/lib/actions.json'), 'utf8'))
    );
    await tab('dnd2024');
    const dt = await p.$eval('.cs-body', x => x.textContent);
    const dRows = await p.$$eval('.cs-body tr[data-csact]', L => L.length);
    ok('D&D: в окне все записи actions.json', dRows === D.list.length, `${dRows}/${D.list.length}`);
    ok(
      'D&D: пометки «нет в данных» больше нет, укрытие и состояния на месте',
      !/в данных приложения нет/.test(dt) && /половинное/.test(dt) && /Ослеплен/.test(dt)
    );
    ok('D&D: подпись CC BY 4.0', /CC BY 4\.0/.test(await p.$eval('.cs-win', x => x.textContent)));
    await p.click('tr[data-csact="dodge"] .cs-more summary');
    await wait(150);
    ok(
      'D&D: «подробнее» показывает страницу SRD',
      /SRD 5\.2\.1, с\. 181/.test(await p.$eval('tr[data-csact="dodge"] .cs-more', x => x.textContent))
    );
    f = await full('dodge');
    ok(
      'D&D: «подробнее» — полный русский текст и кнопка «Оригинал»',
      f.btn && /спасброски Ловкости вы совершаете с преимуществом.*Недееспособен/.test(f.ru) && !f.en,
      f.ru.slice(0, 80)
    );
    await p.click('tr[data-csact="dodge"] .tr-btn');
    await wait(100);
    f = await full('dodge');
    ok(
      'D&D: «Оригинал» показывает текст SRD',
      /If you take the Dodge action.*Incapacitated condition/.test(f.en) && !f.ru,
      f.en.slice(0, 80)
    );
    await p.click('tr[data-csact="dodge"] .tr-btn');
    await wait(100);
    await p.click('tr[data-csact="search"] .cs-more summary');
    await wait(100);
    ok(
      'D&D: таблица «Поиск» из SRD в переводе',
      await p.$eval(
        'tr[data-csact="search"] .cs-more .tr-ru',
        x => x.querySelectorAll('table tr').length === 5 && /Проницательность/.test(x.textContent)
      )
    );
    for (const [q, id, no] of [
      ['линии обзора', 'hide', 'dash'],
      ['Three-Quarters Cover', 'hide', 'dodge'],
    ]) {
      await p.fill('.cs-q', q);
      await wait(200);
      const v = await p.$$eval('.cs-body tr[data-csact]:not([hidden])', L => L.map(x => x.dataset.csact));
      ok(`D&D: поиск «${q}» по полному тексту`, v.includes(id) && !v.includes(no), v.join(','));
    }
    await p.fill('.cs-q', 'реакци');
    await wait(200);
    const dv = await p.$$eval('.cs-body tr[data-csact]:not([hidden])', L => L.map(x => x.dataset.csact));
    ok(
      'D&D: поиск «реакци» находит реакцию и атаку по возможности',
      dv.includes('reaction') && dv.includes('opportunity-attack') && !dv.includes('dash'),
      dv.join(',')
    );
    await p.fill('.cs-q', '');

    // GURPS не тронут
    await tab('gurps4');
    ok('GURPS: маневры на месте', (await p.$$eval('[data-cs="man"] tr', L => L.length)) > 15);
    // 0.042i: окно поверх экрана, механики, техники, разделы, булавки
    const W = await p.evaluate(() => {
      const w = document.querySelector('.cs-win');
      return {
        mdl: !!document.querySelector('#mdl'),
        nodock: !w.querySelector('[data-wdtab]'),
        mech: w.querySelectorAll('.cs-mech:not(.cs-ma) > div').length,
        tech: w.querySelectorAll('[data-cs="tech"] tr').length,
        locs: /Череп/.test(w.textContent),
        chips: [...w.querySelectorAll('.cs-chip')].map(b => b.textContent),
      };
    });
    ok('окно: не загораживает экран (без #mdl) и без кнопки «Сделать вкладкой»', !W.mdl && W.nodock);
    ok('GURPS: основные механики (щит, блок, отступ, шок, поломка)', W.mech >= 15, W.mech);
    ok('GURPS: техники из библиотеки', W.tech > 100, W.tech);
    ok('GURPS: части тела', W.locs);
    ok(
      'разделы: кнопки по заголовкам',
      ['Маневры', 'Механики', 'Техники', 'Состояния'].every(x => W.chips.includes(x)),
      W.chips.join(',')
    );
    // Martial Arts: разделы, страницы MA, пометка «По MA (опционально)», поиск по русскому и английскому, булавка, свертка
    const MA = await p.evaluate(() => {
      const S = [...document.querySelectorAll('.cs-body > .cs-s[data-csl^="MA:"]')];
      const rows = S.flatMap(s => [...s.querySelectorAll('.cs-ma > [data-csrow]')]);
      return {
        secs: S.map(s => s.dataset.csl),
        rows: rows.length,
        pages: rows.filter(r => /MA \d+/.test(r.querySelector('dt').textContent)).length,
        en: rows.filter(r => r.dataset.csen).length,
        opt: rows.filter(r => r.querySelector('.cs-max')).length,
        loc: document.querySelectorAll('[data-cs="maloc"] tr').length,
        yo: S.some(s => /[ёЁ]/.test(s.textContent)),
      };
    });
    ok(
      'MA: разделы атак, защит, сверх-усилия и частей тела',
      ['MA: атаки', 'MA: защиты', 'MA: сверх-усилие', 'MA: части тела'].every(x => MA.secs.includes(x)) &&
        ['MA: атаки', 'MA: защиты'].every(x => W.chips.includes(x)),
      MA.secs.join(',')
    );
    ok(
      'MA: у всех строк страница MA и английское имя для поиска',
      MA.rows >= 40 && MA.pages === MA.rows && MA.en === MA.rows,
      JSON.stringify(MA)
    );
    ok('MA: отличия от Basic Set помечены «По MA (опционально)»', MA.opt >= 15, MA.opt);
    ok('MA: таблица новых частей тела', MA.loc >= 10, MA.loc);
    ok('MA: без буквы «е с точками»', !MA.yo && !/[ёЁ]/.test(fs.readFileSync(path.join(ROOT, 'app/cheat.js'), 'utf8')));
    const maHit = async q => {
      await p.fill('.cs-q', q);
      await wait(150);
      return p.$$eval('.cs-ma > [data-csrow]:not([hidden])', L => L.filter(x => x.closest('.cs-s:not([hidden])')).map(x => x.dataset.csen));
    };
    const h1 = await maHit('Committed');
    ok('поиск «Committed» находит Решительную атаку', h1.includes('Committed Attack'), h1.join(','));
    const h2 = await maHit('решительная');
    ok('поиск «решительная» находит Решительную атаку', h2.includes('Committed Attack'), h2.join(','));
    const h3 = await maHit('Riposte');
    ok('поиск «Riposte» находит рипост', h3.length >= 1 && h3.includes('Riposte'), h3.join(','));
    await p.fill('.cs-q', '');
    await wait(150);
    // Basic Set не перезаписан: механики и маневры прежние, у Committed Attack основной текст по B575–576
    ok(
      'приоритет Basic Set: строка Committed Attack со страницей B575–576, «Быстрый удар» в механиках прежний',
      await p.evaluate(() => {
        const c = document.querySelector('[data-csen="Committed Attack"]');
        const rs = [...document.querySelectorAll('.cs-body > .cs-s[data-csl="Механики"] dt')].some(d => /Быстрый удар/.test(d.textContent));
        return c && /B575–576/.test(c.textContent) && rs;
      })
    );
    await p.click('.cs-chip:text-is("MA: защиты")');
    await wait(150);
    const onlyDef = await p.$$eval('.cs-body > .cs-s:not([hidden])', L => L.map(x => x.dataset.csl || ''));
    ok('разделы: «MA: защиты» оставляет только его', onlyDef.length === 1 && onlyDef[0] === 'MA: защиты', onlyDef.join(','));
    await p.click('.cs-chip:text-is("MA: защиты")');
    await wait(150);
    await p.click('[data-csen="Riposte"] .cs-pin');
    await wait(200);
    ok('булавка работает и для строк MA', /Рипост/.test(await p.$eval('.cs-pinned', x => (x.hidden ? '' : x.textContent))));
    await p.click('.cs-pinned [data-csen="Riposte"] .cs-pin');
    await wait(200);
    ok('булавка MA снимается', await p.$eval('.cs-pinned', x => x.hidden));
    const hd = '.cs-body > .cs-s[data-csl="MA: атаки"] > h3.cs-hd';
    await p.click(hd);
    await wait(150);
    ok('раздел MA сворачивается щелчком по заголовку', await p.$eval(hd, x => x.parentElement.classList.contains('cs-fold')));
    await p.click(hd);
    await wait(150);
    await p.click('.cs-chip:text-is("Механики")');
    await wait(150);
    const onlyMech = await p.$$eval('.cs-body > .cs-s:not([hidden])', L => L.map(x => x.dataset.csl || ''));
    ok('разделы: «Механики» оставляет только механики', onlyMech.length === 1 && onlyMech[0] === 'Механики', onlyMech.join(','));
    await p.click('.cs-chip:text-is("Механики")');
    await p.fill('.cs-q', 'отступ');
    await wait(150);
    ok(
      'поиск «отступ» находит механику',
      await p.$eval('.cs-mech', x => [...x.children].some(d => !d.hidden && /Отступ/.test(d.textContent)))
    );
    await p.fill('.cs-q', 'ывапролдж');
    await wait(150);
    ok('поиск без результата: «Ничего не найдено»', await p.$eval('.cs-empty', x => !x.hidden));
    await p.fill('.cs-q', '');
    await p.click('.cs-mech > div:first-child .cs-pin');
    await wait(200);
    ok('булавка: строка закреплена наверху', /Щит: бонус защиты/.test(await p.$eval('.cs-pinned', x => (x.hidden ? '' : x.textContent))));
    const before = await p.$eval('.cs-win', x => x.getBoundingClientRect().left);
    const hb = await p.$eval('.cs-win .qw-h', x => {
      const r = x.getBoundingClientRect();
      return [r.left + 60, r.top + r.height / 2];
    });
    await p.mouse.move(hb[0], hb[1]);
    await p.mouse.down();
    await p.mouse.move(hb[0] - 200, hb[1] + 40, { steps: 5 });
    await p.mouse.up();
    await wait(300);
    const after = await p.$eval('.cs-win', x => x.getBoundingClientRect().left);
    ok('окно двигается за шапку', Math.abs(before - 200 - after) < 3, `${before} → ${after}`);
    await p.keyboard.press('Escape');
    await wait(200);
    ok('Esc закрывает окно', !(await p.$('.cs-win')));
    await p.evaluate(() => Qol.run('cheat'));
    await wait(800);
    ok(
      'булавка помнится после повторного открытия',
      /Щит: бонус защиты/.test(await p.$eval('.cs-pinned', x => (x.hidden ? '' : x.textContent)))
    );
    ok('место окна помнится', Math.abs((await p.$eval('.cs-win', x => x.getBoundingClientRect().left)) - after) < 3);
    await p.click('.cs-pinned .cs-pin');
    await wait(200);
    ok('булавка: повторное нажатие открепляет', await p.$eval('.cs-pinned', x => x.hidden));

    // 390 px
    await p.setViewportSize({ width: 390, height: 800 });
    // ширину меряем по самому окну: что выходит за край экрана внутри окна шпаргалки (страница под окном сюда не относится)
    const over = () =>
      p.evaluate(
        () =>
          [...document.querySelectorAll('.cs-win .cs-act, .cs-win .cs-act *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
            .length
      );
    await tab('pf2e');
    const cs = await p.$eval('.cs-win .cs-body', x => x.getBoundingClientRect().right);
    ok('390 px: действия PF2e помещаются по ширине', !(await over()) && cs <= 390, `${await over()}/${cs}`);
    await tab('fate-fom2');
    ok('390 px: действия FoM2 помещаются по ширине', !(await over()));
    await tab('dnd2024');
    ok('390 px: действия D&D помещаются по ширине', !(await over()));
    await tab('gurps4');
    const manOver = await p.evaluate(
      () =>
        [...document.querySelectorAll('.cs-win [data-cs="man"], .cs-win [data-cs="man"] *')].filter(
          e => e.getBoundingClientRect().right > innerWidth + 1
        ).length
    );
    ok('390 px: маневры GURPS помещаются по ширине', !manOver, manOver);
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('без ошибок в консоли', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok).length;
  console.log(`\n${res.length - bad}/${res.length} OK`);
  process.exit(bad ? 1 : 0);
})();
