// Загрузка файла у игрока с сервера ведущего (картинка стола, звук, вложение лора): срок, проверка, запись.
// Вынесено из net-main.js (17.12.2026). C — состояние клиента (адрес ведущего C.http, ключ соединения C.ftok),
// dirs() — папки данных. Ответ — Buffer или null (нет связи, нет права, срок вышел, файл неполный)
// VTT Workshop © Sardor Isakhodjaev
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function makeFetch({ C, dirs }) {
  // недостающая картинка у игрока — с сервера ведущего (и сохраняется).
  // Срок: 20 с тишины и общий предел 60 с (вложение лора — 120 с); обрыв, ошибка ответа, неполный файл — null.
  // Прежде timeout у http.get только посылал событие без обработчика, а обрыв посреди файла не ловился:
  // обещание не кончалось никогда, и висели картинки стола, окно 3D, вложение лора, музыка (аудит «с пристрастием», п. 2).
  // Файл пишется через временный и переименование; имя-хеш сверяется с содержимым, неполный файл не остается навсегда
  const ASSET_IDLE = 20000;
  const assetMax = kind => Number(process.env.VTT_ASSET_MS) || (kind === 'file' ? 120000 : 60000);
  const hashOk = (name, b) => {
    const m = /^([a-f0-9]{20})\./.exec(name);
    if (!m) return true;
    const h1 = crypto.createHash('sha1').update(b).digest('hex').slice(0, 20),
      h2 = crypto.createHash('sha1').update(b.toString('base64')).digest('hex').slice(0, 20);
    return h1 === m[1] || h2 === m[1];
  };
  const AWAIT = new Map(); // один и тот же файл — одна загрузка на всех ждущих
  function fetchAsset(kind, name) {
    if (!C.http) return Promise.resolve(null);
    // ключ соединения из приветствия — и для картинок и звуков (/img, /aud без ключа ведущий больше не отдает)
    if (!C.ftok || (kind === 'file' && !dirs().FILEDIR)) return Promise.resolve(null);
    const key = kind + '/' + name;
    if (AWAIT.has(key)) return AWAIT.get(key);
    const pr = fetchOnce(kind, name).finally(() => AWAIT.delete(key));
    AWAIT.set(key, pr);
    return pr;
  }
  function fetchOnce(kind, name) {
    const url = `${C.http}/${kind}/${name}?k=${C.ftok}`;
    return new Promise(res => {
      let done = false,
        req = null;
      const end = v => {
        if (done) return;
        done = true;
        clearTimeout(all);
        try {
          if (req) req.destroy();
        } catch (e) {
          /* уже закрыт */
        }
        res(v);
      };
      const all = setTimeout(() => end(null), assetMax(kind));
      try {
        req = (url.startsWith('https') ? https : http).get(url, { headers: { 'bypass-tunnel-reminder': '1' } }, r => {
          if (r.statusCode !== 200) {
            r.resume();
            return end(null);
          }
          const bufs = [];
          let got = 0;
          const want = Number(r.headers['content-length']) || 0;
          // не больше 40 МБ на файл (вложение — до 64 МБ, как у ведущего)
          const max = (kind === 'file' ? 64 : 40) * 1024 * 1024;
          r.on('data', d => {
            got += d.length;
            if (got > max) return end(null);
            bufs.push(d);
          });
          r.on('aborted', () => end(null));
          r.on('error', () => end(null));
          r.on('end', () => {
            if (done) return;
            const b = Buffer.concat(bufs);
            if ((want && b.length !== want) || !b.length || !hashOk(name, b)) return end(null);
            const p = path.join(kind === 'img' ? dirs().IMGDIR : kind === 'file' ? dirs().FILEDIR : dirs().AUDIODIR, name),
              tmp = p + '.tmp-' + process.pid;
            try {
              fs.writeFileSync(tmp, b);
              fs.renameSync(tmp, p);
            } catch (e) {
              /* не сохранилось — отдаем из памяти */
              try {
                fs.unlinkSync(tmp);
              } catch (e2) {
                /* нет файла */
              }
            }
            end(b);
          });
        });
        req.setTimeout(ASSET_IDLE, () => end(null));
        req.on('error', () => end(null));
      } catch (e) {
        end(null);
      }
    });
  }
  return fetchAsset;
}
// произвольный ответ ведущего (папка «Игроки»: список и файл, net-main.js /plib): Buffer или null; 30 с, до 40 МБ
function getRaw(C, q) {
  if (!C.http || !C.ftok) return Promise.resolve(null);
  const url = `${C.http}${q}${q.includes('?') ? '&' : '?'}k=${C.ftok}`;
  return new Promise(res => {
    let done = false,
      req = null;
    const end = v => {
      if (done) return;
      done = true;
      clearTimeout(all);
      try {
        if (req) req.destroy();
      } catch (e) {
        /* уже закрыт */
      }
      res(v);
    };
    const all = setTimeout(() => end(null), 30000);
    try {
      req = (url.startsWith('https') ? https : http).get(url, { headers: { 'bypass-tunnel-reminder': '1' } }, r => {
        if (r.statusCode !== 200) {
          r.resume();
          return end(null);
        }
        const bufs = [];
        let got = 0;
        r.on('data', d => {
          got += d.length;
          if (got > 40 * 1024 * 1024) return end(null);
          bufs.push(d);
        });
        r.on('aborted', () => end(null));
        r.on('error', () => end(null));
        r.on('end', () => end(Buffer.concat(bufs)));
      });
      req.setTimeout(20000, () => end(null));
      req.on('error', () => end(null));
    } catch (e) {
      end(null);
    }
  });
}
module.exports = { makeFetch, getRaw };
