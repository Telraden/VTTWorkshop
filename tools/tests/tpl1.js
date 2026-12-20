// Шаблоны персонажа GURPS и АвПП: расовый шаблон из персонажа (черта-недостаток и СЛ +2) — сохранить, взять другому
// персонажу, снять; профессиональный шаблон — записи под его именем, в пределы идут как обычно; шаблон GCS (.gct).
// Снимок tpl1.png. Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/tpl1.js
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const bar = () =>
    p.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('.gp-it')].map(x => [
          x.querySelector('small').textContent.trim(),
          x.querySelector('b').textContent.trim(),
        ])
      )
    );
  const newChar = async sys => {
    await p.click('#goHome').catch(() => {});
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(1500);
  };
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
    await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
    await p.waitForTimeout(900);
    await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
    // ---------- 1. расовый шаблон из персонажа ----------
    await newChar('gurps4');
    ok('шаг «Шаблоны» есть в «Создании»', !!(await p.$('[data-step="tpl"]')));
    await p.click('[data-step="traits"]');
    await p.waitForTimeout(400);
    await p.check('[data-wrace]');
    await p.fill('[data-graname]', 'Огр');
    await p.dispatchEvent('[data-graname]', 'change');
    await p.waitForTimeout(300);
    await p.fill('.gq', 'Clueless');
    await p.waitForTimeout(800);
    await p.click('[data-tadd] >> nth=0');
    await p.waitForTimeout(400);
    const okb = await p.$('.gx-dlg [data-gxok]');
    if (okb) await okb.click();
    await p.waitForTimeout(300);
    await p.click('.g-racebox [data-tpa="new"]');
    await p.waitForTimeout(300);
    ok(
      'окно шаблона: вид «Расовый», название из расы, черта расы отмечена',
      (await p.$eval('[data-tpkind]', x => x.value)) === 'race' &&
        (await p.$eval('[data-tpn]', x => x.value)) === 'Огр' &&
        (await p.$$('.tp-dlg [data-tpk^="traits"]:checked')).length === 1
    );
    await p.fill('[data-tpat="st"]', '2');
    await p.click('.tp-dlg [data-tpa="save"]');
    await p.waitForTimeout(400);
    const L = await p.evaluate(() => GURPS4.Tpl.list());
    ok(
      `шаблон сохранен: «${L[0] && L[0].name}», цена ${await p.evaluate(() => GURPS4.Tpl.list().then(l => GURPS4.Tpl.costOf(l[0])))} (СЛ +2 = 20, недогадливость −10)`,
      L.length === 1 && (await p.evaluate(() => GURPS4.Tpl.list().then(l => GURPS4.Tpl.costOf(l[0])))) === 10
    );
    // ---------- 2. взять шаблон другому персонажу ----------
    await newChar('gurps4');
    await p.click('[data-step="tpl"]');
    await p.waitForTimeout(500);
    await p.click('.tp-row [data-tpa="take"]');
    await p.waitForTimeout(500);
    let B = await bar();
    const st = await p.evaluate(() => VTT && true);
    ok(
      `взят: строка «Раса» ${B['Раса']} (10), атрибуты ${B['Атрибуты']} (0), недостатки ${B['Недостатки']} (0 в пределе)`,
      B['Раса'] === '10' && B['Атрибуты'] === '0' && /^0 \//.test(B['Недостатки'])
    );
    ok('у персонажа отметка «у персонажа» и кнопка «Снять»', !!(await p.$('.tp-row.on [data-tpa="off"]')));
    await p.click('[data-step="attrs"]');
    await p.waitForTimeout(400);
    const stRow = await p.evaluate(
      () =>
        [...document.querySelectorAll('tr')]
          .filter(r => r.querySelector('[data-ga^="st|"]'))
          .map(r => r.textContent.replace(/\s+/g, ' ').trim())[0]
    );
    ok(`СЛ персонажа 12 от шаблона (${stRow})`, /12/.test(stRow || ''));
    await p.click('[data-step="tpl"]');
    await p.waitForTimeout(400);
    await p.click('.tp-row [data-tpa="off"]');
    await p.waitForTimeout(400);
    B = await bar();
    ok(
      `снят: расы нет, атрибуты ${B['Атрибуты']}, осталось ${await p.$eval('.gp-left b', x => x.textContent)}`,
      !B['Раса'] && B['Атрибуты'] === '0'
    );
    // ---------- 3. профессиональный и шаблон GCS ----------
    const r3 = await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        c = { data: { attrs: {}, traits: [], skills: [], spells: [] } },
        T = {
          id: 'pr1',
          name: 'Наемник',
          kind: 'prof',
          attrs: { dx: 1 },
          traits: [{ name: 'Bad Temper', base_points: -10, cr: 12, tags: ['Disadvantage', 'Mental'] }],
          skills: [{ name: 'Brawling', difficulty: 'dx/e', points: 2 }],
          spells: [],
        };
      GURPS4.Tpl.apply(S, c, T);
      const C = GURPS4.calc(c.data),
        g = c.data.traits[0].group,
        dis = C.pts.disCount,
        att = C.pts.view.attrs,
        race = C.pts.view.race;
      GURPS4.Tpl.apply(S, c, T); // повтор — не удваивает
      const n2 = c.data.skills.length;
      GURPS4.Tpl.remove(c, 'pr1');
      const gct = GURPS4.Tpl.fromGct(S, {
        version: 5,
        type: 'template',
        traits: [{ id: 't1', name: 'Fit', base_points: 5 }],
        skills: [{ id: 's1', name: 'Climbing', difficulty: 'dx/a', points: 2 }],
      });
      return {
        g,
        dis,
        att,
        race,
        n2,
        left: c.data.skills.length + c.data.traits.length + (c.data.attrs.dx || 0),
        gct: [gct.traits.length, gct.skills.length, GURPS4.Tpl.costOf(gct)],
      };
    });
    ok(
      `роль: черты в группе «${r3.g}», недостаток в пределе (${r3.dis}), атрибуты ${r3.att}, расы ${r3.race}`,
      r3.g === 'Роль: Наемник' && r3.dis === -10 && r3.att === 20 && r3.race === 0
    );
    ok('повторное взятие не удваивает, снятие убирает все и возвращает ЛВ', r3.n2 === 1 && r3.left === 0);
    ok(`шаблон GCS (.gct): черты и навыки перенесены (${r3.gct.join(', ')})`, r3.gct[0] === 1 && r3.gct[1] === 1 && r3.gct[2] === 7);
    // ---------- 4. АвПП: тот же список шаблонов ----------
    await newChar('avpp');
    await p.click('[data-step="tpl"]');
    await p.waitForTimeout(500);
    ok('в АвПП тот же список шаблонов', (await p.$$('.tp-row')).length === 1);
    await p.click('.tp-row [data-tpa="take"]');
    await p.waitForTimeout(500);
    B = await bar();
    ok(`АвПП: шаблон берется, раса ${B['Раса']}`, B['Раса'] === '10');
    // ---------- 5. новый шаблон с нуля (НИП) из библиотеки и «Создать НИП» ----------
    await p.click('[data-tpa="blank"]');
    await p.waitForTimeout(500);
    ok('редактор шаблона открылся без персонажа', !!(await p.$('.tp-ed')));
    await p.fill('.tp-ed [data-tpn]', 'Стражник');
    await p.selectOption('.tp-ed [data-tpkind]', 'npc');
    await p.waitForTimeout(200);
    await p.fill('.tp-ed [data-tpat="st"]', '1');
    await p.selectOption('.tp-ed [data-tpf]', 's');
    await p.waitForTimeout(200);
    await p.click('.tp-ed [data-tpq]');
    await p.keyboard.type('Brawl', { delay: 30 });
    await p.waitForTimeout(300);
    const focusQ = await p.evaluate(() => document.activeElement && document.activeElement.dataset.tpq !== undefined);
    await p.click('.tp-ed .tp-found [data-tpadd] >> nth=0');
    await p.waitForTimeout(300);
    const cost = await p.$eval('.tp-ed .tp-cost', x => x.textContent);
    ok(
      `редактор: поиск держит фокус, навык добавлен, цена ${cost} (СЛ +1 = 10, навык 1)`,
      focusQ && (await p.$$('.tp-ed .tp-mine li')).length === 1 && cost === '11 оч.'
    );
    await p.click('.tp-ed [data-tpa="esave"]');
    await p.waitForTimeout(500);
    const rows = await p.$$eval('.tp-row b', x => x.map(y => y.textContent));
    ok(
      `шаблон НИП в списке (${rows.join(', ')}), у него кнопка «Создать НИП»`,
      rows.includes('Стражник') && !!(await p.$('.tp-row [data-tpa="npc"]'))
    );
    await p.click('.tp-row [data-tpa="npc"]');
    await p.waitForTimeout(1500);
    const npc = await p.evaluate(async () => {
      const L = await api.charList(),
        x = L.find(c => c.name === 'Стражник');
      if (!x) return null;
      const c = await api.charLoad(x.id);
      return {
        st: (c.data.attrs || {}).st,
        sk: (c.data.skills || []).map(s => s.name),
        grp: [...new Set((c.data.skills || []).map(s => s.tplId))].length,
      };
    });
    ok(
      `«Создать НИП»: новый персонаж «Стражник» с СЛ +1 и навыком (${JSON.stringify(npc)})`,
      !!npc && npc.st === 1 && npc.sk.includes('Brawling')
    );
    await p.screenshot({ path: path.join(__dirname, 'tpl1.png') });
    // ---------- 4. макет листа: прежний вид (до 0.036h) на выбор во всех системах, переключение туда и обратно ----------
    for (const sys of ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e']) {
      await newChar(sys);
      await p.click('[data-tab="layout"]');
      await p.waitForTimeout(700);
      const info = await p.evaluate(async id => {
        const S = await Sys.get(id),
          T = S.templates || [],
          prev = T.find(t => /-tabs-prev$/.test(t.id)),
          def = T.find(t => t.id === S.defaultTemplates.screen);
        // прежний вид — в свернутой строке «Старые» (решение автора 14.12.2026)
        for (const k of ['lib', 'libOld']) {
          const d = document.querySelector(`details[data-tedk="${k}"]`);
          if (d) d.open = true;
        }
        return {
          prev: prev && { id: prev.id, name: prev.name, v: prev.v, old: prev.old, titles: prev.pages.map(x => x.title) },
          def: def && { id: def.id, titles: def.pages.map(x => x.title) },
          cur: VTT.state.char.tpl.screen.pages.map(x => x.title),
        };
      }, sys);
      ok(
        `${sys}: в «Готовых макетах» в строке «Старые» есть «Прежний вид (до 0.036h)», новый персонаж — на новом макете`,
        !!info.prev &&
          info.prev.name === 'Прежний вид (до 0.036h)' &&
          info.prev.v === 2 &&
          info.prev.old === true &&
          JSON.stringify(info.cur) === JSON.stringify(info.def.titles)
      );
      if (!info.prev) continue;
      await p.click(`[data-apply="${info.prev.id}"]`);
      await p.waitForTimeout(500);
      const t1 = await p.evaluate(() => {
        const t = VTT.state.char.tpl.screen;
        return { titles: t.pages.map(x => x.title), v: t.v, from: t.from };
      });
      ok(
        `${sys}: прежний вид применен (${t1.titles.join(', ')})`,
        JSON.stringify(t1.titles) === JSON.stringify(info.prev.titles) && t1.v === 2
      );
      // переход на другую вкладку и обратно не возвращает новый макет сам (разовый перенос его не трогает: v = 2)
      await p.click('[data-tab="sheet"]');
      await p.waitForTimeout(400);
      await p.click('[data-tab="layout"]');
      await p.waitForTimeout(500);
      const t2 = await p.evaluate(() => VTT.state.char.tpl.screen.pages.map(x => x.title));
      ok(`${sys}: прежний вид держится после перехода по вкладкам`, JSON.stringify(t2) === JSON.stringify(info.prev.titles));
      await p.evaluate(() => {
        // прежний вид — в свернутой строке «Старые» (решение автора 14.12.2026)
        for (const k of ['lib', 'libOld']) {
          const d = document.querySelector(`details[data-tedk="${k}"]`);
          if (d) d.open = true;
        }
      });
      await p.click(`[data-apply="${info.def.id}"]`);
      await p.waitForTimeout(500);
      const t3 = await p.evaluate(() => VTT.state.char.tpl.screen.pages.map(x => x.title));
      ok(`${sys}: обратно на новый макет «Базовый: вкладки»`, JSON.stringify(t3) === JSON.stringify(info.def.titles));
    }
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
