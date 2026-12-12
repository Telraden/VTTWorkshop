// Картинки только из файлов (решение автора 12.12.2026): CSP не пускает картинки из интернета; cleanHTML делает
// <img> по ссылке ссылкой с тем же адресом; cleanChar переносит портрет, токен и облики по ссылке в extImg;
// вставка из браузера в поле с оформлением приходит уже без картинок по ссылке.
// Запуск (нужен сервер на 8765): node tools/tests/img1.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1200);
  const csp = await p.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
  const imgSrc = (/img-src([^;]*)/.exec(csp) || [])[1] || '';
  ok('CSP: картинки без http и https', !/https?:/.test(imgSrc) && /vttimg:/.test(imgSrc) && /data:/.test(imgSrc), imgSrc);
  const r = await p.evaluate(async () => {
    const U = await import('./util.js');
    const h = U.cleanHTML(
      '<p>Шрам <img src="https://example.com/x.gif"> и <img src="data:image/png;base64,AA"> <img src="//example.com/y.png"></p><div style="background:url(https://example.com/z.png)">т</div>'
    );
    const c = U.cleanChar({
      name: 'Проба',
      portrait: 'https://example.com/p.png',
      token: 'vttimg://i/0123456789abcdef0123.png',
      looks: [
        { id: 'a', img: 'http://example.com/l.png' },
        { id: 'b', img: 'data:image/png;base64,BB' },
      ],
      texts: [{ title: 'Бэк', html: '<img src="https://example.com/t.png">' }],
    });
    // токен-объект (как у персонажа приложения) и чужой компьютер: file://хост и \\\\хост — тоже чужие; свой файл file:/// — нет
    const c2 = U.cleanChar({ name: 'Токен', token: { img: 'https://example.com/tok.png', scale: 1 }, portrait: 'file://evil/p.png' });
    const c3 = U.cleanChar({ name: 'Свой', portrait: 'file:///C:/img/p.png', looks: [{ id: 'u', img: '\\\\evil\\share\\l.png' }] });
    const h2 = U.cleanHTML(
      '<p><img src="file://evil/a.png"><img src="file:///C:/b.png"></p><div style="background:url(\\\\evil\\c.png)">т</div>'
    );
    return { h, c, c2, c3, h2 };
  });
  ok(
    'cleanHTML: картинка по ссылке стала ссылкой',
    !/<img[^>]*example/.test(r.h) && /href="https:\/\/example\.com\/x\.gif"/.test(r.h),
    r.h
  );
  ok('cleanHTML: картинка из данных осталась', /<img src="data:image\/png/.test(r.h));
  ok('cleanHTML: url(…) в стиле убран', !/example\.com\/z/.test(r.h));
  ok(
    'cleanChar: портрет по ссылке убран, адрес — в extImg',
    r.c.portrait === '' && r.c.extImg.includes('https://example.com/p.png'),
    JSON.stringify(r.c.extImg)
  );
  ok('cleanChar: токен из файла остался', r.c.token === 'vttimg://i/0123456789abcdef0123.png');
  ok(
    'cleanChar: облик по ссылке убран, из данных — остался',
    r.c.looks[0].img === '' && r.c.looks[1].img.startsWith('data:') && r.c.extImg.includes('http://example.com/l.png')
  );
  ok(
    'cleanChar: картинка токена-объекта по ссылке убрана, адрес — в extImg',
    r.c2.token.img === '' && r.c2.token.scale === 1 && r.c2.extImg.includes('https://example.com/tok.png'),
    JSON.stringify(r.c2)
  );
  ok(
    'чужой компьютер (file://хост, \\\\хост) — как ссылка из интернета, свой файл file:/// — остается',
    r.c2.portrait === '' &&
      r.c3.portrait === 'file:///C:/img/p.png' &&
      r.c3.looks[0].img === '' &&
      !/<img[^>]*evil/.test(r.h2) &&
      /<img src="file:\/\/\/C:/.test(r.h2) &&
      !/evil\\c/.test(r.h2),
    JSON.stringify([r.c2.portrait, r.c3, r.h2])
  );
  ok('cleanChar: картинка в тексте стала ссылкой', !/<img/.test(r.c.texts[0].html) && /href=/.test(r.c.texts[0].html), r.c.texts[0].html);
  // вставка из браузера
  const pasted = await p.evaluate(() => {
    const d = document.createElement('div');
    d.contentEditable = 'true';
    document.body.appendChild(d);
    d.focus();
    const dt = new DataTransfer();
    dt.setData('text/html', '<p>Текст <img src="https://example.com/q.png"></p>');
    dt.setData('text/plain', 'Текст');
    d.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    const out = d.innerHTML;
    d.remove();
    return out;
  });
  ok(
    'вставка: картинка по ссылке пришла ссылкой',
    /Текст/.test(pasted) && !/<img/.test(pasted) && /example\.com\/q\.png/.test(pasted),
    pasted
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`img1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
