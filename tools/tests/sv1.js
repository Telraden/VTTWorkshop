// Сохранение по аудиту 17.12.2026 (notes/audit-save-sync-2026-12-17.md) в самом приложении (Electron из исходников,
// данные во временной папке): история версий одной записью (hist:add) не стирает записи, сделанные мимо окна;
// char:save отвечает номером версии; записи одного персонажа по очереди (картинка по ссылке); испорченный файл —
// копия .bad и сообщение; автокопии при запуске — только если данные менялись, по одной за день за 14 дней.
// Запуск: node tools/tests/sv1.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { elLaunch } = require('./el-launch.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-sv1-'));
  const res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  // папка копий заранее: 21 автокопия за 20 прошлых дней (по одной, в первый день — две), время файлов — в прошлом
  const bdir = path.join(ud, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  const z = n => String(n).padStart(2, '0');
  const dayName = (i, t) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return `auto-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${t}.json`;
  };
  const mk = [];
  for (let i = 1; i <= 20; i++) mk.push(dayName(i, '10-00-00'));
  mk.push(dayName(1, '11-00-00'));
  const old = Date.now() / 1000 - 30 * 86400;
  for (const f of mk) {
    fs.writeFileSync(path.join(bdir, f), JSON.stringify({ app: 'VTT Workshop', kind: 'backup', chars: [], store: {} }));
    fs.utimesSync(path.join(bdir, f), old, old);
  }
  // испорченный персонаж
  fs.mkdirSync(path.join(ud, 'characters'), { recursive: true });
  fs.writeFileSync(path.join(ud, 'characters', 'broken.json'), '{"id":"broken","name":"Обры');
  // сервер картинок: первая просьба отвечает через 1,5 с, следующие — сразу
  let hits = 0;
  const srv = http.createServer((q, r) => {
    const n = ++hits;
    setTimeout(
      () => {
        r.writeHead(200, { 'content-type': 'image/png' });
        r.end(PNG);
      },
      n === 1 ? 1500 : 0
    );
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const imgUrl = `http://127.0.0.1:${srv.address().port}/a.png`;
  const autos = () => fs.readdirSync(bdir).filter(f => /^auto-\d{4}-\d\d-\d\dT/.test(f));
  let app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  try {
    let p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    // сообщения на экране — запоминаются (сообщение о поврежденном файле приходит через 3 с после чтения)
    await p.evaluate(() => {
      window.__toasts = [];
      new MutationObserver(() => document.querySelectorAll('.toast').forEach(t => window.__toasts.push(t.textContent))).observe(
        document.body,
        {
          childList: true,
          subtree: true,
          characterData: true,
        }
      );
    });
    // автокопия при запуске: данные новее последней копии — копия есть; остаются последние 10 и по одной за 14 дней
    await p.waitForTimeout(3500);
    const A = autos();
    const want = new Set([...mk].sort().slice(-9));
    for (let i = 1; i <= 13; i++) want.add(dayName(i, i === 1 ? '11-00-00' : '10-00-00'));
    ok(
      'автокопии: при запуске сделана новая (данные новее последней)',
      A.length === want.size + 1 && A.some(f => !mk.includes(f)),
      A.length + ' / ' + (want.size + 1)
    );
    ok(
      'автокопии: остались последние 10 и последняя копия каждого из 14 дней, старше — удалены',
      [...want].every(f => A.includes(f)) && !A.includes(dayName(15, '10-00-00')) && !A.includes(dayName(20, '10-00-00')),
      A.filter(f => mk.includes(f)).length + ' старых'
    );
    // испорченный файл: копия как был и сообщение
    const list = await p.evaluate(() => api.charList());
    ok('испорченный персонаж не ломает список', Array.isArray(list) && !list.some(c => c.id === 'broken'));
    const bad = fs.readdirSync(path.join(ud, 'characters')).filter(f => /^broken\.json\.bad-/.test(f));
    ok('испорченный файл: рядом копия .bad-<хеш> (одна)', bad.length === 1, bad.join());
    await p.evaluate(() => api.charList());
    ok(
      'повторное чтение того же файла новой копии не делает',
      fs.readdirSync(path.join(ud, 'characters')).filter(f => /^broken\.json\.bad-/.test(f)).length === 1
    );
    ok(
      'испорченный файл: сообщение в окне',
      await p
        .waitForFunction(() => window.__toasts.some(x => /поврежден/.test(x)), null, { timeout: 6000 })
        .then(
          () => true,
          () => false
        )
    );
    // char:save отвечает номером версии и временем записи
    const r1 = await p.evaluate(() => api.charSave({ id: 'sv', name: 'Один', system: 'gurps4', data: { total: 100 } }));
    ok(
      'char:save: ответ { updated, rev }',
      r1 && typeof r1 === 'object' && typeof r1.updated === 'string' && Number.isFinite(r1.rev),
      JSON.stringify(r1)
    );
    // очередь записей: первая ждет картинку 1,5 с, вторая (позже) — нет; на диске должна остаться вторая
    await p.evaluate(u => {
      api.charSave({ id: 'svq', name: 'Ранняя', system: 'gurps4', data: {}, portrait: u });
      return new Promise(r => setTimeout(r, 100)).then(() =>
        api.charSave({ id: 'svq', name: 'Поздняя', system: 'gurps4', data: {}, portrait: u })
      );
    }, imgUrl);
    await p.waitForTimeout(2500);
    const q = JSON.parse(fs.readFileSync(path.join(ud, 'characters', 'svq.json'), 'utf8'));
    ok('две записи подряд с картинкой по ссылке: на диске поздняя', q.name === 'Поздняя', q.name);
    ok('картинка по ссылке — файлом', /^vttimg:\/\/i\//.test(String(q.portrait)), String(q.portrait).slice(0, 40));
    // история версий: окно (Versions) дописывает одну запись и не стирает запись, сделанную мимо окна (сеть)
    await p.evaluate(async () => {
      const c = await api.charLoad('sv');
      await VTT.Versions.snap(c, 'manual', 'первая из окна');
    });
    const hp = path.join(ud, 'history', 'sv.json');
    const L0 = JSON.parse(fs.readFileSync(hp, 'utf8'));
    L0.push({ id: 'net1', t: Date.now(), kind: 'manual', note: 'запись сети', name: 'Один', j: '{"x":1}' });
    fs.writeFileSync(hp, JSON.stringify(L0));
    await p.evaluate(async () => {
      const c = await api.charLoad('sv');
      c.name = 'Два';
      await VTT.Versions.snap(c, 'manual', 'вторая из окна');
    });
    const L1 = JSON.parse(fs.readFileSync(hp, 'utf8'));
    ok(
      'история: запись сети осталась, обе записи окна есть',
      L1.some(x => x.note === 'запись сети') && L1.some(x => x.note === 'первая из окна') && L1.some(x => x.note === 'вторая из окна'),
      L1.map(x => x.note).join(' | ')
    );
    const del = await p.evaluate(() => api.histDel('sv', 'net1'));
    ok('история: удаление одной записи по id', Array.isArray(del) && !del.some(x => x.id === 'net1') && del.length === L1.length - 1);
    // hist:add не повторяет тот же снимок подряд (кроме ручного)
    const a1 = await p.evaluate(() => api.histAdd('sv', { id: 'd1', t: 1, kind: 'day', note: '', j: '{"same":1}' }));
    const a2 = await p.evaluate(() => api.histAdd('sv', { id: 'd2', t: 2, kind: 'day', note: '', j: '{"same":1}' }));
    ok('история: тот же снимок подряд не повторяется', a2.length === a1.length, a1.length + ' / ' + a2.length);
    await p.waitForTimeout(1100);
    await p.evaluate(() => api.bakAuto());
    await p.waitForTimeout(1100);
    await app.close();
    // второй запуск без изменений данных: новой автокопии при запуске нет
    const before = autos().length;
    app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
    p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.waitForTimeout(3500);
    // что записано после последней копии первого запуска (для разбора провала)
    const lastT = Math.min(
      ...autos()
        .slice(-2)
        .map(f => fs.statSync(path.join(bdir, f)).mtimeMs)
    );
    const newer = [
      path.join(ud, 'characters'),
      path.join(ud, 'templates'),
      ...fs
        .readdirSync(ud)
        .filter(f => /^store-.*\.json$/.test(f))
        .map(f => path.join(ud, f)),
    ]
      .filter(f => fs.existsSync(f) && fs.statSync(f).mtimeMs > lastT - 1)
      .map(f => path.basename(f));
    ok('второй запуск без изменений: новой автокопии нет', autos().length === before, before + ' → ' + autos().length + ' ' + newer.join());
  } catch (e) {
    ok('без исключений', false, e.message);
  } finally {
    await app.close().catch(() => {});
    srv.close();
  }
  const bad = res.filter(x => !x).length;
  console.log(`\n${res.length - bad}/${res.length}`);
  process.exit(bad ? 1 : 0);
})();
