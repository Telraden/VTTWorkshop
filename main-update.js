const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
// Обновление из приложения: последний выпуск на GitHub, скачивание со сверкой размера и SHA-256, запуск установщика
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
// понятная причина сетевой ошибки вместо «fetch failed» (у fetch Node причина — в err.cause)
function netWhy(err) {
  const c = (err && err.cause) || {},
    m = String(c.code || c.message || (err && err.message) || '');
  if (/ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED/.test(m)) return 'нет связи: адрес GitHub не найден';
  if (/ECONNRESET|CONNECTION_RESET|terminated|socket|UND_ERR/i.test(m)) return 'связь оборвалась';
  if (/ETIMEDOUT|TIMED_OUT|Timeout/i.test(m)) return 'GitHub не отвечает';
  if (/CERT|SSL|TLS/i.test(m)) return 'ошибка защищенного соединения';
  if (/ECONNREFUSED|PROXY|INTERNET_DISCONNECTED|NETWORK_CHANGED/i.test(m)) return 'нет связи';
  return m || 'сбой сети';
}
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
    // Обрыв связи: до 5 попыток, докачка с места обрыва (Range), если GitHub ее дает, иначе — заново.
    const get = (url, opt) => fetch(url, { ...opt, signal: AbortSignal.timeout(30 * 60000) });
    const want = Number(o.size) || 0;
    let hash = crypto.createHash('sha256'),
      got = 0,
      total = want,
      last = 0,
      why = '';
    fs.writeFileSync(file, '');
    for (let n = 0; n < 5; n++) {
      if (n) await new Promise(res => setTimeout(res, 1500 * n));
      try {
        const hd = { 'User-Agent': 'VTT-Workshop' };
        if (got) hd.Range = 'bytes=' + got + '-';
        // переадресации — вручную: каждый адрес должен остаться у GitHub
        let r,
          at = u.href;
        for (let k = 0; k < 6; k++) {
          r = await get(at, { headers: hd, redirect: 'manual' });
          if (![301, 302, 303, 307, 308].includes(r.status)) break;
          at = new URL(r.headers.get('location') || '', at).href;
          if (r.body) r.body.cancel().catch(() => {});
          if (!UPD_HOSTS.test(new URL(at).hostname)) return { error: 'установщик не с GitHub — скачивание отменено' };
        }
        if (r.status === 404) return { error: 'установщика нет на GitHub (404) — выпуск еще не загружен или удален' };
        if (!r.ok || !r.body) {
          why = 'GitHub ответил ' + r.status;
          continue;
        }
        if (got && r.status !== 206) {
          // докачка не поддержана — начать файл заново
          got = 0;
          hash = crypto.createHash('sha256');
          fs.writeFileSync(file, '');
        }
        if (!total) total = (Number(r.headers.get('content-length')) || 0) + got;
        const out = fs.createWriteStream(file, { flags: 'a' });
        try {
          for await (const chunk of r.body) {
            got += chunk.length;
            hash.update(chunk);
            if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
            if (Date.now() - last > 200) {
              last = Date.now();
              e.sender.send('upd:progress', { got, total, try: n + 1 });
            }
          }
        } finally {
          await new Promise(res => out.end(res));
        }
        if (!want || got >= want) break;
        why = 'связь оборвалась';
      } catch (err) {
        why = netWhy(err);
      }
    }
    e.sender.send('upd:progress', { got, total: total || got });
    if (!got || (want && got !== want)) {
      fs.rmSync(file, { force: true });
      return { error: 'скачивание не удалось (' + (why || 'нет данных') + ') — проверь связь и нажми «Скачать» еще раз' };
    }
    if (o.sha && hash.digest('hex') !== o.sha) {
      fs.rmSync(file, { force: true });
      return { error: 'контрольная сумма не совпала — файл удален' };
    }
    return { file };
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
