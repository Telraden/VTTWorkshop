// YouTube-проигрыватель вживую и по сети (app/yt.js, net-main.js «net:yt», main-guard.js): две копии приложения из исходников,
// настоящий плеер YouTube (нужен интернет), звук окон выключен. Видео — Big Buck Bunny (Blender Foundation).
// Без Playwright: он роняет страницу Electron с кадром чужого сайта. Этот же файл — и запуск, и главный модуль копий.
// Запуск: node tools/tests/yt2.js
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const PORT = 31043,
  VID = 'aqz-KE-bpKQ',
  sleep = ms => new Promise(r => setTimeout(r, ms));

if (!process.versions.electron) {
  const { spawn } = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-yt2-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'yt2', main: 'm.js' }));
  fs.writeFileSync(path.join(dir, 'm.js'), `require(${JSON.stringify(__filename)})`);
  let good = 0,
    all = 0;
  const run = role =>
    new Promise(r => {
      const c = spawn(require('electron'), [dir, '--no-sandbox', '--user-data-dir=' + path.join(dir, role)], {
        env: { ...process.env, YT2: role, YT2DIR: dir },
      });
      const t = setTimeout(() => c.kill(), 90000);
      c.stdout.on('data', d => {
        for (const l of String(d).split(/\r?\n/))
          if (/^(OK|FAIL)/.test(l)) {
            all++;
            if (l.startsWith('OK')) good++;
            console.log(l);
          }
      });
      c.on('exit', () => (clearTimeout(t), r()));
    });
  Promise.all([run('host'), run('player')]).then(() => {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    console.log(`${good} из ${all}, ждали 10`);
    process.exit(good === 10 && all === 10 ? 0 : 1);
  });
} else {
  const { app } = require('electron');
  const role = process.env.YT2,
    f = n => path.join(process.env.YT2DIR, n + '.flag');
  const flag = (n, v = '1') => fs.writeFileSync(f(n), String(v));
  const wait = async n => {
    for (let i = 0; i < 400 && !fs.existsSync(f(n)); i++) await sleep(100);
    return fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8') : '';
  };
  const ok = (t, c, x = '') => console.log((c ? 'OK   ' : 'FAIL ') + role + ': ' + t + (c ? '' : ' ' + JSON.stringify(x).slice(0, 400)));
  app.on('render-process-gone', (e, w, d) => ok('окно не упало', false, d));
  let once = false;
  app.on('browser-window-created', (e, w) => {
    w.webContents.setAudioMuted(true);
    if (once) return;
    once = true;
    w.webContents.once('did-finish-load', () => void go(w).catch(e => (ok('прогон до конца', false, String(e)), app.exit(1))));
  });
  const go = async w => {
    const J = s => w.webContents.executeJavaScript(`(async()=>{${s}})()`, true);
    const st = () => J(`const s=(await VTT.Lazy.need('yt')).Yt.state();return JSON.parse(JSON.stringify(s))`);
    const till = async (q, ms = 25000) => {
      let s;
      for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (q((s = await st()))) return s;
      return s;
    };
    const click = k => J(`document.querySelector('#ytChip [data-yt="${k}"], #ytw [data-yt="${k}"]').click()`);
    await sleep(2500);
    let s;
    if (role === 'host') {
      await J(`await api.netHostStart({ port: ${PORT}, pw: '', name: 'Мастер' }); await VTT.go('net')`);
      await sleep(700);
      await J(`await VTT.Act.run('yt'); await (await VTT.Lazy.need('yt')).Yt.open();
        const i=document.querySelector('#ytw [name=u]'); i.value='https://youtu.be/${VID}?t=60'; i.form.requestSubmit()`);
      s = await till(s => s.P.s === 1 && s.P.t > 61);
      ok('настоящий YouTube играет со страницы приложения', s.P.s === 1 && s.P.t > 61, s);
      ok('название пришло от плеера', s.cur && /Bunny/.test(s.cur.n), s.cur);
      await click('hide');
      const t0 = s.P.t;
      await sleep(4000);
      s = await st();
      ok('окно скрыто — видео идет дальше', s.hidden && s.P.t - t0 > 3, [t0, s.P]);
      ok('звук при скрытом окне есть', w.webContents.isCurrentlyAudible());
      flag('ready');
      await wait('playing');
      s = await st();
      flag('place', JSON.stringify([s.P.t + (Date.now() - s.P.at) / 1000, Date.now()]));
      await wait('placed');
      await click('pp');
      await wait('paused');
      await click('stop');
      await wait('stopped');
    } else {
      await wait('ready');
      await J(`await api.netConnect({ url: '127.0.0.1:${PORT}', pw: '', name: 'Вася' })`);
      s = await till(s => s.ask);
      ok('пришел вопрос, видео само не включилось', s.ask && s.ask.id === VID && !s.cur, s);
      await click('yes');
      s = await till(s => s.P.s === 1 && s.P.t > 61);
      ok('после согласия играет, окно скрыто', s.P.s === 1 && s.hidden, s);
      await sleep(1500);
      flag('playing');
      const [t, at] = JSON.parse((await wait('place')) || '[0,0]');
      s = await st();
      const mine = s.P.t + (Date.now() - s.P.at) / 1000,
        his = t + (Date.now() - at) / 1000;
      ok('то же место, что у ведущего (до 5 с)', Math.abs(mine - his) < 5, [mine, his]);
      flag('placed');
      s = await till(s => s.P.s === 2, 8000);
      ok('пауза ведущего дошла', s.P.s === 2, s.P);
      flag('paused');
      s = await till(s => !s.cur, 8000);
      ok('остановка ведущего дошла', !s.cur, s);
      ok('журнал ошибок пуст', !(await J(`return ((await (api.logRead ? api.logRead() : { text: '' })).text || '')`)).includes('yt.js'));
      flag('stopped');
    }
    app.exit(0);
  };
  require('../../main.js');
}
