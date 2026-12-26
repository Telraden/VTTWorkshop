// Папка «Игроки» кампании игры по сети (решение автора 20.12.2026: «игроки оттуда себе могут иконки/токены игроков
// подтягивать (своя папка)»). Ведущий: plibHttp — ответ сервера игры на /plib/list и /plib/file. Только подключенному
// игроку с ключом соединения, только внутри папки «Игроки» кампании игры (lib.safe — без «..», дисков и ссылок
// наружу), только картинки. Игрок: plibApi(C) — список и файл с сервера ведущего (main-lib.js, окно app/lib-win.js).
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const { getRaw } = require('./net-fetch');

// true — ответ отдан (адрес /plib/…)
function plibHttp(u, res, lib, H) {
  const pl = u.pathname.match(/^\/plib\/(list|file)$/);
  if (!pl) return false;
  const k = String(u.searchParams.get('k') || ''),
    who = k.length >= 32 && [...H.clients.values()].find(x => x.ok && x.ftok === k),
    dir = who && lib && H.campId ? lib.campDir(H.campId, H.campName) : null,
    root = dir ? path.join(dir, 'Игроки') : null,
    rel = String(u.searchParams.get('rel') || '').slice(0, 400),
    p = root && lib.safe(root, rel);
  const head = t => ({ 'content-type': t, 'cache-control': 'no-store', 'bypass-tunnel-reminder': '1' });
  try {
    if (p && pl[1] === 'list') {
      const L = lib.list(p);
      res.writeHead(200, head('application/json; charset=utf-8'));
      res.end(JSON.stringify({ dirs: L.dirs, files: L.files }));
      return true;
    }
    const e = path.extname(rel).slice(1).toLowerCase();
    if (p && pl[1] === 'file' && lib.MIME[e] && fs.existsSync(p) && fs.statSync(p).isFile()) {
      res.writeHead(200, head(lib.MIME[e]));
      pipeline(fs.createReadStream(p), res, () => {});
      return true;
    }
  } catch (err) {
    /* ниже — 404 */
  }
  res.writeHead(404);
  res.end();
  return true;
}

// у игрока: C — состояние клиента (адрес ведущего, ключ соединения)
const plibApi = C => ({
  plib: (op, rel) => getRaw(C, `/plib/${op === 'list' ? 'list' : 'file'}?rel=${encodeURIComponent(String(rel || ''))}`),
  libClient: () => !!(C.ws && C.http && C.ftok),
});

module.exports = { plibHttp, plibApi };
