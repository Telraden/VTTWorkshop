// Сеть, общее для ведущего и игрока: счетчики трафика, сжатие сообщений, картинки только из приложения, листы персонажей по сети частями (cp). Вынесено из net-main.js (аудит 4, п. 5).
// VTT Workshop © Sardor Isakhodjaev
const zlib = require('zlib');
const { WebSocket } = require('ws');

// ---------- счетчики и сжатие ----------
// Каждое соединение считает исходящие байты за последнюю минуту (по типам сообщений) — по ним экран «Сетевая игра» показывает КБ/с.
// Сообщения длиннее ZMIN сжимаются (deflate) один раз на рассылку и уходят двоичным кадром с меткой 1, если собеседник сказал «z» в приветствии.
const ZMIN = 1024;
const ZMARK = Buffer.from([1]);
const stOf = ws => (ws.__st = ws.__st || { out: 0, inn: 0, msgs: 0, win: [], types: {}, raw: 0 });
function note(ws, bytes, type, raw) {
  const s = stOf(ws),
    t = Date.now();
  s.out += bytes;
  s.raw += raw;
  s.msgs++;
  s.types[type || '?'] = (s.types[type || '?'] || 0) + bytes;
  s.win.push(t, bytes);
  while (s.win.length && s.win[0] < t - 60000) s.win.splice(0, 2);
}
// средний исходящий поток за последнюю минуту, КБ/с
function kbpsOf(ws) {
  const s = stOf(ws),
    t = Date.now();
  let b = 0;
  for (let i = 0; i < s.win.length; i += 2) if (s.win[i] >= t - 60000) b += s.win[i + 1];
  return b / 1024 / 60;
}
let zLastS = null,
  zLastB = null;
// текст сообщения из кадра: двоичный с меткой 1 — сжатый
function textOf(ws, raw, isBin) {
  const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw);
  stOf(ws).inn += b.length;
  // предел распакованного кадра: сжатые нули не должны раздуться в сотни МБ (сверх — ошибка, кадр отбрасывается)
  if (isBin && b.length && b[0] === 1) return zlib.inflateRawSync(b.subarray(1), { maxOutputLength: 40 * 1024 * 1024 }).toString();
  return b.toString();
}
function sendRaw(ws, s, type) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (ws._z && s.length > ZMIN) {
    // одна и та же строка подряд (рассылка всем) сжимается один раз
    if (s !== zLastS) {
      zLastB = Buffer.concat([ZMARK, zlib.deflateRawSync(s, { level: 1 })]);
      zLastS = s;
    }
    note(ws, zLastB.length, type, s.length);
    ws.send(zLastB, { binary: true });
    return;
  }
  note(ws, Buffer.byteLength(s), type, s.length);
  ws.send(s);
}

// Картинки в чужом персонаже (пришел по сети) — только из приложения и файлов: ссылка на картинку в интернете
// стала бы невидимой меткой — компьютер получателя загрузил бы ее, и владелец сайта увидел бы его адрес (решение автора 12.12.2026).
// Поле-картинка со ссылкой пустеет, а адрес переносится в extImg персонажа (не теряется, как в cleanChar); тег <img> с такой
// ссылкой становится ссылкой-текстом (как cleanHTML), url(…) в стилях — none. Чужой адрес — http, https, //…, \\хост\… и
// file://хост/… (на Windows — сетевая папка чужого компьютера).
const IMG_KEY = /^(portrait|token|img|image|images|art|icon|pic|avatar|bg|background|src|cover|photo)$/i;
// file: — внешний, если после косых нет буквы диска (file://хост, file:////хост, file:/\\хост — путь UNC, аудит 5, п. 27)
const EXT_P = String.raw`(?:(?:https?:)?[\\/]{2}|file:(?![\\/]*[a-z]:))`;
const EXT = new RegExp('^\\s*' + EXT_P, 'i'),
  EXT_TAG = new RegExp(String.raw`<img\b[^>]*\bsrc\s*=\s*(["']?)\s*(` + EXT_P + String.raw`[^"'\s>]*)\1[^>]*>`, 'gi'),
  EXT_URL = new RegExp(String.raw`url\(\s*["']?\s*` + EXT_P + String.raw`[^)]*\)`, 'gi');
// extAt — где стояла картинка (адрес → путь поля, «looks.0.img»): получатель может загрузить ее по щелчку на свое место
function noExtImg(o, d = 0, ext = [], at = {}, pre = '') {
  if (!o || typeof o !== 'object' || d > 40) return o;
  for (const k of Object.keys(o)) {
    if (d === 0 && (k === 'extImg' || k === 'extAt')) continue;
    const v = o[k];
    if (typeof v === 'string') {
      if (IMG_KEY.test(k) && EXT.test(v)) (ext.push(v.trim()), (at[v.trim()] = pre + k), (o[k] = ''));
      else if (/https?:|\/\/|\\\\|file:/i.test(v) && /<img|url\(/i.test(v))
        o[k] = v
          .replace(EXT_TAG, (m, q, src) => `<a href="${src}">Картинка по ссылке (не показывается): ${src}</a>`)
          .replace(EXT_URL, 'none');
    } else if (v && typeof v === 'object') noExtImg(v, d + 1, ext, at, pre + k + '.');
  }
  if (d === 0 && ext.length) {
    o.extImg = [...new Set([...(Array.isArray(o.extImg) ? o.extImg : []), ...ext])];
    o.extAt = { ...(o.extAt && typeof o.extAt === 'object' ? o.extAt : {}), ...at };
  }
  return o;
}
// лист от игрока (аудит 5, п. 1): присланным спискам extImg и extAt не верим — адреса и пути полей берутся только из
// самого листа; прежние списки ведущего возвращает обработчик 'char' (net-main.js)
function noExtImgNet(o) {
  if (o && typeof o === 'object') (delete o.extImg, delete o.extAt);
  return noExtImg(o);
}
const CHAR_MSG = ['char', 'upload', 'offline'];
// Лист персонажа по сети: первый раз в соединении — целиком, дальше — только поля верхнего уровня, которые поменялись
// (cp: { set, del }). Обе стороны помнят последнюю версию каждого персонажа в этом соединении; новое соединение — снова целиком.
// Нет основы у получателя (не должно случаться) — он просит полный лист (cpfull), отправитель шлет последнее сообщение заново.
// Старые копии приложения без флага cp в приветствии получают листы целиком.
function cpOut(ws, m) {
  if (!ws || !ws._cp || !m || m.t !== 'char' || !m.c || !m.c.id) return m;
  const S = (ws.__cs = ws.__cs || new Map()),
    id = m.c.id,
    keys = {};
  for (const k of Object.keys(m.c)) if (m.c[k] !== undefined) keys[k] = JSON.stringify(m.c[k]);
  const prev = S.get(id);
  S.set(id, { keys, msg: m });
  if (!prev) return m;
  const set = {},
    del = [];
  for (const k in keys) if (prev.keys[k] !== keys[k]) set[k] = m.c[k];
  for (const k in prev.keys) if (!(k in keys)) del.push(k);
  const { c: _c, ...rest } = m;
  return { ...rest, id, cp: { set, del } };
}
// возвращает сообщение с полным листом или null (основы нет — попрошен полный лист)
function cpIn(ws, m, ask) {
  if (!m || m.t !== 'char') return m;
  const R = (ws.__cr = ws.__cr || new Map());
  if (m.cp) {
    const base = typeof m.id === 'string' && R.get(m.id);
    if (!base || typeof m.cp !== 'object') {
      ask({ t: 'cpfull', id: String(m.id || '') });
      return null;
    }
    const c = structuredClone(base);
    for (const k of Array.isArray(m.cp.del) ? m.cp.del : []) delete c[k];
    Object.assign(c, m.cp.set && typeof m.cp.set === 'object' ? m.cp.set : {});
    const { cp: _p, id: _i, ...rest } = m;
    m = { ...rest, c };
  }
  if (m.c && typeof m.c === 'object' && typeof m.c.id === 'string') R.set(m.c.id, structuredClone(m.c));
  return m;
}
// получатель потерял основу: последнее сообщение об этом персонаже — заново и целиком
function cpFull(ws, m) {
  const S = ws.__cs,
    e = S && S.get(String(m.id || ''));
  if (!e) return null;
  S.delete(m.id);
  return e.msg;
}

// ключ приложения игрока, записанный до 20.12.2026: 24 знака, новый на каждый запуск (постоянный — «p» и 32 знака, net-client.js appKey)
const oldKey = k => /^[a-f0-9]{24}$/.test(String(k || ''));
const newKey = k => /^p[a-f0-9]{32}$/.test(String(k || ''));
// ник — один из ников самого хозяина персонажа (их вписала программа при переносе, а не ведущий); x — { by, acc }
const low = w =>
  String(w || '')
    .trim()
    .toLowerCase();
const ownNick = (x, name) => !!low(name) && [x.by, ...((x.acc && x.acc.self) || [])].some(w => low(w) === low(name));
// ведущий запускает игру: персонаж этой кампании, записанный как копия из сетевой игры (файл копии игрока, импортированный
// до 20.12.2026), — снова персонаж кампании: netHost прятал его от игроков. Прежний вид — в истории версий
function campOwn(campId, { dirs, readJSON, writeJSON, histAdd, charPath }) {
  const fs = require('fs'),
    path = require('path');
  for (const f of campId ? fs.readdirSync(dirs().CHARS).filter(x => x.endsWith('.json')) : []) {
    const c = readJSON(path.join(dirs().CHARS, f));
    if (!c || !c.netHost || c.campId !== campId) continue;
    histAdd(c, 'Копия из сетевой игры до того, как снова стала персонажем кампании');
    for (const k of ['netHost', 'netMine', 'netRun', 'netDirty', 'hostSet']) delete c[k];
    writeJSON(charPath(c.id), c);
  }
}
module.exports = {
  campOwn,
  stOf,
  note,
  kbpsOf,
  textOf,
  sendRaw,
  noExtImg,
  noExtImgNet,
  CHAR_MSG,
  cpOut,
  cpIn,
  cpFull,
  oldKey,
  newKey,
  ownNick,
};
