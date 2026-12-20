const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
// Туннели для игры без белого IP: cloudflared (скачивание по кнопке), localtunnel, ngrok; повтор при обрыве
// VTT Workshop © Sardor Isakhodjaev. Вынесено из net-main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeTunnel(X) {
  // ---------- туннели (доступ без белого IP) ----------
  const binDir = () => path.join(X.dirs().DATA, 'bin');
  // SHA-256 файла; по размеру и времени изменения запоминается, чтобы не читать 55 МБ на каждый вопрос
  const shaMemo = new Map();
  function sha256File(p) {
    const s = fs.statSync(p),
      k = p + '|' + s.size + '|' + s.mtimeMs,
      had = shaMemo.get(p);
    if (had && had.k === k) return had.h;
    const h = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    shaMemo.set(p, { k, h });
    return h;
  }
  // скачанный приложением cloudflared годится, только если он совпадает с закрепленным выпуском (X.CF_SHA256):
  // подмененный или прежний файл не запускается, ведущему предложат скачать заново
  const cfLocalOk = p => {
    try {
      return !X.CF_SHA256 || sha256File(p) === X.CF_SHA256;
    } catch (e) {
      return false;
    }
  };
  const cfPath = () => {
    const local = path.join(binDir(), 'cloudflared.exe');
    if (fs.existsSync(local) && cfLocalOk(local)) return local;
    // установлен в системе — тоже годится
    for (const d of String(process.env.PATH || '').split(path.delimiter)) {
      const p = path.join(d, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
      if (d && fs.existsSync(p)) return p;
    }
    return '';
  };
  // скачивание по кнопке пользователя: официальный выпуск Cloudflare на GitHub, с переходами по ссылкам
  const DL_MAX = 200 * 1024 * 1024,
    DL_IDLE = 30000;
  // сколько ждать адрес: cloudflared и localtunnel. Дальше — понятная ошибка и запасной способ (tunnelStart)
  // X.CF_MS, X.LT_MS, X.LT_HOST — только для проверки tun1 (короткие сроки, свой сервер localtunnel)
  const CF_MS = X.CF_MS || 40000,
    LT_MS = X.LT_MS || 25000;
  const SHA_BAD =
    'Скачанный cloudflared не совпал с официальным выпуском Cloudflare (SHA-256). Файл удален и не запускался. Попробуй позже или поставь cloudflared сам с официальной страницы.';
  function download(url, dest, onPct, hops = 0, sha = '') {
    return new Promise((res, rej) => {
      https
        .get(url, { headers: { 'user-agent': 'VTT-Workshop' }, timeout: DL_IDLE }, r => {
          if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops < 6) {
            r.resume();
            return download(new URL(r.headers.location, url).toString(), dest, onPct, hops + 1, sha).then(res, rej);
          }
          if (r.statusCode !== 200) {
            r.resume();
            return rej(new Error('Скачивание: ответ ' + r.statusCode));
          }
          const total = Number(r.headers['content-length']) || 0,
            tmp = dest + '.part',
            f = fs.createWriteStream(tmp),
            hash = crypto.createHash('sha256');
          let got = 0,
            cut = false;
          const drop = () => fs.rmSync(tmp, { force: true });
          r.on('data', d => {
            got += d.length;
            hash.update(d);
            if (got > DL_MAX && !cut) {
              cut = true;
              r.destroy();
              f.destroy();
              setTimeout(drop, 50);
              return rej(new Error('Скачивание: файл слишком большой'));
            }
            if (total) onPct(Math.round((got / total) * 100));
          });
          r.pipe(f);
          f.on('finish', () =>
            f.close(() => {
              if (cut) return;
              if (sha && hash.digest('hex') !== sha) return (drop(), rej(new Error(SHA_BAD)));
              fs.renameSync(tmp, dest);
              res(dest);
            })
          );
          f.on('error', e => (drop(), rej(e)));
        })
        // нет ни байта DL_IDLE мс (на соединении или посреди файла) — скачивание прерывается, недокачанный файл удаляется
        .on('timeout', function () {
          this.destroy(
            new Error('Скачивание прервалось: сервер не отвечает ' + DL_IDLE / 1000 + ' секунд. Проверь интернет и попробуй еще раз')
          );
        })
        .on('error', e => {
          setTimeout(() => {
            try {
              fs.rmSync(dest + '.part', { force: true });
            } catch (er) {
              /* файл еще занят */
            }
          }, 50);
          rej(e);
        });
    });
  }
  async function cfGet() {
    fs.mkdirSync(binDir(), { recursive: true });
    const dest = path.join(binDir(), 'cloudflared.exe');
    await download(X.CF_URL, dest, p => X.ev('cfdl', { pct: p }), 0, X.CF_SHA256 || '');
    // на всякий случай — еще раз по файлу на диске, перед первым запуском
    if (!cfLocalOk(dest)) {
      fs.rmSync(dest, { force: true });
      throw new Error(SHA_BAD);
    }
    return dest;
  }
  function tunnelStop() {
    const t = X.H.tunnel;
    X.H.tunnel = null;
    if (!t) return;
    try {
      if (t.proc) t.proc.kill();
      if (t.lt) t.lt.close();
    } catch (e) {
      /* уже закрыт */
    }
  }
  // localtunnel: постоянный адрес за кампанией (forge-….loca.lt). Одно приглашение на всю кампанию, и после обрыва туннеля
  // игроки переподключаются сами. Адрес занят кем-то еще — сервер localtunnel выдаст случайный, ведущему об этом сказано
  const ltFile = () => path.join(X.dirs().DATA, 'net-lt.json');
  function ltSub() {
    const all = X.readJSON(ltFile(), null) || {},
      k = X.H.campId || '_';
    if (!/^forge-[a-f0-9]{10}$/.test(all[k] || '')) {
      all[k] = 'forge-' + crypto.randomBytes(5).toString('hex');
      X.writeJSON(ltFile(), all);
    }
    return all[k];
  }
  // localtunnel 2.0.2 спрашивает адрес у сервера (localtunnel.me) раз в секунду бесконечно, пока тот не ответит,
  // и close() этот опрос не останавливает: при лежащем сервере (ответ 503) кнопка висела «Открываю доступ…» без конца
  // (замечание автора 20.12.2026). Свой опрос: ответ ждется 10 с, повтор через 2 с, после close() — ни одного запроса
  function ltClient(opts) {
    const Tunnel = require('localtunnel/lib/Tunnel');
    class LtTunnel extends Tunnel {
      _init(cb) {
        const uri = this.opts.host + '/' + (this.opts.subdomain || '?new');
        const again = why => {
          this.why = why;
          if (!this.closed) setTimeout(ask, 2000);
        };
        const ask = () => {
          if (this.closed) return;
          const rq = (/^http:/.test(uri) ? http : https).get(uri, { headers: { accept: 'application/json' }, timeout: 10000 }, r => {
            let body = '';
            r.setEncoding('utf8');
            r.on('data', d => body.length < 65536 && (body += d));
            r.on('end', () => {
              if (this.closed) return;
              let j = null;
              try {
                j = JSON.parse(body);
              } catch (e) {
                /* не JSON — страница ошибки */
              }
              if (r.statusCode === 200 && j && j.url) return cb(null, this._getInfo(j));
              if (r.statusCode < 500 && j && j.message) return cb(new Error(j.message));
              again('сервер localtunnel ответил ' + r.statusCode);
            });
            r.on('error', e => again(e.message));
          });
          rq.on('timeout', () => rq.destroy(new Error('сервер localtunnel не отвечает')));
          rq.on('error', e => again(e.message));
        };
        ask();
      }
    }
    return new LtTunnel(opts);
  }
  // туннель упал сам: localtunnel поднимается заново с тем же адресом (паузы 2, 4, 8 … 60 с, до 8 попыток)
  function tunnelRetry(kind, url) {
    clearTimeout(X.H.tunT);
    const n = (X.H.tunN = (X.H.tunN || 0) + 1);
    if (n > 8 || !X.H.server) {
      X.H.tunN = 0;
      return X.ev('tunlost', { kind });
    }
    if (n === 1) X.ev('tunretry', { kind });
    X.H.tunT = setTimeout(
      () => {
        if (!X.H.server || X.H.tunnel) return;
        tunnelStart(kind, true)
          .then(st => {
            X.H.tunN = 0;
            const now = st.tunnel && st.tunnel.url;
            X.ev('tunback', { kind, url: now || '', changed: !!url && !!now && now !== url });
          })
          .catch(() => tunnelRetry(kind, url));
      },
      Math.min(60000, 2000 * 2 ** (n - 1))
    );
  }
  // кнопка ведущего: выбранный способ, а не вышло — запасной (Cloudflare → localtunnel, localtunnel → Cloudflare, если
  // cloudflared есть). В ответе tunFall — почему не вышло выбранным и чем открыто (текст для ведущего). again — повтор после обрыва: только тот же способ
  async function tunnelStart(kind, again) {
    if (!X.H.server) throw new Error('Сначала запусти сервер');
    if (again) return tunnelOne(kind);
    clearTimeout(X.H.tunT);
    X.H.tunN = 0;
    try {
      return await tunnelOne(kind);
    } catch (e) {
      const alt = kind === 'cloudflare' ? 'localtunnel' : kind === 'localtunnel' && cfPath() ? 'cloudflare' : '';
      if (kind === 'localtunnel' && !alt) throw new Error(e.message + ' Попробуй Cloudflare: он не зависит от сервера localtunnel.');
      if (!alt || !X.H.server || e.message === 'NO_CLOUDFLARED') throw e;
      X.ev('tuntry', { kind: alt, why: e.message });
      try {
        return {
          ...(await tunnelOne(alt)),
          tunFall: e.message + ' Ссылка открыта запасным способом, через ' + (alt === 'cloudflare' ? 'Cloudflare' : 'localtunnel') + '.',
        };
      } catch (e2) {
        throw new Error(
          e.message + ' Запасной способ (' + (alt === 'cloudflare' ? 'Cloudflare' : 'localtunnel') + ') тоже не сработал: ' + e2.message
        );
      }
    }
  }
  function tunnelOne(kind) {
    if (!X.H.server) return Promise.reject(new Error('Сначала запусти сервер'));
    tunnelStop();
    const t = { kind, state: 'запуск', url: '' };
    X.H.tunnel = t;
    const done = url => {
      t.url = url;
      t.state = 'готово';
      X.ev('host', { status: X.hostStatus() });
      return X.hostStatus();
    };
    const fail = (e, rej) => {
      if (X.H.tunnel === t) X.H.tunnel = null;
      X.ev('host', { status: X.hostStatus() });
      rej(e);
    };
    // туннель закрылся сам уже после выдачи адреса: ссылка больше не работает — сказать ведущему
    const lost = () => {
      if (X.H.tunnel !== t) return;
      X.H.tunnel = null;
      X.ev('host', { status: X.hostStatus() });
      if (kind === 'localtunnel' && X.H.server) return tunnelRetry(kind, t.url);
      X.ev('tunlost', { kind });
    };
    return new Promise((res, rej) => {
      if (kind === 'cloudflare') {
        const exe = cfPath();
        if (!exe) return fail(new Error('NO_CLOUDFLARED'), rej);
        let over = false,
          err = '';
        const end = e => {
          if (over || t.url) return;
          over = true;
          clearTimeout(timer);
          try {
            t.proc.kill();
          } catch (er) {
            /* уже закрыт */
          }
          fail(e, rej);
        };
        // последняя строка ошибки cloudflared (уровень ERR) — в сообщение ведущему, без даты и служебных полей
        const errOf = s => {
          const m = s.match(/\bERR\s+(.+)/);
          if (m)
            err = m[1]
              .replace(/\s+\w+=\S+/g, '')
              .trim()
              .slice(0, 160);
        };
        const timer = setTimeout(
          () => end(new Error('Cloudflare не дал адрес за ' + CF_MS / 1000 + ' секунд' + (err ? ' (' + err + ')' : '') + '.')),
          CF_MS
        );
        try {
          t.proc = spawn(exe, ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + X.H.port], { windowsHide: true });
        } catch (e) {
          return end(new Error('Не удалось запустить cloudflared: ' + e.message));
        }
        const look = d => {
          const s = String(d),
            m = s.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
          errOf(s);
          if (m && !t.url && !over) (clearTimeout(timer), res(done(m[0])));
        };
        t.proc.stdout.on('data', look);
        t.proc.stderr.on('data', look);
        // запуск не удался (антивирус, нет прав): без этого обработчика ошибка роняла главный процесс
        t.proc.on('error', e => end(new Error('Не удалось запустить cloudflared: ' + e.message)));
        t.proc.on('exit', () =>
          t.url ? lost() : end(new Error('Cloudflare не дал адрес' + (err ? ': ' + err : ': проверь интернет') + '.'))
        );
        return;
      }
      if (kind === 'localtunnel') {
        const lt = ltClient({ port: X.H.port, subdomain: ltSub(), ...(X.LT_HOST ? { host: X.LT_HOST } : {}) });
        t.lt = lt;
        let over = false;
        const timer = setTimeout(() => {
          if (over) return;
          over = true;
          lt.close();
          fail(new Error('localtunnel не дал адрес за ' + LT_MS / 1000 + ' секунд' + (lt.why ? ' (' + lt.why + ')' : '') + '.'), rej);
        }, LT_MS);
        new Promise((ok, no) => lt.open(e => (e ? no(e) : ok(lt))))
          .then(lt => {
            if (over) return lt.close();
            over = true;
            clearTimeout(timer);
            lt.on('close', lost);
            // ошибка связи туннеля без слушателя уронила бы сетевую часть: закрыть его, дальше — перезапуск
            lt.on('error', () => {
              try {
                lt.close();
              } catch (e) {
                /* уже закрыт */
              }
            });
            res(done(lt.url));
          })
          .catch(e => {
            if (over) return;
            over = true;
            clearTimeout(timer);
            lt.close();
            fail(new Error('localtunnel: ' + e.message), rej);
          });
        return;
      }
      if (kind === 'ngrok') {
        t.proc = spawn('ngrok', ['http', String(X.H.port), '--log', 'stdout', '--log-format', 'json'], {
          windowsHide: true,
          shell: process.platform === 'win32',
        });
        t.proc.on('error', () => fail(new Error('ngrok не найден: установи его и войди в аккаунт (ngrok config add-authtoken …)'), rej));
        t.proc.on('exit', () => t.url && lost());
        t.proc.stdout.on('data', d => {
          for (const line of String(d).split('\n')) {
            try {
              const j = JSON.parse(line);
              if (j.url && /^https:/.test(j.url) && !t.url) res(done(j.url));
              if (j.lvl === 'eror' && !t.url) fail(new Error('ngrok: ' + (j.err || j.msg)), rej);
            } catch (e) {
              /* не JSON */
            }
          }
        });
        setTimeout(() => !t.url && (t.proc.kill(), fail(new Error('ngrok не ответил за 40 секунд'), rej)), 40000);
        return;
      }
      fail(new Error('Неизвестный способ доступа'), rej);
    });
  }
  return { cfPath, download, cfGet, tunnelStop, tunnelStart, sha256File };
}
module.exports = { makeTunnel };
