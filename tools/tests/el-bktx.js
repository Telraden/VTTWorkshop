// Полный текст статьи из своей книги в самом приложении (Electron): главный процесс (main.js book:article → book-text.js,
// pdfjs-dist) вырезает статью из PDF пользователя; кэш — в userData/book-text. Книги в проект не кладутся: папка с книгами —
// параметром. Проверяются заклинания (начало и конец страницы, переход на следующую, Plant Spells, русская «Магия»),
// черты и навыки Basic Set, маневр, отказ для не-PDF и пакетный запрос для поиска.
// Запуск: node tools/tests/el-bktx.js [папка приложения] "папка с книгами"
// В папке ищутся файлы: «GURPS Magic.pdf», «Магия.pdf», «GURPS Magic - Plant spells.pdf», «Basic Set - Revised.pdf»,
// «GURPS 4е.pdf» (другие имена — переменными VTT_BOOK_M, VTT_BOOK_MRU, VTT_BOOK_PS, VTT_BOOK_B, VTT_BOOK_BRU).
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
const fs = require('fs');
const path = require('path');
(async () => {
  const dir = process.argv[3];
  if (!dir) {
    console.log('Нужна папка с книгами: node tools/tests/el-bktx.js "" "папка"');
    process.exit(2);
  }
  const F = (env, name) => process.env[env] || path.join(dir, name),
    books = {
      M: [F('VTT_BOOK_M', 'GURPS Magic.pdf'), '1'],
      'M-ru': [F('VTT_BOOK_MRU', 'Магия.pdf'), '1'],
      PS: [F('VTT_BOOK_PS', 'GURPS Magic - Plant spells.pdf'), '0'],
      B: [F('VTT_BOOK_B', 'Basic Set - Revised.pdf'), '10'],
      'B-ru': [F('VTT_BOOK_BRU', 'GURPS 4е.pdf'), '1; 337=3'],
    };
  const kv = {};
  for (const [k, [f, off]] of Object.entries(books)) if (fs.existsSync(f)) kv[k] = { path: f, off };
  console.log('книги:', Object.keys(kv).join(', '));
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--dbg']));
  const p = await app.firstWindow();
  await p.waitForTimeout(2500);
  const res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  ok('не PDF — отказ', (await p.evaluate(f => window.api.bookArticle({ file: f, pages: [1], names: ['x'] }), __filename)) === null);
  await p.evaluate(o => window.api.kvSet('books', o), kv);
  // [вид записи, английское имя, книга, проверка текста (необязательно)]
  const L = [
    ['p', 'Wish', 'M', /allows the wisher/i],
    ['p', 'Hideaway', 'M'],
    ['p', 'Simulacrum', 'M'],
    ['p', 'Fireball', 'M'],
    ['p', 'Lightning', 'M'],
    ['p', 'Resurrection', 'M'],
    ['p', 'Delay', 'M'],
    ['p', 'Beacon', 'M'],
    ['p', 'Draw Power', 'M'],
    ['p', 'Body of Plastic', 'M'],
    ['p', 'Wish', 'M-ru', /желающ/i],
    ['p', 'Exchange Bodies', 'M-ru'],
    ['p', 'Create Air Elemental', 'M-ru'],
    ['p', 'Searching Roots', 'PS'],
    ['p', 'Woodfall', 'PS'],
    ['t', 'Combat Reflexes', 'B'],
    ['s', 'Lockpicking', 'B'],
    ['t', 'Combat Reflexes', 'B-ru'],
    ['m', 'All-Out Attack', 'B'],
  ].filter(x => kv[x[2]]);
  const out = await p.evaluate(async L => {
    const S = await window.api.sysGet('gurps4');
    await VTT.GURPS4.lib(S);
    await Books.load();
    const have = Books.get(),
      R = [];
    for (const [kind, en, k] of L) {
      let ref = 'B364',
        ru = '';
      if (kind !== 'm') {
        const lib = { p: S.lib.spells, t: S.lib.traits, s: S.lib.skills }[kind],
          x = lib.find(y => y.name === en || y.name.split(' (')[0] === en);
        if (!x) {
          R.push({ en, k, err: 'нет записи' });
          continue;
        }
        ref = x.reference;
        ru = VTT.GURPS4.ruName(S, kind, x) || '';
      }
      const r = Books.parse(ref).find(y => y.k === k.split('-')[0]);
      if (!r) {
        R.push({ en, k, err: 'нет ссылки ' + ref });
        continue;
      }
      const pg = Books.pdfPage(k, r.page),
        t0 = Date.now(),
        A = await window.api.bookArticle({
          file: have[k].path,
          pages: [pg, pg + 1, pg + 2],
          names: k.endsWith('-ru') ? [ru, en].filter(Boolean) : [en],
          spell: kind === 'p',
        });
      const txt = A ? A.paras.map(a => a.r.map(z => z[0]).join('')).join('\n') : '';
      R.push({ en, k, page: r.page, ms: Date.now() - t0, n: txt.length, head: txt.slice(0, 70), tail: txt.slice(-70), txt });
    }
    return R;
  }, L);
  for (const r of out) {
    const chk = (L.find(x => x[1] === r.en && x[2] === r.k) || [])[3];
    ok(
      `${r.k} ${r.en}${r.page ? ' с. ' + r.page : ''}`,
      !r.err && r.n > 120 && (!chk || chk.test(r.txt)),
      r.err || `${r.n} зн., ${r.ms} мс | ${r.head.replace(/\n/g, ' ')} … ${r.tail.replace(/\n/g, ' ')}`
    );
  }
  // пакетный запрос (поиск по тексту статьи в окне подбора)
  if (kv.M) {
    const m = await p.evaluate(
      async f =>
        window.api.bookArticles([
          { key: 'Wish', file: f, pages: [62, 63, 64], names: ['Wish'], spell: true },
          { key: 'Fireball', file: f, pages: [75, 76, 77], names: ['Fireball'], spell: true },
        ]),
      kv.M.path
    );
    ok(
      'пакетный запрос: тексты по ключам',
      m && /wisher/i.test(m.Wish || '') && (m.Fireball || '').length > 100,
      Object.keys(m || {}).join(', ')
    );
  }
  const good = res.every(Boolean);
  console.log(good ? 'OK' : 'ЕСТЬ ОШИБКИ', `${res.filter(Boolean).length} из ${res.length}`);
  await app.close();
  process.exit(good ? 0 : 1);
})();
