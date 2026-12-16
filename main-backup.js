const { BrowserWindow, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
// Резервные копии и автокопии, возврат из копии, история версий персонажа (IPC bak:*, hist:*)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeBackup(X) {
  ipcMain.handle('bak:make', async e => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: X.savePath('VTT Workshop копия ' + new Date().toISOString().slice(0, 10) + '.json', { kind: 'backup' }),
      filters: [{ name: 'Резервная копия', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    const out = X.backupData(true);
    out.dirs = packDirs();
    X.wfile(r.filePath, JSON.stringify(out));
    return r.filePath;
  });
  ipcMain.handle('bak:restore', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: X.BAK,
      filters: [{ name: 'Резервная копия', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const j = X.readJSON(r.filePaths[0]);
    if (!j || j.kind !== 'backup') throw new Error('Это не резервная копия VTT Workshop');
    await othersFlush(e);
    const res = restoreData(e, j, false);
    othersReload(e);
    return res;
  });
  // возврат из копии при нескольких окнах (аудит сохранения 17.12.2026, п. 7): остальные окна сначала дописывают свое,
  // после возврата перезагружаются — иначе данные из их памяти (партия, чат, звук, экран ведущего) легли бы поверх
  // возвращенных. Свое окно перезагружается само (app/backups.js)
  const others = e => [...(X.appWins || [])].filter(w => !w.isDestroyed() && w.webContents.id !== e.sender.id);
  const othersFlush = e => Promise.all(others(e).map(w => X.askFlush(w, 2000)));
  const othersReload = e => {
    for (const w of others(e))
      try {
        w.webContents.reload();
      } catch (err) {
        /* окно закрылось */
      }
  };
  // ручная копия: и свои значки, пакеты (homebrew) и установленные системы — файлами (внешний аудит 2, п. 6).
  // Ключ — путь от папки данных; при возврате дописываются только недостающие файлы
  const DIRS = ['icons', 'homebrew', 'systems'],
    DIR_FILE_MAX = 64 * 1024 * 1024,
    DIR_ALL_MAX = 512 * 1024 * 1024;
  function packDirs() {
    const out = {};
    let all = 0;
    const walk = (rel, d) => {
      if (d > 8) return;
      let names = [];
      try {
        names = fs.readdirSync(path.join(X.DATA, rel), { withFileTypes: true });
      } catch (e) {
        return;
      }
      for (const n of names) {
        const r2 = rel + '/' + n.name;
        if (n.isDirectory()) walk(r2, d + 1);
        else if (n.isFile() && !/\.tmp-\d+$/.test(n.name))
          try {
            const st = fs.statSync(path.join(X.DATA, r2));
            if (st.size > DIR_FILE_MAX || all + st.size > DIR_ALL_MAX) continue;
            all += st.size;
            out[r2] = fs.readFileSync(path.join(X.DATA, r2)).toString('base64');
          } catch (e) {
            /* не читается — пропустить */
          }
      }
    };
    for (const d of DIRS) walk(d, 0);
    return out;
  }
  function unpackDirs(dirs) {
    let n = 0;
    for (const [rel, b64] of Object.entries(dirs || {})) {
      const parts = String(rel).split('/');
      if (!DIRS.includes(parts[0]) || parts.some(x => !x || x === '.' || x === '..')) continue;
      const p = path.join(X.DATA, ...parts);
      if (fs.existsSync(p)) continue;
      try {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        X.wfile(p, Buffer.from(String(b64), 'base64'));
        n++;
      } catch (e) {
        /* не записалось — пропустить */
      }
    }
    return n;
  }
  // лист без служебных полей — сравнить содержимое
  const slim = c => {
    const o = { ...c };
    for (const k of ['updated', 'rev', 'netHost', 'netDirty', 'netRun']) delete o[k];
    return o;
  };
  const histPush = (ch, note) => {
    try {
      const L = histRead(ch.id),
        o = { ...ch };
      for (const k of ['updated', 'netHost', 'netDirty']) delete o[k];
      L.push({
        id: require('crypto').randomBytes(6).toString('hex'),
        t: Date.now(),
        kind: 'manual',
        note,
        name: ch.name || '',
        j: JSON.stringify(o),
      });
      X.writeJSON(path.join(X.HIST, X.safeId(ch.id) + '.json'), L.slice(-30));
    } catch (e) {
      console.error('histPush', e);
    }
  };
  // Запись данных из копии. Обычный режим — дополнить: свое новее остается. force — вернуться к копии: ее персонажи, макеты
  // и хранилища заменяют текущие; то, чего в копии нет (созданное позже), остается на месте.
  const restoreData = (e, j, force) => {
    let chars = 0,
      tpls = 0,
      tplSkip = 0,
      other = 0;
    // записи без id в копии пропускаются: иначе получился бы файл без имени
    for (const c0 of j.chars || []) {
      if (!c0 || !c0.id) continue;
      let c = c0;
      const p = path.join(X.CHARS, X.safeId(c.id) + '.json');
      if (fs.existsSync(p)) {
        const cur = X.readJSON(p);
        if (!force && cur && (cur.updated || '') > (c.updated || '')) continue;
        // текущая версия — в историю листа; номер версии не идет назад: в сетевой игре у игроков иначе начались бы
        // ложные конфликты (аудит «с пристрастием», п. 15)
        if (cur && JSON.stringify(slim(cur)) !== JSON.stringify(slim(c))) {
          histPush(cur, 'Перед возвратом из резервной копии');
          c = { ...c, rev: Math.max(Number(c.rev) || 0, Number(cur.rev) || 0) + 1 };
        }
      }
      X.writeJSON(p, c);
      chars++;
    }
    // история версий персонажей из копии: недостающие снимки дописываются (по id снимка), не больше 30
    for (const [id, L] of Object.entries(j.history || {})) {
      if (!Array.isArray(L)) continue;
      const cur = histRead(id),
        have = new Set(cur.map(x => x.id)),
        add = L.filter(x => x && x.j && x.id && !have.has(x.id));
      if (!add.length) continue;
      const all = [...cur, ...add].sort((a, b) => (Number(a.t) || 0) - (Number(b.t) || 0)).slice(-30);
      X.writeJSON(path.join(X.HIST, X.safeId(id) + '.json'), all);
      other++;
    }
    // звуки из копии: недостающие файлы дописываются
    for (const [n, b64] of Object.entries(j.audio || {}))
      if (/^[a-f0-9]{20}\.[a-z0-9]+$/.test(n) && !fs.existsSync(path.join(X.AUDIODIR, n)))
        X.wfile(path.join(X.AUDIODIR, n), Buffer.from(b64, 'base64'));
    for (const [n, b64] of Object.entries(j.files || {}))
      if (X.FILE_RE.test(n) && X.FILE_EXT.includes(n.split('.').pop()) && !fs.existsSync(path.join(X.FILEDIR, n)))
        X.wfile(path.join(X.FILEDIR, n), Buffer.from(String(b64), 'base64'));
    if (j.dirs) other += unpackDirs(j.dirs);
    // такой шаблон уже есть — остается свой, если только копия не новее (по полю updated; без него — свой)
    for (const t of j.templates || []) {
      if (!t || !t.id) continue;
      const p = path.join(X.TPLS, X.safeId(t.id) + '.json');
      if (fs.existsSync(p)) {
        const cur = X.readJSON(p);
        if (!force && cur && !(t.updated && t.updated > (cur.updated || ''))) {
          tplSkip++;
          continue;
        }
      }
      X.writeJSON(p, t);
      tpls++;
    }
    if (Array.isArray(j.fragments) && j.fragments.length) {
      const cur = X.readJSON(X.FRAG, []);
      const ids = new Set(cur.map(f => f.id)),
        add = j.fragments.filter(f => !ids.has(f.id));
      if (force) {
        const got = new Set(j.fragments.map(f => f.id));
        X.wfile(X.FRAG, JSON.stringify([...j.fragments, ...cur.filter(f => !got.has(f.id))]));
        other++;
      } else if (add.length) {
        X.wfile(X.FRAG, JSON.stringify([...cur, ...add]));
        other++;
      }
    }
    for (const [k, v] of Object.entries(j.store || {})) {
      const p = path.join(X.DATA, 'store-' + X.safeId(k) + '.json');
      if (force && fs.existsSync(p)) {
        // оглавление хранилища частями: книги и сцены, созданные после копии, остаются в списке
        const now = X.readJSON(p),
          keep = v && Array.isArray(v.parts) && now && Array.isArray(now.parts) ? now.parts.filter(id => !v.parts.includes(id)) : [];
        X.writeJSON(p, keep.length ? { ...v, parts: [...v.parts, ...keep] } : v);
        other++;
        continue;
      }
      if (!fs.existsSync(p)) {
        X.writeJSON(p, v);
        other++;
        continue;
      }
      // оглавление хранилища частями: недостающие книги и сцены из копии дописываются в список
      const cur = X.readJSON(p);
      if (v && Array.isArray(v.parts) && cur && Array.isArray(cur.parts)) {
        const add = v.parts.filter(id => !cur.parts.includes(id));
        if (add.length) {
          cur.parts.push(...add);
          X.writeJSON(p, cur);
          other++;
        }
      }
    }
    // счетчик записей — только если что-то записано: тогда другие окна перечитают данные
    if (chars || tpls || other) X.wrote(e);
    return { chars, tpls, tplSkip };
  };
  // автокопии: список, копия сейчас, возврат к копии (перед ним — копия текущего состояния, остаются три последние), папка
  ipcMain.handle('bak:list', () =>
    fs
      .readdirSync(X.BAK)
      .filter(f => X.AUTO_RE.test(f) || X.PRE_RE.test(f))
      .map(f => {
        const st = fs.statSync(path.join(X.BAK, f));
        return { name: f, size: st.size, t: st.mtimeMs, auto: X.AUTO_RE.test(f) };
      })
      .sort((a, b) => b.t - a.t)
  );
  ipcMain.handle('bak:auto', () => X.autoBackup(true));
  ipcMain.handle('bak:restoreFile', async (e, name) => {
    if (typeof name !== 'string' || !(X.AUTO_RE.test(name) || X.PRE_RE.test(name))) throw new Error('Нет такой копии');
    const j = X.readJSON(path.join(X.BAK, name));
    if (!j || j.kind !== 'backup') throw new Error('Файл копии не читается');
    // остальные окна дописывают свое до копии текущего состояния: в ней должно быть и недописанное
    await othersFlush(e);
    X.wfile(path.join(X.BAK, 'before-restore-' + X.bakStamp() + '.json'), JSON.stringify(X.backupData(false, true)));
    // копий «перед возвратом» — 10 (прежде 3: четыре возврата подряд стирали снимок того, что было до первого;
    // аудит «с пристрастием», п. 15)
    const old = X.bakFiles(X.PRE_RE);
    while (old.length > 10) fs.unlinkSync(path.join(X.BAK, old.shift()));
    const res = restoreData(e, j, true);
    othersReload(e);
    return res;
  });
  ipcMain.handle('bak:openDir', () => shell.openPath(X.BAK));
  // история версий персонажа: userData/history/<id>.json (картинки — ссылками, как в остальных данных)
  ipcMain.handle('hist:get', (_, id) => X.readJSON(path.join(X.HIST, X.safeId(id) + '.json'), []) || []);
  ipcMain.handle('hist:set', (_, id, list) => {
    const p = path.join(X.HIST, X.safeId(id) + '.json');
    if (!Array.isArray(list) || !list.length) {
      try {
        fs.unlinkSync(p);
      } catch (err) {
        /* файла уже нет */
      }
      return true;
    }
    X.writeJSON(p, list.slice(-30));
    return true;
  });
  // одна запись — к тому, что на диске (а не весь список из памяти окна): снимки, которые дописала сеть
  // (net-main.js histAdd: версия игрока, правка поверх правки игрока), не стираются (аудит сохранения 17.12.2026, п. 1).
  // Ответ — список с диска после записи
  const histRead = id => (X.readJSON(path.join(X.HIST, X.safeId(id) + '.json'), []) || []).filter(x => x && x.j);
  ipcMain.handle('hist:add', (_, id, v) => {
    if (!v || typeof v !== 'object' || typeof v.j !== 'string') return histRead(id);
    const L = histRead(id);
    // тот же снимок подряд не повторяется (кроме сохраненного вручную)
    if (!(L.length && L[L.length - 1].j === v.j && v.kind !== 'manual')) {
      L.push(v);
      X.writeJSON(path.join(X.HIST, X.safeId(id) + '.json'), L.slice(-30));
    }
    return L.slice(-30);
  });
  ipcMain.handle('hist:del', (_, id, verId) => {
    const L = histRead(id).filter(x => x.id !== verId),
      p = path.join(X.HIST, X.safeId(id) + '.json');
    if (L.length) X.writeJSON(p, L);
    else
      try {
        fs.unlinkSync(p);
      } catch (err) {
        /* файла уже нет */
      }
    return L;
  });
  return {};
}
module.exports = { makeBackup };
