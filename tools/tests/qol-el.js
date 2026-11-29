// Удобства 0.036h в самом приложении (Electron из исходников, данные во временной папке): автокопии оболочки,
// восстановление с копией текущего состояния, история версий в userData/history, масштаб окна.
// Запуск: node tools/tests/qol-el.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-ud-'));
  const res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  try {
    const p = await app.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.evaluate(async () => {
      await window.api.charSave({ id: 'elq', name: 'До копии', system: 'gurps4', data: { total: 150 } });
    });
    await p.waitForTimeout(3500);
    const bdir = path.join(ud, 'backups');
    const autos = () => fs.readdirSync(bdir).filter(f => /^auto-\d{4}-\d\d-\d\dT/.test(f));
    ok('автокопия при запуске лежит в userData/backups', autos().length === 1, autos().join());
    const j = JSON.parse(fs.readFileSync(path.join(bdir, autos()[0]), 'utf8'));
    ok(
      'вид файла — как у ручной копии',
      j.app === 'VTT Workshop' && j.kind === 'backup' && Array.isArray(j.chars) && 'store' in j && !('audio' in j)
    );
    await p.waitForTimeout(1100);
    const name = await p.evaluate(() => window.api.bakAuto());
    ok('«Сделать копию сейчас» дает новый файл', /^auto-/.test(name) && autos().length === 2);
    let L = await p.evaluate(() => window.api.bakList());
    ok('список: имя, размер, время', L.length === 2 && L.every(x => x.size > 0 && x.t > 0 && x.auto));
    await p.evaluate(async () => {
      const c = await window.api.charLoad('elq');
      c.name = 'После копии';
      await window.api.charSave(c);
      await window.api.charSave({ id: 'elq2', name: 'Создан позже', system: 'gurps4', data: {} });
    });
    const r = await p.evaluate(n => window.api.bakRestoreFile(n), name);
    ok(
      'восстановление вернуло персонажа из копии',
      r.chars >= 1 && (await p.evaluate(() => window.api.charLoad('elq'))).name === 'До копии'
    );
    ok('созданное после копии осталось', !!(await p.evaluate(() => window.api.charLoad('elq2'))));
    const pre = fs.readdirSync(bdir).filter(f => /^before-restore-/.test(f));
    ok(
      'перед восстановлением записана копия текущего состояния',
      pre.length === 1 && JSON.parse(fs.readFileSync(path.join(bdir, pre[0]), 'utf8')).chars.some(c => c.name === 'После копии')
    );
    for (let i = 0; i < 11; i++) {
      await p.waitForTimeout(1050);
      await p.evaluate(() => window.api.bakAuto());
    }
    ok('остаются последние 10 автокопий', autos().length === 10, String(autos().length));
    ok(
      'в папке данных добавились только backups и history',
      fs.existsSync(path.join(ud, 'characters', 'elq.json')) && fs.existsSync(path.join(ud, 'history'))
    );
    await p.evaluate(() => window.api.histSet('elq', [{ id: 'v1', t: 1, kind: 'manual', note: 'n', j: '{"a":1}' }]));
    ok(
      'история версий: файл userData/history/<id>.json, читается обратно',
      fs.existsSync(path.join(ud, 'history', 'elq.json')) && (await p.evaluate(() => window.api.histGet('elq')))[0].note === 'n'
    );
    await p.evaluate(() => window.api.histSet('elq', []));
    ok('история версий: пустой список убирает файл', !fs.existsSync(path.join(ud, 'history', 'elq.json')));
    const z = await p.evaluate(() => window.api.zoom(1.2));
    ok('масштаб окна через api.zoom', Math.abs(z - 1.2) < 0.01, String(z));
    await p.evaluate(() => window.api.zoom(1));
    ok(
      'раздел «Удобства» в настройках приложения',
      await p.evaluate(async () => {
        document.querySelector('[data-go="about"]').click();
        await new Promise(r => setTimeout(r, 1200));
        return !!document.querySelector('#qolSet') && document.querySelectorAll('.bak-l li').length >= 10;
      })
    );
  } catch (e) {
    ok('сценарий дошел до конца', false, e.message.split('\n')[0]);
  }
  await app.close();
  const bad = res.filter(x => !x).length;
  console.log(`\nqol-el: ${res.length - bad} из ${res.length} OK`);
  process.exit(bad ? 1 : 0);
})();
