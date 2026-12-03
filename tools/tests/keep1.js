// Состояние интерфейса переживает перерисовку (ui-keep.js): раскрытые блоки, прокрутка, фокус и введенный текст.
// Синтетическая панель (перерисовка innerHTML по щелчку) и несколько настоящих экранов. Запуск (нужен сервер на 8765): node tools/tests/keep1.js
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
  p.setDefaultTimeout(6000);
  const T = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await T(1500);
  await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
  // ---- синтетическая панель ----
  await p.evaluate(() => {
    const host = document.createElement('aside');
    host.id = 'keepHost';
    host.style.cssText =
      'position:fixed;top:40px;right:10px;width:320px;height:500px;z-index:9999;background:#123;color:#fff;display:flex;flex-direction:column';
    document.body.append(host);
    window.__st = { n: 0, q: '' };
    const draw = () => {
      host.innerHTML =
        `<details class="kp-a"><summary>Закрыт по умолчанию</summary><p>текст</p></details>` +
        `<details class="kp-b" open><summary>Открыт по умолчанию</summary><p>текст</p></details>` +
        `<input class="kp-q" type="search" value="${window.__st.q}">` +
        `<div class="kp-l" style="overflow-y:auto;flex:1">` +
        Array.from(
          { length: 40 },
          (_, i) =>
            `<button type="button" class="kp-i" data-n="${i}" style="display:block;width:100%;height:30px">${i}${i === window.__st.n ? ' ✓' : ''}</button>`
        ).join('') +
        '</div>';
    };
    window.__draw = draw;
    draw();
    host.addEventListener('click', e => {
      const t = e.target.closest('.kp-i');
      if (t) {
        window.__st.n = Number(t.dataset.n);
        setTimeout(draw, 10);
      }
    });
    host.addEventListener('input', e => {
      if (e.target.classList.contains('kp-q')) {
        window.__st.q = e.target.value;
        setTimeout(draw, 10);
      }
    });
  });
  const open = cls => p.evaluate(c => document.querySelector(c).open, cls);
  ok('по умолчанию: первый закрыт, второй открыт', !(await open('.kp-a')) && (await open('.kp-b')));
  await p.click('.kp-a > summary');
  await p.click('.kp-b > summary');
  await T(150);
  ok('пользователь открыл первый и закрыл второй', (await open('.kp-a')) && !(await open('.kp-b')));
  await p.evaluate(() => (document.querySelector('.kp-l').scrollTop = 400));
  await T(100);
  await p.click('.kp-i[data-n="20"]');
  await T(300);
  ok('после перерисовки первый остался открытым', await open('.kp-a'));
  ok('после перерисовки второй остался закрытым (шаблон просит открыть, но пользователь закрыл)', !(await open('.kp-b')));
  ok('прокрутка списка на месте', (await p.evaluate(() => document.querySelector('.kp-l').scrollTop)) > 300);
  // фокус и текст
  await p.click('.kp-q');
  await p.keyboard.type('абв', { delay: 60 });
  await T(300);
  const f = await p.evaluate(() => ({
    a: document.activeElement.className,
    v: document.activeElement.value,
    s: document.activeElement.selectionStart,
  }));
  ok('поле поиска сохранило фокус, текст и курсор после перерисовки', /kp-q/.test(f.a) && f.v === 'абв' && f.s === 3, JSON.stringify(f));
  // код сам сбрасывает прокрутку у нового узла — не мешаем
  await p.evaluate(() => {
    const host = document.getElementById('keepHost');
    window.__draw = () => {
      host.innerHTML =
        '<div class="kp-l2" style="overflow-y:auto;height:200px">' +
        Array.from({ length: 40 }, (_, i) => `<p style="height:30px">${i}</p>`).join('') +
        '</div>';
      host.querySelector('.kp-l2').scrollTop = 0;
    };
  });
  await p.evaluate(() => {
    const host = document.getElementById('keepHost');
    host.innerHTML =
      '<div class="kp-l2" style="overflow-y:auto;height:200px">' +
      Array.from({ length: 40 }, (_, i) => `<p style="height:30px">${i}</p>`).join('') +
      '</div>';
    host.querySelector('.kp-l2').scrollTop = 300;
  });
  await T(200);
  await p.evaluate(() => window.__draw());
  await T(300);
  ok(
    'прокрутка, сброшенная самим кодом после перерисовки, остается сброшенной',
    (await p.evaluate(() => document.querySelector('.kp-l2').scrollTop)) === 0
  );
  await p.evaluate(() => document.getElementById('keepHost').remove());
  // ---- настоящие экраны ----
  // 1) FoM2: «Биография» открыта пользователем, счетчик ± перерисовывает лист, блок остается открытым
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="fom2"]');
  await T(2200);
  await p.evaluate(async () => {
    delete VTT.state.char.wiz;
    await api.charSave(VTT.state.char);
  });
  await p.click('[data-tab="sheet"]');
  await T(1200);
  const bio = await p.evaluate(() => {
    const d = [...document.querySelectorAll('details')].find(x => /Биография/.test(x.textContent.slice(0, 40)));
    return !!d;
  });
  if (bio) {
    await p.evaluate(() => {
      const d = [...document.querySelectorAll('details')].find(x => /Биография/.test(x.textContent.slice(0, 40)));
      d.querySelector('summary').click();
    });
    await T(250);
    const was = await p.evaluate(
      () => [...document.querySelectorAll('details')].find(x => /Биография/.test(x.textContent.slice(0, 40))).open
    );
    await p.evaluate(() => {
      const b = document.querySelector('.stepper button');
      if (b) b.click();
    });
    await T(500);
    const now = await p.evaluate(
      () => [...document.querySelectorAll('details')].find(x => /Биография/.test(x.textContent.slice(0, 40))).open
    );
    ok('лист FoM2: открытая пользователем «Биография» остается открытой после ±', was && now, `${was} → ${now}`);
  } else console.log('SKIP «Биография» на листе не найдена');
  // 2) компендиум: фокус и текст
  await p.evaluate(() => document.querySelector('#compBtn') && document.querySelector('#compBtn').click());
  await T(900);
  const q = await p.$('.cp-q');
  if (q) {
    await q.click();
    await p.keyboard.type('меч', { delay: 80 });
    await T(500);
    const g = await p.evaluate(() => ({ t: document.activeElement.tagName, v: document.activeElement.value }));
    ok('компендиум: поле поиска не теряет фокус и текст', g.t === 'INPUT' && g.v === 'меч', JSON.stringify(g));
  } else console.log('SKIP поле поиска компендиума не найдено');
  // 3) мастер АвПП: прокрутка списка рас после выбора
  await p.evaluate(() => VTT.go('home'));
  await T(500);
  await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov, #mdl').forEach(x => x.remove()));
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await T(2500);
  await p.evaluate(() => (document.querySelector('.av-r').scrollTop = 300));
  await T(200);
  await p.evaluate(() => document.querySelector('[data-avrace="гном"]').click());
  await T(700);
  ok(
    'мастер АвПП: список рас не прыгает вверх после выбора расы',
    (await p.evaluate(() => document.querySelector('.av-r').scrollTop)) > 100
  );
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`keep1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
