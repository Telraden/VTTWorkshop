// el-guard: разрешения страниц и журнал ошибок (main-guard.js, 20.12.2026). Electron, данные во временной папке.
// Разрешения: камера и микрофон, место, уведомления, MIDI — отказ без вопроса; запись в буфер обмена — как прежде.
// Журнал: ошибка и отказ промиса в окне и необработанный отказ в главном процессе — в logs\errors.log; повтор одного
// текста не пишется дважды.
// Запуск: node tools/tests/el-guard.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs'),
  path = require('path');
const { elLaunch } = require('./el-launch');
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 400));
};
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2]));
  const p = await app.firstWindow();
  p.on('dialog', d => d.accept());
  await p.waitForFunction(() => window.api && window.api.desktop && document.querySelector('#view, main'), null, { timeout: 30000 });
  await p.waitForTimeout(1000);
  const logs = await app.evaluate(({ app: a }) => a.getPath('logs'));
  const f = path.join(logs, 'errors.log');
  ok('папка журнала — во временных данных проверки', /vtt-test-ud-/.test(logs), logs);

  const perm = await p.evaluate(async () => {
    const out = {};
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      out.media = 'granted';
    } catch (e) {
      out.media = e.name;
    }
    out.geo = await new Promise(r =>
      navigator.geolocation.getCurrentPosition(
        () => r('granted'),
        e => r('code ' + e.code),
        { timeout: 5000 }
      )
    );
    out.notif = await Notification.requestPermission();
    try {
      await navigator.requestMIDIAccess({ sysex: true });
      out.midi = 'granted';
    } catch (e) {
      out.midi = e.name;
    }
    return out;
  });
  ok('микрофон — отказ', perm.media !== 'granted', perm.media);
  ok('место — отказ', perm.geo === 'code 1', perm.geo);
  ok('уведомления — отказ', perm.notif === 'denied', perm.notif);
  ok('MIDI с sysex — отказ', perm.midi !== 'granted', perm.midi);
  await p.bringToFront();
  await p.focus('body');
  const clip = await p.evaluate(() =>
    navigator.clipboard.writeText('el-guard').then(
      () => 'ok',
      e => e.name
    )
  );
  ok('буфер обмена: запись работает', clip === 'ok', clip);

  await p.evaluate(() => {
    setTimeout(() => {
      throw new Error('el-guard-throw');
    });
    const er = new Error('el-guard-reject');
    for (let i = 0; i < 3; i++) Promise.reject(er);
  });
  await app.evaluate(() => {
    Promise.reject(new Error('el-guard-main'));
  });
  await p.waitForTimeout(1500);
  const t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  ok('журнал: ошибка окна', /окно: ошибка: .*el-guard-throw/.test(t), t.slice(0, 300));
  ok(
    'журнал: отказ промиса в окне — один раз',
    (t.match(/el-guard-reject/g) || []).length === 1,
    (t.match(/el-guard-reject/g) || []).length
  );
  ok('журнал: отказ промиса в главном процессе', /main: необработанный отказ промиса: .*el-guard-main/.test(t));
  // «О программе» → «Открыть журнал ошибок»: открывается файл журнала (окно Блокнота в проверке не открывается)
  await app.evaluate(({ shell }) => {
    shell.openPath = q => ((global.__opened = q), Promise.resolve(''));
  });
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(1200);
  await p.evaluate(() => window.SetUi && SetUi.revealAll && SetUi.revealAll());
  const btn = await p.$('[data-openlog]');
  ok('«Открыть журнал ошибок» в настройках', !!btn);
  // группа «О программе» может быть свернута: нажатие — как с клавиатуры, без прокрутки к кнопке
  if (btn) await p.evaluate(() => document.querySelector('[data-openlog]').click());
  await p.waitForTimeout(500);
  const opened = await app.evaluate(() => global.__opened || '');
  ok('кнопка открывает файл журнала', opened === f, opened);
  await app.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `el-guard: ${bad} из ${res.length} не прошли` : `el-guard: все ${res.length} прошли`);
  process.exit(bad ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
