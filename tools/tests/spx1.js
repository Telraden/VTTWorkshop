// Полный текст статей GURPS и АвПП из своих книг пользователя (book-view.js, book-text.js) и русские поля заклинаний.
// Проверяет: школа, класс, время и длительность заклинания по-русски (компендиум, окно подбора); без книг — прежнее описание
// и кнопка «Указать книгу»; с книгой — статья «Wish» (M61) из PDF, подпись книги и страницы, кнопка «Оригинал» (tr-view.js);
// поиск в окне подбора по тексту статьи; значки «Бурдюк», «Бутылка молодого вина», «Бумеранг».
// Книги в проекте нет: путь к своему PDF — переменными VTT_BOOK_M (GURPS Magic), VTT_BOOK_MRU («Магия»), VTT_BOOK_B
// (Basic Set). Без них проверки текста книги пропускаются. Извлечение — тем же book-text.js, что в приложении (главный процесс).
// Запуск (нужен сервер на 8765): node tools/tests/spx1.js [папка для снимка]
const path = require('path');
const os = require('os');
const { chromium } = require('playwright');
const BT = require('../../book-text.js');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const SHOT = process.argv[2] || os.tmpdir();
const CACHE = path.join(os.tmpdir(), 'vtt-spx1-book-text');
const BOOKS = { M: process.env.VTT_BOOK_M, 'M-ru': process.env.VTT_BOOK_MRU, B: process.env.VTT_BOOK_B };
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  // заглушка главного процесса: book:article и book:articles (api.js вызывает их, если они есть)
  await p.exposeFunction('vttBookArticle', q => BT.article(q.file, q.pages, q.names, CACHE, { spell: q.spell }));
  await p.exposeFunction('vttBookArticles', async list => {
    const o = {};
    for (const q of list || []) {
      const A = await BT.article(q.file, q.pages, q.names, CACHE, { spell: q.spell }).catch(() => null);
      if (A) o[q.key] = BT.plain(A);
    }
    return o;
  });
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(() => api.kvSet('books', {}));
  await p.reload();
  await W(1500);

  // --- русские поля заклинаний (без книг)
  const openWish = async () => {
    await p.evaluate(() => VTT.Rules.compendium('Желание', 'spell', { sys: 'gurps4' }));
    await W(900);
    const ref = await p.$$eval('.cp-list [data-cpe]', L => (L.find(x => /Желание/.test(x.textContent)) || L[0] || {}).dataset?.cpe);
    if (ref) await p.click(`.cp-list [data-cpe="${ref}"]`);
    await W(900);
  };
  await openWish();
  const props = await p.$$eval('.cp-props tr', L =>
    Object.fromEntries(L.map(r => [r.querySelector('th').textContent, r.querySelector('td').textContent]))
  );
  ok('компендиум: школа по-русски', props['Школа'] === 'Наложение чар', props['Школа']);
  ok('компендиум: класс по-русски', props['Класс'] === 'Чары', props['Класс']);
  ok('компендиум: длительность по-русски', props['Длительность'] === 'особая', props['Длительность']);
  ok('компендиум: время «нельзя» не английское', !/[a-z]/i.test(props['Время'] || ''), props['Время']);
  const fb = await p.evaluate(() => {
    const el = document.querySelector('.bkv');
    return el ? { txt: el.textContent, btn: !!el.querySelector('[data-bkvset]') } : null;
  });
  ok('без книг: прежнее описание на месте', fb && fb.txt.length > 30, fb && fb.txt.slice(0, 60));
  ok('без книг: кнопка «Указать книгу»', fb && fb.btn);

  // --- окно подбора: русские поля в строке
  const sbRow = await p.evaluate(async () => {
    const S = await api.sysGet('gurps4');
    await VTT.GURPS4.lib(S);
    VTT.SpellBrowse.open({ S, d: { spells: [], traits: [], skills: [], attrs: {}, equip: [] } });
    await new Promise(r => setTimeout(r, 600));
    const av = document.querySelector('.sb-av');
    av.value = '';
    av.dispatchEvent(new Event('change', { bubbles: true }));
    const q = document.querySelector('.sb-q');
    q.value = 'Желание';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    const li = [...document.querySelectorAll('.sb-row')].find(x => /Желание/.test(x.textContent));
    return li ? li.querySelector('.sb-nm small:nth-of-type(2)')?.textContent || li.textContent : '';
  });
  ok(
    'окно подбора: строка заклинания по-русски',
    /Наложение чар · Чары/.test(sbRow) && !/Special|Enchantment/.test(sbRow),
    sbRow.slice(0, 90)
  );
  await p.keyboard.press('Escape');
  await W(300);
  await p.keyboard.press('Escape');
  await W(300);

  // --- текст книги
  const have = Object.entries(BOOKS).filter(([, f]) => f);
  if (!have.length) console.log('SKIP текст книги: не заданы VTT_BOOK_M / VTT_BOOK_MRU / VTT_BOOK_B');
  else {
    await p.evaluate(B => {
      const o = {};
      for (const [k, f] of B) o[k] = { path: f, off: { M: '1', 'M-ru': '1', B: '10' }[k] };
      return api.kvSet('books', o);
    }, have);
    await p.reload();
    await W(1500);
    await openWish();
    await p.waitForSelector('.bkv.bkv-ok', { timeout: 30000 }).catch(() => {});
    const art = await p.evaluate(() => {
      const el = document.querySelector('.bkv');
      return el
        ? {
            ok: el.classList.contains('bkv-ok'),
            ru: (el.querySelector('.tr-ru, .bkv-art[lang="ru"]') || {}).textContent || '',
            en: (el.querySelector('.bkv-art[lang="en"]') || {}).textContent || '',
            src: [...el.querySelectorAll('.bkv-src')].map(x => x.textContent).join(' / '),
            btn: !!el.querySelector('.tr-btn'),
          }
        : null;
    });
    ok('книга: статья подставлена', art && art.ok);
    if (BOOKS.M) ok('книга: английский текст Wish из M61', art && /allows the wisher|wish/i.test(art.en), art && art.en.slice(0, 80));
    if (BOOKS['M-ru'])
      ok('книга: русская статья из «Магии»', art && /[а-я]{20,}/i.test(art.ru.replace(/\s/g, '')), art && art.ru.slice(0, 80));
    ok('книга: подпись книги и страницы', art && /Из книги: .+, с\. \d+/.test(art.src), art && art.src);
    if (BOOKS.M && BOOKS['M-ru']) {
      ok('книга: кнопка «Оригинал»', art && art.btn);
      await p.click('.bkv .tr-btn');
      await W(300);
      await p.waitForSelector('.bkv.bkv-ok .tr-en', { timeout: 30000 }).catch(() => {});
      const vis = await p.evaluate(() => {
        const e = document.querySelector('.bkv .tr-en');
        return (
          !!e &&
          document.documentElement.classList.contains('tr-orig') &&
          getComputedStyle(e).display !== 'none' &&
          /wish/i.test(e.textContent)
        );
      });
      ok('«Оригинал» показывает английскую статью', vis);
      await p.click('.bkv .tr-btn');
      await W(300);
      await p.waitForSelector('.bkv.bkv-ok', { timeout: 30000 }).catch(() => {});
    }
    await p.evaluate(() => document.querySelector('.bkv').scrollIntoView());
    const card = await p.$('.cp-r, .cp-view, .bkv');
    await (card || p).screenshot({ path: path.join(SHOT, 'spx1-wish.png') });
    console.log('снимок:', path.join(SHOT, 'spx1-wish.png'));
    await p.keyboard.press('Escape');
    await W(300);
    // поиск в окне подбора по тексту статьи: слово из статьи Wish, которого нет в названии
    if (BOOKS.M || BOOKS['M-ru']) {
      const found = await p.evaluate(
        async word => {
          const S = await api.sysGet('gurps4');
          await VTT.GURPS4.lib(S);
          VTT.SpellBrowse.open({ S, d: { spells: [], traits: [], skills: [], attrs: {}, equip: [] } });
          await new Promise(r => setTimeout(r, 600));
          const av = document.querySelector('.sb-av');
          av.value = '';
          av.dispatchEvent(new Event('change', { bubbles: true }));
          const q = document.querySelector('.sb-q');
          q.value = word;
          q.dispatchEvent(new Event('input', { bubbles: true }));
          for (let i = 0; i < 240; i++) {
            await new Promise(r => setTimeout(r, 500));
            if ([...document.querySelectorAll('.sb-row')].some(x => /Желание/.test(x.textContent))) return true;
          }
          return false;
        },
        BOOKS['M-ru'] ? 'желающему' : 'wisher'
      );
      ok('окно подбора: поиск по тексту статьи находит «Желание»', found);
      await p.keyboard.press('Escape');
    }
  }

  // --- значки трех предметов
  const ic = await p.evaluate(async () => {
    const out = {};
    for (const [sys, name] of [
      ['gurps4', 'Wineskin'],
      ['gurps4', 'Boomerang'],
      ['avpp', 'Бутылка молодого вина'],
    ]) {
      const S = await api.sysGet(sys);
      await VTT.GURPS4.lib(S);
      const L = [...(S.lib.equipment || []), ...(S.lib.items || [])],
        x = L.find(e => e.name === name);
      out[name] = x ? VTT.GURPS4.iconOf(S, 'e', x) : 'нет предмета';
    }
    return out;
  });
  ok('значок «Бурдюк» — бурдюк', /items\/waterskin\.webp/.test(ic.Wineskin), ic.Wineskin.slice(0, 90));
  ok(
    'значок «Бутылка молодого вина» — бутылка вина',
    /items\/wine\.webp/.test(ic['Бутылка молодого вина']),
    ic['Бутылка молодого вина'].slice(0, 90)
  );
  ok('значок «Бумеранг» — бумеранг, не палица', /items\/boomerang\.webp/.test(ic.Boomerang), ic.Boomerang.slice(0, 120));

  ok('без ошибок на странице', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\nИтого: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
