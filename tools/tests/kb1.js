// Общие сочетания клавиш: Ctrl+F (поиск на экране), F3, Esc, Ctrl+S, Ctrl+, и работа на русской раскладке.
// Запуск (нужен сервер на 8765): node tools/tests/kb1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  try {
    // справка: в ней точно есть текст «Ctrl+K»
    await p.keyboard.press('F1');
    await p.waitForTimeout(500);
    await p.keyboard.press('Control+f');
    await p.waitForTimeout(200);
    ok('Ctrl+F открывает поиск', await p.$('#findBar'));
    await p.keyboard.type('ctrl+k');
    await p.waitForTimeout(300);
    const n1 = await p.textContent('#findBar .fb-n');
    ok('поиск находит текст в открытом окне', /^1 из \d+/.test(n1), n1);
    await p.keyboard.press('Enter');
    const n2 = await p.textContent('#findBar .fb-n');
    ok('Enter — следующее', n1 === n2 ? /^1 из 1$/.test(n2) : /^2 из/.test(n2), n2);
    await p.keyboard.press('Shift+Enter');
    ok('Shift+Enter — предыдущее', /^1 из/.test(await p.textContent('#findBar .fb-n')));
    await p.fill('#findBar input', 'нетакогослова');
    await p.waitForTimeout(300);
    ok('пустой поиск пишет «Не найдено»', (await p.textContent('#findBar .fb-n')) === 'Не найдено');
    // «ё» и «е» не различаются
    await p.fill('#findBar input', 'щёлчок');
    await p.waitForTimeout(300);
    ok('«ё» в запросе находит «е»', /из/.test(await p.textContent('#findBar .fb-n')), await p.textContent('#findBar .fb-n'));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok('Esc закрывает поиск, а не окно', !(await p.$('#findBar')) && !!(await p.$('#mdl')));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    // Ctrl+, — настройки
    await p.keyboard.press('Control+Comma');
    await p.waitForTimeout(600);
    ok(
      'Ctrl+, открывает настройки',
      (await p.evaluate(() => VTT.state && VTT.state.view)) === 'about' || /Настройки/.test(await p.textContent('#crumbs').catch(() => ''))
    );
    // Ctrl+S вне листа (у значка подсказка — data-tip, ui-tip.js)
    await p.keyboard.press('Control+s');
    await p.waitForTimeout(200);
    ok(
      'Ctrl+S вне листа подсказывает про автосохранение',
      /сохраняется само/.test(await p.$eval('#syncDot', x => x.title || x.dataset.tip || ''))
    );
    // русская раскладка: событие с key «а» и code KeyF
    await p.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'а', code: 'KeyF', ctrlKey: true, bubbles: true })));
    await p.waitForTimeout(200);
    ok('Ctrl+F срабатывает на русской раскладке', await p.$('#findBar'));
    await p.keyboard.press('Escape');
    // Ctrl+B в тексте (как в редакторе лора) — жирный шрифт, а не быстрый лист
    await p.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'kbEd';
      d.contentEditable = 'true';
      d.textContent = 'слово';
      document.querySelector('#view').appendChild(d);
      d.focus();
      getSelection().selectAllChildren(d);
    });
    await p.keyboard.press('Control+b');
    await p.waitForTimeout(200);
    const bold = await p.evaluate(() => document.querySelector('#kbEd').innerHTML);
    ok(
      'Ctrl+B в тексте делает жирный, быстрый лист не открывается',
      /<b>|font-weight/.test(bold) && !(await p.$('.quick.on, #quick.on')),
      bold
    );
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: 'tools/tests/kb1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
