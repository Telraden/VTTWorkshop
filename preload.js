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
  // вложения страниц лора: [{ n, ref, size } | { err }]; открыть — '' или текст ошибки
  fileAdd: inv('file:add'),
  fileOpen: inv('file:open'),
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
  bookPickDir: inv('book:pickDir'),
  bookExists: inv('book:exists'),
  bookArticle: inv('book:article'),
  bookArticles: inv('book:articles'),
  saveDataUrl: inv('file:saveDataUrl'),
  // куда сохранять файлы: корень и раскладка по папкам кампании
  saveCfg: inv('save:cfg'),
  savePick: inv('save:pick'),
  saveOpen: inv('save:open'),
  openText: inv('file:openText'),
  openTexts: inv('file:openTexts'),
  kvGet: inv('kv:get'),
  hbList: inv('hb:list'),
  assetJson: inv('asset:json'),
  loreMdPick: inv('lore:mdPick'),
  loreZipSave: inv('lore:zipSave'),
  icoList: inv('ico:list'),
  icoImport: inv('ico:import'),
  icoUpdate: inv('ico:update'),
  icoDelete: inv('ico:delete'),
  icoClear: inv('ico:clear'),
  hbOpen: inv('hb:open'),
  netGet: inv('net:get'),
  kvSet: inv('kv:set'),
  kvParts: inv('kv:parts'),
  dataTx: inv('data:tx'),
  imgExt: inv('img:ext'),
  imgUrl: inv('img:url'),
  dbgIo: inv('dbg:io'),
  backupMake: inv('bak:make'),
  backupRestore: inv('bak:restore'),
  // автокопии (userData/backups), история версий персонажа (userData/history), масштаб окна
  bakList: inv('bak:list'),
  bakAuto: inv('bak:auto'),
  bakRestoreFile: inv('bak:restoreFile'),
  bakOpenDir: inv('bak:openDir'),
  histGet: inv('hist:get'),
  histSet: inv('hist:set'),
  histAdd: inv('hist:add'),
  histDel: inv('hist:del'),
  zoom: inv('app:zoom'),
  dataDir: inv('app:dataDir'),
  fonts: inv('app:fonts'),
  openData: inv('app:openData'),
  checkUpdate: inv('app:checkUpdate'),
  downloadUpdate: inv('app:downloadUpdate'),
  installUpdate: inv('app:installUpdate'),
  onUpdProgress: cb => {
    const f = (e, p) => cb(p);
    ipcRenderer.on('upd:progress', f);
    return () => ipcRenderer.removeListener('upd:progress', f);
  },
  tableOpenPlayer: inv('table:player'),
  tablePush: d => ipcRenderer.send('table:push', d),
  onTableData: cb => ipcRenderer.on('table:data', (_, d) => cb(d)),
  // сетевая игра: ведущий и игрок (net-main.js)
  netHostStart: inv('net:hostStart'),
  netHostStop: inv('net:hostStop'),
  netRunInfo: inv('net:runInfo'),
  netStatus: inv('net:status'),
  netStats: inv('net:stats'),
  netStatsReset: inv('net:statsReset'),
  netTunnel: inv('net:tunnel'),
  netTunnelStop: inv('net:tunnelStop'),
  netCfHave: inv('net:cfHave'),
  netCfGet: inv('net:cfGet'),
  netKick: inv('net:kick'),
  netConnect: inv('net:connect'),
  netPick: inv('net:pick'),
  netUpload: inv('net:upload'),
  netTableHere: inv('net:tableHere'),
  netLeave: inv('net:leave'),
  netBlind: m => ipcRenderer.send('net:blind', m),
  netChat: m => ipcRenderer.send('net:chat', m),
  netMove: m => ipcRenderer.send('net:move', m),
  netMark: m => ipcRenderer.send('net:mark', m),
  netLore: b => ipcRenderer.send('net:lore', b),
  // записки партии кампании для игроков (app/party-notes.js)
  netNotes: L => ipcRenderer.send('net:notes', L),
  netTableLast: inv('net:tableLast'),
  netPatch: m => ipcRenderer.send('net:patch', m),
  netTurn: m => ipcRenderer.send('net:turn', m),
  netSfx: m => ipcRenderer.send('net:sfx', m),
  netMod: m => ipcRenderer.send('net:mod', m),
  netAccess: () => ipcRenderer.send('net:access'),
  netMusic: m => ipcRenderer.send('net:music', m),
  netYt: m => ipcRenderer.send('net:yt', m),
  netTgts: m => ipcRenderer.send('net:tgts', m),
  netZone: m => ipcRenderer.send('net:zone', m),
  onNetTable: cb => ipcRenderer.on('net:table', (_, d) => cb(d)),
  netMe: o => ipcRenderer.invoke('net:me', o),
  onNetMark: cb => ipcRenderer.on('net:mark', (_, m) => cb(m)),
  netPerms: (name, p) => ipcRenderer.invoke('net:perms', name, p),
  netParty: p => ipcRenderer.send('net:party', p),
  netReply: r => ipcRenderer.send('net:reply', r),
  netReq: q => ipcRenderer.invoke('net:req', q),
  netDrop: inv('net:drop'),
  onNet: cb => ipcRenderer.on('net:ev', (_, e) => cb(e)),
  // вкладка в новом окне; клавиши, которые перехватывает оболочка (Ctrl+W)
  winOpen: inv('win:open'),
  // окно ↔ панель вкладок: размеры панели (оболочка сверяет с курсором), подсветка, прием вкладок, сбор вкладок окна
  tabsRect: r => ipcRenderer.send('tabs:rect', r),
  onTabsHot: cb => ipcRenderer.on('tabs:hot', (_, on) => cb(!!on)),
  onTabsDock: cb => ipcRenderer.on('tabs:dock', (_, list) => cb(list)),
  onTabsCollect: cb => ipcRenderer.on('tabs:collect', (_, t) => ipcRenderer.send('tabs:collected', t, cb())),
  winDbg: o => ipcRenderer.invoke('win:dbg', o),
  // режим окна (main-win.js, app/win-frame.js): состояние при загрузке — сразу, до первой отрисовки
  winInit: () => {
    try {
      return ipcRenderer.sendSync('win:init');
    } catch (e) {
      return null;
    }
  },
  winSet: inv('win:set'),
  winFull: inv('win:full'),
  winOverlay: o => ipcRenderer.send('win:overlay', o),
  // место курсора над окном без рамки, пока шапка спрятана (top-hide.js): область перетаскивания мышь странице не отдает
  winWatch: on => ipcRenderer.send('win:watch', !!on),
  onWinCursor: cb => ipcRenderer.on('win:cursor', (_, p) => cb(p)),
  onWinState: cb => ipcRenderer.on('win:state', (_, s) => cb(s)),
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
  // ошибка окна — в журнал logs\errors.log (main-guard.js; шлет app/theme-boot.js)
  logErr: m => ipcRenderer.send('log:err', String(m).slice(0, 4000)),
  openLog: inv('log:open'),
  logRead: inv('log:read'),
  logClear: inv('log:clear'),
  // папки файлов кампаний (main-lib.js, окно app/lib-win.js): список, взять картинку, новая папка; игрок — папка «Игроки» ведущего
  libRoots: inv('lib:roots'),
  libList: inv('lib:list'),
  libTake: inv('lib:take'),
  libMkdir: inv('lib:mkdir'),
  // выбор картинки окном программы вместо окна Windows: главный процесс спрашивает окно (lib:pick), ответ — lib:picked
  onLibPick: cb => {
    ipcRenderer.on('lib:pick', async (_, q) => {
      let r = null;
      try {
        r = await cb(q.o || {});
      } catch (e) {
        r = { sys: 1 };
      }
      ipcRenderer.send('lib:picked', { id: q.id, r });
    });
    ipcRenderer.send('lib:ready');
  },
  desktop: true,
});
