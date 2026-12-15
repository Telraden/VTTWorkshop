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
const { WebSocketServer } = require('ws');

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
// cloudflared закреплен на одном выпуске: ссылка на него и SHA-256 файла — со страницы выпуска cloudflare/cloudflared на GitHub
// (выпуск 2026.12.0 от 03.12.2026, файл cloudflared-windows-amd64.exe, 55 584 112 байт). Новый выпуск — обновить все три
const CF_VER = '2026.12.0';
const CF_URL = 'https://github.com/cloudflare/cloudflared/releases/download/' + CF_VER + '/cloudflared-windows-amd64.exe';
const CF_SHA256 = 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba';

const { stOf, kbpsOf, textOf, sendRaw, noExtImgNet, CHAR_MSG, cpOut, cpIn, cpFull } = require('./net-wire');
const { makeTunnel } = require('./net-tunnel');
const { makeClient } = require('./net-client');
const { makeTable } = require('./net-table');

module.exports = function initNet(ctx) {
  const { ipcMain, BrowserWindow, dirs, readJSON, writeJSON, safeId, bump, getPlayerWin } = ctx;
  // ---------- общее ----------
  const ev = (type, x = {}) => {
    for (const w of BrowserWindow.getAllWindows())
      // тип события — последним: поле type из сообщения игрока его не подменит
      if (!w.isDestroyed() && w !== getPlayerWin()) w.webContents.send('net:ev', { ...x, type });
  };
  // одно окно ведущего: где открыт стол (ходы и правки игроков ложатся в стол в памяти, а не на диск мимо него:
  // иначе стол в другом окне потом записал бы сцену поверх ходов игроков), иначе то, что запустило игру,
  // если закрыто — первое открытое
  const evOne = (type, x = {}) => {
    let w = H.tableWin && !H.tableWin.isDestroyed() ? H.tableWin : H.owner && !H.owner.isDestroyed() ? H.owner : null;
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
        by: c.netBy || '',
        look: lookOf(c),
        pic: String(c.portrait || '').length < 400 * 1024 ? c.portrait || '' : '',
        ...(c.pet && c.pet.owner ? { petOf: String(c.pet.owner) } : {}),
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
  // спутники хозяина (pets.js) — внутри сообщения о нем (_pets): у игрока они ложатся своими файлами
  const pub = c => {
    if (!c) return c;
    let x = c;
    if (c.netByKey) {
      const { netByKey: _k, ...y } = c;
      x = y;
    }
    return withPets(x);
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
    // аудит 5, п. 5: принесенный игроком персонаж (с ключом приложения) по нику хозяина не берется — ник мог занять
    // другой, пока хозяина нет; другим игрокам, которых ведущий вписал по нику, доступ остается
    const own = [x.by, ...((A && A.self) || [])].map(w =>
      String(w || '')
        .trim()
        .toLowerCase()
    );
    if (x.byKey && own.includes(n)) return false;
    return (A.who || []).some(w => String(w).trim().toLowerCase() === n);
  };
  // свои и общие — целиком; закрепленные за другими — только портрет и внешность (взять нельзя); скрытые — не видны
  const charsFor = c =>
    listChars(H.campId, H.campName)
      // спутник берется вместе с хозяином, отдельно его не выбрать
      .filter(x => !x.petOf && (!x.acc || x.acc.mode !== 'hidden'))
      .map(({ acc, byKey, by, look, pic, ...x }) =>
        accOk({ acc, byKey, by }, c.name, c.key)
          ? { ...x, taken: takenBy(x.id, c.id, c.key), own: !!(acc && acc.mode === 'owners') }
          : { id: x.id, name: x.name, system: x.system, limited: true, look, pic }
      );

  // сравнение персонажей без служебных полей (версия, время записи, пометка адреса ведущего)
  const bare = x => {
    const y = { ...(x || {}) };
    // спутники сверяются каждый со своим файлом (petsIn)
    delete y._pets;
    delete y.rev;
    delete y.updated;
    delete y.netHost;
    delete y.netDirty;
    delete y.netRun;
    return JSON.stringify(y);
  };
  // ---------- спутники (pets.js): отдельные листы, по сети идут вместе с хозяином ----------
  // листы спутников с диска: по petIds хозяина, только его (pet.owner), не больше 20; служебные поля сети — долой
  const NETK = ['netHost', 'netDirty', 'netMine', 'netRun', 'netByKey', '_pets'];
  function petsOut(c) {
    if (!c || !Array.isArray(c.petIds) || !c.petIds.length) return null;
    const out = [];
    for (const id of c.petIds.slice(0, 20)) {
      const p = readJSON(charPath(id));
      if (!p || !p.pet || p.pet.owner !== c.id) continue;
      const x = { ...p };
      for (const k of NETK) delete x[k];
      out.push(x);
    }
    return out.length ? out : null;
  }
  function withPets(c) {
    const P = petsOut(c);
    return P ? { ...c, _pets: P } : c;
  }
  // спутники от игрока (у ведущего): только спутники его персонажа из списка own.petIds; чужой лист с тем же номером
  // не трогается; кампания — хозяина. Ответ — сколько листов записано
  function petsIn(own, list) {
    const ids = Array.isArray(own.petIds) ? own.petIds : [];
    let n = 0;
    for (const p of (Array.isArray(list) ? list : []).slice(0, 20)) {
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.pet || p.pet.owner !== own.id || !p.data) continue;
      if (safeId(p.id) !== p.id || !ids.includes(p.id)) continue;
      const ex = readJSON(charPath(p.id));
      if (ex && (!ex.pet || ex.pet.owner !== own.id)) continue;
      const x = { ...p, system: own.system };
      for (const k of NETK) delete x[k];
      for (const k of ['campId', 'campaign']) {
        if (own[k] !== undefined) x[k] = own[k];
        else delete x[k];
      }
      if (ex && bare(x) === bare(ex)) continue;
      x.updated = new Date().toISOString();
      writeJSON(charPath(p.id), x);
      n++;
    }
    return n;
  }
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
        // запись бестиария игрока: группа, вид, уязвимости (app/party-notes.js bstClean)
        ...(n.nk === 'bst' && n.bst && typeof n.bst === 'object' ? { bst: n.bst } : {}),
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
  // аудит 5, п. 4 и 20: без учета регистра и «е/ё», не как имя ведущего и не «ведущий» (иначе шепот ушел бы двоим,
  // а в чате пропала бы пометка «игрок»)
  const nKey = s =>
    String(s || '')
      .trim()
      .toLowerCase()
      .replace(/ё/g, 'е');
  const RESERVED = new Set(['ведущий', '@gm']);
  const freeName = (base, self) => {
    let nm = base;
    const busy = x =>
      RESERVED.has(nKey(x)) || nKey(x) === nKey(H.name) || [...H.clients.values()].some(o => o !== self && nKey(o.name) === nKey(x));
    for (let k = 2; busy(nm); k++) nm = `${base} (${k})`;
    return nm;
  };
  // адресаты шепота: сначала по нику (ники не повторяются), только если такого ника нет — по имени персонажа
  const whisperTo = (to, self) => {
    const L = [...H.clients.values()].filter(o => o !== self && o.ok);
    const t = nKey(to);
    if (!t) return [];
    const byNick = L.filter(o => nKey(o.name) === t);
    return byNick.length ? byNick : L.filter(o => nKey(o.charName) === t);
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
  const fails = new Map(),
    failAll = { n: 0, t: 0, until: 0 };
  // соединения без входа с одного адреса (аудит 5, п. 22): не больше 16 сразу
  const pend = new Map();
  function onConn(ws, req) {
    const c = { id: crypto.randomBytes(6).toString('hex'), ws, ok: false, name: '', charId: '', ip: ipOf(req), alive: true };
    const pn = (pend.get(c.ip) || 0) + 1;
    if (pn > 16) return ws.terminate();
    pend.set(c.ip, pn);
    let pendOn = true;
    const unpend = () => {
      if (!pendOn) return;
      pendOn = false;
      const v = (pend.get(c.ip) || 1) - 1;
      if (v > 0) pend.set(c.ip, v);
      else pend.delete(c.ip);
    };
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
      // до входа — только короткое текстовое приветствие: двоичный (сжатый) кадр не распаковывается, длинный не
      // разбирается (аудит 5, п. 22: размер — до JSON.parse)
      if (!c.ok && (isBin || (raw0 && raw0.length > 4096))) return ws.close();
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
        if (CHAR_MSG.includes(m.t) && m.c) noExtImgNet(m.c);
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
        // общий предел (аудит 5, п. 23): адрес можно менять (IPv6, туннель без настоящего адреса), поэтому после 30
        // неверных паролей за минуту от всех вместе пароль минуту не проверяется
        if (failAll.until > now) return no('Слишком много неверных паролей: подожди минуту');
        // пароль сравнивается постоянным по времени способом
        const a = Buffer.from(String(m.pw || '')),
          b = Buffer.from(H.pw || '');
        if (H.pw && (a.length !== b.length || !crypto.timingSafeEqual(a, b))) {
          const k = ((fl && fl.n) || 0) + 1;
          // много адресов: уходят самые старые записи, а не все сразу (иначе сброс открывал бы подбор заново)
          if (fails.size > 5000) for (const key of [...fails.keys()].slice(0, 1000)) fails.delete(key);
          fails.set(c.ip, k >= 5 ? { n: 0, until: now + 60000 } : { n: k, until: 0 });
          if (now - failAll.t > 60000) ((failAll.t = now), (failAll.n = 0));
          if (++failAll.n >= 30) ((failAll.until = now + 60000), (failAll.n = 0), (failAll.t = now));
          return no('Неверный пароль');
        }
        fails.delete(c.ip);
        // отключенный ведущим не возвращается в эту игру
        if (H.banned.has(String(m.key || '')) || (c.ip && !LOOP.test(c.ip) && H.banned.has('ip:' + c.ip)))
          return no('Ведущий отключил тебя от этой игры');
        c.ok = true;
        clearTimeout(wait);
        unpend();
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
        // не больше 20 персонажей за 10 минут с одного соединения (аудит 5, п. 22: по 32 МБ заполнили бы диск ведущего)
        c.upL = (c.upL || []).filter(t => now - t < 600000);
        if (c.upL.length >= 20) return no('Слишком много персонажей подряд: подожди несколько минут');
        c.upL.push(now);
        if (!src || typeof src !== 'object' || !src.system || !src.data || typeof src.data !== 'object') return no('Это не персонаж');
        // с картинками персонажа внутри (первая отправка за соединение, net-client.js imgsOut) — как у правки персонажа
        if (String(raw).length > 32 * 1024 * 1024) return no('Персонаж слишком большой (больше 32 МБ)');
        let id = safeId(String(src.id || ''));
        const ex = id ? readJSON(charPath(id)) : null;
        const ownsEx =
          ex &&
          // свой по постоянному ключу приложения; по нику — только если ключа у персонажа нет (ник отсутствующего игрока можно занять)
          ((ex.netByKey ? c.key && ex.netByKey === c.key : ex.netBy === c.name) ||
            (ex.netAccess &&
              ex.netAccess.mode === 'owners' &&
              accOk({ acc: ex.netAccess, byKey: ex.netByKey, by: ex.netBy }, c.name, c.key)));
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
          netAccess: {
            mode: 'owners',
            who: [...new Set([...((prev && prev.netAccess && prev.netAccess.who) || []), c.name])],
            // ники самого хозяина (их вписала программа, а не ведущий): по ним без ключа персонажа не взять
            self: [...new Set([...((prev && prev.netAccess && prev.netAccess.self) || []), c.name])],
          },
          rev: ((prev && Number(prev.rev)) || 0) + 1,
        };
        for (const k of ['netHost', 'netDirty', 'netKey', 'netMine', 'netRun', '_pets']) delete ch[k];
        writeJSON(charPath(id), ch);
        // спутники принесенного персонажа — своими листами (только если номер хозяина не сменился)
        if (id === src.id) petsIn(ch, src._pets);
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
        const petsGot = ch._pets;
        delete ch._pets;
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
        // ссылки, которые ведущий еще не скачал, — из его листа, а не от игрока (аудит 5, п. 1)
        const ext = [...new Set([...(Array.isArray(cur.extImg) ? cur.extImg : []), ...(ch.extImg || [])])].filter(
          u => typeof u === 'string'
        );
        if (ext.length) {
          const at = {};
          for (const u of ext) {
            const v = (ch.extAt && Object.hasOwn(ch.extAt, u) && ch.extAt[u]) || (cur.extAt && Object.hasOwn(cur.extAt, u) && cur.extAt[u]);
            if (typeof v === 'string') at[u] = v;
          }
          ((ch.extImg = ext), (ch.extAt = at));
        } else (delete ch.extImg, delete ch.extAt);
        // спутники игрока — своими листами; правка без изменений (повторная запись того же) — версия не растет
        const petsN = petsIn({ ...ch, campId: cur.campId, campaign: cur.campaign }, petsGot);
        if (petsN) ev('char', { id: ch.id, from: c.name, pets: petsN });
        if (bare(ch) === bare(cur) && !petsN) return send(ws, { t: 'ack', id: ch.id, rev });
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
          for (const o of whisperTo(msg.to, c)) send(o.ws, { t: 'chat', m: msg });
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
          // запись бестиария игрока: поля проверяет окно ведущего (party-notes.js bstClean)
          if (m.bst && typeof m.bst === 'object') q.bst = { kind: m.bst.kind, grp: m.bst.grp, vuln: m.bst.vuln };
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
        // вещи на карте — только с разрешением «Брать вещи» и своим персонажем; поставить токен — только своим (аудит 5, п. 10)
        if (/^(take|stash):/.test(m.id) && (!permsOf(c).loot || !c.charId)) return;
        if (/^p?place:/.test(m.id) && !c.charId) return;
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
      unpend();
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
    pend.clear();
    Object.assign(failAll, { n: 0, t: 0, until: 0 });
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
        // стол, открытый до запуска игры, ничего не присылал (без сервера рассылка молчит): пусть пришлет себя целиком —
        // иначе первые игроки получали пустой стол, пока ведущий что-нибудь не тронет
        for (const w of BrowserWindow.getAllWindows())
          if (!w.isDestroyed() && w !== getPlayerWin()) w.webContents.send('app:key', 'playerNew');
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
  // Туннели для игры без белого IP: cloudflared (скачивание по кнопке), localtunnel, ngrok; повтор при обрыве — в net-tunnel.js
  const $Tunnel = {
    get CF_URL() {
      return CF_URL;
    },
    get CF_SHA256() {
      return CF_SHA256;
    },
    get H() {
      return H;
    },
    get dirs() {
      return dirs;
    },
    get ev() {
      return ev;
    },
    get hostStatus() {
      return hostStatus;
    },
    get readJSON() {
      return readJSON;
    },
    get writeJSON() {
      return writeJSON;
    },
  };
  const { cfPath, cfGet, tunnelStop, tunnelStart } = makeTunnel($Tunnel);

  // Игрок: подключение к ведущему, переподключение, свой персонаж с версиями (rev, inflight, pending), разбор сообщений ведущего — в net-client.js
  const $Client = {
    get AUD_RE() {
      return AUD_RE;
    },
    get BrowserWindow() {
      return BrowserWindow;
    },
    get VER() {
      return VER;
    },
    get bare() {
      return bare;
    },
    get bump() {
      return bump;
    },
    get charPath() {
      return charPath;
    },
    get colorOk() {
      return colorOk;
    },
    get dirs() {
      return dirs;
    },
    get ev() {
      return ev;
    },
    get fetchAsset() {
      return fetchAsset;
    },
    get getPlayerWin() {
      return getPlayerWin;
    },
    get histAdd() {
      return histAdd;
    },
    get readJSON() {
      return readJSON;
    },
    get send() {
      return send;
    },
    get writeJSON() {
      return writeJSON;
    },
    get withPets() {
      return withPets;
    },
  };
  const { C, clientStatus, clientReq, sendChar, clientConnect, clientLeave, playerWinReady, prepOut } = makeClient($Client);

  // ---------- связь с остальным приложением ----------
  // стол ведущего (то же, что уходит окну игроков): запомнить и разослать
  // стол для игроков по сети: без скрытых токенов, заметок «только ведущему», заготовленных встреч, тайных дверей
  // (для игроков это стены) и листов персонажей под скрытыми токенами. Окно игроков у ведущего получает полный стол
  // (оно на его экране), по сети уходит только это
  // поля зоны-ловушки, которые игроку не нужны: текст, урон, куда переносит, таблица, звук, сцена
  const TRAP_KEYS = ['tmsg', 'thurt', 'tdc', 'tsave', 'tscn', 'tto', 'ttab', 'tsnd', 'tsec', 'tshow', 'tdelay', 'tlast'];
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
      const secret = new Map(),
        gone = new Set((s.tokens || []).filter(t => t && (t.hidden || t.layer === 'gm' || t.gm)).map(t => t.id));
      s.tokens = (s.tokens || [])
        .filter(t => t && !t.hidden && t.layer !== 'gm' && !t.gm)
        .map(t => {
          if (t.side === 'secret' || t.anon) {
            if (t.charId) secret.set(t.charId, '?');
            t = { ...t, name: '?' };
          }
          return Array.isArray(t.auras) ? { ...t, auras: t.auras.filter(a => a && a.who !== 'gm') } : t;
        });
      // зоны-ловушки: игроку — только что зона срабатывает (щелчок, вход), без того, что она сделает (аудит 5, п. 10)
      if (Array.isArray(s.drawings))
        s.drawings = s.drawings
          .filter(d => d && !d.gm && d.layer !== 'gm')
          .map(d => {
            if (!d.trig) return d;
            const z = { ...d };
            for (const k of TRAP_KEYS) delete z[k];
            return z;
          });
      // бой: скрытые токены не видны ни в порядке ходов, ни как текущий ход
      if (s.combat && typeof s.combat === 'object' && gone.size) {
        const C = { ...s.combat };
        if (Array.isArray(C.list)) C.list = C.list.filter(x => !(x && gone.has(x.tid)));
        if (gone.has(C.active)) C.active = '';
        s.combat = C;
      }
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
  // Аудит 5, п. 2 (решение автора 14.12.2026: «по дефолту всем игрокам виден только арт врага»): стол каждому игроку
  // своей копией. Свой токен и свой персонаж — целиком. Токены других игроков (персонаж взят кем-то из игроков, отметка
  // «Персонаж игрока» или токен партии) — без листа: картинка, полоски, зрение и свет готовыми числами (pub от окна стола,
  // app/table-pub.js). Остальные токены — только то, что нужно нарисовать; здоровье — только если ведущий сам его открыл:
  // «Здоровье противников» (словами, делениями, полосками) и «Босс» — долей без чисел, «Числа видят все» — числами
  const FOE_KEEP = [
    'id',
    'x',
    'y',
    'size',
    'w',
    'h',
    'name',
    'anon',
    'img',
    'face',
    'elev',
    'layer',
    'side',
    'color',
    'ground',
    'prop',
    'nop',
    'tunnel',
    'pv',
    'auras',
    'light',
    'cont',
    'loot',
    'items',
    'free',
    'locked',
    'zstay',
    'att',
    'attXY',
    'boss',
    'barNums',
    'barOff',
    'sm',
    'fcov',
    'fcovdr',
  ];
  // доля здоровья шагом 1/20 без чисел: те же слова и деления, что у настоящей (границы ¼, ½, ¾ и «цел» не сдвигаются)
  const HPQ = 20;
  const hpQ = (v, max) => {
    const k = (Number(v) || 0) / (Number(max) || 1);
    return { v: k <= 0 ? 0 : k >= 1 ? HPQ : Math.min(HPQ - 1, Math.max(1, Math.ceil(k * HPQ))), max: HPQ };
  };
  const pubOk = P => (P && typeof P === 'object' ? P : null);
  const barsOk = b => (Array.isArray(b) ? b.filter(x => x && typeof x === 'object').slice(0, 6) : null);
  function foeTok(t, sc, P) {
    const o = { _pv: 1 };
    for (const k of FOE_KEEP) if (t[k] !== undefined) o[k] = t[k];
    // подпись маневра — по настройке сцены «Маневр видят» (как и раньше)
    if (sc.manVis !== 'gm') for (const k of ['man', 'reload']) if (t[k] !== undefined) o[k] = t[k];
    if (P) {
      if (!o.img && P.img && typeof P.img === 'string') o.img = P.img;
      if (P.light && typeof P.light === 'object') o.light = P.light;
    }
    const bars = P ? barsOk(P.bars) : null,
      hp = bars ? bars[0] : t.hp;
    if (t.barNums === 'all') {
      // ведущий открыл числа всем
      if (bars) o.pbars = bars;
      else for (const k of ['hp', 'b2', 'b3']) if (t[k] !== undefined) o[k] = t[k];
      return o;
    }
    const m = sc.hpWords || '',
      on = !!(sc.combat && sc.combat.on),
      show = !!t.boss || m === 'on' || m === 'seg' || m === 'bars' || ((m === 'combat' || m === 'segc') && on);
    if (show && hp && Number(hp.max) > 0) o.hp = hpQ(hp.v, hp.max);
    return o;
  }
  function partyTok(t, P) {
    const o = { ...t, _pv: 1 };
    if (P) {
      if (!o.img && P.img && typeof P.img === 'string') o.img = P.img;
      if (P.vision && typeof P.vision === 'object') o.vision = P.vision;
      if (P.light && typeof P.light === 'object') o.light = P.light;
      const b = barsOk(P.bars);
      if (b) o.pbars = b;
    }
    return o;
  }
  // me: { charId — свой персонаж, party — разрешение «Токен партии», pcs — персонажи, взятые игроками }
  function playerView(o, me) {
    const x = { ...o };
    delete x.pub;
    const sc = o && o.scene;
    if (!sc || typeof sc !== 'object' || !Array.isArray(sc.tokens)) {
      if (x.chars) x.chars = {};
      return x;
    }
    const pub = o.pub && typeof o.pub === 'object' ? o.pub : {},
      // свой персонаж или его спутник (у листа спутника на столе pet.owner — хозяин, pets.js)
      myPet = id => !!me.charId && !!(o.chars && o.chars[id] && o.chars[id].pet && o.chars[id].pet.owner === me.charId),
      mine = t => (t.charId && (t.charId === me.charId || myPet(t.charId))) || (t.party && me.party),
      party = t => t.pc || t.party || (t.charId && me.pcs.has(t.charId));
    const ours = new Set();
    const tokens = sc.tokens.map(t => {
      if (!t || typeof t !== 'object') return t;
      if (mine(t)) return (ours.add(t.id), t);
      const P = pubOk(pub[t.id]);
      if (!party(t)) return foeTok(t, sc, P);
      ours.add(t.id);
      return partyTok(t, P);
    });
    const s = { ...sc, tokens };
    // журнал атак: только записи по своим и партии, без снимков для отмены (в них лист цели)
    if (Array.isArray(sc.atkLog)) {
      s.atkLog = sc.atkLog
        .filter(r => r && ours.has(r.tok))
        .map(r => {
          const { before: _b, hpBefore: _h, condsBefore: _c, f: _f, ...y } = r;
          return y;
        });
    }
    x.scene = s;
    x.chars = {};
    if (me.charId && o.chars && o.chars[me.charId] && tokens.some(t => t && t.charId === me.charId))
      x.chars[me.charId] = o.chars[me.charId];
    for (const t of tokens) if (t && t.charId && myPet(t.charId)) x.chars[t.charId] = o.chars[t.charId];
    return x;
  }
  // кто этот игрок для своей копии стола
  const pcsNow = () => new Set([...H.clients.values()].filter(c => c.ok && c.charId).map(c => c.charId));
  const whoOf = (c, pcs) => ({ charId: c.charId || '', party: !!permsOf(c).party, pcs: pcs || pcsNow() });
  // Стол игрокам: снимок сцены, разница с тем, что уже у игрока, очередь и крупные части кусками, отстающие игроки — в net-table.js
  const $Table = {
    get playerView() {
      return playerView;
    },
    get pcsNow() {
      return pcsNow;
    },
    get whoOf() {
      return whoOf;
    },
    get H() {
      return H;
    },
    get forPlayers() {
      return forPlayers;
    },
    get send() {
      return send;
    },
    get sendS() {
      return sendS;
    },
  };
  const { fullTable, lagFlush, tablePush } = makeTable($Table);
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
    // спутник (pets.js) идет по сети вместе с хозяином: его правка — это правка хозяина
    if (c.pet && c.pet.owner && c.pet.owner !== c.id) {
      same.delete(c.id);
      const o = readJSON(charPath(c.pet.owner));
      return o ? charSaved(o) : undefined;
    }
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
  // окно ведущего открыло стол: ему — ходы и правки игроков (evOne)
  ipcMain.handle('net:tableHere', e => ((H.tableWin = e.sender), true));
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
  ipcMain.handle('net:upload', async (_, id) => {
    if (!C.ws) return false;
    const ch = readJSON(charPath(safeId(String(id || ''))));
    if (!ch || (ch.netHost && !ch.netMine)) return false;
    const copy = { ...ch };
    for (const k of ['netHost', 'netDirty', 'netMine', 'netRun']) delete copy[k];
    C.charId = '';
    C.uploaded = ch.id;
    const ws = C.ws;
    send(ws, { t: 'upload', c: await prepOut(copy) });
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
      for (const c of whisperTo(m.to, null)) send(c.ws, { t: 'chat', m });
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
