// Вынесено из main.js (17.12.2026). VTT Workshop © Sardor Isakhodjaev
// Семейства шрифтов, установленных в системе (для выбора шрифта интерфейса, листа и блоков шаблона).
// Windows: семейства из .NET InstalledFontCollection (те же имена, что видит браузер); Linux: fc-list. Считается один раз.
// Асинхронно: главный процесс не ждет PowerShell (иначе на время запроса стоят все окна). Один запрос на запуск.
let FONTS = null;
function fontFamilies() {
  if (FONTS) return FONTS;
  const { execFile } = require('child_process');
  const run = (cmd, args) =>
    new Promise(res => execFile(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 15000 }, (e, out) => res(e ? '' : out || '')));
  return (FONTS = (async () => {
    const txt = await (process.platform === 'win32'
      ? run('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
        ])
      : run('fc-list', [':', 'family']));
    const out = new Set(
      txt
        .split(/\r?\n/)
        .map(l => l.split(',')[0].trim())
        .filter(Boolean)
    );
    return [...out].sort((a, b) => a.localeCompare(b));
  })());
}
module.exports = { fontFamilies };
