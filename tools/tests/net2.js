// Сетевая игра через туннель без белого IP (нужен интернет): ведущий открывает доступ через localtunnel (встроен),
// игрок подключается по выданной ссылке https://….loca.lt и получает персонажа. Запуск: node tools/tests/net2.js
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(() =>
      api.charSave({ id: 't-hero', name: 'Путник', system: 'gurps4', data: { total: 150 }, fields: {}, netAccess: { mode: 'all' } })
    );
    await h.evaluate(() => api.netHostStart({ port: 30992, pw: 'pw', name: 'Мастер' }));
    const st = await h.evaluate(() => api.netTunnel('localtunnel').catch(e => ({ err: e.message })));
    const url = st.tunnel && st.tunnel.url;
    ok('localtunnel выдал ссылку', /^https:\/\/.+/.test(url || ''), url || JSON.stringify(st));
    if (url) {
      const cs = await p.evaluate(u => api.netConnect({ url: u, pw: 'pw', name: 'Петя' }).catch(e => ({ err: e.message })), url);
      ok(
        'игрок подключился по ссылке туннеля',
        cs.on && cs.chars && cs.chars.some(c => c.name === 'Путник'),
        JSON.stringify(cs).slice(0, 200)
      );
      if (cs.on) {
        await p.evaluate(() => api.netPick('t-hero'));
        const t0 = Date.now();
        while (Date.now() - t0 < 15000 && !fs.existsSync(path.join(udP, 'characters', 't-hero.json')))
          await new Promise(r => setTimeout(r, 200));
        ok('персонаж пришел через туннель', fs.existsSync(path.join(udP, 'characters', 't-hero.json')));
      }
    }
    await h.evaluate(() => api.netHostStop());
  } catch (e) {
    ok('без исключений', false, e.message);
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
    for (const d of [udH, udP]) fs.rmSync(d, { recursive: true, force: true });
  }
  const bad = res.filter(x => !x).length;
  console.log(`net2: ${res.length - bad} из ${res.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
