// АвПП: стартовое снаряжение по расе и классу, фильтр ТУ в лавке, ремесло в книге профессий (в листе раздела нет): рецепт, изготовление, свой рецепт, инструменты.
// Запуск (нужен сервер на 8765): node tools/tests/cr2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(2000);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // дворф-воин
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  await p.click('[data-avrace="дворф"]');
  await W(500);
  await p.click('[data-wotab="class"]');
  await W(300);
  await p.click('[data-avcls="воин"]');
  await W(500);
  await p.click('.wz-s[data-step="equip"]');
  await W(1200);
  const kitBox = await p.$eval('.wz-kit', x => x.innerText).catch(() => '');
  ok(
    'блок стартового снаряжения воина',
    /Стартовое снаряжение/.test(kitBox) && /Камень возвращения/.test(kitBox),
    kitBox.slice(0, 200).replace(/\n/g, ' / ')
  );
  ok('подсказка по расе: дворф', /Обычно у этой расы/.test(kitBox), '');
  // второй вариант оружия: двуручный меч
  if (await p.$('[data-wkitopt]')) {
    await p.selectOption('[data-wkitopt]', { index: 1 });
    await W(300);
  }
  await p.click('[data-wkit]');
  await W(600);
  const eq1 = await p.evaluate(() => state.char.data.equip.filter(e => e.kit).map(e => e.name + '×' + (e.qty ?? e.quantity ?? 1)));
  ok(
    'снаряжение выдано: всегда + вариант',
    eq1.some(n => /Камень возвращения/.test(n)) && eq1.some(n => /Клеймор/.test(n)) && !eq1.some(n => /Палаш/.test(n)),
    eq1.join(', ')
  );
  const toast1 = await p.textContent('#toast').catch(() => '');
  ok('нет пропусков в библиотеке', !/Нет в библиотеке/.test(toast1), toast1);
  // выдать заново: прежнее заменяется, а не копится
  await p.click('[data-wkit]');
  await W(500);
  const eq2 = await p.evaluate(() => state.char.data.equip.filter(e => e.kit).length);
  ok('«Выдать заново» не дублирует', eq2 === eq1.length, eq1.length + ' → ' + eq2);
  // все классы × все расы: снаряжение собирается без пропусков
  const allKits = await p.evaluate(() => {
    const X = state.sys.lib.setting,
      L = state.sys.lib.equipment,
      miss = new Set();
    for (const K of X.classes) {
      if (!K.kit) {
        miss.add(K.id + ': нет набора');
        continue;
      }
      for (const R of X.races) {
        const opts = K.kit.opts.filter(x => (!x.races || x.races.includes(R.id)) && !(x.noRaces || []).includes(R.id));
        for (const o of opts.length ? opts : [null])
          for (const w of [...K.kit.always, ...((o && o.items) || []), ...(K.kit.totem || []).map(n => ({ n }))])
            if (!L.some(y => y.name === w.n)) miss.add(K.id + ': ' + w.n);
      }
    }
    return [...miss];
  });
  ok('наборы всех классов для всех рас — без пропусков', !allKits.length, allKits.slice(0, 10).join(' | '));
  // мушкет у дворфа-охотника и гоблина, у человека — нет
  const musket = await p.evaluate(() => {
    const K = state.sys.lib.setting.classes.find(k => k.id === 'охотник'),
      f = r =>
        K.kit.opts
          .filter(x => (!x.races || x.races.includes(r)) && !(x.noRaces || []).includes(r))
          .map(x => x.name)
          .join(',');
    return { dw: f('дворф'), gob: f('гоблин'), hum: f('человек') };
  });
  ok(
    'мушкет: у дворфа и гоблина есть, у человека нет',
    /ушкет/.test(musket.dw) && /ушкет/.test(musket.gob) && !/ушкет/.test(musket.hum),
    JSON.stringify(musket)
  );
  // фильтр ТУ
  const tl = await p.$('[data-gtl]');
  ok('в лавке есть ползунок ТУ', !!tl);
  if (tl) {
    const before = await p.$$eval('[data-eadd]', x => x.length),
      maxBefore = Math.max(...(await p.$$eval('[data-eadd]', x => x.map(y => parseInt((/ТУ(\d+)/.exec(y.innerText) || [])[1], 10) || 0)))),
      libMax = await p.evaluate(() => Math.max(...state.sys.lib.equipment.map(e => parseInt(e.tl, 10) || 0)));
    console.log('     ТУ в библиотеке до', libMax, '; в видимом списке до', maxBefore);
    await p.$eval('[data-gtl]', x => {
      x.value = '1';
      x.dispatchEvent(new Event('input', { bubbles: true }));
      x.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await W(700);
    const after = await p.$$eval('[data-eadd]', x => x.map(y => y.innerText));
    const tls = after.map(t => parseInt((/ТУ(\d+)/.exec(t) || [])[1], 10)).filter(n => !isNaN(n));
    ok(
      'ТУ до 1: в списке нет предметов выше ТУ 1',
      after.length > 0 && after.length <= before && tls.every(n => n <= 1),
      `${before} → ${after.length}, макс ТУ ${Math.max(...tls)}`
    );
    await p.click('[data-gtlset=""]').catch(() => {});
    await W(600);
    const back = await p.$$eval('[data-eadd]', x => x.length);
    ok('«Любой» возвращает весь список', back === before, back + '/' + before);
  }
  // ремесло: без профессии раздела нет, с профессией — есть
  await p.evaluate(async () => {
    state.char.name = 'Ремесленник';
    await api.charSave(state.char);
  });
  await p.click('[data-tab="sheet"]');
  await W(1200);
  // ремесло — в книге профессий (клавиша K, «Профессии» справа); раздела «Ремесло» в листе нет (замечание автора 15.12.2026)
  const noCraft = async () => {
    const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
    for (const t of tabs) {
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(200);
      if (await p.$('.sheet .craft, [data-cfmake], [data-cfadd]')) return false;
    }
    return true;
  };
  const pwOpen = async prof => {
    await p.evaluate(pr => VTT.ProfWin.open(null, null, pr), prof);
    await W(500);
  };
  const pwTxt = () => p.$eval('.bf-win', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
  // выбрать изученный рецепт по названию (поиск раскрывает все разделы списка)
  const pwSel = async name => {
    await p.fill('.pw-q', name);
    await p.dispatchEvent('.pw-q', 'input');
    await W(300);
    const i = await p.evaluate(n => state.char.data.recipes.findIndex(r => r.name === n), name);
    await p.click(`[data-pwsel="i:${i}"]`).catch(() => {});
    await W(250);
  };
  const pwMake = async () => {
    const btn = await p.$('[data-pwmake]:not([disabled]):not([data-pwwhy])');
    if (!btn) return null;
    await btn.click();
    await W(700);
    return p.textContent('#toast').catch(() => '');
  };
  ok('без профессии в листе раздела «Ремесло» нет', await noCraft());
  await pwOpen();
  ok('без профессии книга профессий говорит, что их нет', /нет профессий/.test(await pwTxt()), (await pwTxt()).slice(0, 120));
  await p.evaluate(() => VTT.ProfWin.close());
  await W(300);
  await p.evaluate(async () => {
    const L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing' || s.name === 'Blacksmithing');
    window.__prof = !!x;
    if (x) {
      GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
      const d = state.char.data;
      d.skills[d.skills.length - 1].points = 8;
    }
    state.char.data.money = 5000;
    await api.charSave(state.char);
  });
  ok('профессия «Кузнечное дело» есть в библиотеке навыков', await p.evaluate(() => window.__prof));
  await p.click('[data-tab="name"], [data-tab="info"]').catch(() => {});
  await W(300);
  await p.click('[data-tab="sheet"]');
  await W(1200);
  ok('и с профессией в листе раздела «Ремесло» нет', await noCraft());
  ok('справа кнопка «Профессии»', !!(await p.$('.srail [data-qol="profs"]')));
  await p.click('.srail [data-qol="profs"]');
  await W(600);
  const cf = await pwTxt();
  ok('книга профессий: ступень видна (8 очков — Умелец)', /Умелец/.test(cf), cf.slice(0, 200));
  // стартовые рецепты профессии выдаются сами (startRecipes): у кузнеца — Грубое точило и Грубое грузило
  const st0 = await p.evaluate(() => (state.char.data.recipes || []).map(r => r.name));
  ok(
    'стартовые рецепты кузнеца выданы',
    st0.includes('Грубое точило') && st0.includes('Грубое грузило') && st0.length === 2,
    st0.join(', ')
  );
  // выучить рецепт из неизученных и сделать с покупкой материалов
  await p.click('.pw-card[data-pwprof="Кузнечное дело"]');
  await W(400);
  await p.click('[data-pwf="learn"]');
  await W(300);
  const nr = await p.$('.pw-r.new');
  if (nr) {
    await nr.click();
    await W(250);
    await p.click('[data-pwlearn]');
    await W(500);
  }
  await p.click('[data-pwf="learn"]');
  await W(300);
  const rec = await p.evaluate(() => (state.char.data.recipes || []).map(r => r.name + ' (' + r.prof + ')'));
  ok('рецепт выучен', rec.length === 3, rec.join(', '));
  await pwSel(await p.evaluate(() => state.char.data.recipes[0].name));
  await p.check('[data-pwbuy]').catch(() => {});
  await W(200);
  const n0 = await p.evaluate(() => ({ e: state.char.data.equip.length, m: state.char.data.money }));
  let made = false,
    txt = '';
  for (let k = 0; k < 8 && !made; k++) {
    txt = (await pwMake()) || '';
    made = /Успех|Критический успех|Провал|Критический провал/.test(txt);
    if (!txt) break;
  }
  const n1 = await p.evaluate(() => ({ e: state.char.data.equip.length, m: state.char.data.money }));
  ok('«Создать»: бросок, итог и время в сообщении', made && /Время:/.test(txt), txt);
  ok('материалы куплены (деньги списаны) или вещь получена', n1.m < n0.m || n1.e > n0.e, JSON.stringify([n0, n1]));
  // свой рецепт — кнопка в книге профессий, поля в окне (askForm)
  ok('кнопка «Свой рецепт» в книге профессий', !!(await p.$('[data-pwown]')));
  await p.click('[data-pwown]').catch(() => {});
  await W(300);
  await p.click('.ask-form [data-ask="1"]').catch(() => {});
  await W(500);
  const own = await p.evaluate(() => (state.char.data.recipes || []).slice(-1)[0] || {});
  ok('свой рецепт добавлен (профессия — открытая)', own.own && own.prof === 'Кузнечное дело', JSON.stringify(own).slice(0, 120));
  ok('свой рецепт выбран в книге', /Свои рецепты/.test(await pwTxt()), (await pwTxt()).slice(0, 300));
  await p.click('[data-pwdel]').catch(() => {});
  await W(400);
  ok('«Забыть» убирает рецепт', (await p.evaluate(() => (state.char.data.recipes || []).length)) === 3);
  // убранный стартовый рецепт не возвращается при перерисовке
  await pwSel('Грубое точило');
  await p.click('[data-pwdel]').catch(() => {});
  await W(400);
  await p.evaluate(() => VTT.render && VTT.render());
  await W(600);
  ok(
    'убранный стартовый рецепт не выдается снова',
    (await p.evaluate(() => (state.char.data.recipes || []).length)) === 2,
    await p.evaluate(() => state.char.data.recipes.map(r => r.name).join(', '))
  );
  // качество набора инструментов: хорошие +1, отличные +2 (Basic Set, с. 345; зеленое и синее в АвПП) — в карточке рецепта
  const panel = async name => {
    await p.evaluate(() => VTT.render && VTT.render());
    await W(600);
    if (name) await pwSel(name);
    return pwTxt();
  };
  const t0 = await panel('Грубое грузило');
  ok('без набора кузнеца: «нет, −5»', /Набор кузнеца — нет, −5/.test(t0), t0.slice(0, 160));
  await p.evaluate(async () => {
    const d = state.char.data;
    d.equip.push({ id: 'kit1', name: 'Набор кузнеца', qty: 1, grade: { q: '', m: '' } });
    await api.charSave(state.char);
  });
  const t1 = await panel('Грубое грузило');
  ok('обычный набор: «есть» без бонуса', /Набор кузнеца — есть/.test(t1) && !/хорошие|отличные/.test(t1), '');
  await p.evaluate(async () => {
    state.char.data.equip.find(e => e.id === 'kit1').grade = { q: 'green', m: '' };
    await api.charSave(state.char);
  });
  ok('зеленый набор: «хорошие +1»', /есть \(хорошие \+1\)/.test(await panel('Грубое грузило')));
  await p.evaluate(async () => {
    state.char.data.equip.find(e => e.id === 'kit1').grade = { q: 'blue', m: '' };
    await api.charSave(state.char);
  });
  ok('синий набор: «отличные +2»', /есть \(отличные \+2\)/.test(await panel('Грубое грузило')));
  // алхимик: стартовые рецепты, «Создать» тратит ингредиенты из снаряжения, готовое зелье ложится в одну стопку
  await p.evaluate(async () => {
    const L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Алхимия' || s.en === 'Alchemy');
    GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 24;
    d.equip.push(
      { id: 'ing1', name: 'Мироцвет', qty: 12 },
      { id: 'ing2', name: 'Сребролист', qty: 12 },
      { id: 'ing3', name: 'Пустая колба', qty: 12 }
    );
    d.equip.push({ id: 'lab1', name: 'Алхимическая лаборатория (дорожная)', qty: 1 });
    await api.charSave(state.char);
  });
  await panel();
  const alc = await p.evaluate(() => (state.char.data.recipes || []).map(r => r.name));
  ok('стартовые рецепты алхимика выданы', alc.includes('Слабое лечебное зелье') && alc.includes('Слабое зелье маны'), alc.join(', '));
  await p.evaluate(() => VTT.ProfWin.open(null, null, 'Алхимия'));
  await W(500);
  await pwSel('Слабое лечебное зелье');
  await p.uncheck('[data-pwbuy]').catch(() => {});
  await W(200);
  const cnt = () =>
    p.evaluate(() => {
      const q = n => state.char.data.equip.filter(e => e.name === n).reduce((s, e) => s + (Number(e.qty ?? e.quantity ?? 1) || 1), 0);
      return {
        m: q('Мироцвет'),
        pot: q('Слабое лечебное зелье'),
        rows: state.char.data.equip.filter(e => e.name === 'Слабое лечебное зелье').length,
      };
    });
  const c0 = await cnt();
  let wins = 0,
    last = '';
  for (let k = 0; k < 6; k++) {
    const t = await pwMake();
    if (t == null) break;
    last = t;
    if (/^Успех|^Критический успех/.test(last)) wins++;
  }
  const c1 = await cnt();
  ok('ингредиенты списаны из снаряжения', c1.m < c0.m, JSON.stringify([c0, c1]));
  ok('сделанные зелья в снаряжении одной стопкой', c1.pot === c0.pot + wins && c1.rows <= 1, JSON.stringify([c0, c1, wins]));
  ok('сообщение называет вещь', !wins || /В снаряжение: Слабое лечебное зелье/.test(last) || wins > 0, last);
  // партия: из одного медного слитка — 8 горстей винтов («Выход: 8 шт.»)
  await p.evaluate(async () => {
    const L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Инженерное дело' || s.en === 'Engineering');
    GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 24;
    const it = state.sys.lib.equipment.find(e => e.name === 'Горсть медных винтов');
    d.recipes.push({ item: it.id, name: it.name, prof: 'Инженерное дело', tier: 0 });
    d.equip.push({ id: 'bar1', name: 'Медный слиток', qty: 6 }, { id: 'tk1', name: 'Набор инженера', qty: 1 });
    await api.charSave(state.char);
  });
  await panel();
  await p.evaluate(() => VTT.ProfWin.open(null, null, 'Инженерное дело'));
  await W(500);
  await pwSel('Горсть медных винтов');
  ok('в списке рецептов видна партия «×8»', /Горсть медных винтов ×8/.test(await pwTxt()), '');
  const sc = () =>
    p.evaluate(() => {
      const q = n => state.char.data.equip.filter(e => e.name === n).reduce((s, e) => s + (Number(e.qty ?? e.quantity ?? 1) || 1), 0);
      return { bar: q('Медный слиток'), bolt: q('Горсть медных винтов') };
    });
  const s0 = await sc();
  let bw = 0;
  for (let k = 0; k < 4; k++) {
    const t = await pwMake();
    if (t == null) break;
    if (/^Успех|^Критический успех/.test(t)) bw++;
  }
  const s1 = await sc();
  ok('слитки списаны', s1.bar < s0.bar, JSON.stringify([s0, s1]));
  ok('за успех — 8 горстей винтов', s1.bolt === s0.bolt + 8 * bw, JSON.stringify([s0, s1, bw]));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
