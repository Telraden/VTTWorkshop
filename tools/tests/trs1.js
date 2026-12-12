// Черты расы и класса АвПП и группы навыков на листе (замечания автора 12.12.2026):
// черты шаблона расы и класса без «×» и без «Убрать» в меню, «−» не ниже уровня шаблона, «+» работает; черты класса — в группе
// «Класс: …», а не в «Своих чертах»; у прежнего персонажа без меток черты класса узнаются по данным класса (markOrigin), очки те же;
// навыки паладина — по видам (Ближний бой, Знания), а не в «Прочем»; сколько навыков библиотеки остается в «Прочем».
// Снимки вкладок черт и навыков (1440 и 390, светлая и темная тема) — в design/shots/traits-skills/ (с ключом --shots).
// Запуск (нужен сервер на 8765): node tools/tests/trs1.js [--shots]
const path = require('path');
const { chromium } = require('playwright');
const SHOTS = process.argv.includes('--shots'),
  OUT = path.join(__dirname, '..', '..', 'design', 'shots', 'traits-skills');
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // паладин — эльф крови: новый (шаблон приложения) и прежний (черты класса без меток), плюс своя черта игрока
  const info = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A);
    A.lib = A.lib || L;
    const mk = () => {
      const d = {
        total: 250,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
        origin: { race: 'эльф-крови', cls: 'паладин' },
      };
      GURPS4.applyOrigin(A, d);
      const fit = JSON.parse(JSON.stringify(L.traits.find(t => t.name === 'Fit')));
      delete fit.src;
      d.traits.push(fit);
      return d;
    };
    const d1 = mk();
    GURPS4.calc(d1);
    // прежний персонаж: у черт класса нет tpl и метки «Класс: …»
    const d2 = mk();
    d2.traits.forEach(t => {
      if (t.tpl === 'class') {
        delete t.tpl;
        t.tags = (t.tags || []).filter(x => !/^Класс: /.test(x));
      }
    });
    d2.tplMig = 3;
    const pts0 = GURPS4.calc(JSON.parse(JSON.stringify({ ...d2, tplMark: 1 }))).pts.spent;
    GURPS4.calc(d2);
    const pts1 = GURPS4.calc(d2).pts.spent;
    // все навыки библиотеки (без техник) — один персонаж, чтобы сосчитать «Прочее» на листе
    const all = L.skills
      .filter(s => !(s.tags || []).includes('Technique'))
      .map(s => {
        const x = JSON.parse(JSON.stringify(s));
        delete x.src;
        x.points = 1;
        return x;
      });
    const d3 = { total: 250, tl: 3, attrs: {}, traits: [], skills: all, spells: [], equip: [], conds: [] };
    GURPS4.calc(d3);
    // навыки шаблона класса: новые — чистые названия с заметкой; прежние — правятся разово (fixClassSkills), очки те же
    const rog = {
      total: 250,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      origin: { race: 'дворф', cls: 'разбойник' },
    };
    GURPS4.applyOrigin(A, rog);
    const sb = {
      total: 250,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      origin: { race: 'эльф-крови', cls: 'разрушитель-чар' },
    };
    GURPS4.applyOrigin(A, sb);
    const old = JSON.parse(JSON.stringify(rog));
    old.skills.forEach(x => {
      if (x.local_notes) {
        x.name += ` (${x.local_notes})`;
        delete x.local_notes;
      }
    });
    old.skills.push({
      name: 'Лук (дворфы и гоблины — Огнестрельное оружие (мушкет) ЛВ вместо Лука)',
      difficulty: 'dx/a',
      points: 1,
      tpl: 'class',
      tags: ['Класс: Разбойник'],
      en: 'Bow',
    });
    old.skills.push({
      name: 'Рассекатель чар (одноручный)',
      difficulty: 'dx/h',
      points: 2,
      tpl: 'class',
      tags: ['Класс: Разрушитель чар'],
      en: 'Spellcleaver',
    });
    old.tplMig = 3;
    const sp0 = JSON.parse(JSON.stringify(old));
    sp0.skMig = 1;
    const ptsA = GURPS4.calc(sp0).pts.spent;
    GURPS4.calc(old);
    const ptsB = GURPS4.calc(old).pts.spent;
    const skl = {
      rog: rog.skills.map(x => x.name + (x.local_notes ? ' [' + x.local_notes + ']' : '')),
      sb: sb.skills.map(x => x.name),
      old: old.skills.map(x => x.name + (x.local_notes ? ' [' + x.local_notes + ']' : '')),
      ptsA,
      ptsB,
    };
    const now = new Date().toISOString();
    await api.charSave({ id: 'trs1-a', name: 'Паладин Новый', system: 'avpp', data: d1, updated: now });
    await api.charSave({ id: 'trs1-b', name: 'Паладин Прежний', system: 'avpp', data: d2, updated: now });
    await api.charSave({ id: 'trs1-c', name: 'Все навыки', system: 'avpp', data: d3, updated: now });
    return {
      cls2: d2.traits.filter(t => t.tpl === 'class').map(t => t.ru || t.name),
      tags2: d2.traits.filter(t => t.tpl === 'class').every(t => (t.tags || []).includes('Класс: Паладин')),
      pts0,
      pts1,
      nAll: all.length,
      skl,
    };
  });
  ok('прежний персонаж: черты класса узнаны по данным класса', info.cls2.length >= 4 && info.tags2, info.cls2.join(', '));
  ok('прежний персонаж: очки не изменились', info.pts0 === info.pts1, `${info.pts0} → ${info.pts1}`);
  const K = info.skl;
  ok(
    'шаблон класса: заметка не в названии',
    !K.rog.some(n => /^[^[]*\(/.test(n) && !/мушкет/.test(n)) && K.rog.some(n => /^Яды \[/.test(n)),
    K.rog.join('; ')
  );
  ok(
    'дворф-разбойник: мушкет вместо лука, без заметки про дворфов',
    K.rog.some(n => /^Огнестрельное оружие \(мушкет\)/.test(n)) && !K.rog.some(n => /дворфы/.test(n))
  );
  ok('разрушитель чар: «Рассекатель чар, одноручный»', K.sb.includes('Рассекатель чар, одноручный'), K.sb.join('; '));
  ok(
    'прежние навыки класса: названия чистые, заметки в заметке, очки те же',
    !K.old.some(n => /дворфы|\(булавы\)|\(кистевое\)|\(одноручный\)/.test(n)) &&
      K.old.includes('Лук') &&
      K.old.includes('Рассекатель чар, одноручный') &&
      K.ptsA === K.ptsB,
    K.old.join('; ') + ` · ${K.ptsA} → ${K.ptsB}`
  );
  await p.reload();
  await W(1500);
  const open = async id => {
    await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet' }), id);
    await W(1200);
  };
  // вкладка, где есть блок черт (data-gtl или «Добавить черту»)
  const toTab = async sel => {
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of ['', ...tabs]) {
      if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(300);
      if (await p.$(sel)) return t;
    }
    return null;
  };
  const traitsCheck = async who => {
    await toTab('[data-gadd="trait"]');
    const R = await p.evaluate(() => {
      const grp = [...document.querySelectorAll('.g-grpd')].map(d => ({
          h: d.querySelector('.g-grp').textContent.trim(),
          rows: [...d.querySelectorAll('li[data-grec]')].map(li => ({
            t: li.querySelector('[data-tip]').textContent,
            del: !!li.querySelector('[data-gedel]'),
            lock: !!li.querySelector('.g-lock'),
            minus: (li.querySelector('[data-gtl$="|-1"]') || {}).disabled,
          })),
        })),
        own = grp.find(g => g.h === 'Свои черты');
      return { heads: grp.map(g => g.h), grp, own };
    });
    const g = h => R.grp.find(x => x.h === h) || { rows: [] };
    ok(
      `${who}: группы раса, класс, свои`,
      ['Раса: Эльф крови', 'Класс: Паладин', 'Свои черты'].every(h => R.heads.includes(h)),
      R.heads.join(' | ')
    );
    ok(
      `${who}: в «Своих чертах» нет черт класса`,
      R.own && !R.own.rows.some(r => /Боевые рефлексы|Дарованная сила|Владение доспехами|Запас сил/.test(r.t))
    );
    ok(
      `${who}: у черт расы и класса нет «×», есть замок`,
      [...g('Раса: Эльф крови').rows, ...g('Класс: Паладин').rows].every(r => !r.del && r.lock)
    );
    ok(`${who}: своя черта убирается`, R.own && R.own.rows.length && R.own.rows.every(r => r.del && !r.lock));
    return R;
  };
  await open('trs1-a');
  const R1 = await traitsCheck('новый');
  ok('«−» у Дарованной силы на уровне шаблона выключен', g1(R1, /Дарованная сила/).minus === true);
  // «+» поднимает, «−» опускает до уровня шаблона и не ниже
  const lvOf = () =>
    p.evaluate(() => {
      const li = [...document.querySelectorAll('li[data-grec]')].find(x => /Дарованная сила/.test(x.textContent));
      return Number(li.querySelector('.stepper b').textContent);
    });
  const btn = sign =>
    p.evaluate(s => {
      const li = [...document.querySelectorAll('li[data-grec]')].find(x => /Дарованная сила/.test(x.textContent));
      li.querySelector(`[data-gtl$="|${s}"]`).click();
    }, sign);
  const l0 = await lvOf();
  await btn('1');
  await W();
  const l1 = await lvOf();
  await btn('-1');
  await W();
  const l2 = await lvOf();
  await btn('-1');
  await W();
  const l3 = await lvOf();
  ok('«+» повышает, «−» до уровня шаблона и не ниже', l1 === l0 + 1 && l2 === l0 && l3 === l0, `${l0} → ${l1} → ${l2} → ${l3}`);
  // меню записи (правая кнопка): у черты класса нет «Убрать», «Отвязать», «Расовый шаблон»
  const menu = async rx => {
    const el = await p.evaluateHandle(
      r =>
        [...document.querySelectorAll('li[data-grec]')].find(x =>
          r ? new RegExp(r).test(x.textContent) : x.querySelector('[data-gedel]')
        ),
      rx
    );
    // сначала прокрутка: меню закрывается при прокрутке страницы
    await el.asElement().scrollIntoViewIfNeeded();
    await W(400);
    await el.asElement().click({ button: 'right', position: { x: 40, y: 10 } });
    await W(250);
    const m = await p.$$eval('.gx-menu [data-gxa]', x => x.map(y => y.dataset.gxa));
    await p.keyboard.press('Escape');
    await W(150);
    return m;
  };
  const mC = await menu('Боевые рефлексы'),
    mO = await menu('');
  ok('меню черты класса: нет «Убрать» и «Отвязать»', !mC.includes('del') && !mC.includes('unlink') && !mC.includes('race'), mC.join(','));
  ok('меню своей черты: «Убрать» есть', mO.includes('del'), mO.join(','));
  const nT = await p.evaluate(() => VTT.state.char.data.traits.length);
  // попытка убрать черту класса в обход кнопки (подставной data-gedel) — не убирает
  await p.evaluate(() => {
    const d = VTT.state.char.data,
      i = d.traits.findIndex(t => t.tpl === 'class'),
      b = document.createElement('button');
    b.dataset.gedel = 'traits|' + i;
    document.querySelector('[data-gadd="trait"]').closest('section').appendChild(b);
    b.click();
  });
  await W();
  ok('черта класса не убирается и в обход кнопки', (await p.evaluate(() => VTT.state.char.data.traits.length)) === nT);
  if (SHOTS) await shots('traits');
  // навыки паладина — по видам
  await toTab('[data-gadd="skill"]');
  const SK = await p.evaluate(() =>
    [...document.querySelectorAll('.g-skt tbody')].map(tb => ({
      g: ((tb.querySelector('.g-grp-t') || {}).textContent || '').replace(/\s*\d+\s*$/, '').trim(),
      n: [...tb.querySelectorAll('tr[data-grec] .g-skn')].map(x => x.textContent.trim()),
    }))
  );
  const gs = SK.map(x => x.g);
  ok('навыки паладина не в «Прочем»', !gs.includes('Прочее'), gs.join(' | '));
  ok(
    'Палаш и Щит — «Ближний бой», Теология — «Знания»',
    (SK.find(x => x.g === 'Ближний бой') || { n: [] }).n.some(n => /Палаш/.test(n)) &&
      (SK.find(x => x.g === 'Ближний бой') || { n: [] }).n.some(n => /Щит/.test(n)) &&
      (SK.find(x => x.g === 'Знания') || { n: [] }).n.some(n => /Теология/.test(n))
  );
  ok(
    'внутри группы — по алфавиту',
    SK.every(x => x.n.every((n, i) => !i || x.n[i - 1].localeCompare(n, 'ru') <= 0))
  );
  if (SHOTS) await shots('skills');
  // прежний персонаж
  await open('trs1-b');
  await traitsCheck('прежний');
  // все навыки библиотеки
  await open('trs1-c');
  await toTab('[data-gadd="skill"]');
  const misc = await p.evaluate(() => {
    const out = {};
    document.querySelectorAll('.g-skt tbody').forEach(tb => {
      const g = ((tb.querySelector('.g-grp-t') || {}).textContent || '').replace(/\s*\d+\s*$/, '').trim();
      out[g] = (out[g] || 0) + tb.querySelectorAll('tr[data-grec]').length;
    });
    return out;
  });
  const tot = Object.values(misc).reduce((a, x) => a + x, 0);
  ok(`навыки библиотеки: в «Прочем» ${misc['Прочее'] || 0} из ${tot}`, (misc['Прочее'] || 0) <= 5, JSON.stringify(misc));
  // уборка
  await p.evaluate(async () => {
    for (const id of ['trs1-a', 'trs1-b', 'trs1-c']) await api.charDelete(id).catch(() => {});
  });
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\ntrs1: ${res.filter(Boolean).length} из ${res.length} OK`);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);

  function g1(R, rx) {
    for (const g of R.grp) for (const r of g.rows) if (rx.test(r.t)) return r;
    return {};
  }
  // снимки: 1440 и 390, светлая и темная тема; на 390 приложение то же, меняется только окно
  async function shots(kind) {
    const fs = require('fs');
    fs.mkdirSync(OUT, { recursive: true });
    const sel = kind === 'traits' ? '[data-gadd="trait"]' : '[data-gadd="skill"]';
    // меню записи закрывается нажатием мимо него
    await p.mouse.click(5, 5);
    for (const theme of ['dark', 'light']) {
      // тема — до загрузки страницы (theme-boot.js), лист перерисовывается в ней целиком
      await p.evaluate(t => localStorage.setItem('vtt:appTheme', t), theme);
      await p.reload();
      await W(1500);
      for (const w of [1440, 390]) {
        await p.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
        await open('trs1-a');
        await toTab(sel);
        // блок в начало окна, ниже полосы очков в шапке (она прилипает сверху)
        await p.evaluate(s => {
          const el = document.querySelector(s).closest('section');
          el.scrollIntoView({ block: 'start' });
          const bar = document.querySelector('.sh-ptsw'),
            h = bar ? bar.getBoundingClientRect().bottom : 0;
          let sc = el.parentElement;
          while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY)))
            sc = sc.parentElement;
          sc = sc || document.scrollingElement;
          if (h > 0) sc.scrollTop -= h + 8;
        }, sel);
        await W(400);
        await p.screenshot({ path: path.join(OUT, `${kind}-${w}-${theme}.png`) });
      }
    }
    await p.evaluate(() => localStorage.setItem('vtt:appTheme', 'dark'));
    await p.setViewportSize({ width: 1440, height: 900 });
    await W(300);
  }
})();
