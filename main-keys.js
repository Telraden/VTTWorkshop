// Клавиши окна приложения в главном процессе (before-input-event): работают и без меню Electron.
// VTT Workshop © Sardor Isakhodjaev
'use strict';
module.exports = ({ askFlush }) => {
  // масштаб окна как в браузере: Ctrl+= / Ctrl+плюс — крупнее, Ctrl+минус — мельче, Ctrl+0 — как было;
  // по физической клавише, поэтому работает и на русской раскладке; Alt+Enter, F12 и F11 — полный экран (решение автора 20.12.2026)
  // tabs: false — окно без вкладок (окно игроков): там Ctrl+W закрывает само окно, как обычно
  function stdKeys(win, { tabs = true } = {}) {
    // Ctrl+колесико — тот же масштаб окна (на карте и столе колесико забирает сама страница: там масштаб карты)
    win.webContents.on('zoom-changed', (e, dir) => {
      const wc = win.webContents;
      wc.setZoomLevel(Math.max(-3, Math.min(4, wc.getZoomLevel() + (dir === 'in' ? 0.5 : -0.5))));
    });
    win.webContents.on('before-input-event', (e, i) => {
      if (i.type !== 'keyDown') return;
      const wc = win.webContents;
      if ((i.control || i.meta) && !i.alt) {
        const z = wc.getZoomLevel(),
          d = { Equal: 0.5, NumpadAdd: 0.5, Minus: -0.5, NumpadSubtract: -0.5, Digit0: 0, Numpad0: 0 }[i.code];
        if (d !== undefined) {
          e.preventDefault();
          return wc.setZoomLevel(d ? Math.max(-3, Math.min(4, z + d)) : 0);
        }
      }
      // Ctrl+W закрывает вкладку приложения, а не все окно (в стандартном меню Electron это «закрыть окно»)
      if (tabs && (i.control || i.meta) && !i.alt && !i.shift && i.code === 'KeyW') {
        e.preventDefault();
        return wc.send('app:key', 'closeTab');
      }
      // окно без вкладок (окно игроков): Ctrl+W закрывает окно — раньше это делало стандартное меню
      if (!tabs && (i.control || i.meta) && !i.alt && !i.shift && i.code === 'KeyW') {
        e.preventDefault();
        return win.close();
      }
      // инструменты разработчика: Ctrl+Shift+I (стандартного меню больше нет; F12 — полный экран)
      if ((i.control || i.meta) && i.shift && !i.alt && i.code === 'KeyI') {
        e.preventDefault();
        return wc.toggleDevTools();
      }
      // F5 — обновить окно (Ctrl+F5 — и без кэша): сначала страница дописывает несохраненное и запоминает вкладки
      // (как перед закрытием), потом перезагрузка; вкладки и место на экране возвращаются (решение автора 20.12.2026)
      if (i.key === 'F5' && !i.alt && !i.shift && !i.meta) {
        e.preventDefault();
        const hard = i.control;
        return void askFlush(win, 3000, 'close').then(() => {
          if (win.isDestroyed()) return;
          if (hard) wc.reloadIgnoringCache();
          else wc.reload();
        });
      }
      if (!i.control && !i.meta && !i.shift && (i.key === 'F11' || i.key === 'F12' || (i.alt && i.key === 'Enter'))) {
        e.preventDefault();
        win.setFullScreen(!win.isFullScreen());
      }
    });
  }
  return stdKeys;
};
