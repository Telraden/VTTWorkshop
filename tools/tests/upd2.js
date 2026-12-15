// Скачивание обновления при обрыве связи (main-update.js, без сети и без Electron): обрыв посреди файла — докачка
// с места обрыва (Range, ответ 206) и та же SHA-256; сервер без докачки — файл заново; все попытки сорвались — понятная
// ошибка по-русски, недокачанный файл удален. Запуск: node tools/tests/upd2.js
const Module = require('module');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-upd2-'));
const H = {};
const fake = { app: { getPath: () => tmp, quit() {} }, ipcMain: { handle: (n, f) => (H[n] = f) } };
const load = Module._load;
Module._load = function (req, ...a) {
  return req === 'electron' ? fake : load.call(this, req, ...a);
};
const { makeUpdate } = require('../../main-update.js');
makeUpdate({ appWins: new Set() });
const data = crypto.randomBytes(300000),
  sha = crypto.createHash('sha256').update(data).digest('hex');
const URL0 = 'https://github.com/o/r/releases/download/v1/VTT-Workshop-Setup-1.exe',
  URL1 = 'https://release-assets.githubusercontent.com/x/VTT-Workshop-Setup-1.exe';
let mode, calls;
const body = (buf, cut) =>
  (async function* () {
    for (let i = 0; i < buf.length; i += 50000) {
      if (cut && i >= cut) throw new TypeError('terminated');
      yield buf.subarray(i, i + 50000);
    }
  })();
const resp = (status, headers, b) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: k => headers[k.toLowerCase()] ?? null },
  body: b,
});
global.fetch = async (url, opt) => {
  calls.push([url, (opt.headers || {}).Range || '']);
  if (url === URL0) return resp(302, { location: URL1 }, null);
  if (mode === 'dead') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  const rg = (opt.headers || {}).Range;
  if (rg && mode === 'range') {
    const from = +/bytes=(\d+)-/.exec(rg)[1];
    return resp(206, { 'content-length': String(data.length - from) }, body(data.subarray(from)));
  }
  return resp(200, { 'content-length': String(data.length) }, body(data, calls.length <= 2 ? 150000 : 0));
};
const sent = [];
const ev = { sender: { send: (n, p) => sent.push(p) } };
const res = [];
const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, i));
(async () => {
  for (const m of ['range', 'norange']) {
    mode = m;
    calls = [];
    const r = await H['app:downloadUpdate'](ev, { url: URL0, size: data.length, sha, tag: 'v1' });
    const same = r.file && crypto.createHash('sha256').update(fs.readFileSync(r.file)).digest('hex') === sha;
    ok(
      m === 'range' ? 'обрыв — докачка с места обрыва, SHA-256 сошлась' : 'без докачки — файл заново, SHA-256 сошлась',
      same,
      r.error || ''
    );
    ok(
      m === 'range' ? 'вторая попытка — с Range' : 'вторая попытка — с начала',
      m === 'range' ? calls.some(c => c[1] === 'bytes=150000-') : calls.filter(c => c[0] === URL1).length >= 2,
      JSON.stringify(calls.map(c => c[1]))
    );
    if (r.file) fs.rmSync(r.file, { force: true });
  }
  mode = 'dead';
  calls = [];
  const r = await H['app:downloadUpdate'](ev, { url: URL0, size: data.length, sha, tag: 'v2' });
  ok('связи нет — понятная ошибка вместо «fetch failed»', /связь оборвалась/.test(r.error || '') && !/fetch failed/.test(r.error), r.error);
  ok('недокачанный файл удален', !fs.existsSync(path.join(tmp, 'vtt-workshop-update', 'VTT-Workshop-Setup-v2.exe')));
  ok('попыток — 5', calls.filter(c => c[0] === URL1).length === 5, String(calls.length));
  fs.rmSync(tmp, { recursive: true, force: true });
  const bad = res.filter(x => !x).length;
  console.log(`upd2: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
