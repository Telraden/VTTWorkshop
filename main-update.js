const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
// Обновление из приложения: последний выпуск на GitHub, скачивание со сверкой размера и SHA-256, запуск установщика
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeUpdate(X) {
  // обновление (app/updates.js): последний выпуск репозитория на GitHub (только чтение), скачивание установщика
  // во временную папку с проверкой адреса, размера и SHA-256 (если GitHub его дал), тихая установка поверх и перезапуск
  const UPD_HOSTS = /^(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)$/;
  ipcMain.handle('app:checkUpdate', async (e, repo) => {
    repo = /^[\w.-]+\/[\w.-]+$/.test(String(repo || '')) ? String(repo) : 'Telraden/VTTWorkshop';
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'VTT-Workshop' },
        signal: AbortSignal.timeout(10000),
      });
      if (r.status === 404) return { none: true };
      if (!r.ok) return { error: 'GitHub ответил ' + r.status };
      const j = await r.json(),
        exe = (j.assets || []).find(a => /\.exe$/i.test(a.name));
      if (!exe) return { none: true };
      return {
        tag: String(j.tag_name || ''),
        notes: String(j.body || '').slice(0, 4000),
        url: exe.browser_download_url,
        size: Number(exe.size) || 0,
        sha: /^sha256:[0-9a-f]{64}$/i.test(exe.digest || '') ? exe.digest.slice(7).toLowerCase() : '',
        page: j.html_url,
      };
    } catch (err) {
      return { error: 'нет связи с GitHub' };
    }
  });
  ipcMain.handle('app:downloadUpdate', async (e, o) => {
    let u;
    try {
      u = new URL(String(o && o.url));
    } catch (err) {
      return { error: 'неверный адрес установщика' };
    }
    if (u.protocol !== 'https:' || !UPD_HOSTS.test(u.hostname) || !/\.exe$/i.test(u.pathname))
      return { error: 'установщик не с GitHub — скачивание отменено' };
    const dir = path.join(app.getPath('temp'), 'vtt-workshop-update'),
      name = 'VTT-Workshop-Setup-' + String(o.tag || 'new').replace(/[^\w.-]/g, '') + '.exe',
      file = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const r = await fetch(u.href, { headers: { 'User-Agent': 'VTT-Workshop' }, redirect: 'follow' });
      if (!r.ok || !r.body) return { error: 'GitHub ответил ' + r.status };
      // после переадресаций адрес тоже должен остаться у GitHub
      if (!UPD_HOSTS.test(new URL(r.url).hostname)) return { error: 'установщик не с GitHub — скачивание отменено' };
      const total = Number(r.headers.get('content-length')) || Number(o.size) || 0,
        hash = crypto.createHash('sha256'),
        out = fs.createWriteStream(file);
      let got = 0,
        last = 0;
      for await (const chunk of r.body) {
        got += chunk.length;
        hash.update(chunk);
        if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
        if (Date.now() - last > 200) {
          last = Date.now();
          e.sender.send('upd:progress', { got, total });
        }
      }
      await new Promise(res => out.end(res));
      e.sender.send('upd:progress', { got, total: total || got });
      if (o.size && got !== Number(o.size)) return { error: 'файл скачан не целиком — попробуй еще раз' };
      if (o.sha && hash.digest('hex') !== o.sha) {
        fs.rmSync(file, { force: true });
        return { error: 'контрольная сумма не совпала — файл удален' };
      }
      return { file };
    } catch (err) {
      return { error: 'скачивание прервалось: ' + err.message };
    }
  });
  ipcMain.handle('app:installUpdate', async (e, file) => {
    const dir = path.join(app.getPath('temp'), 'vtt-workshop-update');
    file = path.resolve(String(file || ''));
    if (path.dirname(file) !== dir || !/\.exe$/i.test(file) || !fs.existsSync(file)) return { error: 'установщик не найден' };
    // тихая установка поверх (/S): установщик сам закрывает программу и после установки запускает ее снова
    // сначала все окна дописывают отложенные сохранения (лист, стол, лор), потом установщик закрывает программу
    await Promise.all([...X.appWins].filter(w => !w.isDestroyed()).map(w => X.askFlush(w, 3000, 'close')));
    const { spawn } = require('child_process');
    spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 300);
    return { ok: true };
  });
  return {};
}
module.exports = { makeUpdate };
