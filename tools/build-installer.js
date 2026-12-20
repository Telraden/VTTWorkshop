// Сборка установщика под Windows: проверка имен файлов, сборка приложения (pack:win) и makensis.
// Версия берется из APP.version в app/app.js (вид 0.031i) и сверяется с version в package.json (вид 0.0.31).
// makensis ищется в PATH, затем в обычных папках NSIS. Запуск: node tools/build-installer.js [--no-pack]
const { spawnSync } = require('child_process'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..');
const die = m => (console.error('ОШИБКА: ' + m), process.exit(1));
const run = (cmd, args, opt = {}) => {
  console.log('> ' + [cmd, ...args].join(' '));
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opt });
  if (r.error) die(r.error.message);
  if (r.status) die(cmd + ' завершился с кодом ' + r.status);
};

const disp = (fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8').match(/const APP = \{[^}]*version: '([^']+)'/) || [])[1];
if (!disp) die('не найдена APP.version в app/app.js');
const m = disp.match(/^(\d+)\.(\d{3})([a-z])$/);
if (!m) die('версия ' + disp + ' не вида 0.031i');
const ver = `${+m[1]}.0.${+m[2]}`;
const pkg = require(path.join(ROOT, 'package.json')).version;
if (pkg !== ver) die(`package.json: ${pkg}, а по app.js должно быть ${ver}`);
// сборка берет рабочую папку как есть: в общей папке так попала бы и чужая незакоммиченная правка — предупредить
// и сверить «Что нового» (из него tools/release.js берет описание выпуска)
const dirty = spawnSync(
  'git',
  ['status', '--porcelain', '--', 'app', 'main.js', 'net-main.js', 'preload.js', 'book-text.js', 'pdfform.js', 'package.json'],
  {
    cwd: ROOT,
    encoding: 'utf8',
  }
);
if (dirty.status === 0 && dirty.stdout.trim())
  console.warn('ВНИМАНИЕ: незакоммиченные правки попадут в установщик:\n' + dirty.stdout.trim().split('\n').slice(0, 20).join('\n'));
const wn = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'whatsnew.json'), 'utf8'));
if (!(wn[disp] || []).length)
  console.warn('ВНИМАНИЕ: в app/whatsnew.json нет пунктов для ' + disp + ' — tools/release.js такой выпуск не опубликует');

const nsisDirs = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
  .filter(Boolean)
  .map(d => path.join(d, 'NSIS', 'makensis.exe'));
const inPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['makensis'], { encoding: 'utf8' });
const makensis = inPath.status === 0 ? 'makensis' : nsisDirs.find(f => fs.existsSync(f));
if (!makensis) die('не найден makensis (NSIS)');

run(process.execPath, ['tools/ascii-names.js']);
if (!process.argv.includes('--no-pack')) run('npm run pack:win', [], { shell: true });
const src = path.join('dist', 'VTT-Workshop-win32-x64');
if (!fs.existsSync(path.join(ROOT, src, 'VTT-Workshop.exe'))) die('нет сборки ' + src);
// папка data рядом с exe — данные запуска сборки (main-datadir.js): в установщик не должна попасть
if (fs.existsSync(path.join(ROOT, src, 'data'))) die('в сборке есть папка data (данные запуска) — удалить ' + path.join(src, 'data'));
const out = path.join('dist', `VTT-Workshop-Setup-${disp}.exe`);
// makensis считает относительные пути от папки скрипта (installer), поэтому пути полные
const abs = p => path.join(ROOT, p);
// -INPUTCHARSET UTF8: скрипт в UTF-8 без BOM; на Windows makensis иначе читает его как ANSI и портит русские имена и тексты
run(makensis, [
  '-INPUTCHARSET',
  'UTF8',
  '-V2',
  '-DVERSION=' + ver,
  '-DDISPLAYVER=' + disp,
  '-DSRC=' + abs(src),
  '-DICON=' + abs(path.join('app', 'assets', 'brand', 'app-icon.ico')),
  '-DOUTFILE=' + abs(out),
  abs(path.join('installer', 'vtt.nsi')),
]);
const st = fs.statSync(path.join(ROOT, out));
console.log(`готово: ${out} (${(st.size / 1048576).toFixed(1)} МБ)`);
