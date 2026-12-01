// Публикация выпуска на GitHub: выпуск с тегом v<версия> и установщиком dist/VTT-Workshop-Setup-<версия>.exe,
// описание — пункты «Что нового» этой версии (app/whatsnew.json). Отсюда берет обновления app/updates.js.
// Ключ доступа: переменная GH_TOKEN (или GITHUB_TOKEN), иначе — из хранилища git (`git credential fill`, тот же вход,
// что и для git push). Запуск только по решению автора: node tools/release.js [владелец/репозиторий] [--draft]
const fs = require('fs'),
  path = require('path'),
  { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const repo = process.argv.slice(2).find(a => /^[\w.-]+\/[\w.-]+$/.test(a)) || 'Telraden/VTTWorkshop',
  draft = process.argv.includes('--draft');
const ver = /version:\s*'([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8'))[1],
  exe = path.join(ROOT, 'dist', `VTT-Workshop-Setup-${ver}.exe`),
  notes = (JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'whatsnew.json'), 'utf8'))[ver] || []).map(x => '- ' + x).join('\n');
if (!fs.existsSync(exe)) throw new Error('нет установщика ' + exe + ' — сначала npm run installer');

function token() {
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
  const m = /^password=(.+)$/m.exec(out);
  if (!m) throw new Error('нет ключа доступа к GitHub: задайте GH_TOKEN');
  return m[1].trim();
}
(async () => {
  const T = token(),
    H = { Authorization: 'Bearer ' + T, Accept: 'application/vnd.github+json', 'User-Agent': 'VTT-Workshop-release' };
  const api = async (url, o = {}) => {
    const r = await fetch(url, { ...o, headers: { ...H, ...(o.headers || {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${r.status} ${url}: ${j.message || ''}`);
    return j;
  };
  const tag = 'v' + ver;
  let rel = await api(`https://api.github.com/repos/${repo}/releases/tags/${tag}`).catch(() => null);
  if (!rel)
    rel = await api(`https://api.github.com/repos/${repo}/releases`, {
      method: 'POST',
      body: JSON.stringify({ tag_name: tag, name: `VTT Workshop ${ver}`, body: notes, draft }),
    });
  const name = path.basename(exe);
  for (const a of rel.assets || []) if (a.name === name) await api(a.url, { method: 'DELETE' }).catch(() => {});
  const data = fs.readFileSync(exe);
  const up = await api(`https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(data.length) },
    body: data,
  });
  console.log(`выпуск ${tag}: ${rel.html_url}\nустановщик: ${up.browser_download_url} (${(data.length / 1048576).toFixed(1)} МБ)`);
})().catch(e => {
  console.error('ошибка:', e.message);
  process.exit(1);
});
