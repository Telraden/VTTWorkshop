// tun1: туннели ведущего не висят без конца (замечание автора 20.12.2026: «бесконечно открывается и не работает»).
// Без интернета и без Electron: свой сервер localtunnel на 127.0.0.1, короткие сроки (X.LT_MS, X.CF_MS).
// 1) сервер localtunnel отвечает 503 — понятная ошибка за срок, после нее ни одного запроса к серверу;
// 2) сервер молчит (не отвечает на запрос) — то же;
// 3) сервер выдает адрес — ссылка готова;
// 4) cloudflared не запускается (файл не программа) — главный процесс не падает, ошибка и откат на localtunnel;
// 5) cloudflared не запускается, localtunnel лежит — одна ошибка про оба способа.
// Запуск: node tools/tests/tun1.js
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeTunnel } = require('../../net-tunnel.js');

let pass = 0,
  failN = 0;
const ok = (c, m) => (c ? pass++ : failN++, console.log((c ? 'OK   ' : 'FAIL ') + m));
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tun1-'));

// поддельный сервер localtunnel: mode — '503', 'mute', 'ok'
let mode = '503',
  hits = 0;
const tcp = net.createServer(s => s.on('error', () => {}));
const lts = http.createServer((q, r) => {
  hits++;
  if (mode === 'mute') return; // не отвечает
  if (mode === '503') return (r.writeHead(503), r.end('<html>503</html>'));
  r.writeHead(200, { 'content-type': 'application/json' });
  r.end(JSON.stringify({ id: 'forge-x', port: tcp.address().port, max_conn_count: 1, url: 'https://forge-x.loca.lt' }));
});
lts.on('connection', s => s.on('error', () => {}));

function mk(extra = {}) {
  const H = { server: {}, port: 1, campId: 't', tunnel: null },
    evs = [];
  const X = {
    CF_URL: '',
    CF_SHA256: '',
    H,
    dirs: () => ({ DATA }),
    ev: (t, o) => evs.push([t, o]),
    hostStatus: () => ({ tunnel: H.tunnel && { kind: H.tunnel.kind, url: H.tunnel.url } }),
    readJSON: (f, d) => {
      try {
        return JSON.parse(fs.readFileSync(f, 'utf8'));
      } catch (e) {
        return d;
      }
    },
    writeJSON: (f, o) => fs.writeFileSync(f, JSON.stringify(o)),
    LT_MS: 2500,
    CF_MS: 2500,
    LT_HOST: 'http://127.0.0.1:' + lts.address().port,
    ...extra,
  };
  return { T: makeTunnel(X), H, evs };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run(T, kind) {
  const t0 = Date.now();
  try {
    const r = await T.tunnelStart(kind);
    return { r, ms: Date.now() - t0 };
  } catch (e) {
    return { e, ms: Date.now() - t0 };
  }
}

(async () => {
  await new Promise(r => lts.listen(0, '127.0.0.1', r));
  await new Promise(r => tcp.listen(0, '127.0.0.1', r));
  const exe = path.join(DATA, 'bin', 'cloudflared.exe');

  // 1. 503
  mode = '503';
  hits = 0;
  let { T } = mk();
  let x = await run(T, 'localtunnel');
  ok(x.e && /503/.test(x.e.message) && /Cloudflare/.test(x.e.message), '503: ошибка с ответом сервера и советом — ' + (x.e && x.e.message));
  ok(x.ms < 4000, '503: ошибка за срок (' + x.ms + ' мс)');
  let h0 = hits;
  await wait(4500);
  ok(hits === h0 && h0 >= 1, '503: после ошибки сервер больше не спрашивают (запросов ' + h0 + ', после — ' + (hits - h0) + ')');

  // 2. сервер молчит
  mode = 'mute';
  hits = 0;
  ({ T } = mk());
  x = await run(T, 'localtunnel');
  ok(x.e && /localtunnel не дал адрес/.test(x.e.message), 'молчит: понятная ошибка — ' + (x.e && x.e.message));
  ok(x.ms < 4000, 'молчит: за срок (' + x.ms + ' мс)');

  // 3. адрес выдан
  mode = 'ok';
  let H;
  ({ T, H } = mk());
  x = await run(T, 'localtunnel');
  ok(x.r && x.r.tunnel && x.r.tunnel.url === 'https://forge-x.loca.lt', 'адрес: ссылка готова');
  ok(H.tunnel && H.tunnel.kind === 'localtunnel', 'адрес: туннель запомнен');
  T.tunnelStop();
  ok(!H.tunnel, 'адрес: «Выключить» закрывает туннель');

  // 4. cloudflared не запускается → откат на localtunnel
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, 'не программа');
  mode = 'ok';
  let evs;
  ({ T, H, evs } = mk());
  ok(!!T.cfPath(), 'cloudflared найден (без сверки SHA в проверке)');
  x = await run(T, 'cloudflare');
  ok(x.r && x.r.tunnel && x.r.tunnel.kind === 'localtunnel', 'Cloudflare не запустился: ссылка через localtunnel');
  ok(x.r && /cloudflared|Cloudflare/.test(x.r.tunFall || ''), 'причина отката в ответе — ' + (x.r && x.r.tunFall));
  ok(
    evs.some(([t, o]) => t === 'tuntry' && o.kind === 'localtunnel'),
    'событие tuntry: экран пишет, что пробует запасной'
  );
  T.tunnelStop();

  // 5. оба не работают
  mode = '503';
  ({ T } = mk());
  x = await run(T, 'cloudflare');
  ok(
    x.e && /Запасной способ \(localtunnel\) тоже не сработал/.test(x.e.message),
    'оба лежат: одна ошибка про оба — ' + (x.e && x.e.message)
  );
  ok(x.ms < 8000, 'оба лежат: за срок (' + x.ms + ' мс)');

  // 6. повтор после обрыва (again) — без отката на другой способ
  ({ T } = mk());
  x = await T.tunnelStart('localtunnel', true).then(
    r => ({ r }),
    e => ({ e })
  );
  ok(x.e && !/Попробуй Cloudflare/.test(x.e.message), 'повтор после обрыва: только тот же способ');

  lts.close();
  tcp.close();
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(`\ntun1: ${pass} из ${pass + failN}`);
  process.exit(failN ? 1 : 0);
})();
