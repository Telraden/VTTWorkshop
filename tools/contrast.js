// Контраст мелких подписей на темах по умолчанию (WCAG AA: 4,5:1 для обычного текста).
// Берет цвета из app/assets/tokens/colors.css и правки поверх них из app/style.css (блоки с [data-theme="…"] { --c-…: #… }).
// Запуск: node tools/contrast.js — таблица по обеим темам; --check — код выхода 1, если текст подписей не проходит.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'app');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
// map — карта стола в светлой теме: своя темная зона ([data-theme="light"] .tb-c), считается отдельно
const vars = { dark: {}, light: {}, map: {} };
function take(css) {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // только блоки самой темы (:root, [data-theme=…]); блок с потомком («[data-theme="light"] .tb-c») — не тема целиком
    const parts = m[1]
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split(',')
        .map(x => x.trim()),
      themes = [];
    if (parts.some(x => /^(:root|\[data-theme="?dark"?\])$/.test(x))) themes.push('dark');
    if (parts.some(x => /^\[data-theme="?light"?\]$/.test(x))) themes.push('light');
    if (parts.some(x => /^\[data-theme="?light"?\] \.tb-c$/.test(x))) themes.push('map');
    if (!themes.length) continue;
    for (const d of m[2].matchAll(/(--c-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) for (const t of themes) vars[t][d[1]] = d[2];
  }
}
take(read('assets/tokens/colors.css'));
take(read('style.css'));
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// текст подписей: основной, вторичный и приглушенный; акценты, которыми пишут мелкий текст
const TEXT = ['--c-text', '--c-text-2', '--c-text-3', '--c-turquoise', '--c-sea', '--c-crimson', '--c-success', '--c-warning', '--c-mana'],
  MUST = new Set(['--c-text', '--c-text-2', '--c-text-3', '--c-turquoise', '--c-sea', '--c-crimson']),
  BG = ['--c-bg', '--c-panel-1', '--c-panel-2', '--c-panel-3'];
let fails = 0;
for (const th of ['dark', 'light', 'map']) {
  if (!Object.keys(vars[th]).length) continue;
  const name = { dark: 'Темная тема', light: 'Светлая тема', map: 'Светлая тема, карта стола (темная зона)' }[th];
  console.log(`\n${name} (текст на фоне, панели 1, 2, 3)`);
  for (const t of TEXT) {
    const V = vars[th];
    if (!V[t]) continue;
    const r = BG.map(b => ratio(V[t], V[b]));
    const bad = MUST.has(t) && r.some(x => x < 4.5);
    if (bad) fails++;
    console.log(
      `  ${t.padEnd(16)} ${V[t]}  ${r.map(x => x.toFixed(2).padStart(5)).join('  ')}  ${r.every(x => x >= 4.5) ? 'AA' : bad ? 'НЕ ПРОХОДИТ' : 'ниже AA (не для мелкого текста)'}`
    );
  }
}
console.log(fails ? `\nконтраст: не проходит строк — ${fails}` : '\nконтраст: OK (текст подписей не ниже 4,5:1)');
if (process.argv.includes('--check') && fails) process.exit(1);
