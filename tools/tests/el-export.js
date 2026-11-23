// Экспорт листа в самом приложении (Electron, без --dbg): альбомный PDF и HTML-файл. Окно выбора файла заменено папкой
// из переменной VTT_TEST_SAVE. Проверяется, что PDF альбомный и не пустой, а HTML собран целиком.
// Запуск: xvfb-run -a node tools/tests/el-export.js [папка приложения]
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path');
(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-exp-'));
  const app = await _electron.launch({
    executablePath: path.join(__dirname, '..', '..', 'node_modules', 'electron', 'dist', 'electron'),
    args: [process.argv[2] || path.join(__dirname, '..', '..'), '--no-sandbox'],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1', VTT_TEST_SAVE: out },
  });
  const p = await app.firstWindow(),
    errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.setDefaultTimeout(8000);
  await p.waitForTimeout(2500);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(2500);
  await p.click('[data-tab="export"]');
  await p.waitForTimeout(500);
  await p.click('[data-ex="landpdf"]');
  await p.waitForTimeout(5000);
  await p.click('[data-ex="html"]');
  await p.waitForTimeout(2500);
  const files = fs.readdirSync(out);
  const pdf = files.find(f => f.endsWith('.pdf')),
    html = files.find(f => f.endsWith('.html'));
  const buf = pdf ? fs.readFileSync(path.join(out, pdf)) : Buffer.alloc(0),
    txt = buf.toString('latin1');
  const box = (txt.match(/\/MediaBox\s*\[\s*([\d.\s-]+)\]/) || [])[1] || '',
    [, , w, h] = box.trim().split(/\s+/).map(Number);
  const pages = (txt.match(/\/Type\s*\/Page[^s]/g) || []).length;
  const h5 = html ? fs.readFileSync(path.join(out, html), 'utf8') : '';
  console.log('PDF:', pdf || 'нет', '| страниц', pages, '| лист', w, '×', h, '| альбомный:', w > h);
  console.log(
    'HTML:',
    html || 'нет',
    '| знаков',
    h5.length,
    '| шапка и блоки:',
    h5.includes('pf-head') && (h5.match(/class="w[ "]/g) || []).length >= 5,
    '| картинки внутри:',
    !/vttimg:/.test(h5)
  );
  const ok = pdf && w > h && pages >= 1 && h5.startsWith('<!doctype html>') && !errs.length;
  console.log(errs.join('\n') || (ok ? 'OK' : 'ЕСТЬ ОШИБКИ'));
  await app.close();
  process.exit(ok ? 0 : 1);
})();
