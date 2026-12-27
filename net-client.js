const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocket } = require('ws');
const { CHAR_MSG, cpFull, cpIn, noExtImg, textOf, newKey } = require('./net-wire');
const { ownImgs } = require('./main-img');
// Игрок: подключение к ведущему, переподключение, свой персонаж с версиями (rev, inflight, pending), разбор сообщений ведущего
// VTT Workshop © Sardor Isakhodjaev. Вынесено из net-main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeClient(X) {
  // ---------- игрок ----------
  // rev — версия своего персонажа у ведущего; inflight — правка в пути (ждет подтверждения), sent — она сама (если связь
  // оборвется до подтверждения, после переподключения видно, дошла ли она); pending — следующая правка
  // (последняя по времени), уйдет после подтверждения или после переподключения. Так у ведущего и игрока одна версия.
  const C = {
    ws: null,
    url: '',
    http: '',
    name: '',
    pw: '',
    charId: '',
    chars: [],
    gm: '',
    last: null,
    big: {},
    state: '',
    rev: 0,
    inflight: false,
    sent: null,
    pending: null,
    key: '',
    retry: 0,
    timer: null,
    seen: 0,
    beat: null,
    want: false,
  };
  // адрес из любого вида: «192.168.1.5:30777», «host», «https://xx.trycloudflare.com», «ws://…»
  function norm(a) {
    let s = String(a || '').trim();
    if (!s) throw new Error('Укажи адрес ведущего');
    if (!/^[a-z]+:\/\//i.test(s)) s = (/(trycloudflare\.com|loca\.lt|ngrok)/i.test(s) ? 'https://' : 'http://') + s;
    const u = new URL(s);
    if (u.protocol === 'http:' && !u.port && !/(loca\.lt|ngrok)/.test(u.hostname)) u.port = '30777';
    const httpU = (u.protocol === 'https:' || u.protocol === 'wss:' ? 'https://' : 'http://') + u.host;
    return { ws: httpU.replace(/^http/, 'ws') + '/vtt', http: httpU };
  }
  const clientStatus = () => ({
    on: !!C.want,
    live: !!C.ws && C.state === 'в игре',
    state: C.state,
    // сколько раз стол пришел целиком и разницей по токенам (для проверки, что разница работает)
    tbl: { full: C.nFull || 0, diff: C.nDiff || 0 },
    url: C.http,
    gm: C.gm,
    gmColor: C.gmColor || '',
    name: C.name,
    color: C.color || '',
    charId: C.charId,
    // кто занят — по свежему списку игроков (в приветствии он на момент входа)
    chars: C.chars.map(x => {
      const p = C.players && C.players.find(o => o.charId === x.id && o.name !== C.name);
      return C.players ? { ...x, taken: p ? p.name : '' } : x;
    }),
    unsent: !!(C.pending || C.inflight || (C.sent && C.state !== 'в игре')),
    perms: C.perms || null,
    party: C.party || null,
    players: C.players || [],
  });
  // запрос к ведущему (партия, вещи): ответ — по id, без ответа 15 секунд — ошибка
  const waiting = new Map();
  function clientReq(q = {}) {
    if (!C.ws || C.state !== 'в игре') return Promise.reject(new Error('Нет связи с ведущим'));
    const id = crypto.randomBytes(5).toString('hex');
    return new Promise((res, rej) => {
      const t = setTimeout(
        () => (
          waiting.delete(id),
          rej(new Error('Ведущий не ответил за 45 с. Запрос мог выполниться — проверь лист, прежде чем повторять'))
        ),
        45000
      );
      waiting.set(id, { res, rej, t, q: { ...q, t: 'req', id } });
      X.send(C.ws, { ...q, t: 'req', id });
    });
  }
  // своя копия персонажа: помечена адресом ведущего, версия — как у ведущего
  const keepLocal = ch0 => {
    // спутники персонажа (pets.js) — своими файлами рядом с ним; свой лист с тем же номером не затирается
    const ch = { ...ch0 };
    delete ch._pets;
    for (const p of Array.isArray(ch0._pets) ? ch0._pets.slice(0, 20) : []) {
      if (!p || !p.id || !p.pet || p.pet.owner !== ch.id) continue;
      const pc = X.readJSON(X.charPath(p.id));
      if (pc && !pc.netHost) continue;
      X.writeJSON(X.charPath(p.id), { ...p, netHost: C.http, ...(C.run ? { netRun: C.run } : {}) });
    }
    const cur = X.readJSON(X.charPath(ch.id)),
      // свой персонаж, принесенный в эту игру: копия ведущего встает на его место и помечается «мой» (netMine)
      mine = !!((cur && cur.netMine) || C.uploaded === ch.id);
    // у игрока есть свой персонаж с тем же номером (например, тот же файл, что у ведущего) — свой не затирается
    if (cur && !cur.netHost && !mine) {
      X.ev('err', {
        text: `У тебя есть свой персонаж «${cur.name || 'Без имени'}» с тем же номером: копию ведущего не сохраняю. Переименуй или удали свой, затем выбери персонажа снова`,
      });
      return false;
    }
    X.writeJSON(X.charPath(ch.id), { ...ch, netHost: C.http, ...(C.run ? { netRun: C.run } : {}), ...(mine ? { netMine: true } : {}) });
    // версия ведущего легла на место своей копии: копия листа, прочитанная раньше (у нее rev меньше), устарела —
    // ее запись не уходит ведущему, а остается в истории версий (beforeSave в net-main.js, решение автора 16.12.2026:
    // при встречной правке главнее ведущий)
    // (та же по содержанию копия — не правка ведущего: копия листа с прежним номером не устарела)
    const strip = x => X.bare({ ...x, netMine: undefined, _pets: undefined });
    if (!cur || strip(cur) !== strip(ch)) C.hostSet = { id: ch.id, rev: Number(ch.rev) || 0 };
    // окно узнает о версии ведущего событием 'char' и обновляет лист само: устаревшим его это не делает (замечание автора
    // 27.12.2026). Спутники событием не приходят — с ними данные перечитываются при возврате в окно
    X.bump(!(Array.isArray(ch0._pets) && ch0._pets.length));
    return true;
  };
  // своя версия, которую ведущий не принял (он успел поменять персонажа): в историю версий у себя и у ведущего
  function keepMine(copy0, note, why = 'game') {
    if (!copy0 || typeof copy0 !== 'object') return;
    const copy = { ...copy0 };
    for (const k of ['netHost', 'netDirty', 'netMine', 'netRun', '_pets']) delete copy[k];
    X.histAdd(copy, note);
    const ws = C.ws;
    if (ws && C.state === 'в игре') prepOut(copy).then(c => C.ws === ws && X.send(ws, { t: 'offline', c, why }));
  }
  // запись своей копии, прочитанной до версии ведущего (режим правки листа, Ctrl+Z, недописанная правка): ведущему
  // не уходит, на диск не пишется — версия игрока в историю, лист перечитывается (main.js char:save)
  function staleSave(c) {
    keepMine(c, 'Моя правка на старой копии листа (ведущий успел поменять персонажа — осталась его версия)');
    X.ev('char', { id: c.id, conflict: true, kept: true });
  }
  // Картинки своего персонажа (портрет, картинки в листе) лежат у игрока файлами, в данных — ссылка vttimg://i/<имя>.
  // У ведущего такого файла нет (и у других игроков: они берут картинки у ведущего), поэтому в первый раз за соединение
  // картинка уходит внутри персонажа; ведущий сохраняет ее файлом под тем же именем (имя — хеш содержимого),
  // дальше хватает ссылки. Нет файла у игрока — ссылка остается как есть
  const IMG_REF = /vttimg:\/\/i\/([a-f0-9]{20}\.(png|jpeg|webp|gif))/g;
  function imgsOut(c) {
    if (!c || !X.dirs || !X.dirs().IMGDIR) return c;
    C.imgSent = C.imgSent || new Set();
    let s = JSON.stringify(c);
    const names = [...new Set([...s.matchAll(IMG_REF)].map(m => m[1]))].filter(n => !C.imgSent.has(n));
    if (!names.length) return c;
    for (const n of names)
      try {
        const b = fs.readFileSync(path.join(X.dirs().IMGDIR, n)).toString('base64');
        s = s.split('vttimg://i/' + n).join(`data:image/${n.split('.')[1]};base64,` + b);
        C.imgSent.add(n);
      } catch (e) {
        /* файла нет: остается ссылка */
      }
    return JSON.parse(s);
  }
  // перед отправкой своего персонажа: картинки по ссылке (и отложенные в extImg) — файлами, затем файлы — внутрь (imgsOut)
  async function prepOut(c) {
    // не дольше 2,5 с: правка листа не ждет чужой сервер, картинка докачается и уйдет со следующей
    if (c && X.dirs && X.dirs().IMGDIR) await ownImgs(c, X.dirs().IMGDIR, { ext: true, wait: 2500 }).catch(() => 0);
    return imgsOut(c);
  }
  // правки листа дошли до ведущего (или вышел срок): до этого персонажа не менять — ведущий принимает правки только
  // выбранного сейчас, и правка прежнего пропала бы без ответа, а правки нового ждали бы его вечно
  async function settled(ms = 4000) {
    for (const t = Date.now(); C.ws && C.state === 'в игре' && (C.inflight || C.pending) && Date.now() - t < ms;)
      await new Promise(r => setTimeout(r, 30));
  }
  function sendChar(copy0) {
    // вместе со своими спутниками (pets.js): их листы лежат у игрока рядом
    const copy = X.withPets ? X.withPets(copy0) : copy0;
    C.inflight = true;
    C.sent = copy;
    const ws = C.ws,
      base = C.rev;
    prepOut(copy).then(c => C.ws === ws && X.send(ws, { t: 'char', c, base }));
    // срок ответа 30 с: ведущий мог не ответить (сбой у него, отброшенное сообщение) — тогда последняя правка уходит
    // снова, а не копится до переподключения (аудит «с пристрастием», п. 6). Повтор уже принятого ведущий подтверждает
    clearTimeout(C.ackT);
    C.ackT = setTimeout(
      () => {
        if (!C.inflight || C.sent !== copy || C.ws !== ws || C.state !== 'в игре') return;
        const p = C.pending || copy0;
        C.pending = null;
        sendChar(p);
      },
      Number(process.env.VTT_ACK_MS) || 30000
    );
  }
  function onClientMsg(m, ws, settle) {
    if (m.t === 'err') {
      // отказ до входа в игру (пароль, версия): переподключаться незачем, и после перезапуска — тоже
      if (C.state !== 'в игре') ((C.want = false), lastDel());
      // повторный выбор того же персонажа не прошел (его взял другой, ведущий убрал из игры): персонаж больше не свой
      if (m.pick && m.pick === C.charId) {
        const lost = !!(C.pending || C.sent);
        C.charId = '';
        C.pending = C.sent = null;
        C.inflight = false;
        X.ev('client', { status: clientStatus() });
        if (lost) X.ev('err', { text: 'Правки листа без связи не дошли до ведущего: персонаж больше не за тобой' });
      }
      X.ev('err', { text: m.text });
      // ответ самого ведущего (не обрыв): возврат в игру после перезапуска его не повторяет
      return settle(Object.assign(new Error(m.text), { host: true }));
    }
    if (m.t === 'welcome') {
      // ведущий принимает и шлет сжатые кадры
      ws._z = !!m.z && !process.env.VTT_NET_NOZ;
      // новое соединение: ведущий мог не получить картинки (обрыв, другой ведущий) — уйдут снова
      C.imgSent = new Set();
      ws._cp = !!m.cp && !process.env.VTT_NET_NOCP;
      C.state = 'в игре';
      C.gm = m.gm;
      // номер игровой сессии ведущего: та же — возврат (главный ведущий), другая — новая игра (главный игрок)
      C.run = String(m.run || '');
      C.gmColor = X.colorOk(m.gmColor);
      // ключ для вложений лора и записок (/file/<имя>?k=…): живет, пока живо соединение
      C.ftok = /^[a-f0-9]{32}$/.test(String(m.ftok || '')) ? String(m.ftok) : '';
      if (m.name) C.name = String(m.name);
      if (m.color) C.color = X.colorOk(m.color) || C.color;
      C.chars = m.chars || [];
      C.perms = m.perms || null;
      C.party = m.party || null;
      C.retry = 0;
      C.inflight = false;
      C.resume = false;
      lastSave();
      settle(null);
      // после обрыва связи — тот же персонаж снова
      // свой персонаж, принесенный в эту игру раньше: при каждом подключении ведущему уходит версия игрока (она главнее);
      // с другого устройства персонажа нет — тогда как обычно выбирается выданный ведущим
      const ALL = fs
        .readdirSync(X.dirs().CHARS)
        .filter(f => f.endsWith('.json'))
        .map(f => X.readJSON(path.join(X.dirs().CHARS, f)))
        .filter(Boolean);
      // свой персонаж у этого ведущего: принесенный раньше или с тем же именем и системой, что закрепленный за мной
      // у ведущего; из нескольких — самый свежий (версия игрока главнее)
      const nm = x =>
        String(x.name || '')
          .trim()
          .toLowerCase();
      const cands = [];
      // адрес ведущего через туннель меняется от игры к игре: своя копия узнается и по номеру, если ведущий
      // выдает этого персонажа мне (он есть в моем списке целиком)
      const mineHere = x => x.netHost === C.http || (C.chars || []).some(q => q.id === x.id && !q.limited);
      for (const x of ALL) if (x.netMine && mineHere(x)) cands.push({ x, as: x.id });
      for (const o of (C.chars || []).filter(q => q.own && !q.limited))
        for (const x of ALL) if (!x.netHost && !x.netMine && x.system === o.system && nm(x) && nm(x) === nm(o)) cands.push({ x, as: o.id });
      const pick = cands.sort(
        (a, b) => (b.as === C.charId) - (a.as === C.charId) || String(b.x.updated || '').localeCompare(String(a.x.updated || ''))
      )[0];
      const myOwn = pick && pick.x;
      if (myOwn && C.run && myOwn.netMine && myOwn.netRun === C.run) {
        // та же игровая сессия (вылет, переподключение, перезапуск приложения): главный ведущий — приходит его версия;
        // правки без связи принимаются, только если ведущий персонажа не менял, иначе они остаются в истории версий
        C.uploaded = pick.as;
        C.autoUp = '';
        C.charId = '';
        X.send(ws, { t: 'pick', id: pick.as });
      } else if (myOwn) {
        const copy = { ...myOwn, id: pick.as };
        for (const k of ['netHost', 'netDirty', 'netMine', 'netRun']) delete copy[k];
        C.uploaded = pick.as;
        // повторная отправка при подключении: без перехода на лист, ждущие запросы уходят снова
        C.autoUp = pick.as;
        C.charId = '';
        prepOut(X.withPets ? X.withPets(copy) : copy).then(c => X.send(ws, { t: 'upload', c }));
      } else if (C.charId) X.send(ws, { t: 'pick', id: C.charId });
      // без персонажа (записки партии): запросы без ответа уходят снова сразу, а не после выбора персонажа
      else for (const w of waiting.values()) X.send(ws, w.q);
      return X.ev('client', { status: clientStatus() });
    }
    if (m.t === 'char' && m.c && m.c.id) {
      const hostRev = Number(m.c.rev) || 0;
      if (m.conflict) {
        // правка не принята: ведущий успел поменять персонажа (или запретил править лист) — его версия заменяет свою.
        // Правки, сделанные вне игры, не пропадают: они остаются в истории версий
        // ведущий главнее (решение автора 16.12.2026); правки игрока — в истории версий у обоих: и сделанные вне игры,
        // и в игре (последняя из ждущих: в ней есть и отправленная)
        const mineV = C.pending || C.sent;
        if (mineV)
          keepMine(
            mineV,
            C.offline
              ? 'Моя версия, сделанная вне игры (ведущий ее не принял)'
              : 'Моя правка в игре (ведущий одновременно поменял персонажа — осталась его версия)',
            C.offline ? '' : 'game'
          );
        // картинки из непринятой правки ведущий не сохранил: со следующей правкой уйдут снова
        C.imgSent = new Set();
        C.offline = false;
        C.inflight = false;
        C.sent = null;
        C.pending = null;
        C.rev = hostRev;
        keepLocal(m.c);
        return X.ev('char', { id: m.c.id, conflict: true, denied: !!m.denied });
      }
      if (m.mine) {
        // принесенный лег у ведущего под прежним номером (тот же персонаж, net-msg.js upload): он и есть мой
        if (m.from && m.from === C.uploaded) C.uploaded = m.c.id;
        const auto = C.autoUp === m.c.id;
        C.autoUp = '';
        const again = C.charId === m.c.id || auto;
        const mineOk = X.readJSON(X.charPath(m.c.id));
        // своя копия с прежним адресом этого ведущего (туннель дает новый адрес каждую игру): ведущий выдал этого
        // персонажа мне — копия переходит на новый адрес, правки без связи сверяются как обычно, а не затираются
        if (mineOk && mineOk.netHost && mineOk.netHost !== C.http) {
          mineOk.netHost = C.http;
          X.writeJSON(X.charPath(m.c.id), mineOk);
        }
        // у меня свой лист с тем же номером, и ведущий выдал этого персонажа мне: это он и есть. Прежде копия ведущего
        // не сохранялась, а персонаж снимался с игрока — выбрать его было нельзя. Теперь мой лист — в истории версий,
        // дальше он «мой» (netMine): при новой игре ведущему уходит моя версия
        if (mineOk && !mineOk.netHost && C.uploaded !== m.c.id) {
          X.histAdd(mineOk, 'Моя версия до того, как ведущий выдал мне этого персонажа');
          C.uploaded = m.c.id;
        }
        // ответа на правку прежнего персонажа уже не будет (см. settled): правки нового уходят сразу
        if (!again) C.inflight = false;
        C.charId = m.c.id;
        // копия с правками, сделанными вне игры (или не дошедшими до ведущего): ведущий не менял персонажа — правки уходят ему;
        // менял — остается его версия, а версия игрока сохраняется в истории версий у обоих
        if (!again && mineOk && mineOk.netHost === C.http && mineOk.netDirty && X.bare(mineOk) !== X.bare(m.c)) {
          const copy = { ...mineOk };
          delete copy.netHost;
          delete copy.netDirty;
          if (Number(mineOk.rev) === hostRev && C.perms && C.perms.sheet !== false) {
            C.rev = hostRev;
            C.offline = true;
            sendChar(copy);
            X.ev('char', { id: m.c.id, mine: true, offline: 'sent' });
            return X.ev('client', { status: clientStatus() });
          }
          X.histAdd(mineOk, 'Моя версия, сделанная вне игры (ведущий тоже менял персонажа или закрыл правку листа)');
          prepOut(copy).then(c => X.send(ws, { t: 'offline', c }));
          C.pending = null;
          C.rev = hostRev;
          keepLocal(m.c);
          return X.ev('char', { id: m.c.id, mine: true, offline: 'kept' });
        }
        // запросы, оставшиеся без ответа при обрыве, — снова (с тем же номером)
        if (again) for (const w of waiting.values()) X.send(ws, w.q);
        // правка, которая была в пути при обрыве: дошла (у ведущего следующая версия с тем же содержанием) — считается
        // принятой; не дошла — отправляется заново вместе с правками, сделанными без связи
        let sent = again ? C.sent : null;
        C.sent = null;
        if (sent && hostRev === C.rev + 1 && X.bare(sent) === X.bare(m.c)) {
          C.rev = hostRev;
          sent = null;
        }
        // если ведущий персонажа не менял, правки уходят ему; иначе — его версия
        const p = again ? C.pending || sent : null;
        if (p && hostRev === C.rev) {
          C.pending = null;
          sendChar(p);
          return X.ev('client', { status: clientStatus() });
        }
        const lost = !!p;
        if (p) keepMine(p, 'Моя правка без связи (ведущий тоже поменял персонажа — осталась его версия)', '');
        C.pending = null;
        C.rev = hostRev;
        keepLocal(m.c);
        return X.ev('char', { id: m.c.id, mine: !again, lost, kept: lost });
      }
      // ведущий поменял персонажа: его версия; свои еще не отправленные правки уступают ей. Чужого персонажа не принимаем
      if (m.c.id !== C.charId) return;
      const lost = !!C.pending;
      if (lost) keepMine(C.pending, 'Моя правка в игре (ведущий одновременно поменял персонажа — осталась его версия)');
      C.pending = null;
      C.rev = hostRev;
      keepLocal(m.c);
      return X.ev('char', { id: m.c.id, lost });
    }
    if (m.t === 'unpick') {
      C.charId = '';
      C.pending = C.sent = null;
      C.inflight = false;
      if (m.text) X.ev('toast', { text: String(m.text).slice(0, 200) });
      return X.ev('client', { status: clientStatus() });
    }
    // ведущий поменял доступ к персонажам: новый список, кого можно взять
    if (m.t === 'chars' && Array.isArray(m.chars)) {
      C.chars = m.chars.slice(0, 500);
      return X.ev('client', { status: clientStatus() });
    }
    if (m.t === 'ack') {
      // подтверждение по прежнему персонажу: номер версии нового не трогает
      if (C.charId && m.id !== C.charId) return;
      C.rev = Number(m.rev) || C.rev;
      C.inflight = false;
      C.sent = null;
      // версия своей копии — как у ведущего
      C.offline = false;
      const cur = X.readJSON(X.charPath(m.id));
      if (cur) {
        const nx = { ...cur, rev: C.rev };
        // все дошло до ведущего — копия чистая
        if (!C.pending) delete nx.netDirty;
        X.writeJSON(X.charPath(m.id), nx);
      }
      if (C.pending) {
        const p = C.pending;
        C.pending = null;
        sendChar(p);
      }
      return;
    }
    // крупная часть пришла кусками (между ними идут чат и броски): собирается и ждет сообщения о столе, которое на нее ссылается
    if (m.t === 'bigc') {
      C.bigAsm = C.bigAsm || {};
      const a = (C.bigAsm[m.k] = C.bigAsm[m.k] || { n: m.n, parts: [], got: 0 });
      if (!a.parts[m.i]) {
        a.parts[m.i] = String(m.d || '');
        a.got++;
      }
      if (a.got >= a.n) {
        (C.bigPre = C.bigPre || {})[m.k] = a.parts.join('');
        delete C.bigAsm[m.k];
      }
      return;
    }
    if (m.t === 'tdiff') {
      const sc = C.last && C.last.scene;
      if (!sc || !Array.isArray(sc.tokens) || C.tv !== m.base) {
        // пропущена версия — полная сцена по запросу
        C.tv = 0;
        clientReq({ op: 'table' }).catch(() => {});
        return;
      }
      const map = new Map(sc.tokens.map(t => [String(t && t.id), t]));
      for (const id of m.del || []) map.delete(String(id));
      for (const t of m.up || []) if (t && typeof t === 'object') map.set(String(t.id), t);
      const was = sc.tokens.map(t => String(t && t.id)).filter(id => map.has(id)),
        ids = Array.isArray(m.ord) ? m.ord.map(String) : [...was, ...[...map.keys()].filter(id => !was.includes(id))];
      C.tv = m.v;
      C.nDiff = (C.nDiff || 0) + 1;
      const scene = { ...sc, tokens: ids.map(id => map.get(id)).filter(Boolean), ...(m.sc || {}), ...(m.slots || {}) };
      for (const k of m.scDel || []) delete scene[k];
      const top = { ...C.last, ...(m.top || {}) };
      for (const k of m.topDel || []) delete top[k];
      m = { t: 'table', fromDiff: true, v: m.v, d: { ...top, scene, big: { ...(C.bigPre || {}), ...(m.big || {}) } } };
      C.bigPre = null;
    }
    if (m.t === 'table' && m.d) {
      if (!m.fromDiff && C.bigPre) {
        m.d.big = { ...C.bigPre, ...(m.d.big || {}) };
        C.bigPre = null;
      }
      if (m.v) C.tv = m.v;
      if (!m.fromDiff) C.nFull = (C.nFull || 0) + 1;
      C.big = { ...C.big, ...(m.d.big || {}) };
      C.last = m.d;
      // стол ведущего на экране «Стол» в главном окне игрока (полный интерфейс, права игрока)
      for (const w of X.BrowserWindow.getAllWindows()) if (w !== X.getPlayerWin() && !w.isDestroyed()) w.webContents.send('net:table', m.d);
      // первый стол после подключения — главное окно игрока само переходит на «Стол» (отдельное окно не открывается)
      if (C.autoWin) {
        C.autoWin = false;
        X.ev('tableopen', {});
      }
      const pw = X.getPlayerWin();
      if (pw && !pw.isDestroyed()) pw.webContents.send('table:data', m.d);
      return;
    }
    if (m.t === 'chat' && m.m && typeof m.m === 'object') return X.ev('chat', { m: { ...m.m, net: m.m.net || '@gm' } });
    if (m.t === 'chatlog' && Array.isArray(m.list)) return X.ev('chatlog', { list: m.list });
    if (m.t === 'mod') {
      const v = Math.max(-20, Math.min(20, Math.round(Number(m.v) || 0)));
      return v ? X.ev('mod', { name: String(m.name || 'Модификатор ведущего').slice(0, 60), v }) : undefined;
    }
    // звук саундпада ведущего: свой файл — докачать у ведущего, затем проиграть в главном окне
    if (m.t === 'sfx') {
      const b = /^[a-z0-9-]+\.(mp3|wav)$/.test(String(m.b || '')) ? m.b : '',
        a = X.AUD_RE.test(String(m.a || '')) ? m.a : '';
      (async () => {
        if (a && !fs.existsSync(path.join(X.dirs().AUDIODIR, a))) await X.fetchAsset('aud', a);
        const pw = X.getPlayerWin(),
          w = X.BrowserWindow.getAllWindows()
            .filter(x => x !== pw && !x.isDestroyed())
            .sort((x, y) => x.id - y.id)[0];
        if (w) w.webContents.send('net:ev', { type: 'sfx', b, a, vol: Number.isFinite(Number(m.vol)) ? Number(m.vol) : 1 });
      })().catch(() => {});
      return;
    }
    // видео YouTube ведущего — в главное окно (одно, чтобы звук не двоился)
    if (m.t === 'yt') {
      const pw = X.getPlayerWin(),
        w = X.BrowserWindow.getAllWindows()
          .filter(x => x !== pw && !x.isDestroyed())
          .sort((x, y) => x.id - y.id)[0];
      if (w) w.webContents.send('net:ev', { type: 'yt', v: X.ytOk(m.v) });
      return;
    }
    // музыка и обстановка ведущего: недостающие файлы — докачать у ведущего, затем включить в главном окне
    if (m.t === 'music') {
      const ok = x => x && X.AUD_RE.test(String(x.a || ''));
      const env = (Array.isArray(m.env) ? m.env : []).filter(ok).slice(0, 16),
        mu = ok(m.mus) ? m.mus : null;
      (async () => {
        // файлы — сразу все, а не по одному: один зависший (срок в fetchAsset) не держит остальные;
        // что не скачалось, у игрока просто не звучит (аудит «с пристрастием», п. 2)
        await Promise.all(
          [...env, ...(mu ? [mu] : [])]
            .filter(x => !fs.existsSync(path.join(X.dirs().AUDIODIR, x.a)))
            .map(x => Promise.resolve(X.fetchAsset('aud', x.a)).catch(() => null))
        );
        const pw = X.getPlayerWin(),
          w = X.BrowserWindow.getAllWindows()
            .filter(x => x !== pw && !x.isDestroyed())
            .sort((x, y) => x.id - y.id)[0];
        if (w) w.webContents.send('net:ev', { type: 'music', env, mus: mu });
      })().catch(() => {});
      return;
    }
    // лор и хроника кампании от ведущего: книга сохраняется у игрока (одно окно), картинки скачиваются сразу
    if (m.t === 'lore' && m.d && typeof m.d === 'object' && typeof m.d.id === 'string') {
      C.lore = m.d;
      const pw = X.getPlayerWin(),
        w = X.BrowserWindow.getAllWindows()
          .filter(x => x !== pw && !x.isDestroyed())
          .sort((a, b) => a.id - b.id)[0];
      if (w) w.webContents.send('net:ev', { type: 'lore', book: m.d, gm: String(m.gm || C.gm || ''), host: C.http });
      const names = [
        ...new Set([...JSON.stringify(m.d).matchAll(/vttimg:\/\/(?:i\/)?([a-f0-9]{20}\.(?:png|jpeg|webp|gif))/g)].map(x => x[1])),
      ].filter(n => !fs.existsSync(path.join(X.dirs().IMGDIR, n)));
      (async () => {
        for (const n of names.slice(0, 500)) await X.fetchAsset('img', n);
      })().catch(() => {});
      return;
    }
    if (m.t === 'me') {
      if (m.name) C.name = String(m.name).slice(0, 60);
      if (m.color) C.color = X.colorOk(m.color) || C.color;
      return X.ev('client', { status: clientStatus() });
    }
    // метка другого игрока или ведущего — в окно стола
    if (m.t === 'tgts' && m.m && typeof m.m === 'object' && Array.isArray(m.m.ids)) return X.ev('tgts', { m: m.m });
    if (m.t === 'mark' && m.m && typeof m.m === 'object') {
      for (const w of X.BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('net:mark', m.m);
      return;
    }
    if (m.t === 'players') {
      if (m.gmColor) C.gmColor = X.colorOk(m.gmColor);
      C.players = m.players || [];
      return X.ev('players', { players: m.players });
    }
    if (m.t === 'perms') {
      const was = JSON.stringify(C.perms || null);
      C.perms = m.p || null;
      if (was === JSON.stringify(C.perms)) return;
      return X.ev('perms', { perms: C.perms });
    }
    if (m.t === 'party') {
      C.party = m.p || null;
      return X.ev('party', { party: C.party });
    }
    if (m.t === 'res' && waiting.has(m.id)) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      clearTimeout(w.t);
      // записка партии: ответ целиком (отказ «запись успела измениться» нужен окну как код, а не ошибка)
      if (w.q && w.q.op === 'note')
        return w.res({
          ok: !!m.ok,
          text: String(m.text || ''),
          code: String(m.code || ''),
          rev: Number(m.rev) || 0,
          nid: String(m.nid || ''),
        });
      return m.ok ? w.res(m.text || '') : w.rej(new Error(m.text || 'Отказ'));
    }
    // записки партии, видимые этому игроку
    if (m.t === 'notes' && Array.isArray(m.d)) {
      C.notes = m.d;
      return X.ev('notes', { list: m.d, gm: String(m.gm || C.gm || '') });
    }
    if (m.t === 'bye') {
      // ведущий закончил игру или отключил: без переподключения, и после перезапуска приложения в нее не возвращаться
      C.want = false;
      lastDel();
      return X.ev('bye', { text: m.text });
    }
  }
  // обрывы по пути (туннель localtunnel или Cloudflare не дождался, связь через океан): первое подключение повторяется
  const TRANSIENT =
    /socket hang up|ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EAI_AGAIN|EPIPE|handshake has timed out|Unexpected server response: (5\d\d|408|429)/i;
  const netWhy = e => {
    const raw = String((e && (e.message || e.code)) || e || '');
    if (e && e.code === 'ECONNREFUSED') return 'ведущий не запустил игру или адрес неверный';
    if (/ENOTFOUND/.test(raw)) return 'адрес не найден: проверь, что он скопирован целиком';
    if (/Unexpected server response: 40[34]/.test(raw)) return 'туннель ведущего закрыт или адрес устарел: попроси у ведущего новый адрес';
    if (TRANSIENT.test(raw))
      return `связь оборвалась по пути через туннель (${raw}). Проверь, что у ведущего запущена игра и туннель, и попробуй еще раз; если повторяется — пусть ведущий включит туннель Cloudflare вместо localtunnel`;
    return raw;
  };
  // одно соединение; при обрыве — переподключение с растущей паузой (2, 4, 8 … до 30 секунд)
  function open(first) {
    return new Promise((res, rej) => {
      let settled = false,
        failed = false;
      const settle = err => {
        if (settled) return;
        settled = true;
        failed = !!err;
        if (err) rej(err);
        else res(clientStatus());
      };
      // localtunnel просит заголовок, чтобы пропустить свою страницу-напоминание
      const ws = new WebSocket(C.url, {
        headers: { 'bypass-tunnel-reminder': '1' },
        maxPayload: 64 * 1024 * 1024,
        handshakeTimeout: 15000,
      });
      C.ws = ws;
      C.seen = Date.now();
      ws.on('open', () => X.send(ws, { t: 'hello', v: X.VER, z: 1, cp: 1, pw: C.pw, name: C.name, color: C.color, key: C.key }));
      ws.on('ping', () => (C.seen = Date.now()));
      ws.on('message', (raw, isBin) => {
        C.seen = Date.now();
        let m;
        try {
          m = JSON.parse(textOf(ws, raw, isBin));
        } catch (e) {
          return;
        }
        m = cpIn(ws, m, q => X.send(ws, q));
        if (!m) return;
        if (CHAR_MSG.includes(m.t) && m.c) noExtImg(m.c);
        if (m.t === 'cpfull') {
          const r = cpFull(ws, m);
          return r && X.send(ws, r);
        }
        onClientMsg(m, ws, settle);
      });
      ws.on('close', () => {
        if (C.ws !== ws) return settle(new Error('Соединение закрыто'));
        C.ws = null;
        C.inflight = false;
        // запросы к ведущему без ответа ждут переподключения (уйдут снова); если переподключаться не будем — отказ
        if (!C.want) {
          for (const w of waiting.values()) {
            clearTimeout(w.t);
            w.rej(new Error('Связь с ведущим закрыта'));
          }
          waiting.clear();
        }
        // закрыто до ответа ведущего (без ошибки и без отказа): туннель или сеть оборвали рукопожатие посередине —
        // как «socket hang up», первое подключение повторяется (openRetry)
        if (!settled) {
          const er = new Error('Не удалось подключиться: ' + netWhy(new Error('socket hang up')));
          er.raw = 'socket hang up';
          settle(er);
        }
        // первое подключение не удалось — само не переподключается (повторы первого подключения — openRetry)
        // при возврате в игру после перезапуска повторяет openRetry, экран входа между попытками не мелькает
        if (first && failed) {
          if (C.resume && C.want) return;
          C.want = false;
        }
        if (!C.want) {
          C.state = '';
          return X.ev('client', { status: clientStatus() });
        }
        C.state = 'нет связи';
        X.ev('client', { status: clientStatus() });
        // пауза растет вдвое (1, 2, 4 … 30 с) и чуть дрожит: игроки после обрыва ведущего не бьются о него все сразу
        const ms = Math.min(30000, 1000 * 2 ** C.retry++) + Math.floor(Math.random() * 800);
        clearTimeout(C.timer);
        C.timer = setTimeout(() => C.want && open(false).catch(() => {}), ms);
      });
      ws.on('error', e => {
        if (!settled && first) {
          const er = new Error('Не удалось подключиться: ' + netWhy(e));
          er.raw = String(e.message || e.code || '');
          settle(er);
        }
      });
    });
  }
  // постоянный ключ: «p» и 32 знака (по виду ведущий отличает его от прежнего ключа на один запуск — 24 знака)
  function appKey() {
    const f = X.dirs && X.dirs().DATA ? path.join(X.dirs().DATA, 'net-key.json') : '';
    const k0 = f ? X.readJSON(f) : null;
    if (k0 && newKey(k0.key)) return k0.key;
    const key = 'p' + crypto.randomBytes(16).toString('hex');
    if (f)
      try {
        X.writeJSON(f, { key });
      } catch (e) {
        console.error('net-key', e);
      }
    return key;
  }
  function clientConnect(o = {}) {
    clientLeave(true);
    const a = norm(o.url);
    Object.assign(C, {
      url: a.ws,
      http: a.http,
      name: String(o.name || 'Игрок'),
      color: X.colorOk(o.color),
      pw: String(o.pw || ''),
      state: 'подключение',
      want: true,
      retry: 0,
    });
    Object.assign(C, {
      charId: '',
      rev: 0,
      pending: null,
      sent: null,
      inflight: false,
      last: null,
      big: {},
      players: null,
      perms: null,
      party: null,
    });
    // ключ приложения: постоянный, в папке данных (по нему ведущий узнает переподключение, своих персонажей и записки
    // игрока и того, кого отключил). Прежде ключ был новым на каждый запуск: после перезапуска приложения ведущий
    // не узнавал принесенных персонажей, и их приходилось переносить заново (замечание автора 20.12.2026)
    C.key = C.key || appKey();
    C.resume = o.resume ? Date.now() : false;
    C.autoWin = true;
    // связь молчит дольше 45 секунд (ведущий проверяет ее каждые 20) — соединение мертвое: закрыть и переподключиться
    clearInterval(C.beat);
    C.beat = setInterval(() => {
      // раз в минуту — сверка версии своего персонажа с ведущим (на случай потерянной рассылки)
      if (C.ws && C.state === 'в игре' && C.charId && !C.inflight && !C.pending && Date.now() - (C.chk || 0) > 60000) {
        C.chk = Date.now();
        X.send(C.ws, { t: 'rev', id: C.charId, rev: C.rev });
      }
      if (C.ws && Date.now() - C.seen > 45000)
        try {
          C.ws.terminate();
        } catch (e) {
          /* уже закрыто */
        }
    }, 5000);
    return openRetry();
  }
  // первое подключение: при обрыве по пути — еще две попытки через 2 и 4 секунды (отказ ведущего, неверный пароль и
  // разные версии приложения не повторяются: ответ пришел). Выход или новое подключение во время паузы — без повторов
  async function openRetry() {
    const gen = (C.gen = (C.gen || 0) + 1);
    for (let i = 0; ; i++) {
      C.want = true;
      try {
        return await open(true);
      } catch (e) {
        // возврат в игру после перезапуска (clientResume): ведущий мог еще не запустить игру — повторы до 2 минут
        // на любой обрыв, кроме ответа ведущего (пароль, версия, отключил); дальше — экран входа с тем же адресом
        const back = C.resume && !e.host && Date.now() - C.resume < 120000;
        if (C.gen !== gen || (!back && (i >= 2 || !TRANSIENT.test(e.raw || '')))) throw e;
        C.state = back ? 'возвращаюсь в игру' : `подключение, попытка ${i + 2} из 3`;
        X.ev('client', { status: clientStatus() });
        await new Promise(r => setTimeout(r, back ? 3000 : 2000 * (i + 1)));
        if (C.gen !== gen) throw e;
      }
    }
  }
  // последняя игра игрока (DATA/net-last.json): после перезапуска приложения игрок возвращается в нее сам, без экрана
  // входа (замечание автора 20.12.2026). Пароль — через защищенное хранилище Windows (safeStorage), если оно есть.
  // Забывается по «Отключиться», «Закончить игру» ведущего, отключению ведущим и отказу ведущего (пароль, версия)
  const lastFile = () => (X.dirs && X.dirs().DATA ? path.join(X.dirs().DATA, 'net-last.json') : '');
  const safe = () => {
    try {
      const { safeStorage } = require('electron');
      return safeStorage && safeStorage.isEncryptionAvailable() ? safeStorage : null;
    } catch (e) {
      return null;
    }
  };
  function lastSave() {
    const f = lastFile(),
      S = safe();
    if (!f) return;
    const pw = !C.pw ? { pw: '' } : S ? { pwe: S.encryptString(C.pw).toString('base64') } : { pw: C.pw };
    X.writeJSON(f, { url: C.http, name: C.name, color: C.color || '', ...pw, t: Date.now() });
  }
  function lastDel() {
    const f = lastFile();
    if (f) fs.rm(f, { force: true }, () => {});
  }
  // при запуске приложения: была игра (не дольше 3 суток назад) и игрок из нее не выходил — подключиться снова
  function clientResume() {
    if (C.want || C.resumed) return null;
    C.resumed = true;
    const f = lastFile(),
      L = f ? X.readJSON(f) : null;
    if (!L || !L.url || Date.now() - (Number(L.t) || 0) > 3 * 86400000) return null;
    let pw = String(L.pw || '');
    try {
      if (L.pwe) pw = safe() ? safe().decryptString(Buffer.from(String(L.pwe), 'base64')) : '';
    } catch (e) {
      pw = '';
    }
    X.ev('toast', { text: 'Возвращаюсь в сетевую игру: ' + L.url });
    const p = clientConnect({ url: L.url, name: L.name, color: L.color, pw, resume: true }),
      gen = C.gen;
    p.catch(e => {
      // за это время игрок мог подключиться сам — его подключение не трогается
      if (C.gen !== gen) return;
      C.resume = false;
      C.want = false;
      C.state = '';
      X.ev('client', { status: clientStatus() });
      X.ev('err', { text: 'Не удалось вернуться в игру. ' + e.message + '. Если ведущий дал новую ссылку — подключись по ней' });
    });
    return true;
  }
  function clientLeave(quiet) {
    C.want = false;
    // «Отключиться» по кнопке: после перезапуска в эту игру не возвращаться
    if (!quiet) lastDel();
    C.gen = (C.gen || 0) + 1;
    // штатный выход: ведущий узнает, что игрок ушел сам, а не потерял связь
    if (C.ws && C.state === 'в игре') X.send(C.ws, { t: 'leave' });
    for (const w of waiting.values()) {
      clearTimeout(w.t);
      w.rej(new Error('Связь с ведущим закрыта'));
    }
    waiting.clear();
    clearTimeout(C.timer);
    clearInterval(C.beat);
    if (C.ws) {
      try {
        C.ws.close();
      } catch (e) {
        /* уже закрыто */
      }
    }
    C.ws = null;
    C.charId = '';
    C.state = '';
    C.pending = C.sent = null;
    C.inflight = false;
    if (!quiet) X.ev('client', { status: clientStatus() });
    return clientStatus();
  }
  // окно игроков у игрока: при открытии — стол целиком из запомненного
  function playerWinReady(pw) {
    if (C.want && C.last && pw && !pw.isDestroyed()) pw.webContents.send('table:data', { ...C.last, big: C.big });
  }
  return {
    C,
    clientStatus,
    clientReq,
    sendChar,
    clientConnect,
    clientLeave,
    clientResume,
    playerWinReady,
    imgsOut,
    prepOut,
    staleSave,
    settled,
  };
}
module.exports = { makeClient };
