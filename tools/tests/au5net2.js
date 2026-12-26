// au5net2: сервер ведущего против измененного клиента игрока (аудит 5, п. 4, 5, 10, 20). Без Electron и без сервера 8765:
// сетевой модуль главного процесса (net-main.js) запускается в node с подставным окружением, игроки — простые
// WebSocket-клиенты, которые шлют что хотят. Запуск: node tools/tests/au5net2.js
// AU5_ROOT — другая папка с net-*.js (проверка, что на прежнем коде случаи падают).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.env.AU5_ROOT || path.join(__dirname, '..', '..');
const WS = require(path.join(__dirname, '..', '..', 'node_modules', 'ws'));
const PORT = 30985;
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (f, ms = 4000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (f()) return true;
    await sleep(50);
  }
  return false;
};
// подставное окружение главного процесса
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'au5n2-'));
const D = {};
for (const k of ['DATA', 'CHARS', 'IMGDIR', 'AUDIODIR', 'HIST', 'FILEDIR']) fs.mkdirSync((D[k] = path.join(base, k)));
const readJSON = (p, d = null) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return d;
  }
};
const writeJSON = (p, o) => fs.writeFileSync(p, JSON.stringify(o));
const safeId = id => {
  const raw = String(id ?? '');
  if (!raw) return '_empty';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'id-' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12);
};
const H = { handle: {}, on: {} },
  gmEv = [];
const win = {
  isDestroyed: () => false,
  webContents: { send: (ch, e) => ch === 'net:ev' && gmEv.push(e) },
  send: (ch, e) => ch === 'net:ev' && gmEv.push(e),
};
const ipcMain = { handle: (k, f) => (H.handle[k] = f), on: (k, f) => (H.on[k] = f) };
require('./net-rig.js'); // подмена require('electron') в node
const NET = require(path.join(ROOT, 'net-main.js'))({
  ipcMain,
  BrowserWindow: { getAllWindows: () => [win] },
  dirs: () => D,
  readJSON,
  writeJSON,
  safeId,
  bump: () => 0,
  openPlayerWindow: () => 0,
  getPlayerWin: () => null,
});
const VER = 2;
// игрок: соединение, приветствие, полученные сообщения
async function player(name, key, o = {}) {
  const ws = new WS('ws://127.0.0.1:' + PORT + '/vtt', o.ip ? { headers: { 'x-forwarded-for': o.ip } } : {});
  const got = [];
  ws.on('message', b => {
    try {
      got.push(JSON.parse(String(b)));
    } catch (e) {
      /* двоичное — не нужно */
    }
  });
  await new Promise((r, j) => (ws.on('open', r), ws.on('error', j)));
  ws.send(JSON.stringify({ t: 'hello', v: VER, pw: o.pw || '', name, key }));
  await wait(() => got.some(m => m.t === 'welcome' || m.t === 'err'));
  const w = got.find(m => m.t === 'welcome') || {};
  return {
    ws,
    got,
    name: w.name,
    err: (got.find(m => m.t === 'err') || {}).text || '',
    send: m => ws.send(JSON.stringify(m)),
    close: () => ws.close(),
  };
}
(async () => {
  const E = { sender: win };
  await H.handle['net:hostStart'](E, { port: PORT, pw: '', name: 'Мастер' });
  const all = [];
  try {
    // п. 4 и 20: ники без учета регистра и не «ведущий»
    const vika = await player('Вика', 'k-vika');
    const vika2 = await player('вика', 'k-x1');
    const gmNick = await player('ведущий', 'k-x2');
    const gmNick2 = await player('мастер', 'k-x3');
    all.push(vika, vika2, gmNick, gmNick2);
    ok('ник «вика» при «Вика» получает номер', vika2.name && vika2.name !== 'вика' && vika2.name.toLowerCase() !== 'вика', vika2.name);
    ok('ник «ведущий» не дается игроку', gmNick.name && gmNick.name.toLowerCase() !== 'ведущий', gmNick.name);
    ok('ник как имя ведущего в другом регистре не дается', gmNick2.name && gmNick2.name.toLowerCase() !== 'мастер', gmNick2.name);
    // персонаж, названный как ник другого игрока, — шепот по нику ему не уходит
    const evil = await player('Злой', 'k-evil');
    all.push(evil);
    evil.send({ t: 'upload', c: { id: 'evil-c', name: 'Вика', system: 'gurps4', data: { total: 1 }, fields: {} } });
    await wait(() => evil.got.some(m => m.t === 'char'));
    const nW = p => p.got.filter(m => m.t === 'chat' && m.m && m.m.text === 'тайна').length;
    H.on['net:chat']({}, { id: 'w1', t: Date.now(), kind: 'w', to: 'Вика', who: 'Мастер', text: 'тайна' });
    await sleep(400);
    ok('шепот ведущего «Вика» дошел до Вики', nW(vika) === 1, String(nW(vika)));
    ok('шепот не ушел игроку с ником в другом регистре', nW(vika2) === 0, String(nW(vika2)));
    ok('шепот не ушел игроку с персонажем «Вика»', nW(evil) === 0, String(nW(evil)));
    // п. 5: принесенный персонаж по нику хозяина без ключа не берется
    vika.send({ t: 'upload', c: { id: 'hero', name: 'Герой', system: 'gurps4', data: { total: 1 }, fields: {} } });
    await wait(() => vika.got.some(m => m.t === 'char' && m.c && m.c.name === 'Герой'));
    const heroId = (vika.got.find(m => m.t === 'char' && m.c && m.c.name === 'Герой') || { c: {} }).c.id;
    vika.send({ t: 'pick', id: '' });
    await sleep(200);
    vika.close();
    await sleep(400);
    const thief = await player('Вика', 'k-thief');
    all.push(thief);
    ok('ник отсутствующего хозяина свободен (как и раньше)', thief.name === 'Вика', thief.name);
    thief.send({ t: 'pick', id: heroId });
    await wait(() => thief.got.some(m => (m.t === 'char' && m.c && m.c.id === heroId) || (m.t === 'err' && m.pick === heroId)));
    ok(
      'чужой персонаж по нику хозяина не выдан',
      !thief.got.some(m => m.t === 'char' && m.c && m.c.id === heroId),
      JSON.stringify(thief.got.filter(m => m.t === 'err'))
    );
    // хозяин со своим ключом под другим ником персонажа берет
    const owner = await player('Виктория', 'k-vika');
    all.push(owner);
    owner.send({ t: 'pick', id: heroId });
    ok(
      'хозяин по ключу приложения берет своего персонажа',
      await wait(() => owner.got.some(m => m.t === 'char' && m.c && m.c.id === heroId))
    );
    // п. 10: вещи на карте — только с разрешением и персонажем; поставить токен — только с персонажем
    await H.handle['net:perms']({}, 'c:evil-c', { loot: false });
    const zones = () => gmEv.filter(e => e.type === 'zone').map(e => e.id);
    evil.send({ t: 'zone', id: 'take:box:0' });
    await sleep(700);
    evil.send({ t: 'zone', id: 'stash:gr:box' });
    await sleep(700);
    ok(
      'без разрешения «Брать вещи» просьба взять или убрать вещь до ведущего не доходит',
      !zones().some(z => /^(take|stash):/.test(z)),
      zones().join(' ')
    );
    const nochar = await player('Без персонажа', 'k-nc');
    all.push(nochar);
    nochar.send({ t: 'zone', id: 'place:10,10' });
    await sleep(600);
    ok('игрок без персонажа токен не ставит', !zones().some(z => /^place:/.test(z)), zones().join(' '));
    // п. 10: стол игрокам — без ловушек и без скрытых токенов в бою
    NET.tablePush({
      scene: {
        id: 's1',
        name: 'Сцена',
        tokens: [
          { id: 'pc', name: 'Герой', x: 1, y: 1 },
          { id: 'hid', name: 'Засада', x: 2, y: 2, hidden: true },
        ],
        drawings: [{ id: 'z1', type: 'rect', trig: 'hurt', when: 'enter', thurt: '3d', tmsg: 'Пол проваливается', tto: 'z9' }],
        combat: { on: true, active: 'hid', list: [{ tid: 'pc' }, { tid: 'hid' }] },
      },
      chars: {},
    });
    await wait(() => owner.got.some(m => m.t === 'table'));
    const tb = (owner.got.filter(m => m.t === 'table').pop() || { d: {} }).d;
    const sc = tb.scene || {};
    const z = (sc.drawings || [])[0] || {};
    ok('зона-ловушка у игрока без текста, урона и цели', z.trig && !z.tmsg && !z.thurt && !z.tto, JSON.stringify(z));
    ok(
      'скрытый токен не виден в порядке ходов',
      sc.combat && !(sc.combat.list || []).some(x => x.tid === 'hid'),
      JSON.stringify(sc.combat)
    );
    ok('ход скрытого токена не выдает его id', sc.combat && sc.combat.active !== 'hid', JSON.stringify(sc.combat));
    // п. 22: не больше 20 персонажей за 10 минут с одного соединения
    for (let k = 0; k < 21; k++)
      evil.send({ t: 'upload', c: { id: 'up' + k, name: 'Копия ' + k, system: 'gurps4', data: { total: 1 }, fields: {} } });
    ok(
      '21-й персонаж подряд не принят',
      await wait(() => evil.got.some(m => m.t === 'err' && /Слишком много персонажей/.test(m.text || '')))
    );
    // п. 22: не больше 16 соединений без входа с одного адреса
    const idle = [];
    for (let k = 0; k < 17; k++) {
      const s = new WS('ws://127.0.0.1:' + PORT + '/vtt', { headers: { 'x-forwarded-for': '203.0.113.7' } });
      s.on('error', () => 0);
      idle.push(s);
    }
    await sleep(800);
    const open = idle.filter(s => s.readyState === WS.OPEN).length;
    ok('17-е соединение без входа с того же адреса закрыто', open <= 16, 'открыто ' + open);
    for (const s of idle) s.terminate();
    // п. 23: общий предел неверных паролей — с разных адресов
    await H.handle['net:hostStop']({});
    await sleep(200);
    await H.handle['net:hostStart'](E, { port: PORT, pw: 'верный', name: 'Мастер' });
    for (let k = 0; k < 30; k++) {
      const q = await player('П' + k, 'k-pw' + k, { pw: 'неверный', ip: '198.51.100.' + (k + 1) });
      q.close();
    }
    const late = await player('Поздний', 'k-late', { pw: 'верный', ip: '192.0.2.200' });
    all.push(late);
    ok(
      'после 30 неверных паролей с разных адресов вход минуту закрыт',
      !late.name && /Слишком много/.test(late.err),
      late.name + ' ' + late.err
    );
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    for (const p of all)
      try {
        p.close();
      } catch (e) {
        /* уже закрыто */
      }
    if (H.handle['net:hostStop']) await H.handle['net:hostStop']({});
    await sleep(300);
    fs.rmSync(base, { recursive: true, force: true });
  }
  console.log(bad ? `au5net2: ошибок ${bad}` : 'au5net2: ALL OK');
  process.exit(bad ? 1 : 0);
})();
