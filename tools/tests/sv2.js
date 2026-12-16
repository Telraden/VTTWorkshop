// Сохранение по двум аудитам 17.12.2026 (notes/audit-save-adversarial-2026-12-17.md и внешний аудит 2): сроки загрузок,
// сборка испорченного оглавления по частям, журнал связанных записей (сбой посередине и дописывание при запуске),
// запись персонажа без долгого ожидания картинки, слияние ленты чата, корзина, автокопии, ответы ведущего на диске,
// ключ соединения для картинок. Без сервера на 8765: часть — прямо в Node, часть — в Electron из исходников
// (данные во временной папке). Запуск: node tools/tests/sv2.js
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');
const { elLaunch } = require('./el-launch.js');
const ROOT = path.join(__dirname, '..', '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const listen = srv => new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));

async function nodePart() {
  // 1. загрузка у игрока (net-fetch.js): молчание и обрыв посреди файла — null в срок; неполный и чужой файл не остаются
  process.env.VTT_ASSET_MS = '1500';
  const { makeFetch } = require(path.join(ROOT, 'net-fetch.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-sv2-fetch-'));
  const good = crypto.createHash('sha1').update(PNG).digest('hex').slice(0, 20) + '.png';
  let mode = 'stall';
  const srv = http.createServer((q, s) => {
    if (mode === 'ok') return (s.writeHead(200, { 'content-length': PNG.length }), s.end(PNG));
    if (mode === 'wrong') return (s.writeHead(200), s.end(Buffer.from('не та картинка')));
    s.writeHead(200, { 'content-length': 100000 });
    s.write(Buffer.alloc(1000));
    if (mode === 'drop') setTimeout(() => q.socket.destroy(), 300);
  });
  const port = await listen(srv);
  const fa = makeFetch({
    C: { http: 'http://127.0.0.1:' + port, ftok: 'a'.repeat(32) },
    dirs: () => ({ IMGDIR: dir, AUDIODIR: dir, FILEDIR: dir }),
  });
  for (const m of ['stall', 'drop']) {
    mode = m;
    const t0 = Date.now();
    const r = await Promise.race([fa('img', good), sleep(6000).then(() => 'ЗАВИСЛО')]);
    ok(
      `загрузка у игрока: ${m === 'stall' ? 'связь замолкла' : 'обрыв посреди файла'} — null в срок`,
      r === null && Date.now() - t0 < 4000,
      Date.now() - t0 + ' мс'
    );
  }
  ok('загрузка у игрока: неполный файл не остался на диске', !fs.existsSync(path.join(dir, good)));
  mode = 'wrong';
  ok(
    'загрузка у игрока: содержимое не совпало с именем-хешем — не сохраняется',
    (await fa('img', good)) === null && !fs.existsSync(path.join(dir, good))
  );
  mode = 'ok';
  const b = await fa('img', good);
  ok('загрузка у игрока: целый файл — сохранен под своим именем', b && b.length === PNG.length && fs.existsSync(path.join(dir, good)));
  ok('загрузка у игрока: временных файлов не осталось', !fs.readdirSync(dir).some(f => /\.tmp-/.test(f)));
  srv.close();
  // 2. картинка по ссылке (main-img.js): общий предел на всю загрузку, а не только на тишину
  const { fetchImg } = require(path.join(ROOT, 'main-img.js'));
  const tr = http.createServer((q, s) => {
    s.writeHead(200, { 'content-type': 'image/png' });
    const t = setInterval(() => s.write(Buffer.alloc(1)), 300);
    s.on('close', () => clearInterval(t));
  });
  const tp = await listen(tr);
  const t0 = Date.now();
  const r = await Promise.race([fetchImg(`http://127.0.0.1:${tp}/x.png`, 0, { all: 1500 }), sleep(8000).then(() => ({ err: 'ЗАВИСЛО' }))]);
  ok(
    'картинка по ссылке: медленная отдача — отказ по общему пределу',
    r.err && r.err !== 'ЗАВИСЛО' && Date.now() - t0 < 4000,
    (r.err || '') + ', ' + (Date.now() - t0) + ' мс'
  );
  tr.close();
}

async function appPart() {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-sv2-'));
  // медленный сервер картинок: отвечает через 5 с
  const slow = http.createServer((q, r) => setTimeout(() => (r.writeHead(200, { 'content-type': 'image/png' }), r.end(PNG)), 5000));
  const sp = await listen(slow);
  const launch = env => _electron.launch(elLaunch(undefined, env, ['--user-data-dir=' + ud]));
  let app = await launch({});
  try {
    let p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.waitForTimeout(1500);
    // 3. оглавление частей испорчено — собирается заново по файлам частей; следующая запись прежние части не теряет
    await p.evaluate(() =>
      api.kvParts('sv2lore', { put: { b1: { id: 'b1', n: 1 }, b2: { id: 'b2', n: 2 } }, ix: { parts: ['b1', 'b2'], x: 1 } })
    );
    fs.writeFileSync(path.join(ud, 'store-sv2lore.json'), '{"parts":["b1",');
    const ix = await p.evaluate(() => api.kvGet('sv2lore', null));
    ok(
      'испорченное оглавление: собрано заново из файлов частей',
      ix && ['b1', 'b2'].every(id => (ix.parts || []).includes(id)),
      JSON.stringify(ix)
    );
    await p.evaluate(() => api.kvParts('sv2lore', { put: { b3: { id: 'b3' } }, ix: { parts: ['b3'] }, merge: true }));
    const ix2 = JSON.parse(fs.readFileSync(path.join(ud, 'store-sv2lore.json'), 'utf8'));
    ok(
      'после следующей записи в оглавлении и прежние части, и новая',
      ['b1', 'b2', 'b3'].every(id => ix2.parts.includes(id)),
      ix2.parts.join()
    );
    ok(
      'испорченное оглавление: копия .bad рядом',
      fs.readdirSync(ud).some(f => /^store-sv2lore\.json\.bad-/.test(f))
    );
    // то же у стола через Parts (оглавление кампании и сцены)
    const n3 = await p.evaluate(async () => {
      const { Parts } = await import('./util-base.js');
      const o = {
        scenes: [
          { id: 's1', name: 'А' },
          { id: 's2', name: 'Б' },
        ],
        active: 's1',
      };
      await Parts.saveNow('sv2t', 'scenes', o);
      o.scenes = o.scenes.filter(s => s.id !== 's2');
      return Parts.saveNow('sv2t', 'scenes', o);
    });
    ok(
      'удаление сцены: оглавление и файл — одной операцией',
      n3 >= 2 &&
        !fs.existsSync(path.join(ud, 'store-sv2t-s2.json')) &&
        JSON.parse(fs.readFileSync(path.join(ud, 'store-sv2t.json'), 'utf8')).parts.join() === 's1'
    );
    // список кампаний стола испорчен — собирается по хранилищам кампаний
    fs.writeFileSync(path.join(ud, 'store-table-c-campx.json'), JSON.stringify({ parts: [] }));
    fs.writeFileSync(path.join(ud, 'store-tables.json'), '{"v":1,"camps":["cam');
    const R = await p.evaluate(() => api.kvGet('tables', null));
    ok('испорченный список кампаний стола: собран по хранилищам кампаний', R && (R.camps || []).includes('campx'), JSON.stringify(R));
    // 4. запись персонажа с медленной картинкой по ссылке: не ждет 5 с, картинка встает второй записью
    const t0 = Date.now();
    await p.evaluate(
      u => api.charSave({ id: 'sv2img', name: 'Портрет', system: 'gurps4', data: {}, portrait: u }),
      `http://127.0.0.1:${sp}/p.png`
    );
    const dt = Date.now() - t0;
    const c1 = JSON.parse(fs.readFileSync(path.join(ud, 'characters', 'sv2img.json'), 'utf8'));
    ok('запись с медленной картинкой: не дольше 4 с, ссылка пока в листе', dt < 4000 && /^http/.test(c1.portrait), dt + ' мс');
    await p.waitForTimeout(5000);
    const c2 = JSON.parse(fs.readFileSync(path.join(ud, 'characters', 'sv2img.json'), 'utf8'));
    ok(
      'картинка скачалась — в листе файлом (вторая запись), время правки прежнее',
      /^vttimg:/.test(c2.portrait) && c2.updated === c1.updated,
      String(c2.portrait).slice(0, 30)
    );
    // 5. лента чата: запись окна не стирает сообщения другого окна на диске
    const chat = await p.evaluate(async () => {
      const { feedWrite } = await import('./data-io.js');
      let mem = [{ id: 'm1', t: 1, text: 'мое' }];
      await api.kvSet('sv2chat', [
        { id: 'm0', t: 0, text: 'старое' },
        { id: 'o1', t: 2, text: 'другое окно' },
      ]);
      const F = { gone: new Set(['m0']), cleared: 0, get: () => mem, set: v => (mem = v) };
      await feedWrite('sv2chat', F, 100);
      return (await api.kvGet('sv2chat', [])).map(m => m.id).join();
    });
    ok('чат: сообщение другого окна осталось, удаленное здесь — нет', chat === 'm1,o1', chat);
    // 6. корзина: пачка больше 40 — целиком
    const tn = await p.evaluate(async () => {
      const { Trash } = await import('./data-io.js');
      const l = Array.from({ length: 45 }, (_, i) => ({ at: Date.now(), c: { id: 'c' + i }, batch: 'b1' }));
      l.push(...Array.from({ length: 10 }, (_, i) => ({ at: Date.now(), c: { id: 'old' + i } })));
      await Trash.put(l);
      return (await Trash.get()).length;
    });
    ok('корзина: последняя пачка удаления (45) целиком, прежние — до 40', tn === 45, String(tn));
    // 7. связанные записи с ответом на запрос: партия, персонаж и ответ — вместе
    await p.evaluate(() =>
      api.dataTx(
        [
          { kv: 'party', v: { '': { members: ['sv2a'], stash: [{ it: { name: 'Меч' } }] } } },
          { char: { id: 'sv2a', name: 'А', system: 'gurps4', data: {} } },
        ],
        {
          rid: 'rid-sv2',
          ok: true,
          text: 'Положено',
        }
      )
    );
    const done = JSON.parse(fs.readFileSync(path.join(ud, 'net-done.json'), 'utf8'));
    ok(
      'связанная запись: партия, персонаж и ответ на запрос на диске',
      fs.existsSync(path.join(ud, 'characters', 'sv2a.json')) &&
        done.list.some(x => x[0] === 'rid-sv2') &&
        /Меч/.test(fs.readFileSync(path.join(ud, 'store-party.json'), 'utf8'))
    );
    // 8. автокопия: картинки ссылками, история версий внутри, испорченный файл — сырым текстом
    fs.writeFileSync(path.join(ud, 'characters', 'broken.json'), '{"id":"broken","name":"Обры');
    await p.evaluate(() => api.histAdd('sv2a', { id: 'h1', t: 1, kind: 'manual', note: 'снимок', j: '{"a":1}' }));
    const bn = await p.evaluate(() => api.bakAuto());
    const B = JSON.parse(fs.readFileSync(path.join(ud, 'backups', bn), 'utf8'));
    ok(
      'автокопия: картинки ссылками (refs), история версий внутри',
      B.refs === true && B.history && B.history.sv2a && /vttimg:/.test(JSON.stringify(B.chars))
    );
    ok(
      'автокопия: испорченный персонаж — сырым текстом',
      B.raw && Object.keys(B.raw).some(k => /broken\.json$/.test(k)),
      Object.keys(B.raw || {}).join()
    );
    // 9. возврат из копии: номер версии не идет назад, текущая версия — в истории
    await p.evaluate(async () => {
      const c = await api.charLoad('sv2a');
      c.rev = 7;
      c.name = 'Новее';
      await api.charSave(c);
    });
    const rev0 = JSON.parse(fs.readFileSync(path.join(ud, 'characters', 'sv2a.json'), 'utf8')).rev;
    await p.evaluate(n => api.bakRestoreFile(n), bn);
    const ra = JSON.parse(fs.readFileSync(path.join(ud, 'characters', 'sv2a.json'), 'utf8'));
    const hl = JSON.parse(fs.readFileSync(path.join(ud, 'history', 'sv2a.json'), 'utf8'));
    ok(
      'возврат из копии: имя из копии, номер версии больше прежнего, текущая — в истории',
      ra.name === 'А' && ra.rev > rev0 && hl.some(x => /Перед возвратом/.test(x.note)),
      ra.name + ' rev ' + rev0 + ' → ' + ra.rev
    );
    // 10. ведущий: картинки только с ключом соединения; ответ на запрос — и после перезапуска
    const port = 31000 + Math.floor(Math.random() * 500);
    await p.evaluate(o => api.netHostStart(o), { port, name: 'Ведущий', campId: 'sv2camp' });
    await p.evaluate(() =>
      api.dataTx(
        [
          { kv: 'sv2x', v: { a: 1 } },
          { kv: 'sv2y', v: { b: 1 } },
        ],
        { rid: 'rid-host', ok: true, text: 'Записка создана (с диска)' }
      )
    );
    const img = fs.readdirSync(path.join(ud, 'images'))[0];
    const get = u => new Promise(r => http.get(u, s => (s.resume(), r(s.statusCode))).on('error', () => r(0)));
    ok('картинка ведущего без ключа соединения — 404', (await get(`http://127.0.0.1:${port}/img/${img}`)) === 404);
    const ws1 = await join(port, 'k1');
    ok('картинка ведущего с ключом соединения — 200', (await get(`http://127.0.0.1:${port}/img/${img}?k=${ws1.ftok}`)) === 200);
    ws1.ws.close();
    await app.close();
    // перезапуск приложения ведущего: ответ на прежний запрос — с диска, второй раз не выполняется
    app = await launch({});
    p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.evaluate(o => api.netHostStart(o), { port, name: 'Ведущий', campId: 'sv2camp' });
    const ws2 = await join(port, 'k2');
    const ans = await new Promise(r => {
      ws2.ws.on('message', d => {
        try {
          const m = JSON.parse(String(d));
          if (m.t === 'res' && m.id === 'rid-host') r(m);
        } catch (e) {
          /* двоичный кадр */
        }
      });
      ws2.ws.send(JSON.stringify({ t: 'req', op: 'note', act: 'new', id: 'rid-host', title: 'x' }));
      setTimeout(() => r(null), 5000);
    });
    ok(
      'повтор запроса после перезапуска ведущего — прежний ответ с диска',
      ans && ans.text === 'Записка создана (с диска)',
      JSON.stringify(ans)
    );
    ws2.ws.close();
    await p.evaluate(() => api.netHostStop(true));
    await app.close();
    // 11. журнал: сбой сразу после журнала — файлы не тронуты; при следующем запуске операция дописана
    app = await launch({ VTT_TX_CRASH: 'txcrash' });
    p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    const ended = new Promise(r => app.process().once('exit', code => r(code)));
    p.evaluate(() =>
      api.dataTx([
        { char: { id: 'txcrash1', name: 'Получатель', system: 'gurps4', data: {} } },
        { char: { id: 'txcrash2', name: 'Отправитель', system: 'gurps4', data: {} } },
      ])
    ).catch(() => {});
    const code = await Promise.race([ended, sleep(8000).then(() => 'нет')]);
    const J = fs.existsSync(path.join(ud, 'tx')) ? fs.readdirSync(path.join(ud, 'tx')).filter(f => /^tx-.*\.json$/.test(f)) : [];
    if (!J.length) console.log('   папка tx:', fs.existsSync(path.join(ud, 'tx')) ? fs.readdirSync(path.join(ud, 'tx')).join() : 'нет');
    ok(
      'сбой посередине: журнал есть, файлы операции не тронуты',
      code === 91 &&
        J.length === 1 &&
        !fs.existsSync(path.join(ud, 'characters', 'txcrash1.json')) &&
        !fs.existsSync(path.join(ud, 'characters', 'txcrash2.json')),
      'код ' + code + ', журналов ' + J.length
    );
    app = await launch({});
    p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    ok(
      'следующий запуск: операция дописана целиком, журнал убран',
      fs.existsSync(path.join(ud, 'characters', 'txcrash1.json')) &&
        fs.existsSync(path.join(ud, 'characters', 'txcrash2.json')) &&
        !fs.readdirSync(path.join(ud, 'tx')).some(f => /^tx-.*\.json$/.test(f))
    );
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await app.close().catch(() => {});
    slow.close();
  }
}
// игрок входит в игру ведущего (без пароля): ключ соединения из приветствия
function join(port, key) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/vtt`);
    const t = setTimeout(() => rej(new Error('нет приветствия ведущего')), 8000);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 2, name: 'Игрок', key })));
    ws.on('message', d => {
      try {
        const m = JSON.parse(String(d));
        if (m.t === 'welcome') (clearTimeout(t), res({ ws, ftok: m.ftok }));
      } catch (e) {
        /* двоичный кадр */
      }
    });
    ws.on('error', rej);
  });
}

(async () => {
  await nodePart();
  await appPart();
  const bad = res.filter(x => !x).length;
  console.log(`\n${res.length - bad}/${res.length}`);
  process.exit(bad ? 1 : 0);
})();
