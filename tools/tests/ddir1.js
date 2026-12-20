// ddir1: данные рядом с программой (main-datadir.js, решение автора 20.12.2026).
// Electron из исходников с --vtt-portable=<папка> (как будто программа стоит там) и --user-data-dir=<прежняя папка>
// (как %APPDATA%\VTT Workshop). Проверяется: перенос со сверкой (все файлы, те же байты, кэши не переносятся),
// прежняя папка цела, второй запуск не переносит снова, данные пишутся в новую папку; нет прав на запись — работа
// из прежней папки; в data\Служебное чужие файлы без отметки — перенос не делается, прежняя папка в работе.
// Запуск: node tools/tests/ddir1.js
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  crypto = require('crypto');
const { elLaunch } = require('./el-launch');
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 400));
};
const tmp = n => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-ddir-' + n + '-'));
const sha = p => crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');
const all = (root, rel = '') =>
  fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap(d => {
    const r = rel ? path.join(rel, d.name) : d.name;
    return d.isDirectory() ? all(root, r) : [r];
  });

// прежняя папка с данными: хранилище, персонаж, картинка, вложенная папка, кэш Chromium
function fillOld(dir) {
  const w = (rel, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  };
  w('store-ddir.json', JSON.stringify({ v: 'прежнее значение' }));
  w('characters/ddir-a.json', JSON.stringify({ id: 'ddir-a', name: 'Перенос', system: 'gurps4' }));
  w('images/0123456789abcdef0123.png', crypto.randomBytes(300000));
  w('icons/Токены/index.json', '[]');
  w('Cache/Cache_Data/junk', 'кэш');
  w('GPUCache/x', 'кэш');
}

async function run(base, old) {
  const app = await _electron.launch(elLaunch(null, {}, ['--user-data-dir=' + old, '--vtt-portable=' + base]));
  const p = await app.firstWindow();
  p.on('dialog', d => d.accept());
  await p.waitForFunction(() => window.VTT && VTT.state && window.api, null, { timeout: 30000 });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async () => ({ dir: await api.dataDir(), kv: await api.kvGet('ddir') }));
  return { app, p, ...r };
}

(async () => {
  // 1. перенос
  const old = tmp('old'),
    base = tmp('base');
  fillOld(old);
  const before = Object.fromEntries(all(old).map(f => [f, sha(path.join(old, f))]));
  let { app, p, dir, kv } = await run(base, old);
  const sys = path.join(base, 'data', 'Служебное');
  ok('папка данных — data рядом с программой', path.resolve(dir) === path.resolve(base, 'data'), dir);
  ok('прежнее значение читается после переноса', kv && kv.v === 'прежнее значение', JSON.stringify(kv));
  const mark = JSON.parse(fs.readFileSync(path.join(sys, 'vtt-data.json'), 'utf8'));
  ok('отметка переноса', mark.from && path.resolve(mark.from) === path.resolve(old) && mark.files === 4, JSON.stringify(mark));
  const same = Object.keys(before)
    .filter(f => !/^(Cache|GPUCache)[\\/]/.test(f))
    .every(f => fs.existsSync(path.join(sys, f)) && sha(path.join(sys, f)) === before[f]);
  ok('все файлы перенесены байт в байт', same);
  ok('кэш Chromium не перенесен', !fs.existsSync(path.join(sys, 'Cache', 'Cache_Data', 'junk')));
  // новая запись — в новую папку
  await p.evaluate(() => api.kvSet('ddir', { v: 'новое значение' }));
  await p.waitForTimeout(500);
  await app.close();
  const nv = JSON.parse(fs.readFileSync(path.join(sys, 'store-ddir.json'), 'utf8'));
  ok('новая запись — в data\\Служебное', nv.v === 'новое значение');
  const oldNow = all(old).filter(f => f !== 'перенесено.json');
  const oldSame = Object.keys(before).every(f => fs.existsSync(path.join(old, f)) && sha(path.join(old, f)) === before[f]);
  ok(
    'прежняя папка цела (те же файлы и байты)',
    oldSame,
    oldNow
      .filter(f => !before[f])
      .slice(0, 8)
      .join(', ')
  );
  ok('в прежней папке записка о переносе', fs.existsSync(path.join(old, 'перенесено.json')));
  ok('временной папки переноса не осталось', !fs.readdirSync(path.join(base, 'data')).some(n => n.startsWith('.перенос-')));
  // 2. второй запуск — без повторного переноса
  ({ app, p, dir, kv } = await run(base, old));
  const mark2 = JSON.parse(fs.readFileSync(path.join(sys, 'vtt-data.json'), 'utf8'));
  ok(
    'второй запуск: перенос не повторяется, данные новые',
    mark2.made === mark.made && kv && kv.v === 'новое значение',
    JSON.stringify(kv)
  );
  await app.close();

  // 3. нет прав на запись: на месте data — файл, папку не создать
  const old3 = tmp('old3'),
    base3 = tmp('base3');
  fillOld(old3);
  fs.writeFileSync(path.join(base3, 'data'), 'не папка');
  ({ app, p, dir, kv } = await run(base3, old3));
  ok('нет прав на запись: работа из прежней папки', path.resolve(dir) === path.resolve(old3) && kv && kv.v === 'прежнее значение', dir);
  await app.close();

  // 4. в data\Служебное чужие файлы без отметки — перенос не делается
  const old4 = tmp('old4'),
    base4 = tmp('base4');
  fillOld(old4);
  fs.mkdirSync(path.join(base4, 'data', 'Служебное'), { recursive: true });
  fs.writeFileSync(path.join(base4, 'data', 'Служебное', 'чужое.txt'), 'x');
  ({ app, p, dir, kv } = await run(base4, old4));
  ok(
    'чужая папка: работа из прежней, чужое не тронуто',
    path.resolve(dir) === path.resolve(old4) && fs.existsSync(path.join(base4, 'data', 'Служебное', 'чужое.txt'))
  );
  await app.close();

  const bad = res.filter(x => !x).length;
  console.log(bad ? `ddir1: ${bad} из ${res.length} не прошли` : `ddir1: все ${res.length} прошли`);
  process.exit(bad ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
