// Сервер ведущего, ответы по HTTP: картинки, звуки и вложения — только подключенному игроку с ключом соединения,
// папка «Игроки» — net-plib.js. Вынесено из net-main.js 26.12.2026.
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const { plibHttp } = require('./net-plib');

// адрес запроса; кривой («//») — null: new URL бросил бы исключение, и любой, у кого есть ссылка, мог бы без пароля
// вызывать у ведущего окно ошибки (26.12.2026)
const urlOf = req => {
  try {
    return new URL(req.url, 'http://x');
  } catch (e) {
    return null;
  }
};
// файл в ответ; не прочитался (удален, занят) или игрок оборвал загрузку — соединение закрывается, без исключения
const sendFile = (p, res) => pipeline(fs.createReadStream(p), res, () => {});

// H — состояние ведущего, dirs() — папки данных, filesFor(c) — вложения, открытые игроку, lib() — папки файлов
function makeHttp({ H, dirs, filesFor, FILE_NAME, IMG_RE, AUD_RE, lib }) {
  return function onHttp(req, res) {
    const u = urlOf(req);
    if (!u) {
      res.writeHead(400);
      return res.end();
    }
    const m = u.pathname.match(/^\/(img|aud)\/([^/]+)$/),
      fm = u.pathname.match(/^\/file\/([^/]+)$/);
    // вложение: ключ соединения игрока (выдан в приветствии) и право на него сейчас — иначе 404, как нет файла
    if (fm) {
      const name = path.basename(fm[1]),
        k = String(u.searchParams.get('k') || ''),
        c = k.length >= 32 && [...H.clients.values()].find(x => x.ok && x.ftok === k),
        p = dirs().FILEDIR && path.join(dirs().FILEDIR, name);
      if (c && p && FILE_NAME.test(name) && filesFor(c).has(name) && fs.existsSync(p)) {
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'bypass-tunnel-reminder': '1' });
        return sendFile(p, res);
      }
      res.writeHead(404);
      return res.end();
    }
    if (plibHttp(u, res, lib(), H)) return; // папка «Игроки» кампании игры (net-plib.js)
    // картинки и звуки — тоже только подключенному игроку с ключом соединения (внешний аудит 2, п. 9): прежде их
    // отдавали любому, кто знал адрес сервера и имя файла
    if (m) {
      const k = String(u.searchParams.get('k') || ''),
        who = k.length >= 32 && [...H.clients.values()].find(x => x.ok && x.ftok === k);
      const name = path.basename(m[2]),
        ok = !!who && (m[1] === 'img' ? IMG_RE.test(name) : AUD_RE.test(name)),
        p = path.join(m[1] === 'img' ? dirs().IMGDIR : dirs().AUDIODIR, name);
      if (ok && fs.existsSync(p)) {
        res.writeHead(200, {
          'content-type': m[1] === 'img' ? 'image/' + name.split('.')[1] : 'application/octet-stream',
          'cache-control': 'private, max-age=31536000',
          'bypass-tunnel-reminder': '1',
        });
        return sendFile(p, res);
      }
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'bypass-tunnel-reminder': '1' });
    res.end('VTT Workshop: сервер игры. Подключайтесь из приложения: «Сетевая игра» → «Подключиться к игре».');
  };
}

module.exports = { urlOf, makeHttp };
