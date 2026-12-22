// Ссылки на страницы своих книг GURPS (books.js): разбор «B61, MA65», «Basic Set, с. 373», «MA, с. 137», «с. 374» по разделу;
// сдвиг страниц (в т. ч. «1; 337=3»), подбор файлов из папки по имени; кнопки в шпаргалке, в окне правки записи листа GURPS и в
// окне «Бросок по умолчанию»; без книги — сообщение с кнопкой «Указать файл»; с путем (через заглушку api.js) — открытие
// на странице книги плюс сдвиг; раздел «Книги GURPS» в настройках.
// Запуск (нужен сервер на 8765): node tools/tests/bk1.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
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
  try {
    await p.goto(BASE);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await wait(1500);

    // разбор и сдвиг
    const P = await p.evaluate(() => {
      const s = L => L.map(x => x.k + x.page).join(' ');
      return {
        two: s(Books.parse('B61, MA65')),
        gcs: s(Books.parse('B271,B274')),
        name: s(Books.parse('Basic Set, с. 398–399')),
        ma: s(Books.parse('Martial Arts, с. 65; MA, с. 137')),
        bareB: s(Books.parse('с. 374', 'B')),
        bare0: s(Books.parse('с. 374')),
        other: s(Books.parse('АвПП 13; MAFCCS12; SRD 5.2.1')),
        off: [
          Books.pdfPage('B', 373),
          Books.pdfPage('MA', 65),
          Books.pdfPage('M', 24),
          Books.pdfPage('PS', 12),
          Books.pdfPage('B-ru', 300),
          Books.pdfPage('B-ru', 337),
          Books.pdfPage('B', 373, { B: { off: '2' } }),
        ],
        pick: Books.pickFrom(
          [
            'D:/Книги/Basic Set - Revised.pdf',
            'D:/Книги/GURPS 4th - Martial Arts.pdf',
            'D:/Книги/GURPS Magic.pdf',
            'D:/Книги/GURPS Magic - Plant spells.pdf',
            'D:/Книги/GURPS 4E - Mass Combat.pdf',
            'D:/Книги/SJG37-0203 Magic - Spell charts.pdf',
            'D:/Книги/Магия.pdf',
            'D:/Книги/GURPS 4е.pdf',
          ],
          true
        ),
      };
    });
    ok('«B61, MA65» — две ссылки', P.two === 'B61 MA65', P.two);
    ok('«B271,B274» (GCS) — две ссылки', P.gcs === 'B271 B274', P.gcs);
    ok('«Basic Set, с. 398–399» — Basic Set, с. 398', P.name === 'B398', P.name);
    ok('«Martial Arts, с. 65» и «MA, с. 137»', P.ma === 'MA65 MA137', P.ma);
    ok('«с. 374» — по книге раздела, без раздела не ссылка', P.bareB === 'B374' && P.bare0 === '', P.bareB + '|' + P.bare0);
    ok('АвПП, MAFCCS и SRD не ссылки', P.other === '', P.other);
    ok(
      'сдвиг по умолчанию: B +10, MA +1, M +1, PS 0, «GURPS 4е» +1 и с с. 337 +3; свой сдвиг',
      JSON.stringify(P.off) === JSON.stringify([383, 66, 25, 12, 301, 340, 375]),
      JSON.stringify(P.off)
    );
    const names = Object.fromEntries(Object.entries(P.pick.o).map(([k, v]) => [k, v.path.split('/').pop()]));
    ok(
      'подбор по имени из папки',
      names.B === 'Basic Set - Revised.pdf' &&
        names.MA === 'GURPS 4th - Martial Arts.pdf' &&
        names.M === 'GURPS Magic.pdf' &&
        names.PS === 'GURPS Magic - Plant spells.pdf' &&
        names.MC === 'GURPS 4E - Mass Combat.pdf' &&
        names['M-ru'] === 'Магия.pdf' &&
        names['B-ru'] === 'GURPS 4е.pdf' &&
        P.pick.got.length === 7,
      JSON.stringify(names)
    );

    // шпаргалка GURPS: страницы — кнопки
    await p.evaluate(() => Qol.run('cheat'));
    await wait(700);
    const C = await p.evaluate(() => {
      const L = [...document.querySelectorAll('.cs-body .bk-ref')];
      const tech = document.querySelector('.cs-body table[data-cs="tech"]');
      return {
        n: L.length,
        rof: L.some(x => x.dataset.bkref === 'B' && x.dataset.bkpg === '373' && x.closest('h3')),
        mech: L.some(x => x.closest('.cs-mech') && x.dataset.bkref === 'B'),
        tech: tech ? tech.querySelectorAll('.bk-ref').length : -1,
        techMA: tech ? !!tech.querySelector('.bk-ref[data-bkref="MA"]') : false,
        txt: document.querySelector('.cs-body').textContent.includes('Basic Set, с. 373'),
      };
    });
    ok('шпаргалка: ссылки — кнопки', C.n > 20, C.n);
    ok('шпаргалка: заголовок «Basic Set, с. 373» — кнопка B373, текст тот же', C.rof && C.txt);
    ok('шпаргалка: «с. N» у механик — Basic Set', C.mech);
    ok('шпаргалка: колонка «Книга» у техник — кнопки, есть MA', C.tech > 10 && C.techMA, C.tech);

    // без книги: сообщение с кнопкой, раздел не сворачивается
    const N = await p.evaluate(async () => {
      const x = document.querySelector('.cs-body h3 .bk-ref[data-bkpg="373"]'),
        sec = x.closest('.cs-s'),
        fold0 = sec.classList.contains('cs-fold');
      api.bookLast = null;
      x.click();
      await new Promise(r => setTimeout(r, 300));
      const t = document.querySelector('#toast');
      return {
        msg: t.textContent,
        show: t.classList.contains('show'),
        btn: !!t.querySelector('button'),
        same: sec.classList.contains('cs-fold') === fold0,
        called: api.bookLast,
      };
    });
    ok(
      'без книги — сообщение «не указана» с кнопкой «Указать файл»',
      N.show && /не указана/.test(N.msg) && N.btn && /Указать файл/.test(N.msg),
      N.msg
    );
    ok('щелчок по ссылке не сворачивает раздел и не открывает файл', N.same && !N.called);

    // путь задан (заглушка: адрес http) — открытие на странице книги + сдвиг
    const O = await p.evaluate(async () => {
      window.open = () => null;
      await api.kvSet('books', {
        B: { path: location.origin + '/no-book.pdf', off: '10' },
        MA: { path: location.origin + '/ma.pdf', off: '1' },
      });
      await Books.load();
      document.querySelector('.cs-body h3 .bk-ref[data-bkref="B"][data-bkpg="373"]').click();
      await new Promise(r => setTimeout(r, 200));
      const a = api.bookLast;
      const m = document.querySelector('.cs-body table[data-cs="tech"] .bk-ref[data-bkref="MA"]');
      m.click();
      await new Promise(r => setTimeout(r, 200));
      return { a, b: api.bookLast, mp: +m.dataset.bkpg };
    });
    ok('B373 открывает PDF на с. 383 (сдвиг 10)', O.a && /no-book\.pdf$/.test(O.a.file) && O.a.page === 383, JSON.stringify(O.a));
    ok('ссылка MA открывает Martial Arts со сдвигом 1', O.b && /ma\.pdf$/.test(O.b.file) && O.b.page === O.mp + 1, JSON.stringify(O.b));
    await p.evaluate(() => Cheat.close());

    // лист GURPS: окно правки записи и «Бросок по умолчанию»
    const S1 = await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        d = GURPS4.blank(S),
        c = { id: 'bk-c', system: 'gurps4', name: 'Книги', data: d, texts: [], facts: [], items: [], attacks: [], journal: [], fields: {} };
      GURPS4.take(S, c, { raw: S.lib.skills.find(x => x.name === 'Acrobatics'), type: 'skill' });
      await api.charSave(c);
      const s = c.data.skills[c.data.skills.length - 1];
      // окно правки грузится лениво (аудит 7): дождаться модуля и отрисовки
      await SysUi.get('gurps4').recEdit(S, c, 's', s, { onSave: () => {} });
      for (let i = 0; i < 40 && !document.querySelector('.gx-h .bk-ref'); i++) await new Promise(q => setTimeout(q, 50));
      const h = document.querySelector('.gx-h');
      const r = { ref: s.reference, btn: h ? [...h.querySelectorAll('.bk-ref')].map(x => x.dataset.bkref + x.dataset.bkpg) : [] };
      api.bookLast = null;
      if (h && h.querySelector('.bk-ref')) h.querySelector('.bk-ref').click();
      await new Promise(q => setTimeout(q, 200));
      r.open = api.bookLast;
      r.still = !!document.querySelector('.gx-h');
      document.querySelector('.gx-ov') && document.querySelector('.gx-ov')._cancel && document.querySelector('.gx-ov')._cancel();
      return r;
    });
    ok('окно правки навыка: ссылка «B…» — кнопка', S1.btn.length >= 1 && S1.btn[0] === S1.ref.split(',')[0].trim(), JSON.stringify(S1));
    ok(
      'окно правки: щелчок открывает книгу и не закрывает окно',
      S1.open && S1.open.page === Number(S1.ref.slice(1).split(',')[0]) + 10 && S1.still
    );

    await p.evaluate(() => VTT.go('char', { charId: 'bk-c', char: null }));
    await wait(1200);
    await p
      .locator('button', { hasText: /^\s*Навыки\s*$/ })
      .first()
      .click()
      .catch(() => {});
    await wait(600);
    // меню строки навыка на листе (правая кнопка) → «Изменить» — окно правки со ссылкой-кнопкой
    const row = await p.$('[data-grec^="s|"] .nm2');
    if (row) {
      await row.click({ button: 'right' });
      await wait(300);
      await p.click('[data-gxa="edit"]').catch(() => {});
      await wait(500);
      const n = await p.evaluate(() => document.querySelectorAll('.gx-h .bk-ref').length);
      ok('лист: меню навыка → «Изменить» — окно правки со ссылками на книгу', n >= 1, n);
      await p.keyboard.press('Escape');
      await wait(300);
    } else ok('лист: строка навыка есть', false);
    const hasDef = await p.$('[data-gdefroll]');
    if (hasDef) {
      await hasDef.click();
      await wait(500);
      await p.fill('.g-defq', 'Climbing').catch(() => {});
      await wait(200);
      const D = await p.evaluate(() => document.querySelectorAll('.g-defl .bk-ref').length);
      ok('лист: «Бросок по умолчанию» — ссылки на книгу кнопками', D >= 1, D);
      await p.keyboard.press('Escape');
    } else console.log('—   кнопки «Бросок по умолчанию» на листе нет, пропуск');

    // настройки: раздел «Книги GURPS»
    await p.evaluate(() => VTT.go('about'));
    await p.waitForTimeout(300);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await wait(800);
    const T = await p.evaluate(() => {
      const box = document.querySelector('#booksSet');
      return box
        ? {
            rows: box.querySelectorAll('[data-bkrow]').length,
            path: (box.querySelector('[data-bkpath="B"]') || {}).value,
            off: (box.querySelector('[data-bkoff="B-ru"]') || {}).value,
          }
        : null;
    });
    ok(
      'настройки: раздел «Книги GURPS» со всеми книгами, путь и сдвиг',
      T && T.rows >= 7 && /no-book/.test(T.path) && T.off === '1; 337=3',
      JSON.stringify(T)
    );
    await p.fill('[data-bkoff="B"]', '12');
    await p.press('[data-bkoff="B"]', 'Tab');
    await wait(300);
    const off = await p.evaluate(async () => ((await api.kvGet('books', {})).B || {}).off);
    ok('настройки: сдвиг сохраняется', off === '12', off);
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `ЕСТЬ ОШИБКИ: ${bad} из ${res.length}` : `ВСЕ OK: ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
