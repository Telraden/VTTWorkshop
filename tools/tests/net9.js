// Сетевая игра: сквозная проверка цепочки «персонаж игрока» (просьба автора 20.12.2026: «ситуация с персами прям
// настораживает», «их удалением и передобавлением», «поломка импорта копий», «игрок смог нового перса с 0 сделать и
// в кампейн внести, а вот при импорте старого … все еще нельзя было выбрать ему его», «хотя я видел перса и выдал доступ»).
// Две копии приложения (ведущий и игрок, у каждой свои данные), кампания «camp9». На каждом шаге: у ведущего ровно один
// такой персонаж, он за игроком, перед каждой заменой прежняя версия — в истории версий.
//  1. игрок приносит персонажа;
//  2. ведущий удаляет его и импортирует файл копии игрока (в нем пометки «копия из сетевой игры»), выдает доступ игроку;
//     игрок входит — персонаж за ним, второго не появилось;
//  3. у ведущего лежит персонаж кампании, записанный когда-то как копия (прежняя поломка импорта): при запуске игры
//     он снова персонаж кампании, игрок его видит и берет, прежний вид — в истории;
//  4. перезапуск обоих приложений, игра на том же адресе: игрок возвращается сам, персонаж тот же;
//  5. новая игра на другом адресе (новый туннель): игрок подключается — персонаж тот же, у ведущего — правка игрока;
//  6. вылет приложения игрока посреди игры: после запуска — в игре, персонаж тот же;
//  7. игрок удаляет свою копию и импортирует свой старый файл, приносит снова — ложится на прежнего, не вторым;
//  8. у игрока свой лист с тем же номером, что у выданного ведущим: персонаж за игроком, обе версии целы (одна — в истории).
// Запуск: node tools/tests/net9.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 31005,
  CAMP = { campId: 'camp9', campName: 'Кампания 9' };
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net9-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net9-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 12000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        if (await f()) return true;
      } catch (e) {
        /* еще нет */
      }
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const launch = ud => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  const files = (ud, all) =>
    fs
      .readdirSync(path.join(ud, 'characters'))
      .filter(f => f.endsWith('.json'))
      .map(f => JSON.parse(fs.readFileSync(path.join(ud, 'characters', f), 'utf8')))
      .filter(c => all || !c.netHost);
  const named = n => files(udH).filter(c => c.name === n);
  const hist = (ud, id) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(ud, 'history', id + '.json'), 'utf8'));
    } catch (e) {
      return [];
    }
  };
  let host = await launch(udH),
    pl = await launch(udP),
    h,
    p;
  const ready = async app => {
    const w = await app.firstWindow();
    await w.waitForFunction(() => typeof api !== 'undefined' && !!window.VTT, null, { timeout: 30000 });
    await w.waitForTimeout(800);
    return w;
  };
  const st = () => p.evaluate(() => api.netStatus()).then(s => s.client);
  const inGame = (ms = 15000) => wait(async () => (await st()).state === 'в игре', ms);
  const mineIs = (id, ms = 15000) => wait(async () => (await st()).charId === id, ms);
  const hostGo = (port, newRun) => h.evaluate(o => api.netHostStart(o), { port, pw: '', name: 'Мастер', ...CAMP, newRun });
  const join = port => p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '', name: 'Вася' }), port);
  try {
    h = await ready(host);
    p = await ready(pl);
    // 1. игрок приносит персонажа
    await p.evaluate(() =>
      api.charSave({ id: 'p-alk', name: 'Алькарин', system: 'gurps4', data: { total: 150, note: 'с нуля' }, fields: {} })
    );
    await hostGo(PORT, true);
    await join(PORT);
    await inGame();
    await p.evaluate(() => api.netUpload('p-alk'));
    ok('1. принесенный персонаж за игроком', await mineIs('p-alk'));
    ok('1. у ведущего один «Алькарин»', named('Алькарин').length === 1);
    // файл копии игрока: так его выгружает «Экспорт» (с пометками сетевой игры)
    const copyFile = fs.readFileSync(path.join(udP, 'characters', 'p-alk.json'), 'utf8');
    ok('копия игрока помечена «из сетевой игры»', /"netHost"/.test(copyFile) && /"netMine"/.test(copyFile));
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 400));
    // 2. ведущий удаляет и импортирует файл копии игрока, выдает доступ этому игроку
    fs.unlinkSync(path.join(udH, 'characters', 'p-alk.json'));
    await h.evaluate(t => VTT.importChar({ name: 'Алькарин.json', text: t }), copyFile);
    const imp = named('Алькарин')[0] || {};
    ok(
      '2. импорт копии: без пометок сетевой игры, в кампании',
      imp.id && !imp.netHost && !imp.netMine && !imp.netByKey && !imp.netRun && imp.campId === CAMP.campId,
      JSON.stringify({ id: imp.id, h: imp.netHost, camp: imp.campId })
    );
    const B = imp.id;
    await h.evaluate(async id => {
      const c = await api.charLoad(id);
      c.netAccess = { mode: 'owners', who: ['Вася'] };
      await api.charSave(c);
    }, B);
    await h.evaluate(() => api.netAccess && api.netAccess());
    // 3. прежняя поломка: персонаж кампании, записанный как копия из сетевой игры
    fs.writeFileSync(
      path.join(udH, 'characters', 'h-brk.json'),
      JSON.stringify({
        id: 'h-brk',
        name: 'Брокен',
        system: 'gurps4',
        data: { total: 100 },
        fields: {},
        ...CAMP,
        campaign: CAMP.campName,
        netHost: 'http://old.example',
        netMine: true,
        netAccess: { mode: 'all' },
      })
    );
    await h.evaluate(() => api.netHostStop());
    await hostGo(PORT, false);
    const brk = JSON.parse(fs.readFileSync(path.join(udH, 'characters', 'h-brk.json'), 'utf8'));
    ok('3. испорченный персонаж кампании починен при запуске игры', !brk.netHost && !brk.netMine);
    ok('3. прежний вид — в истории версий', hist(udH, 'h-brk').length === 1);
    await join(PORT);
    await inGame();
    const L = (await st()).chars || [];
    ok(
      '3. игрок видит починенного',
      L.some(c => c.id === 'h-brk' && !c.limited),
      JSON.stringify(L.map(c => c.id))
    );
    ok('2. выданный ведущим импортированный — за игроком', await mineIs(B), (await st()).charId);
    ok('2. второго «Алькарина» у ведущего нет', named('Алькарин').length === 1, JSON.stringify(named('Алькарин').map(c => c.id)));
    ok('2. версия ведущего перед заменой — в истории', hist(udH, B).length >= 1, String(hist(udH, B).length));
    // 4. перезапуск обоих приложений, игра на том же адресе
    await host.close();
    await pl.close();
    host = await launch(udH);
    h = await ready(host);
    await hostGo(PORT, false);
    pl = await launch(udP);
    p = await ready(pl);
    ok('4. после перезапуска игрок сам в игре', await inGame(20000), (await st()).state);
    ok('4. персонаж тот же', await mineIs(B));
    ok('4. у ведущего один «Алькарин»', named('Алькарин').length === 1);
    // 5. новая игра на другом адресе: дома игрок правит
    await h.evaluate(() => api.netHostStop());
    await new Promise(r => setTimeout(r, 500));
    await p.evaluate(async id => {
      const c = await api.charLoad(id);
      c.data.note = 'дома';
      await api.charSave(c);
    }, B);
    await hostGo(PORT + 1, true);
    await join(PORT + 1);
    await inGame();
    ok('5. новый адрес: персонаж тот же', await mineIs(B));
    ok('5. у ведущего — правка игрока', await wait(() => (named('Алькарин')[0] || { data: {} }).data.note === 'дома'));
    ok('5. у ведущего один «Алькарин»', named('Алькарин').length === 1);
    // 6. вылет приложения игрока
    // вылет: приложение снимается целиком, со всеми процессами (на Windows — taskkill /T /F)
    const pid = pl.process().pid;
    if (process.platform === 'win32') require('child_process').execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    else pl.process().kill('SIGKILL');
    // окна убитого приложения закрываются не сразу: запуск — с повтором
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r, 2500));
      try {
        pl = await launch(udP);
        p = await ready(pl);
        break;
      } catch (e) {
        if (i === 4) throw e;
      }
    }
    ok('6. после вылета игрок сам в игре', await inGame(20000), (await st()).state);
    ok('6. персонаж тот же', await mineIs(B));
    // 7. игрок удаляет свою копию и импортирует свой старый файл, приносит снова
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 400));
    for (const c of files(udP, true).filter(c => c.name === 'Алькарин')) fs.unlinkSync(path.join(udP, 'characters', c.id + '.json'));
    await p.evaluate(t => VTT.importChar({ name: 'Алькарин.json', text: t }), copyFile.replace('с нуля', 'из файла'));
    const pc = files(udP, true).filter(c => c.name === 'Алькарин' && !c.netHost);
    ok('7. у игрока импорт без пометок сетевой игры', pc.length >= 1 && pc.every(c => !c.netMine), JSON.stringify(pc.map(c => c.id)));
    await join(PORT + 1);
    await inGame();
    const nu = pc.find(c => c.data.note === 'из файла');
    await p.evaluate(id => api.netUpload(id), nu.id);
    ok('7. принесен снова — лег на прежнего', await mineIs(B), (await st()).charId);
    ok(
      '7. у ведущего один «Алькарин» с версией из файла',
      await wait(() => named('Алькарин').length === 1 && named('Алькарин')[0].data.note === 'из файла')
    );
    ok(
      '7. перед заменой — в истории у ведущего',
      hist(udH, B).some(x => /до подключения игрока/.test(x.note))
    );
    // 8. у игрока свой лист с тем же номером, что у выданного: персонаж за игроком
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 400));
    await h.evaluate(() =>
      api.charSave({
        id: 'same-1',
        name: 'Близнец',
        system: 'gurps4',
        data: { total: 100, note: 'ведущий' },
        fields: {},
        campId: 'camp9',
        campaign: 'Кампания 9',
        netAccess: { mode: 'owners', who: ['Вася'] },
      })
    );
    await p.evaluate(() =>
      api.charSave({ id: 'same-1', name: 'Близнец', system: 'gurps4', data: { total: 90, note: 'игрок' }, fields: {} })
    );
    await join(PORT + 1);
    await inGame();
    await wait(async () => (await st()).charId === B);
    await p.evaluate(() => api.netPick('same-1'));
    ok('8. свой лист с тем же номером: персонаж за игроком', await mineIs('same-1'), (await st()).charId);
    // обе версии целы: у ведущего — версия игрока, его прежняя — в истории; или у игрока его лист — в истории
    const hs = (files(udH).find(c => c.id === 'same-1') || { data: {} }).data.note;
    ok(
      '8. ни одна версия не потеряна',
      (hs === 'игрок' && hist(udH, 'same-1').length >= 1) || hist(udP, 'same-1').some(x => /до того, как ведущий выдал/.test(x.note)),
      JSON.stringify({ hs, h: hist(udH, 'same-1').length, p: hist(udP, 'same-1').length })
    );
    ok('итог: у ведущего один «Алькарин»', named('Алькарин').length === 1);
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(`net9: ${res.length - bad} из ${res.length}`);
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
  process.exit(bad ? 1 : 0);
})();
