// Подставное окружение главного процесса для проверок сети без Electron: net-main.js запускается в node, у каждой
// стороны (ведущий, игрок) своя папка данных и свои окна. Не проверка: подключают nedge1.js и au5net2.js.
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');
const { extImages, saveB64 } = require('../../main-img');
// require('electron') в node отдает путь к exe, а не модуль: net-main.js ждет от него app (возврат в игру после запуска)
const load0 = Module._load;
Module._load = function (name, ...a) {
  if (name === 'electron') return { app: { once() {}, on() {} }, safeStorage: null };
  return load0.call(this, name, ...a);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (f, ms = 4000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await f()) return true;
    await sleep(40);
  }
  return false;
};
// сторона: папки данных, окно (ev — события, которые оно получило), вызовы ipc: S.call('net:pick', id), S.emit('net:chat', m)
function side(name, root = path.join(__dirname, '..', '..')) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-' + name + '-')),
    D = {},
    H = { handle: {}, on: {} },
    ev = [];
  for (const k of ['DATA', 'CHARS', 'IMGDIR', 'AUDIODIR', 'HIST', 'FILEDIR']) fs.mkdirSync((D[k] = path.join(base, k)));
  const readJSON = (p, d = null) => {
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      return d;
    }
  };
  // как в приложении: картинки внутри данных ложатся файлами, в данных остается ссылка
  const writeJSON = (p, o) =>
    fs.writeFileSync(
      p,
      extImages(JSON.stringify(o), (k, b) => saveB64(D.IMGDIR, k, b).replace('vttimg://i/', ''))
    );
  const safeId = id => {
    const raw = String(id ?? '');
    if (!raw) return '_empty';
    return raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'id-' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12);
  };
  const wc = { isDestroyed: () => false, send: (ch, e) => ch === 'net:ev' && ev.push(e) },
    win = { isDestroyed: () => false, webContents: wc, id: 1 };
  const net = require(path.join(root, 'net-main.js'))({
    ipcMain: { handle: (k, f) => (H.handle[k] = f), on: (k, f) => (H.on[k] = f) },
    BrowserWindow: { getAllWindows: () => [win] },
    dirs: () => D,
    readJSON,
    writeJSON,
    safeId,
    bump: () => 0,
    getPlayerWin: () => null,
  });
  const charFile = id => path.join(D.CHARS, id + '.json');
  return {
    net,
    D,
    H,
    ev,
    readJSON,
    writeJSON,
    call: (k, ...a) => H.handle[k]({ sender: wc }, ...a),
    emit: (k, ...a) => H.on[k]({ sender: wc }, ...a),
    char: id => readJSON(charFile(id)),
    // запись листа, как main.js char:save
    save(c) {
      const stale = net.beforeSave(c) === 'stale';
      if (stale) return net.staleSave(c);
      writeJSON(charFile(c.id), c);
      net.charSaved(c);
    },
    rm: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}
module.exports = { side, sleep, wait };
