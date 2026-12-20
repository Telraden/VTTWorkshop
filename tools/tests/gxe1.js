// Правка записей GURPS (gurps-edit.js): окно выбора при взятии черты, варианты и модификаторы с пересчетом цены,
// модификатор из общей библиотеки, меню правой кнопкой, «убрать» без режима правки, группы навыков, разделы инвентаря.
// Запуск: node tools/tests/gxe1.js (нужен сервер на 8765). Цены — по Basic Set: Регенерация быстрая 50 (B80),
// Природная атака колющая 8 за уровень (B61), Ближний бой C −30%, делитель брони (2) +50% (B102, B112).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1600, height: 1000 } }),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // окна правки записей GURPS — ленивый модуль (app/lazy.js, gurpsEdit): проверка зовет их напрямую, без листа
  await p.evaluate(() => VTT.Lazy.need('gurpsEdit'));
  // персонаж GURPS с регенерацией, природной атакой и навыками
  const id = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      L = S.lib,
      d = GURPS4.blank(S),
      c = {
        id: 'gx-e',
        system: 'gurps4',
        name: 'Правка',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        view: 'tabs',
      }; // прежний вид листа: по умолчанию с 20.12.2026 «Новый»
    for (const n of ['Acrobatics', 'Diplomacy', 'Broadsword', 'First Aid']) {
      GURPS4.take(S, c, { raw: L.skills.find(x => x.name === n), type: 'skill' });
    }
    GURPS4.take(S, c, { raw: L.equipment.find(x => x.name === 'Backpack, Frame'), type: 'item' });
    GURPS4.take(S, c, { raw: L.equipment.find(x => x.name === 'Broadsword'), type: 'item' });
    await api.charSave(c);
    return c.id;
  });
  // окно при взятии: Регенерация — варианты одним выбором
  const r1 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = await api.charLoad('gx-e');
    GURPS4.take(S, c, { raw: S.lib.traits.find(x => x.name.trim() === 'Regeneration'), type: 'trait' });
    const t = c.data.traits[c.data.traits.length - 1];
    let saved = 0;
    SysUi.get('gurps4').afterTake(S, c, 't', t, () => saved++);
    const dlg = document.querySelector('.gx-dlg'),
      radios = [...dlg.querySelectorAll('input[type=radio][data-gxm]')],
      fast = radios.find(r => /Fast/.test(r.closest('label').textContent) && !/Very/.test(r.closest('label').textContent));
    fast.click();
    const cost = dlg.querySelector('.gx-cost').textContent;
    dlg.querySelector('[data-gxok]').click();
    return { radios: radios.length, cost, on: t.mods.filter(m => m.on).map(m => m.name), price: GURPS4.traitCost(t), saved };
  });
  eq(
    'Регенерация: варианты одним выбором, «Быстрая» — 50 оч.',
    [r1.radios >= 5, r1.cost, r1.on, r1.price, r1.saved],
    [true, '50 оч.', ['Fast'], 50, 1]
  );
  // Природная атака: ближний бой и делитель брони из общей библиотеки, цена сразу
  const r2 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = await api.charLoad('gx-e');
    GURPS4.take(S, c, { raw: S.lib.traits.find(x => x.name.trim() === 'Innate Attack (Impaling)'), type: 'trait' });
    const t = c.data.traits[c.data.traits.length - 1];
    t.levels = 2;
    SysUi.get('gurps4').recEdit(S, c, 't', t, { onSave: () => {} });
    const dlg = () => document.querySelector('.gx-dlg');
    const pick = async (q, re) => {
      const qi = dlg().querySelector('[data-gxq]');
      qi.value = q;
      qi.dispatchEvent(new Event('input', { bubbles: true }));
      const li = [...dlg().querySelectorAll('.gx-lib li')].find(x => re.test(x.textContent));
      if (li) li.querySelector('button').click();
      return !!li;
    };
    const a = await pick('Melee Attack', /Reach C\b(?!,)/),
      b2 = await pick('Armor Divisor', /Armor Divisor \(2\)/),
      cost = dlg().querySelector('.gx-cost').textContent;
    dlg().querySelector('[data-gxok]').click();
    return { a, b2, cost, price: GURPS4.traitCost(t), on: t.mods.filter(m => m.on).map(m => m.name) };
  });
  // 2 уровня × 8 = 16; −30% + 50% = +20% → 19,2 → 20 (дробное вверх)
  eq(
    'Природная атака: ближний бой C и делитель брони (2) из библиотеки — 20 оч.',
    [r2.a, r2.b2, r2.price, r2.cost],
    [true, true, 20, '20 оч.']
  );
  // отмена окна при взятии убирает черту
  const r3 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = await api.charLoad('gx-e'),
      n0 = c.data.traits.length;
    GURPS4.take(S, c, { raw: S.lib.traits.find(x => x.name.trim() === 'Regeneration'), type: 'trait' });
    SysUi.get('gurps4').afterTake(S, c, 't', c.data.traits[c.data.traits.length - 1], () => {});
    document.querySelector('[data-gxno]').click();
    return [n0, c.data.traits.length, !!document.querySelector('.gx-dlg')];
  });
  eq('отмена при взятии: черта не добавлена, окно закрыто', [r3[1] === r3[0], r3[2]], [true, false]);
  // прочность предметов (Basic Set, с. 483): ЕЖ = 8×∛вес у цельных, 4×∛вес у механизмов; выведенное из строя не атакует
  const r6 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = await api.charLoad('gx-e'),
      d = c.data,
      sw = d.equip.find(e => e.name === 'Broadsword'),
      pi = {
        name: 'Auto Pistol, 9mm',
        weight: '2.4 lb',
        weapons: [{ ranged: true, shots: '8+1(3)', defaults: [{ type: 'skill', name: 'Guns', specialization: 'Pistol' }] }],
      };
    const hp = [GURPS4.objHP(sw), GURPS4.objHT(sw), GURPS4.objHP(pi), GURPS4.objHT(pi)];
    sw.hpLost = 12;
    const st = GURPS4.objState(sw).k;
    sw.disabled = true;
    const gone = !GURPS4.weapons(d).some(w => w.item === 'Broadsword');
    delete sw.disabled;
    delete sw.hpLost;
    const back = GURPS4.weapons(d).some(w => w.item === 'Broadsword');
    return { hp, st, gone, back };
  });
  eq('прочность: палаш 12 ЕЖ ЗД 12, пистолет 6 ЕЖ ЗД 10 (B483)', r6.hp, [12, 12, 6, 10]);
  eq('прочность: при 0 ЕЖ сломан, выведенный из строя не атакует, после починки снова', [r6.st, r6.gone, r6.back], ['bad', true, true]);
  // лист: меню правой кнопкой, «убрать» без режима правки, группы навыков, разделы инвентаря
  await p.reload();
  await p.waitForTimeout(1200);
  if (!(await p.$(`[data-open="${id}"]`))) await p.click('#goHome');
  await p.waitForTimeout(500);
  await p.click(`[data-open="${id}"]`);
  await p.waitForTimeout(900);
  const tabs = await p.$$eval('[data-ptab]', L => L.map(x => x.dataset.ptab));
  for (const t of tabs) {
    await p.click(`[data-ptab="${t}"]`);
    await p.waitForTimeout(250);
    if (await p.$('[data-grec^="s|"]')) break;
  }
  const r4 = await p.evaluate(() => ({
    del: document.querySelectorAll('[data-grec^="s|"] .g-del').length,
    // заголовок группы — кнопка сворачивания: название без счетчика
    grp: [...document.querySelectorAll('.g-skt .g-grp-h th')].map(x => x.textContent.replace(/\s*\d+\s*$/, '').trim()),
  }));
  eq('навыки: «убрать» у каждого без режима правки', r4.del, 4);
  eq(
    'навыки сгруппированы по видам', // боевые с 12.12.2026 разделены на «Ближний бой» и «Стрелковое и метательное» (метки GCS Melee Combat / Ranged Combat)
    r4.grp.some(g => ['Ближний бой', 'Стрелковое и метательное', 'Боевые'].includes(g)) &&
      r4.grp.includes('Атлетика') &&
      r4.grp.includes('Социальные'),
    true
  );
  await p.click('[data-grec^="s|"] td', { button: 'right' });
  await p.waitForTimeout(200);
  const menu = await p.$$eval('.gx-menu [data-gxa]', L => L.map(x => x.dataset.gxa));
  eq(
    'меню правой кнопкой',
    ['edit', 'dup', 'del'].every(a => menu.includes(a)),
    true
  );
  await p.click('.gx-menu [data-gxa="edit"]');
  await p.waitForTimeout(200);
  // меню открывает полное окно (как в GMentor): русское имя — сразу в «Основном»; в малом окне оно под «Подробнее»
  const adv = await p.$('.gx-dlg .gx-adv:not([open]) > summary');
  if (adv) await adv.click();
  await p.fill('.gx-dlg [data-gxf="ru"]', 'Свое имя навыка');
  await p.click('.gx-dlg [data-gxok]');
  await p.waitForTimeout(500);
  eq('правка имени из меню', await p.evaluate(() => document.body.innerText.includes('Свое имя навыка')), true);
  for (const t of tabs) {
    await p.click(`[data-ptab="${t}"]`);
    await p.waitForTimeout(250);
    if (await p.$('.g-inv')) break;
  }
  const r5 = await p.evaluate(() => ({
    secs: [...document.querySelectorAll('.g-inv .inv-sec > summary b')].map(x => x.textContent.trim()),
    cats: [...document.querySelectorAll('.inv-tab')].map(x => x.dataset.getab || ''),
  }));
  eq('инвентарь: разделы-карточки', r5.secs.length >= 2 && r5.secs[0] === 'На себе и с собой', true);
  eq('инвентарь: категория «Оружие» создалась сама', r5.cats.includes('auto:Оружие'), true);
  // качество: обычная GURPS — Basic Set (без цветов АвПП), АвПП — своя таблица; значки у навыков, черт и предметов
  const r8 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      A = await Sys.get('avpp'),
      G = GURPS4.Grade,
      sw = S.lib.equipment.find(x => x.name === 'Broadsword'),
      kit = { name: 'Lockpicks', tags: ['Thief'], value: 50, notes: 'Basic equipment for Lockpicking skill' };
    return {
      gq: G.tables(S)
        .quality.map(x => x.id + (x.color ? '*' : ''))
        .join(','),
      aq: G.tables(A)
        .quality.map(x => x.id)
        .join(','),
      swV: Number(G.make(S, sw, 'vfine').value),
      swG: Number(G.make(S, sw, 'good').value),
      kitG: G.make(S, kit, 'good').value,
      icS: GURPS4.iconOf(S, 's', { name: 'Не из библиотеки', tags: ['Medical'] }),
      icT: GURPS4.iconOf(S, 't', { name: 'Своя', tags: ['Mental', 'Disadvantage'] }),
      icE: GURPS4.iconOf(S, 'e', { name: 'Обойма 9mm' }),
      icW: GURPS4.iconOf(S, 'e', sw),
    };
  });
  eq('качество: в обычной GURPS таблица Basic Set без цветов, в АвПП своя', [r8.gq, r8.aq !== r8.gq], ['cheap,,good,fine,vfine', true]);
  eq(
    'качество: палаш превосходный ×20 (с. 274), «хорошее» к оружию не применяется, отмычки хорошие ×5 (с. 345)',
    [r8.swV, r8.swG, r8.kitG],
    [10000, 500, 250]
  );
  eq(
    'значки: навык и черта не из библиотеки — по категории, обойма и палаш — свои',
    [
      /skill-medical/.test(r8.icS),
      /trait-mental-dis/.test(r8.icT),
      /u-magazine|mag-pistol/.test(r8.icE),
      /item-broadsword|blade-broad/.test(r8.icW),
    ],
    [true, true, true, true]
  );
  // урон через русскую «к» («1к-1 cr», как в данных сеттинга) — те же кубы, что «1d-1»; в библиотеке АвПП такого урона нет
  const rk = await p.evaluate(async () => {
    const A = await Sys.get('avpp'),
      d = {
        st: 10,
        equip: [{ id: 'k1', name: 'Палица', weapons: [{ damage: '1к-1 cr', usage: 'Удар', defaults: [{ type: 'dx' }] }] }],
        traits: [],
        skills: [],
      };
    const w = GURPS4.weapons(d).find(x => x.item === 'Палица');
    const bad = [...(A.lib.equipment || []), ...(A.lib.traits || [])]
      .flatMap(x => x.weapons || [])
      .filter(x => /\dк/.test(String(x.damage || '')));
    return [w && w.damage, bad.length];
  });
  eq('урон «1к-1 cr» понимается как 1d-1, в библиотеке АвПП урона через «к» нет', rk, ['1d-1 cr', 0]);
  // минимум урона (Basic Set, с. 378): на кубе 1, «1d-3» — дробящий 0, режущий и пробивающий 1
  const rmin = await p.evaluate(() => {
    const R = Math.random;
    Math.random = () => 0;
    try {
      return ['1d-3 cr', '1d-3 cut', '1d-3 pi'].map(s => VTT.rollAny({ kind: 'expr', title: 't', expr: '1d6-3', ...VTT.dmgMin(s) }));
    } finally {
      Math.random = R;
      document.querySelector('#dice') && (document.querySelector('#dice').hidden = true);
    }
  });
  eq('урон не ниже минимума: 1d-3 при выпавшей 1 — cr 0, cut 1, pi 1 (B378)', rmin, [0, 1, 1]);
  // обвес: лазерный прицел +1 к умению (B412) действует, пока прикреплен к оружию
  const r9 = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      d = JSON.parse(JSON.stringify((await api.charLoad('gx-e')).data)),
      pi = JSON.parse(JSON.stringify(S.lib.equipment.find(x => /^Auto Pistol, 9mm/.test(x.name)))),
      ls = JSON.parse(JSON.stringify(S.lib.equipment.find(x => x.name === 'Laser Sight')));
    pi.id = 'pi1';
    ls.id = 'ls1';
    d.equip = [...(d.equip || []), pi, ls];
    d.skills = [...(d.skills || []), { name: 'Guns', specialization: 'Pistol', difficulty: 'dx/e', points: 1 }];
    const lv = () => (GURPS4.weapons(d).find(w => w.item === pi.name) || {}).skill;
    const a0 = lv();
    ls.att = true;
    ls.inside = 'pi1';
    const a1 = lv();
    delete ls.att;
    ls.inside = '';
    return [a1 - a0, lv() - a0];
  });
  eq('обвес: прицел дает +1 к навыку, пока прикреплен (B412), снятый — ничего', r9, [1, 0]);
  // кукла брони: надеть кольчугу — на торсе СП, бейдж на силуэте (с главной, чтобы открытый лист не сохранил старую копию)
  await p.click('#goHome');
  await p.waitForTimeout(600);
  await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = await api.charLoad('gx-e');
    GURPS4.take(S, c, { raw: S.lib.equipment.find(x => x.name === 'Mail Shirt'), type: 'item' });
    await api.charSave(c);
  });
  await p.reload();
  await p.waitForTimeout(1200);
  if (!(await p.$(`[data-open="${id}"]`))) await p.click('#goHome');
  await p.waitForTimeout(500);
  await p.click(`[data-open="${id}"]`);
  await p.waitForTimeout(800);
  for (const t of tabs) {
    await p.click(`[data-ptab="${t}"]`);
    await p.waitForTimeout(250);
    if (await p.$('.g-inv')) break;
  }
  const r7 = await p.evaluate(() => ({
    doll: !!document.querySelector('.ar-doll'),
    torso: [...document.querySelectorAll('.ar-slot')].map(
      x => x.querySelector('.ar-sh span').textContent + '=' + x.querySelector('.ar-sh b').textContent
    ),
    items: [...document.querySelectorAll('.ar-slot.on .ar-it span')].map(x => x.textContent),
  }));
  eq(
    'кукла брони: торс СП 4 от кольчуги (Mail Shirt, B283), слот показывает предмет',
    [r7.doll, r7.torso.includes('Торс=4'), r7.items.some(t => /Mail Shirt|Кольчу/i.test(t))],
    [true, true, true]
  );
  await p.screenshot({ path: require('path').join(__dirname, 'gxe1-armor.png'), fullPage: true });
  await b.close();
  let bad = 0;
  for (const r of out) {
    if (!r.ok) bad++;
    console.log(
      (r.ok ? 'OK   ' : 'FAIL ') +
        r.name +
        (r.ok ? '' : `\n     получено ${JSON.stringify(r.got)}\n     ожидалось ${JSON.stringify(r.want)}`)
    );
  }
  if (errs.length) console.log('Ошибки страницы:', errs);
  console.log(bad || errs.length ? `ПРОВАЛ: ${bad}` : `Все ${out.length} проверок прошли`);
  process.exit(bad || errs.length ? 1 : 0);
})();
