// net-retry: первое подключение игрока через ненадежный туннель (net-client.js, без Electron и без второй копии приложения).
// Сервер-заглушка рвет рукопожатие WebSocket («socket hang up», как localtunnel из США): клиент пробует 3 раза
// с паузой и пишет понятное русское сообщение; рвет два раза, потом отвечает — третья попытка проходит до hello;
// отказ ведущего (неверный пароль) не повторяется; выход во время паузы останавливает попытки. Запуск: node tools/tests/net-retry.js
const http = require('http');
const path = require('path');
const { WebSocketServer } = require(path.join(__dirname, '..', '..', 'node_modules', 'ws'));
const { makeClient } = require(path.join(__dirname, '..', '..', 'net-client.js'));
let ok = 0,
  bad = 0;
const chk = (n, c, x) => {
  if (c) ok++;
  else bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' — ' + x));
};
const X = {
  VER: 2,
  ev() {},
  colorOk: c => c || '#34d6c8',
  send: (ws, m) => ws.send(JSON.stringify(m)),
  dirs: () => ({}),
};
// drop — сколько первых рукопожатий оборвать; reply — что ответить на hello
function server(drop, reply) {
  const st = { ups: 0, hello: 0 };
  const srv = http.createServer((q, r) => r.end('vtt'));
  const wss = new WebSocketServer({ noServer: true });
  srv.on('upgrade', (q, sock, head) => {
    st.ups++;
    if (st.ups <= drop) return sock.destroy();
    wss.handleUpgrade(q, sock, head, ws => {
      ws.on('message', raw => {
        const m = JSON.parse(String(raw));
        if (m.t === 'hello') {
          st.hello++;
          ws.send(JSON.stringify(reply));
          if (reply.t === 'err') setTimeout(() => ws.close(), 200);
        }
      });
    });
  });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res({ srv, st, url: 'ws://127.0.0.1:' + srv.address().port })));
}
(async () => {
  // 1: туннель рвет всегда — 3 попытки, русское сообщение с советом
  let s = await server(99, {});
  let cl = makeClient(X),
    t0 = Date.now(),
    err = null;
  await cl.clientConnect({ url: s.url, name: 'Игрок' }).catch(e => (err = e));
  chk('обрыв: три попытки подключения', s.st.ups === 3, s.st.ups);
  chk('обрыв: паузы между попытками (2 и 4 с)', Date.now() - t0 >= 5500, Date.now() - t0);
  chk(
    'обрыв: сообщение по-русски, с причиной и советом',
    err && /^Не удалось подключиться: связь оборвалась по пути через туннель \(socket hang up\).*Cloudflare/.test(err.message),
    err && err.message
  );
  chk('обрыв: после отказа клиент не переподключается сам', !cl.C.want, cl.C.state);
  s.srv.close();
  // 2: два обрыва, потом ведущий отвечает — подключение доходит до hello (ответ «нет» завершает попытки)
  s = await server(2, { t: 'err', text: 'Неверный пароль' });
  cl = makeClient(X);
  err = null;
  await cl.clientConnect({ url: s.url, name: 'Игрок', pw: 'x' }).catch(e => (err = e));
  chk('два обрыва, третья попытка дошла до ведущего', s.st.ups === 3 && s.st.hello === 1, JSON.stringify(s.st));
  chk('отказ ведущего не повторяется и показан как есть', err && /Неверный пароль/.test(err.message) && s.st.ups === 3, err && err.message);
  s.srv.close();
  // 3: выход во время паузы — больше попыток нет
  s = await server(99, {});
  cl = makeClient(X);
  err = null;
  const pr = cl.clientConnect({ url: s.url, name: 'Игрок' }).catch(e => (err = e));
  await new Promise(r => setTimeout(r, 600));
  cl.clientLeave(true);
  await pr;
  await new Promise(r => setTimeout(r, 2500));
  chk('выход во время паузы останавливает попытки', s.st.ups === 1 && err, s.st.ups);
  s.srv.close();
  console.log(bad ? `net-retry: ${ok} из ${ok + bad}, ЕСТЬ ОШИБКИ` : `net-retry: ${ok} из ${ok} OK`);
  process.exit(bad ? 1 : 0);
})();
