// net-url: картинки по ссылке (решение 13.12.2026, пункт 5 аудита 3). Две копии приложения: ведущий и игрок; картинки
// отдает свой маленький сервер, который считает обращения.
// 1) свой персонаж ведущего с портретом по ссылке: при открытии листа картинка скачивается один раз и хранится файлом;
// 2) игрок видит этот портрет (файл ведущего), к серверу картинок игрок не обращается;
// 3) игрок ставит портрет, токен и облик по ссылкам: у игрока сразу файлы, у ведущего картинки сами, без кнопки;
// 4) правка портрета по ссылке в игре доходит до ведущего файлом;
// 5) запасной путь — сайт не ответил у игрока: у ведущего кнопка «Загрузить по ссылке», без щелчка ничего не грузится. Запуск: node tools/tests/net-url.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { elLaunch } = require('./el-launch.js');
const PORT = 30997;
// PNG 64×64 (свой у каждого адреса; больше 1024 знаков — ложится файлом)
function png(r, g, b) {
  const crc = buf => {
    let c,
      x = 0xffffffff;
    for (const v of buf) {
      c = (x ^ v) & 0xff;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      x = (x >>> 8) ^ c;
    }
    return (x ^ 0xffffffff) >>> 0;
  };
  const chunk = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]),
      c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([l, td, c]);
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(64, 0);
  ih.writeUInt32BE(64, 4);
  ih[8] = 8;
  ih[9] = 2;
  const row = i => Buffer.from([0, ...Array.from({ length: 64 }, (_, k) => [(r + i * k) & 255, (g + k) & 255, (b + i) & 255]).flat()]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ih),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: 64 }, (_, i) => row(i))), { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
(async () => {
  const hits = {};
  let down = false;
  const srv = http.createServer((q, r) => {
    const n = q.url.split('/').pop();
    hits[n] = (hits[n] || 0) + 1;
    if (n === 'a.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(200, 30, 30)));
    if (n === 'b.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(30, 30, 200)));
    if (n === 'c.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(30, 200, 30)));
    if (n === 'd.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(120, 120, 10)));
    if (n === 'a2.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(90, 10, 160)));
    if (n === 'late.png')
      return down ? (r.writeHead(503), r.end()) : (r.writeHead(200, { 'content-type': 'image/png' }), r.end(png(10, 90, 90)));
    if (n === 'x.png') return (r.writeHead(200, { 'content-type': 'image/png' }), r.end('<html>не картинка</html>'));
    (r.writeHead(404), r.end());
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const IMG = 'http://127.0.0.1:' + srv.address().port + '/';
  const ud = n => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-neturl-' + n + '-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 15000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        if (await f()) return true;
      } catch (e) {
        /* еще нет */
      }
      await new Promise(r => setTimeout(r, 200));
    }
    return false;
  };
  const launch = async d => {
    const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + d]));
    const w = await app.firstWindow();
    await w.waitForSelector('.home', { timeout: 30000 });
    return [app, w];
  };
  const loads = (w, src) =>
    w.evaluate(
      src =>
        new Promise(r => {
          const i = new Image();
          i.onload = () => r(i.naturalWidth);
          i.onerror = () => r(0);
          i.src = src;
        }),
      src
    );
  const [host, h] = await launch(ud('h'));
  const [pa, a] = await launch(ud('a'));
  const errs = [];
  h.on('pageerror', e => errs.push(e.message + ' ' + String(e.stack).split('\n').slice(1, 4).join(' ')));
  try {
    // главный процесс: не картинка по ссылке не сохраняется
    const bad = await h.evaluate(u => api.imgUrl(u), IMG + 'x.png');
    ok('по ссылке не картинка — отказ', bad && bad.err && !bad.ref, JSON.stringify(bad));
    const nf = await h.evaluate(() => api.imgUrl('file:///C:/Windows/win.ini'));
    ok('адрес не http/https — отказ', nf && nf.err, JSON.stringify(nf));
    // 1) свой персонаж ведущего
    await h.evaluate(async u => {
      await api.charSave({ id: 'nu-h', name: 'Свой по ссылке', system: 'gurps4', data: { total: 150 }, fields: {}, portrait: u });
    }, IMG + 'a.png');
    await h.evaluate(() => VTT.go('char', { charId: 'nu-h', tab: 'sheet', char: null }));
    const own = await wait(async () => /^vttimg:\/\//.test((await h.evaluate(() => api.charLoad('nu-h'))).portrait || ''));
    const hc = await h.evaluate(() => api.charLoad('nu-h'));
    ok('свой портрет по ссылке скачан и записан файлом', own, String(hc.portrait).slice(0, 40));
    ok('адрес больше не нужен: extImg пуст', !hc.extImg || !hc.extImg.length, JSON.stringify(hc.extImg));
    ok('сервер картинок спрошен один раз', hits['a.png'] === 1, JSON.stringify(hits));
    ok('в шапке листа ведущего портрет — картинка', await wait(() => h.$('.sh-pic img[src^="vttimg"]')));
    await h.evaluate(() => VTT.go('home'));
    await h.waitForTimeout(300);
    await h.evaluate(() => VTT.go('char', { charId: 'nu-h', tab: 'sheet', char: null }));
    await h.waitForTimeout(1200);
    ok('повторное открытие листа сервер картинок не спрашивает', hits['a.png'] === 1, JSON.stringify(hits));
    // 2) игрок видит портрет ведущего
    await h.evaluate(() => VTT.go('home'));
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await a.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Аня' }), PORT);
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.live);
    ok('у игрока портрет персонажа ведущего грузится (файл с сервера ведущего)', (await loads(a, hc.portrait)) === 64);
    ok('игрок к серверу картинок не обращался', hits['a.png'] === 1, JSON.stringify(hits));
    // 3) игрок ставит своему персонажу портрет, токен и облик по ссылкам: у игрока они сразу ложатся файлами,
    //    у ведущего появляются сами, без кнопки (замечание автора 13.12.2026)
    const mk = (id, name, u, extra = {}) =>
      a.evaluate(
        async ([id, name, u, extra]) => {
          await api.charSave({ id, name, system: 'gurps4', data: { total: 150 }, fields: {}, ...u, ...extra });
          return api.charLoad(id);
        },
        [id, name, u, extra]
      );
    let ac = await mk('nu-a', 'Игрока по ссылке', {
      portrait: IMG + 'b.png',
      token: { img: IMG + 'c.png', scale: 1 },
      looks: [{ id: 'l1', name: 'Облик', img: IMG + 'd.png' }],
    });
    ok(
      'у игрока портрет, токен и облик по ссылкам сразу записаны файлами',
      /^vttimg:/.test(ac.portrait) && /^vttimg:/.test(ac.token.img) && /^vttimg:/.test(ac.looks[0].img),
      JSON.stringify([ac.portrait, ac.token.img, ac.looks[0].img]).slice(0, 200)
    );
    ok('каждая картинка скачана один раз', hits['b.png'] === 1 && hits['c.png'] === 1 && hits['d.png'] === 1, JSON.stringify(hits));
    await a.evaluate(() => api.netUpload('nu-a'));
    const hid = async name => {
      let id = '';
      await wait(async () => {
        const x = (await h.evaluate(() => api.charList())).find(c => c.name === name);
        return x && (id = x.id);
      });
      return id;
    };
    const pid = await hid('Игрока по ссылке');
    await wait(async () => /^vttimg:/.test(((await h.evaluate(id => api.charLoad(id), pid)) || {}).portrait || ''));
    let pc = await h.evaluate(id => api.charLoad(id), pid);
    ok(
      'у ведущего портрет, токен и облик игрока стоят сами, кнопки нет',
      pc.portrait === ac.portrait && pc.token.img === ac.token.img && pc.looks[0].img === ac.looks[0].img && !(pc.extImg || []).length,
      JSON.stringify(pc.extImg)
    );
    ok(
      'у ведущего все три картинки грузятся',
      (await loads(h, pc.portrait)) === 64 && (await loads(h, pc.token.img)) === 64 && (await loads(h, pc.looks[0].img)) === 64
    );
    ok('ведущий к сайту картинок не обращался', hits['b.png'] === 1 && hits['c.png'] === 1 && hits['d.png'] === 1, JSON.stringify(hits));
    await h.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet', char: null }), pid);
    await h.waitForSelector('.sh-pic', { timeout: 15000 });
    await h.click('.sh-pic');
    await h.waitForTimeout(800);
    ok('в панели персонажа у ведущего кнопки «Загрузить» нет', !(await h.$('[data-extload]')));
    ok('в шапке листа ведущего портрет игрока — картинка', !!(await h.$('.sh-pic img[src^="vttimg"]')));
    await h.evaluate(() => VTT.go('home'));
    // 4) правка в игре: игрок меняет портрет на другой адрес — у ведущего новый портрет сам
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.charId === pid);
    await a.evaluate(
      async ([id, u]) => {
        const c = await api.charLoad(id);
        c.portrait = u;
        await api.charSave(c);
      },
      [pid, IMG + 'a2.png']
    );
    const got2 = await wait(async () => {
      const x = await h.evaluate(id => api.charLoad(id), pid);
      return x && /^vttimg:/.test(x.portrait || '') && x.portrait !== pc.portrait;
    });
    ok('новый портрет по ссылке из игры дошел до ведущего файлом', got2);
    // 5) запасной путь: сайт не ответил у игрока (картинка осталась ссылкой) — у ведущего кнопка, по щелчку картинка
    down = true;
    ac = await mk('nu-late', 'Поздняя картинка', { portrait: IMG + 'late.png' });
    ok('у игрока недоступная картинка осталась ссылкой', ac.portrait === IMG + 'late.png', String(ac.portrait));
    await a.evaluate(() => api.netUpload('nu-late'));
    const lid = await hid('Поздняя картинка');
    await wait(async () => ((await h.evaluate(id => api.charLoad(id), lid)) || {}).extImg);
    pc = await h.evaluate(id => api.charLoad(id), lid);
    ok(
      'у ведущего адрес — в extImg, портрета нет',
      !pc.portrait && (pc.extImg || []).includes(IMG + 'late.png'),
      JSON.stringify(pc.extImg)
    );
    down = false;
    const before = hits['late.png'] || 0;
    await h.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet', char: null }), lid);
    await h.waitForSelector('.sh-pic', { timeout: 15000 });
    await h.waitForTimeout(1000);
    ok('сам по себе лист ведущего к сайту не обращался', (hits['late.png'] || 0) === before, JSON.stringify(hits));
    await h.click('.sh-pic');
    const stub = await wait(() => h.$('.chs-body [data-extload]'));
    ok('в панели персонажа у ведущего — кнопка «Загрузить картинку по ссылке»', stub);
    await h.click('.chs-body [data-extload]');
    const got = await wait(async () => /^vttimg:\/\//.test((await h.evaluate(id => api.charLoad(id), lid)).portrait || ''));
    ok('по щелчку портрет скачан и записан файлом', got);
    ok(
      'в шапке листа портрет — картинка, кнопки больше нет',
      await wait(async () => !!(await h.$('.sh-pic img[src^="vttimg"]')) && !(await h.$('[data-extload]')))
    );
    // заглушка на листе (вид листа с портретом в блоке «hero»): portraitHtml
    const stubHtml = await h.evaluate(() => {
      const d = document.createElement('div');
      d.innerHTML = VTT.portraitHtml({ extImg: ['http://x/y.png'], extAt: { 'http://x/y.png': 'portrait' } });
      return d.querySelector('[data-extload]') ? d.textContent : '';
    });
    ok('заглушка портрета на листе — «Портрет по ссылке» с кнопкой', /Портрет по ссылке/.test(stubHtml), stubHtml);
    ok('нет ошибок страницы', !errs.length, errs.slice(0, 2).join(' | '));
  } finally {
    for (const x of [host, pa]) await x.close().catch(() => {});
    srv.close();
  }
  const good = res.filter(Boolean).length;
  console.log(`net-url: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
