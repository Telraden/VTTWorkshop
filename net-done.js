// Ответы ведущего на запросы игроков (вещи, партия, записки) — и в памяти, и на диске: net-done.json в папке данных.
// Игрок повторяет запрос с тем же id после обрыва связи; прежде список ответов жил только в памяти (и только 300
// последних), и после перезапуска ведущего повтор мог выполниться второй раз (внешний аудит 2, п. 2).
// Ответ на запрос с записью данных пишется в той же операции, что и данные (main.js data:tx → doneOp): либо записано
// и то и другое, либо ничего. Хранятся ответы этой игры (H.run) за 3 дня, не больше 3000.
// VTT Workshop © Sardor Isakhodjaev
const path = require('path');

const DONE_MAX = 3000,
  DONE_MS = 3 * 24 * 3600 * 1000;

function makeDone({ H, dirs, readJSON, writeJSON }) {
  const file = () => (dirs().DATA ? path.join(dirs().DATA, 'net-done.json') : '');
  const T = new Map(); // id запроса → когда отвечен
  const obj = () => ({ run: H.run || '', list: [...H.done].map(([k, v]) => [k, v, T.get(k) || Date.now()]) });
  function set(rid, res) {
    rid = String(rid || '');
    if (!rid) return;
    H.done.delete(rid);
    H.done.set(rid, res);
    T.set(rid, Date.now());
    while (H.done.size > DONE_MAX) {
      const k = H.done.keys().next().value;
      H.done.delete(k);
      T.delete(k);
    }
  }
  return {
    // начало игры: ответы этой же игры (продолжение после перезапуска) — с диска
    load() {
      H.done = new Map();
      T.clear();
      const j = file() && readJSON(file(), null),
        now = Date.now();
      if (j && j.run && j.run === H.run && Array.isArray(j.list))
        for (const x of j.list)
          if (Array.isArray(x) && typeof x[0] === 'string' && x[1] && typeof x[1] === 'object' && now - Number(x[2]) < DONE_MS) {
            H.done.set(x[0], x[1]);
            T.set(x[0], Number(x[2]));
          }
    },
    set,
    // ответ без записи данных (отказ, вход в партию уже записан окном) — на диск отдельно
    save() {
      try {
        if (file()) writeJSON(file(), obj());
      } catch (e) {
        /* следующий ответ запишет */
      }
    },
    // ответ, который пишется вместе с данными операции: { p, t } для журнала main.js txWrite
    op({ rid, ok, text, code, rev, nid }) {
      const res = { ok: !!ok, text: String(text || '') };
      if (code) res.code = String(code);
      if (rev != null) res.rev = Number(rev) || 0;
      if (nid) res.nid = String(nid);
      set(rid, res);
      return file() ? { p: file(), t: JSON.stringify(obj()) } : null;
    },
  };
}
module.exports = { makeDone };
