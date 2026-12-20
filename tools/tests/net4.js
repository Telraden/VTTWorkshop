// Сетевая игра, 0.040a: игрок на столе ведущего остается на столе, когда ему приходит персонаж.
// Жалоба тестера: «я тебе лист персонажа отправил — и у меня вместо карты открылся перс». Причина: событие char с mine переводило
// главное окно игрока на лист даже со стола. Теперь со стола лист не открывается сам (только по действию игрока), а с главной — как раньше.
// Две копии приложения из исходников (ведущий и игрок). Запуск: node tools/tests/net4.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30994;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net4-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net4-p-')),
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
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow();
    const p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(async () => {
      await api.charSave({
        id: 'n4-a',
        name: 'Общий А',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'all', who: [] },
      });
      await api.charSave({
        id: 'n4-b',
        name: 'Общий Б',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'all', who: [] },
      });
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await wait(async () => ((await p.evaluate(() => api.netStatus())).client.chars || []).length > 0);
    const view = () => p.evaluate(() => VTT.state.view);
    // 1) ведущий открыл стол — окно игрока на столе
    await h.evaluate(() => VTT.go('table'));
    const onTable = await wait(async () => (await view()) === 'table', 20000);
    ok('игрок на столе ведущего (главное окно перешло на «Стол»)', onTable, await view());
    // 2) игрок берет персонажа, пока смотрит на стол: вид остается «стол»
    await p.evaluate(() => api.netPick('n4-a'));
    const got = await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'n4-a');
    ok('персонаж выдан игроку', got);
    await new Promise(r => setTimeout(r, 1500));
    ok('со стола лист сам не открылся: вид остался «стол»', (await view()) === 'table', await view());
    // 3) ведущий меняет персонажа игрока — вид тот же
    await h.evaluate(async () => {
      const c = await api.charLoad('n4-a');
      c.data.note = 'правка ведущего';
      await api.charSave(c);
    });
    await wait(async () => ((await p.evaluate(() => api.charLoad('n4-a'))) || { data: {} }).data.note === 'правка ведущего');
    await new Promise(r => setTimeout(r, 800));
    ok('правка персонажа ведущим вид не меняет', (await view()) === 'table', await view());
    // 4) смена персонажа (второй выбор) со стола — тоже без перехода
    await p.evaluate(() => api.netPick('n4-b'));
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'n4-b');
    await new Promise(r => setTimeout(r, 1200));
    ok('второй выбор персонажа вид не меняет', (await view()) === 'table', await view());
    // 5) своя кнопка: лист открывается по действию игрока
    await p.evaluate(() => VTT.go('char', { charId: 'n4-b', tab: 'sheet', char: null }));
    const sheet = await wait(async () => (await view()) === 'char');
    ok('лист открывается по действию игрока', sheet, await view());
    // 6) с главной (не со стола) новый персонаж по-прежнему открывает лист
    await p.evaluate(() => VTT.go('home'));
    await new Promise(r => setTimeout(r, 500));
    await p.evaluate(() => api.netPick('n4-a'));
    const opened = await wait(async () => (await view()) === 'char', 8000);
    ok('с главной экрана персонаж открывает лист (прежнее поведение)', opened, await view());
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
  }
  const good = res.filter(Boolean).length;
  console.log(`net4: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
