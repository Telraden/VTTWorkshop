const path = require('path');
const fs = require('fs');
const { BrowserWindow, dialog, ipcMain } = require('electron');
// Лор: импорт Markdown (хранилище Obsidian — папка, выгрузка Notion — архив .zip, отдельные файлы .md) и выгрузка лора
// архивом .zip (Markdown, картинки, файл книги). Разбор Markdown — в окне (app/lore-io.js); здесь только файлы.
// IPC lore:mdPick, lore:zipSave. VTT Workshop © Sardor Isakhodjaev
const MD = /\.(md|markdown)$/i,
  IMG = /\.(png|jpe?g|webp|gif)$/i,
  MAX_MD = 3000,
  MAX_MD_SIZE = 4 * 1024 * 1024,
  MAX_IMG_SIZE = 8 * 1024 * 1024,
  MAX_IMG_ALL = 150 * 1024 * 1024;
const mime = n => 'image/' + (n.split('.').pop().toLowerCase() === 'jpg' ? 'jpeg' : n.split('.').pop().toLowerCase());
function makeLoreIo(X) {
  // сбор файлов: md — текстом, картинки — data:URL (при записи книги они уйдут в userData/images, как всякая картинка)
  function collector() {
    const out = { files: [], imgs: {}, skipped: 0, imgBytes: 0 };
    out.add = (rel, buf) => {
      rel = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
      if (MD.test(rel)) {
        if (out.files.length >= MAX_MD || buf.length > MAX_MD_SIZE) return out.skipped++;
        out.files.push({ rel, text: buf.toString('utf8').replace(/^﻿/, '') });
      } else if (IMG.test(rel)) {
        if (buf.length > MAX_IMG_SIZE || out.imgBytes + buf.length > MAX_IMG_ALL) return out.skipped++;
        out.imgBytes += buf.length;
        out.imgs[rel] = `data:${mime(rel)};base64,` + buf.toString('base64');
      }
    };
    return out;
  }
  // архив: внутри выгрузки Notion бывают архивы частей (Part-1.zip) — они разбираются тоже (один уровень)
  function readZip(fp, c, depth = 0) {
    const Z = new (require('adm-zip'))(fp);
    for (const e of Z.getEntries()) {
      if (e.isDirectory) continue;
      if (/\.zip$/i.test(e.entryName) && depth < 1) {
        const tmp = path.join(require('os').tmpdir(), 'vtt-lore-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.zip');
        try {
          fs.writeFileSync(tmp, e.getData());
          readZip(tmp, c, depth + 1);
        } finally {
          try {
            fs.unlinkSync(tmp);
          } catch (er) {
            /* временный файл уже убран */
          }
        }
      } else if (MD.test(e.entryName) || IMG.test(e.entryName)) c.add(e.entryName, e.getData());
    }
  }
  function readDir(dir, c) {
    const walk = (d, rel, depth) => {
      let L = [];
      try {
        L = fs.readdirSync(d, { withFileTypes: true });
      } catch (er) {
        return;
      }
      for (const n of L) {
        // служебные папки хранилища Obsidian и корзина
        if (n.name.startsWith('.') || n.name === 'node_modules') continue;
        const p = path.join(d, n.name),
          r = rel ? rel + '/' + n.name : n.name;
        if (n.isDirectory()) {
          if (depth < 8) walk(p, r, depth + 1);
        } else if (MD.test(n.name) || IMG.test(n.name)) {
          try {
            c.add(r, fs.readFileSync(p));
          } catch (er) {
            c.skipped++;
          }
        }
      }
    };
    // пути — от самой папки (с ее именем), как у выбора папки в браузере: общая верхняя папка снимается в окне
    walk(dir, path.basename(dir), 0);
  }
  // kind: folder — папка (хранилище Obsidian), zip — архив (Notion), files — отдельные .md и картинки
  ipcMain.handle('lore:mdPick', async (e, kind) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(
      win,
      kind === 'folder'
        ? { title: 'Папка с заметками Markdown (хранилище Obsidian)', properties: ['openDirectory'] }
        : kind === 'zip'
          ? {
              title: 'Архив выгрузки (Notion: Markdown & CSV)',
              filters: [{ name: 'Архив', extensions: ['zip'] }],
              properties: ['openFile'],
            }
          : {
              title: 'Файлы Markdown',
              filters: [{ name: 'Markdown и картинки', extensions: ['md', 'markdown', 'png', 'jpg', 'jpeg', 'webp', 'gif'] }],
              properties: ['openFile', 'multiSelections'],
            }
    );
    if (r.canceled || !r.filePaths.length) return null;
    const c = collector();
    let name = '';
    try {
      if (kind === 'folder') {
        name = path.basename(r.filePaths[0]);
        readDir(r.filePaths[0], c);
      } else if (kind === 'zip') {
        name = path.basename(r.filePaths[0]).replace(/\.zip$/i, '');
        readZip(r.filePaths[0], c);
      } else {
        for (const fp of r.filePaths) {
          if (fs.statSync(fp).size > MAX_IMG_SIZE) {
            c.skipped++;
            continue;
          }
          c.add(path.basename(fp), fs.readFileSync(fp));
        }
        name = r.filePaths.length === 1 ? path.basename(r.filePaths[0]).replace(MD, '') : '';
      }
    } catch (er) {
      return { err: 'файл не прочитан: ' + er.message };
    }
    return { name, files: c.files, imgs: c.imgs, skipped: c.skipped };
  });
  // картинка для архива: vttimg://i/<имя> — файл из userData/images; data:URL — сами байты
  const imgBuf = src => {
    const s = String(src || '');
    const m = s.match(/^vttimg:\/\/(?:i\/)?([a-f0-9]{20}\.(?:png|jpeg|webp|gif))$/);
    if (m) {
      const p = path.join(X.IMGDIR, m[1]);
      return fs.existsSync(p) ? fs.readFileSync(p) : null;
    }
    const d = s.match(/^data:image\/[a-z+]+;base64,(.+)$/);
    return d ? Buffer.from(d[1], 'base64') : null;
  };
  // entries: [{ path, text } | { path, img }] — путь внутри архива (только относительный, без «..»)
  ipcMain.handle('lore:zipSave', async (e, name, entries, where) => {
    const file = String(name || 'Лор.zip').replace(/[\\/:*?"<>|]+/g, '_');
    const r = X.TEST_SAVE
      ? { filePath: path.join(X.TEST_SAVE, file) }
      : await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
          defaultPath: X.savePath(file, where),
          filters: [{ name: 'ZIP', extensions: ['zip'] }],
        });
    if (r.canceled || !r.filePath) return null;
    const Z = new (require('adm-zip'))();
    let n = 0;
    for (const x of Array.isArray(entries) ? entries : []) {
      const p = String((x && x.path) || '')
        .replace(/\\/g, '/')
        .split('/')
        .filter(s => s && s !== '.' && s !== '..')
        .join('/');
      if (!p) continue;
      if (x.img != null) {
        const b = imgBuf(x.img);
        if (!b) continue;
        Z.addFile(p, b);
      } else Z.addFile(p, Buffer.from(String(X.inl ? X.inl(x.text || '') : x.text || ''), 'utf8'));
      n++;
    }
    X.wfile(r.filePath, Z.toBuffer());
    return { path: r.filePath, n };
  });
  return {};
}
module.exports = { makeLoreIo };
