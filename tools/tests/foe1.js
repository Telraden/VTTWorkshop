// Конструктор врагов GURPS и АвПП: все шаблоны, силы и расы без пропусков в библиотеке, «Создать врага», «Заготовка статиста»,
// враг на столе: атака, защиты, школа урона АвПП (слабость нежити к Свету).
// Запуск (нужен сервер на 8765): node tools/tests/foe1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('#goHome').catch(() => {});
  await p.waitForTimeout(500);
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-foe]'));
  await p.waitForSelector('[data-fm="tpl"]');
  const set = async (k, v) => {
    await p.selectOption(`[data-fm="${k}"]`, v);
    await p.waitForTimeout(120);
    await p.waitForSelector(`[data-fm="${k}"]`);
  };
  const tpls = await p.$$eval('[data-fm="tpl"] option', o => o.map(x => x.value));
  ok('шаблонов 23', tpls.length === 23, tpls.length);
  // все шаблоны в обеих системах: нет «Нет в библиотеке», есть ЕЖ и хотя бы одна атака у бойцов и зверей
  const bad = [];
  for (const sys of ['gurps4', 'avpp']) {
    await set('sys', sys);
    for (const t of tpls) {
      await set('tpl', t);
      const r = await p.evaluate(() => {
        const s = document.querySelector('.fm-st');
        return {
          miss: (s.querySelector('.bad') || {}).textContent || '',
          a: s.querySelector('.fm-a').textContent,
          w: s.querySelectorAll('.fm-w li').length,
        };
      });
      if (r.miss || !/ЕЖ \d+/.test(r.a) || (t !== 'ghost' && t !== 'mage' && !r.w))
        bad.push(`${sys}/${t}: ${r.miss || r.a.slice(0, 60)} w${r.w}`);
    }
  }
  ok('все шаблоны собираются без пропусков', !bad.length, bad.join(' | '));
  // силы
  await set('sys', 'gurps4');
  await set('tpl', 'sword');
  const hp = [];
  for (const pw of ['weak', 'norm', 'vet', 'elite', 'boss']) {
    await set('pow', pw);
    hp.push(await p.$eval('.fm-st .fm-a', x => Number((/ЕЖ (\d+)/.exec(x.textContent) || [])[1])));
  }
  ok('сила растет от слабого к главарю', hp.every((v, i) => !i || v >= hp[i - 1]) && hp[4] > hp[0], hp.join(','));
  await set('pow', 'norm');
  // расы АвПП
  await set('sys', 'avpp');
  const races = await p.$$eval('[data-fm="race"] option', o => o.map(x => x.value).filter(v => v && v !== 'custom'));
  const rb = [];
  for (const r of races) {
    await set('race', r);
    const m = await p.$eval('.fm-st', s => (s.querySelector('.bad') || {}).textContent || '');
    if (m) rb.push(r + ': ' + m);
  }
  ok('расы АвПП: ' + races.length, races.length >= 8 && !rb.length, rb.join(' | '));
  // своя раса
  await set('race', 'custom');
  await p.fill('[data-fmc="name"]', 'Кобольд');
  await p.dispatchEvent('[data-fmc="name"]', 'change');
  await p.waitForTimeout(150);
  await p.fill('[data-fmc="st"]', '-2');
  await p.dispatchEvent('[data-fmc="st"]', 'change');
  await p.waitForTimeout(150);
  await p.fill('[data-fmc="traits"]', 'Night Vision, Нет такой черты');
  await p.dispatchEvent('[data-fmc="traits"]', 'change');
  await p.waitForTimeout(200);
  const cr = await p.$eval('.fm-st', s => s.textContent);
  ok('своя раса: имя, черта, пропуск названы', /Кобольд/.test(cr) && /Нет в библиотеке: Нет такой черты/.test(cr), cr.slice(0, 160));
  // нежить АвПП: создать врага и заготовку
  await set('race', '');
  await set('tpl', 'skeleton');
  await p.fill('[data-fm="name"]', 'Скелет-проверка');
  await p.dispatchEvent('[data-fm="name"]', 'change');
  await p.waitForTimeout(200);
  await p.click('[data-fmgo="char"]');
  await p.waitForTimeout(500);
  const toast1 = await p.textContent('#toast').catch(() => '');
  await p.click('[data-fmgo="mook"]');
  await p.waitForTimeout(500);
  const toast2 = await p.textContent('#toast').catch(() => '');
  const saved = await p.evaluate(async () => {
    const l = await api.charList(),
      e = l.find(x => x.name === 'Скелет-проверка');
    const c = e && (await api.charLoad(e.id));
    const M = await VTT.TableStore.mooksGet(await VTT.TableStore.curCamp());
    return {
      c: c && { sys: c.system, tags: c.tags, npc: c.npc, n: (c.data.skills || []).length },
      m: M.find(x => x.name === 'Скелет-проверка'),
    };
  });
  ok(
    '«Создать врага»: персонаж АвПП с метками',
    saved.c && saved.c.sys === 'avpp' && saved.c.npc && saved.c.tags.includes('нежить') && saved.c.n > 0,
    toast1 + ' ' + JSON.stringify(saved.c)
  );
  ok(
    '«Заготовка статиста»: хиты и защиты',
    saved.m && saved.m.tok.hp.max > 0 && saved.m.tok.def > 0,
    toast2 + ' ' + JSON.stringify(saved.m && saved.m.tok)
  );
  await p.click('[data-fmgo="mook"]');
  await p.waitForTimeout(400);
  const n2 = await p.evaluate(
    async () => (await VTT.TableStore.mooksGet(await VTT.TableStore.curCamp())).filter(x => x.name === 'Скелет-проверка').length
  );
  ok('повторная заготовка обновляет, а не дублирует', n2 === 1, n2);
  // атакующий: паладин АвПП
  await set('tpl', 'sword');
  await set('pow', 'elite');
  await p.fill('[data-fm="name"]', 'Паладин-проверка');
  await p.dispatchEvent('[data-fm="name"]', 'change');
  await p.waitForTimeout(200);
  await p.click('[data-fmgo="char"]');
  await p.waitForTimeout(500);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  // стол
  await p.click('#goHome').catch(() => {});
  await p.waitForTimeout(300);
  await p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]'));
  await p.waitForTimeout(1000);
  await p.click('[data-tui="left"]').catch(() => {});
  await p.waitForTimeout(300);
  const addOk = [];
  for (const n of ['Паладин-проверка', 'Скелет-проверка'])
    addOk.push(
      await p.click(`[data-taddc] >> text=${n}`, { timeout: 3000 }).then(
        () => true,
        () => false
      )
    );
  const mookBtn = await p.$$eval('[data-taddm], [data-tmook]', x => x.map(y => y.textContent.trim())).catch(() => []);
  ok(
    'враг и заготовка видны в «Добавить на сцену»',
    addOk.every(Boolean) && mookBtn.some(t => /Скелет-проверка/.test(t)),
    JSON.stringify(addOk) + ' ' + mookBtn.join('|').slice(0, 200)
  );
  await p.click('[data-tui="left"]').catch(() => {});
  // позиции рядом, у паладина выбрать цель
  await p.evaluate(() => {
    const { sc } = Table._dbg(),
      g = sc.grid.size,
      T = sc.tokens;
    const a = T.find(t => t.name === 'Паладин-проверка'),
      s = T.find(t => t.name === 'Скелет-проверка');
    a.x = g * 4;
    a.y = g * 4;
    s.x = g * 5;
    s.y = g * 4;
    s.tags = ['нежить'];
    Table.render && Table.render();
  });
  await p.waitForTimeout(300);
  const pt = await p.evaluate(() => {
    const { view, sc } = Table._dbg(),
      a = sc.tokens.find(t => t.name === 'Паладин-проверка'),
      r = document.querySelector('.tb-cv').getBoundingClientRect();
    return [r.x + view.x + (a.x + sc.grid.size / 2) * view.s, r.y + view.y + (a.y + sc.grid.size / 2) * view.s];
  });
  await p.mouse.click(pt[0], pt[1]);
  await p.waitForTimeout(900);
  // щелчок только выбирает токен (0.047a): мини-лист с целью и атаками — кнопкой «Мини-лист» справа
  if ((await p.$('[data-tmini]')) && !(await p.$('.mns'))) (await p.click('[data-tmini]').catch(() => {}), await p.waitForTimeout(500));
  if (!(await p.$('[data-ttgt]'))) {
    await p.mouse.click(pt[0], pt[1]);
    await p.waitForTimeout(800);
  }
  const hasSchool = !!(await p.$('[data-ttschool]'));
  ok('у атакующего АвПП есть выбор школы урона', hasSchool);
  await p.selectOption('[data-ttgt]', { label: 'Скелет-проверка' }).catch(e => errs.push('tgt ' + e.message.split('\n')[0]));
  await p.waitForTimeout(300);
  const atks = await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim()));
  ok('у врага-персонажа есть атаки', atks.length > 0, atks.join(' | '));
  // без школы — физический урон, без пометок; со Светом — слабость ×2
  const log = async () => p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ')).catch(() => '');
  let phys = '',
    holy = '';
  for (let k = 0; k < 12 && !/травма/.test(phys); k++) {
    await p.click('[data-tatk="0"]').catch(() => {});
    await p.waitForTimeout(250);
    phys = await log();
  }
  ok('физическая атака без пометок школы', /травма/.test(phys) && !/школ/.test(phys), phys.slice(0, 300));
  if (hasSchool) {
    // школа урона — в свернутой строке «Обманная, быстрый удар…» (решение автора 26.12.2026)
    await p.evaluate(() => {
      const d = document.querySelector('[data-ttschool]').closest('details');
      if (d && !d.open) d.querySelector('summary').click();
    });
    await p.waitForTimeout(200);
    await p.selectOption('[data-ttschool]', 'holy');
    await p.waitForTimeout(300);
    for (let k = 0; k < 12 && !/травма/.test(holy); k++) {
      await p.click('[data-tatk="0"]').catch(() => {});
      await p.waitForTimeout(250);
      holy = await log();
    }
    ok('Свет по нежити: слабость ×2 в расчете', /слабость к школе «Свет» ×2/.test(holy), holy.slice(0, 400));
    const keep = await p.evaluate(() => Table._dbg().sc.tokens.find(t => t.name === 'Паладин-проверка').tschool);
    ok('выбор школы запоминается у токена', keep === 'holy', keep);
  }
  // модуль напрямую: сопротивление школе и неуязвимость
  const direct = await p.evaluate(async () => {
    const { AvSchools } = await import('./avpp-schools.js');
    const ch = { system: 'avpp', data: { traits: [{ ru: 'Сопротивление школе (Огонь)', levels: 3 }, { ru: 'Уязвимость (Свет ×2)' }] } };
    return {
      fire: AvSchools.targetVs({}, ch, 'fire'),
      holy: AvSchools.targetVs({}, ch, 'holy'),
      elem: AvSchools.targetVs({ tags: ['огненный элементаль'] }, null, 'fire'),
      text: AvSchools.schoolOfText('Школа урона: Лед'),
      poison: AvSchools.targetVs({}, { data: { traits: [{ ru: 'Устойчивость к ядам (+3)' }] } }, 'nature').res,
      nat: AvSchools.targetVs({}, { data: { traits: [{ ru: 'Устойчивость к Природе и ядам (+3)' }] } }, 'nature').res,
    };
  });
  ok(
    'сопротивление 3 огню, Свет ×2, элементаль неуязвим к огню, «Лед» → frost, яды — не школа',
    direct.fire.res === 3 &&
      direct.holy.x === 2 &&
      direct.elem.immune &&
      direct.text === 'frost' &&
      direct.poison === 0 &&
      direct.nat === 1,
    JSON.stringify(direct)
  );
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
