// Прокрутка панели не прыгает вверх при щелчке по кнопке, которая перерисовывает панель (scroll-keep.js).
// Запуск (нужен сервер на 8765): node tools/tests/scr1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  // панель с прокруткой, которая при щелчке целиком перерисовывается (как «Оформление листа»)
  await p.evaluate(() => {
    const host = document.createElement('aside');
    host.id = 'scrHost';
    host.style.cssText =
      'position:fixed;top:60px;right:10px;width:300px;height:400px;z-index:9999;background:#123;display:flex;flex-direction:column';
    document.body.append(host);
    window.__sel = 0;
    const draw = () => {
      host.innerHTML =
        '<div class="scr-body" style="overflow-y:auto;flex:1">' +
        Array.from(
          { length: 40 },
          (_, i) =>
            `<button type="button" data-i="${i}" style="display:block;width:100%;height:40px">${i}${i === window.__sel ? ' ✓' : ''}</button>`
        ).join('') +
        '</div>';
    };
    draw();
    host.addEventListener('click', e => {
      const t = e.target.closest('[data-i]');
      if (!t) return;
      window.__sel = Number(t.dataset.i);
      setTimeout(draw, 20);
    });
  });
  await p.evaluate(() => (document.querySelector('.scr-body').scrollTop = 600));
  await p.waitForTimeout(100);
  await p.click('[data-i="25"]');
  await p.waitForTimeout(500);
  const top = await p.evaluate(() => document.querySelector('.scr-body').scrollTop);
  ok('после перерисовки панель осталась на том же месте', top > 500, 'scrollTop ' + top);
  ok('выбор применился', await p.evaluate(() => /25 ✓/.test(document.querySelector('.scr-body').innerText)));
  // другая прокручиваемая область с иным содержимым (переход на другую страницу) — не удерживается
  await p.evaluate(() => {
    const host = document.getElementById('scrHost');
    host.onclick = null;
    host.addEventListener('click', e => {
      if (!e.target.closest('[data-scrgo]')) return;
      setTimeout(
        () =>
          (host.innerHTML =
            '<div class="scr-body" style="overflow-y:auto;flex:1"><p>Короткая страница</p></div><button data-scrgo="1">назад</button>'),
        20
      );
    });
    host.innerHTML =
      '<div class="scr-body" style="overflow-y:auto;flex:1">' +
      Array.from({ length: 40 }, (_, i) => `<p style="height:40px">${i}</p>`).join('') +
      '</div><button type="button" data-scrgo="1">дальше</button>';
    document.querySelector('.scr-body').scrollTop = 500;
  });
  await p.waitForTimeout(100);
  await p.evaluate(() => document.querySelector('[data-scrgo]').click());
  await p.waitForTimeout(500);
  const t2 = await p.evaluate(() => [
    document.querySelector('.scr-body').scrollTop,
    document.querySelector('.scr-body').innerText.slice(0, 30),
  ]);
  ok('короткая новая страница не получает чужую прокрутку', t2[0] === 0, JSON.stringify(t2));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`scr1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
