// Точечное обновление листа (ui-morph.js): после одной мелкой правки (± ЕЖ, галочка «на токене», ± ресурса) прежние узлы листа
// остаются на месте — пересоздается только изменившееся; фокус, открытые блоки и меню «⋯» и прокрутка не теряются.
// Плюс замер: медиана времени отклика (мс) и число новых элементов на действие. Персонажи: свой тяжелый (300 записей)
// и, если задана папка VTT_RR_CHARS (папка characters приложения), — Алькарин (mx1q8ha5) и Эдрик (bus0c783).
// Запуск (сервер на 8765): node tools/tests/rr1.js [--measure]   («Новый» вид — тоже: C.view = 'witcher')
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const MEASURE = process.argv.includes('--measure');
const REAL = process.env.VTT_RR_CHARS || '';
(async () => {
  const b = await chromium.launch();
  let fails = 0;
  const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // свой тяжелый персонаж АвПП: навыки, черты, вещи, ресурс «на токене»
  await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = await GURPS4.lib(S),
      d = GURPS4.blank(S);
    const c = {
      id: 'rr-heavy',
      system: 'avpp',
      name: 'Тяжелый',
      data: d,
      texts: [],
      facts: [],
      items: [],
      attacks: [],
      journal: [],
      fields: {},
    };
    for (const x of L.skills.slice(0, 120)) GURPS4.take(S, c, { raw: x, type: 'skill' });
    for (const x of L.traits.slice(0, 60)) GURPS4.take(S, c, { raw: x, type: 'trait' });
    for (const x of L.equipment.slice(0, 120)) GURPS4.take(S, c, { raw: x, type: 'item' });
    d.res = [{ name: 'Сила Света', v: 1, max: 1 }];
    await api.charSave(c);
  });
  const list = [['rr-heavy', 'Тяжелый (свой, 300 записей)']];
  if (REAL)
    for (const [f, n] of [
      ['mx1q8ha5.json', 'Алькарин'],
      ['bus0c783.json', 'Эдрик Шиммур'],
    ]) {
      const fp = path.join(REAL, f);
      if (!fs.existsSync(fp)) continue;
      const c = JSON.parse(fs.readFileSync(fp, 'utf8'));
      c.id = 'rr-' + f.slice(0, 4);
      c.data.res = (c.data.res || []).length ? c.data.res : [{ name: 'Сила Света', v: 1, max: 1 }];
      await p.evaluate(x => api.charSave(x), c);
      list.push([c.id, n]);
    }
  const open = async (id, view) => {
    await p.evaluate(
      async ([i, v]) => {
        const c = await api.charLoad(i);
        // «Старый» вид — c.view = 'tabs' (без поля — «Новый», он по умолчанию)
        c.view = v || 'tabs';
        delete c.lastTab;
        await api.charSave(c);
      },
      [id, view]
    );
    await p.click('#goHome').catch(() => {});
    await p.waitForTimeout(300);
    const t0 = Date.now();
    await p.click(`[data-open="${id}"]`);
    await p.waitForSelector('#view .sheet', { timeout: 8000 });
    await p.waitForTimeout(600);
    return Date.now() - t0 - 600;
  };
  // одно действие: щелчок по селектору; ответ — время до последней правки DOM и число новых элементов
  const act = sel =>
    p.evaluate(async s => {
      const v = document.querySelector('#view');
      // «новые» — элементы экрана, которых не было до щелчка (прежние помечены)
      for (const x of v.getElementsByTagName('*')) x.__rrOld = 1;
      let last = 0,
        t0 = 0;
      // отклик — пока правки идут подряд (промежутки меньше 50 мс); поздние подписи кнопок (через 120 мс) не в счет
      const mo = new MutationObserver(() => {
        const now = performance.now();
        if (now - (last || t0) < 50) last = now;
      });
      mo.observe(v, { childList: true, subtree: true, attributes: true, characterData: true });
      const el = document.querySelector(s);
      if (!el) return null;
      t0 = performance.now();
      el.click();
      await new Promise(r => setTimeout(r, 450));
      mo.disconnect();
      let added = 0;
      for (const x of v.getElementsByTagName('*')) if (!x.__rrOld) added++;
      return { ms: last ? last - t0 : 0, added };
    }, sel);
  const med = a => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  const rows = [];
  for (const [id, name] of list)
    for (const view of ['', 'witcher']) {
      const vn = view ? 'Новый' : 'Старый';
      const opens = [];
      for (let i = 0; i < (MEASURE ? 5 : 1); i++) opens.push(await open(id, view));
      const R = {};
      for (const [k, sel] of [
        ['± ЕЖ', '.shead [data-qhp="hpLost|1"]'],
        ['галочка «на токене»', '#cv [data-gresbar="0"]'],
        ['± ресурса', '#cv [data-gres="0|-1"]'],
      ]) {
        // раздел с ресурсами: в «Новом» — та страница, где есть ресурс; в «Старом» — первая вкладка
        const a = [];
        for (let i = 0; i < (MEASURE ? 10 : 2); i++) {
          const r = await act(sel);
          if (r) a.push(r);
        }
        R[k] = a.length ? { ms: med(a.map(x => x.ms)), added: med(a.map(x => x.added)) } : null;
      }
      rows.push({ name, vn, open: med(opens), R });
    }
  for (const r of rows)
    console.log(
      `${r.name} · ${r.vn}: открытие ${r.open} мс; ` +
        Object.entries(r.R)
          .map(([k, v]) => `${k}: ${v ? v.ms.toFixed(0) + ' мс, новых элементов ' + v.added : 'нет на экране'}`)
          .join('; ')
    );
  // проверки (без --measure): после правки число новых элементов мало
  if (!MEASURE)
    for (const r of rows)
      for (const [k, v] of Object.entries(r.R))
        if (v) ok(v.added < 60, `${r.name} · ${r.vn} · ${k}: новых элементов ${v.added} (меньше 60)`);
  // меню «⋯» (какие вкладки показывать) и фокус не трогаются правкой: тот же узел, то же состояние
  for (const view of ['', 'witcher']) {
    await open('rr-heavy', view);
    const r = await p.evaluate(async () => {
      const m = document.querySelector('#cv details.stabs-m, #cv .wv-nav details');
      // меню открывает пользователь: щелчок по «⋯»
      if (m) m.querySelector('summary').click();
      await new Promise(r => setTimeout(r, 100));
      const box = document.querySelector('#cv [data-gresbar="0"]');
      const sh = document.querySelector('.shead');
      const keep = [...document.querySelectorAll('#cv *')].slice(0, 400);
      // щелчок мимо открытого меню закрывает его (ui-common.js, так задумано) — проверяется перерисовка, а не щелчок мимо:
      // до общего обработчика документа событие не доходит
      const stop = e => e.stopPropagation();
      document.body.addEventListener('click', stop, { once: true });
      box.click();
      await new Promise(r => setTimeout(r, 300));
      const m2 = document.querySelector('#cv details.stabs-m, #cv .wv-nav details'),
        open2 = !!(m2 && m2.open);
      document.querySelector('.shead [data-qhp="hpLost|1"]').focus();
      document.querySelector('.shead [data-qhp="hpLost|1"]').click();
      await new Promise(r => setTimeout(r, 300));
      return {
        menu: !m || (m === m2 && open2),
        hasMenu: !!m,
        same: keep.filter(x => x.isConnected).length / keep.length,
        focus: document.activeElement && document.activeElement.matches('.shead [data-qhp="hpLost|1"]'),
        head: sh === document.querySelector('.shead') || !!document.querySelector('.shead'),
      };
    });
    const vn = view ? 'Новый' : 'Старый';
    ok(r.menu, `${vn}: меню «⋯» ${r.hasMenu ? 'осталось тем же и открытым' : 'нет на экране'} после галочки «на токене»`);
    ok(r.same > 0.97, `${vn}: прежние узлы листа на месте (${Math.round(r.same * 100)}%)`);
    ok(r.focus, `${vn}: фокус остался на кнопке «+» ЕЖ`);
  }
  ok(!errs.length, 'без ошибок страницы ' + errs.join('; '));
  await b.close();
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
