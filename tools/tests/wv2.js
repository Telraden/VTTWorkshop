// Вид листа «Инвентарь»: возврат прежних возможностей «Снаряжения» (решение автора 15.12.2026, notes/inventory-parity.md, все
// пункты кроме своих вкладок) и цвет качества АвПП рамкой: обвесы в карточке и перетаскиванием на оружие, полные числа оружия,
// броня по видам урона в окне части тела, значок сломанной вещи, одинаковые вещи значком «×N», колчан — вещь со стрелами внутри,
// «Это контейнер» под «Подробнее», облик юного дракона, «Руки заняты», «Переименовать» в меню и двойным щелчком по названию
// в карточке, «В инвентаре» в файле GCS, снятие выбора (ui-select.js), рамка качества и выбор кольцом — контраст в трех видах
// оформления и двух темах; раскладка по макету варианта 4 (колонка вещей, чипы, 7 в ряд, слоты ряд в ряд, телефон — 6 в ряд).
// Снимки — notes/inventory-status-mockups/impl/: 1440 и 390 (полная высота) без открытой карточки, «Рюкзак», карточки отдельно.
// Запуск (нужен сервер на 8765): node tools/tests/wv2.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inventory-status-mockups', 'impl');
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
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = GURPS4.blank(S),
      c = {
        id: 'wv-2',
        system: 'avpp',
        name: 'Траллгар',
        view: 'witcher',
        data: d,
        texts: [],
        facts: [{ k: 'Пол', v: 'мужской' }],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
    d.origin = { race: 'орк' };
    d.raceName = 'Орк';
    const add = (n, o = {}) => {
      GURPS4.take(S, c, { raw: L.find(x => x.name === n), type: 'item' });
      const e = d.equip[d.equip.length - 1];
      Object.assign(e, o);
      return e;
    };
    add('Палаш', { worn: true, hand: 'r', grade: { q: 'blue', m: '' } });
    add('Каплевидный щит', { worn: true, hand: 'l' });
    add('Короткий лук', { worn: false });
    const q = add('Колчан (на 100 стрел)', { box: true });
    add('Стрелы, 20 шт', { inside: q.id });
    const arm = add('Гибельный кожаный доспех', { worn: false });
    arm.hpLost = GURPS4.objHP(arm);
    for (let k = 0; k < 3; k++) add('Медная руда', { qty: 1 });
    add('Льняной плащ', { worn: false });
    // свой обвес (как модификатор оружия из GMentor): прицел с меткой «что дает»
    d.equip.push({
      id: 'scope-1',
      name: 'Оптический прицел',
      tags: ['Weapon and Combat Accessories'],
      weight: '0.5 kg',
      value: 50,
      qty: 1,
      fx: ['+1 к навыку'],
    });
    d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
    d.equip.forEach(e => e.inside === q.id && (e.inside = q.uid));
    await api.charSave(c);
    return c.id;
  });
  const open = async () => {
    await p.click('#goHome');
    await p.waitForTimeout(500);
    await p.click(`[data-open="${id}"]`);
    await p.waitForTimeout(1000);
  };
  // правка персонажа в обход экрана: страница заново, чтобы открытый лист не записал поверх свою копию
  const edit = async fn => {
    await p.click('#goHome');
    await p.waitForTimeout(700);
    await p.evaluate(fn, id);
    await open();
  };
  const load = () => p.evaluate(i => api.charLoad(i), id);
  const iOf = async (re, f = () => true) => (await load()).data.equip.findIndex(e => re.test(e.name) && f(e));
  const cardOf = async i => {
    if (await p.$('.wv-card')) {
      await p.keyboard.press('Escape');
      await p.waitForTimeout(200);
    }
    await p.click(`.wv-inv [data-wvi="${i}"]`);
    await p.waitForTimeout(500);
    if (!(await p.$('.wv-card'))) {
      await p.click(`.wv-inv [data-wvi="${i}"]`);
      await p.waitForTimeout(400);
    }
  };
  await open();
  ok('вид «Инвентарь» открыт', await p.$('.sheet.wv.wv-page .wv-inv'));

  // 8. одинаковые вещи — одним значком «×3»
  const st = await p.$$eval('.wv-inv .wv-cell[data-wvstk]', x =>
    x.map(c => [c.getAttribute('aria-label'), c.querySelector('.wv-stk').textContent])
  );
  ok('три одинаковые руды — один значок «×3»', st.length === 1 && /руда/i.test(st[0][0]) && st[0][1] === '×3', JSON.stringify(st));
  const iOre = Number(await p.$eval('.wv-inv .wv-cell[data-wvstk]', x => x.dataset.wvi));
  await cardOf(iOre);
  ok('карточка: «Одинаковых 3» и «Показать каждую»', /Одинаковых\s*3/.test(await p.$eval('.wv-card .wv-stkr', x => x.textContent)));
  await p.click('.wv-card [data-wvexp]');
  await p.waitForTimeout(500);
  ok(
    '«Показать каждую» — три значка руды',
    (await p.$$eval('.wv-inv .wv-cell', x => x.filter(c => /^Медная руда/.test(c.getAttribute('aria-label'))).length)) === 3
  );
  ok('кнопка теперь «Собрать в «×3»»', /Собрать/.test(await p.$eval('.wv-card [data-wvexp]', x => x.textContent)));
  await p.click('.wv-card [data-wvexp]');
  await p.waitForTimeout(500);
  ok('«Собрать» — снова один значок', (await p.$$('.wv-inv .wv-cell[data-wvstk]')).length === 1);
  // перетаскивание значка «×3» переносит все три
  await p.keyboard.press('Escape');
  await p.dragAndDrop('.wv-inv .wv-cell[data-wvstk]', '.wv-rt[data-wvzone="away"]');
  await p.waitForTimeout(600);
  ok(
    '«×3» на «Не с собой» — переложены все три',
    (await load()).data.equip.filter(e => /^Медная руда/.test(e.name) && e.equipped === false).length === 3
  );
  await p.click('[data-wvp="away"]');
  await p.waitForTimeout(400);
  await p.dragAndDrop('.wv-inv .wv-cell[data-wvstk]', '.wv-rt[data-wvzone="self"]');
  await p.waitForTimeout(600);
  ok('и обратно в «Инвентарь»', (await load()).data.equip.filter(e => /^Медная руда/.test(e.name) && e.equipped !== false).length === 3);
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(400);

  // 4. сломанная вещь: значок на ячейке, строка «Прочность» в карточке
  const iArm = await iOf(/Гибельный/);
  ok('сломанный доспех: значок трещины на ячейке', await p.$(`.wv-inv [data-wvi="${iArm}"].brk .wv-brk svg`));
  ok('подпись ячейки для чтеца: «сломан»', /сломан/.test(await p.$eval(`.wv-inv [data-wvi="${iArm}"]`, x => x.getAttribute('aria-label'))));
  await cardOf(iArm);
  const dur = await p.$eval('.wv-card', x => (x.querySelector('.wv-dur') || x).textContent);
  ok('карточка: «Прочность ЕЖ …/… · сломан»', /Прочность\s*ЕЖ -?\d+\/\d+ · сломан/.test(dur), dur.slice(0, 300));
  await p.keyboard.press('Escape');

  // 9. «Это контейнер» — под «Подробнее»
  const iCl = await iOf(/плащ/i);
  await cardOf(iCl);
  ok('«Подробнее» свернуто', await p.$eval('.wv-card .wv-more', x => !x.open));
  await p.click('.wv-card .wv-more summary');
  await p.click('.wv-card [data-wvbox]');
  await p.waitForTimeout(600);
  const clId = (await load()).data.equip[iCl].uid;
  ok(
    '«Это контейнер» — плащ стал местом на полке',
    (await load()).data.equip[iCl].box === true && (await p.$(`.wv-rt [data-wvp="${clId}"]`))
  );
  await p.click('.wv-card .wv-more summary').catch(() => {});
  if (!(await p.$('.wv-card'))) await cardOf(iCl);
  if (!(await p.$eval('.wv-card .wv-more', x => x.open))) await p.click('.wv-card .wv-more summary');
  await p.click('.wv-card [data-wvbox]');
  await p.waitForTimeout(600);
  ok(
    'снятая отметка — box: false, плитки нет',
    (await load()).data.equip[iCl].box === false && !(await p.$(`.wv-rt [data-wvp="${clId}"]`))
  );
  await p.keyboard.press('Escape');

  // 2. полные числа оружия, 5. качество словом и цветом названия
  const iSw = await iOf(/Палаш/);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  await cardOf(iSw);
  const sw = await p.$eval('.wv-card', x => x.textContent);
  ok('карточка палаша: урон, навык, досягаемость, парирование', /навык/.test(sw) && /дос\./.test(sw) && /пар\./.test(sw), sw.slice(0, 200));
  ok('качество словом: «синее»', /Качество\s*синее/.test(sw));
  const qc = await p.evaluate(() => {
    const h = document.querySelector('.wv-card h3'),
      r = document.querySelector('.wv-card .wv-qrow > span'),
      v = getComputedStyle(document.querySelector('.sheet.wv')).getPropertyValue('--wv-q-blue').trim();
    const rgb = x => getComputedStyle(x).color;
    const tmp = document.createElement('i');
    tmp.style.color = v;
    document.body.appendChild(tmp);
    const want = getComputedStyle(tmp).color;
    tmp.remove();
    return { h: rgb(h), r: rgb(r), want, cls: h.className };
  });
  ok('название и строка качества — цвет качества (токен --wv-q-blue)', qc.h === qc.want && qc.r === qc.want, JSON.stringify(qc));
  await p.keyboard.press('Escape');
  // рамка качества — в сетке и в слоте фигуры; выбор — внешним кольцом, не цветом рамки
  ok('слот «Правая рука»: рамка качества', await p.$(`[data-wvslot="rh"] .wv-cell.wv-qf.q-blue`));
  ok('сетка: рамка качества', await p.$(`.wv-inv [data-wvi="${iSw}"].wv-qf.q-blue`));
  await cardOf(iSw);
  const ring = await p.$eval(`.wv-inv [data-wvi="${iSw}"]`, x => {
    const s = getComputedStyle(x);
    return { sel: x.classList.contains('sel'), border: s.borderTopColor, outline: s.outlineColor, ow: s.outlineWidth, os: s.outlineStyle };
  });
  ok(
    'выбранная вещь с качеством: рамка остается цветом качества, выбор — кольцом снаружи',
    ring.sel && ring.os === 'solid' && ring.ow === '2px' && ring.outline !== ring.border && ring.border === qc.want,
    JSON.stringify(ring)
  );
  // снятие выбора: повторное нажатие на выбранную (с открытой карточкой), щелчок по пустому месту сетки
  await p.click(`.wv-inv [data-wvi="${iSw}"]`);
  await p.waitForTimeout(600);
  ok('повторное нажатие снимает выбор и закрывает карточку', !(await p.$('.wv-card')) && !(await p.$('.wv-inv .wv-cell.sel')));
  await cardOf(iSw);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  const blankXY = await p.$eval('.wv-blks', x => {
    const r = x.getBoundingClientRect();
    return [r.right - 6, r.bottom - 6];
  });
  await p.mouse.click(blankXY[0], blankXY[1]);
  await p.waitForTimeout(300);
  ok('щелчок по пустому месту сетки снимает выбор', !(await p.$('.wv-inv .wv-cell.sel')));
  // двойной щелчок — по-прежнему надеть или снять (повторное нажатие не мешает)
  const iBow = await iOf(/Короткий лук/);
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(400);
  await p.dblclick(`.wv-inv [data-wvi="${iBow}"]`);
  await p.waitForTimeout(800);
  ok('двойной щелчок по луку — надет', (await load()).data.equip[iBow].worn === true);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  await p.dblclick(`.wv-inv [data-wvi="${iBow}"]`);
  await p.waitForTimeout(800);
  ok('еще раз — снят', (await load()).data.equip[iBow].worn === false);
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(400);

  // 1, 6. обвесы: прикрепить в карточке, видно что дает, снять; перетаскиванием на оружие
  const iSc = await iOf(/прицел/i);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  await cardOf(iSw);
  ok('карточка оружия: «Обвесы» со списком «Прикрепить…»', await p.$('.wv-card .wv-atts [data-wvatt]'));
  await p.selectOption('.wv-card [data-wvatt]', String(iSc));
  await p.waitForTimeout(600);
  let c = await load();
  const sc = c.data.equip.find(e => /прицел/i.test(e.name));
  ok('прицел прикреплен к палашу', sc.att === true && sc.inside === c.data.equip.find(e => /Палаш/.test(e.name)).uid);
  ok(
    'в карточке: прицел и что дает («+1 к навыку»), «Снять»',
    /Оптический прицел/.test(await p.$eval('.wv-card .wv-atts', x => x.textContent)) &&
      /\+1 к навыку/.test(await p.$eval('.wv-card .wv-att', x => x.textContent)) &&
      (await p.$('.wv-card [data-wvdet]'))
  );
  ok('на ячейке палаша — «+1» обвес', (await p.$eval(`.wv-inv [data-wvi="${await iOf(/Палаш/)}"] .wv-attm`, x => x.textContent)) === '+1');
  await p.click('.wv-card [data-wvdet]');
  await p.waitForTimeout(600);
  c = await load();
  ok('«Снять» — прицел снова отдельная вещь', !c.data.equip.find(e => /прицел/i.test(e.name)).att);
  await p.keyboard.press('Escape');
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(400);
  await p.dragAndDrop(`.wv-inv [data-wvi="${await iOf(/прицел/i)}"]`, `[data-wvslot="rh"] .wv-cell`);
  await p.waitForTimeout(600);
  ok('перетаскивание прицела на палаш в слоте — прикреплен', (await load()).data.equip.find(e => /прицел/i.test(e.name)).att === true);

  // 3. броня подробно в окне части тела
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(300);
  const iArm2 = await iOf(/Гибельный/);
  await edit(async i => {
    const c = await api.charLoad(i);
    const a = c.data.equip.find(e => /Гибельный/.test(e.name));
    a.hpLost = 0;
    a.worn = true;
    await api.charSave(c);
  });
  await p.click('[data-wvlimb="torso"]');
  await p.waitForTimeout(400);
  const dd = await p.$eval('.wv-lpop', x => x.textContent);
  ok(
    'окно «Торс»: СП торса, что дает СП (доспех)',
    // органы (ЖВО) — своя плитка после торса с 16.12.2026 (Limbs.drTiles), в окне торса их нет
    /Торс/.test(dd) && /Обычное СП/.test(dd) && /Что дает.*Гибельный/.test(dd),
    dd.slice(0, 200)
  );
  await p.click('[data-wvlclose]');
  await p.click('[data-wvlimb="skull"]');
  await p.waitForTimeout(400);
  ok('окно «Голова»: строка «Череп» — 2', /Череп2/.test(await p.$eval('.wv-lpop .dr-t', x => x.textContent)));
  await p.click('[data-wvlclose]');
  void iArm2;

  // 11. плашки «Руки заняты» под фигурой нет (решение автора 27.12.2026)
  ok(
    'под фигурой нет плашки «Руки заняты»',
    !(await p.$('.wv-hands')) && !/Руки заняты/.test(await p.$eval('.wv-page', x => x.textContent))
  );

  // 12. «Переименовать» в меню правой кнопки; двойной щелчок по названию в карточке
  await p.evaluate(() => (window.__ownDialogs = true));
  const iBow2 = await iOf(/Короткий лук/);
  await p.click(`.wv-inv [data-wvi="${iBow2}"]`, { button: 'right' });
  await p.waitForTimeout(300);
  ok('меню правой кнопки: «Переименовать»', await p.$('.gx-menu [data-gxa="ren"]'));
  await p.click('.gx-menu [data-gxa="ren"]');
  await p.waitForTimeout(300);
  await p.fill('.ask-in', 'Лук Траллгара');
  await p.click('.mdl.ask [data-ask="1"]');
  await p.waitForTimeout(600);
  ok('«Переименовать» — свое название', (await load()).data.equip[iBow2].ru === 'Лук Траллгара');
  await p.evaluate(() => (window.__ownDialogs = false));
  await cardOf(iBow2);
  await p.dblclick('.wv-card h3 span');
  await p.waitForTimeout(300);
  ok('двойной щелчок по названию в карточке — поле ввода', await p.$('.wv-card .gx-ren'));
  await p.fill('.wv-card .gx-ren', '');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  ok('пусто — снова имя из словаря', !(await load()).data.equip[iBow2].ru);
  await p.keyboard.press('Escape');

  // GCS: «В инвентаре» (worn: false) сохраняется в файле и читается обратно
  const gx = await p.evaluate(async i => {
    const c = await api.charLoad(i),
      S = await Sys.get('avpp'),
      j = await GURPS4.toGCS(S, c),
      back = GURPS4.fromGCS(S, j),
      bow = (j.equipment || []).find(x => /bow|лук/i.test(x.description || ''));
    const b2 = back.data.equip.find(e => /Короткий лук|Short Bow/i.test(e.name));
    return { tp: bow && bow.third_party && bow.third_party.vtt, worn: b2 && b2.worn };
  }, id);
  ok(
    'GCS: лук «В инвентаре» — third_party.vtt.worn = false и после чтения не надет',
    gx.tp && gx.tp.worn === false && gx.worn === false,
    JSON.stringify(gx)
  );

  // колчан: число стрел на значке, стрелы в карточке
  const iQv = await iOf(/^Колчан/);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  ok(
    'колчан — значок с числом стрел, не плитка полки',
    (await p.$eval(`.wv-inv [data-wvi="${iQv}"] .wv-q`, x => x.textContent)) === '20' && !(await p.$(`.wv-rt [data-wvi="${iQv}"]`))
  );
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(300);

  // 10. облик юного дракона под фигурой
  await edit(async i => {
    const c = await api.charLoad(i);
    c.data.origin = { race: 'юный-дракон' };
    c.data.raceName = 'Юный дракон';
    await api.charSave(c);
  });
  ok('юный дракон: «Облик дракона» под фигурой', await p.$('.wv-doll [data-gform]'));
  await p.selectOption('.wv-doll [data-gform]', 'human');
  await p.waitForTimeout(700);
  ok(
    'облик выбран: записан и манекен человека',
    (await load()).data.dollForm === 'human' && /human-m\.webp$/.test(await p.$eval('.wv-pic', x => x.getAttribute('src')))
  );
  await edit(async i => {
    const c = await api.charLoad(i);
    c.data.origin = { race: 'орк' };
    c.data.raceName = 'Орк';
    delete c.data.dollForm;
    await api.charSave(c);
  });

  // контраст рамки качества с ячейкой — во всех видах оформления и обеих темах; снимки
  const lum = h => {
    const v = h
      .match(/\d+(\.\d+)?/g)
      .slice(0, 3)
      .map(Number)
      .map(x => x / 255)
      .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const cr = (a, b2) => {
    const [x, y] = [lum(a), lum(b2)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  await edit(async i => {
    const c = await api.charLoad(i);
    const q = ['gray', 'green', 'blue', 'purple', 'orange'];
    c.data.equip.filter(e => (e.weapons || []).length || (e.dr || []).length).forEach((e, k) => (e.grade = { q: q[k % q.length], m: '' }));
    await api.charSave(c);
  });
  // снимок раздела без открытой карточки: от полосы разделов вниз
  const shoot = async n => {
    if (await p.$('.wv-card')) await p.keyboard.press('Escape');
    await p.mouse.move(2, 2);
    await p.$eval('.wv-nav', e => e.scrollIntoView({ block: 'start' }));
    await p.evaluate(() => scrollBy(0, -12));
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(SHOTS, n + '.png') });
  };
  const looks = await p.evaluate(() => window.uiLook.LOOKS.map(l => l.id || l));
  for (const lk of looks)
    for (const th of ['dark', 'light']) {
      await p.evaluate(
        async ([lk2, th2]) => {
          window.uiLook.set(lk2);
          (await import('./util-themes.js')).appTheme(th2);
        },
        [lk, th]
      );
      await p.waitForTimeout(400);
      const C = await p.evaluate(() => {
        const s = getComputedStyle(document.querySelector('.sheet.wv')),
          probe = v => {
            const t = document.createElement('i');
            t.style.color = v;
            document.querySelector('.sheet.wv').appendChild(t);
            const r = getComputedStyle(t).color;
            t.remove();
            // color-mix дает color(srgb …): число — через холст
            const x = document.createElement('canvas').getContext('2d');
            x.fillStyle = r;
            x.fillRect(0, 0, 1, 1);
            return `rgb(${[...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`;
          };
        return {
          cell: probe(s.getPropertyValue('--wv-cell').trim()),
          q: ['gray', 'green', 'blue', 'purple', 'orange'].map(k => [k, probe(s.getPropertyValue('--wv-q-' + k).trim())]),
        };
      });
      const low = C.q.filter(([, v]) => cr(v, C.cell) < 3);
      ok(
        `контраст рамки качества с ячейкой ≥ 3:1 — ${lk}, ${th}`,
        !low.length,
        JSON.stringify(low.map(([k, v]) => [k, cr(v, C.cell).toFixed(2)]))
      );
      await shoot(`inv-1440-${lk}-${th}`);
    }
  ok('ничего не выходит за край на 1440', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  // раскладка по макету варианта 4: колонка вещей ~540 px, чипы видов одной строкой, 7 ячеек в ряд, пояс и сумки под фигурой
  const lay = await p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect(),
      F = [...document.querySelectorAll('.wv-filt .wv-f')].map(x => x.getBoundingClientRect()),
      g = document.querySelector('.wv-blk .wv-grid'),
      L = [...document.querySelectorAll('.wv-col.l > *')].map(x => Math.round(x.getBoundingClientRect().top)),
      R = [...document.querySelectorAll('.wv-col.r > *')].map(x => Math.round(x.getBoundingClientRect().top)),
      d = r('.wv-doll'),
      bot = r('.wv-bot');
    return {
      inv: Math.round(r('.wv-inv').width),
      rail: Math.round(r('.wv-rail').width),
      oneRow: F.every(x => Math.abs(x.top - F[0].top) < 2) && F.every(x => x.height <= 30),
      perRow: getComputedStyle(g).gridTemplateColumns.split(' ').length,
      rows: L.length === R.length && L.every((y, k) => Math.abs(y - R[k]) <= 2),
      // пояс и сумки — под фигурой и колонками слотов на всю ширину (16.12.2026: прежде наезжали на столбцы)
      bot: bot.top >= d.bottom - 2 && bot.left <= d.left + 2 && bot.right >= d.right - 2,
    };
  });
  // 16.12.2026 (замечание автора «плитки меньше, фигура крупнее»): колонка фигуры до 480 px — колонка вещей уже, 6–8 в ряд
  ok('1440: колонка вещей 440–560 px, полка 62 px', lay.inv >= 440 && lay.inv <= 560 && lay.rail === 62, JSON.stringify(lay));
  ok('1440: фильтры по виду — одной строкой мелких чипов', lay.oneRow, JSON.stringify(lay));
  ok('1440: сетка 6–8 ячеек в ряд', lay.perRow >= 6 && lay.perRow <= 8, JSON.stringify(lay));
  ok('1440: слоты фигуры слева и справа ряд в ряд', lay.rows, JSON.stringify(lay));
  ok('1440: пояс и сумки под фигурой', lay.bot, JSON.stringify(lay));
  await p.evaluate(async () => {
    window.uiLook.set('forged');
    (await import('./util-themes.js')).appTheme('dark');
  });
  // рюкзак с вещами — для снимка места «Рюкзак»
  await edit(async i => {
    const c = await api.charLoad(i),
      S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = c.data,
      add = (n, o = {}) => {
        const r = L.find(x => x.name === n);
        if (!r) return null;
        GURPS4.take(S, c, { raw: r, type: 'item' });
        const e = d.equip[d.equip.length - 1];
        Object.assign(e, o, { uid: e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7) });
        return e;
      };
    const bag = add('Рюкзак', { box: true });
    if (bag) ['Веревка', 'Факел', 'Одеяло', 'Кремень', 'Медная руда'].forEach(n => add(n, { inside: bag.uid }));
    await api.charSave(c);
  });
  const bagB = await p.$('.wv-rt:not(.on) .wv-rtb:has-text("Рюкзак")');
  ok('место «Рюкзак» на полке', bagB);
  if (bagB) {
    await bagB.click();
    await p.waitForTimeout(400);
    await shoot('inv-1440-bag');
    await p.click('[data-wvp="all"]');
    await p.waitForTimeout(300);
  }
  // карточки отдельными снимками: при наведении (для чтения) и по щелчку — рядом с вещью, сетка видна
  const iS = await iOf(/Палаш/);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(300);
  await p.$eval('.wv-main', e => e.scrollIntoView({ block: 'start' }));
  await p.hover(`.wv-inv [data-wvi="${iS}"]`);
  await p.waitForTimeout(800);
  ok('карточка при наведении видна', await p.$('.wv-hov:not([hidden])'));
  await p.screenshot({ path: path.join(SHOTS, 'inv-1440-card-hover.png') });
  await cardOf(iS);
  const cb = await p.evaluate(() => {
    const c = document.querySelector('.wv-card').getBoundingClientRect(),
      g = document.querySelector('.wv-inv').getBoundingClientRect();
    return c.left >= g.right;
  });
  ok('карточка по щелчку — справа от колонки вещей, сетку не закрывает', cb);
  await p.screenshot({ path: path.join(SHOTS, 'inv-1440-card-click.png') });
  await p.keyboard.press('Escape');
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(300);
  // 390: снимок всей страницы и снимок у инвентаря; полка — ряд плиток с прокруткой вбок, сетка 6 в ряд
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  const ph = await p.evaluate(() => {
    const r = document.querySelector('.wv-rail'),
      g = document.querySelector('.wv-blk .wv-grid');
    return {
      row: getComputedStyle(r).flexDirection === 'row',
      ox: getComputedStyle(r).overflowX,
      n: getComputedStyle(g).gridTemplateColumns.split(' ').length,
    };
  });
  ok('390: полка — ряд плиток с прокруткой вбок', ph.row && /auto|scroll/.test(ph.ox), JSON.stringify(ph));
  ok('390: сетка 6 в ряд', ph.n === 6, JSON.stringify(ph));
  for (const lk of looks)
    for (const th of ['dark', 'light']) {
      await p.evaluate(
        async ([lk2, th2]) => {
          window.uiLook.set(lk2);
          (await import('./util-themes.js')).appTheme(th2);
        },
        [lk, th]
      );
      await p.waitForTimeout(400);
      await p.evaluate(() => scrollTo(0, 0));
      await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(SHOTS, `inv-390-${lk}-${th}.png`), fullPage: true });
    }
  // инвентарь крупно: часть снимка всей страницы (закрепленная шапка листа стоит на своем месте и вещи не закрывает)
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(300);
  const ib = await p.$eval('.wv-inv', e => {
    const r = e.getBoundingClientRect();
    return { x: 0, y: Math.max(0, r.top + scrollY - 8), width: innerWidth, height: r.height + 16 };
  });
  await p.screenshot({ path: path.join(SHOTS, 'inv-390-shelf.png'), fullPage: true, clip: ib });
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  const iS3 = await iOf(/Палаш/);
  await p.$eval(`.wv-inv [data-wvi="${iS3}"]`, e => e.scrollIntoView({ block: 'center' }));
  await p.click(`.wv-inv [data-wvi="${iS3}"]`);
  await p.waitForTimeout(500);
  ok('390: карточка оружия листом снизу, с обвесами', (await p.$('.wv-card.wv-sheetb')) && (await p.$('.wv-card .wv-atts')));
  ok('390: ничего не выходит за край', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await p.screenshot({ path: path.join(SHOTS, `inv-390-card.png`) });

  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `Все ${n} проверок прошли` : `ПРОВАЛ: ${res.length - n}`);
  process.exit(n === res.length ? 0 : 1);
})();
