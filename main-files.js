// Файлы данных в главном процессе: атомарная запись (wfile), чтение с распознаванием порчи (readJSON, .bad-копия,
// запасной .bak), запись без повторов (writeJSON), связанные записи одним журналом (txWrite, txReplay), хранилище
// ключ-значение и сборка испорченного оглавления частей заново (kvRead, kvRebuild). Вынесено из main.js (17.12.2026).
// Папки — setDirs (main.js ensureDirs), вынос картинок из текста — setExt (main.js ext).
// VTT Workshop © Sardor Isakhodjaev
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

function makeFiles({ BrowserWindow }) {
  let DATA, CHARS, HIST, TPLS, IMGDIR, AUDIODIR, FILEDIR;
  let ext = s => s;
  // Запись через временный файл и переименование: при сбое или отключении питания старый файл остается целым.
  // Временный файл сбрасывается на диск (fsync) до переименования. На Windows переименование иногда отказывает
  // (EPERM/EBUSY: антивирус или индексатор держат файл) — несколько повторов с паузой; прямая запись — последний выход.
  // счетчики записей и чтений на диск (проверка «лишних перезаписей», net-save-arch.md; IPC dbg:io)
  const IO = { w: 0, wb: 0, r: 0, rb: 0, by: {} };
  // путь → хеш содержимого, записанного writeJSON этим запуском
  const WROTE = new Map();
  const ioKey = p => path.basename(String(p)).replace(/[0-9a-f]{6,}|\d{4,}/gi, '*');
  const wfile = (p, data, enc) => {
    // любая запись мимо writeJSON (перенос, восстановление из копии) — запомненное содержимое больше не верно
    WROTE.delete(p);
    IO.w++;
    IO.wb += data ? data.length || 0 : 0;
    {
      const k = 'w:' + ioKey(p);
      IO.by[k] = (IO.by[k] || 0) + 1;
    }
    const tmp = p + '.tmp-' + process.pid;
    // сбой записи временного файла (например, диск заполнен) — ошибка наружу: старый файл не трогаем
    try {
      const fd = fs.openSync(tmp, 'w');
      try {
        fs.writeFileSync(fd, data, enc);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (e) {
      try {
        fs.unlinkSync(tmp);
      } catch (x) {
        /* временного файла нет */
      }
      throw e;
    }
    try {
      for (let i = 0; ; i++)
        try {
          fs.renameSync(tmp, p);
          break;
        } catch (e) {
          if (i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (i + 1));
        }
    } catch (e) {
      try {
        fs.unlinkSync(tmp);
      } catch (x) {
        /* сбой не мешает работе: остается значение по умолчанию */
      }
      // последний выход — прямая запись поверх файла; прежнее содержимое — рядом (<файл>.bak), если запись оборвется
      try {
        if (fs.existsSync(p)) fs.copyFileSync(p, p + '.bak');
      } catch (x) {
        /* запасной копии не будет */
      }
      fs.writeFileSync(p, data, enc);
    }
  };
  // испорченный файл данных (не JSON): прежде читался молча как «файла нет» — персонаж пропадал из списка, стол кампании
  // читался пустым. Теперь копия файла как был — <файл>.bad-<хеш содержимого> (одна на одно содержимое), и сообщение в окнах
  const BAD_SEEN = new Set();
  function badFile(p, t) {
    const h = crypto.createHash('sha1').update(t).digest('hex').slice(0, 10),
      key = p + '|' + h;
    if (BAD_SEEN.has(key)) return;
    BAD_SEEN.add(key);
    // имя копии — по содержимому: то же испорченное содержимое при следующем запуске второй копии не дает
    let copy = p + '.bad-' + h;
    try {
      if (!fs.existsSync(copy)) fs.copyFileSync(p, copy);
    } catch (e) {
      copy = '';
    }
    console.error('readJSON: файл не читается', p, copy);
    const text = `Файл данных «${path.basename(p)}» поврежден и не читается${copy ? `: копия как был — «${path.basename(copy)}» в папке данных` : ''}. Данные можно вернуть из автокопии (Настройки → Данные)`;
    setTimeout(() => {
      for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('net:ev', { text, type: 'datawarn' });
    }, 3000);
  }
  const readJSON = (p, d = null) => {
    let t;
    try {
      t = fs.readFileSync(p, 'utf8');
    } catch (e) {
      return d;
    }
    IO.r++;
    IO.rb += t.length;
    const k = 'r:' + ioKey(p);
    IO.by[k] = (IO.by[k] || 0) + 1;
    try {
      const v = JSON.parse(t);
      if (CORRUPT.size) CORRUPT.delete(path.resolve(String(p)));
      return v;
    } catch (e) {
      // пустой файл — как прежде, без сообщения (запись еще не дошла до диска)
      // только файлы своей папки данных (не выбранный пользователем файл для импорта)
      if (
        t.trim() &&
        DATA &&
        path
          .resolve(String(p))
          .toLowerCase()
          .startsWith(path.resolve(DATA).toLowerCase() + path.sep)
      ) {
        badFile(p, t);
        CORRUPT.add(path.resolve(String(p)));
        // прежнее содержимое после прямой записи (wfile, последний выход) — <файл>.bak: лучше прежнее, чем пусто
        // (аудит «с пристрастием», п. 14; внешний аудит 2, п. 7)
        try {
          return JSON.parse(fs.readFileSync(p + '.bak', 'utf8'));
        } catch (x) {
          /* запасной копии нет */
        }
      }
      return d;
    }
  };
  // пути испорченных файлов данных этого запуска (kvRead собирает оглавление заново по частям)
  const CORRUPT = new Set();
  // запись данных: то же содержимое, что уже записано этим запуском, на диск второй раз не пишется
  // (сохранение без изменений — частый случай: стол, настройки, «+/−» туда и обратно); WROTE — выше, у wfile
  const writeJSON = (p, v) => {
    const s = ext(JSON.stringify(v)),
      h = crypto.createHash('sha1').update(s).digest('base64');
    if (WROTE.get(p) === h && fs.existsSync(p)) return false;
    // первая запись файла за запуск: на диске может лежать то же самое
    if (!WROTE.has(p))
      try {
        if (fs.readFileSync(p, 'utf8') === s) {
          WROTE.set(p, h);
          return false;
        }
      } catch (e) {
        /* файла еще нет */
      }
    wfile(p, s);
    WROTE.set(p, h);
    return true;
  };
  // ---------- связанные записи одной операцией (журнал) ----------
  // Передача вещи, «положить в общий инвентарь», оглавление и части стола или лора — это несколько файлов. Каждый
  // пишется атомарно (wfile), но сбой между ними оставлял бы вещь у обоих или сцену без оглавления (внешний аудит 2,
  // пп. 1 и 4; аудит «с пристрастием», п. 9). Поэтому: сначала журнал tx/tx-<время>.json со всем новым содержимым
  // (атомарно, со сбросом на диск), потом файлы по порядку, потом журнал удаляется. Журнал, оставшийся после сбоя,
  // при следующем запуске дописывается до конца (txReplay): все файлы операции — новые, а не часть новых.
  // Удаления — последними: оглавление никогда не ссылается на уже удаленную часть
  const sha1b = t => crypto.createHash('sha1').update(t).digest('base64');
  const txRoots = () => [DATA, CHARS, HIST, TPLS].filter(Boolean).map(d => path.resolve(d).toLowerCase() + path.sep);
  const txOk = p => txRoots().some(r => path.resolve(String(p)).toLowerCase().startsWith(r));
  function txApply(ops) {
    for (const o of ops)
      if (o.t === null) {
        WROTE.delete(o.p);
        try {
          fs.unlinkSync(o.p);
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
      } else {
        const h = sha1b(o.t);
        if (WROTE.get(o.p) === h && fs.existsSync(o.p)) continue;
        wfile(o.p, o.t);
        WROTE.set(o.p, h);
      }
  }
  const txDir = () => path.join(DATA, 'tx');
  // ops: [{ p — путь, t — текст или null (удалить) }]
  function txWrite(ops) {
    ops = ops.filter(o => o && o.p && (o.t === null ? fs.existsSync(o.p) : !(WROTE.get(o.p) === sha1b(o.t) && fs.existsSync(o.p))));
    if (ops.length < 2) return (txApply(ops), ops.length);
    fs.mkdirSync(txDir(), { recursive: true });
    const j = path.join(txDir(), 'tx-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.json');
    wfile(j, JSON.stringify({ at: new Date().toISOString(), ops }));
    // проверка sv2: сбой сразу после журнала, если в операции есть путь с этой строкой
    if (process.env.VTT_TX_CRASH && ops.some(o => o.p.includes(process.env.VTT_TX_CRASH))) process.reallyExit(91);
    txApply(ops);
    try {
      fs.unlinkSync(j);
    } catch (e) {
      /* удалится при следующем запуске (журнал применится повторно — тем же содержимым) */
    }
    return ops.length;
  }
  // при запуске: недописанные операции — до конца
  function txReplay() {
    let names = [];
    try {
      names = fs
        .readdirSync(txDir())
        .filter(f => /^tx-.*\.json$/.test(f))
        .sort();
    } catch (e) {
      return 0;
    }
    let n = 0;
    for (const f of names) {
      const fp = path.join(txDir(), f);
      let J = null;
      try {
        J = JSON.parse(fs.readFileSync(fp, 'utf8'));
      } catch (e) {
        // журнал не дописан (сбой во время записи самого журнала): файлы операции еще не трогали
        try {
          fs.renameSync(fp, fp + '.bad');
        } catch (x) {
          /* останется */
        }
        continue;
      }
      const ops = (Array.isArray(J && J.ops) ? J.ops : []).filter(
        o => o && typeof o.p === 'string' && (o.t === null || typeof o.t === 'string') && txOk(o.p)
      );
      try {
        txApply(ops);
        fs.unlinkSync(fp);
        n++;
      } catch (e) {
        console.error('txReplay', f, e);
      }
    }
    if (n) console.log('txReplay: дописано операций', n);
    return n;
  }
  // временные файлы записей прошлых запусков (.tmp-<pid>): после сбоя их никто не убирал (аудит «с пристрастием», п. 14)
  function tmpSweep() {
    for (const d of [DATA, CHARS, IMGDIR, AUDIODIR, FILEDIR, HIST, TPLS, txDir()]) {
      let names = [];
      try {
        names = fs.readdirSync(d);
      } catch (e) {
        continue;
      }
      for (const f of names) {
        const m = /\.tmp-(\d+)$/.exec(f);
        if (!m || Number(m[1]) === process.pid) continue;
        try {
          const fp = path.join(d, f);
          if (Date.now() - fs.statSync(fp).mtimeMs > 60000) fs.unlinkSync(fp);
        } catch (e) {
          /* занят — в следующий раз */
        }
      }
    }
  }
  // файл хранилища ключ-значение. Ключ только из безопасных знаков — как раньше; иначе (двоеточие, кириллица) — base64url,
  // чтобы разные ключи не попадали в один файл («cal:Кампания А» и «cal:Кампания Б» раньше оба давали store-cal.json).
  // Старый файл читается, пока новый не записан.
  const kvName = k => (/^[A-Za-z0-9_-]+$/.test(String(k)) ? String(k) : 'x-' + Buffer.from(String(k), 'utf8').toString('base64url'));
  const kvPath = k => path.join(DATA, 'store-' + kvName(k) + '.json');
  // старое имя файла ключа (до base64url) или null, если старый файл нельзя считать своим:
  // у ключей с кириллицей старые файлы общие (store-cal.json) и смешали бы разные кампании; ключ «cal:» (без кампании)
  // давал тот же общий store-cal.json — после двоеточия от него ничего не оставалось
  const kvOld = k => {
    k = String(k);
    if (/[^\x20-\x7e]/.test(k)) return null;
    const i = k.indexOf(':');
    if (i >= 0 && !k.slice(i + 1).replace(/[^a-zA-Z0-9_-]/g, '')) return null;
    const old = path.join(DATA, 'store-' + k.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
    return old !== kvPath(k) ? old : null;
  };
  // Части хранилища (Parts: оглавление «ключ» и части «ключ-<id>») по файлам папки данных: id частей по порядку записи.
  // Нужны, когда оглавление испорчено: прежде оно читалось пустым, и первая же запись оставляла в нем одну новую часть —
  // прежние книги лора и сцены стола пропадали из приложения, хотя их файлы оставались (аудит «с пристрастием», п. 4)
  function kvKeys() {
    const out = [];
    let names = [];
    try {
      names = fs.readdirSync(DATA);
    } catch (e) {
      return out;
    }
    for (const f of names) {
      const m = /^store-(.+)\.json$/.exec(f);
      if (!m) continue;
      let k = m[1];
      if (k.startsWith('x-'))
        try {
          k = Buffer.from(k.slice(2), 'base64url').toString('utf8');
        } catch (e) {
          continue;
        }
      out.push({ k, f });
    }
    return out;
  }
  function kvPartsScan(key) {
    const pre = String(key) + '-',
      got = [];
    for (const { k, f } of kvKeys()) {
      if (!k.startsWith(pre)) continue;
      const id = k.slice(pre.length),
        fp = path.join(DATA, f),
        v = readJSON(fp, null);
      if (v && typeof v === 'object' && !Array.isArray(v.parts) && String(v.id) === id) {
        let t = 0;
        try {
          t = fs.statSync(fp).mtimeMs;
        } catch (e) {
          /* время неизвестно */
        }
        got.push({ id: v.id, t });
      }
    }
    return got.sort((a, b) => a.t - b.t).map(x => x.id);
  }
  // испорченное оглавление → собранное заново: прежнее из .bak (если есть) и все части, что лежат файлами.
  // Список кампаний стола («tables», table-store.js) — по хранилищам кампаний «table-c-<кампания>»
  function kvRebuild(k, v) {
    if (String(k) === 'tables') {
      const camps = kvKeys()
        .map(x => /^table-c-(.+)$/.exec(x.k))
        .filter(Boolean)
        .map(m => (m[1] === 'none' ? '' : m[1]))
        .filter(c => {
          const ix = readJSON(kvPath('table-c-' + (c || 'none')), null);
          return ix && Array.isArray(ix.parts);
        });
      const o = v && typeof v === 'object' ? v : { v: 1, camp: '', shared: {} };
      return { ...o, v: 1, camps: [...new Set([...(o.camps || []), ...camps])], rebuilt: new Date().toISOString() };
    }
    const ids = kvPartsScan(k);
    if (!ids.length) return v;
    const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const prev = (Array.isArray(o.parts) ? o.parts : []).filter(id => ids.includes(id));
    return { ...o, parts: [...prev, ...ids.filter(id => !prev.includes(id))], rebuilt: new Date().toISOString() };
  }
  // null в файле нового имени — «удалено»: старый файл не трогается, но и не читается
  const kvRead = (k, d) => {
    const p = kvPath(k);
    if (fs.existsSync(p)) {
      let v = readJSON(p, d);
      if (CORRUPT.has(path.resolve(p))) {
        const r = kvRebuild(k, v === d ? null : v);
        if (r && r !== v) {
          // собранное оглавление пишется сразу (испорченный файл остается копией .bad-<хеш>)
          try {
            writeJSON(p, r);
            CORRUPT.delete(path.resolve(p));
          } catch (e) {
            /* запишется со следующей записью ключа */
          }
          v = r;
        }
      }
      return v === null ? d : v;
    }
    const old = kvOld(k);
    if (!old || !fs.existsSync(old)) return d;
    // старый файл переносится под новое имя; сам он остается (его могли читать прежние версии)
    try {
      wfile(p, fs.readFileSync(old, 'utf8'));
    } catch (e) {
      /* перенос повторится при следующем чтении */
    }
    return readJSON(old, d);
  };
  // файл картинки, звука или вложения взят повторно (тот же хеш): время — сейчас, иначе уборка без ссылок (файлы старше
  // суток) могла удалить его до первой записи данных со ссылкой (аудит «с пристрастием», п. 7)
  function touch(p) {
    try {
      const t = new Date();
      fs.utimesSync(p, t, t);
    } catch (e) {
      /* только для чтения — не страшно */
    }
  }
  // Кто что читал и писал (окна): часть хранилища (книга лора, сцена), которую другое окно записало после того, как это
  // окно ее прочитало, при записи из этого окна не пропадает молча — ее версия остается копией <файл>.other и окну
  // сообщение (аудит «с пристрастием», п. 8: «Перечитать» отложено, а правка в этом окне продолжается)
  const lastW = new Map(), // путь → { wc, t }
    lastR = new Map(); // wc|путь → t
  let tick = 0;
  const kvSeen = (wc, p) => lastR.set(wc + '|' + p, ++tick);
  function kvGuard(wc, p, win) {
    const w = lastW.get(p),
      r = lastR.get(wc + '|' + p);
    lastW.set(p, { wc, t: ++tick });
    lastR.set(wc + '|' + p, tick);
    if (!w || w.wc === wc || !r || w.t < r || !fs.existsSync(p)) return;
    try {
      fs.copyFileSync(p, p + '.other');
      const text = `Книгу или сцену «${path.basename(p)}» поменяли в другом окне, а здесь записана своя правка поверх: версия другого окна сохранена рядом (${path.basename(p)}.other в папке данных)`;
      if (win && !win.isDestroyed()) win.send('net:ev', { text, type: 'datawarn' });
    } catch (e) {
      /* копии не будет */
    }
  }
  // ключи хранилища с видом самого окна (место, размер, открытый раздел): другим окнам из-за них перечитывать нечего
  const KV_VIEW = /^(ui-view|home:ui|lore:ui|lore-win|journal-win|cheat-win|book-frame|chat-in-h|chat-vis|rollPop|upd)$/;
  return {
    KV_VIEW,
    kvSeen,
    kvGuard,
    touch,
    setDirs(o) {
      ({ DATA, CHARS, HIST, TPLS, IMGDIR, AUDIODIR, FILEDIR } = o);
    },
    setExt(f) {
      ext = f;
    },
    IO,
    WROTE,
    wfile,
    badFile,
    readJSON,
    CORRUPT,
    writeJSON,
    txWrite,
    txReplay,
    tmpSweep,
    kvName,
    kvPath,
    kvOld,
    kvRead,
    kvKeys,
    kvPartsScan,
    kvRebuild,
  };
}
module.exports = { makeFiles };
