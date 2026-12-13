const path = require('path');
const fs = require('fs');
const { BrowserWindow, dialog, ipcMain } = require('electron');
// Библиотека иконок пользователя: userData/icons/<раздел>/, список в index.json (IPC ico:*)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeIcons(X) {
  // библиотека иконок: файлы в userData/icons/<раздел>/, список в index.json
  const ICO = path.join(X.DATA, 'icons'),
    ICOIX = path.join(ICO, 'index.json');
  const icoRead = () => {
    fs.mkdirSync(ICO, { recursive: true });
    return X.readJSON(ICOIX, []);
  };
  const icoWrite = l => X.wfile(ICOIX, JSON.stringify(l));
  // имя раздела иконок: без запрещенных знаков и без точек и пробелов по краям («..» вывело бы из папки иконок)
  const icoSafe = n =>
    String(n || '')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 80) || 'Разное';
  const IMG = /\.(png|jpe?g|webp|gif|svg)$/i;
  ipcMain.handle('ico:list', () => ({ base: require('url').pathToFileURL(ICO).href + '/', icons: icoRead() }));
  ipcMain.handle('ico:import', async (e, kind) => {
    const r = await dialog.showOpenDialog(
      BrowserWindow.fromWebContents(e.sender),
      kind === 'folder'
        ? { properties: ['openDirectory'] }
        : {
            filters: [{ name: 'Архив или картинки', extensions: ['zip', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
            properties: ['openFile', 'multiSelections'],
          }
    );
    if (r.canceled || !r.filePaths.length) return null;
    const list = icoRead(),
      have = new Set(list.map(i => i.file));
    let added = 0;
    const put = (rel, buf, cat) => {
      cat =
        String(cat || 'Разное')
          .trim()
          .slice(0, 80) || 'Разное';
      const dir = icoSafe(cat),
        name = icoSafe(path.basename(rel));
      let file = dir + '/' + name,
        k = 1;
      while (have.has(file)) file = dir + '/' + k++ + '_' + name;
      fs.mkdirSync(path.join(ICO, dir), { recursive: true });
      X.wfile(path.join(ICO, file), buf);
      have.add(file);
      list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file, cat, name: name.replace(IMG, '') });
      added++;
    };
    for (const fp of r.filePaths) {
      if (/\.zip$/i.test(fp)) {
        const Z = new (require('adm-zip'))(fp),
          ents = Z.getEntries();
        let map = null;
        const ix = ents.find(x => /(^|\/)vtt-icons\.json$/.test(x.entryName));
        if (ix) {
          try {
            map = Object.fromEntries(JSON.parse(ix.getData().toString('utf8')).icons.map(i => [i.file, i.cat]));
          } catch (er) {
            /* сбой не мешает работе: остается значение по умолчанию */
          }
        }
        ents
          .filter(x => !x.isDirectory && IMG.test(x.entryName))
          .forEach(x => {
            const parts = x.entryName.split('/');
            const cat = (map && map[x.entryName]) || (parts.length > 1 ? parts[parts.length - 2] : 'Разное');
            put(x.entryName, x.getData(), cat);
          });
      } else if (fs.statSync(fp).isDirectory()) {
        const walk = d =>
          fs.readdirSync(d, { withFileTypes: true }).forEach(x => {
            const f = path.join(d, x.name);
            if (x.isDirectory()) walk(f);
            else if (IMG.test(x.name))
              put(x.name, fs.readFileSync(f), path.basename(d) === path.basename(fp) ? 'Разное' : path.basename(d));
          });
        walk(fp);
      } else if (IMG.test(fp)) put(path.basename(fp), fs.readFileSync(fp), 'Свои');
    }
    icoWrite(list);
    return { added, total: list.length };
  });
  ipcMain.handle('ico:update', (_, id, patch) => {
    const l = icoRead(),
      i = l.find(x => x.id === id);
    if (!i) return false;
    if (patch.cat && patch.cat !== i.cat) {
      const cat = String(patch.cat).trim().slice(0, 80),
        dir = icoSafe(cat),
        nf = dir + '/' + path.basename(i.file);
      fs.mkdirSync(path.join(ICO, dir), { recursive: true });
      try {
        fs.renameSync(path.join(ICO, i.file), path.join(ICO, nf));
        i.file = nf;
      } catch (er) {
        /* сбой не мешает работе: остается значение по умолчанию */
      }
      i.cat = cat;
    }
    if (patch.name) i.name = patch.name;
    icoWrite(l);
    return i;
  });
  ipcMain.handle('ico:delete', (_, id) => {
    const l = icoRead(),
      i = l.find(x => x.id === id);
    if (!i) return false;
    try {
      fs.unlinkSync(path.join(ICO, i.file));
    } catch (er) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    icoWrite(l.filter(x => x !== i));
    return true;
  });
  ipcMain.handle('ico:clear', () => {
    fs.rmSync(ICO, { recursive: true, force: true });
    return true;
  });
  return {};
}
module.exports = { makeIcons };
