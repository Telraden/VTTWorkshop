// au5lore: записи бестиария в «Лоре» игроков (аудит 5, п. 3). Нужен сервер на 8765 (node tools/tests/serve.js).
// Книга кампании: запись бестиария, не открытая игрокам; открытая без названия и картинки; открытая в скрытой группе;
// обычная страница лора и страница категории «Существа» без бестиария (прежнее поведение — видны).
// Запуск: node tools/tests/au5lore.js
const { chromium } = require('playwright');
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto('http://localhost:8765/index.html');
    await p.waitForSelector('.home', { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const { playersBook } = await import('./net-lore.js');
      const B = {
        id: 'b1',
        name: 'Кампания',
        kind: 'campaign',
        cats: ['Существа'],
        bstG: { Тайные: { pub: false } },
        pages: [
          {
            id: 'p-hid',
            title: 'Скрытый упырь',
            cat: 'Существа',
            img: 'assets/x.png',
            html: '<p>ТАЙНА-1</p>',
            bst: { kind: 'beast', pub: false },
          },
          {
            id: 'p-part',
            title: 'Безымянный',
            cat: 'Существа',
            img: 'assets/y.png',
            html: '<p>ТАЙНА-2</p>',
            bst: { kind: 'beast', pub: true, show: { name: false, img: false, desc: false } },
          },
          {
            id: 'p-grp',
            title: 'В тайной группе',
            cat: 'Существа',
            html: '<p>ТАЙНА-3</p>',
            bst: { kind: 'beast', grp: 'Тайные', pub: true },
          },
          { id: 'p-open', title: 'Волк', cat: 'Существа', html: '<p>Серый</p>', bst: { kind: 'beast', pub: true } },
          { id: 'p-lore', title: 'Город', cat: 'Места', html: '<p>Город. [[Скрытый упырь]]</p>' },
          { id: 'p-old', title: 'Старый волк', cat: 'Существа', html: '<p>Старая страница</p>' },
        ],
      };
      const o = playersBook(B, { lore: true });
      return { ids: o.pages.map(x => x.id), pages: o.pages, json: JSON.stringify(o) };
    });
    const pg = id => r.pages.find(x => x.id === id);
    ok('скрытая в бестиарии запись не уходит в «Лор»', !r.ids.includes('p-hid'), r.ids.join(' '));
    ok('запись в скрытой группе не уходит в «Лор»', !r.ids.includes('p-grp'), r.ids.join(' '));
    ok('ни одного закрытого текста в копии игрока', !/ТАЙНА/.test(r.json), r.json.match(/ТАЙНА-\d/g));
    const part = pg('p-part') || {};
    ok('открытая запись без названия — «Неизвестное существо»', part.title === 'Неизвестное существо', part.title);
    ok('без картинки, если ведущий ее не открыл', !part.img, part.img);
    ok('открытая запись целиком видна', pg('p-open') && pg('p-open').title === 'Волк' && /Серый/.test(pg('p-open').html));
    ok('обычная страница лора видна', !!pg('p-lore'));
    ok(
      'ссылка на скрытую запись в тексте — не ссылка',
      !/data-|href/.test((pg('p-lore') || {}).html || '') || !/p-hid/.test(pg('p-lore').html),
      (pg('p-lore') || {}).html
    );
    ok('страница «Существа» без бестиария видна, как раньше', !!pg('p-old'));
    // п. 27: картинка file: на чужом компьютере (UNC) в листе не показывается и в интерфейсе
    const unc = await p.evaluate(async () => {
      const { cleanChar } = await import('./util-base.js');
      return ['file:////evil/x.png', 'file:/\\\\evil\\x.png'].map(u => cleanChar({ id: 'u', portrait: u }).portrait);
    });
    ok(
      'file:////хост и file:/\\\\хост не остаются картинкой листа',
      unc.every(v => !v),
      JSON.stringify(unc)
    );
    ok('без ошибок страницы', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await b.close();
  }
  console.log(bad ? `au5lore: ошибок ${bad}` : 'au5lore: ALL OK');
  process.exit(bad ? 1 : 0);
})();
