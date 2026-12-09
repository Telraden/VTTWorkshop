// Переводы описаний D&D 5.5e и PF2e (tr-view.js): файлы lib/tr/<файл>.ru.json подкладываются через page.route,
// проверяются русский текст, кнопка «Оригинал» (aria-pressed, память в localStorage), поиск по русскому в компендиуме
// и подборе заклинаний, подсказка состояния, перевод не попадает в данные персонажа; настоящие файлы проекта — перевод и «Оригинал».
// Запуск (нужен сервер на 8765): node tools/tests/trv1.js
/* eslint-env browser */
/* global VTT, __S, api */ // код внутри page.evaluate выполняется в окне приложения
const { chromium } = require('playwright');
const TR = {
  dnd2024: {
    index: ['spells', 'conditions', 'magic', 'features', 'species', 'classes'],
    features: { 'barbarian-rage': { name: 'Ярость', desc: 'Первобытная сила ТЕСТЯРОСТЬ.' } },
    species: {
      elf: { name: 'Эльф' },
      'elf/fey-ancestry': { name: 'Родство с феями', desc: 'Преимущество против очарования ТЕСТФЕИ.' },
      'elf/elven-lineage-drow': { name: 'Эльфийское происхождение: дроу' },
      'elf/elven-lineage-drow/lineage-spell-darkness': { name: 'Тьма', desc: 'Вы знаете заклинание ТЕСТТЬМА.' },
    },
    classes: {
      'barbarian/path-of-the-berserker': { name: 'Путь берсерка', summary: 'Ярость в неистовство', desc: 'Берсерки ТЕСТПУТЬ.' },
      'barbarian/path-of-the-berserker/frenzy': { name: 'Бешенство', desc: 'Дополнительный урон ТЕСТБЕШЕНСТВО.' },
    },
    spells: {
      fireball: { name: 'Огненный шар', desc: 'Яркий луч ТЕСТПЕРЕВОД вспыхивает огнем.', higher: 'Урон растет ТЕСТВЫШЕ.' },
      'magic-missile': { name: 'Волшебная стрела', desc: 'Три светящихся дротика ТЕСТСТРЕЛА.' },
    },
    conditions: { blinded: { name: 'Ослеплен', desc: 'Ничего не видно ТЕСТСЛЕПОТА.' } },
    magic: { 'adamantine-armor': { name: 'Адамантиновый доспех', desc: 'Доспех из адаманта ТЕСТАДАМАНТ.' } },
  },
  pf2e: {
    index: ['spells', 'heritages', 'classes'],
    // особенности классов PF2e (без id): ключ «класс/номер особенности»
    classes: { 'oracle/0': { name: 'Заклинания оракула', desc: 'Божественная магия ТЕСТОСОБ.' } },
    spells: { fireball: { name: 'Огненный шар', desc: 'Взрыв пламени ТЕСТПФ.' } },
    heritages: { 'hold-scarred-orc': { name: 'Орк со шрамами', desc: 'Шрамы и татуировки ТЕСТНАСЛЕДИЕ.' } },
  },
};
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const page = async (withTr, keep) => {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
    p.on('dialog', d => d.accept());
    // withTr — подставные файлы с метками ТЕСТ… (page.route); без него — настоящие файлы lib/tr проекта
    if (withTr)
      await p.route(/\/systems\/(dnd2024|pf2e)\/lib\/tr\/([a-z]+)(\.ru)?\.json$/, (r, req) => {
        const m = req.url().match(/\/systems\/(dnd2024|pf2e)\/lib\/tr\/([a-z]+)(\.ru)?\.json$/),
          T = TR[m[1]],
          body = m[2] === 'index' ? T.index : T[m[2]];
        return body ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) }) : r.fulfill({ status: 404 });
      });
    await p.goto('http://localhost:8765/index.html');
    if (!keep) await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    return p;
  };
  const newChar = async (p, sys) => {
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(700);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(2200);
    return p.evaluate(async sys => {
      const S = await VTT.Sys.get(sys);
      await (sys === 'pf2e' ? VTT.PF2 : VTT.DND).lib(S);
      window.__S = S;
      return true;
    }, sys);
  };
  const closeMdl = p => p.evaluate(() => document.querySelectorAll('#mdl').forEach(m => m.remove()));

  // ---- 1. настоящие файлы перевода проекта (lib/tr): перевод показывается, «Оригинал» — английский текст
  {
    const p = await page(false);
    await newChar(p, 'dnd2024');
    const r = await p.evaluate(() => {
      const f = __S.lib.spells.find(s => s.id === 'fireball');
      return { ru: f.ruDesc || '', rn: f.ruName || '', js: JSON.stringify(f) };
    });
    ok(
      'настоящие файлы: Fireball — русские имя и описание, в JSON записи их нет',
      r.rn === 'Огненный шар' && /яркая полоса/.test(r.ru) && !/яркая/.test(r.js),
      r.rn
    );
    await p.evaluate(() => VTT.Rules.compendium('Fireball'));
    await p.waitForTimeout(900);
    await p.evaluate(() => {
      const b = [...document.querySelectorAll('[data-cpe]')].find(x => x.dataset.cpe === 'dnd/fireball');
      if (b) b.click();
    });
    await p.waitForTimeout(500);
    const cp = async () =>
      p.evaluate(() => {
        const r = document.querySelector('.cp-r'),
          ru = r && r.querySelector('.tr-ru'),
          en = r && r.querySelector('.tr-en');
        return {
          btn: !!(r && r.querySelector('.tr-btn')),
          ru: !!ru && ru.offsetParent !== null && /яркая полоса/.test(ru.textContent),
          en: !!en && en.offsetParent !== null && /bright streak/i.test(en.textContent),
        };
      });
    let c = await cp();
    ok('настоящие файлы: в компендиуме перевод и кнопка «Оригинал»', c.btn && c.ru && !c.en, JSON.stringify(c));
    await p.click('.cp-r .tr-btn');
    await p.waitForTimeout(200);
    c = await cp();
    ok('настоящие файлы: «Оригинал» показывает английский текст', !c.ru && c.en, JSON.stringify(c));
    await p.evaluate(() => localStorage.removeItem('vtt:trOrig'));
    await p.context().close();
  }

  // ---- 2. с файлами перевода
  const p = await page(true);
  await newChar(p, 'dnd2024');
  const lr = await p.evaluate(() => {
    const f = __S.lib.spells.find(s => s.id === 'fireball');
    return { ru: f.ruDesc, rn: f.ruName, rh: f.ruHigher, js: JSON.stringify(f), cl: JSON.stringify({ ...f }) };
  });
  ok('D&D: перевод загружен (ruName, ruDesc, ruHigher)', lr.rn === 'Огненный шар' && /ТЕСТПЕРЕВОД/.test(lr.ru) && /ТЕСТВЫШЕ/.test(lr.rh));
  ok('D&D: перевод не копируется с записью (JSON, {...x})', !/ТЕСТ/.test(lr.js) && !/ТЕСТ/.test(lr.cl));

  // подбор заклинаний: поиск по русскому описанию, перевод и кнопка
  await p.evaluate(() => {
    const d = VTT.state.char.data;
    d.hist = [{ cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }];
    VTT.SpellBrowse5.open({ S: __S, c: VTT.state.char, kind: 'dnd' });
  });
  await p.waitForTimeout(900);
  await p.selectOption('.sb-av', '');
  await p.fill('.sb-q', 'тестперевод');
  await p.waitForTimeout(500);
  const sb = await p.evaluate(() => [...document.querySelectorAll('.sb-row')].map(r => r.textContent));
  ok('подбор D&D: поиск по русскому описанию находит Fireball', sb.length === 1 && /Fireball/.test(sb[0]), String(sb.length));
  await p.click('.sb-row .sb-ds summary');
  await p.waitForTimeout(200);
  const vis = () =>
    p.evaluate(() => {
      const box = document.querySelector('.sb-row .tr-box'),
        v = s => {
          const e = box && box.querySelector(s);
          return !!(e && e.offsetParent !== null);
        },
        b = box && box.querySelector('.tr-btn');
      return {
        ru: v('.tr-ru'),
        en: v('.tr-en'),
        pr: b && b.getAttribute('aria-pressed'),
        orig: document.documentElement.classList.contains('tr-orig'),
      };
    });
  let v = await vis();
  ok('подбор D&D: виден перевод, английский скрыт, aria-pressed=false', v.ru && !v.en && v.pr === 'false', JSON.stringify(v));
  const hi = await p.evaluate(() => document.querySelector('.sb-row .sb-ds').textContent);
  ok('подбор D&D: «На больших кругах» тоже переведено', /ТЕСТВЫШЕ/.test(hi));
  await p.click('.sb-row .tr-btn');
  await p.waitForTimeout(200);
  v = await vis();
  ok(
    'кнопка «Оригинал»: английский виден, перевод скрыт, aria-pressed=true',
    !v.ru && v.en && v.pr === 'true' && v.orig,
    JSON.stringify(v)
  );
  ok('кнопка «Оригинал»: окно не закрылось, раскрытие осталось', await p.evaluate(() => !!document.querySelector('.sb-row .sb-ds[open]')));
  ok('выбор помнится в localStorage', (await p.evaluate(() => localStorage.getItem('vtt:trOrig'))) === '1');
  await p.fill('.sb-q', 'волшебная стрела');
  await p.waitForTimeout(500);
  ok(
    'подбор D&D: поиск по русскому имени',
    /Magic Missile/.test(await p.evaluate(() => (document.querySelector('.sb-row') || {}).textContent || ''))
  );
  await closeMdl(p);

  // компендиум: поиск по русскому, карточка, переключатель
  await p.evaluate(() => VTT.Rules.compendium('тестадамант'));
  await p.waitForTimeout(900);
  const cl = await p.evaluate(() => [...document.querySelectorAll('[data-cpe]')].map(x => x.dataset.cpe));
  ok('компендиум D&D: поиск по русскому описанию магического предмета', cl.includes('dnd/adamantine-armor'), cl.join(','));
  await p.evaluate(() => [...document.querySelectorAll('[data-cpe]')].find(x => x.dataset.cpe === 'dnd/adamantine-armor').click());
  await p.waitForTimeout(500);
  const cv = async () =>
    p.evaluate(() => {
      const r = document.querySelector('.cp-r'),
        ru = r.querySelector('.tr-ru'),
        en = r.querySelector('.tr-en');
      return { ru: !!ru && ru.offsetParent !== null, en: !!en && en.offsetParent !== null, txt: r.textContent };
    });
  let c = await cv();
  ok('компендиум: состояние кнопки сохранилось (оригинал)', !c.ru && c.en && /reinforced with adamantine/.test(c.txt));
  await p.click('.cp-r .tr-btn');
  await p.waitForTimeout(200);
  c = await cv();
  ok('компендиум: по кнопке — перевод', c.ru && !c.en && /ТЕСТАДАМАНТ/.test(c.txt));
  ok('выбор «Перевод» помнится', (await p.evaluate(() => localStorage.getItem('vtt:trOrig'))) === null);
  await closeMdl(p);
  await p.evaluate(() => VTT.Rules.compendium('Ослеплен'));
  await p.waitForTimeout(900);
  ok(
    'компендиум: состояние находится по русскому имени из перевода',
    (await p.evaluate(() => [...document.querySelectorAll('[data-cpe]')].map(x => x.dataset.cpe))).includes('dnd/blinded')
  );
  await closeMdl(p);
  // подсказка состояния (значок на листе и столе)
  const ch = await p.evaluate(() => VTT.Conds.chips('dnd2024', { conds: [{ id: 'blinded', n: 0 }] }));
  ok('состояние: подсказка значка — текст книги из перевода', /ТЕСТСЛЕПОТА/.test(ch));
  // лист: заклинание с переводом
  await p.evaluate(async () => {
    VTT.state.char.data.spells = ['fireball'];
  });
  ok('данные персонажа без перевода', !/ТЕСТ/.test(await p.evaluate(() => JSON.stringify(VTT.state.char.data))));

  // ---- D&D: особенности классов, черты вида, подклассы (вложенные ключи «вид/черта», «класс/подкласс/особенность»)
  const nest = await p.evaluate(() => {
    const L = __S.lib,
      el = L.species.find(x => x.id === 'elf'),
      dr = el.subs.find(x => x.id === 'elven-lineage-drow'),
      bb = L.classes.find(x => x.id === 'barbarian').subs.find(x => x.id === 'path-of-the-berserker');
    return {
      ft: L.features['barbarian-rage'].ruDesc,
      sp: el.ruName,
      tr: (el.traits.find(t => t.id === 'fey-ancestry') || {}).ruDesc,
      sub: dr.ruName,
      st: (dr.traits.find(t => t.id === 'lineage-spell-darkness') || {}).ruDesc,
      cs: bb.ruName + '|' + bb.ruSummary,
      cf: (bb.features.find(f => f.name === 'Frenzy') || {}).ruDesc,
      js: JSON.stringify([L.features['barbarian-rage'], el, bb]),
    };
  });
  ok(
    'D&D: перевод особенностей, черт вида, подвида и подкласса загружен по ключам-путям',
    /ТЕСТЯРОСТЬ/.test(nest.ft) &&
      nest.sp === 'Эльф' &&
      /ТЕСТФЕИ/.test(nest.tr) &&
      /дроу/.test(nest.sub) &&
      /ТЕСТТЬМА/.test(nest.st) &&
      nest.cs === 'Путь берсерка|Ярость в неистовство' &&
      /ТЕСТБЕШЕНСТВО/.test(nest.cf),
    JSON.stringify(nest).slice(0, 200)
  );
  ok('D&D: перевод особенностей и черт не попадает в JSON записей', !/ТЕСТ/.test(nest.js));
  // мастер: вид и класс
  await p.evaluate(() => {
    const d = VTT.state.char.data;
    d.hist = [{ cls: 'barbarian' }, { cls: 'barbarian' }, { cls: 'barbarian' }];
    d.subs = { barbarian: 'path-of-the-berserker' };
    d.species = 'elf';
    d.sub = 'elven-lineage-drow';
    d.spells = [];
  });
  await p.evaluate(async () => {
    await api.charSave(VTT.state.char);
    await VTT.render();
  });
  await p.waitForTimeout(800);
  const wz = async () =>
    p.evaluate(() => {
      const r = document.querySelector('.wz-or');
      if (!r) return { none: true };
      const vis = re =>
        [...r.querySelectorAll('.tr-box')].some(b => re.test(b.textContent) && b.querySelector('.tr-ru').offsetParent !== null);
      return {
        txt: r.textContent,
        ru: vis(/ТЕСТЯРОСТЬ|ТЕСТФЕИ/),
        en: [...r.querySelectorAll('.tr-en')].some(e => e.offsetParent !== null),
        btn: !!r.querySelector('.tr-btn'),
      };
    });
  if (await p.$('[data-wotab="class"]')) await p.click('[data-wotab="class"]');
  await p.waitForTimeout(400);
  let w = await wz();
  ok(
    'мастер D&D: особенность 1 уровня — перевод и кнопка «Оригинал»',
    w.ru && w.btn && !w.en && /ТЕСТЯРОСТЬ/.test(w.txt),
    JSON.stringify({ ...w, txt: (w.txt || '').slice(0, 80) })
  );
  await p.click('[data-wotab="sp"]');
  await p.waitForTimeout(400);
  w = await wz();
  ok(
    'мастер D&D: черты вида — русское имя и перевод',
    w.ru && /Родство с феями/.test(w.txt) && /ТЕСТФЕИ/.test(w.txt),
    (w.txt || '').slice(0, 120)
  );
  ok('мастер D&D: подвид — русское имя', /Эльфийское происхождение: дроу/.test(w.txt));
  await p.click('.wz-or .tr-btn');
  await p.waitForTimeout(200);
  w = await wz();
  ok('мастер D&D: «Оригинал» — английский текст черты', !w.ru && w.en && /Fey Ancestry|Charmed/.test(w.txt));
  await p.click('.wz-or .tr-btn');
  await p.waitForTimeout(200);
  // лист: особенности и черты
  const F = await p.evaluate(() => VTT.DND.features(__S, VTT.state.char.data));
  const fx = n => F.find(f => f.name === n) || {};
  ok(
    'лист D&D: особенности класса, подкласса и черты вида с переводом',
    /ТЕСТЯРОСТЬ/.test(fx('Rage').ruDesc) &&
      /ТЕСТБЕШЕНСТВО/.test(fx('Frenzy').ruDesc) &&
      /ТЕСТФЕИ/.test(fx('Fey Ancestry').ruDesc) &&
      /ТЕСТТЬМА/.test(fx('Darkness').ruDesc) &&
      /Родство с феями \(Fey Ancestry\)/.test(fx('Fey Ancestry').ru),
    JSON.stringify(F.map(f => f.name + ':' + !!f.ruDesc)).slice(0, 300)
  );
  ok('лист D&D: подпись подкласса по-русски', /Путь берсерка/.test(fx('Frenzy').src || ''), fx('Frenzy').src);
  await p.evaluate(() => delete VTT.state.char.wiz);
  await p.click('#topAct [data-tab="sheet"]');
  await p.waitForTimeout(900);
  // особенности — на странице «Бой» листа по умолчанию
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('.stabs [data-ptab]')].find(x => /Бой/.test(x.textContent));
    if (b) b.click();
  });
  await p.waitForTimeout(500);
  const sh = await p.evaluate(() => {
    const d = [...document.querySelectorAll('details.d-ft')].find(x => /Ярость/.test(x.textContent));
    if (!d) return { none: true };
    d.open = true;
    const box = d.querySelector('.tr-box');
    return {
      box: !!box,
      btn: !!(box && box.querySelector('.tr-btn')),
      ru: /ТЕСТЯРОСТЬ/.test(d.textContent),
      en: /primal power/.test(d.textContent),
    };
  });
  ok('лист D&D: блок «Ярость» — перевод и оригинал с кнопкой', sh.box && sh.btn && sh.ru && sh.en, JSON.stringify(sh));
  ok('данные персонажа без перевода особенностей', !/ТЕСТ/.test(await p.evaluate(() => JSON.stringify(VTT.state.char.data))));

  // память после перезапуска
  await p.click('body');
  await p.evaluate(() => localStorage.setItem('vtt:trOrig', '1'));
  await p.reload();
  await p.waitForTimeout(1200);
  ok('после перезапуска: класс tr-orig у страницы', await p.evaluate(() => document.documentElement.classList.contains('tr-orig')));
  await p.evaluate(() => localStorage.removeItem('vtt:trOrig'));

  // ---- PF2e
  await newChar(p, 'pf2e');
  const of = await p.evaluate(() => {
    const c = __S.lib.classes.find(x => x.id === 'oracle');
    return { d: c.features[0].ruDesc || '', n: c.features[0].ruName || '', o: c.features[1].ruDesc || '', js: JSON.stringify(c) };
  });
  ok(
    'PF2e: перевод особенности класса по ключу «класс/номер»',
    /ТЕСТОСОБ/.test(of.d) && of.n === 'Заклинания оракула' && !of.o && !/ТЕСТ/.test(of.js)
  );
  await p.evaluate(() => VTT.SpellBrowse5.open({ S: __S, c: VTT.state.char, kind: 'pf2' }));
  await p.waitForTimeout(900);
  await p.fill('.sb-q', 'огненный');
  await p.waitForTimeout(500);
  const pr = await p.evaluate(() => [...document.querySelectorAll('.sb-row')].map(r => r.textContent));
  ok(
    'подбор PF2e: поиск по русскому имени, русское имя подписью',
    pr.length === 1 && /Fireball/.test(pr[0]) && /Огненный шар/.test(pr[0]),
    pr.join(' | ').slice(0, 120)
  );
  await closeMdl(p);
  await p.evaluate(() => VTT.Rules.compendium('тестнаследие'));
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    const b = [...document.querySelectorAll('[data-cpe]')].find(x => x.dataset.cpe === 'pf2/hold-scarred-orc');
    if (b) b.click();
  });
  await p.waitForTimeout(500);
  const ph = await p.evaluate(() => {
    const r = document.querySelector('.cp-r');
    return { txt: r ? r.textContent : '', btn: !!(r && r.querySelector('.tr-btn')) };
  });
  ok('компендиум PF2e: наследие — перевод книги и кнопка «Оригинал»', ph.btn && /ТЕСТНАСЛЕДИЕ/.test(ph.txt), ph.txt.slice(0, 80));
  await closeMdl(p);

  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
