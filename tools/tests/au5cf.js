// Аудит 5, п. 7: cloudflared закреплен на выпуске, скачанный файл сверяется по SHA-256, подмененный не запускается.
// Без сети и без Electron: https.get подменен, net-tunnel.js получает поддельный X.  node tools/tests/au5cf.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { PassThrough } = require('stream');
const ROOT = process.env.AU5_ROOT || path.join(__dirname, '..', '..');

let fails = 0;
const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));

const GOOD = Buffer.from('MZ настоящий cloudflared '.repeat(5000));
const BAD = Buffer.from('MZ подмененный файл '.repeat(5000));
const shaOf = b => crypto.createHash('sha256').update(b).digest('hex');
let serve = GOOD;
https.get = (url, opt, cb) => {
  const r = new PassThrough();
  r.statusCode = 200;
  r.headers = { 'content-length': String(serve.length) };
  setImmediate(() => (cb(r), r.end(serve)));
  return { on: () => ({}) };
};

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'au5cf-'));
process.env.PATH = '';
const { makeTunnel } = require(path.join(ROOT, 'net-tunnel.js'));
const X = {
  dirs: () => ({ DATA }),
  CF_URL: 'https://github.com/cloudflare/cloudflared/releases/download/x/cloudflared-windows-amd64.exe',
  CF_SHA256: shaOf(GOOD),
  ev() {},
  H: {},
};
const T = makeTunnel(X);
const exe = path.join(DATA, 'bin', 'cloudflared.exe');

(async () => {
  // 1. сервер отдал не тот файл — ошибка, на диске ничего
  serve = BAD;
  let err = '';
  try {
    await T.cfGet();
  } catch (e) {
    err = e.message;
  }
  ok(/SHA-256/.test(err), 'подмененный файл: понятная ошибка про SHA-256 (' + (err || 'ошибки нет') + ')');
  await new Promise(r => setTimeout(r, 100));
  ok(!fs.existsSync(exe) && !fs.existsSync(exe + '.part'), 'подмененный файл удален, cloudflared.exe нет');
  ok(T.cfPath() === '', 'cfPath пуст — запускать нечего');

  // 2. настоящий файл — сохраняется и годится
  serve = GOOD;
  err = '';
  try {
    await T.cfGet();
  } catch (e) {
    err = e.message;
  }
  ok(!err && fs.existsSync(exe), 'настоящий файл скачан' + (err ? ' (' + err + ')' : ''));
  ok(T.cfPath() === exe, 'cfPath дает скачанный файл');

  // 3. файл на диске подменили после скачивания — не запускается
  fs.writeFileSync(exe, BAD);
  const t = Date.now() / 1000 + 5;
  fs.utimesSync(exe, t, t);
  ok(T.cfPath() === '', 'файл подменен на диске: cfPath пуст');
  let started = '';
  X.H.port = 1;
  X.H.server = {};
  X.hostStatus = () => ({});
  try {
    await T.tunnelStart('cloudflare');
  } catch (e) {
    started = e.message;
  }
  ok(started === 'NO_CLOUDFLARED', 'туннель не запускает подмененный файл (' + started + ')');

  // 4. в net-main.js — закрепленный выпуск и хеш, без latest
  const nm = fs.readFileSync(path.join(ROOT, 'net-main.js'), 'utf8');
  ok(!/releases\/latest/.test(nm), 'ссылка не на «последний» выпуск');
  ok(/const CF_SHA256 = '[0-9a-f]{64}'/.test(nm) && /get CF_SHA256\(\)/.test(nm), 'SHA-256 выпуска записан и передан туннелю');

  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
