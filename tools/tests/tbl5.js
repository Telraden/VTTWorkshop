// Стол, аудит 0.043: мини-лист при смене выбора (правый щелчок по другому токену), русские атаки и урон в мини-листе GURPS,
// без двойных чувств и без Палаша в «Зарядах»; заготовки «@…@» в шпаргалке техник; список токенов сцены с клавиатуры
// (Enter — выбор, стрелки — сдвиг, Shift+F10 — меню), текущий ход в трекере — aria-current; «Начать бой» сразу дает ход;
// Delete и Ctrl+Z — понятные сообщения; телефон 390: нижняя шторка не выше половины, с ручкой, прячется при «Добавить на сцену».
// Запуск (нужен сервер на 8765): node tools/tests/tbl5.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const watch = p => {
    p.on('pageerror', e => errs.push('PE ' + e.message));
    p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push('CE ' + m.text()));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
  };
  // персонажи: GURPS с Палашом и навыком, АвПП
  const chars = p =>
    p.evaluate(async () => {
      for (const [id, name, sys] of [
        ['t5g', 'Гурпс', 'gurps4'],
        ['t5a', 'Авпп', 'avpp'],
      ]) {
        const S = await Sys.get(sys),
          E = Sys.eng(S),
          c = { id, name, system: sys, data: E.blank ? E.blank(S) : {} };
        c.data.equip = c.data.equip || [];
        c.data.skills = c.data.skills || [];
        E.take(S, c, { raw: S.lib.equipment.find(x => x.name === 'Broadsword'), type: 'item' });
        E.take(S, c, { raw: S.lib.skills.find(x => x.name === 'Broadsword'), type: 'skill' });
        c.data.skills[c.data.skills.length - 1].points = 4;
        await api.charSave(c);
      }
    });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  watch(p);
  const dbg = f => p.evaluate(f);
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const d = VTT.Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.left + d.view.x + x * d.view.s, r.top + d.view.y + y * d.view.s];
      },
      [x, y]
    );
  const tokAt = async name => {
    const [x, y, s] = await p.evaluate(n => {
      const t = VTT.Table._dbg().sc.tokens.find(q => q.name === n);
      return [t.x, t.y, t.size || 1];
    }, name);
    return at(x + (s * 70) / 2, y + (s * 70) / 2);
  };
  const tab = async k => {
    if (!(await p.$eval(`[data-tpane="${k}"]`, x => !x.hidden))) await p.click(`[data-ttab="${k}"]`);
    await p.waitForTimeout(150);
  };
  const toast = () => p.$eval('#toast', x => x.textContent).catch(() => '');
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await chars(p);
    await p.evaluate(async () => {
      await VTT.go('table');
    });
    await p.waitForTimeout(1400);
    await p.click('[data-tui="left"]');
    await p.click('[data-taddc="t5g"]');
    await p.click('[data-tui="left"]').catch(() => {});
    if (await p.$eval('.tb-l', x => x.hidden)) await p.click('[data-tui="left"]');
    await p.click('[data-taddc="t5a"]');
    await p.evaluate(() => {
      const L = VTT.Table._dbg().sc.tokens;
      L.find(t => t.name === 'Гурпс').x = 280;
      L.find(t => t.name === 'Гурпс').y = 280;
      L.find(t => t.name === 'Авпп').x = 700;
      L.find(t => t.name === 'Авпп').y = 280;
      VTT.Table.kit.draw();
    });
    if (!(await p.$eval('.tb-l', x => x.hidden))) await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);

    // ---------- 1: мини-лист идет за выбором ----------
    await p.mouse.click(...(await tokAt('Гурпс')));
    // щелчок только выбирает (0.047a); открытый мини-лист дальше идет за выбором
    await p.evaluate(() => VTT.Table.kit.mini.open(VTT.Table._dbg().ts.sel));
    await p.waitForSelector('.mns');
    await p.waitForTimeout(600);
    ok('мини-лист открыт на GURPS', /Гурпс/.test(await p.textContent('.mns .mns-nm')));
    await p.mouse.click(...(await tokAt('Авпп')), { button: 'right' });
    await p.waitForTimeout(700);
    ok('правый щелчок по АвПП — мини-лист переходит на АвПП', /Авпп/.test(await p.textContent('.mns .mns-nm')));
    const over = await p.evaluate(() => {
      const h = document.querySelector('.tb-hud'),
        m = document.querySelector('.mns');
      if (!h || !m) return 'нет меню или окна';
      // меню целиком: квадрат у токена, колонки и полоски вокруг
      const R = [h, ...h.querySelectorAll('.hud-col, .hud-bar')].map(x => x.getBoundingClientRect()),
        a = {
          left: Math.min(...R.map(x => x.left)),
          right: Math.max(...R.map(x => x.right)),
          top: Math.min(...R.map(x => x.top)),
          bottom: Math.max(...R.map(x => x.bottom)),
        },
        r = m.getBoundingClientRect();
      if (!window.__t5) window.__t5 = JSON.stringify({ a, r: [r.left, r.top, r.right, r.bottom] });
      return (
        Math.max(0, Math.min(a.right, r.right) - Math.max(a.left, r.left)) *
        Math.max(0, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top))
      );
    });
    ok('круговое меню не ложится на мини-лист', over === 0, String(over) + ' ' + (await p.evaluate(() => window.__t5)));
    await p.keyboard.press('Escape');
    await p.mouse.click(...(await tokAt('Гурпс')));
    await p.waitForTimeout(700);
    // гибридный вид: атаки по-русски, урон через «к»
    await p.selectOption('.mns [data-mnsmodesel]', 'hybrid');
    await p.waitForTimeout(800);
    const atk = await p.$$eval('.mns .qw-arow', L => L.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
    ok('атаки в мини-листе по-русски', atk.some(t => /Палаш/.test(t)) && !atk.some(t => /Broadsword|Punch/.test(t)), atk.join(' | '));
    ok(
      'урон в мини-листе — «к» и тип по-русски',
      atk.some(t => /\dк/.test(t)) && !atk.some(t => /\d d|\dd[+-]?\d* (cr|cut|imp)/.test(t)),
      atk.join(' | ')
    );
    ok(
      'одна строка вкладок: вид листа — список в шапке',
      !!(await p.$('.mns .mns-h [data-mnsmodesel]')) && !(await p.$('.mns .mns-tabs [data-mnsmode]'))
    );
    const order = await p.evaluate(() => {
      const m = document.querySelector('.mns .mns-b'),
        h = m.querySelector('.mns-head'),
        tg = [...m.querySelectorAll('summary, h4')].find(x => /Цель и атака/.test(x.textContent));
      return h && tg ? !!(h.compareDocumentPosition(tg) & Node.DOCUMENT_POSITION_FOLLOWING) && !m.querySelector('.mns-head .sh-rl') : null;
    });
    ok('«Цель и атака» сразу под ЕЖ/ЕУ, броски — ниже', order === true, String(order));
    const senses = await p.$$eval(
      '.mns .mns-b button',
      L =>
        L.filter(x => /^Слух/.test(x.textContent.trim())).length +
        L.filter(x => x.closest('.qm-grid') && /Слух/.test(x.closest('.qm-c').textContent)).length
    );
    ok('чувства не повторяются', senses === 1, String(senses));
    const charges = await p.$$eval('.mns .qm-eq', L => L.map(x => x.textContent));
    ok('Палаш не в «Зарядах и количестве»', !charges.some(t => /Палаш|Broadsword/.test(t)), charges.join(' | '));

    // ---------- 2: шпаргалка — заготовки GCS по-русски ----------
    await tab('combat');
    await p.click('.tb-cb [data-qol="cheat"]');
    await p.waitForSelector('.cs-win [data-cs="tech"]', { state: 'attached', timeout: 8000 });
    const raw = await p.$eval('.cs-win [data-cs="tech"]', t => (t.textContent.match(/@[^@]+@/g) || []).slice(0, 3));
    ok('в «Техниках» нет «@…@»', !raw.length, raw.join(', '));
    ok('«боевой навык» в столбце «От навыка»', /боевой навык/.test(await p.$eval('.cs-win [data-cs="tech"]', t => t.textContent)));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);

    // ---------- список токенов с клавиатуры ----------
    await p.evaluate(() => document.querySelector('.mns [data-mnsx]') && document.querySelector('.mns [data-mnsx]').click());
    await p.mouse.click(...(await at(1200, 1000)));
    await tab('token');
    await p.waitForSelector('[data-ttokpick]');
    const names = await p.$$eval('[data-ttokpick]', L => L.map(x => x.textContent.trim()));
    ok('без выбора во «Выбранном» — список токенов', names.includes('Гурпс') && names.includes('Авпп'), names.join(', '));
    const id = await dbg(() => VTT.Table._dbg().sc.tokens.find(t => t.name === 'Авпп').id);
    await p.focus(`[data-ttokpick="${id}"]`);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    ok('Enter выбирает токен', (await dbg(() => (VTT.Table._dbg().ts.sel || {}).name)) === 'Авпп');
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    const x0 = await dbg(() => VTT.Table._dbg().sc.tokens.find(t => t.name === 'Авпп').x);
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(200);
    ok('стрелка двигает выбранный', (await dbg(() => VTT.Table._dbg().sc.tokens.find(t => t.name === 'Авпп').x)) > x0);
    await p.evaluate(() => (VTT.Table._dbg().ts.sel = null));
    await p.evaluate(() => VTT.Table.kit.panel());
    await p.waitForTimeout(200);
    await p.focus(`[data-ttokpick="${id}"]`);
    await p.keyboard.press('Shift+F10');
    await p.waitForTimeout(400);
    ok('Shift+F10 — круговое меню токена', !!(await p.$('.tb-hud')));
    await p.keyboard.press('Escape');

    // ---------- бой: сразу ход, aria-current, журнал во вкладке «Бой» ----------
    await tab('combat');
    await p.click('[data-tcstart]');
    await p.waitForTimeout(300);
    ok('«Начать бой» сразу дает ход', !!(await dbg(() => VTT.Table._dbg().sc.combat.active)));
    ok('текущий ход в трекере — aria-current', (await p.$$('.tb-ct li[aria-current="true"]')).length === 1);
    const rowH = await p.$eval('.tb-ct li', x => x.getBoundingClientRect().height);
    ok('строка трекера не выше 52 px', rowH <= 52, String(Math.round(rowH)));
    ok('настройки боя свернуты после начала', !(await p.$eval('.tb-ct-set', d => d.open)));
    await p.click('[data-tcend]');
    await p.waitForTimeout(300);

    // ---------- Delete и Ctrl+Z ----------
    await p.mouse.click(...(await tokAt('Авпп')));
    await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector('.mns [data-mnsx]') && document.querySelector('.mns [data-mnsx]').click());
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Delete');
    await p.waitForTimeout(300);
    ok('Delete — «Токен удален — Ctrl+Z вернуть»', /Токен удален — Ctrl\+Z вернуть/.test(await toast()), await toast());
    await p.waitForTimeout(900);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(400);
    ok('Ctrl+Z — «Отменено: удаление токена»', /Отменено: удаление токена/.test(await toast()), await toast());
    ok('токен вернулся', await dbg(() => VTT.Table._dbg().sc.tokens.some(t => t.name === 'Авпп')));
  } catch (e) {
    errs.push(
      'THROW ' +
        e.message.replace(/\s+/g, ' ').slice(0, 600) +
        ' @' +
        [...(e.stack || '').matchAll(/tbl5\.js:(\d+)/g)].map(m => m[1]).join(',')
    );
  }

  // ---------- телефон 390: нижняя шторка ----------
  const q = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  watch(q);
  await q.goto(BASE);
  await q.evaluate(() => localStorage.clear());
  await q.reload();
  await q.waitForTimeout(1200);
  try {
    await chars(q);
    await q.evaluate(() => VTT.go('table'));
    await q.waitForTimeout(1400);
    // вкладка «Настройки стола» — длинная: шторка развернута и упирается в свой предел
    if (!(await q.$eval('[data-tpane="settings"]', x => !x.hidden))) await q.click('[data-ttab="settings"]');
    await q.waitForTimeout(300);
    ok('шторка развернута', await q.$eval('[data-tpane="settings"]', x => !x.hidden));
    const sh = await q.evaluate(() => {
      const s = document.querySelector('.tb-side').getBoundingClientRect(),
        c = document.querySelector('.tb').getBoundingClientRect();
      return {
        s: Math.round(s.height),
        c: Math.round(c.height),
        grip: !!document.querySelector('.tb-grip') && getComputedStyle(document.querySelector('.tb-grip')).display !== 'none',
      };
    });
    ok('шторка не выше 45% стола', sh.s <= sh.c * 0.45, JSON.stringify(sh));
    ok('у шторки есть ручка', sh.grip);
    const hdr = await q.$eval('header.top', h => Math.round(h.getBoundingClientRect().height));
    ok('шапка приложения на столе — одна строка', hdr <= 56, String(hdr));
    await q.click('[data-tui="left"]');
    await q.waitForTimeout(300);
    const st = await q.evaluate(() => {
      const s = document.querySelector('.tb-side'),
        l = document.querySelector('.tb-l').getBoundingClientRect(),
        r = document.querySelector('.tb-rail').getBoundingClientRect();
      return { side: getComputedStyle(s).display, lLeft: Math.round(l.left), railR: Math.round(r.right) };
    });
    ok('при «Добавить на сцену» шторка спрятана', st.side === 'none', JSON.stringify(st));
    ok('«Добавить на сцену» правее колонки инструментов', st.lLeft >= st.railR, JSON.stringify(st));
    await q.click('[data-taddc="t5g"]');
    await q.waitForTimeout(400);
    if (await q.$eval('.tb-l', x => x.hidden)) await q.click('[data-tui="left"]');
    await q.waitForTimeout(200);
    await q.click('[data-taddc="t5a"]');
    await q.waitForTimeout(400);
    const vis = await q.evaluate(() => {
      const { view, sc } = VTT.Table._dbg(),
        cv = document.querySelector('.tb-cv').getBoundingClientRect(),
        s = document.querySelector('.tb-side').getBoundingClientRect();
      return sc.tokens.map(t => {
        const sy = cv.top + view.y + (t.y + 35) * view.s;
        return Math.round(sy) < Math.round(s.top || cv.bottom);
      });
    });
    ok('новые токены выше шторки', vis.length === 2 && vis.every(Boolean), JSON.stringify(vis));
  } catch (e) {
    errs.push(
      'THROW390 ' +
        e.message.replace(/\s+/g, ' ').slice(0, 600) +
        ' @' +
        [...(e.stack || '').matchAll(/tbl5\.js:(\d+)/g)].map(m => m[1]).join(',')
    );
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
