// net-img: картинки, которые игрок ставит своему персонажу (замечание автора 13.12.2026: «должны подгружаться»).
// Три копии приложения: ведущий, игрок А и игрок Б. А приносит своего персонажа с портретом (у А портрет — файл,
// в данных ссылка vttimg://), потом меняет портрет в игре. Ведущий и Б видят оба портрета; после перезапуска ведущего
// и Б картинки на месте (у ведущего — файлом под тем же именем). Запуск: node tools/tests/net-img.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30996;
(async () => {
  const ud = n => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-netimg-' + n + '-')),
    udH = ud('h'),
    udA = ud('a'),
    udB = ud('b'),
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
  // картинка-шум: у каждой своя (хеш содержимого — имя файла)
  const mkImg = (w, seed) =>
    w.evaluate(seed => {
      const c = document.createElement('canvas');
      c.width = c.height = 120;
      const x = c.getContext('2d'),
        im = x.createImageData(120, 120);
      let q = seed;
      for (let i = 0; i < im.data.length; i++) im.data[i] = i % 4 === 3 ? 255 : (q = (q * 1103515245 + 12345) >>> 0) >>> 24;
      x.putImageData(im, 0, 0);
      return c.toDataURL('image/png');
    }, seed);
  // картинка по ссылке грузится в этом окне (у игрока — с сервера ведущего, если своего файла нет)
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
  let [host, h] = await launch(udH);
  let [pa, a] = await launch(udA);
  let [pb, b] = await launch(udB);
  try {
    // у А свой персонаж с портретом: после сохранения портрет — файл, в данных ссылка
    const img1 = await mkImg(a, 7);
    await a.evaluate(async src => {
      await api.charSave({ id: 'ni-a', name: 'Портрет А', system: 'gurps4', data: { total: 150 }, fields: {}, portrait: src });
    }, img1);
    const ref1 = (await a.evaluate(() => api.charLoad('ni-a'))).portrait;
    ok('у игрока портрет сохранен файлом (ссылка vttimg://)', /^vttimg:\/\/i\//.test(ref1), String(ref1).slice(0, 40));
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await a.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Аня' }), PORT);
    await b.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Боря' }), PORT);
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.live);
    // А приносит своего персонажа ведущему
    await a.evaluate(() => api.netUpload('ni-a'));
    const got = await wait(async () => !!(await h.evaluate(() => api.charList())).find(c => c.name === 'Портрет А'));
    ok('ведущий получил персонажа игрока', got);
    const hc = async () => {
      const L = await h.evaluate(() => api.charList()),
        x = L.find(c => c.name === 'Портрет А');
      return x ? h.evaluate(id => api.charLoad(id), x.id) : null;
    };
    let c = await hc();
    ok('у ведущего портрет — та же ссылка', c && c.portrait === ref1, c && String(c.portrait).slice(0, 40));
    ok('у ведущего портрет грузится (файл получен)', (await loads(h, ref1)) === 120);
    ok('у второго игрока портрет грузится (с сервера ведущего)', (await loads(b, ref1)) === 120);
    // А меняет портрет в игре (правка своего персонажа)
    const hostId = c.id;
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.charId === hostId);
    const img2 = await mkImg(a, 99);
    await a.evaluate(
      async ([id, src]) => {
        const ch = await api.charLoad(id);
        ch.portrait = src;
        await api.charSave(ch);
      },
      [hostId, img2]
    );
    const ref2 = (await a.evaluate(id => api.charLoad(id), hostId)).portrait;
    await wait(async () => ((await hc()) || {}).portrait === ref2);
    c = await hc();
    ok('новый портрет дошел до ведущего', c && c.portrait === ref2 && ref2 !== ref1, String(ref2).slice(0, 40));
    ok('новый портрет грузится у ведущего', (await loads(h, ref2)) === 120);
    ok('новый портрет грузится у второго игрока', (await loads(b, ref2)) === 120);
    // токен (мастерская токенов пишет c.token.img) и облик — тоже доходят
    const img3 = await mkImg(a, 31),
      img4 = await mkImg(a, 57);
    await a.evaluate(
      async ([id, t, l]) => {
        const ch = await api.charLoad(id);
        ch.token = { ...(ch.token || {}), img: t, scale: 1 };
        ch.looks = [{ id: 'l1', name: 'Облик', img: l }];
        await api.charSave(ch);
      },
      [hostId, img3, img4]
    );
    const mine = await a.evaluate(id => api.charLoad(id), hostId);
    const refT = mine.token.img,
      refL = mine.looks[0].img;
    await wait(async () => {
      const x = (await hc()) || {};
      return x.token && x.token.img === refT && x.looks && x.looks[0] && x.looks[0].img === refL;
    });
    c = await hc();
    ok('токен и облик игрока дошли до ведущего', c.token && c.token.img === refT && c.looks[0].img === refL, String(refT).slice(0, 40));
    ok('у ведущего токен и облик грузятся', (await loads(h, refT)) === 120 && (await loads(h, refL)) === 120);
    ok('у второго игрока токен и облик грузятся', (await loads(b, refT)) === 120 && (await loads(b, refL)) === 120);
    // перезапуск ведущего и второго игрока — картинки на месте
    await pb.close();
    await host.close();
    [host, h] = await launch(udH);
    ok('после перезапуска ведущего оба портрета грузятся', (await loads(h, ref1)) === 120 && (await loads(h, ref2)) === 120);
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    [pb, b] = await launch(udB);
    await b.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Боря' }), PORT);
    await wait(async () => (await b.evaluate(() => api.netStatus())).client.live);
    ok('после перезапуска второго игрока портрет грузится', (await loads(b, ref2)) === 120 && (await loads(b, refT)) === 120);
    // перезапуск самого игрока: подключается снова, его картинки у ведущего не пропадают
    await pa.close();
    [pa, a] = await launch(udA);
    await a.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Аня' }), PORT);
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.live);
    await a.evaluate(id => api.netPick(id), hostId);
    await wait(async () => (await a.evaluate(() => api.netStatus())).client.charId === hostId);
    await new Promise(r => setTimeout(r, 1500));
    c = await hc();
    ok(
      'после перезахода игрока у ведущего портрет, токен и облик те же',
      c.portrait === ref2 && c.token.img === refT && c.looks[0].img === refL
    );
    const ac = await a.evaluate(id => api.charLoad(id), hostId);
    ok('у игрока после перезахода картинки грузятся', (await loads(a, ac.portrait)) === 120 && (await loads(a, ac.token.img)) === 120);
  } finally {
    for (const x of [host, pa, pb]) await x.close().catch(() => {});
  }
  const good = res.filter(Boolean).length;
  console.log(`net-img: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
