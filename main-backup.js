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
    X.wfile(r.filePath, JSON.stringify(X.backupData(true)));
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
    return restoreData(e, j, false);
  });
  // Запись данных из копии. Обычный режим — дополнить: свое новее остается. force — вернуться к копии: ее персонажи, макеты
  // и хранилища заменяют текущие; то, чего в копии нет (созданное позже), остается на месте.
  const restoreData = (e, j, force) => {
    let chars = 0,
      tpls = 0,
      tplSkip = 0,
      other = 0;
    // записи без id в копии пропускаются: иначе получился бы файл без имени
    for (const c of j.chars || []) {
      if (!c || !c.id) continue;
      const p = path.join(X.CHARS, X.safeId(c.id) + '.json');
      if (fs.existsSync(p)) {
        const cur = X.readJSON(p);
        if (!force && cur && (cur.updated || '') > (c.updated || '')) continue;
      }
      X.writeJSON(p, c);
      chars++;
    }
    // звуки из копии: недостающие файлы дописываются
    for (const [n, b64] of Object.entries(j.audio || {}))
      if (/^[a-f0-9]{20}\.[a-z0-9]+$/.test(n) && !fs.existsSync(path.join(X.AUDIODIR, n)))
        X.wfile(path.join(X.AUDIODIR, n), Buffer.from(b64, 'base64'));
    for (const [n, b64] of Object.entries(j.files || {}))
      if (X.FILE_RE.test(n) && X.FILE_EXT.includes(n.split('.').pop()) && !fs.existsSync(path.join(X.FILEDIR, n)))
        X.wfile(path.join(X.FILEDIR, n), Buffer.from(String(b64), 'base64'));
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
  ipcMain.handle('bak:restoreFile', (e, name) => {
    if (typeof name !== 'string' || !(X.AUTO_RE.test(name) || X.PRE_RE.test(name))) throw new Error('Нет такой копии');
    const j = X.readJSON(path.join(X.BAK, name));
    if (!j || j.kind !== 'backup') throw new Error('Файл копии не читается');
    X.wfile(path.join(X.BAK, 'before-restore-' + X.bakStamp() + '.json'), JSON.stringify(X.backupData()));
    const old = X.bakFiles(X.PRE_RE);
    while (old.length > 3) fs.unlinkSync(path.join(X.BAK, old.shift()));
    return restoreData(e, j, true);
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
  return {};
}
module.exports = { makeBackup };
