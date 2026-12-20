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
  // «О программе» → «Журнал ошибок»: окно в программе с записями, «Открыть файл» (Блокнот в проверке не открывается),
  // «Очистить» после вопроса, Esc закрывает
  await app.evaluate(({ shell }) => {
    shell.openPath = q => ((global.__opened = q), Promise.resolve(''));
  });
  // свои окна подтверждения вместо confirm() под автоматикой (askOk)
  await p.evaluate(() => ((window.__ownDialogs = true), VTT.go('about')));
  await p.waitForTimeout(1200);
  const btn = await p.$('[data-openlog]');
  ok('«Журнал ошибок» в «О программе»', !!btn && (await btn.textContent()) === 'Журнал ошибок');
  // группа «О программе» может быть свернута: нажатие — как с клавиатуры, без прокрутки к кнопке
  if (btn) await p.evaluate(() => document.querySelector('[data-openlog]').click());
  await p.waitForTimeout(600);
  const w = await p.evaluate(() => {
    const o = document.querySelector('.lgw');
    return (
      o && {
        role: o.getAttribute('role'),
        h: o.querySelector('h2').textContent,
        st: o.querySelector('.lgw-st').textContent,
        t: o.querySelector('.lgw-t').textContent,
      }
    );
  });
  ok('окно журнала: заголовок и роль', w && w.h === 'Журнал ошибок' && w.role === 'dialog', JSON.stringify(w && { h: w.h, role: w.role }));
  ok(
    'окно журнала: записи из файла',
    w && /el-guard-throw/.test(w.t) && /el-guard-main/.test(w.t) && /^Записей: \d+/.test(w.st),
    w && w.st
  );
  await p.click('.lgw [data-lg="file"]');
  await p.waitForTimeout(400);
  const opened = await app.evaluate(() => global.__opened || '');
  ok('«Открыть файл» — файл журнала', opened === f, opened);
  await p.click('.lgw [data-lg="clear"]');
  await p.waitForTimeout(400);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  ok(
    'Esc в вопросе «Очистить» — окно журнала остается, записи на месте',
    await p.evaluate(() => !!document.querySelector('.lgw') && !!document.querySelector('.lgw-t').textContent)
  );
  await p.click('.lgw [data-lg="clear"]');
  await p.waitForTimeout(400);
  // опасное действие: фокус на «Отмена», подтверждение — кнопкой «Очистить»
  await p.click('.ask-ok [data-ask="1"]');
  await p.waitForTimeout(600);
  const cl = await p.evaluate(() => document.querySelector('.lgw-st').textContent);
  ok('«Очистить» — журнал пуст', cl === 'Ошибок не было.' && !fs.existsSync(f), cl);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  ok('Esc закрывает окно журнала', await p.evaluate(() => !document.querySelector('.lgw')));
  await app.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `el-guard: ${bad} из ${res.length} не прошли` : `el-guard: все ${res.length} прошли`);
  process.exit(bad ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
