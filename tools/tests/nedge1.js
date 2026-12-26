// nedge1: края сетевой игры (обход 26.12.2026). Без Electron и без сервера 8765: ведущий и игрок — два net-main.js в node
// (net-rig.js). Кривой адрес запроса, переименование персонажа и ника в игре, вид тайной двери, смена персонажа, пока
// правка в пути, портрет из непринятой правки, записка без персонажа при обрыве, пустая инициатива.
// Запуск: node tools/tests/nedge1.js; AU5_ROOT — другая папка с net-*.js (проверка, что на прежнем коде случаи падают)
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { saveB64 } = require('../../main-img');
const { side, sleep, wait } = require('./net-rig.js');
const PORT = 30986,
  ROOT = process.env.AU5_ROOT || undefined;
let bad = 0,
  n = 0;
const ok = (name, v, info = '') => {
  n++;
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' — ' + info));
  if (!v) bad++;
};
let crash = '';
process.on('uncaughtException', e => (crash = e.message));
// запрос, каким его не пошлет ни браузер, ни приложение
const raw = text =>
  new Promise(res => {
    const s = net.connect(PORT, '127.0.0.1', () => s.write(text));
    let b = '';
    s.setTimeout(1500, () => s.destroy());
    s.on('data', d => (b += d));
    s.on('error', () => 0);
    s.on('close', () => res(b));
  });
// картинка игрока: лежит у него файлом, в листе — ссылка (как в приложении после записи листа)
const pic = dir => saveB64(dir, 'png', crypto.randomBytes(1800).toString('base64'));
const hero = (id, name, more = {}) => ({
  id,
  name,
  system: 'gurps4',
  campId: 'k1',
  campaign: 'Кампания',
  data: { total: 1 },
  netAccess: { mode: 'all' },
  rev: 1,
  ...more,
});
(async () => {
  const G = side('gm', ROOT),
    P = side('pl', ROOT);
  const st = async () => (await P.call('net:status')).client;
  try {
    for (const c of [hero('aa', 'Арн'), hero('bb', 'Берта'), hero('cc', 'Скрытый', { netAccess: { mode: 'owners', who: ['Вторая'] } })])
      G.writeJSON(path.join(G.D.CHARS, c.id + '.json'), c);
    await G.call('net:hostStart', { port: PORT, pw: '', name: 'Мастер', campId: 'k1', campName: 'Кампания' });
    // 1. кривой адрес запроса
    const r1 = await raw('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
    ok('запрос с кривым адресом не роняет сервер ведущего', !crash, crash);
    ok('на кривой адрес — ответ 400', /^HTTP\/1.1 400/.test(r1), r1.slice(0, 40) || 'нет ответа');
    crash = '';
    await raw(
      'GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n'
    );
    ok('то же при подключении WebSocket', !crash, crash);
    crash = '';
    // 2. тайная дверь у игрока — такая же стена, как соседние
    G.net.tablePush({
      scene: {
        id: 's1',
        tokens: [{ id: 't', x: 1, y: 1 }],
        walls: [
          { id: 'w1', x1: 0, y1: 0, x2: 9, y2: 0, mat: 'stone', thick: 12, b: 0, t: 4 },
          { id: 'w2', x1: 9, y1: 0, x2: 18, y2: 0, mat: 'stone', thick: 12, b: 0, t: 4, door: true, secret: true, locked: true },
        ],
      },
      chars: {},
    });
    await P.call('net:connect', { url: '127.0.0.1:' + PORT, name: 'Первая' });
    await wait(async () => (await P.call('net:tableLast')) !== null);
    const W = ((await P.call('net:tableLast')).scene || {}).walls || [];
    ok(
      'тайная дверь у игрока с материалом, толщиной и высотой стены',
      W[1] && W[1].mat === 'stone' && W[1].thick === 12 && W[1].b === 0 && W[1].t === 4,
      JSON.stringify(W[1])
    );
    ok(
      'что это дверь, игрок не узнает',
      W[1] && !('door' in W[1]) && !('secret' in W[1]) && !('locked' in W[1]) && !('id' in W[1]),
      JSON.stringify(W[1])
    );
    // 3. переименованный в игре персонаж
    await P.call('net:pick', 'aa');
    await wait(async () => (await st()).charId === 'aa' && P.char('aa'));
    P.save({ ...P.char('aa'), name: 'Арн Седой' });
    await wait(() => (G.char('aa') || {}).name === 'Арн Седой');
    const plName = async () => ((await G.call('net:status')).host.players[0] || {}).charName;
    ok('новое имя персонажа — в списке игроков', await wait(async () => (await plName()) === 'Арн Седой', 1500), await plName());
    P.emit('net:chat', { id: 'c1', t: 1, kind: 'text', text: 'привет' });
    await wait(() => G.ev.some(e => e.type === 'chat'));
    ok('в чате игрок говорит под новым именем', (G.ev.find(e => e.type === 'chat') || { m: {} }).m.who === 'Арн Седой');
    const g1 = G.char('aa');
    G.save({ ...g1, name: 'Арн Белый' });
    ok('имя поменял ведущий — тоже в списке', await wait(async () => (await plName()) === 'Арн Белый', 1500), await plName());
    // 4. портрет из правки, которую ведущий не принял, доходит со следующей
    await wait(() => (P.char('aa') || {}).name === 'Арн Белый');
    const img = pic(P.D.IMGDIR);
    // ведущий поменял лист на диске без рассылки: правка игрока придет на старую версию
    G.writeJSON(path.join(G.D.CHARS, 'aa.json'), { ...G.char('aa'), rev: G.char('aa').rev + 1, note: 'правка ведущего' });
    P.save({ ...P.char('aa'), portrait: img });
    await wait(() => (P.char('aa') || {}).note === 'правка ведущего');
    ok('встречная правка: у игрока версия ведущего', (P.char('aa') || {}).note === 'правка ведущего');
    await sleep(200);
    P.save({ ...P.char('aa'), portrait: img });
    await wait(() => (G.char('aa') || {}).portrait);
    const por = String((G.char('aa') || {}).portrait || ''),
      file = por.replace('vttimg://i/', '');
    ok('портрет со второй попытки лежит у ведущего файлом', !!file && fs.existsSync(path.join(G.D.IMGDIR, file)), por.slice(0, 60));
    await wait(async () => !(await st()).unsent);
    // 5. смена персонажа, пока правки еще в пути
    P.save({ ...P.char('aa'), note: 'раз' });
    P.save({ ...P.char('aa'), note: 'два' });
    await P.call('net:pick', 'bb');
    await wait(async () => (await st()).charId === 'bb' && P.char('bb'));
    ok(
      'последняя правка прежнего персонажа дошла до ведущего',
      await wait(() => (G.char('aa') || {}).note === 'два', 1500),
      (G.char('aa') || {}).note
    );
    P.save({ ...P.char('bb'), note: 'новый' });
    ok('правки нового персонажа доходят', await wait(() => (G.char('bb') || {}).note === 'новый', 2500), (G.char('bb') || {}).note);
    ok('правки не висят в отправке', await wait(async () => !(await st()).unsent, 1500));
    // 6. новый ник: доступ, выданный этому нику, действует сразу
    ok('персонаж другого ника не выдан', ((await st()).chars.find(x => x.id === 'cc') || {}).limited === true);
    await P.call('net:me', { name: 'Вторая' });
    ok(
      'после смены ника персонаж этого ника доступен',
      await wait(async () => !((await st()).chars.find(x => x.id === 'cc') || { limited: 1 }).limited, 1500)
    );
    // 7. пустая инициатива — не ноль
    G.ev.length = 0;
    P.emit('net:patch', { tokenId: 't', init: null });
    await wait(() => G.ev.some(e => e.type === 'patch'), 1500);
    ok('пустая инициатива не превращается в 0', (G.ev.find(e => e.type === 'patch') || {}).init === null, JSON.stringify(G.ev[0]));
    // 8. записка игрока без персонажа: обрыв связи до ответа
    await P.call('net:pick', '');
    await wait(async () => !(await st()).charId);
    G.ev.length = 0;
    const q = P.call('net:req', { op: 'note', act: 'new', title: 'З', html: '' }).then(
      r => r,
      e => ({ err: e.message })
    );
    await wait(() => G.ev.some(e => e.type === 'req'));
    const rq = G.ev.find(e => e.type === 'req');
    await G.call('net:drop');
    await sleep(100);
    G.emit('net:reply', { rid: rq.rid, cid: rq.cid, ok: true, text: 'есть', nid: 'n1' });
    const res = await Promise.race([q, sleep(6000).then(() => 'нет ответа')]);
    ok('ответ на записку приходит и после обрыва', res && res.ok === true, JSON.stringify(res));
    ok('сбоев в сетевой части не было', !crash, crash);
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await P.call('net:leave');
    await G.call('net:hostStop');
    await sleep(200);
    G.rm();
    P.rm();
  }
  console.log(bad ? `nedge1: ошибок ${bad} из ${n}` : `nedge1: ALL OK (${n})`);
  process.exit(bad ? 1 : 0);
})();
