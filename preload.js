const { contextBridge, ipcRenderer } = require('electron');
const inv =
  ch =>
  (...a) =>
    ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  sysList: inv('sys:list'),
  sysGet: inv('sys:get'),
  sysInstall: inv('sys:install'),
  sysRemove: inv('sys:remove'),
  charList: inv('char:list'),
  charLoad: inv('char:load'),
  charSave: inv('char:save'),
  charDelete: inv('char:delete'),
  charExport: inv('char:export'),
  charImport: inv('char:import'),
  fragLoad: inv('frag:load'),
  fragSave: inv('frag:save'),
  imgPick: inv('img:pick'),
  imgInline: inv('img:inline'),
  // звук ведущего: файлы в userData/audio, ссылка vttaudio://a/<имя> годится для <audio> как есть
  audioPick: inv('audio:pick'),
  audioDelete: inv('audio:delete'),
  audioUrl: async src => src,
  printPdf: inv('print:pdf'),
  printPaper: inv('print:paper'),
  tplList: inv('tpl:list'),
  tplSave: inv('tpl:save'),
  tplDelete: inv('tpl:delete'),
  tplExport: inv('tpl:export'),
  tplImport: inv('tpl:import'),
  saveText: inv('file:saveText'),
  bookPick: inv('book:pick'),
  bookOpen: inv('book:open'),
  saveDataUrl: inv('file:saveDataUrl'),
  openText: inv('file:openText'),
  kvGet: inv('kv:get'),
  hbList: inv('hb:list'),
  assetJson: inv('asset:json'),
  icoList: inv('ico:list'),
  icoImport: inv('ico:import'),
  icoUpdate: inv('ico:update'),
  icoDelete: inv('ico:delete'),
  icoClear: inv('ico:clear'),
  hbOpen: inv('hb:open'),
  netGet: inv('net:get'),
  kvSet: inv('kv:set'),
  backupMake: inv('bak:make'),
  backupRestore: inv('bak:restore'),
  // автокопии (userData/backups), история версий персонажа (userData/history), масштаб окна
  bakList: inv('bak:list'),
  bakAuto: inv('bak:auto'),
  bakRestoreFile: inv('bak:restoreFile'),
  bakOpenDir: inv('bak:openDir'),
  histGet: inv('hist:get'),
  histSet: inv('hist:set'),
  zoom: inv('app:zoom'),
  dataDir: inv('app:dataDir'),
  fonts: inv('app:fonts'),
  openData: inv('app:openData'),
  tableOpenPlayer: inv('table:player'),
  tablePush: d => ipcRenderer.send('table:push', d),
  onTableData: cb => ipcRenderer.on('table:data', (_, d) => cb(d)),
  // вкладка в новом окне; клавиши, которые перехватывает оболочка (Ctrl+W)
  winOpen: inv('win:open'),
  dataStale: inv('data:stale'),
  onAppKey: cb => ipcRenderer.on('app:key', (_, k) => cb(k)),
  // оболочка просит дописать отложенные сохранения (перед закрытием окна, перед проверкой свежести в другом окне);
  // ответ win:flushed уходит и при сбое — оболочка не ждет зря
  onFlush: cb =>
    ipcRenderer.on('win:flush', async (_, t, why) => {
      try {
        await cb(why);
      } catch (e) {
        /* что успело — записано */
      }
      ipcRenderer.send('win:flushed', t);
    }),
  desktop: true,
});
