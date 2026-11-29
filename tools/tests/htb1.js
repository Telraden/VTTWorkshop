// Стол 0.037: панель быстрых действий внизу (как панель макросов Foundry).
// Броски с полного листа каждой системы (GURPS, АвПП, D&D, PF2e, FoM2) перетаскиваются на ячейку, клавиша 1…0 повторяет тот же бросок в чат;
// свой бросок, макрос из команд чата, запись чата на ячейке, очистка, наборы (колесо, Shift+цифра), сохранение после перезагрузки.
// Лист в отдельном окне: в браузере окно открывается как вкладка (?tab=…), перетаскивание между окнами браузер не дает —
// здесь проверяется, что бросок с листа, открытого в другом окне, приходит в чат стола (общий канал чата).
// Запуск (нужен сервер на 8765): node tools/tests/htb1.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e =>
    errs.push(
      'PE ' +
        e.message +
        ' @ ' +
        String(e.stack || '')
          .split('\n')
          .slice(1, 6)
          .join(' < ')
    )
  );
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const msgs = () =>
    p.evaluate(() => VTT.Chat.msgs.map(m => ({ kind: m.kind, title: m.title || '', text: m.text || '', who: m.who || '' })));
  const lastTitle = async () => {
    const L = await msgs();
    return L.length ? L[L.length - 1] : {};
  };
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  // перетащить кнопку броска (по селектору) на ячейку: dragstart на кнопке, данные сохраняются в окне до перехода на стол
  const grab = sel =>
    p.evaluate(s => {
      const btn = document.querySelector(s);
      if (!btn) return null;
      btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      const dt = new DataTransfer();
      btn.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true }));
      window.__hot = dt.getData('text/vtt-hot');
      return window.__hot;
    }, sel);
  const dropTo = i =>
    p.evaluate(i => {
      const dt = new DataTransfer();
      dt.setData('text/vtt-hot', window.__hot);
      const slot = document.querySelector(`[data-hslot="${i}"]`);
      slot.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      slot.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, i);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.evaluate(() => api.kvSet('hotbar', null));
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    // ---------- персонажи всех систем ----------
    const ids = await p.evaluate(async () => {
      const out = {};
      for (const [sys, name] of [
        ['gurps4', 'Гурпс'],
        ['avpp', 'Авпп'],
        ['dnd2024', 'Днд'],
        ['pf2e', 'Пф'],
        ['fom2', 'Фейт'],
      ]) {
        // как в tbl1: пустой персонаж движка системы (без мастера создания)
        const S = await VTT.Sys.get(sys),
          E = VTT.Sys.eng(S),
          c = { id: 'h-' + sys, name, system: sys, data: E && E.blank ? E.blank(S) : {} };
        await api.charSave(c);
        out[sys] = c.id;
      }
      return out;
    });
    ok('созданы персонажи пяти систем', Object.values(ids).filter(Boolean).length === 5, JSON.stringify(ids));
    const SEL = 'button[data-wroll], button[data-gdmg], button[data-roll], button[data-pr]';
    const got = {};
    let slot = 0;
    for (const [sys, id] of Object.entries(ids)) {
      await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet', char: null }), id);
      await p.waitForTimeout(1200);
      // у FoM2 броски навыков — на своей вкладке листа: перебираем вкладки, пока не найдется кнопка броска
      for (let i = 0; i < 8 && !(await p.$(`#cv ${SEL.split(', ').join(', #cv ')}`)); i++) {
        const tabs = await p.$$('#cv [data-ptab]');
        if (!tabs[i]) break;
        await tabs[i].click();
        await p.waitForTimeout(300);
      }
      // кнопка броска: у PF2e — спасбросок (у КД броска нет, только разбор)
      const PF = '#cv button[data-pr^="save:"], #cv button[data-pr="per"], #cv button[data-pr="init"]';
      const j = await grab((await p.$(PF)) ? PF : `#cv ${SEL.split(', ').join(', #cv ')}`);
      ok(`${sys}: с листа перетаскивается кнопка броска`, !!j, String(j).slice(0, 90));
      if (!j) continue;
      got[sys] = { slot, payload: JSON.parse(j) };
      await p.evaluate(() => VTT.go('table'));
      await p.waitForTimeout(1100);
      await dropTo(slot);
      await p.waitForTimeout(200);
      ok(`${sys}: бросок лег на ячейку ${slot + 1}`, await p.evaluate(i => !!VTT.Hotbar.slot(i), slot));
      slot++;
    }
    // ---------- клавиши 1…5 повторяют броски ----------
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1100);
    for (const [sys, g] of Object.entries(got)) {
      await blur();
      const n0 = (await msgs()).length;
      await p.keyboard.press(String(g.slot + 1));
      await p.waitForTimeout(400);
      // PF2e: как на листе — окно модификаторов, бросок кнопкой
      if (await p.$('#mdl [data-prgo]')) {
        await p.click('#mdl [data-prgo]');
        await p.waitForTimeout(300);
      }
      const L = await msgs(),
        m = L[L.length - 1] || {},
        want = g.payload.spec ? g.payload.spec.title : g.payload.name;
      ok(
        `${sys}: клавиша ${g.slot + 1} — тот же бросок в чате`,
        L.length === n0 + 1 && m.kind === 'roll' && (!want || String(m.title).includes(String(want).replace(/^.*?:\s*/, ''))),
        `${m.title} / ${want}`
      );
    }
    // щелчок по ячейке — то же самое
    const n1 = (await msgs()).length;
    await p.click('[data-hslot="0"]');
    await p.waitForTimeout(300);
    ok('щелчок по ячейке повторяет бросок', (await msgs()).length === n1 + 1);

    // ---------- свой бросок ----------
    await p.click('[data-hslot="7"]', { button: 'right' });
    await p.click('#hotm [data-hk="roll"]');
    await p.fill('[data-hr="name"]', 'Проверка 2d6');
    await p.fill('[data-hr="expr"]', '2d6+1');
    await p.click('[data-hrok]');
    await blur();
    await p.keyboard.press('8');
    await p.waitForTimeout(300);
    ok('свой бросок: название и формула', /Проверка 2d6/.test((await lastTitle()).title));

    // ---------- макрос ----------
    await p.click('[data-hslot="8"]', { button: 'right' });
    await p.click('#hotm [data-hk="mac"]');
    await p.fill('[data-hm="name"]', 'Меч');
    await p.fill('[data-hm="text"]', '/r 1d20+5 удар\n/me достает меч');
    await p.click('[data-hmok]');
    await blur();
    const n2 = (await msgs()).length;
    await p.keyboard.press('9');
    await p.waitForTimeout(500);
    const L2 = (await msgs()).slice(n2);
    ok(
      'макрос: обе строки выполнены',
      L2.length === 2 && L2[0].kind === 'roll' && /удар/.test(L2[0].title) && L2[1].kind === 'me' && /достает меч/.test(L2[1].text),
      JSON.stringify(L2)
    );
    ok('макрос: в ячейке название', /Меч/.test(await p.textContent('[data-hslot="8"]')));
    // изменить макрос
    await p.click('[data-hslot="8"]', { button: 'right' });
    await p.click('#hotm [data-hk="mac"]');
    ok('изменить макрос: текст в окне', /достает меч/.test(await p.inputValue('[data-hm="text"]')));
    await p.fill('[data-hm="text"]', '/ooc пауза');
    await p.click('[data-hmok]');
    await blur();
    await p.keyboard.press('9');
    await p.waitForTimeout(300);
    ok('измененный макрос выполняется', (await lastTitle()).kind === 'ooc');

    // ---------- запись чата на ячейку ----------
    await p.click('[data-ttab="chat"]');
    await p.waitForTimeout(300);
    await p.evaluate(() => {
      const li = [...document.querySelectorAll('.tb-pchat [data-chmsg]')].find(x => /удар/.test(x.textContent));
      const dt = new DataTransfer();
      li.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      window.__hot = dt.getData('text/vtt-hot');
    });
    await dropTo(9);
    const s9 = await p.evaluate(() => VTT.Hotbar.slot(9));
    ok('запись чата легла макросом', s9 && s9.kind === 'macro' && /^\/r 1d20\+5/.test(s9.text), JSON.stringify(s9));
    await blur();
    await p.keyboard.press('0');
    await p.waitForTimeout(300);
    ok('макрос из записи чата бросает', /удар/.test((await lastTitle()).title));

    // ---------- очистить ----------
    await p.click('[data-hslot="7"]', { button: 'right' });
    await p.click('#hotm [data-hk="clr"]');
    ok('ячейка очищена', !(await p.evaluate(() => VTT.Hotbar.slot(7))));

    // ---------- наборы ----------
    await blur();
    await p.keyboard.press('Shift+3');
    await p.waitForTimeout(200);
    ok('Shift+3 — набор 3', (await p.textContent('.hot-set b')).trim() === '3');
    ok('в наборе 3 ячейки пусты', !(await p.evaluate(() => VTT.Hotbar.slot(0))));
    await p.hover('.hot-cells');
    await p.mouse.wheel(0, 100);
    await p.waitForTimeout(200);
    ok('колесо — следующий набор', (await p.textContent('.hot-set b')).trim() === '4');
    await p.click('[data-hset="-1"]');
    await p.click('[data-hset="-1"]');
    await p.click('[data-hset="-1"]');
    ok('▲ возвращает к набору 1', (await p.textContent('.hot-set b')).trim() === '1');
    ok('±0 к броску — в начале панели', !!(await p.$('.tb-hot [data-thbsk]')));

    // ---------- после перезагрузки ----------
    await p.waitForTimeout(400);
    await p.reload();
    await p.waitForTimeout(1200);
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1200);
    ok(
      'после перезагрузки ячейки на месте',
      /Меч/.test(await p.textContent('[data-hslot="8"]')) && (await p.evaluate(() => !!VTT.Hotbar.slot(0)))
    );

    // ---------- лист в отдельном окне: бросок приходит в чат стола ----------
    const pop = await ctx.newPage();
    pop.on('pageerror', e => errs.push('POP ' + e.message));
    await pop.goto(BASE + '?tab=' + encodeURIComponent(JSON.stringify({ view: 'char', charId: ids.gurps4, tab: 'sheet' })));
    await pop.waitForTimeout(1800);
    const t0 = (await msgs()).length;
    const pj = await pop.evaluate(s => {
      const btn = document.querySelector(s);
      if (!btn) return null;
      const dt = new DataTransfer();
      btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      btn.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const j = dt.getData('text/vtt-hot');
      btn.click();
      return j;
    }, '#cv button[data-wroll], #cv button[data-gdmg]');
    await p.waitForTimeout(800);
    ok('лист в другом окне: кнопка перетаскивается', !!pj);
    ok('лист в другом окне: бросок пришел в чат стола', (await msgs()).length > t0);
    await pop.close();
  } catch (e) {
    errs.push('THROW ' + e.message.split('\n')[0]);
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
