// Мир, карта и столицы АвПП (0.042b+): картинки лора — файлы webp в assets/lore/avpp, у каждой столицы своя; старые встроенные заменяются при rev.
// Запуск (нужен сервер на 8765): node tools/tests/wrl1.js [папка для снимков]
const { chromium } = require('playwright');
const OUT = process.argv[2] || '';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    const info = await p.evaluate(async () => {
      const bk = await VTT.Lore.stdBook('avpp');
      const pg = t => bk.pages.find(x => x.title === t);
      const inl = t => (pg(t).html.match(/<img[^>]*>/g) || []).map(x => (x.match(/src="([^"]*)"/) || [])[1]);
      return {
        id: bk.id,
        rev: bk.stdRev,
        map: inl('Карта Азерота: обзор'),
        cos: inl('Космические силы'),
        city: Object.fromEntries(
          [
            'Штормград',
            'Стальгорн',
            'Дарнас',
            'Экзодар',
            'Оргриммар',
            'Подгород',
            'Громовой Утес',
            'Луносвет',
            "Сен'джин и Острова Эха",
          ].map(t => [t, inl(t)])
        ),
        ids: Object.fromEntries(
          bk.pages
            .filter(x => x.cat === 'Столицы рас и фракций' || x.title === 'Карта Азерота: обзор' || x.title === 'Космические силы')
            .map(x => [x.title + '|' + x.id, x.id])
        ),
      };
    });
    if (w === 1440) {
      // rev растет с каждой правкой лора: сверка с файлом, а не с числом на день написания проверки
      const revFile = JSON.parse(
        require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'app', 'lore', 'avpp.json'), 'utf8')
      ).rev;
      ok('rev справочника АвПП как в файле', info.rev === revFile, info.rev + ' / ' + revFile);
      ok('карта — файл webp', info.map.length === 1 && /world-map\.webp$/.test(info.map[0]), info.map.join());
      ok('космология — файл webp', info.cos.length === 1 && /world-cosmology\.webp$/.test(info.cos[0]), info.cos.join());
      const exp = {
        Штормград: 'stormwind',
        Стальгорн: 'ironforge',
        Дарнас: 'darnassus',
        Экзодар: 'exodar',
        Оргриммар: 'orgrimmar',
        Подгород: 'undercity',
        'Громовой Утес': 'thunderbluff',
        Луносвет: 'silvermoon',
        "Сен'джин и Острова Эха": 'senjin',
      };
      for (const [t, k] of Object.entries(exp))
        ok(
          'столица «' + t + '» — своя картинка',
          info.city[t].length === 1 && info.city[t][0].endsWith('cap-' + k + '.webp'),
          info.city[t].join()
        );
    }
    let n = 1;
    // отрисовка страниц: картинки загрузились и не шире окна
    for (const t of ['Космические силы', 'Карта Азерота: обзор', 'Штормград', 'Экзодар', "Сен'джин и Острова Эха"]) {
      const id = Object.entries(info.ids).find(([k]) => k.startsWith(t + '|'))[1];
      await p.evaluate(([bk, pg]) => VTT.go('lore', { loreBook: bk, lorePage: pg }), [info.id, id]);
      await p.waitForTimeout(900);
      const r = await p.evaluate(async () => {
        const im = [...document.querySelectorAll('.lr img')].filter(i => /assets\/lore\/avpp/.test(i.getAttribute('src')));
        await Promise.all(im.map(i => i.decode().catch(() => 0)));
        return im.map(i => ({
          nw: i.naturalWidth,
          w: Math.round(i.getBoundingClientRect().width),
          r: Math.round(i.getBoundingClientRect().right),
        }));
      });
      ok(`${w}: «${t}» — картинка загружена и в окне`, r.length >= 1 && r.every(x => x.nw > 0 && x.r <= w + 1), JSON.stringify(r));
      if (OUT) await p.screenshot({ path: `${OUT}/wrl-${w}-${n++}.png` });
    }
    // обновление поставленного справочника: старая встроенная картинка заменяется при росте rev
    if (w === 1440) {
      await p.evaluate(async () => {
        const bk = VTT.Lore.book((await VTT.Lore.stdBook('avpp')).id);
        bk.stdRev = 1;
        bk.pages.find(x => x.title === 'Штормград').html = '<p>старое</p><img alt="" src="data:image/jpeg;base64,AAAA"/>';
        VTT.Lore.save();
        localStorage.setItem('vtt-lore-resync', '1');
      });
      await p.reload();
      await p.waitForTimeout(2500);
      const h = await p.evaluate(async () => (await VTT.Lore.stdBook('avpp')).pages.find(x => x.title === 'Штормград').html);
      ok('при новом rev встроенная картинка заменена на файл', /cap-stormwind\.webp/.test(h) && !/base64/.test(h));
    }
    await p.context().close();
  }
  ok('Без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
