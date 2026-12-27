// au5tbl: стол каждому игроку своей копией (аудит 5, п. 2; решение автора 14.12.2026 — у врага игрок видит только арт).
// Без Electron и без сервера 8765: net-main.js в node с подставным окружением, игроки — простые WebSocket-клиенты.
// Запуск: node tools/tests/au5tbl.js. AU5_ROOT — другая папка с net-*.js (проверка, что на прежнем коде случаи падают).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.env.AU5_ROOT || path.join(__dirname, '..', '..');
const WS = require(path.join(__dirname, '..', '..', 'node_modules', 'ws'));
const PORT = 30987;
let bad = 0,
  n = 0;
const ok = (name, v, info = '') => {
  n++;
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
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'au5tbl-'));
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
const H = { handle: {}, on: {} };
const win = { isDestroyed: () => false, webContents: { send: () => 0 }, send: () => 0 };
const ipcMain = { handle: (k, f) => (H.handle[k] = f), on: (k, f) => (H.on[k] = f) };
// проверка идет без Electron: главному процессу нужны только события приложения
const Mod = require('module'),
  load0 = Mod._load;
Mod._load = (id, ...r) => (id === 'electron' ? { app: { once: () => 0, on: () => 0 }, safeStorage: null } : load0(id, ...r));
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
// персонажи у ведущего: герой игрока A, герой игрока B, враг-персонаж
const sheet = (id, name, secret) => ({
  id,
  name,
  system: 'gurps4',
  portrait: 'vttimg://i/' + id + '.png',
  data: { secret, hp: 11 },
  // без выдачи ведущим персонажа не взять
  netAccess: { mode: 'all' },
  fields: {},
});
for (const c of [sheet('cx', 'Герой', 'X-SHEET'), sheet('cy', 'Лучница', 'Y-SHEET'), sheet('ce', 'Темный маг', 'E-SHEET')])
  writeJSON(path.join(D.CHARS, c.id + '.json'), c);
// игрок: соединение, приветствие, свой стол (полный снимок и разницы)
async function player(name, key) {
  const ws = new WS('ws://127.0.0.1:' + PORT + '/vtt');
  const got = [],
    P = { ws, got, tbl: null, raw: [] };
  ws.on('message', b => {
    let m;
    try {
      m = JSON.parse(String(b));
    } catch (e) {
      return;
    }
    got.push(m);
    if (m.t === 'table' && m.d) {
      P.raw.push(String(b));
      P.tbl = JSON.parse(JSON.stringify(m.d));
    }
    if (m.t === 'tdiff' && P.tbl) {
      P.raw.push(String(b));
      const s = P.tbl.scene;
      const byId = new Map(s.tokens.map(t => [t.id, t]));
      for (const t of m.up || []) byId.set(t.id, t);
      for (const id of m.del || []) byId.delete(id);
      const ord = m.ord || s.tokens.map(t => t.id).filter(id => byId.has(id));
      for (const t of m.up || []) if (!ord.includes(t.id)) ord.push(t.id);
      s.tokens = ord.map(id => byId.get(id)).filter(Boolean);
      Object.assign(s, m.sc || {});
      for (const k of m.scDel || []) delete s[k];
      Object.assign(P.tbl, m.top || {});
      for (const k of m.topDel || []) delete P.tbl[k];
    }
  });
  await new Promise((r, j) => (ws.on('open', r), ws.on('error', j)));
  ws.send(JSON.stringify({ t: 'hello', v: 2, pw: '', name, key }));
  await wait(() => got.some(m => m.t === 'welcome' || m.t === 'err'));
  P.send = m => ws.send(JSON.stringify(m));
  P.tok = id => P.tbl && P.tbl.scene.tokens.find(t => t.id === id);
  P.all = () => P.raw.join('\n');
  return P;
}
// стол ведущего (как от окна стола, app/table.js): листы токенов в chars, готовые числа без листа в pub
const table = (hp = 14) => ({
  scene: {
    id: 'sc1',
    name: 'Сцена',
    grid: { size: 70 },
    hpWords: '',
    combat: { on: false, list: [] },
    tokens: [
      { id: 'tx', name: 'Герой', charId: 'cx', x: 70, y: 70, size: 1 },
      { id: 'ty', name: 'Лучница', charId: 'cy', x: 140, y: 70, size: 1 },
      { id: 'te', name: 'Темный маг', charId: 'ce', x: 420, y: 70, size: 1, img: 'vttimg://i/mage.png', tags: ['нежить'] },
      { id: 'to', name: 'Орк', x: 490, y: 70, size: 2, img: 'vttimg://i/orc.png', hp: { v: hp, max: 20 }, dr: 3, def: 9, ht: 12, st: 14 },
      { id: 'th', name: 'Засада', x: 560, y: 140, size: 1, hidden: true, hp: { v: 5, max: 5 } },
    ],
  },
  chars: Object.fromEntries(['cx', 'cy', 'ce'].map(id => [id, readJSON(path.join(D.CHARS, id + '.json'))])),
  pub: {
    tx: { img: '', bars: [{ n: 'ЕЖ', v: 9, max: 11 }], vision: { dark: 0 }, light: {} },
    ty: { img: '', bars: [{ n: 'ЕЖ', v: 7, max: 10 }], vision: { dark: 9999, auto: false }, light: { bright: 2, dim: 4 } },
    te: { img: '', bars: [{ n: 'ЕЖ', v: 3, max: 12 }], vision: { dark: 9999 }, light: { bright: 1, dim: 3 } },
  },
});
(async () => {
  await H.handle['net:hostStart']({ sender: win }, { port: PORT, pw: '', name: 'Мастер' });
  const all = [];
  try {
    const A = await player('Аня', 'k-a'),
      B = await player('Боря', 'k-b');
    all.push(A, B);
    A.send({ t: 'pick', id: 'cx' });
    await wait(() => A.got.some(m => m.t === 'char' && m.c && m.c.id === 'cx'));
    await sleep(200);
    NET.tablePush(table());
    ok('стол дошел до обоих', await wait(() => A.tok('to') && B.tok('to')), JSON.stringify([!!A.tbl, !!B.tbl]));
    await sleep(300);
    // A: свой персонаж целиком
    ok('A: свой лист пришел целиком', !!(A.tbl.chars && A.tbl.chars.cx && A.tbl.chars.cx.data && A.tbl.chars.cx.data.secret === 'X-SHEET'));
    ok('A: свой токен как есть, с персонажем', !!(A.tok('tx') && A.tok('tx').charId === 'cx' && !A.tok('tx')._pv));
    // враг: только картинка, место, размер, имя
    ok('A: листа врага-персонажа нет нигде', !A.all().includes('E-SHEET'), A.all().slice(0, 300));
    ok('A: листа чужого персонажа нет нигде', !A.all().includes('Y-SHEET'));
    const e = A.tok('te') || {},
      o = A.tok('to') || {};
    ok('A: враг-персонаж — без ссылки на лист', !e.charId && !(A.tbl.chars || {}).ce, JSON.stringify(e));
    ok(
      'A: враг-персонаж — картинка, место, размер, имя',
      e.img === 'vttimg://i/mage.png' && e.x === 420 && e.size === 1 && e.name === 'Темный маг'
    );
    ok('A: врагу-персонажу — без полосок и тегов', !e.pbars && !e.hp && !e.tags, JSON.stringify(e));
    ok('A: свет врага остается (он освещает карту)', !!(e.light && e.light.dim === 3), JSON.stringify(e.light));
    ok('A: статист — картинка, место, размер', o.img === 'vttimg://i/orc.png' && o.x === 490 && o.size === 2, JSON.stringify(o));
    ok(
      'A: статист — без хитов, СП, защиты, ЗД, СЛ',
      ['hp', 'dr', 'def', 'ht', 'st'].every(k => o[k] === undefined),
      JSON.stringify(o)
    );
    ok('A: в сообщениях нет СП и хитов статиста', !/"dr":3|"def":9|"v":14/.test(A.all()));
    // персонаж, которого еще никто не взял, — как враг: без листа и полосок
    ok('A: невзятый персонаж — как враг', !!(A.tok('ty') && !A.tok('ty').charId && !A.tok('ty').pbars), JSON.stringify(A.tok('ty')));
    ok('скрытого токена нет ни у кого', !A.tok('th') && !B.tok('th'));
    // B: без своего персонажа — ни одного листа
    ok('B: листов нет ни одного', !B.all().includes('X-SHEET') && !B.all().includes('E-SHEET') && !B.all().includes('Y-SHEET'));
    ok('B: chars пустой', !B.tbl.chars || !Object.keys(B.tbl.chars).length, JSON.stringify(B.tbl.chars));
    ok('B: статист — без хитов', B.tok('to') && B.tok('to').hp === undefined);
    // B берет Лучницу: ей приходит свой лист, а Герой у B — уже персонаж партии
    B.send({ t: 'pick', id: 'cy' });
    ok(
      'B: после выбора свой лист приходит разницей',
      await wait(() => !!(B.tbl.chars && B.tbl.chars.cy && B.tbl.chars.cy.data)),
      JSON.stringify(B.tbl.chars)
    );
    ok('B: лист Героя так и не пришел', !B.all().includes('X-SHEET'));
    ok(
      'B: Герой — персонаж партии, полосок по умолчанию нет (27.12.2026)',
      (await wait(() => !!(B.tok('tx') && B.tok('tx').charId === 'cx'))) && !B.tok('tx').pbars,
      JSON.stringify(B.tok('tx'))
    );
    ok('A: лист Лучницы не пришел и после ее выбора', !A.all().includes('Y-SHEET'));
    // у A Лучница теперь персонаж другого игрока: полоски, зрение и свет готовыми числами, без листа
    await wait(() => A.tok('ty') && A.tok('ty').charId);
    const y = A.tok('ty') || {};
    ok(
      'A: токен другого игрока — без листа и без полосок, числа по сети не ушли',
      !(A.tbl.chars || {}).cy && y.charId === 'cy' && !y.pbars && !/"v":7,"max":10/.test(A.all()),
      JSON.stringify(y)
    );
    ok(
      'A: токен другого игрока — зрение и свет готовыми числами',
      !!(y.vision && y.vision.dark === 9999 && y.light && y.light.dim === 4),
      JSON.stringify(y)
    );
    // правка ведущего — разницей, у обоих без чисел врага
    const n0 = A.raw.length;
    NET.tablePush(table(9));
    await sleep(400);
    ok(
      'правка — разницей, не всей сценой',
      A.raw.slice(n0).every(s => s.startsWith('{"t":"tdiff"')),
      A.raw
        .slice(n0)
        .map(s => s.slice(0, 20))
        .join(',')
    );
    ok('хиты статиста после урона не ушли', !/"v":9,"max":20/.test(A.all() + B.all()));
    // ведущий открыл «Здоровье противников»: доля без чисел
    const t2 = table(9);
    t2.scene.hpWords = 'on';
    NET.tablePush(t2);
    ok(
      '«словами»: статисту — доля, а не хиты',
      await wait(() => !!(A.tok('to') && A.tok('to').hp && A.tok('to').hp.max === 20 && A.tok('to').hp.v === 9)),
      JSON.stringify(A.tok('to'))
    );
    const t3 = table(7);
    t3.scene.hpWords = 'seg';
    t3.scene.tokens[3].hp.max = 13;
    NET.tablePush(t3);
    await wait(() => A.tok('to') && A.tok('to').hp && A.tok('to').hp.v !== 9);
    const q = A.tok('to').hp;
    ok('доля шагом 1/20: настоящих чисел нет', q.max === 20 && q.v === Math.ceil((7 / 13) * 20), JSON.stringify(q));
    ok(
      'враг-персонаж — доля из первой полоски',
      !!(A.tok('te').hp && A.tok('te').hp.max === 20 && A.tok('te').hp.v === 5),
      JSON.stringify(A.tok('te'))
    );
    // «Полоски персонажей»: долей без чисел, с числами; «Числа видят» у токена главнее
    const t4 = table(7);
    t4.scene.allyBars = 'bars';
    NET.tablePush(t4);
    await wait(() => A.tok('ty') && A.tok('ty').pbars);
    let w = (A.tok('ty').pbars || [])[0] || {};
    ok('полоски персонажей без чисел: доля, а не ЕЖ', w.max === 20 && w.v === 14 && !/"v":7,"max":10/.test(A.all()), JSON.stringify(w));
    ok('свой персонаж — прежний, с листом', !A.tok('tx').pbars && !!A.tbl.chars.cx);
    const t5 = table(7);
    t5.scene.allyBars = 'num';
    NET.tablePush(t5);
    await wait(() => A.tok('ty').pbars[0].max === 10);
    w = A.tok('ty').pbars[0];
    ok('полоски персонажей с числами', w.v === 7 && w.max === 10, JSON.stringify(w));
    const t6 = table(7);
    t6.scene.allyBars = 'num';
    t6.scene.tokens[1].barNums = 'gm';
    NET.tablePush(t6);
    ok(
      '«Числа: только ведущий» у токена — снова доля',
      await wait(() => A.tok('ty').pbars[0].max === 20),
      JSON.stringify(A.tok('ty').pbars)
    );
    const t7 = table(7);
    t7.scene.tokens[1].barNums = 'all';
    t7.scene.tokens[1].barOff = ['ЕЖ'];
    NET.tablePush(t7);
    ok(
      'снятая с токена полоска не уходит',
      await wait(() => Array.isArray(A.tok('ty').pbars) && !A.tok('ty').pbars.length),
      JSON.stringify(A.tok('ty').pbars)
    );
    ok('листа врага нет и теперь', !A.all().includes('E-SHEET') && !B.all().includes('E-SHEET'));
  } catch (e) {
    ok('без исключений', false, e && e.stack);
  }
  for (const p of all) p.ws.close();
  await sleep(200);
  console.log(bad ? `FAIL ${bad} из ${n}` : `ALL OK ${n}`);
  process.exit(bad ? 1 : 0);
})();
