// Вид листа «Новый» (sheet-gurps-inv.js), АвПП, 14.12.2026: применение предметов из сетки «С собой» (item-use.js) — кнопка
// «Применить» в карточке, двойной щелчок, первый пункт меню правой кнопки; еда (тратится, строка в чат), зелье (лечение из
// данных), яд на клинок (одно надетое оружие, отметка «Нанесено», «Стереть»), количество 0 остается; журнал кампании; меню —
// «Редактировать»; вес и число у вкладок фильтра (в подписи и подсказке); кнопки окон персонажа в виде; свои значки слотов; ровная раскладка
// (7 и 7 слотов, фигура стоит внизу ряда). Снимки — notes/witcher-shots/use-*.png, icons-*.png, align-*.png.
// Запуск (нужен сервер на 8765): node tools/tests/use2.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'witcher-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = GURPS4.blank(S),
      c = {
        id: 'use2-1',
        system: 'avpp',
        name: 'Зулджин',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        view: 'witcher',
      };
    d.origin = { race: 'тролль' };
    d.raceName = 'Тролль';
    const add = (n, o = {}) => {
      const raw = L.find(x => x.name === n);
      if (!raw) throw new Error('нет в библиотеке: ' + n);
      GURPS4.take(S, c, { raw, type: 'item' });
      const e = d.equip[d.equip.length - 1];
      Object.assign(e, o);
      return e;
    };
    add('Палаш', { worn: true, hand: 'r' });
    add('Слабое лечебное зелье', { qty: 2 });
    add('Черствая краюха хлеба', { qty: 3 });
    add('Быстродействующий яд', { qty: 1 });
    add('Медная руда', { qty: 5 });
    add('Освежающая ключевая вода', { qty: 1 });
    d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
    d.hpLost = 6;
    await api.charSave(c);
    return c.id;
  });
  const load = () => p.evaluate(i => api.charLoad(i), id);
  const open = async () => {
    await p.click('#goHome');
    await W();
    await p.click(`[data-open="${id}"]`);
    await W(1000);
  };
  await open();
  ok('вид «Новый» открыт', await p.$('.sheet.wv .wv-inv .wv-grid'));
  let c = await load();
  const idx = re => c.data.equip.findIndex(e => re.test(e.name));
  const iPot = idx(/^Слабое лечебное/),
    iBread = idx(/краюха/),
    iTox = idx(/^Быстродействующий яд/),
    iSw = idx(/^Палаш/),
    iOre = idx(/руда/),
    iWater = idx(/вода/);
  // ---------- значки, раскладка, кнопки окон ----------
  const ic = await p.evaluate(() => ({
    sym: [
      'head',
      'neck',
      'body',
      'cloak',
      'arms',
      'hands',
      'legs',
      'feet',
      'ring',
      'sword',
      'shield',
      'bow',
      'quiver',
      'belt',
      'bag',
    ].every(k => document.getElementById('i-wv-' + k)),
    slots: [...document.querySelectorAll('.wv-slot .wv-cell.empty use')].map(u => u.getAttribute('href')),
    filt: [...document.querySelectorAll('.wv-f use')].map(u => u.getAttribute('href')),
    l: document.querySelectorAll('.wv-col.l > .wv-slot').length,
    r: document.querySelectorAll('.wv-col.r > .wv-slot').length,
  }));
  ok('свои значки нарисованы (15 слотов)', ic.sym);
  ok('пустые слоты — значки wv-*', ic.slots.length > 5 && ic.slots.every(h => /^#i-wv-/.test(h)), JSON.stringify(ic.slots));
  ok('фильтры — значки wv-*', ic.filt.length === 6 && ic.filt.every(h => /^#i-wv-/.test(h)), JSON.stringify(ic.filt));
  ok('колонки слотов поровну: 7 и 7', ic.l === 7 && ic.r === 7, `${ic.l}/${ic.r}`);
  const geo = () =>
    p.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect(),
        L = r('.wv-col.l'),
        R = r('.wv-col.r'),
        pic = r('.wv-pic'),
        cap = r('.wv-doll figcaption'),
        bot = r('.wv-bot'),
        last = [...document.querySelectorAll('.wv-col.l > .wv-slot')].pop().getBoundingClientRect();
      return {
        lh: L.height,
        rh: R.height,
        picB: pic.bottom,
        capB: cap.bottom,
        botT: bot.top,
        botB: bot.bottom,
        colB: last.bottom,
        lt: L.top,
        rt: R.top,
      };
    });
  let g = await geo();
  ok('колонки одной высоты и с одного верха', Math.abs(g.lh - g.rh) < 2 && Math.abs(g.lt - g.rt) < 2, JSON.stringify(g));
  // пропорции 16.12.2026 («уменьшить плитки», «скелет мелкий», «пересчитать по размерам»): фигура — на всю высоту колонок,
  // пояс и сумки — под фигурой и колонками на всю ширину (прежде лежали в средней колонке и наезжали на боковые)
  ok(
    'фигура стоит внизу: под ней пояс и сумки, ниже нижних слотов',
    g.botT >= g.capB - 2 && g.botT >= g.colB - 2,
    JSON.stringify(g)
  );
  // кнопки окон персонажа: на широком окне — справа в боковой колонке листа, у фигуры их не видно (замечание автора 15.12.2026);
  // уже 1340 px колонки нет — кнопки у фигуры (проверка на 390 ниже)
  const vis = s => p.$$eval(s, x => x.filter(y => y.getBoundingClientRect().width > 0).length);
  ok('1440: у фигуры кнопок окон не видно', (await vis('.wv-acts')) === 0);
  const acts = await p.$$eval('.srail button', x => x.map(y => y.textContent.trim()));
  ok(
    'справа есть Токен, Лавка и Профессии (АвПП)',
    ['Токен', 'Лавка', 'Профессии'].every(n => acts.includes(n)),
    acts.join(', ')
  );
  // ---------- вес у вкладок ----------
  const fw = await p.$$eval('.wv-f', x =>
    x.map(y => [y.dataset.wvf, y.querySelector('.wv-fw b').textContent, y.getAttribute('aria-label')])
  );
  ok('у каждой вкладки вес', fw.length === 6 && fw.every(([, w]) => /\d/.test(w)), JSON.stringify(fw));
  const num = s =>
    Number(
      String(s)
        .replace(/[^\d,.]/g, '')
        .replace(',', '.')
    );
  const sum = fw.slice(1).reduce((n, [, w]) => n + num(w), 0);
  ok('«Все» — сумма вкладок', Math.abs(num(fw[0][1]) - sum) < 0.05, `${fw[0][1]} / ${sum}`);
  ok('число предметов в подписи вкладки', /предметов 6/.test(fw[0][2]), fw[0][2]);
  await p.screenshot({ path: path.join(SHOTS, 'icons-1440-dark.png') });
  await p.screenshot({ path: path.join(SHOTS, 'align-1440.png') });
  // ---------- кнопка «Применить» в карточке: зелье ----------
  // зелье при себе — на поясе, то есть в «Надето» (во «Все» эта группа свернута)
  await p.click('[data-wvp="eq"]');
  await W(400);
  await p.click(`.wv-inv [data-wvi="${iPot}"]`);
  await W(300);
  ok(
    'в карточке зелья — строка «Действие» и кнопка «Применить»',
    /Действие/.test(await p.textContent('.wv-tip')) && (await p.$(`.wv-tip button.use-b[data-use="${iPot}"]`))
  );
  ok(
    'у кнопки с подписью нет подсказки',
    !(await p.getAttribute(`.wv-tip button.use-b`, 'title')) && !(await p.getAttribute(`.wv-tip button.use-b`, 'data-tip'))
  );
  await p.screenshot({ path: path.join(SHOTS, 'use-1440-potion.png') });
  const wB = await p.$eval('.wv-f[data-wvf=""] .wv-fw b', x => x.textContent);
  await p.click(`.wv-tip button.use-b[data-use="${iPot}"]`);
  await W(700);
  c = await load();
  ok('зелье: 2 → 1, ЕЖ вылечены', c.data.equip[iPot].qty === 1 && c.data.hpLost < 6, `${c.data.equip[iPot].qty} ${c.data.hpLost}`);
  const chat = () => p.evaluate(() => VTT.Chat.msgs.map(m => m.text || '').join('\n'));
  ok('в чате «использует «Слабое лечебное зелье»: лечение»', /использует «Слабое лечебное зелье».*лечение/.test(await chat()));
  ok(
    'в журнале кампании — запись «use»',
    await p.evaluate(async () => (await VTT.CampLog.all()).some(e => e.kind === 'use' && /Слабое лечебное/.test(e.text)))
  );
  ok('вес вкладки «Все» обновился', (await p.$eval('.wv-f[data-wvf=""] .wv-fw b', x => x.textContent)) !== wB);
  // ---------- двойной щелчок: еда ----------
  await p.dblclick(`.wv-inv [data-wvi="${iBread}"]`);
  await W(700);
  c = await load();
  ok('хлеб двойным щелчком: 3 → 2', c.data.equip[iBread].qty === 2, String(c.data.equip[iBread].qty));
  ok('в чате «съедено. Один прием пищи»', /краюха хлеба»: съедено\. Один прием пищи/.test(await chat()), (await chat()).slice(-200));
  // ---------- меню правой кнопки: «Применить» первым, «Редактировать» ----------
  await p.click(`.wv-inv [data-wvi="${iWater}"]`, { button: 'right' });
  await W(300);
  const menu = await p.$$eval('.gx-menu [data-gxa]', x => x.map(y => y.textContent.trim()));
  ok(
    'меню: «Применить» первым, «Редактировать» вместо «Изменить: все поля…»',
    menu[0] === 'Применить' && menu.includes('Редактировать') && !menu.some(t => /Изменить/.test(t)),
    menu.join(' | ')
  );
  await p.click('.gx-menu [data-gxa="use"]');
  await W(700);
  c = await load();
  ok('вода из меню: 1 → 0, остается в списке с 0', c.data.equip[iWater] && c.data.equip[iWater].qty === 0);
  ok('в чате «выпито»', /вода»: выпито/.test(await chat()));
  await p.click('[data-wvp="all"]');
  await W(400);
  await p.click(`.wv-inv [data-wvi="${iOre}"]`, { button: 'right' });
  await W(300);
  ok('у руды «Применить» нет', !(await p.$('.gx-menu [data-gxa="use"]')));
  await p.keyboard.press('Escape');
  await p.mouse.click(5, 500);
  await W(200);
  // ---------- яд на клинок ----------
  await p.click('[data-wvp="eq"]');
  await W(400);
  await p.click(`.wv-inv [data-wvi="${iTox}"]`);
  await W(300);
  ok('у яда кнопка «Нанести»', (await p.textContent(`.wv-tip button.use-b`)).trim() === 'Нанести');
  await p.click(`.wv-tip button.use-b`);
  await W(700);
  c = await load();
  const sw = c.data.equip[iSw];
  ok(
    'яд на палаше (одно надетое оружие — без вопроса), флакон 1 → 0',
    sw.coat && /Быстродействующий яд/.test(sw.coat.name) && c.data.equip[iTox].qty === 0,
    JSON.stringify(sw.coat)
  );
  ok(
    'в чате «наносит … на «Палаш»» с описанием по данным',
    /наносит «Быстродействующий яд»: на «Палаш»\. Каждый удар, пробивший СП/.test(await chat())
  );
  await p.click(`.wv-slot[data-wvslot="rh"] [data-wvi="${iSw}"]`);
  await W(300);
  await p.keyboard.press('Escape');
  await W(200);
  await p.hover(`.wv-inv [data-wvi="${iSw}"]`).catch(() => {});
  await p.click(`.wv-inv [data-wvi="${iSw}"]`).catch(() => {});
  await W(300);
  ok('в карточке палаша — «Нанесено» и «Стереть»', /Нанесено/.test(await p.textContent('.wv-tip')) && (await p.$('.wv-tip [data-wvwipe]')));
  await p.screenshot({ path: path.join(SHOTS, 'use-1440-coat.png') });
  await p.click('.wv-tip [data-wvwipe]');
  await W(600);
  c = await load();
  ok('«Стереть»: яда на палаше нет', !c.data.equip[iSw].coat);
  // ---------- светлая тема, 1280, 390 ----------
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('light'));
  await W(500);
  await p.screenshot({ path: path.join(SHOTS, 'icons-1440-light.png') });
  await p.setViewportSize({ width: 1280, height: 900 });
  await W(500);
  g = await geo();
  ok(
    '1280: колонки одной высоты, фигура внизу',
    Math.abs(g.lh - g.rh) < 2 && g.botT >= g.capB - 2 && g.botT >= g.colB - 2,
    JSON.stringify(g)
  );
  await p.screenshot({ path: path.join(SHOTS, 'align-1280.png') });
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('dark'));
  await p.setViewportSize({ width: 390, height: 844 });
  await W(700);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('390: ничего не выходит за край', over <= 1, String(over));
  const acts390 = await p.$$eval('.wv-acts .wv-act', x =>
    x.filter(y => y.getBoundingClientRect().width > 0).map(y => y.getAttribute('aria-label') || y.textContent.trim())
  );
  ok(
    '390: колонки справа нет — Токен, Лавка, Профессии у фигуры',
    (await vis('.srail')) === 0 && ['Токен', 'Лавка', 'Профессии'].every(n => acts390.includes(n)),
    acts390.join(', ')
  );
  // фильтры по виду — мелкие чипы (макет варианта 4): вес и число — в подписи для чтения и подсказке, вес мест — на плитках полки
  ok(
    '390: у вкладок вес — в подписи и подсказке',
    await p.$eval('.wv-f', x => /кг|г\b/.test(x.getAttribute('aria-label')) && /предметов/.test(x.dataset.tip || ''))
  );
  await p.screenshot({ path: path.join(SHOTS, 'icons-390-dark.png'), fullPage: true });
  await p.screenshot({ path: path.join(SHOTS, 'align-390.png'), fullPage: true });
  // карточка палаша (листом снизу) открыта с прошлого шага — закрыть
  await p.keyboard.press('Escape');
  await W(200);
  await p.$eval(`.wv-inv [data-wvi="${iBread}"]`, e => e.scrollIntoView({ block: 'center' }));
  await p.click(`.wv-inv [data-wvi="${iBread}"]`);
  await W(400);
  await p.screenshot({ path: path.join(SHOTS, 'use-390.png'), fullPage: true });
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('light'));
  await W(400);
  await p.screenshot({ path: path.join(SHOTS, 'icons-390-light.png'), fullPage: true });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `Все ${n} проверок прошли` : `ПРОВАЛ: ${res.length - n}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
