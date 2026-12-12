// VTT Workshop — сетевая игра (главный процесс): ведущий поднимает сервер, игроки подключаются из своего приложения.
// © Sardor Isakhodjaev. Все права защищены.
//
// Ведущий: HTTP-сервер (картинки и звук по запросу) + WebSocket /vtt с паролем. Персонажи и кампания хранятся у ведущего.
// Игрок выбирает своего персонажа; его правки приходят к ведущему и сохраняются там, правки ведущего уходят игроку.
// Стол (то же, что в окне игроков) рассылается всем; чат общий.
// Доступ: напрямую (локальная сеть, белый IP, VPN) или туннелем без белого IP — Cloudflare (cloudflared, без аккаунта),
// localtunnel (встроен) или ngrok (если установлен). Игрокам нужно только это приложение.
const http = require('http');
const https = require('https');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');
const zlib = require('zlib');

const VER = 2;
// видимость записей чата, которые не рассылаются всем (chat.js, VIS): только ведущему, вслепую, только себе
const SECRET = new Set(['gm', 'blind', 'self']);
// скрытый бросок для тех, кому результат не положен: что бросок был, без чисел (у Foundry — «??? скрыто»); «себе» — ничего
const stub = m =>
  m && m.kind === 'roll' && m.vis !== 'self'
    ? { id: m.id, t: m.t, kind: 'roll', vis: m.vis, who: m.who, net: m.net, netColor: m.netColor, hidden: 1 }
    : null;
const PING_MS = 20000;
// цвет игрока: подпись в чате и в списке, метки на карте, кольцо у токена. Любой цвет #rrggbb — игрок выбирает сам;
// встроенные варианты (холодные) — только подсказка и запасной цвет, если свой не задан. Те же, что app/net.js COLORS
// (сверка — tools/tests/unit.js)
const COLORS = ['#2fb8ff', '#34d6c8', '#5b8cff', '#8f7bff', '#4be08a', '#7fd3ff', '#b9a7ff', '#2ee6e6', '#9fb6c8', '#e6f2ff'];
const colorOk = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
const IMG_RE = /^[a-f0-9]{20}\.(png|jpeg|webp|gif)$/;
const AUD_RE = /^[a-f0-9]{20}\.[a-z0-9]+$/;
const CF_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';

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
const EXT_P = String.raw`(?:(?:https?:)?[\\/]{2}|file:[\\/]{2}(?![\\/]))`;
const EXT = new RegExp('^\\s*' + EXT_P, 'i'),
  EXT_TAG = new RegExp(String.raw`<img\b[^>]*\bsrc\s*=\s*(["']?)\s*(` + EXT_P + String.raw`[^"'\s>]*)\1[^>]*>`, 'gi'),
  EXT_URL = new RegExp(String.raw`url\(\s*["']?\s*` + EXT_P + String.raw`[^)]*\)`, 'gi');
function noExtImg(o, d = 0, ext = []) {
  if (!o || typeof o !== 'object' || d > 40) return o;
  for (const k of Object.keys(o)) {
    if (d === 0 && k === 'extImg') continue;
    const v = o[k];
    if (typeof v === 'string') {
      if (IMG_KEY.test(k) && EXT.test(v)) (ext.push(v.trim()), (o[k] = ''));
      else if (/https?:|\/\/|\\\\|file:/i.test(v) && /<img|url\(/i.test(v))
        o[k] = v
          .replace(EXT_TAG, (m, q, src) => `<a href="${src}">Картинка по ссылке (не показывается): ${src}</a>`)
          .replace(EXT_URL, 'none');
    } else if (v && typeof v === 'object') noExtImg(v, d + 1, ext);
  }
  if (d === 0 && ext.length) o.extImg = [...new Set([...(Array.isArray(o.extImg) ? o.extImg : []), ...ext])];
  return o;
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

module.exports = function initNet(ctx) {
  const { ipcMain, BrowserWindow, dirs, readJSON, writeJSON, safeId, bump, getPlayerWin } = ctx;
  // ---------- общее ----------
  const ev = (type, x = {}) => {
    for (const w of BrowserWindow.getAllWindows())
      // тип события — последним: поле type из сообщения игрока его не подменит
      if (!w.isDestroyed() && w !== getPlayerWin()) w.webContents.send('net:ev', { ...x, type });
  };
  // одно окно ведущего: то, что запустило игру (если закрыто — первое открытое)
  const evOne = (type, x = {}) => {
    let w = H.owner && !H.owner.isDestroyed() ? H.owner : null;
    if (!w) {
      const b = BrowserWindow.getAllWindows().find(o => !o.isDestroyed() && o !== getPlayerWin());
      w = b ? b.webContents : null;
    }
    if (w) w.send('net:ev', { ...x, type });
  };
  const send = (ws, m) => {
    try {
      sendRaw(ws, JSON.stringify(cpOut(ws, m)), m && m.t);
    } catch (e) {
      /* соединение закрылось */
    }
  };
  const sendS = (ws, s, type) => {
    try {
      sendRaw(ws, s, type);
    } catch (e) {
      /* соединение закрылось */
    }
  };
  const lanIPs = () =>
    Object.values(os.networkInterfaces())
      .flat()
      .filter(a => a && a.family === 'IPv4' && !a.internal)
      .map(a => a.address);
  const charPath = id => path.join(dirs().CHARS, safeId(id) + '.json');
  const listChars = (campId, campName) =>
    fs
      .readdirSync(dirs().CHARS)
      .filter(f => f.endsWith('.json'))
      .map(f => readJSON(path.join(dirs().CHARS, f)))
      .filter(c => c && c.id && !c.netHost && (!campId || c.campId === campId || (campName && c.campaign === campName)))
      .map(c => ({
        id: c.id,
        name: c.name || 'Без имени',
        system: c.system,
        campId: c.campId || '',
        acc: c.netAccess || null,
        byKey: c.netByKey || '',
        look: lookOf(c),
        pic: String(c.portrait || '').length < 400 * 1024 ? c.portrait || '' : '',
      }));
  // что видно другим игрокам у чужого закрепленного персонажа (как «ограниченный» доступ в Foundry): портрет и внешность
  const LOOK = /^(внешность|пол|возраст|рост|вес|волосы|глаза|кожа|раса|особые приметы)$/i;
  function lookOf(c) {
    return (c.facts || [])
      .filter(x => x && LOOK.test(String(x.k || '').trim()) && x.v)
      .map(x => [String(x.k).slice(0, 40), String(x.v).slice(0, 600)])
      .slice(0, 12);
  }
  // персонаж для игрока: без ключа приложения хозяина (ключ — только для узнавания у ведущего)
  const pub = c => {
    if (!c || !c.netByKey) return c;
    const { netByKey: _k, ...x } = c;
    return x;
  };
  // персонажи, которых этот игрок видит и может взять: «всем» (по умолчанию), «выбранным» (по нику), «скрыт»
  // свой принесенный персонаж узнается и по постоянному ключу приложения игрока (ник мог смениться или получить «(2)»)
  const accOk = (x, name, key) => {
    const A = x.acc;
    if (!A || !A.mode || A.mode === 'all') return true;
    if (A.mode === 'hidden') return false;
    if (key && x.byKey && x.byKey === key) return true;
    const n = String(name || '')
      .trim()
      .toLowerCase();
    return (A.who || []).some(w => String(w).trim().toLowerCase() === n);
  };
  // свои и общие — целиком; закрепленные за другими — только портрет и внешность (взять нельзя); скрытые — не видны
  const charsFor = c =>
    listChars(H.campId, H.campName)
      .filter(x => !x.acc || x.acc.mode !== 'hidden')
      .map(({ acc, byKey, look, pic, ...x }) =>
        accOk({ acc, byKey }, c.name, c.key)
          ? { ...x, taken: takenBy(x.id, c.id, c.key), own: !!(acc && acc.mode === 'owners') }
          : { id: x.id, name: x.name, system: x.system, limited: true, look, pic }
      );

  // сравнение персонажей без служебных полей (версия, время записи, пометка адреса ведущего)
  const bare = x => {
    const y = { ...(x || {}) };
    delete y.rev;
    delete y.updated;
    delete y.netHost;
    delete y.netDirty;
    delete y.netRun;
    return JSON.stringify(y);
  };
  // снимок в истории версий персонажа (как app/versions.js: { id, t, kind, note, name, j }) — версия, которая иначе пропала бы
  const histAdd = (ch, note) => {
    try {
      const p = path.join(dirs().HIST, safeId(ch.id) + '.json'),
        L = readJSON(p, []) || [],
        o = { ...ch };
      for (const k of ['updated', 'netHost', 'netDirty']) delete o[k];
      L.push({ id: crypto.randomBytes(6).toString('hex'), t: Date.now(), kind: 'manual', note, name: ch.name || '', j: JSON.stringify(o) });
      while (L.length > 30) L.shift();
      writeJSON(p, L);
    } catch (e) {
      console.error('histAdd', e);
    }
  };
  // ---------- ведущий ----------
  const H = {
    server: null,
    wss: null,
    port: 0,
    pw: '',
    name: '',
    campId: '',
    clients: new Map(),
    last: null,
    big: {},
    tunnel: null,
    chatLog: [],
    party: null,
    hold: new Map(),
    banned: new Set(),
    done: new Map(),
    running: new Map(),
    owner: null,
    // записки партии (app/party-notes.js): все записки кампании с правами, как их прислало окно ведущего
    notes: [],
  };
  // записки партии: кто видит (те же правила, что app/party-notes.js canSee/canEdit). who — ник игрока
  const nIn = (v, who) => Array.isArray(v) && v.includes(who);
  // who — подключенный игрок { name, key }: владелец с ключом (own.byKey) — по ключу приложения, ник можно сменить
  const nOwn = (n, who) => !!n.own && (n.own.byKey ? !!who.key && n.own.byKey === who.key : (n.own.by || '') === who.name);
  const nSee = (n, who) => !!n.own && (nOwn(n, who) || n.own.see === 'all' || nIn(n.own.see, who.name));
  const nEdit = (n, who) => nSee(n, who) && (nOwn(n, who) || n.own.edit === 'all' || nIn(n.own.edit, who.name));
  // вложения страниц (main.js file:add): vttfile://f/<sha1>.<вид>. Игроку — только вложения видимых ему страниц лора
  // (H.lore уже без страниц «Только ведущему» и записок) и видимых ему записок; файл — по HTTP с ключом соединения
  const FILE_NAME = /^[a-f0-9]{20}\.[a-z0-9]{1,8}$/;
  const fileList = L =>
    (Array.isArray(L) ? L : [])
      .filter(f => f && typeof f.ref === 'string' && FILE_NAME.test(f.ref.replace(/^vttfile:\/\/f\//, '')))
      .slice(0, 100)
      .map(f => ({ n: String(f.n || '').slice(0, 200), ref: f.ref, size: Number(f.size) || 0 }));
  const filesFor = c => {
    const out = new Set(),
      add = L => fileList(L).forEach(f => out.add(f.ref.slice('vttfile://f/'.length)));
    for (const p of (H.lore && H.lore.pages) || []) add(p.files);
    for (const n of H.notes) if (nSee(n, c)) add(n.files);
    return out;
  };
  // игроку — только видимые ему записки и только эти поля (белый список, как у лора; ключ владельца не уходит)
  const notesFor = who =>
    H.notes
      .filter(n => nSee(n, who))
      .map(n => ({
        id: n.id,
        title: n.title,
        nk: n.nk,
        parent: n.parent && H.notes.some(x => x.id === n.parent && nSee(x, who)) ? n.parent : '',
        html: n.html,
        files: fileList(n.files),
        own: { by: n.own.by || '', see: n.own.see, edit: n.own.edit },
        rev: n.rev,
        updated: n.updated,
      }));
  const pushNotes = (only = null) => {
    for (const c of H.clients.values()) {
      if (!c.ok || (only && c !== only)) continue;
      const d = notesFor(c),
        j = JSON.stringify(d);
      if (j === c.notesJ) continue;
      c.notesJ = j;
      send(c.ws, { t: 'notes', d, gm: H.name });
    }
  };
  // музыка ведущего для отправки: место в дорожке сдвинуто на время с последней перемены
  const musicNow = () => {
    const M = H.music || { env: [], mus: null, at: Date.now() };
    return { t: 'music', env: M.env, mus: M.mus && { ...M.mus, t: M.mus.t + (Date.now() - M.at) / 1000 } };
  };
  // разрешения игрокам: общие (def) и для отдельных игроков по имени (by); хранятся у ведущего между играми
  // ключи — те же, что app/net.js PERMS (сверка — tools/tests/unit.js)
  const PERMS = { sheet: true, move: true, party: false, loot: true, give: true, dmg: false, pull: false, look: false };
  const permFile = () => path.join(dirs().DATA, 'net-perms.json');
  // игровая сессия ведущего: номер живет, пока ведущий сам не закончил игру (кнопка «Закончить игру»), и переживает
  // вылет или перезапуск его приложения. По номеру игрок понимает, вернулся он в ту же игру (главный ведущий: раны и
  // прочее, что ведущий сделал без него, не пропадают) или пришел в новую (главная версия игрока)
  const runFile = () => path.join(dirs().DATA, 'net-run.json');
  // незакрытая сессия этой кампании; без игры дольше 12 часов (по часам ведущего) — считается закрытой
  const RUN_IDLE = 12 * 3600 * 1000;
  const runOpen = campId => {
    const r = readJSON(runFile(), null);
    return r && r.id && r.camp === campId && Date.now() - (Number(r.seen) || Number(r.t) || 0) < RUN_IDLE ? r : null;
  };
  // fresh — ведущий выбрал «Начать новую»
  const runOf = (campId, fresh) => {
    const r = !fresh && runOpen(campId);
    const o = r ? { ...r, seen: Date.now() } : { camp: campId, id: crypto.randomBytes(6).toString('hex'), t: Date.now(), seen: Date.now() };
    writeJSON(runFile(), o);
    return String(o.id);
  };
  // отметка «игра шла» — от нее считаются 12 часов простоя
  const runSeen = () => {
    const r = readJSON(runFile(), null);
    if (r && r.id === H.run) writeJSON(runFile(), { ...r, seen: Date.now() });
  };
  const runEnd = () => {
    try {
      fs.unlinkSync(runFile());
    } catch (e) {
      /* файла нет */
    }
  };
  const loadPerms = () => {
    const p = readJSON(permFile()) || {};
    H.perms = { def: { ...PERMS, ...(p.def || {}) }, by: p.by && typeof p.by === 'object' ? p.by : {} };
  };
  // ключ разрешений игрока: персонаж (имя игрок вводит сам — по имени права можно было бы получить чужие); до выбора — имя
  const pkey = c => (c.charId ? 'c:' + c.charId : 'n:' + c.name);
  // ники не повторяются (по нику ведущий раздает разрешения до выбора персонажа); у ведущего ник свой
  const freeName = (base, self) => {
    let nm = base;
    for (let k = 2; [...H.clients.values()].some(o => o !== self && o.name === nm) || nm === H.name; k++) nm = `${base} (${k})`;
    return nm;
  };
  // цвет: свой — какой выбран (совпадения допускаются: выбирает сам игрок); не задан — первый свободный из вариантов
  const freeColor = (want, self) => {
    const w = colorOk(want);
    if (w) return w;
    const used = new Set([H.color, ...[...H.clients.values()].filter(o => o !== self).map(o => o.color)]);
    return COLORS.find(x => !used.has(x)) || COLORS[0];
  };
  const permsOf = c => {
    const by = (H.perms && H.perms.by) || {};
    return { ...PERMS, ...((H.perms && H.perms.def) || {}), ...(by[pkey(c)] || {}) };
  };
  // качество связи игрока: по задержке и по очереди неотправленного (если ведущий не успевает отдавать — «плохо»)
  const qualityOf = c => {
    const r = Number.isFinite(c.rtt) ? c.rtt : 0,
      b = (c.ws && c.ws.bufferedAmount) || 0;
    return r >= 300 || b > 1024 * 1024 ? 'bad' : r >= 120 || b > 256 * 1024 ? 'mid' : 'good';
  };
  const players = () =>
    [...H.clients.values()].map(c => ({
      id: c.id,
      name: c.name,
      color: c.color || '',
      charId: c.charId || '',
      charName: c.charName || '',
      rtt: Number.isFinite(c.rtt) ? c.rtt : null,
      kbps: Math.round(kbpsOf(c.ws) * 10) / 10,
      q: qualityOf(c),
      ip: c.ip,
      perms: permsOf(c),
      pkey: pkey(c),
      own: !!(H.perms && H.perms.by[pkey(c)]),
    }));
  // партия для игроков: у участников — имя игрока, который сейчас за него играет
  const partyOut = () => {
    if (!H.party) return null;
    const by = id => ([...H.clients.values()].find(c => c.ok && c.charId === id) || {}).name || '';
    return { ...H.party, members: (H.party.members || []).map(x => ({ ...x, player: by(x.id) })) };
  };
  // партия и список игроков уходят всем одной строкой и только когда изменились (раньше — каждому отдельно и каждые 5 секунд из-за задержки)
  const pushParty = () => {
    const str = JSON.stringify({ t: 'party', p: partyOut() });
    if (str === H.partySent) return;
    H.partySent = str;
    for (const c of H.clients.values()) if (c.ok) sendS(c.ws, str, 'party');
  };
  // разрешения — только тем, у кого они поменялись
  const sendPerms = () => {
    for (const c of H.clients.values()) {
      if (!c.ok) continue;
      const p = permsOf(c),
        j = JSON.stringify(p);
      if (j === c.permSent) continue;
      c.permSent = j;
      send(c.ws, { t: 'perms', p });
    }
  };
  const pushPlayers = () => {
    const all = players();
    ev('players', { players: all });
    // задержка округляется до 20 мс: мелкие колебания не вызывают рассылку
    const list = all.map(p => ({
      name: p.name,
      color: p.color,
      charId: p.charId,
      charName: p.charName,
      rtt: p.rtt == null ? null : Math.round(p.rtt / 20) * 20,
      q: p.q,
    }));
    const str = JSON.stringify({ t: 'players', gmColor: H.color, players: list });
    if (str !== H.playersSent) {
      H.playersSent = str;
      for (const c of H.clients.values()) if (c.ok) sendS(c.ws, str, 'players');
    }
    pushParty();
  };
  const hostStatus = () => ({
    on: !!H.server,
    port: H.port,
    name: H.name,
    color: H.color,
    campId: H.campId,
    campName: H.campName || '',
    lan: lanIPs(),
    tunnel: H.tunnel ? { kind: H.tunnel.kind, url: H.tunnel.url || '', state: H.tunnel.state || '' } : null,
    players: players(),
    perms: H.perms || { def: { ...PERMS }, by: {} },
  });
  function onHttp(req, res) {
    const u = new URL(req.url, 'http://x'),
      m = u.pathname.match(/^\/(img|aud)\/([^/]+)$/),
      fm = u.pathname.match(/^\/file\/([^/]+)$/);
    // вложение: ключ соединения игрока (выдан в приветствии) и право на него сейчас — иначе 404, как нет файла
    if (fm) {
      const name = path.basename(fm[1]),
        k = String(u.searchParams.get('k') || ''),
        c = k.length >= 32 && [...H.clients.values()].find(x => x.ok && x.ftok === k),
        p = dirs().FILEDIR && path.join(dirs().FILEDIR, name);
      if (c && p && FILE_NAME.test(name) && filesFor(c).has(name) && fs.existsSync(p)) {
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'bypass-tunnel-reminder': '1' });
        return fs.createReadStream(p).pipe(res);
      }
      res.writeHead(404);
      return res.end();
    }
    if (m) {
      const name = path.basename(m[2]),
        ok = m[1] === 'img' ? IMG_RE.test(name) : AUD_RE.test(name),
        p = path.join(m[1] === 'img' ? dirs().IMGDIR : dirs().AUDIODIR, name);
      if (ok && fs.existsSync(p)) {
        res.writeHead(200, {
          'content-type': m[1] === 'img' ? 'image/' + name.split('.')[1] : 'application/octet-stream',
          'cache-control': 'max-age=31536000',
        });
        return fs.createReadStream(p).pipe(res);
      }
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'bypass-tunnel-reminder': '1' });
    res.end('VTT Workshop: сервер игры. Подключайтесь из приложения: «Сетевая игра» → «Подключиться к игре».');
  }
  // адрес игрока: за туннелем соединение приходит с этого же компьютера, настоящий адрес — в заголовке туннеля
  const LOOP = /^(::1|127\.|::ffff:127\.)/;
  const ipOf = req => {
    const a = String(req.socket.remoteAddress || '');
    if (!LOOP.test(a)) return a;
    // cloudflared кладет настоящий адрес в cf-connecting-ip; через другие туннели этот заголовок мог прислать сам
    // игрок (обход предела паролей и бана) — ему верим только при туннеле Cloudflare. localtunnel и ngrok дописывают
    // настоящий адрес последним в x-forwarded-for
    const cf = H.tunnel && /cloudflare|cf/i.test(String(H.tunnel.kind || '')) && req.headers['cf-connecting-ip'];
    if (cf) return String(cf).split(',')[0].trim() || a;
    const f = String(req.headers['x-forwarded-for'] || '').split(',');
    return f[f.length - 1].trim() || a;
  };
  // подбор пароля: после 5 неверных попыток с одного адреса — минута отказа
  const fails = new Map();
  function onConn(ws, req) {
    const c = { id: crypto.randomBytes(6).toString('hex'), ws, ok: false, name: '', charId: '', ip: ipOf(req), alive: true };
    ws.on('pong', () => {
      c.alive = true;
      // задержка связи для панели игроков
      // первый ответ после проверки задержки; ответы на проверку живости (раз в 20 с) не считаются
      if (c.pt) {
        c.rtt = Date.now() - c.pt;
        c.pt = 0;
      }
    });
    const wait = setTimeout(() => !c.ok && ws.close(), 15000);
    ws.on('message', (raw0, isBin) => {
      let m, raw;
      // до входа — только короткое текстовое приветствие: двоичный (сжатый) кадр не распаковывается
      if (!c.ok && isBin) return ws.close();
      try {
        raw = textOf(ws, raw0, isBin);
        m = JSON.parse(raw);
      } catch (e) {
        return;
      }
      // лист изменениями — собрать целиком; просьба прислать лист целиком
      if (c.ok) {
        m = cpIn(ws, m, q => send(ws, q));
        if (!m) return;
        if (CHAR_MSG.includes(m.t) && m.c) noExtImg(m.c);
        if (m.t === 'cpfull') {
          const r = cpFull(ws, m);
          return r && send(ws, r);
        }
      }
      // ограничения: до входа — только приветствие небольшого размера; потом — частота и размер сообщений
      if (!c.ok) {
        if (m.t !== 'hello' || String(raw).length > 4096) return ws.close();
        const no = text => (send(ws, { t: 'err', text }), setTimeout(() => ws.close(), 200));
        if (Number(m.v) !== VER) return no('Разные версии приложения у тебя и у ведущего: обновите приложение до одной версии');
        const now = Date.now(),
          fl = fails.get(c.ip);
        if (fl && fl.until > now) return no('Слишком много неверных паролей: подожди минуту');
        // пароль сравнивается постоянным по времени способом
        const a = Buffer.from(String(m.pw || '')),
          b = Buffer.from(H.pw || '');
        if (H.pw && (a.length !== b.length || !crypto.timingSafeEqual(a, b))) {
          const k = ((fl && fl.n) || 0) + 1;
          if (fails.size > 5000) fails.clear();
          fails.set(c.ip, k >= 5 ? { n: 0, until: now + 60000 } : { n: k, until: 0 });
          return no('Неверный пароль');
        }
        fails.delete(c.ip);
        // отключенный ведущим не возвращается в эту игру
        if (H.banned.has(String(m.key || '')) || (c.ip && !LOOP.test(c.ip) && H.banned.has('ip:' + c.ip)))
          return no('Ведущий отключил тебя от этой игры');
        c.ok = true;
        clearTimeout(wait);
        // переподключение: прежнее соединение того же приложения (тот же ключ) могло еще не закрыться — оно уступает место
        c.key = String(m.key || '').slice(0, 40);
        for (const o of [...H.clients.values()])
          if (c.key && o.key === c.key) {
            H.clients.delete(o.id);
            try {
              o.ws.terminate();
            } catch (e) {
              /* уже закрыто */
            }
          }
        // имена игроков не повторяются: по имени ведущий раздает разрешения
        const base =
          String(m.name || 'Игрок')
            .trim()
            .slice(0, 40) || 'Игрок';
        c.name = freeName(base, c);
        c.color = freeColor(m.color, c);
        H.clients.set(c.id, c);
        H.playersSent = null;
        H.partySent = null;
        // собеседник умеет двоичные сжатые кадры: дальше большие сообщения идут сжатыми
        ws._z = !!m.z && !process.env.VTT_NET_NOZ;
        // и листы персонажей изменениями (cpOut)
        ws._cp = !!m.cp && !process.env.VTT_NET_NOCP;
        c.ftok = crypto.randomBytes(16).toString('hex');
        send(ws, {
          t: 'welcome',
          ftok: c.ftok,
          z: 1,
          cp: 1,
          run: H.run || '',
          v: VER,
          gm: H.name,
          gmColor: H.color,
          name: c.name,
          color: c.color,
          chars: charsFor(c),
          perms: permsOf(c),
          party: partyOut(),
        });
        c.permSent = JSON.stringify(permsOf(c));
        // стол сразу целиком: последнее состояние и все крупные части; пропущенный чат — последние записи
        fullTable(c);
        if (H.chatLog.length) send(ws, { t: 'chatlog', list: H.chatLog });
        // лор и хроника кампании — то, что ведущий отдает игрокам
        if (H.lore) send(ws, { t: 'lore', d: H.lore, gm: H.name });
        // записки партии, которые этот игрок видит
        c.notesJ = '';
        pushNotes(c);
        // музыка и обстановка, что уже играют у ведущего: место в музыке — с поправкой на прошедшее время
        if (H.music) send(ws, musicNow());
        ev('join', { name: c.name });
        return pushPlayers();
      }
      // частота: не больше 40 сообщений в секунду (ходы токеном при перетаскивании), запросов — 10 в секунду
      const now = Date.now();
      if (now - (c.win || 0) > 1000) {
        c.win = now;
        c.cnt = 0;
        c.rq = 0;
      }
      // предел частоты: правки листа и просьбы (у них свой предел и ответ) не выбрасываются молча
      if (++c.cnt > 40 && m.t !== 'char' && m.t !== 'req') return;
      if (m.t === 'req' && ++c.rq > 10) return send(ws, { t: 'res', id: m.id, ok: false, text: 'Слишком часто — подожди секунду' });
      if (m.t === 'chat' && String(raw).length > ((m.m && m.m.kind) === 'img' ? 800 * 1024 : 64 * 1024)) return;
      if (m.t === 'pick') {
        const id = String(m.id || '');
        // без номера — игрок отпускает персонажа (выберет другого)
        if (!id) {
          c.charId = c.charName = '';
          send(ws, { t: 'unpick' });
          return pushPlayers();
        }
        const no = text => send(ws, { t: 'err', text, pick: id });
        // только персонажи этой игры: номер чужого (другой кампании) игрок мог бы подобрать или подсмотреть
        if (!listChars(H.campId, H.campName).some(x => x.id === id)) return no('Персонаж не найден в этой игре');
        if (!charsFor(c).some(x => x.id === id && !x.limited)) return no('Ведущий не выдал вам этого персонажа');
        const other = takenBy(id, c.id, c.key);
        if (other) return no('Этого персонажа уже взял ' + other);
        const ch = readJSON(charPath(id));
        if (!ch || ch.netHost) return no('Персонаж не найден');
        c.charId = id;
        c.charName = ch.name || '';
        H.hold.delete(id);
        send(ws, { t: 'char', c: pub(ch), mine: true });
        sendPerms();
        ev('pick', { name: c.name, charName: c.charName });
        return pushPlayers();
      }
      // игрок уходит сам («Выйти из игры» или закрытие приложения): дальше закрытие связи — штатный выход, а не вылет
      if (m.t === 'leave') {
        c.bye = true;
        return;
      }
      // сверка раз в минуту: у игрока не та версия его персонажа (потерялась рассылка) — ему уходит версия ведущего
      if (m.t === 'rev') {
        if (!c.charId || m.id !== c.charId) return;
        const cur = readJSON(charPath(c.charId));
        if (cur && (Number(cur.rev) || 0) !== Number(m.rev)) send(ws, { t: 'char', c: pub(cur) });
        return;
      }
      // игрок приносит своего персонажа из своего приложения: он ложится у ведущего в кампанию игры, выдан этому игроку
      // и сразу становится его персонажем. Повторная отправка того же персонажа тем же игроком обновляет его
      if (m.t === 'upload') {
        const src = m.c,
          no = text => send(ws, { t: 'err', text });
        if (!src || typeof src !== 'object' || !src.system || !src.data || typeof src.data !== 'object') return no('Это не персонаж');
        if (String(raw).length > 8 * 1024 * 1024) return no('Персонаж слишком большой (больше 8 МБ)');
        let id = safeId(String(src.id || ''));
        const ex = id ? readJSON(charPath(id)) : null;
        const ownsEx =
          ex &&
          // свой по постоянному ключу приложения; по нику — только если ключа у персонажа нет (ник отсутствующего игрока можно занять)
          ((ex.netByKey ? c.key && ex.netByKey === c.key : ex.netBy === c.name) ||
            (ex.netAccess && ex.netAccess.mode === 'owners' && accOk({ acc: ex.netAccess, byKey: ex.netByKey }, c.name, c.key)));
        // своего персонажа сейчас ведет другой подключенный игрок (или он переподключается): его игра не перезаписывается —
        // принесенный ложится отдельной копией с новым номером
        const busyBy = ex && ownsEx ? takenBy(id, c.id, c.key) : '';
        const busy = !!busyBy;
        const prev = busy ? null : ex;
        if (!id || (ex && !ownsEx) || busy) id = crypto.randomBytes(6).toString('hex');
        // ведущий запретил править лист: свой персонаж не перезаписывается, игроку — версия ведущего
        else if (ex && !permsOf(c).sheet) {
          c.charId = id;
          c.charName = ex.name;
          H.hold.delete(id);
          send(ws, { t: 'char', c: pub(ex), mine: true, conflict: true, denied: true });
          sendPerms();
          return refreshChars();
        } else if (ex && bare(ex) !== bare(src)) histAdd(ex, `Версия ведущего до подключения игрока ${c.name}`);
        const ch = {
          ...src,
          id,
          name: String(src.name || 'Без имени').slice(0, 120),
          campId: H.campId || '',
          campaign: H.campName || '',
          netBy: c.name,
          netByKey: c.key || '',
          // ник мог смениться: прежние имена в списке остаются, новое добавляется
          netAccess: { mode: 'owners', who: [...new Set([...((prev && prev.netAccess && prev.netAccess.who) || []), c.name])] },
          rev: ((prev && Number(prev.rev)) || 0) + 1,
        };
        for (const k of ['netHost', 'netDirty', 'netKey', 'netMine', 'netRun']) delete ch[k];
        writeJSON(charPath(id), ch);
        c.charId = id;
        c.charName = ch.name;
        H.hold.delete(id);
        send(ws, { t: 'char', c: pub(ch), mine: true });
        sendPerms();
        ev('roster', {});
        ev('toast', {
          text: busy
            ? `${c.name} принес копию персонажа «${ch.name}»: его сейчас ведет ${busyBy}`
            : `${c.name} ${ex ? 'обновил' : 'принес'} персонажа «${ch.name}»`,
        });
        return refreshChars();
      }
      if (m.t === 'char') {
        // игрок меняет только своего персонажа; сохраняется у ведущего. Правка принимается, только если сделана
        // на текущей версии (base = rev у ведущего): иначе ведущий успел поменять персонажа — игроку уходит его версия
        const ch = m.c;
        if (!ch || ch.id !== c.charId) return;
        const cur = readJSON(charPath(ch.id));
        if (!cur) {
          c.charId = c.charName = '';
          send(ws, { t: 'err', text: 'Ведущий удалил этого персонажа', pick: ch.id });
          return pushPlayers();
        }
        const rev = Number(cur.rev) || 0;
        if (String(raw).length > 32 * 1024 * 1024) return send(ws, { t: 'char', c: pub(cur), conflict: true });
        // ведущий запретил править лист: правка не принимается, игроку — версия ведущего
        if (!permsOf(c).sheet) return send(ws, { t: 'char', c: pub(cur), conflict: true, denied: true });
        if (Number(m.base) !== rev) return send(ws, { t: 'char', c: pub(cur), conflict: true });
        delete ch.netHost;
        delete ch.netDirty;
        delete ch.netRun;
        delete ch.netMine;
        // кампанию и доступ персонажа меняет только ведущий: иначе игрок вывел бы персонажа из игры, перенес в чужую кампанию
        // или открыл его другим игрокам
        for (const k of ['campId', 'campaign', 'netAccess', 'netBy', 'netByKey']) {
          if (cur[k] !== undefined) ch[k] = cur[k];
          else delete ch[k];
        }
        // правка без изменений (повторная запись того же) — версия не растет, у ведущего ничего не меняется
        if (bare(ch) === bare(cur)) return send(ws, { t: 'ack', id: ch.id, rev });
        ch.rev = rev + 1;
        ch.updated = new Date().toISOString();
        writeJSON(charPath(ch.id), ch);
        bump();
        ev('char', { id: ch.id, from: c.name });
        // для проверок: правка принята, но связь рвется до подтверждения
        if (H.noAck) {
          H.noAck = false;
          return ws.terminate();
        }
        return send(ws, { t: 'ack', id: ch.id, rev: ch.rev });
      }
      // правки игрока вне игры, когда ведущий тоже менял персонажа: версия игрока — в историю версий у ведущего
      if (m.t === 'offline' && m.c && m.c.id === c.charId && String(raw).length < 32 * 1024 * 1024) {
        const cur = readJSON(charPath(c.charId));
        if (!cur || bare(m.c) === bare(cur)) return;
        histAdd(
          { ...m.c, campId: cur.campId, campaign: cur.campaign },
          `Версия игрока ${c.name}, сделанная вне игры (не принята: ведущий тоже менял персонажа)`
        );
        return ev('char', { id: c.charId, from: c.name, offline: true });
      }
      if (m.t === 'chat' && m.m && typeof m.m === 'object') {
        // игрок говорит только от своего персонажа (без него — от своего ника), не от ведущего и не от чужих
        const msg = { ...m.m, who: c.charName || c.name, net: c.name, netColor: c.color };
        logChat(msg);
        // шепот: адресату (по нику или имени персонажа) и ведущему
        if (msg.kind === 'w') {
          const to = String(msg.to || '').toLowerCase();
          for (const o of H.clients.values())
            if (o !== c && o.ok && to && (String(o.name).toLowerCase() === to || String(o.charName || '').toLowerCase() === to))
              send(o.ws, { t: 'chat', m: msg });
          return ev('chat', { m: msg });
        }
        // скрытые броски игрока (только ведущему, вслепую) другим игрокам не уходят
        const hid = SECRET.has(msg.vis) ? stub(msg) : msg;
        if (hid) for (const o of H.clients.values()) if (o !== c && o.ok) send(o.ws, { t: 'chat', m: hid });
        return ev('chat', { m: msg });
      }
      // ход токеном: свой токен или токен партии; что разрешено — решает стол ведущего по разрешениям игрока
      if (m.t === 'move' && m.tokenId && Number.isFinite(+m.x) && Number.isFinite(+m.y))
        return evOne('move', {
          tokenId: String(m.tokenId).slice(0, 40),
          x: Math.max(0, +m.x),
          y: Math.max(0, +m.y),
          // направление взгляда (градусы), если задано
          ...(Number.isFinite(+m.face) && m.face !== null ? { face: ((+m.face % 360) + 360) % 360 } : {}),
          charId: c.charId,
          name: c.name,
          perms: permsOf(c),
        });
      // запросы к партии и вещам: состав партии (join, quit), общий инвентарь (put, take), передача другому (give).
      // Выполняет их приложение ведущего (net.js), ответ уходит игроку как res
      if (m.t === 'req' && m.id) {
        const P = permsOf(c),
          op = String(m.op || ''),
          no = text => send(ws, { t: 'res', id: m.id, ok: false, text });
        // полная сцена заново: у игрока не сошлась версия разницы по токенам
        if (op === 'table') {
          c.tv = 0;
          fullTable(c);
          return send(ws, { t: 'res', id: m.id, ok: true });
        }
        // записка партии: право и номер версии проверяются здесь, записывает окно ведущего (персонаж не нужен)
        if (op === 'note') {
          const act = String(m.act || ''),
            n = m.nid ? H.notes.find(x => x.id === String(m.nid)) : null,
            who = c;
          if (String(raw).length > 2 * 1024 * 1024) return no('Записка слишком большая');
          if (!['new', 'put', 'own', 'del'].includes(act)) return no('Неизвестный запрос');
          // повтор запроса после обрыва (тот же id): прежний ответ, без новой сверки версии — иначе ложный «конфликт»
          const rid = String(m.id).slice(0, 40);
          if (H.done.has(rid)) return send(ws, { t: 'res', id: rid, ...H.done.get(rid) });
          if (H.running.has(rid)) return H.running.set(rid, c.key);
          if (act !== 'new' && (!n || !nSee(n, who))) return no('Этой записки нет или она скрыта от тебя');
          if (act === 'put' && !nEdit(n, who)) return no('Нет права править эту записку');
          if ((act === 'own' || act === 'del') && !nOwn(n, who)) return no('Это может только владелец записки или ведущий');
          if (act === 'put' && Number(m.base) !== Number(n.rev)) {
            // свежая версия уходит раньше ответа: игрок покажет ее и сохранит свой текст ниже
            pushNotes(c);
            return send(ws, { t: 'res', id: m.id, ok: false, text: 'Запись успела измениться', code: 'conflict', rev: n.rev });
          }
          H.running.set(rid, c.key);
          const q = { op, act, rid, cid: c.id, who: c.name, key: c.key || '', nid: n ? n.id : '' };
          for (const k of ['title', 'html', 'nk', 'parent', 'base']) if (m[k] != null) q[k] = m[k];
          if (m.own && typeof m.own === 'object') q.own = { see: m.own.see, edit: m.own.edit };
          return evOne('req', q);
        }
        if (!c.charId) return no('Сначала выбери персонажа');
        if (!['join', 'quit', 'put', 'take', 'give'].includes(op)) return no('Неизвестный запрос');
        if ((op === 'put' || op === 'take') && !P.loot) return no('Ведущий не разрешил брать и класть в общий инвентарь');
        if (op === 'give' && !P.give) return no('Ведущий не разрешил передавать предметы');
        const rid = String(m.id).slice(0, 40);
        if (H.done.has(rid)) return send(ws, { t: 'res', id: rid, ...H.done.get(rid) });
        if (H.running.has(rid)) return H.running.set(rid, c.key);
        H.running.set(rid, c.key);
        // персонаж, имя и разрешения — с сервера, а не из сообщения игрока
        return evOne('req', { ...m, rid, cid: c.id, op, from: c.charId, who: c.name, charId: c.charId, perms: permsOf(c) });
      }
      if (m.t === 'ping') return send(ws, { t: 'pong' });
      // стол игрока: правка своего токена, урон по цели, инициатива; конец своего хода — решает стол ведущего (net.js)
      if (m.t === 'patch' && m.tokenId && String(raw).length < 64 * 1024) {
        if (!c.charId) return;
        return evOne('patch', {
          sid: String(m.sid || '').slice(0, 40),
          tokenId: String(m.tokenId).slice(0, 40),
          f: m.f && typeof m.f === 'object' ? m.f : null,
          // урон или лечение и инициатива от игрока — в разумных пределах (решает все равно ведущий)
          hp: Number.isFinite(+m.hp) ? Math.max(-10000, Math.min(10000, +m.hp)) : null,
          init: Number.isFinite(+m.init) ? Math.max(-1000, Math.min(1000, +m.init)) : null,
          log: String(m.log || '').slice(0, 2000),
          charId: c.charId,
          name: c.name,
          perms: permsOf(c),
        });
      }
      if (m.t === 'turn' && m.tokenId) {
        if (!c.charId) return;
        return evOne('turn', { tokenId: String(m.tokenId).slice(0, 40), charId: c.charId, name: c.name, perms: permsOf(c) });
      }
      // игрок меняет ник или цвет прямо в игре
      if (m.t === 'me') {
        const base = String(m.name || '')
          .trim()
          .slice(0, 40);
        const old = c.name;
        if (base && base !== c.name) c.name = freeName(base, c);
        if (m.color) c.color = freeColor(m.color, c);
        // цели хранятся по нику: прежний ник — пустой список, иначе его уголки остались бы до конца игры
        if (old && old !== c.name) {
          const tg = { name: old, color: c.color, ids: [] };
          for (const o of H.clients.values()) if (o !== c && o.ok) send(o.ws, { t: 'tgts', m: tg });
          ev('tgts', { m: tg });
        }
        send(ws, { t: 'me', name: c.name, color: c.color });
        return pushPlayers();
      }
      // метка игрока на карте: ведущему (все его окна) и другим игрокам; не чаще трех в секунду
      // щелчок игрока по зоне-триггеру: действие выполняет стол ведущего
      if (m.t === 'zone' && typeof m.id === 'string') {
        if (now - (c.zoneT || 0) < 500) return;
        c.zoneT = now;
        return evOne('zone', { id: m.id.slice(0, 40), sid: String(m.sid || '').slice(0, 40), charId: c.charId || '', name: c.name });
      }
      // цели игрока (клавиша T): видны ведущему и другим игрокам его цветом
      if (m.t === 'tgts' && Array.isArray(m.ids)) {
        const tg = { name: c.name, color: c.color, ids: m.ids.map(x => String(x).slice(0, 40)).slice(0, 20) };
        for (const o of H.clients.values()) if (o !== c && o.ok) send(o.ws, { t: 'tgts', m: tg });
        return ev('tgts', { m: tg });
      }
      if (m.t === 'mark' && Number.isFinite(+m.x) && Number.isFinite(+m.y)) {
        if (now - (c.markT || 0) < 300) return;
        c.markT = now;
        // сдвиг экранов к метке — только с разрешением ведущего
        const mk = {
          x: Math.max(0, +m.x),
          y: Math.max(0, +m.y),
          sid: String(m.sid || '').slice(0, 40),
          name: c.name,
          color: c.color,
          t: now,
          pull: !!m.pull && !!permsOf(c).pull,
        };
        for (const o of H.clients.values()) if (o !== c && o.ok) send(o.ws, { t: 'mark', m: mk });
        return ev('mark', { m: mk });
      }
    });
    ws.on('close', () => {
      clearTimeout(wait);
      // персонаж ждет своего игрока минуту: за время переподключения его не займет другой
      if (c.charId && c.key && !c.kicked) H.hold.set(c.charId, { key: c.key, name: c.name, until: Date.now() + 60000 });
      if (H.clients.delete(c.id) && c.ok) {
        // вышел сам (прислал «ухожу») или пропала связь — ведущему пишется по-разному
        ev('leave', { name: c.name, bye: !!c.bye || !!c.kicked });
        // его цели больше не показываются
        const tg = { name: c.name, color: c.color, ids: [] };
        for (const o of H.clients.values()) if (o.ok) send(o.ws, { t: 'tgts', m: tg });
        ev('tgts', { m: tg });
        pushPlayers();
      }
    });
    ws.on('error', () => {});
  }
  // последние записи чата (без скрытых) — для подключившихся позже и после обрыва связи
  const logChat = m => {
    if (SECRET.has(m.vis)) return;
    // картинку новому игроку не пересылаем: журнал входа остается небольшим
    if (m.kind === 'img') m = { ...m, kind: 'text', text: '[картинка]', img: undefined };
    H.chatLog.push(m);
    if (H.chatLog.length > 100) H.chatLog.splice(0, H.chatLog.length - 100);
  };
  const takenBy = (charId, except, key) => {
    for (const c of H.clients.values()) if (c.id !== except && c.charId === charId) return c.name;
    const r = H.hold.get(charId);
    if (r && r.until > Date.now() && r.key !== key) return r.name + ' (переподключается)';
    return '';
  };
  function hostStart(o = {}) {
    if (H.server) hostStop();
    H.port = Math.max(1024, Math.min(65535, Number(o.port) || 30777));
    H.pw = String(o.pw || '');
    H.name = String(o.name || 'Ведущий');
    H.color = colorOk(o.color) || COLORS[0];
    H.campId = String(o.campId || '');
    H.campName = String(o.campName || '');
    H.run = runOf(H.campId, !!o.newRun);
    H.last = null;
    H.playersSent = null;
    H.partySent = null;
    H.P = null;
    H.refs = null;
    H.tPend = null;
    H.slot = {};
    H.big = {};
    H.chatLog = [];
    H.party = null;
    H.lore = null;
    H.notes = [];
    H.music = null;
    H.loreJ = '';
    H.hold = new Map();
    H.banned = new Set();
    H.done = new Map();
    H.running = new Map();
    fails.clear();
    loadPerms();
    return new Promise((res, rej) => {
      const srv = http.createServer(onHttp);
      const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
      srv.on('upgrade', (req, sock, head) => {
        if (new URL(req.url, 'http://x').pathname !== '/vtt') return sock.destroy();
        // страница в браузере (любой сайт, открытый у ведущего) могла бы подключиться к его серверу на этом компьютере:
        // браузер всегда шлет Origin, приложение — нет
        if (req.headers.origin) return sock.destroy();
        wss.handleUpgrade(req, sock, head, ws => onConn(ws, req));
      });
      srv.once('error', e =>
        rej(new Error(e.code === 'EADDRINUSE' ? `Порт ${H.port} занят другой программой — выбери другой` : e.message))
      );
      // ошибка сервера после запуска (не первая) не должна ронять главный процесс: без слушателя Node бросил бы исключение
      srv.on('error', e => console.error('[net] сервер ведущего:', (e && e.message) || e));
      srv.listen(H.port, '0.0.0.0', () => {
        H.server = srv;
        H.wss = wss;
        // задержка связи: раз в 5 с короткая проверка, потом список игроков у всех обновляется
        H.rtt = setInterval(() => {
          let any = false;
          for (const c of H.clients.values())
            if (c.ok) {
              c.pt = Date.now();
              any = true;
              try {
                c.ws.ping();
              } catch (e) {
                /* закрылось */
              }
            }
          if (any) setTimeout(pushPlayers, 1500);
        }, 5000);
        H.lag = setInterval(lagFlush, 150);
        H.ping = setInterval(() => {
          for (const c of H.clients.values()) {
            // не ответил на прошлую проверку — соединение мертвое (обрыв без закрытия): закрыть, игрок переподключится
            if (!c.alive) {
              try {
                c.ws.terminate();
              } catch (e) {
                /* уже закрыто */
              }
              continue;
            }
            c.alive = false;
            try {
              c.ws.ping();
            } catch (e) {
              /* закрылось */
            }
          }
        }, PING_MS);
        res(hostStatus());
      });
    });
  }
  // end — ведущий сам закончил игру: игровая сессия закрыта, следующий вход каждого игрока — новая игра
  function hostStop(end) {
    if (end) runEnd();
    else if (H.server) runSeen();
    clearTimeout(H.tunT);
    H.tunN = 0;
    clearTimeout(H.cqT);
    H.cqT = H.cq = null;
    tunnelStop();
    clearInterval(H.ping);
    clearInterval(H.rtt);
    clearInterval(H.lag);
    clearTimeout(H.tTimer);
    H.tTimer = null;
    for (const c of H.clients.values()) {
      send(c.ws, { t: 'bye', text: 'Ведущий закончил игру' });
      try {
        c.ws.close();
      } catch (e) {
        /* уже закрыто */
      }
    }
    H.clients.clear();
    if (H.wss) H.wss.close();
    if (H.server) H.server.close();
    H.server = H.wss = null;
    return hostStatus();
  }
  // ---------- туннели (доступ без белого IP) ----------
  const binDir = () => path.join(dirs().DATA, 'bin');
  const cfPath = () => {
    const local = path.join(binDir(), 'cloudflared.exe');
    if (fs.existsSync(local)) return local;
    // установлен в системе — тоже годится
    for (const d of String(process.env.PATH || '').split(path.delimiter)) {
      const p = path.join(d, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
      if (d && fs.existsSync(p)) return p;
    }
    return '';
  };
  // скачивание по кнопке пользователя: официальный выпуск Cloudflare на GitHub, с переходами по ссылкам
  function download(url, dest, onPct, hops = 0) {
    return new Promise((res, rej) => {
      https
        .get(url, { headers: { 'user-agent': 'VTT-Workshop' } }, r => {
          if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops < 6) {
            r.resume();
            return download(new URL(r.headers.location, url).toString(), dest, onPct, hops + 1).then(res, rej);
          }
          if (r.statusCode !== 200) {
            r.resume();
            return rej(new Error('Скачивание: ответ ' + r.statusCode));
          }
          const total = Number(r.headers['content-length']) || 0,
            tmp = dest + '.part',
            f = fs.createWriteStream(tmp);
          let got = 0;
          r.on('data', d => {
            got += d.length;
            if (total) onPct(Math.round((got / total) * 100));
          });
          r.pipe(f);
          f.on('finish', () => f.close(() => (fs.renameSync(tmp, dest), res(dest))));
          f.on('error', rej);
        })
        .on('error', rej);
    });
  }
  async function cfGet() {
    fs.mkdirSync(binDir(), { recursive: true });
    const dest = path.join(binDir(), 'cloudflared.exe');
    await download(CF_URL, dest, p => ev('cfdl', { pct: p }));
    return dest;
  }
  function tunnelStop() {
    const t = H.tunnel;
    H.tunnel = null;
    if (!t) return;
    try {
      if (t.proc) t.proc.kill();
      if (t.lt) t.lt.close();
    } catch (e) {
      /* уже закрыт */
    }
  }
  // localtunnel: постоянный адрес за кампанией (forge-….loca.lt). Одно приглашение на всю кампанию, и после обрыва туннеля
  // игроки переподключаются сами. Адрес занят кем-то еще — сервер localtunnel выдаст случайный, ведущему об этом сказано
  const ltFile = () => path.join(dirs().DATA, 'net-lt.json');
  function ltSub() {
    const all = readJSON(ltFile(), null) || {},
      k = H.campId || '_';
    if (!/^forge-[a-f0-9]{10}$/.test(all[k] || '')) {
      all[k] = 'forge-' + crypto.randomBytes(5).toString('hex');
      writeJSON(ltFile(), all);
    }
    return all[k];
  }
  // туннель упал сам: localtunnel поднимается заново с тем же адресом (паузы 2, 4, 8 … 60 с, до 8 попыток)
  function tunnelRetry(kind, url) {
    clearTimeout(H.tunT);
    const n = (H.tunN = (H.tunN || 0) + 1);
    if (n > 8 || !H.server) {
      H.tunN = 0;
      return ev('tunlost', { kind });
    }
    if (n === 1) ev('tunretry', { kind });
    H.tunT = setTimeout(
      () => {
        if (!H.server || H.tunnel) return;
        tunnelStart(kind, true)
          .then(st => {
            H.tunN = 0;
            const now = st.tunnel && st.tunnel.url;
            ev('tunback', { kind, url: now || '', changed: !!url && !!now && now !== url });
          })
          .catch(() => tunnelRetry(kind, url));
      },
      Math.min(60000, 2000 * 2 ** (n - 1))
    );
  }
  function tunnelStart(kind, again) {
    if (!H.server) return Promise.reject(new Error('Сначала запусти сервер'));
    if (!again) (clearTimeout(H.tunT), (H.tunN = 0));
    tunnelStop();
    const t = { kind, state: 'запуск', url: '' };
    H.tunnel = t;
    const done = url => {
      t.url = url;
      t.state = 'готово';
      ev('host', { status: hostStatus() });
      return hostStatus();
    };
    const fail = (e, rej) => {
      if (H.tunnel === t) H.tunnel = null;
      ev('host', { status: hostStatus() });
      rej(e);
    };
    // туннель закрылся сам уже после выдачи адреса: ссылка больше не работает — сказать ведущему
    const lost = () => {
      if (H.tunnel !== t) return;
      H.tunnel = null;
      ev('host', { status: hostStatus() });
      if (kind === 'localtunnel' && H.server) return tunnelRetry(kind, t.url);
      ev('tunlost', { kind });
    };
    return new Promise((res, rej) => {
      if (kind === 'cloudflare') {
        const exe = cfPath();
        if (!exe) return fail(new Error('NO_CLOUDFLARED'), rej);
        t.proc = spawn(exe, ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + H.port], { windowsHide: true });
        const look = d => {
          const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
          if (m && !t.url) res(done(m[0]));
        };
        t.proc.stdout.on('data', look);
        t.proc.stderr.on('data', look);
        t.proc.on('exit', () => (t.url ? lost() : fail(new Error('Cloudflare не дал адрес: проверь интернет'), rej)));
        setTimeout(() => !t.url && (t.proc.kill(), fail(new Error('Cloudflare не ответил за 40 секунд'), rej)), 40000);
        return;
      }
      if (kind === 'localtunnel') {
        require('localtunnel')({ port: H.port, subdomain: ltSub() })
          .then(lt => {
            t.lt = lt;
            lt.on('close', lost);
            // ошибка связи туннеля без слушателя уронила бы сетевую часть: закрыть его, дальше — перезапуск
            lt.on('error', () => {
              try {
                lt.close();
              } catch (e) {
                /* уже закрыт */
              }
            });
            res(done(lt.url));
          })
          .catch(e => fail(new Error('localtunnel: ' + e.message), rej));
        return;
      }
      if (kind === 'ngrok') {
        t.proc = spawn('ngrok', ['http', String(H.port), '--log', 'stdout', '--log-format', 'json'], {
          windowsHide: true,
          shell: process.platform === 'win32',
        });
        t.proc.on('error', () => fail(new Error('ngrok не найден: установи его и войди в аккаунт (ngrok config add-authtoken …)'), rej));
        t.proc.on('exit', () => t.url && lost());
        t.proc.stdout.on('data', d => {
          for (const line of String(d).split('\n')) {
            try {
              const j = JSON.parse(line);
              if (j.url && /^https:/.test(j.url) && !t.url) res(done(j.url));
              if (j.lvl === 'eror' && !t.url) fail(new Error('ngrok: ' + (j.err || j.msg)), rej);
            } catch (e) {
              /* не JSON */
            }
          }
        });
        setTimeout(() => !t.url && (t.proc.kill(), fail(new Error('ngrok не ответил за 40 секунд'), rej)), 40000);
        return;
      }
      fail(new Error('Неизвестный способ доступа'), rej);
    });
  }

  // ---------- игрок ----------
  // rev — версия своего персонажа у ведущего; inflight — правка в пути (ждет подтверждения), sent — она сама (если связь
  // оборвется до подтверждения, после переподключения видно, дошла ли она); pending — следующая правка
  // (последняя по времени), уйдет после подтверждения или после переподключения. Так у ведущего и игрока одна версия.
  const C = {
    ws: null,
    url: '',
    http: '',
    name: '',
    pw: '',
    charId: '',
    chars: [],
    gm: '',
    last: null,
    big: {},
    state: '',
    rev: 0,
    inflight: false,
    sent: null,
    pending: null,
    key: '',
    retry: 0,
    timer: null,
    seen: 0,
    beat: null,
    want: false,
  };
  // адрес из любого вида: «192.168.1.5:30777», «host», «https://xx.trycloudflare.com», «ws://…»
  function norm(a) {
    let s = String(a || '').trim();
    if (!s) throw new Error('Укажи адрес ведущего');
    if (!/^[a-z]+:\/\//i.test(s)) s = (/(trycloudflare\.com|loca\.lt|ngrok)/i.test(s) ? 'https://' : 'http://') + s;
    const u = new URL(s);
    if (u.protocol === 'http:' && !u.port && !/(loca\.lt|ngrok)/.test(u.hostname)) u.port = '30777';
    const httpU = (u.protocol === 'https:' || u.protocol === 'wss:' ? 'https://' : 'http://') + u.host;
    return { ws: httpU.replace(/^http/, 'ws') + '/vtt', http: httpU };
  }
  const clientStatus = () => ({
    on: !!C.want,
    live: !!C.ws && C.state === 'в игре',
    state: C.state,
    // сколько раз стол пришел целиком и разницей по токенам (для проверки, что разница работает)
    tbl: { full: C.nFull || 0, diff: C.nDiff || 0 },
    url: C.http,
    gm: C.gm,
    gmColor: C.gmColor || '',
    name: C.name,
    color: C.color || '',
    charId: C.charId,
    // кто занят — по свежему списку игроков (в приветствии он на момент входа)
    chars: C.chars.map(x => {
      const p = C.players && C.players.find(o => o.charId === x.id && o.name !== C.name);
      return C.players ? { ...x, taken: p ? p.name : '' } : x;
    }),
    unsent: !!(C.pending || C.inflight || (C.sent && C.state !== 'в игре')),
    perms: C.perms || null,
    party: C.party || null,
    players: C.players || [],
  });
  // запрос к ведущему (партия, вещи): ответ — по id, без ответа 15 секунд — ошибка
  const waiting = new Map();
  function clientReq(q = {}) {
    if (!C.ws || C.state !== 'в игре') return Promise.reject(new Error('Нет связи с ведущим'));
    const id = crypto.randomBytes(5).toString('hex');
    return new Promise((res, rej) => {
      const t = setTimeout(() => (waiting.delete(id), rej(new Error('Ведущий не ответил'))), 45000);
      waiting.set(id, { res, rej, t, q: { ...q, t: 'req', id } });
      send(C.ws, { ...q, t: 'req', id });
    });
  }
  // своя копия персонажа: помечена адресом ведущего, версия — как у ведущего
  const keepLocal = ch => {
    const cur = readJSON(charPath(ch.id)),
      // свой персонаж, принесенный в эту игру: копия ведущего встает на его место и помечается «мой» (netMine)
      mine = !!((cur && cur.netMine) || C.uploaded === ch.id);
    // у игрока есть свой персонаж с тем же номером (например, тот же файл, что у ведущего) — свой не затирается
    if (cur && !cur.netHost && !mine) {
      ev('err', {
        text: `У тебя есть свой персонаж «${cur.name || 'Без имени'}» с тем же номером: копию ведущего не сохраняю. Переименуй или удали свой, затем выбери персонажа снова`,
      });
      return false;
    }
    writeJSON(charPath(ch.id), { ...ch, netHost: C.http, ...(C.run ? { netRun: C.run } : {}), ...(mine ? { netMine: true } : {}) });
    bump();
    return true;
  };
  function sendChar(copy) {
    C.inflight = true;
    C.sent = copy;
    send(C.ws, { t: 'char', c: copy, base: C.rev });
  }
  function onClientMsg(m, ws, settle) {
    if (m.t === 'err') {
      // отказ до входа в игру (пароль, версия): переподключаться незачем
      if (C.state !== 'в игре') C.want = false;
      // повторный выбор того же персонажа не прошел (его взял другой, ведущий убрал из игры): персонаж больше не свой
      if (m.pick && m.pick === C.charId) {
        const lost = !!(C.pending || C.sent);
        C.charId = '';
        C.pending = C.sent = null;
        C.inflight = false;
        ev('client', { status: clientStatus() });
        if (lost) ev('err', { text: 'Правки листа без связи не дошли до ведущего: персонаж больше не за тобой' });
      }
      ev('err', { text: m.text });
      return settle(new Error(m.text));
    }
    if (m.t === 'welcome') {
      // ведущий принимает и шлет сжатые кадры
      ws._z = !!m.z && !process.env.VTT_NET_NOZ;
      ws._cp = !!m.cp && !process.env.VTT_NET_NOCP;
      C.state = 'в игре';
      C.gm = m.gm;
      // номер игровой сессии ведущего: та же — возврат (главный ведущий), другая — новая игра (главный игрок)
      C.run = String(m.run || '');
      C.gmColor = colorOk(m.gmColor);
      // ключ для вложений лора и записок (/file/<имя>?k=…): живет, пока живо соединение
      C.ftok = /^[a-f0-9]{32}$/.test(String(m.ftok || '')) ? String(m.ftok) : '';
      if (m.name) C.name = String(m.name);
      if (m.color) C.color = colorOk(m.color) || C.color;
      C.chars = m.chars || [];
      C.perms = m.perms || null;
      C.party = m.party || null;
      C.retry = 0;
      C.inflight = false;
      settle(null);
      // после обрыва связи — тот же персонаж снова
      // свой персонаж, принесенный в эту игру раньше: при каждом подключении ведущему уходит версия игрока (она главнее);
      // с другого устройства персонажа нет — тогда как обычно выбирается выданный ведущим
      const ALL = fs
        .readdirSync(dirs().CHARS)
        .filter(f => f.endsWith('.json'))
        .map(f => readJSON(path.join(dirs().CHARS, f)))
        .filter(Boolean);
      // свой персонаж у этого ведущего: принесенный раньше или с тем же именем и системой, что закрепленный за мной
      // у ведущего; из нескольких — самый свежий (версия игрока главнее)
      const nm = x =>
        String(x.name || '')
          .trim()
          .toLowerCase();
      const cands = [];
      for (const x of ALL) if (x.netMine && x.netHost === C.http) cands.push({ x, as: x.id });
      for (const o of (C.chars || []).filter(q => q.own && !q.limited))
        for (const x of ALL) if (!x.netHost && !x.netMine && x.system === o.system && nm(x) && nm(x) === nm(o)) cands.push({ x, as: o.id });
      const pick = cands.sort(
        (a, b) => (b.as === C.charId) - (a.as === C.charId) || String(b.x.updated || '').localeCompare(String(a.x.updated || ''))
      )[0];
      const myOwn = pick && pick.x;
      if (myOwn && C.run && myOwn.netMine && myOwn.netRun === C.run) {
        // та же игровая сессия (вылет, переподключение, перезапуск приложения): главный ведущий — приходит его версия;
        // правки без связи принимаются, только если ведущий персонажа не менял, иначе они остаются в истории версий
        C.uploaded = pick.as;
        C.autoUp = '';
        C.charId = '';
        send(ws, { t: 'pick', id: pick.as });
      } else if (myOwn) {
        const copy = { ...myOwn, id: pick.as };
        for (const k of ['netHost', 'netDirty', 'netMine', 'netRun']) delete copy[k];
        C.uploaded = pick.as;
        // повторная отправка при подключении: без перехода на лист, ждущие запросы уходят снова
        C.autoUp = pick.as;
        C.charId = '';
        send(ws, { t: 'upload', c: copy });
      } else if (C.charId) send(ws, { t: 'pick', id: C.charId });
      return ev('client', { status: clientStatus() });
    }
    if (m.t === 'char' && m.c && m.c.id) {
      const hostRev = Number(m.c.rev) || 0;
      if (m.conflict) {
        // правка не принята: ведущий успел поменять персонажа (или запретил править лист) — его версия заменяет свою.
        // Правки, сделанные вне игры, не пропадают: они остаются в истории версий
        if (C.offline && C.sent) {
          histAdd(C.sent, 'Моя версия, сделанная вне игры (ведущий ее не принял)');
          send(ws, { t: 'offline', c: C.sent });
        }
        C.offline = false;
        C.inflight = false;
        C.sent = null;
        C.pending = null;
        C.rev = hostRev;
        keepLocal(m.c);
        return ev('char', { id: m.c.id, conflict: true, denied: !!m.denied });
      }
      if (m.mine) {
        const auto = C.autoUp === m.c.id;
        C.autoUp = '';
        const again = C.charId === m.c.id || auto;
        const mineOk = readJSON(charPath(m.c.id));
        if (mineOk && !mineOk.netHost && C.uploaded !== m.c.id) {
          keepLocal(m.c);
          send(ws, { t: 'pick', id: '' });
          return;
        }
        C.charId = m.c.id;
        // копия с правками, сделанными вне игры (или не дошедшими до ведущего): ведущий не менял персонажа — правки уходят ему;
        // менял — остается его версия, а версия игрока сохраняется в истории версий у обоих
        if (!again && mineOk && mineOk.netHost === C.http && mineOk.netDirty && bare(mineOk) !== bare(m.c)) {
          const copy = { ...mineOk };
          delete copy.netHost;
          delete copy.netDirty;
          if (Number(mineOk.rev) === hostRev && C.perms && C.perms.sheet !== false) {
            C.rev = hostRev;
            C.offline = true;
            sendChar(copy);
            ev('char', { id: m.c.id, mine: true, offline: 'sent' });
            return ev('client', { status: clientStatus() });
          }
          histAdd(mineOk, 'Моя версия, сделанная вне игры (ведущий тоже менял персонажа или закрыл правку листа)');
          send(ws, { t: 'offline', c: copy });
          C.pending = null;
          C.rev = hostRev;
          keepLocal(m.c);
          return ev('char', { id: m.c.id, mine: true, offline: 'kept' });
        }
        // запросы, оставшиеся без ответа при обрыве, — снова (с тем же номером)
        if (again) for (const w of waiting.values()) send(ws, w.q);
        // правка, которая была в пути при обрыве: дошла (у ведущего следующая версия с тем же содержанием) — считается
        // принятой; не дошла — отправляется заново вместе с правками, сделанными без связи
        let sent = again ? C.sent : null;
        C.sent = null;
        if (sent && hostRev === C.rev + 1 && bare(sent) === bare(m.c)) {
          C.rev = hostRev;
          sent = null;
        }
        // если ведущий персонажа не менял, правки уходят ему; иначе — его версия
        const p = again ? C.pending || sent : null;
        if (p && hostRev === C.rev) {
          C.pending = null;
          sendChar(p);
          return ev('client', { status: clientStatus() });
        }
        const lost = !!p;
        C.pending = null;
        C.rev = hostRev;
        keepLocal(m.c);
        return ev('char', { id: m.c.id, mine: !again, lost });
      }
      // ведущий поменял персонажа: его версия; свои еще не отправленные правки уступают ей. Чужого персонажа не принимаем
      if (m.c.id !== C.charId) return;
      const lost = !!C.pending;
      C.pending = null;
      C.rev = hostRev;
      keepLocal(m.c);
      return ev('char', { id: m.c.id, lost });
    }
    if (m.t === 'unpick') {
      C.charId = '';
      C.pending = C.sent = null;
      C.inflight = false;
      if (m.text) ev('toast', { text: String(m.text).slice(0, 200) });
      return ev('client', { status: clientStatus() });
    }
    // ведущий поменял доступ к персонажам: новый список, кого можно взять
    if (m.t === 'chars' && Array.isArray(m.chars)) {
      C.chars = m.chars.slice(0, 500);
      return ev('client', { status: clientStatus() });
    }
    if (m.t === 'ack') {
      C.rev = Number(m.rev) || C.rev;
      C.inflight = false;
      C.sent = null;
      // версия своей копии — как у ведущего
      C.offline = false;
      const cur = readJSON(charPath(m.id));
      if (cur) {
        const nx = { ...cur, rev: C.rev };
        // все дошло до ведущего — копия чистая
        if (!C.pending) delete nx.netDirty;
        writeJSON(charPath(m.id), nx);
      }
      if (C.pending) {
        const p = C.pending;
        C.pending = null;
        sendChar(p);
      }
      return;
    }
    // крупная часть пришла кусками (между ними идут чат и броски): собирается и ждет сообщения о столе, которое на нее ссылается
    if (m.t === 'bigc') {
      C.bigAsm = C.bigAsm || {};
      const a = (C.bigAsm[m.k] = C.bigAsm[m.k] || { n: m.n, parts: [], got: 0 });
      if (!a.parts[m.i]) {
        a.parts[m.i] = String(m.d || '');
        a.got++;
      }
      if (a.got >= a.n) {
        (C.bigPre = C.bigPre || {})[m.k] = a.parts.join('');
        delete C.bigAsm[m.k];
      }
      return;
    }
    if (m.t === 'tdiff') {
      const sc = C.last && C.last.scene;
      if (!sc || !Array.isArray(sc.tokens) || C.tv !== m.base) {
        // пропущена версия — полная сцена по запросу
        C.tv = 0;
        clientReq({ op: 'table' }).catch(() => {});
        return;
      }
      const map = new Map(sc.tokens.map(t => [String(t && t.id), t]));
      for (const id of m.del || []) map.delete(String(id));
      for (const t of m.up || []) if (t && typeof t === 'object') map.set(String(t.id), t);
      const was = sc.tokens.map(t => String(t && t.id)).filter(id => map.has(id)),
        ids = Array.isArray(m.ord) ? m.ord.map(String) : [...was, ...[...map.keys()].filter(id => !was.includes(id))];
      C.tv = m.v;
      C.nDiff = (C.nDiff || 0) + 1;
      const scene = { ...sc, tokens: ids.map(id => map.get(id)).filter(Boolean), ...(m.sc || {}), ...(m.slots || {}) };
      for (const k of m.scDel || []) delete scene[k];
      const top = { ...C.last, ...(m.top || {}) };
      for (const k of m.topDel || []) delete top[k];
      m = { t: 'table', fromDiff: true, v: m.v, d: { ...top, scene, big: { ...(C.bigPre || {}), ...(m.big || {}) } } };
      C.bigPre = null;
    }
    if (m.t === 'table' && m.d) {
      if (!m.fromDiff && C.bigPre) {
        m.d.big = { ...C.bigPre, ...(m.d.big || {}) };
        C.bigPre = null;
      }
      if (m.v) C.tv = m.v;
      if (!m.fromDiff) C.nFull = (C.nFull || 0) + 1;
      C.big = { ...C.big, ...(m.d.big || {}) };
      C.last = m.d;
      // стол ведущего на экране «Стол» в главном окне игрока (полный интерфейс, права игрока)
      for (const w of BrowserWindow.getAllWindows()) if (w !== getPlayerWin() && !w.isDestroyed()) w.webContents.send('net:table', m.d);
      // первый стол после подключения — главное окно игрока само переходит на «Стол» (отдельное окно не открывается)
      if (C.autoWin) {
        C.autoWin = false;
        ev('tableopen', {});
      }
      const pw = getPlayerWin();
      if (pw && !pw.isDestroyed()) pw.webContents.send('table:data', m.d);
      return;
    }
    if (m.t === 'chat' && m.m && typeof m.m === 'object') return ev('chat', { m: { ...m.m, net: m.m.net || '@gm' } });
    if (m.t === 'chatlog' && Array.isArray(m.list)) return ev('chatlog', { list: m.list });
    if (m.t === 'mod') {
      const v = Math.max(-20, Math.min(20, Math.round(Number(m.v) || 0)));
      return v ? ev('mod', { name: String(m.name || 'Модификатор ведущего').slice(0, 60), v }) : undefined;
    }
    // звук саундпада ведущего: свой файл — докачать у ведущего, затем проиграть в главном окне
    if (m.t === 'sfx') {
      const b = /^[a-z0-9-]+\.(mp3|wav)$/.test(String(m.b || '')) ? m.b : '',
        a = AUD_RE.test(String(m.a || '')) ? m.a : '';
      (async () => {
        if (a && !fs.existsSync(path.join(dirs().AUDIODIR, a))) await fetchAsset('aud', a);
        const pw = getPlayerWin(),
          w = BrowserWindow.getAllWindows()
            .filter(x => x !== pw && !x.isDestroyed())
            .sort((x, y) => x.id - y.id)[0];
        if (w) w.webContents.send('net:ev', { type: 'sfx', b, a, vol: Number.isFinite(Number(m.vol)) ? Number(m.vol) : 1 });
      })().catch(() => {});
      return;
    }
    // музыка и обстановка ведущего: недостающие файлы — докачать у ведущего, затем включить в главном окне
    if (m.t === 'music') {
      const ok = x => x && AUD_RE.test(String(x.a || ''));
      const env = (Array.isArray(m.env) ? m.env : []).filter(ok).slice(0, 16),
        mu = ok(m.mus) ? m.mus : null;
      (async () => {
        for (const x of [...env, ...(mu ? [mu] : [])]) if (!fs.existsSync(path.join(dirs().AUDIODIR, x.a))) await fetchAsset('aud', x.a);
        const pw = getPlayerWin(),
          w = BrowserWindow.getAllWindows()
            .filter(x => x !== pw && !x.isDestroyed())
            .sort((x, y) => x.id - y.id)[0];
        if (w) w.webContents.send('net:ev', { type: 'music', env, mus: mu });
      })().catch(() => {});
      return;
    }
    // лор и хроника кампании от ведущего: книга сохраняется у игрока (одно окно), картинки скачиваются сразу
    if (m.t === 'lore' && m.d && typeof m.d === 'object' && typeof m.d.id === 'string') {
      C.lore = m.d;
      const pw = getPlayerWin(),
        w = BrowserWindow.getAllWindows()
          .filter(x => x !== pw && !x.isDestroyed())
          .sort((a, b) => a.id - b.id)[0];
      if (w) w.webContents.send('net:ev', { type: 'lore', book: m.d, gm: String(m.gm || C.gm || ''), host: C.http });
      const names = [
        ...new Set([...JSON.stringify(m.d).matchAll(/vttimg:\/\/(?:i\/)?([a-f0-9]{20}\.(?:png|jpeg|webp|gif))/g)].map(x => x[1])),
      ].filter(n => !fs.existsSync(path.join(dirs().IMGDIR, n)));
      (async () => {
        for (const n of names.slice(0, 500)) await fetchAsset('img', n);
      })().catch(() => {});
      return;
    }
    if (m.t === 'me') {
      if (m.name) C.name = String(m.name).slice(0, 60);
      if (m.color) C.color = colorOk(m.color) || C.color;
      return ev('client', { status: clientStatus() });
    }
    // метка другого игрока или ведущего — в окно стола
    if (m.t === 'tgts' && m.m && typeof m.m === 'object' && Array.isArray(m.m.ids)) return ev('tgts', { m: m.m });
    if (m.t === 'mark' && m.m && typeof m.m === 'object') {
      for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('net:mark', m.m);
      return;
    }
    if (m.t === 'players') {
      if (m.gmColor) C.gmColor = colorOk(m.gmColor);
      C.players = m.players || [];
      return ev('players', { players: m.players });
    }
    if (m.t === 'perms') {
      const was = JSON.stringify(C.perms || null);
      C.perms = m.p || null;
      if (was === JSON.stringify(C.perms)) return;
      return ev('perms', { perms: C.perms });
    }
    if (m.t === 'party') {
      C.party = m.p || null;
      return ev('party', { party: C.party });
    }
    if (m.t === 'res' && waiting.has(m.id)) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      clearTimeout(w.t);
      // записка партии: ответ целиком (отказ «запись успела измениться» нужен окну как код, а не ошибка)
      if (w.q && w.q.op === 'note')
        return w.res({
          ok: !!m.ok,
          text: String(m.text || ''),
          code: String(m.code || ''),
          rev: Number(m.rev) || 0,
          nid: String(m.nid || ''),
        });
      return m.ok ? w.res(m.text || '') : w.rej(new Error(m.text || 'Отказ'));
    }
    // записки партии, видимые этому игроку
    if (m.t === 'notes' && Array.isArray(m.d)) {
      C.notes = m.d;
      return ev('notes', { list: m.d, gm: String(m.gm || C.gm || '') });
    }
    if (m.t === 'bye') {
      // ведущий закончил игру или отключил: без переподключения
      C.want = false;
      return ev('bye', { text: m.text });
    }
  }
  // одно соединение; при обрыве — переподключение с растущей паузой (2, 4, 8 … до 30 секунд)
  function open(first) {
    return new Promise((res, rej) => {
      let settled = false;
      const settle = err => {
        if (settled) return;
        settled = true;
        if (err) rej(err);
        else res(clientStatus());
      };
      // localtunnel просит заголовок, чтобы пропустить свою страницу-напоминание
      const ws = new WebSocket(C.url, {
        headers: { 'bypass-tunnel-reminder': '1' },
        maxPayload: 64 * 1024 * 1024,
        handshakeTimeout: 15000,
      });
      C.ws = ws;
      C.seen = Date.now();
      ws.on('open', () => send(ws, { t: 'hello', v: VER, z: 1, cp: 1, pw: C.pw, name: C.name, color: C.color, key: C.key }));
      ws.on('ping', () => (C.seen = Date.now()));
      ws.on('message', (raw, isBin) => {
        C.seen = Date.now();
        let m;
        try {
          m = JSON.parse(textOf(ws, raw, isBin));
        } catch (e) {
          return;
        }
        m = cpIn(ws, m, q => send(ws, q));
        if (!m) return;
        if (CHAR_MSG.includes(m.t) && m.c) noExtImg(m.c);
        if (m.t === 'cpfull') {
          const r = cpFull(ws, m);
          return r && send(ws, r);
        }
        onClientMsg(m, ws, settle);
      });
      ws.on('close', () => {
        if (C.ws !== ws) return settle(new Error('Соединение закрыто'));
        C.ws = null;
        C.inflight = false;
        // запросы к ведущему без ответа ждут переподключения (уйдут снова); если переподключаться не будем — отказ
        if (!C.want) {
          for (const w of waiting.values()) {
            clearTimeout(w.t);
            w.rej(new Error('Связь с ведущим закрыта'));
          }
          waiting.clear();
        }
        if (!settled) {
          settle(new Error('Не удалось подключиться: проверь адрес и что ведущий запустил игру'));
          // первое подключение не удалось — повторять не нужно
          if (first) C.want = false;
        }
        if (!C.want) {
          C.state = '';
          return ev('client', { status: clientStatus() });
        }
        C.state = 'нет связи';
        ev('client', { status: clientStatus() });
        // пауза растет вдвое (1, 2, 4 … 30 с) и чуть дрожит: игроки после обрыва ведущего не бьются о него все сразу
        const ms = Math.min(30000, 1000 * 2 ** C.retry++) + Math.floor(Math.random() * 800);
        clearTimeout(C.timer);
        C.timer = setTimeout(() => C.want && open(false).catch(() => {}), ms);
      });
      ws.on('error', e => {
        if (!settled && first)
          settle(
            new Error('Не удалось подключиться: ' + (e.code === 'ECONNREFUSED' ? 'ведущий не запустил игру или адрес неверный' : e.message))
          );
      });
    });
  }
  function clientConnect(o = {}) {
    clientLeave(true);
    const a = norm(o.url);
    Object.assign(C, {
      url: a.ws,
      http: a.http,
      name: String(o.name || 'Игрок'),
      color: colorOk(o.color),
      pw: String(o.pw || ''),
      state: 'подключение',
      want: true,
      retry: 0,
    });
    Object.assign(C, {
      charId: '',
      rev: 0,
      pending: null,
      sent: null,
      inflight: false,
      last: null,
      big: {},
      players: null,
      perms: null,
      party: null,
    });
    // ключ приложения: один на запуск (по нему ведущий узнает переподключение и того, кого отключил)
    C.key = C.key || crypto.randomBytes(12).toString('hex');
    C.autoWin = true;
    // связь молчит дольше 45 секунд (ведущий проверяет ее каждые 20) — соединение мертвое: закрыть и переподключиться
    clearInterval(C.beat);
    C.beat = setInterval(() => {
      // раз в минуту — сверка версии своего персонажа с ведущим (на случай потерянной рассылки)
      if (C.ws && C.state === 'в игре' && C.charId && !C.inflight && !C.pending && Date.now() - (C.chk || 0) > 60000) {
        C.chk = Date.now();
        send(C.ws, { t: 'rev', id: C.charId, rev: C.rev });
      }
      if (C.ws && Date.now() - C.seen > 45000)
        try {
          C.ws.terminate();
        } catch (e) {
          /* уже закрыто */
        }
    }, 5000);
    return open(true);
  }
  function clientLeave(quiet) {
    C.want = false;
    // штатный выход: ведущий узнает, что игрок ушел сам, а не потерял связь
    if (C.ws && C.state === 'в игре') send(C.ws, { t: 'leave' });
    for (const w of waiting.values()) {
      clearTimeout(w.t);
      w.rej(new Error('Связь с ведущим закрыта'));
    }
    waiting.clear();
    clearTimeout(C.timer);
    clearInterval(C.beat);
    if (C.ws) {
      try {
        C.ws.close();
      } catch (e) {
        /* уже закрыто */
      }
    }
    C.ws = null;
    C.charId = '';
    C.state = '';
    C.pending = C.sent = null;
    C.inflight = false;
    if (!quiet) ev('client', { status: clientStatus() });
    return clientStatus();
  }
  // окно игроков у игрока: при открытии — стол целиком из запомненного
  function playerWinReady(pw) {
    if (C.want && C.last && pw && !pw.isDestroyed()) pw.webContents.send('table:data', { ...C.last, big: C.big });
  }

  // ---------- связь с остальным приложением ----------
  // стол ведущего (то же, что уходит окну игроков): запомнить и разослать
  // стол для игроков по сети: без скрытых токенов, заметок «только ведущему», заготовленных встреч, тайных дверей
  // (для игроков это стены) и листов персонажей под скрытыми токенами. Окно игроков у ведущего получает полный стол
  // (оно на его экране), по сети уходит только это
  function forPlayers(d) {
    const o = { ...d };
    delete o.big;
    // календарь кампании: скрытые от игроков события не уходят (их убирает и стол ведущего, table-cal.js)
    if (o.cal && o.cal.t && Array.isArray(o.cal.t.events))
      o.cal = { ...o.cal, t: { ...o.cal.t, events: o.cal.t.events.filter(e => e && !e.hid) } };
    if (o.scene && typeof o.scene === 'object') {
      const s = { ...o.scene };
      // игрокам не уходят: скрытые токены и слой ведущего, рисунки и зоны «только ведущему», ауры для ведущего;
      // у тайных и безымянных токенов имя подменяется и в листе
      const secret = new Map();
      s.tokens = (s.tokens || [])
        .filter(t => t && !t.hidden && t.layer !== 'gm' && !t.gm)
        .map(t => {
          if (t.side === 'secret' || t.anon) {
            if (t.charId) secret.set(t.charId, '?');
            t = { ...t, name: '?' };
          }
          return Array.isArray(t.auras) ? { ...t, auras: t.auras.filter(a => a && a.who !== 'gm') } : t;
        });
      if (Array.isArray(s.drawings)) s.drawings = s.drawings.filter(d => d && !d.gm && d.layer !== 'gm');
      if (Array.isArray(s.notes)) s.notes = s.notes.filter(n => n && !n.gm);
      if (Array.isArray(s.walls)) s.walls = s.walls.map(w => (w && w.secret ? { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 } : w));
      delete s.encs;
      o.scene = s;
      if (o.chars && typeof o.chars === 'object') {
        const keep = new Set(s.tokens.map(t => t.charId).filter(Boolean));
        o.chars = Object.fromEntries(
          Object.entries(o.chars)
            .filter(([k]) => keep.has(k))
            .map(([k, v]) => [k, secret.has(k) && v && typeof v === 'object' ? { ...v, name: '?', portrait: '' } : v])
        );
      }
    }
    return o;
  }
  // ---------- стол игрокам ----------
  // Что уходит игроку: после полной сцены (при входе, смене сцены, по запросу) — только разница с тем, что у него уже есть:
  // изменившиеся и удаленные токены с порядком, измененные поля сцены и верхнего уровня (стены, рисунки, заметки, персонажи…), разведанное и маска тумана.
  // Состояние игрока — ссылка на слепок рассылки (c.tP): игроки с одним и тем же слепком получают одну и ту же строку (сериализуется и сжимается один раз).
  // Игрок, у которого очередь отправки переполнена (медленная связь), пропускает промежуточные состояния: следующая отправка уже сравнивается с тем, что у него реально есть.
  const SLOTS = ['explored', 'fogMask'];
  const SAMEM = '\u0002same';
  const LAGB = 384 * 1024; // больше этого в очереди — игрок не успевает, новые состояния ждут
  const CHUNK = 160 * 1024; // крупные части режутся на куски: между ними проходят чат и броски
  const BIGMIN = 200 * 1024; // меньше этого крупные части уходят внутри сообщения о столе
  function snap(o, prev) {
    const sc = o && o.scene;
    if (!sc || typeof sc !== 'object' || !Array.isArray(sc.tokens)) return null;
    const P = { o, tok: new Map(), tv: new Map(), ordL: [], sc: new Map(), scV: {}, top: new Map(), topV: {}, slot: {} };
    for (const t of sc.tokens) {
      const id = String(t && t.id);
      P.tok.set(id, JSON.stringify(t));
      P.tv.set(id, t);
      P.ordL.push(id);
    }
    P.ord = P.ordL.join('\u0001');
    for (const k of Object.keys(sc))
      if (k !== 'tokens' && !SLOTS.includes(k)) {
        P.sc.set(k, JSON.stringify(sc[k]));
        P.scV[k] = sc[k];
      }
    for (const k of Object.keys(o))
      if (k !== 'scene') {
        P.top.set(k, JSON.stringify(o[k]));
        P.topV[k] = o[k];
      }
    // метка «без изменений» берет прежнее настоящее значение
    for (const k of SLOTS) P.slot[k] = sc[k] === SAMEM || sc[k] === undefined ? (prev ? prev.slot[k] : null) : sc[k] || null;
    return P;
  }
  function diffP(A, B) {
    const up = [],
      del = [],
      sc = {},
      scDel = [],
      top = {},
      topDel = [],
      slots = {};
    for (const [id, j] of B.tok) if (A.tok.get(id) !== j) up.push(B.tv.get(id));
    for (const id of A.tok.keys()) if (!B.tok.has(id)) del.push(id);
    const moved = A.ord !== B.ord;
    for (const [k, j] of B.sc) if (A.sc.get(k) !== j) sc[k] = B.scV[k];
    for (const k of A.sc.keys()) if (!B.sc.has(k)) scDel.push(k);
    for (const [k, j] of B.top) if (A.top.get(k) !== j) top[k] = B.topV[k];
    for (const k of A.top.keys()) if (!B.top.has(k)) topDel.push(k);
    for (const k of SLOTS) if (A.slot[k] !== B.slot[k]) slots[k] = B.slot[k];
    const d = {};
    if (up.length) d.up = up;
    if (del.length) d.del = del;
    if (moved) d.ord = B.ordL;
    if (Object.keys(sc).length) d.sc = sc;
    if (scDel.length) d.scDel = scDel;
    if (Object.keys(top).length) d.top = top;
    if (topDel.length) d.topDel = topDel;
    if (Object.keys(slots).length) d.slots = slots;
    const hasSlots = !!d.slots,
      json = JSON.stringify(d);
    if (hasSlots) delete d.slots;
    // то же без тумана: разведанное и маска — самые тяжелые строки, они уходят не чаще раза в 0,7 с
    return {
      empty: !Object.keys(d).length && !hasSlots,
      emptyNo: !Object.keys(d).length,
      json,
      jsonNo: hasSlots ? JSON.stringify(d) : json,
      hasSlots,
    };
  }
  // очередь «не срочного» (крупные картинки по кускам и стол после них): мелкие сообщения (чат, броски, ходы) идут мимо нее
  function qsend(c, s, type, low) {
    if (!c.lowQ) c.lowQ = [];
    if (!low && !c.lowQ.length) return sendS(c.ws, s, type);
    c.lowQ.push([s, type]);
    pump(c);
  }
  function pump(c) {
    if (c.pump) return;
    const step = () => {
      c.pump = null;
      const ws = c.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        c.lowQ.length = 0;
        return;
      }
      let n = 0;
      while (c.lowQ.length && ws.bufferedAmount < 256 * 1024 && n++ < 8) {
        const [s, t] = c.lowQ.shift();
        sendS(ws, s, t);
      }
      if (c.lowQ.length) c.pump = setTimeout(step, 15);
    };
    c.pump = setTimeout(step, 0);
  }
  const lagging = c => !!c.ws && (c.ws.bufferedAmount > LAGB || (c.lowQ && c.lowQ.length > 40));
  function sendBig(c, big) {
    const ks = Object.keys(big);
    if (!ks.length) return false;
    const bytes = ks.reduce((n, k) => n + String(big[k]).length, 0);
    if (bytes < BIGMIN) return false;
    for (const k of ks) {
      const v = String(big[k]),
        n = Math.max(1, Math.ceil(v.length / CHUNK));
      for (let i = 0; i < n; i++) qsend(c, JSON.stringify({ t: 'bigc', k, i, n, d: v.slice(i * CHUNK, (i + 1) * CHUNK) }), 'bigc', true);
    }
    return true;
  }
  function sendTable(c, o, refs, full, P, memo) {
    c.big = c.big || new Set();
    let big = {};
    for (const r of refs) if (!c.big.has(r)) ((big[r] = H.big[r]), c.big.add(r));
    P = P || snap(o, H.P);
    if (!P) {
      c.tv = 0;
      c.tP = null;
      return send(c.ws, { t: 'table', d: { ...o, big } });
    }
    if (!full && c.tv && c.tP) {
      // не успевает: состояние не отправляется, а сравнивается позже с тем, что у игрока есть сейчас; недосланные картинки — вернуть в «не отправлены»
      if (lagging(c)) {
        for (const r of Object.keys(big)) c.big.delete(r);
        c.tLag = true;
        return;
      }
      let d = memo && memo.get(c.tP);
      if (!d) {
        d = diffP(c.tP, P);
        if (memo) memo.set(c.tP, d);
      }
      // туман не чаще раза в 0,7 с: остальное уходит сразу, а туман — следующей отправкой (c.tLag будит lagFlush)
      const hold = d.hasSlots && Date.now() - (c.slotAt || 0) < 700;
      if (hold ? d.emptyNo && !Object.keys(big).length : d.empty && !Object.keys(big).length) {
        if (hold) c.tLag = true;
        else c.tP = P;
        return;
      }
      const chunked = sendBig(c, big);
      const head =
        `{"t":"tdiff","base":${c.tv},"v":${c.tv + 1},` + (!chunked && Object.keys(big).length ? `"big":${JSON.stringify(big)},` : '');
      c.tv++;
      if (hold) {
        // у игрока прежний туман: состояние для следующего сравнения — новое, но с его разведанным и маской
        c.tP = { ...P, slot: c.tP.slot };
        c.tLag = true;
      } else {
        if (d.hasSlots) c.slotAt = Date.now();
        c.tP = P;
        c.tLag = false;
      }
      return qsend(c, head + (hold ? d.jsonNo : d.json).slice(1), 'tdiff', chunked);
    }
    // полная сцена: настоящее разведанное и маска (метка «без изменений» игроку, у которого прежнего нет, ничего не даст)
    const chunked = sendBig(c, big);
    c.tv = (c.tv || 0) + 1;
    c.tP = P;
    c.tLag = false;
    const sc = o.scene;
    const msg = {
      t: 'table',
      v: c.tv,
      d: { ...o, scene: { ...sc, explored: P.slot.explored || null, fogMask: P.slot.fogMask || null }, big: chunked ? {} : big },
    };
    qsend(c, JSON.stringify(msg), 'table', chunked);
  }
  // полная сцена одному игроку: вход, обрыв и возврат, просьба «пришли заново»
  function fullTable(c) {
    if (!H.last) return;
    c.tP = null;
    c.tv = 0;
    sendTable(c, H.last, refsOf(H.last), true, H.P && H.P.o === H.last ? H.P : snap(H.last, null));
  }
  // игроки с накопившейся очередью получают последнее состояние, когда очередь рассосалась
  function lagFlush() {
    if (!H.P) return;
    const memo = new Map();
    for (const c of H.clients.values())
      if (c.ok && c.tLag && !lagging(c) && (!c.ws || c.ws.bufferedAmount < LAGB / 4))
        sendTable(c, H.P.o, H.refs || new Set(), false, H.P, memo);
  }
  // разведанное и маска тумана — большие строки: в перечне ссылок на картинки не просматриваются
  function refsOf(o) {
    const out = new Set(),
      sc = o && o.scene && typeof o.scene === 'object' ? { ...o.scene, explored: 0, fogMask: 0 } : o && o.scene;
    JSON.stringify({ ...o, scene: sc }, (k, v) => (typeof v === 'string' && v.length < 12 && H.big[v] !== undefined && out.add(v), v));
    return out;
  }
  // стол ведущего приходит от окна стола (до 7 раз в секунду); игрокам — не чаще 20 раз в секунду с самым свежим состоянием
  function tablePush(d) {
    if (!H.server || !d) return;
    H.big = { ...H.big, ...(d.big || {}) };
    if (!d.scene) {
      flushTable();
      return applyTable(d);
    }
    // разведанное и маска: настоящее значение, пропущенное при слиянии, не теряется (в новом — метка «без изменений»)
    const prev = H.tPend && H.tPend.scene;
    if (prev) {
      const sc = { ...d.scene };
      for (const k of SLOTS) if (sc[k] === SAMEM && prev[k] !== undefined && prev[k] !== SAMEM) sc[k] = prev[k];
      d = { ...d, scene: sc };
    }
    H.tPend = d;
    const wait = 50 - (Date.now() - (H.tAt || 0));
    if (wait <= 0) return flushTable();
    if (!H.tTimer) H.tTimer = setTimeout(flushTable, wait);
  }
  function flushTable() {
    clearTimeout(H.tTimer);
    H.tTimer = null;
    const d = H.tPend;
    H.tPend = null;
    if (!d) return;
    H.tAt = Date.now();
    applyTable(d);
  }
  function applyTable(d) {
    const o = forPlayers(d),
      refs = refsOf(o);
    // новому игроку — последнее настоящее разведанное и маска тумана, а не метка «без изменений»
    const sc = o.scene || {};
    H.slot = H.slot || {};
    for (const k of ['explored', 'fogMask']) if (sc[k] !== SAMEM) H.slot[k] = sc[k] || null;
    H.last = o.scene ? { ...o, scene: { ...sc, explored: H.slot.explored || null, fogMask: H.slot.fogMask || null } } : o;
    const P = snap(o.scene ? H.last : o, H.P);
    if (P) {
      H.P = P;
      H.refs = refs;
    }
    const memo = new Map();
    for (const c of H.clients.values()) if (c.ok) sendTable(c, P ? P.o : o, refs, false, P, memo);
  }
  // перед записью персонажа у ведущего: новая версия (по ней игроки узнают, что их правка устарела)
  const same = new Set();
  function beforeSave(c) {
    if (!c || !c.id) return;
    // копия персонажа из сетевой игры: поменялась — помечается «не у ведущего», пока ведущий не подтвердит правку
    if (c.netHost) {
      const cur = readJSON(charPath(c.id));
      if (cur && cur.netDirty) c.netDirty = true;
      else if (!cur || bare(c) !== bare(cur)) c.netDirty = true;
      else delete c.netDirty;
      return;
    }
    const cur = readJSON(charPath(c.id)),
      rev = (cur && Number(cur.rev)) || 0;
    // запись того же самого не меняет версию: иначе правка игрока, уже ушедшая на прежней версии, была бы отклонена
    if (cur && bare(c) === bare(cur)) {
      c.rev = rev;
      same.add(c.id);
    } else {
      // ведущий правил старую версию, а на диске уже новее (принятая правка игрока): она уходит в историю версий
      // и ведущему — предупреждение, чтобы правка игрока не пропала молча
      if (H.server && cur && Number.isFinite(Number(c.rev)) && Number(c.rev) < rev) {
        histAdd(cur, 'Правка игрока до записи ведущего');
        ev('toast', { text: `«${cur.name || 'Персонаж'}»: записана ваша правка поверх правки игрока — прежняя версия в истории листа` });
      }
      c.rev = rev + 1;
    }
  }
  function charFlush() {
    H.cqT = null;
    const ids = H.cq || new Set();
    H.cq = null;
    if (!H.server) return;
    for (const id of ids) {
      const cur = readJSON(charPath(id));
      if (cur) for (const x of H.clients.values()) if (x.ok && x.charId === id) send(x.ws, { t: 'char', c: pub(cur) });
    }
  }
  // персонаж сохранен в этом приложении
  function charSaved(c) {
    if (!c || !c.id) return;
    if (same.delete(c.id)) return;
    // у ведущего: персонаж игрока поменялся — отправить игроку. Первая правка уходит сразу, следующие («+/−» подряд)
    // копятся четверть секунды и уходят одной, последней версией с диска. Прежде и первая ждала четверть секунды:
    // ответ на запрос игрока (передача вещи) приходил раньше листа, и при обрыве связи в эту паузу у игрока
    // оставалась старая версия — его правка без связи потом уступала версии ведущего
    if (H.server && [...H.clients.values()].some(x => x.ok && x.charId === c.id)) {
      H.cq = H.cq || new Set();
      H.cq.add(c.id);
      if (!H.cqT) {
        charFlush();
        H.cqT = setTimeout(charFlush, 250);
      }
    }
    // у игрока: свой персонаж — ведущему; одна правка в пути, следующая ждет; без связи — уйдет после переподключения
    if (C.want && c.id === C.charId && c.netHost === C.http) {
      const copy = { ...c };
      delete copy.netHost;
      if (!C.ws || C.state !== 'в игре' || C.inflight) C.pending = copy;
      else sendChar(copy);
    }
  }
  // недостающая картинка у игрока — с сервера ведущего (и сохраняется)
  async function fetchAsset(kind, name) {
    if (!C.http) return null;
    if (kind === 'file' && (!C.ftok || !dirs().FILEDIR)) return null;
    const url = `${C.http}/${kind}/${name}` + (kind === 'file' ? '?k=' + C.ftok : '');
    return new Promise(res => {
      (url.startsWith('https') ? https : http)
        .get(url, { headers: { 'bypass-tunnel-reminder': '1' }, timeout: 30000 }, r => {
          if (r.statusCode !== 200) {
            r.resume();
            return res(null);
          }
          const bufs = [];
          let got = 0;
          // не больше 40 МБ на файл (вложение — до 64 МБ, как у ведущего)
          const max = (kind === 'file' ? 64 : 40) * 1024 * 1024;
          r.on('data', d => {
            got += d.length;
            if (got > max) return (r.destroy(), res(null));
            bufs.push(d);
          });
          r.on('end', () => {
            const b = Buffer.concat(bufs);
            try {
              fs.writeFileSync(path.join(kind === 'img' ? dirs().IMGDIR : kind === 'file' ? dirs().FILEDIR : dirs().AUDIODIR, name), b);
            } catch (e) {
              /* не сохранилось — отдаем из памяти */
            }
            res(b);
          });
        })
        .on('error', () => res(null));
    });
  }

  ipcMain.handle('net:hostStart', (e, o) => ((H.owner = e.sender), hostStart(o)));
  ipcMain.handle('net:hostStop', () => hostStop(true));
  // незакрытая сессия кампании (для вопроса «Продолжить или начать новую» при запуске игры)
  ipcMain.handle('net:runInfo', (_, campId) => {
    const r = runOpen(String(campId || ''));
    return r ? { t: Number(r.t) || 0, seen: Number(r.seen) || 0 } : null;
  });
  ipcMain.handle('net:status', () => ({ host: hostStatus(), client: clientStatus() }));
  // счетчики для экрана и проверок: у каждого игрока — задержка, КБ/с, сообщений, байт (на проводе и до сжатия), по типам
  ipcMain.handle('net:stats', () => ({
    clients: [...H.clients.values()]
      .filter(c => c.ok)
      .map(c => {
        const st = stOf(c.ws);
        return {
          name: c.name,
          rtt: c.rtt == null ? null : c.rtt,
          kbps: kbpsOf(c.ws),
          out: st.out,
          raw: st.raw,
          inn: st.inn,
          msgs: st.msgs,
          types: { ...st.types },
          buffered: c.ws.bufferedAmount || 0,
          q: qualityOf(c),
          z: !!c.ws._z,
        };
      }),
  }));
  ipcMain.handle('net:statsReset', () => {
    for (const c of H.clients.values()) if (c.ws) c.ws.__st = null;
    return true;
  });
  ipcMain.handle('net:tunnel', (_, kind) => tunnelStart(kind));
  ipcMain.handle('net:tunnelStop', () => (tunnelStop(), hostStatus()));
  ipcMain.handle('net:cfHave', () => !!cfPath());
  ipcMain.handle('net:cfGet', () => cfGet().then(() => true));
  ipcMain.handle('net:kick', (_, id) => {
    const c = H.clients.get(id);
    if (c) {
      // до конца игры: тот же игрок (то же приложение, тот же адрес вне этого компьютера) не подключится снова
      c.kicked = true;
      if (c.key) H.banned.add(c.key);
      if (c.ip && !LOOP.test(c.ip)) H.banned.add('ip:' + c.ip);
      if (c.charId) H.hold.delete(c.charId);
      send(c.ws, { t: 'bye', text: 'Ведущий отключил тебя от игры' });
      c.ws.close();
    }
    return hostStatus();
  });
  // разрешения: name — игрок ('' — общие для всех), p — что поменять; null — вернуть игроку общие
  ipcMain.handle('net:perms', (_, name, p) => {
    if (!H.perms) loadPerms();
    if (!name) Object.assign(H.perms.def, p || {});
    else if (p === null) delete H.perms.by[name];
    else H.perms.by[name] = { ...(H.perms.by[name] || {}), ...(p || {}) };
    writeJSON(permFile(), H.perms);
    sendPerms();
    pushPlayers();
    return hostStatus();
  });
  // для проверок (tools/tests/net1.js): оборвать соединения игроков без прощания — как пропавшая сеть
  ipcMain.handle('net:drop', (_, how) => {
    // 'noack' — оборвать связь сразу после следующей принятой правки, не подтвердив ее
    if (how === 'noack') return (H.noAck = true);
    for (const c of H.clients.values())
      try {
        c.ws.terminate();
      } catch (e) {
        /* уже закрыто */
      }
    return true;
  });
  // партия (состав, общий инвентарь) из приложения ведущего — игрокам
  ipcMain.on('net:party', (_, p) => {
    H.party = p && typeof p === 'object' ? p : null;
    pushParty();
  });
  // ответ ведущего на запрос игрока
  ipcMain.on('net:reply', (_, r) => {
    if (!r) return;
    const res = { ok: !!r.ok, text: String(r.text || '') },
      key = H.running.get(r.rid);
    // ответ на записку партии: код (conflict), новый номер версии и id записки
    if (r.code) res.code = String(r.code);
    if (r.rev != null) res.rev = Number(r.rev) || 0;
    if (r.nid) res.nid = String(r.nid);
    H.running.delete(r.rid);
    H.done.set(r.rid, res);
    // лист, записанный по запросу, уходит раньше ответа: игрок получает «Передано» уже с новой версией персонажа
    if (H.cq && H.cq.size) {
      clearTimeout(H.cqT);
      charFlush();
    }
    if (H.done.size > 300) H.done.delete(H.done.keys().next().value);
    // ответ — тому соединению игрока, которое сейчас живо (после переподключения номер соединения другой)
    const c = [...H.clients.values()].find(x => x.ok && key && x.key === key) || H.clients.get(r.cid);
    if (c) send(c.ws, { t: 'res', id: r.rid, ...res });
  });
  ipcMain.handle('net:connect', (_, o) => clientConnect(o));
  ipcMain.handle('net:req', (_, q) => clientReq(q));
  ipcMain.handle('net:pick', (_, id) => (C.ws ? (id && (C.charId = ''), send(C.ws, { t: 'pick', id: id || '' }), true) : false));
  ipcMain.handle('net:leave', () => clientLeave());
  // игрок: свой персонаж из этого приложения — ведущему (ляжет в кампанию игры и станет моим персонажем)
  ipcMain.handle('net:upload', (_, id) => {
    if (!C.ws) return false;
    const ch = readJSON(charPath(safeId(String(id || ''))));
    if (!ch || (ch.netHost && !ch.netMine)) return false;
    const copy = { ...ch };
    for (const k of ['netHost', 'netDirty', 'netMine', 'netRun']) delete copy[k];
    C.charId = '';
    C.uploaded = ch.id;
    send(C.ws, { t: 'upload', c: copy });
    return true;
  });
  ipcMain.on('net:chat', (_, m) => {
    if (!m || typeof m !== 'object') return;
    // скрытые броски ведущего игрокам не уходят
    // подпись ведущего у игроков — его цветом
    if (H.server) m = { ...m, netColor: H.color };
    if (H.server) logChat(m);
    const hid = SECRET.has(m.vis) ? stub(m) : m;
    // шепот ведущего — только адресату
    if (H.server && m.kind === 'w') {
      const to = String(m.to || '').toLowerCase();
      for (const c of H.clients.values())
        if (c.ok && to && (String(c.name).toLowerCase() === to || String(c.charName || '').toLowerCase() === to))
          send(c.ws, { t: 'chat', m });
    } else if (H.server && hid) for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'chat', m: hid });
    if (C.ws) send(C.ws, { t: 'chat', m });
  });
  ipcMain.on('net:move', (_, m) => C.ws && send(C.ws, { t: 'move', ...m }));
  ipcMain.on(
    'net:zone',
    (_, m) =>
      C.ws && m && typeof m.id === 'string' && send(C.ws, { t: 'zone', id: m.id.slice(0, 40), sid: String(m.sid || '').slice(0, 40) })
  );
  // цели (клавиша T): у игрока — ведущему (он разошлет другим); у ведущего — всем игрокам
  ipcMain.on('net:tgts', (_, m) => {
    const ids = (Array.isArray(m && m.ids) ? m.ids : []).map(x => String(x).slice(0, 40)).slice(0, 20);
    if (C.ws) send(C.ws, { t: 'tgts', ids });
    if (H.server)
      for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'tgts', m: { name: H.name, color: H.color, ids, gm: true } });
  });
  // метка на карте: у игрока — ведущему; у ведущего — всем игрокам (своим цветом)
  ipcMain.on('net:mark', (_, m) => {
    if (!m || !Number.isFinite(+m.x) || !Number.isFinite(+m.y)) return;
    if (C.ws) send(C.ws, { t: 'mark', x: +m.x, y: +m.y, sid: String(m.sid || '').slice(0, 40), pull: !!m.pull });
    if (H.server) {
      const mk = { x: +m.x, y: +m.y, sid: String(m.sid || '').slice(0, 40), name: H.name, color: H.color, t: Date.now(), gm: true };
      for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'mark', m: mk });
    }
  });
  // ведущий: лор и хроника кампании для игроков (собирает окно ведущего, app/net-lore.js); то же самое повторно не рассылается
  // ведущий: записки партии кампании (app/party-notes.js forNet); каждому игроку — его часть, только если она поменялась
  ipcMain.on('net:notes', (_, L) => {
    H.notes = (Array.isArray(L) ? L : [])
      .filter(n => n && typeof n === 'object' && typeof n.id === 'string' && n.own && typeof n.own === 'object')
      .slice(0, 3000);
    pushNotes();
  });
  ipcMain.on('net:lore', (_, b) => {
    if (!H.server || !b || typeof b !== 'object') return;
    const j = JSON.stringify(b);
    if (j === H.loreJ || j.length > 32 * 1024 * 1024) return;
    H.loreJ = j;
    H.lore = b;
    for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'lore', d: b, gm: H.name });
  });
  // ведущий поменял, кто из игроков видит и может взять персонажа: у каждого игрока — свой список
  ipcMain.on('net:access', () => refreshChars());
  function refreshChars() {
    if (!H.server) return;
    for (const c of H.clients.values()) {
      if (!c.ok) continue;
      if (c.charId && !charsFor(c).some(x => x.id === c.charId)) {
        c.charId = c.charName = '';
        send(c.ws, { t: 'unpick', text: 'Ведущий забрал персонажа' });
      }
      send(c.ws, { t: 'chars', chars: charsFor(c) });
    }
    pushPlayers();
  }
  // саундпад ведущего: встроенный звук (по имени) или свой эффект (файл звука) — всем игрокам
  ipcMain.on('net:sfx', (_, m) => {
    if (!H.server || !m || typeof m !== 'object') return;
    const b = /^[a-z0-9-]+\.(mp3|wav)$/.test(String(m.b || '')) ? m.b : '',
      a = AUD_RE.test(String(m.a || '')) ? m.a : '';
    if (!b && !a) return;
    const vol = Math.max(0, Math.min(1, Number.isFinite(Number(m.vol)) ? Number(m.vol) : 1));
    for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'sfx', b, a, vol });
  });
  // модификатор ведущего в корзины игроков (как /sendmb в GURPS Game Aid): «Темно» −3 всем
  ipcMain.on('net:mod', (_, m) => {
    if (!H.server || !m || typeof m !== 'object') return;
    const v = Math.max(-20, Math.min(20, Math.round(Number(m.v) || 0)));
    if (!v) return;
    const name = String(m.name || 'Модификатор ведущего').slice(0, 60);
    for (const c of H.clients.values()) if (c.ok) send(c.ws, { t: 'mod', name, v });
  });
  // музыка и обстановка ведущего: что играет сейчас (имена файлов звука и громкость) — всем игрокам и новым при входе
  ipcMain.on('net:music', (_, m) => {
    if (!H.server || !m || typeof m !== 'object') return;
    const vol = v => Math.max(0, Math.min(1, Number(v) || 0));
    const env = (Array.isArray(m.env) ? m.env : [])
      .filter(x => x && AUD_RE.test(String(x.a || '')))
      .slice(0, 16)
      .map(x => ({ a: x.a, vol: vol(x.vol) }));
    const mu =
      m.mus && AUD_RE.test(String(m.mus.a || ''))
        ? { a: m.mus.a, vol: vol(m.mus.vol), loop: !!m.mus.loop, t: Math.max(0, Number(m.mus.t) || 0) }
        : null;
    H.music = { env, mus: mu, at: Date.now() };
    const msg = musicNow();
    for (const c of H.clients.values()) if (c.ok) send(c.ws, msg);
  });
  // стол игрока: последний присланный стол ведущего (с картинками), правки и конец хода
  ipcMain.handle('net:tableLast', () => (C.want && C.last ? { ...C.last, big: C.big } : null));
  ipcMain.on('net:patch', (_, m) => C.ws && m && typeof m === 'object' && send(C.ws, { ...m, t: 'patch' }));
  ipcMain.on('net:turn', (_, m) => C.ws && m && typeof m === 'object' && send(C.ws, { t: 'turn', tokenId: m.tokenId }));
  // игрок меняет ник или цвет в игре
  ipcMain.handle('net:me', (_, o = {}) => {
    if (!C.ws) return false;
    send(C.ws, { t: 'me', name: String(o.name || '').slice(0, 40), color: colorOk(o.color) });
    return true;
  });

  return {
    tablePush,
    beforeSave,
    charSaved,
    fetchAsset,
    playerWinReady,
    clientOn: () => !!C.want,
    stop: () => (hostStop(), clientLeave(true)),
  };
};
