// Параметры запуска Electron для проверок (Windows и Linux).
// Без аргумента — приложение из исходников (electron из node_modules).
// Папка сборки (dist/VTT-Workshop-win32-x64) — запускается собранный VTT-Workshop.exe.
// Любая другая папка — исходники приложения в этой папке.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..', '..');

// Данные приложения — всегда во временной папке (--user-data-dir), если она не задана явно: проверки не должны
// оставлять персонажей, карты и сцены в настоящих данных пользователя.
function elLaunch(dir, env = {}, extra = []) {
  if (!extra.some(a => String(a).startsWith('--user-data-dir=')))
    extra = [...extra, '--user-data-dir=' + fs.mkdtempSync(path.join(require('os').tmpdir(), 'vtt-test-ud-'))];
  const d = path.resolve(dir || ROOT);
  const exe = ['VTT-Workshop.exe', 'VTT-Workshop'].map(f => path.join(d, f)).find(f => fs.existsSync(f) && fs.statSync(f).isFile());
  const base = { env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1', ...env } };
  if (exe) return { ...base, executablePath: exe, args: ['--no-sandbox', ...extra] };
  return { ...base, executablePath: require('electron'), args: [d, '--no-sandbox', ...extra] };
}

module.exports = { elLaunch, ROOT };
