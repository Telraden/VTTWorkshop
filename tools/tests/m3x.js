// обезьяна-2: кнопки (в т.ч. в окнах), поля ввода, списки, галочки; ширина из аргумента
const { chromium } = require('playwright');
const W = Number(process.argv[2] || 1440);
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: W, height: W > 800 ? 900 : 844 } })).newPage();
  const errs = [];
  let ctx = '';
  p.on('pageerror', e => {
    const m = ctx + ' :: ' + e.message + ' @' + (e.stack || '').split('\n')[1];
    errs.push(m);
    console.log('PE', m);
  });
  p.on('crash', () => {
    errs.push('CRASH ' + ctx);
    console.log('CRASH', ctx);
  });
  b.on('disconnected', () => console.log('BROWSER GONE', ctx, JSON.stringify(process.memoryUsage().rss)));
  p.on('close', () => {
    console.log('CLOSED at', ctx);
  });
  // окна подтверждения (askOk под Playwright — системный confirm): какие открывались за прогон
  const asked = new Set();
  p.on('dialog', d => {
    if (d.type() === 'confirm') asked.add(d.message().replace(/\d+/g, 'N').slice(0, 90));
    d.accept('Тест');
  });
  p.on('console', m => {
    if (m.type() === 'error') errs.push('CE ' + m.text().slice(0, 200));
  });
  await p.goto('http://localhost:8765/index.html?nodbg=1');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    VTT.askText = async (t, d) => d || 'Тест';
    window.print = () => {};
    api.imgPick = async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      c.getContext('2d').fillRect(0, 0, 30, 30);
      return c.toDataURL();
    };
    api.saveText = async () => null;
    api.saveDataUrl = async () => null;
    api.charExport = async () => null;
  });
  p.setDefaultTimeout(1500);
  const SKIP =
    /Удалить|delete|Закончить бой|Закрыть|Отменить последний|Восстановить|Резервн|Открыть папку|Из файла|Импорт|Книга из файла|Установить|Архив|Папку|Своя картинка|Сбросить разведанное|Очистить журнал|Новая сцена|Окно игроков|Сделать копию|Копия/i;
  const VIS = `b=>b.offsetParent&&!b.closest('header')&&!b.closest('#dice')&&!b.closest('#quick')`;
  async function fields() {
    await p.evaluate(() => {
      const vis = x => x.offsetParent && !x.closest('header') && !x.closest('#quick');
      let n = 0;
      for (const el of [...document.querySelectorAll('input,select,textarea')].filter(vis)) {
        if (n++ > 25) break;
        try {
          if (el.type === 'checkbox' || el.type === 'radio') {
            el.click();
            continue;
          }
          if (el.type === 'file' || el.type === 'color' || (el.type === 'range' && Math.random() < 0.5)) continue;
          if (el.tagName === 'SELECT') {
            if (el.options.length > 1) {
              el.selectedIndex = Math.min(1, el.options.length - 1);
            }
          } else el.value = el.type === 'number' ? '3' : el.type === 'date' ? '2026-11-21' : 'Тест 1';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) {}
      }
    });
    await p.waitForTimeout(150);
  }
  async function monkey(name, max = 60) {
    const seen = new Set();
    for (let i = 0; i < max; i++) {
      const inModal = await p.$('#mdl');
      const scope = inModal ? '#mdl ' : '';
      const list = await p.$$eval(
        scope + 'button:not([disabled])',
        (bs, v) => {
          const f = eval(v);
          return bs.filter(f).map((b, i) => ({
            i,
            t:
              (b.textContent || '').trim().slice(0, 40) +
              '|' +
              Object.keys(b.dataset).join(',') +
              '|' +
              Object.values(b.dataset).join(',').slice(0, 20),
          }));
        },
        VIS
      );
      const nx = list.find(x => !seen.has(x.t) && !SKIP.test(x.t));
      if (!nx) {
        if (inModal) {
          await p.evaluate(() => {
            const m = document.querySelector('#mdl');
            m && m.remove();
          });
          continue;
        }
        break;
      }
      seen.add(nx.t);
      ctx = name + (inModal ? ' [modal]' : '') + ' [' + nx.t + ']';
      require('fs').appendFileSync(__dirname + '/m3.trace', ctx + '\n');
      try {
        await p.$$eval(
          scope + 'button:not([disabled])',
          (bs, a) => {
            const f = eval(a.v);
            const v = bs.filter(f);
            v[a.i] && v[a.i].click();
          },
          { i: nx.i, v: VIS }
        );
        await p.waitForTimeout(140);
      } catch (e) {}
      if (i % 7 === 3) {
        ctx = name + ' [fields]';
        await fields();
      }
      await p.evaluate(() => {
        const d = document.querySelector('#dice');
        if (d) d.hidden = true;
      });
    }
    await p.evaluate(() => {
      const m = document.querySelector('#mdl');
      m && m.remove();
    });
  }
  const go = async sel => {
    ctx = 'nav ' + sel;
    try {
      await p.evaluate(() => {
        const m = document.querySelector('#mdl');
        m && m.remove();
        // свои окна ввода (askForm, util-base.js: «Свой предмет» и др.) — «Отмена», иначе фон под ними неактивен (inert)
        document.querySelectorAll('.mdl.ask [data-ask="0"]').forEach(b => b.click());
        // окна выбора «Загрузить несколько», «Персонаж уже есть» и др. (home.js choose) остаются, пока не отвечено
        document.querySelectorAll('.hchoose').forEach(o => o.remove());
        const d = document.querySelector('#dice');
        if (d) d.hidden = true;
        const k = document.querySelector('#bsk');
        k && k.remove();
        // тур по программе («Показать тур») закрывает собой весь экран: пропустить его, иначе переход не нажмется
        const t = document.querySelector('.tour [data-tour="skip"]');
        t && t.click();
        // окна правки записи и шаблонов GURPS (gurps-edit.js, gurps-templates.js) тоже лежат поверх всего экрана
        document.querySelectorAll('.gx-ov').forEach(o => (o._cancel ? o._cancel() : o.remove()));
        document.querySelectorAll('.gx-ov').forEach(o => o.remove());
      });
      await p.click('#goHome');
      await p.waitForTimeout(250);
      // главная — общее меню (app-menu.js): плитка видна в своем разделе («Стол» и «Сеть» — в «Играть», лор — «Мир»
      // открывается сразу); «Настройки» — значок шестерни в шапке; «Системы и пакеты» плитки на главной не имеют
      if (sel === '[data-go="about"]') {
        // 17.12.2026: на узком экране (до 700 px) шестерня может уйти в «⋯» в конце ряда шапки (menu-row1.js) — тогда через «⋯»
        const sb = p.locator('#setBtn').first();
        if (await sb.isVisible()) await sb.click();
        else {
          await p.click('[data-mnuovf]');
          await p.locator('.mnu-bmenu [role=menuitem]', { hasText: 'Настройки' }).first().click();
        }
      } else if (sel === '[data-go2="systems"]') await p.evaluate(() => VTT.go('systems'));
      else {
        const g = /data-go2="(\w+)"/.exec(sel),
          s = g
            ? { table: 'play', lore: 'world', net: 'play' }[g[1]] || 'tools'
            : sel === '#hComp'
              ? 'comp'
              : /builder|data-foe/.test(sel)
                ? 'tools'
                : '';
        if (s) await p.click(`[data-mnuhsec="${s}"]`);
        if (s !== 'world') await p.click(sel);
      }
      await p.waitForTimeout(900);
    } catch (e) {
      errs.push(
        'NAV ' +
          sel +
          ' ' +
          e.message.split('\n')[0] +
          // кто перекрыл кнопку: строка «… intercepts pointer events» из журнала Playwright
          ' ' +
          (e.message.match(/<.*intercepts pointer events/) || [''])[0] +
          JSON.stringify(
            await p
              .evaluate(() => ({
                view: (window.VTT || window).state.view,
                home: !!document.querySelector('#hComp'),
                ls: JSON.stringify(localStorage).length,
                html: document.querySelector('#view').innerHTML.slice(0, 300),
              }))
              .catch(x => String(x))
          )
      );
    }
  };
  for (const sys of process.argv[3] ? process.argv[3].split(',') : ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e']) {
    await go('[data-pick="new"]');
    try {
      await p.click(`[data-sysgo="${sys}"]`);
    } catch (e) {}
    await p.waitForTimeout(2200);
    for (const tab of ['wizard', 'sheet', 'texts', 'chron', 'layout', 'export']) {
      ctx = sys + ' tab ' + tab;
      try {
        await p.click(`[data-tab="${tab}"]`);
        await p.waitForTimeout(700);
      } catch (e) {
        continue;
      }
      if (tab === 'wizard') {
        const steps = await p.$$eval('.wz-s', b => b.map(x => x.dataset.step));
        for (const s of steps) {
          try {
            await p.click(`.wz-s[data-step="${s}"]`);
            await p.waitForTimeout(400);
          } catch (e) {}
          await monkey(sys + ' wz ' + s, 30);
        }
      } else if (tab === 'sheet') {
        const st = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
        for (const s of st) {
          try {
            await p.click(`.stabs [data-ptab="${s}"]`);
            await p.waitForTimeout(300);
          } catch (e) {}
          await monkey(sys + ' sheet ' + s, 35);
        }
      } else await monkey(sys + ' ' + tab, 40);
    }
    for (const a of ['choices', 'dlevel', 'grow', 'next', 'undo', 'redo']) {
      ctx = sys + ' act ' + a;
      try {
        await p.click(`[data-act="${a}"]`, { timeout: 700 });
        await p.waitForTimeout(400);
        await monkey(sys + ' act ' + a, 15);
      } catch (e) {}
    }
    try {
      ctx = sys + ' quick';
      await p.keyboard.press('Control+b');
      await p.waitForTimeout(600);
      const q = await p.$$('#quick button');
      for (const x of q.slice(0, 12)) {
        try {
          await x.click({ timeout: 400 });
          await p.waitForTimeout(100);
        } catch (e) {}
      }
    } catch (e) {}
    await p.evaluate(() => {
      const q = document.querySelector('#quick');
      if (q) {
        const x = q.querySelector('[data-qx]');
        x ? x.click() : q.remove();
      }
    });
  }
  for (const v of [
    '[data-go2="table"]',
    '[data-go2="lore"]',
    '[data-go2="tokens"]',
    '[data-go2="mass"]',
    '[data-go2="gurps"]',
    '[data-go2="systems"]',
    '[data-go="about"]',
    // компендиум — лупа строки поиска в шапке (плитки «Правила» в меню больше нет)
    '#compBtn',
  ]) {
    await go(v);
    await monkey(v, 70);
  }
  await go('[data-go2="lore"]');
  try {
    await p.click('[data-lnb="campaign"]');
    await p.click('[data-lchron]');
    await p.waitForTimeout(500);
  } catch (e) {}
  const secs = await p.$$eval('[data-cs]', b => b.map(x => x.dataset.cs));
  for (const s of secs) {
    try {
      await p.click(`[data-cs="${s}"]`);
      await p.waitForTimeout(300);
    } catch (e) {}
    await monkey('chron ' + s, 35);
  }
  for (const sys of ['fom2', 'dnd2024', 'pf2e', 'gurps4']) {
    await go('[data-pick="builder"]');
    try {
      await p.click(`[data-sysgo="${sys}"]`);
      await p.waitForTimeout(1500);
    } catch (e) {}
    await monkey('builder ' + sys, 25);
  }
  require('fs').writeFileSync(`tools/tests/m3x-dialogs-${W}.txt`, [...asked].sort().join('\n') + '\n');
  console.log(`окон подтверждения открыто: ${asked.size} (список — tools/tests/m3x-dialogs-${W}.txt)`);
  console.log([...new Set(errs)].join('\n') || 'NO ERRORS');
  await b.close();
})();
