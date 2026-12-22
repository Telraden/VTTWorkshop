// GURPS и АвПП, правки 0.036h: парирование у каждого оружия ближнего боя и у удара рукой (B182, B376), Боевые рефлексы
// +1 к защитам (B43) и расклад в броске; плитки СП по частям тела с подсказкой по видам урона; пол и картинка куклы;
// кошелек (валюты, монеты из инвентаря); АвПП: расовые прибавки к навыкам, Дарованная сила, модификатор размера;
// Фармакология (Синтетика) без ложного требования; 17 — всегда провал; урон «×4»; покупка в «Создании» с возвратом;
// личные данные на вкладке «Тексты»; квесты в журналах. Снимок gur3.png.
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/gur3.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
// файл персонажа: аргумент, или XML ментора из Загрузок (имя с (1) или без)
const XML =
  process.argv[2] ||
  ['C:/Users/Home/Downloads/Виктор Хоулет (1).xml', 'C:/Users/Home/Downloads/Виктор Хоулет.xml'].find(f => require('fs').existsSync(f)) ||
  'C:/Users/Home/Downloads/Виктор Хоулет.xml';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const tabWith = async sel => {
    const tabs = await p.$$eval('[data-ptab]', L => L.map(x => x.dataset.ptab));
    for (const t of tabs) {
      await p.click(`[data-ptab="${t}"]`);
      await p.waitForTimeout(250);
      if (await p.$(sel)) return true;
    }
    return false;
  };
  // лист сохраняется отложенно (app.js persist: 400 мс и запись): ждать, пока значок синхронизации не перестанет быть «busy»,
  // а не фиксированное время — иначе чтение файла иногда опережает запись
  const settle = async () => {
    await p.waitForTimeout(50);
    await p
      .waitForFunction(
        () => {
          const b = document.getElementById('syncDot');
          return !b || !b.classList.contains('busy');
        },
        null,
        { timeout: 4000 }
      )
      .catch(() => {});
    await p.waitForTimeout(100);
  };
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1000);
    await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
    // ---------- движок без интерфейса ----------
    const r = await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        A = await Sys.get('avpp'),
        o = {};
      // 17 при навыке 18 — провал
      const R = Math.random;
      Math.random = () => 0.99; // три шестерки → 18? нужна 17: 6,6,5
      let k = 0;
      Math.random = () => [0.99, 0.99, 0.7][k++ % 3];
      VTT.rollAny({ kind: 'gurps', target: 18, title: 't' });
      o.v17 = document.querySelector('#dTotal').textContent;
      Math.random = R;
      document.querySelector('#dice').hidden = true;
      // урон ×4
      Math.random = () => 0;
      o.x4 = VTT.rollExpr('(6d6)*4').total;
      Math.random = R;
      // АвПП: орк-шаман — Топор/Булава +1 от расы, Дарованная сила к заклинаниям; таурен и гном — размер
      const mk = (race, cls) => {
        const d = GURPS4.blank(A);
        d.origin = { race, cls };
        GURPS4.applyOrigin(A, d);
        return d;
      };
      const orc = mk('орк', 'шаман'),
        ax = orc.skills.find(s => /Топор/.test(s.name)),
        C = GURPS4.calc(orc);
      o.axe = ax ? [GURPS4.skillLevel(orc, ax, C).lvl, 10 + (ax.rel ?? 0)] : null;
      o.mag = C.magery;
      o.sm = [mk('таурен', 'воин').sm, mk('гном', 'маг').sm, mk('орк', 'воин').sm];
      // GURPS: Фармакология (Синтетика) без требования Натуралиста, (Травы) — с ним
      const d = GURPS4.blank(S);
      d.skills = [
        { name: 'Pharmacy', specialization: 'Synthetic', difficulty: 'iq/h', points: 1 },
        { name: 'Pharmacy', specialization: 'Herbal', difficulty: 'iq/h', points: 1 },
      ];
      const v = GURPS4.validate(S, d, { name: 'т' }).find(x => /без выполненных требований/.test(x.text));
      o.pharm = v ? v.text : '';
      return o;
    });
    ok(`17 при навыке 18 — провал («${r.v17.replace(/\s+/g, ' ').trim()}»)`, /Провал/.test(r.v17) && !/Успех/.test(r.v17));
    ok(`урон «(6d6)*4» умножается: при единицах ${r.x4} = 24`, r.x4 === 24);
    ok(
      `АвПП: Топор/Булава у орка +1 от расы (${r.axe && r.axe.join(' (ЛВ 10, навык С за 1 оч. = 9, +1 от расы), было ')})`,
      !!r.axe && r.axe[0] === 10
    );
    ok(`АвПП: Дарованная сила шамана прибавляется к заклинаниям (${r.mag})`, r.mag >= 1);
    ok(`АвПП: размер — таурен +1, гном −2, орк 0 (${r.sm.join(', ')})`, r.sm.join() === '1,-2,0');
    ok(
      `Фармакология: Травы требует Натуралиста, Синтетика — нет (${r.pharm})`,
      /Herbal|Трав/i.test(r.pharm) && !/Synthetic|Синтет/i.test(r.pharm)
    );
    // ---------- Виктор из gmentor ----------
    if (!fs.existsSync(XML)) throw new Error('нет файла Виктора: ' + XML);
    const x = fs.readFileSync(XML, 'utf8');
    await p.evaluate(t => (api.openText = async () => ({ text: t, name: 'v.xml' })), x);
    await p.click('#imp');
    await p.waitForTimeout(900);
    // импорт кнопкой сам открывает персонажа; если остались на главной — открыть из списка
    if (await p.evaluate(() => VTT.state.view !== 'char')) await p.click('.copen >> nth=0');
    await p.waitForTimeout(1200);
    await tabWith('.g-drt');
    const def = await p.evaluate(() => ({
      def: document.querySelector('.g-def').textContent.replace(/\s+/g, ' '),
      punch: [...document.querySelectorAll('.g-wp tr')]
        .filter(r => /Удар рукой/.test(r.textContent))
        .map(r => [...r.cells].map(c => c.textContent.trim())),
      roll: JSON.parse(
        [...document.querySelectorAll('.g-def [data-wroll]')].find(b => b.closest('div').textContent.includes('Парир')).dataset.wroll
      ).detail,
      tiles: document.querySelectorAll('.g-drt-i').length,
      torso: [...document.querySelectorAll('.g-drt-i')].find(t => /Торс/.test(t.textContent)).dataset.tip,
    }));
    ok(`Виктор: уклонение 10 и парирование 13 (${def.def.trim()})`, /Уклонение\s*10/.test(def.def) && /Парирование\s*13/.test(def.def));
    ok(
      `удар рукой парирует: Brawling 18 → 12 + Боевые рефлексы 1 = 13 (${def.punch[0] && def.punch[0].join(' | ')})`,
      !!def.punch[0] && def.punch[0].includes('13')
    );
    ok(`расклад парирования в броске («${def.roll}»)`, /18\/2 \+ 3 = 12/.test(def.roll) && /Боевые рефлексы \+1/.test(def.roll));
    ok(
      `плитки СП: ${def.tiles} частей тела (как на кукле); подсказка торса по видам урона`,
      // 9: с 16.12.2026 после торса — плитка ЖВО (Limbs.drTiles), пары рук и ног одной плиткой при одном СП
      def.tiles === 9 && /против режущего: 28/.test(def.torso) && /против дробящего: 16/.test(def.torso)
    );
    await p.screenshot({ path: path.join(__dirname, 'gur3.png') });
    // ---------- кукла: пол ----------
    // кукла брони — в прежнем виде листа («Старый»); вид «Новый» (по умолчанию) показывает манекен вкладки «Инвентарь»
    await p.evaluate(() => VTT.GSheet.setView(VTT.state.char, ''));
    await p.click('[data-tab="sheet"]').catch(() => {});
    await p.waitForTimeout(600);
    await tabWith('.g-inv');
    const art0 = await p.$eval('.ar-art', x => x.getAttribute('href')).catch(() => '');
    // переключателя пола на кукле нет (решение автора 12.12.2026): пол меняется только в «Текстах» → «Личные данные»
    ok(
      `кукла: переключателя пола нет, есть подпись (${await p.$eval('.ar-sex', x => x.textContent).catch(() => '')})`,
      !(await p.$('[data-gsex]'))
    );
    await p.click('[data-tab="texts"]').catch(() => p.click('#topAct [data-tab="texts"]'));
    await p.waitForTimeout(600);
    await p.evaluate(() => {
      const d = document.querySelector('details.tx-persona');
      if (d) d.open = true;
    });
    await p.selectOption('[data-pf="Пол"]', 'женский');
    await p.waitForTimeout(1500);
    await p.click('[data-tab="sheet"]').catch(() => {});
    await p.waitForTimeout(600);
    await tabWith('.g-inv');
    await settle();
    const g = await p.evaluate(async () => {
      const L = await api.charList(),
        c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id);
      return [
        c.gender,
        (c.facts.find(f => f.k === 'Пол') || {}).v,
        (document.querySelector('.ar-art') || { getAttribute: () => '' }).getAttribute('href'),
      ];
    });
    ok(
      `кукла: пол «Женщина» — c.gender ${g[0]}, поле «Пол» ${g[1]}, картинка ${g[2] || '(нет файла, силуэт)'}; было ${art0}`,
      g[0] === 'f' && g[1] === 'женский'
    );
    // картинка расы и пола загрузилась и закрыла нарисованный силуэт
    await p.waitForTimeout(600);
    const art = await p.evaluate(() => {
      const s = document.querySelector('.ar-fig');
      return {
        has: !!(s && s.classList.contains('has-art')),
        href: (document.querySelector('.ar-art') || { getAttribute: () => '' }).getAttribute('href'),
      };
    });
    ok(`кукла: картинка ${art.href} загружена, силуэт скрыт`, art.has && /human-f\.webp$/.test(art.href));
    // юный дракон: кукла — от выбранного облика; пока облик не выбран, проверка правил напоминает
    const dr = await p.evaluate(async () => {
      const A = await Sys.get('avpp'),
        d = GURPS4.blank(A);
      d.origin = { race: 'юный-дракон' };
      const c = { data: d, gender: 'f', facts: [] },
        need = GURPS4.validate(A, d, { name: 'т' }).find(x => /облик/i.test(x.text)),
        a0 = GURPS4.dollArt(c),
        html = GURPS4.dollFormHtml(c);
      d.dollForm = 'night-elf';
      const ok2 = GURPS4.validate(A, d, { name: 'т' }).find(x => /облик/i.test(x.text));
      return {
        need: need && !need.ok,
        a0,
        a1: GURPS4.dollArt(c),
        sel: /data-gform/.test(html),
        ok2: ok2 && ok2.ok,
        human: GURPS4.dollFormHtml({ data: { origin: { race: 'человек' } } }),
      };
    });
    ok(
      `юный дракон: без облика ${dr.a0}, с обликом ${dr.a1}; выбор есть, проверка правил напоминает`,
      dr.need && dr.sel && dr.ok2 && /young-dragon-f/.test(dr.a0) && /night-elf-f.webp$/.test(dr.a1) && dr.human === ''
    );
    // фон листа: сначала класс, потом раса; нет файла — фона нет
    await p.route('**/assets/sheet-bg/race-orc.webp', r =>
      r.fulfill({ path: path.join(__dirname, '../../app/assets/doll/orc-m.webp'), contentType: 'image/webp' })
    );
    const bg = await p.evaluate(async () => {
      const mk = () => document.createElement('div'),
        wait = () => new Promise(r => setTimeout(r, 700)),
        a = mk(),
        b = mk();
      const list = GURPS4.sheetBgList({ data: { origin: { race: 'орк', cls: 'шаман' } } });
      GURPS4.sheetBg(a, { data: { origin: { race: 'орк', cls: 'шаман' } } });
      GURPS4.sheetBg(b, { data: { origin: { cls: 'класс без картинки' } } }); // у всех классов АвПП фон теперь есть
      await wait();
      return {
        list,
        a: a.classList.contains('has-sheet-bg') && a.style.getPropertyValue('--sheet-bg'),
        b: b.classList.contains('has-sheet-bg'),
      };
    });
    ok(
      `фон листа: порядок ${bg.list.join(', ')}; найден ${bg.a}; без файла фона нет`,
      /class-shaman/.test(bg.list[0]) && /race-orc/.test(bg.list[1]) && /class-shaman/.test(bg.a || '') && bg.b === false
    );
    const dl = await p.$('.ar-doll');
    if (dl) await dl.screenshot({ path: path.join(__dirname, 'gur3-doll.png') });
    // ---------- кошелек: монеты из инвентаря и своя валюта ----------
    const w0 = await p.evaluate(() => document.querySelector('.g-inv').textContent.match(/В нагрузке: ([\d,.]+)/)[1]);
    await p.click('[data-gpmove]');
    await settle();
    const pur = await p.evaluate(async () => {
      const L = await api.charList(),
        c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id);
      return {
        purse: (c.data.purse || []).map(x => x.name + ':' + x.n + ':' + x.rate),
        coins: c.data.equip.filter(e => /монет|coin/i.test(e.name + (e.ru || ''))).length,
        w: document.querySelector('.g-inv').textContent.match(/В нагрузке: ([\d,.]+)/)[1],
        tot: document.querySelector('.gp-tot b').textContent,
      };
    });
    ok(
      `монеты из инвентаря в кошелек: ${pur.purse.join(', ')}; в инвентаре монет ${pur.coins}; нагрузка ${w0} → ${pur.w}`,
      pur.purse.some(s => /^Золотая монета:6:80$/.test(s)) &&
        pur.coins === 0 &&
        Math.abs(parseFloat(pur.w.replace(',', '.')) - parseFloat(w0.replace(',', '.'))) < 0.1
    );
    // ---------- личные данные и квесты ----------
    await p.click('[data-tab="texts"]').catch(() => p.click('#topAct [data-tab="texts"]'));
    await p.waitForTimeout(600);
    await p.fill('[data-pf="Религия"]', 'Церковь Света');
    await p.fill('[data-pf="Национальность"]', 'имперец');
    await p.waitForTimeout(2500);
    const facts = await p.evaluate(async () => {
      const L = await api.charList(),
        c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id);
      return c.facts.filter(f => /Религия|Национальность/.test(f.k)).map(f => f.k + '=' + f.v);
    });
    ok(`личные данные: ${facts.join(', ')}`, facts.includes('Религия=Церковь Света') && facts.includes('Национальность=имперец'));
    // ---------- квесты в журнале листа ----------
    await p.click('[data-tab="sheet"]').catch(() => {});
    await p.waitForTimeout(600);
    if (await tabWith('[data-jadd="main"]')) {
      await p.click('[data-jadd="main"]');
      await p.waitForTimeout(400);
      await p.fill('.jpage .jt >> nth=0', 'Найти пропавшего торговца');
      await p.waitForTimeout(300);
      await p.selectOption('.jpage [data-j="status"] >> nth=0', 'done');
      await p.waitForTimeout(400);
      await p.click('[data-jadd="side"]');
      await p.waitForTimeout(400);
      await p.click('[data-jf="active"]');
      await p.waitForTimeout(400);
      const jq = await p.evaluate(async () => {
        const L = await api.charList(),
          c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id);
        return {
          saved: (c.journal || []).map(n => [n.kind || 'note', n.status || '', n.title].join('|')),
          shown: document.querySelectorAll('.jspread .jpage[data-jid]').length,
        };
      });
      ok(
        `квесты: основной выполнен с названием, побочный активен, фильтр «Активные» показывает ${jq.shown} (${jq.saved.join('; ')})`,
        jq.saved.includes('main|done|Найти пропавшего торговца') && jq.saved.some(s => s.startsWith('side|active')) && jq.shown === 1
      );
      // несколько точек с разными датами в одной записи (как дневник)
      await p.click('.jpage [data-jsadd] >> nth=0');
      await p.waitForTimeout(400);
      await p.fill('.jstep [data-js="game"] >> nth=0', '16 Восхода солнца');
      await p.fill('.jstep [data-js="text"] >> nth=0', 'Нашел накладную у скупщика');
      await p.waitForTimeout(400);
      await p.click('.jpage [data-jsadd] >> nth=0');
      await p.waitForTimeout(400);
      await p.fill('.jstep [data-js="text"] >> nth=1', 'Клиент заплатил ящиками эбонита');
      await p.waitForTimeout(2500);
      const st = await p.evaluate(async () => {
        const L = await api.charList(),
          c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id),
          n = (c.journal || []).find(x => (x.steps || []).length);
        return { steps: n ? n.steps.map(x => x.game + '|' + x.text) : [], shown: document.querySelectorAll('.jstep').length };
      });
      ok(
        `точки записи с датами: ${st.steps.join('; ')}`,
        st.steps.length === 2 &&
          st.steps[0] === '16 Восхода солнца|Нашел накладную у скупщика' &&
          /эбонита/.test(st.steps[1]) &&
          st.shown === 2
      );
      await p.fill('#jq', 'накладную');
      await p.waitForTimeout(500);
      ok('поиск по точкам записи', (await p.$$('.jspread .jpage[data-jid]')).length === 1);
      // уход из поиска в поле записи: фокус остается в поле (раньше «change» поиска перерисовывал журнал
      // и возвращал фокус в поиск — набранная дата уходила в поиск, «Дата в игре» не сохранялась)
      await p.fill('#jq', 'накладную');
      await p.click('.jpage [data-j="game"] >> nth=0');
      await p.waitForTimeout(700);
      ok(
        'фокус не уходит из поля записи после поиска',
        await p.evaluate(() => document.activeElement && document.activeElement.dataset.j === 'game')
      );
      // дату записи можно исправить вручную (и в игре, и за столом)
      await p.fill('.jpage [data-j="game"] >> nth=0', 'Сандас, 16 Восхода солнца 3Э 417');
      await p.fill('.jpage [data-j="date"] >> nth=0', '21.11.2026');
      await p.waitForTimeout(2500);
      const dt = await p.evaluate(async () => {
        const L = await api.charList(),
          c = await api.charLoad(L.find(x => /Виктор/.test(x.name)).id);
        return (c.journal || []).map(n => n.game + '|' + n.date);
      });
      if (!dt.includes('Сандас, 16 Восхода солнца 3Э 417|21.11.2026'))
        console.log(
          'DEBUG',
          JSON.stringify(
            await p.evaluate(() => ({
              ui: [...document.querySelectorAll('.jpage[data-jid]')].map(
                x => x.dataset.jid + ':' + x.querySelector('[data-j="game"]').value + '|' + x.querySelector('[data-j="date"]').value
              ),
              act: document.activeElement && document.activeElement.outerHTML.slice(0, 120),
            }))
          )
        );
      ok(`исправление даты записи: ${dt.join('; ')}`, dt.includes('Сандас, 16 Восхода солнца 3Э 417|21.11.2026'));
      await p.fill('#jq', '');
      await p.waitForTimeout(300);
    } else ok('квесты: журнал с кнопкой «+ основной квест» на листе', false);
    // ---------- покупка в «Создании» GURPS ----------
    await p.click('#goHome');
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="gurps4"]');
    await p.waitForTimeout(1500);
    await p.click('[data-step="equip"] >> nth=0');
    await p.waitForTimeout(500);
    await p.fill('.gq', 'Broadsword');
    await p.waitForTimeout(800);
    const money = () => p.evaluate(() => Number(document.querySelector('[data-gmoney]').value));
    const m0 = await money();
    await p.click('[data-eadd] >> nth=0');
    await p.waitForTimeout(400);
    await p.click('[data-buy]');
    await p.waitForTimeout(500);
    const m1 = await money();
    await p.click('[data-eq$="|1"] >> nth=0');
    await p.waitForTimeout(400);
    const m2 = await money();
    await p.click('[data-edel] >> nth=0');
    await p.waitForTimeout(400);
    const m3 = await money();
    ok(
      `«Создание»: щелчок по строке — покупка, «+» доплачивает, удаление возвращает ($${m0} → ${m1} → ${m2} → ${m3})`,
      m1 < m0 && m2 === m1 - (m0 - m1) && m3 === m0
    );
  } catch (e) {
    errs.push('EX ' + e.message.split('\n')[0]);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  const bad = out.some(x => x.startsWith('FAIL')) || errs.length;
  console.log(bad ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
