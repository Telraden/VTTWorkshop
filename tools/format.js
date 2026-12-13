// Единый вид кода: форматтер, затем выравнивание строк разметки HTM. Форматтер расставляет выражения ${…} от колонки,
// где они стоят, поэтому два шага повторяются, пока оба не перестанут что-либо менять (обычно 2–4 круга).
const { execSync } = require('child_process');
const run = c => execSync(c, { cwd: require('path').join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
// --check: ничего не менять, только сказать, приведен ли код к единому виду (входит в npm run check)
if (process.argv.includes('--check')) {
  let bad = '';
  try {
    run('npx prettier --check "app/*.js" main.js "main-*.js" "net-*.js" preload.js "tools/**/*.js"');
  } catch (e) {
    bad = 'форматтер';
  }
  if (!/строк разметки: 0 /.test(run('node tools/markup-indent.js --check'))) bad = bad || 'отступы разметки';
  console.log(bad ? `формат: НЕ приведен (${bad}) — запустите npm run format` : 'формат: OK');
  process.exit(bad ? 1 : 0);
}
for (let i = 1; i <= 10; i++) {
  run('npx prettier --write "app/*.js" main.js "main-*.js" "net-*.js" preload.js "tools/**/*.js"');
  const out = run('node tools/markup-indent.js');
  if (/строк разметки: 0 /.test(out)) {
    console.log('формат: готово, кругов', i);
    break;
  }
}
console.log(run('node tools/deps.js --write').trim());
