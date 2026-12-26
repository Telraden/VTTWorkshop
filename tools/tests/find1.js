// Поиск Ctrl+K по всему (jump-find.js, решение автора 26.12.2026): сцены, хроника, справочник, навыки персонажа, музыка,
// бросок и счет в строке, отборы, недавнее, порядок находок. Игрок сетевой игры не находит то, чего ему не открыли:
// свои книги ведущего, сцены, музыка, чужой персонаж. Запуск: сервер на 8765, затем node tools/tests/find1.js.
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    await api.charSave({
      id: 'f-hero',
      name: 'Герой Поиска',
      system: 'gurps4',
      data: {
        total: 150,
        skills: [{ id: 's1', name: 'Broadsword', difficulty: 'dx/a', points: 8 }],
        equip: [{ id: 'e1', name: 'Кубок Зари', qty: 1 }],
      },
      fields: {},
    });
    await VTT.Lore.ensure();
    await api.kvSet('sound', {
      lists: [{ id: 'l1', name: 'Бой с предателем', tracks: [{ id: 't1', fid: 'f1' }] }],
      files: [{ id: 'f1', name: 'Марш орды.mp3' }],
    });
  });
  const open = async q => {
    if (await p.$('#jump')) await p.keyboard.press('Escape');
    await p.keyboard.press('Control+KeyK');
    await p.waitForSelector('.jp-f button');
    await p.fill('.jp-q', q);
    await p.waitForTimeout(120);
  };
  const rows = () => p.$$eval('.jp-l button', L => L.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  await open('');
  ok('отборы под строкой, «Все» нажат', (await p.$$eval('.jp-f button', L => L.map(x => x.textContent))).join().startsWith('Все,Действия,Персонажи'), await p.$$eval('.jp-f button', L => L.map(x => x.textContent))); // prettier-ignore
  await p.fill('.jp-q', '2d6+3');
  ok('кубы в строке — бросок', /^Бросить 2d6\+3/.test((await rows())[0]), (await rows())[0]);
  await p.fill('.jp-q', '12*(4+1,5)');
  ok('счет в строке', /= 66/.test((await rows())[0]), (await rows())[0]);
  const c = await p.evaluate(async () => {
    const { JumpFind: F } = await VTT.Lazy.need('jumpFind');
    return ['7-2-1', '8/4/2', '-3+5', '2--1', '5', '12', 'a+1', '1/0', '0,1+0,2'].map(F.calc);
  });
  ok('счет: порядок действий и не выражения', JSON.stringify(c) === '[4,1,2,3,null,null,null,null,0.3]', c);
  await p.fill('.jp-q', 'марш');
  ok(
    'ведущий находит музыку',
    (await rows()).some(x => /Марш орды/.test(x)),
    await rows()
  );
  await p.fill('.jp-q', 'палаш');
  await p.waitForFunction(() => [...document.querySelectorAll('.jp-l small')].some(x => /Навык/.test(x.textContent)), null, { timeout: 30000 }).catch(() => 0); // prettier-ignore
  let r = await rows();
  ok('справочник: «Палаш» найден, точное название первым', /^Палаш/.test(r[0]), r.slice(0, 4));
  await p.fill('.jp-q', 'gfkfi');
  ok(
    'другая раскладка',
    (await rows()).some(x => /Палаш/.test(x)),
    (await rows()).slice(0, 2)
  );
  await p.click('[data-jpg="ref"]');
  await p.fill('.jp-q', 'герой поиска');
  ok('отбор «Справочник» скрывает персонажей', !(await rows()).some(x => /Герой Поиска/.test(x)));
  await p.keyboard.press('Escape');
  // лист: навыки и вещи
  await p.evaluate(() => VTT.go('char', { charId: 'f-hero', tab: 'sheet', char: null }));
  await p.waitForTimeout(1500);
  await open('');
  await p.click('[data-jpg="mine"]');
  r = await rows();
  ok('навыки и вещи открытого персонажа', r.some(x => /Палаш.*Бросок/.test(x)) && r.some(x => /Кубок Зари.*Вещь/.test(x)), r);
  await p.fill('.jp-q', 'палаш');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  ok('Enter бросает навык', await p.evaluate(() => VTT.Chat.load().then(L => JSON.stringify(L || '').includes('Палаш')).catch(() => false)) || (await p.evaluate(() => /Палаш/.test((document.querySelector('.tray, #tray, .dtray') || document.body).textContent)))); // prettier-ignore
  await open('');
  ok('недавнее первым', /Палаш.*Недавнее/.test((await rows())[0]), (await rows()).slice(0, 2));
  await p.keyboard.press('Escape');
  // сцены
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1800);
  await p.evaluate(() => {
    const s = VTT.Table.now().ts.store;
    s.scenes.push({ ...JSON.parse(JSON.stringify(s.scenes[0])), id: 'sc-secret', name: 'Логово предателя' });
    const f = document.querySelector('.tb-first');
    if (f) f.remove();
  });
  await open('логово');
  ok('ведущий находит сцену', /Логово предателя.*Сцена/.test((await rows())[0] || ''), await rows());
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  ok('Enter открывает сцену', (await p.evaluate(() => VTT.Table.now().ts.sc.id)) === 'sc-secret');
  // ---------- игрок ----------
  const pl = await p.evaluate(async () => {
    const { JumpFind: F } = await VTT.Lazy.need('jumpFind'),
      books = [
        {
          id: 'own',
          name: 'Книга ведущего',
          pages: [{ id: 'a', title: 'Тайна короля' }],
          chron: { npcs: [{ id: 'n1', name: 'Предатель' }] },
        },
        {
          id: 'cp',
          name: 'Копия',
          net: { gm: 'Мастер' },
          pages: [
            { id: 'b', title: 'Открытый город' },
            { id: 'c', title: 'Забытая пометка', gm: true },
          ],
          chron: {
            npcs: [
              { id: 'n2', name: 'Трактирщик' },
              { id: 'n3', name: 'Шпион', gm: true },
            ],
            sess: [{ id: 's1', n: 1, title: 'Начало' }],
          },
        },
      ],
      L = VTT.Lore,
      was = { books: L.books, book: L.book },
      ts = VTT.Table.now().ts;
    L.books = () => books;
    L.book = id => books.find(b => b.id === id);
    const gm = (await F.collect()).items.map(x => x.name);
    ts.netp = true;
    ts.netChar = 'f-hero';
    await api.charSave({
      id: 'f-foe',
      name: 'Чужой',
      system: 'gurps4',
      data: { total: 100, equip: [{ id: 'x', name: 'Тайный кинжал' }] },
      fields: {},
    });
    ts.sel = { id: 'q', charId: 'f-foe' };
    const r = await F.collect();
    ts.netp = false;
    ts.sel = null;
    Object.assign(L, was);
    return { pl: r.pl, gm, items: r.items.map(x => [x.g, x.name]) };
  });
  const names = pl.items.map(x => x[1]);
  ok(
    'ведущий видит обе книги',
    ['Тайна короля', 'Предатель', 'Открытый город', 'Трактирщик'].every(x => pl.gm.includes(x))
  );
  ok(
    'игрок находит открытое: страницу, НИП и сессию из копии ведущего',
    pl.pl && ['Открытый город', 'Трактирщик', 'Начало'].every(x => names.includes(x))
  );
  ok('игрок не находит закрытые страницы и НИП', !['Тайна короля', 'Предатель', 'Забытая пометка', 'Шпион'].some(x => names.includes(x)));
  ok('игрок не находит сцен и музыки', !pl.items.some(x => ['scene', 'mus'].includes(x[0])));
  ok('чужой токен выбран — вещи только своего персонажа', !names.includes('Тайный кинжал') && names.includes('Кубок Зари'));
  await p.evaluate(() => (VTT.Table.now().ts.netp = true));
  await open('логово');
  ok('в палитре игрока закрытой сцены нет, и в недавнем тоже', !(await rows()).some(x => /Логово/.test(x)), await rows());
  await p.fill('.jp-q', '');
  ok('недавнее игрока без закрытого, экрана ведущего нет', !(await rows()).some(x => /Логово|Экран ведущего/.test(x)));
  await p.evaluate(() => (VTT.Table.now().ts.netp = false));
  await p.keyboard.press('Escape');
  await open('пал');
  await p.waitForTimeout(400);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  ok('без ошибок', !errs.length, errs);
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
