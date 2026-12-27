const crypto = require('crypto');
const { oldKey, newKey, ownNick } = require('./net-wire');
// Сервер ведущего: разбор сообщений подключенного игрока. Вход один — onMsg: до входа в игру принимается только
// приветствие (hello), потом пределы частоты и размера, потом таблица «вид сообщения (m.t) → обработчик» (аудит 8, В1;
// прежде — цепочка из трех частей onMsg_1…3). Новый вид сообщения — одно правило on('вид', (m, raw, now) => { … }),
// первой строкой — проверка входа (поля, размер). X — доступ к переменным подключения (net-main.js).
// VTT Workshop © Sardor Isakhodjaev
function makeNetMsg(X) {
  const BY = new Map(),
    on = (t, run) => BY.set(t, run);
  // ограничения: до входа — только приветствие небольшого размера; потом — частота и размер сообщений
  function hello(m, raw) {
    if (m.t !== 'hello' || String(raw).length > 4096) return X.ws.close();
    const no = text => (X.send(X.ws, { t: 'err', text }), setTimeout(() => X.ws.close(), 200));
    if (Number(m.v) !== X.VER) return no('Разные версии приложения у тебя и у ведущего: обновите приложение до одной версии');
    const now = Date.now(),
      fl = X.fails.get(X.c.ip);
    if (fl && fl.until > now) return no('Слишком много неверных паролей: подожди минуту');
    // общий предел (аудит 5, п. 23): адрес можно менять (IPv6, туннель без настоящего адреса), поэтому после 30
    // неверных паролей за минуту от всех вместе пароль минуту не проверяется
    // уже входившие в эту игру (адрес или ключ приложения) общим пределом не блокируются: иначе чужой подбор пароля
    // минуту за минутой не пускал бы своих игроков (внешний аудит 2, п. 8)
    const good = X.H.good || new Set();
    if (X.failAll.until > now && !good.has('ip:' + X.c.ip) && !(m.key && good.has('k:' + String(m.key).slice(0, 40))))
      return no('Слишком много неверных паролей: подожди минуту');
    // пароль сравнивается постоянным по времени способом
    const a = Buffer.from(String(m.pw || '')),
      b = Buffer.from(X.H.pw || '');
    if (X.H.pw && (a.length !== b.length || !crypto.timingSafeEqual(a, b))) {
      const k = ((fl && fl.n) || 0) + 1;
      // много адресов: уходят самые старые записи, а не все сразу (иначе сброс открывал бы подбор заново)
      if (X.fails.size > 5000) for (const key of [...X.fails.keys()].slice(0, 1000)) X.fails.delete(key);
      X.fails.set(X.c.ip, k >= 5 ? { n: 0, until: now + 60000 } : { n: k, until: 0 });
      if (now - X.failAll.t > 60000) ((X.failAll.t = now), (X.failAll.n = 0));
      if (++X.failAll.n >= 30) ((X.failAll.until = now + 60000), (X.failAll.n = 0), (X.failAll.t = now));
      return no('Неверный пароль');
    }
    X.fails.delete(X.c.ip);
    // отключенный ведущим не возвращается в эту игру
    if (X.H.banned.has(String(m.key || '')) || (X.c.ip && !X.LOOP.test(X.c.ip) && X.H.banned.has('ip:' + X.c.ip)))
      return no('Ведущий отключил тебя от этой игры');
    // не больше 32 игроков сразу (внешний аудит 2, п. 8)
    if ([...X.H.clients.values()].filter(o => o.ok && o.key !== String(m.key || '').slice(0, 40)).length >= 32)
      return no('В игре уже 32 игрока — больше сервер ведущего не принимает');
    X.c.ok = true;
    if (X.H.good) X.H.good.add('ip:' + X.c.ip).add('k:' + String(m.key || '').slice(0, 40));
    clearTimeout(X.wait);
    X.unpend();
    // переподключение: прежнее соединение того же приложения (тот же ключ) могло еще не закрыться — оно уступает место
    X.c.key = String(m.key || '').slice(0, 40);
    for (const o of [...X.H.clients.values()])
      if (X.c.key && o.key === X.c.key) {
        X.H.clients.delete(o.id);
        try {
          o.ws.terminate();
        } catch (e) {
          /* уже закрыто */
        }
      }
    // имена игроков не повторяются: по имени ведущий раздает разрешения
    const base =
      String(m.name || 'Игрок')
        .trim()
        .slice(0, 40) || 'Игрок';
    X.c.name = X.freeName(base, X.c);
    X.c.color = X.freeColor(m.color, X.c);
    X.H.clients.set(X.c.id, X.c);
    X.H.playersSent = null;
    X.H.partySent = null;
    // собеседник умеет двоичные сжатые кадры: дальше большие сообщения идут сжатыми
    X.ws._z = !!m.z && !process.env.VTT_NET_NOZ;
    // и листы персонажей изменениями (cpOut)
    X.ws._cp = !!m.cp && !process.env.VTT_NET_NOCP;
    X.c.ftok = crypto.randomBytes(16).toString('hex');
    X.send(X.ws, {
      t: 'welcome',
      ftok: X.c.ftok,
      z: 1,
      cp: 1,
      run: X.H.run || '',
      v: X.VER,
      gm: X.H.name,
      gmColor: X.H.color,
      name: X.c.name,
      color: X.c.color,
      chars: X.charsFor(X.c),
      perms: X.permsOf(X.c),
      party: X.partyOut(),
    });
    X.c.permSent = JSON.stringify(X.permsOf(X.c));
    // стол сразу целиком: последнее состояние и все крупные части; пропущенный чат — последние записи
    X.fullTable(X.c);
    if (X.H.chatLog.length) X.send(X.ws, { t: 'chatlog', list: X.H.chatLog });
    // лор и хроника кампании — то, что ведущий отдает игрокам
    if (X.H.lore) X.send(X.ws, { t: 'lore', d: X.H.lore, gm: X.H.name });
    // записки партии, которые этот игрок видит
    X.c.notesJ = '';
    X.pushNotes(X.c);
    // музыка и обстановка, что уже играют у ведущего: место в музыке — с поправкой на прошедшее время
    if (X.H.music) X.send(X.ws, X.musicNow());
    if (X.H.yt) X.send(X.ws, X.ytNow());
    X.ev('join', { name: X.c.name });
    return X.pushPlayers();
  }
  on('pick', m => {
    const id = String(m.id || '');
    // без номера — игрок отпускает персонажа (выберет другого)
    if (!id) {
      X.c.charId = X.c.charName = '';
      X.send(X.ws, { t: 'unpick' });
      return X.pushPlayers();
    }
    const no = text => X.send(X.ws, { t: 'err', text, pick: id });
    // только персонажи этой игры: номер чужого (другой кампании) игрок мог бы подобрать или подсмотреть
    if (!X.listChars(X.H.campId, X.H.campName).some(x => x.id === id)) return no('Персонаж не найден в этой игре');
    if (!X.charsFor(X.c).some(x => x.id === id && !x.limited)) return no('Ведущий не выдал тебе этого персонажа');
    const other = X.takenBy(id, X.c.id, X.c.key);
    if (other) return no('Этого персонажа уже взял ' + other);
    const ch = X.readJSON(X.charPath(id));
    if (!ch || ch.netHost) return no('Персонаж не найден');
    // свой персонаж с прежним ключом на один запуск (узнан по нику хозяина, accOk): дальше — по постоянному ключу
    if (ch.netByKey && oldKey(ch.netByKey) && newKey(X.c.key) && ch.netByKey !== X.c.key) {
      ch.netByKey = X.c.key;
      X.writeJSON(X.charPath(id), ch);
    }
    X.c.charId = id;
    X.c.charName = ch.name || '';
    X.H.hold.delete(id);
    X.send(X.ws, { t: 'char', c: X.pub(ch), mine: true });
    X.sendPerms();
    X.ev('pick', { name: X.c.name, charName: X.c.charName });
    return X.pushPlayers();
  });
  // игрок уходит сам («Выйти из игры» или закрытие приложения): дальше закрытие связи — штатный выход, а не вылет
  on('leave', () => {
    X.c.bye = true;
    return;
  });
  // сверка раз в минуту: у игрока не та версия его персонажа (потерялась рассылка) — ему уходит версия ведущего
  on('rev', m => {
    if (!X.c.charId || m.id !== X.c.charId) return;
    const cur = X.readJSON(X.charPath(X.c.charId));
    if (cur && (Number(cur.rev) || 0) !== Number(m.rev)) X.send(X.ws, { t: 'char', c: X.pub(cur) });
    return;
  });
  // игрок приносит своего персонажа из своего приложения: он ложится у ведущего в кампанию игры, выдан этому игроку
  // и сразу становится его персонажем. Повторная отправка того же персонажа тем же игроком обновляет его
  on('upload', (m, raw, now) => {
    const src = m.c,
      no = text => X.send(X.ws, { t: 'err', text });
    // не больше 20 персонажей за 10 минут с одного соединения (аудит 5, п. 22: по 32 МБ заполнили бы диск ведущего)
    X.c.upL = (X.c.upL || []).filter(t => now - t < 600000);
    if (X.c.upL.length >= 20) return no('Слишком много персонажей подряд: подожди несколько минут');
    X.c.upL.push(now);
    if (!src || typeof src !== 'object' || !src.system || !src.data || typeof src.data !== 'object') return no('Это не персонаж');
    // с картинками персонажа внутри (первая отправка за соединение, net-client.js imgsOut) — как у правки персонажа
    if (String(raw).length > 32 * 1024 * 1024) return no('Персонаж слишком большой (больше 32 МБ)');
    let id = X.safeId(String(src.id || ''));
    // тот же свой персонаж с другим номером (удален и снова импортирован из файла, замечание автора 20.12.2026): ложится
    // на прежнего (свой по ключу, прежнему ключу и нику или выдан ведущим этому нику; то же имя и система; свободен), а не вторым рядом
    if (id && !X.readJSON(X.charPath(id))) {
      const low = v =>
          String(v || '')
            .trim()
            .toLowerCase(),
        twin = X.listChars(X.H.campId, X.H.campName).find(
          x =>
            !x.petOf &&
            x.system === src.system &&
            low(x.name) === low(src.name) &&
            (x.byKey
              ? (X.c.key && x.byKey === X.c.key) || (oldKey(x.byKey) && ownNick(x, X.c.name))
              : !!x.acc && x.acc.mode === 'owners' && X.accOk({ acc: x.acc, byKey: '', by: x.by }, X.c.name, X.c.key)) &&
            !X.takenBy(x.id, X.c.id, X.c.key)
        );
      if (twin) id = twin.id;
    }
    const ex = id ? X.readJSON(X.charPath(id)) : null;
    const ownsEx =
      ex &&
      // свой по постоянному ключу приложения; по нику — только если ключа у персонажа нет (ник отсутствующего игрока можно занять)
      // прежний ключ на один запуск (до 20.12.2026, oldKey) — по нику хозяина: ключ сейчас заменится постоянным
      ((ex.netByKey
        ? (X.c.key && ex.netByKey === X.c.key) ||
          (oldKey(ex.netByKey) && X.accOk({ acc: ex.netAccess, byKey: ex.netByKey, by: ex.netBy }, X.c.name, ''))
        : ex.netBy === X.c.name) ||
        (ex.netAccess &&
          ex.netAccess.mode === 'owners' &&
          X.accOk({ acc: ex.netAccess, byKey: ex.netByKey, by: ex.netBy }, X.c.name, X.c.key)));
    // своего персонажа сейчас ведет другой подключенный игрок (или он переподключается): его игра не перезаписывается —
    // принесенный ложится отдельной копией с новым номером
    const busyBy = ex && ownsEx ? X.takenBy(id, X.c.id, X.c.key) : '';
    const busy = !!busyBy;
    const prev = busy ? null : ex;
    if (!id || (ex && !ownsEx) || busy) id = crypto.randomBytes(6).toString('hex');
    // ведущий запретил править лист: свой персонаж не перезаписывается, игроку — версия ведущего
    else if (ex && !X.permsOf(X.c).sheet) {
      X.c.charId = id;
      X.c.charName = ex.name;
      X.H.hold.delete(id);
      X.send(X.ws, { t: 'char', c: X.pub(ex), mine: true, conflict: true, denied: true });
      X.sendPerms();
      return X.refreshChars();
    } else if (ex && X.bare(ex) !== X.bare(src)) X.histAdd(ex, `Версия ведущего до подключения игрока ${X.c.name}`);
    const ch = {
      ...src,
      id,
      name: String(src.name || 'Без имени').slice(0, 120),
      campId: X.H.campId || '',
      campaign: X.H.campName || '',
      netBy: X.c.name,
      netByKey: X.c.key || '',
      // ник мог смениться: прежние имена в списке остаются, новое добавляется
      netAccess: {
        mode: 'owners',
        who: [...new Set([...((prev && prev.netAccess && prev.netAccess.who) || []), X.c.name])],
        // ники самого хозяина (их вписала программа, а не ведущий): по ним без ключа персонажа не взять
        self: [...new Set([...((prev && prev.netAccess && prev.netAccess.self) || []), X.c.name])],
      },
      rev: ((prev && Number(prev.rev)) || 0) + 1,
    };
    for (const k of ['netHost', 'netDirty', 'netKey', 'netMine', 'netRun', '_pets']) delete ch[k];
    X.writeJSON(X.charPath(id), ch);
    // данные поменялись: автокопия и другие окна это видят (внешний аудит 2, п. 5)
    X.bump();
    // спутники принесенного персонажа — своими листами (только если номер хозяина не сменился)
    if (id === src.id) X.petsIn(ch, src._pets);
    X.c.charId = id;
    X.c.charName = ch.name;
    X.H.hold.delete(id);
    X.send(X.ws, { t: 'char', c: X.pub(ch), mine: true, ...(src.id && src.id !== id ? { from: String(src.id).slice(0, 40) } : {}) });
    X.sendPerms();
    X.ev('roster', {});
    X.ev('toast', {
      text: busy
        ? `${X.c.name} принес копию персонажа «${ch.name}»: его сейчас ведет ${busyBy}`
        : `${X.c.name} ${ex ? 'обновил' : 'принес'} персонажа «${ch.name}»`,
    });
    return X.refreshChars();
  });
  on('char', (m, raw) => {
    // игрок меняет только своего персонажа; сохраняется у ведущего. Правка принимается, только если сделана
    // на текущей версии (base = rev у ведущего): иначе ведущий успел поменять персонажа — игроку уходит его версия
    const ch = m.c;
    if (!ch || ch.id !== X.c.charId) return;
    // лист без данных (сбой или измененное приложение игрока) не ложится поверх настоящего
    if (!ch.data || typeof ch.data !== 'object') return X.send(X.ws, { t: 'err', text: 'Лист пришел без данных и не записан' });
    const petsGot = ch._pets;
    delete ch._pets;
    const cur = X.readJSON(X.charPath(ch.id));
    if (!cur) {
      X.c.charId = X.c.charName = '';
      X.send(X.ws, { t: 'err', text: 'Ведущий удалил этого персонажа', pick: ch.id });
      return X.pushPlayers();
    }
    const rev = Number(cur.rev) || 0;
    if (String(raw).length > 32 * 1024 * 1024) return X.send(X.ws, { t: 'char', c: X.pub(cur), conflict: true });
    // ведущий запретил править лист: правка не принимается, игроку — версия ведущего
    if (!X.permsOf(X.c).sheet) return X.send(X.ws, { t: 'char', c: X.pub(cur), conflict: true, denied: true });
    const stale = Number(m.base) !== rev;
    delete ch.netHost;
    delete ch.netDirty;
    delete ch.netRun;
    delete ch.netMine;
    // кампанию и доступ персонажа меняет только ведущий: иначе игрок вывел бы персонажа из игры, перенес в чужую кампанию
    // или открыл его другим игрокам
    for (const k of ['campId', 'campaign', 'netAccess', 'netBy', 'netByKey']) {
      if (cur[k] !== undefined) ch[k] = cur[k];
      else delete ch[k];
    }
    // ссылки, которые ведущий еще не скачал, — из его листа, а не от игрока (аудит 5, п. 1)
    const ext = [...new Set([...(Array.isArray(cur.extImg) ? cur.extImg : []), ...(ch.extImg || [])])].filter(u => typeof u === 'string');
    if (ext.length) {
      const at = {};
      for (const u of ext) {
        const v = (ch.extAt && Object.hasOwn(ch.extAt, u) && ch.extAt[u]) || (cur.extAt && Object.hasOwn(cur.extAt, u) && cur.extAt[u]);
        if (typeof v === 'string') at[u] = v;
      }
      ((ch.extImg = ext), (ch.extAt = at));
    } else (delete ch.extImg, delete ch.extAt);
    // правка на старой версии: ведущий успел поменять персонажа — игроку его версия. Но тот же лист, что уже принят
    // (повтор после потерянного подтверждения, net-client.js), — просто подтверждение, без ложного конфликта
    if (stale)
      return X.send(X.ws, X.bare(ch) === X.bare(cur) ? { t: 'ack', id: ch.id, rev } : { t: 'char', c: X.pub(cur), conflict: true });
    // спутники игрока — своими листами; правка без изменений (повторная запись того же) — версия не растет
    const petsN = X.petsIn({ ...ch, campId: cur.campId, campaign: cur.campaign }, petsGot);
    if (petsN) X.ev('char', { id: ch.id, from: X.c.name, pets: petsN });
    if (X.bare(ch) === X.bare(cur) && !petsN) return X.send(X.ws, { t: 'ack', id: ch.id, rev });
    ch.rev = rev + 1;
    ch.updated = new Date().toISOString();
    X.writeJSON(X.charPath(ch.id), ch);
    // какой номер версии записан правкой игрока: запись ведущего с меньшим номером — поверх нее (beforeSave)
    (X.H.byPlayer = X.H.byPlayer || new Map()).set(ch.id, ch.rev);
    X.bump(true);
    X.ev('char', { id: ch.id, from: X.c.name });
    X.renamed(X.c, ch);
    // для проверок: правка принята, но связь рвется до подтверждения
    if (X.H.noAck) {
      X.H.noAck = false;
      return X.ws.terminate();
    }
    return X.send(X.ws, { t: 'ack', id: ch.id, rev: ch.rev });
  });
  // версия игрока, которую ведущий не принял (он тоже менял персонажа — главнее ведущий, решение автора 16.12.2026):
  // в историю версий у ведущего. why 'game' — правка в игре (встречная правка, старая копия листа), иначе — вне игры
  on('offline', (m, raw) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(m.c && m.c.id === X.c.charId && String(raw).length < 32 * 1024 * 1024)) return;
    const cur = X.readJSON(X.charPath(X.c.charId));
    if (!cur || X.bare(m.c) === X.bare(cur)) return;
    const game = m.why === 'game';
    X.histAdd(
      { ...m.c, campId: cur.campId, campaign: cur.campaign },
      game
        ? `Правка игрока ${X.c.name} в игре (не принята: ведущий одновременно менял персонажа)`
        : `Версия игрока ${X.c.name}, сделанная вне игры (не принята: ведущий тоже менял персонажа)`
    );
    return X.ev('char', { id: X.c.charId, from: X.c.name, offline: game ? 'game' : true });
  });
  on('chat', m => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    // убирать записи у всех может только ведущий
    if (!(m.m && typeof m.m === 'object') || m.m.del) return;
    // игрок говорит только от своего персонажа (без него — от своего ника), не от ведущего и не от чужих
    const msg = { ...m.m, who: X.c.charName || X.c.name, net: X.c.name, netColor: X.c.color };
    delete msg.q;
    X.logChat(msg);
    // шепот: адресату (по нику или имени персонажа) и ведущему
    if (msg.kind === 'w') {
      for (const o of X.whisperTo(msg.to, X.c)) X.send(o.ws, { t: 'chat', m: msg });
      return X.ev('chat', { m: msg });
    }
    // скрытые броски игрока (только ведущему, вслепую) другим игрокам не уходят
    const hid = X.SECRET.has(msg.vis) ? X.stub(msg) : msg;
    if (hid) for (const o of X.H.clients.values()) if (o !== X.c && o.ok) X.send(o.ws, { t: 'chat', m: hid });
    return X.ev('chat', { m: msg });
  });
  // бросок вслепую: игрок прислал заявку без чисел, бросает окно ведущего; игрокам, и ему самому, уйдет «??? скрыто»
  on('blind', (m, raw) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(m.spec && typeof m.spec === 'object') || String(raw).length > 16 * 1024) return;
    return X.evOne('blind', { spec: m.spec, who: X.c.charName || X.c.name, color: X.c.color });
  });
  // ход токеном: свой токен или токен партии; что разрешено — решает стол ведущего по разрешениям игрока
  on('move', m => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(m.tokenId && Number.isFinite(+m.x) && Number.isFinite(+m.y))) return;
    return X.evOne('move', {
      tokenId: String(m.tokenId).slice(0, 40),
      x: Math.max(0, +m.x),
      y: Math.max(0, +m.y),
      // направление взгляда (градусы), если задано
      ...(Number.isFinite(+m.face) && m.face !== null ? { face: ((+m.face % 360) + 360) % 360 } : {}),
      charId: X.c.charId,
      name: X.c.name,
      perms: X.permsOf(X.c),
    });
  });
  // запросы к партии и вещам: состав партии (join, quit), общий инвентарь (put, take), передача другому (give).
  // Выполняет их приложение ведущего (net.js), ответ уходит игроку как res
  on('req', (m, raw) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!m.id) return;
    const P = X.permsOf(X.c),
      op = String(m.op || ''),
      no = text => X.send(X.ws, { t: 'res', id: m.id, ok: false, text });
    // полная сцена заново: у игрока не сошлась версия разницы по токенам
    if (op === 'table') {
      X.c.tv = 0;
      X.fullTable(X.c);
      return X.send(X.ws, { t: 'res', id: m.id, ok: true });
    }
    // записка партии: право и номер версии проверяются здесь, записывает окно ведущего (персонаж не нужен)
    if (op === 'note') {
      const act = String(m.act || ''),
        n = m.nid ? X.H.notes.find(x => x.id === String(m.nid)) : null,
        who = X.c;
      if (String(raw).length > 2 * 1024 * 1024) return no('Записка слишком большая');
      if (!['new', 'put', 'own', 'del'].includes(act)) return no('Неизвестный запрос');
      // повтор запроса после обрыва (тот же id): прежний ответ, без новой сверки версии — иначе ложный «конфликт»
      const rid = String(m.id).slice(0, 40);
      if (X.H.done.has(rid)) return X.send(X.ws, { t: 'res', id: rid, ...X.H.done.get(rid) });
      if (X.H.running.has(rid)) return X.H.running.set(rid, X.c.key);
      if (act !== 'new' && (!n || !X.nSee(n, who))) return no('Этой записки нет или она скрыта от тебя');
      if (act === 'put' && !X.nEdit(n, who)) return no('Нет права править эту записку');
      if ((act === 'own' || act === 'del') && !X.nOwn(n, who)) return no('Это может только владелец записки или ведущий');
      if (act === 'put' && Number(m.base) !== Number(n.rev)) {
        // свежая версия уходит раньше ответа: игрок покажет ее и сохранит свой текст ниже
        X.pushNotes(X.c);
        return X.send(X.ws, { t: 'res', id: m.id, ok: false, text: 'Запись успела измениться', code: 'conflict', rev: n.rev });
      }
      X.H.running.set(rid, X.c.key);
      const q = { op, act, rid, cid: X.c.id, who: X.c.name, key: X.c.key || '', nid: n ? n.id : '' };
      for (const k of ['title', 'html', 'nk', 'parent', 'base']) if (m[k] != null) q[k] = m[k];
      if (m.own && typeof m.own === 'object') q.own = { see: m.own.see, edit: m.own.edit };
      // запись бестиария игрока: поля проверяет окно ведущего (party-notes.js bstClean)
      if (m.bst && typeof m.bst === 'object') q.bst = { kind: m.bst.kind, grp: m.bst.grp, vuln: m.bst.vuln };
      return X.evOne('req', q);
    }
    if (!X.c.charId) return no('Сначала выбери персонажа');
    if (!['join', 'quit', 'put', 'take', 'give'].includes(op)) return no('Неизвестный запрос');
    if ((op === 'put' || op === 'take') && !P.loot) return no('Ведущий не разрешил брать и класть в общий инвентарь');
    if (op === 'give' && !P.give) return no('Ведущий не разрешил передавать предметы');
    const rid = String(m.id).slice(0, 40);
    if (X.H.done.has(rid)) return X.send(X.ws, { t: 'res', id: rid, ...X.H.done.get(rid) });
    if (X.H.running.has(rid)) return X.H.running.set(rid, X.c.key);
    X.H.running.set(rid, X.c.key);
    // персонаж, имя и разрешения — с сервера, а не из сообщения игрока
    return X.evOne('req', { ...m, rid, cid: X.c.id, op, from: X.c.charId, who: X.c.name, charId: X.c.charId, perms: X.permsOf(X.c) });
  });
  on('ping', () => {
    return X.send(X.ws, { t: 'pong' });
  });
  // стол игрока: правка своего токена, урон по цели, инициатива; конец своего хода — решает стол ведущего (net.js)
  on('patch', (m, raw) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(m.tokenId && String(raw).length < 64 * 1024)) return;
    if (!X.c.charId) return;
    return X.evOne('patch', {
      sid: String(m.sid || '').slice(0, 40),
      tokenId: String(m.tokenId).slice(0, 40),
      f: m.f && typeof m.f === 'object' ? m.f : null,
      // урон или лечение и инициатива от игрока — в разумных пределах (решает все равно ведущий)
      hp: Number.isFinite(+m.hp) ? Math.max(-10000, Math.min(10000, +m.hp)) : null,
      // пусто — не ноль: +null дал бы инициативу 0
      init: m.init != null && m.init !== '' && Number.isFinite(+m.init) ? Math.max(-1000, Math.min(1000, +m.init)) : null,
      log: String(m.log || '').slice(0, 2000),
      charId: X.c.charId,
      name: X.c.name,
      perms: X.permsOf(X.c),
    });
  });
  on('turn', m => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!m.tokenId) return;
    if (!X.c.charId) return;
    return X.evOne('turn', { tokenId: String(m.tokenId).slice(0, 40), charId: X.c.charId, name: X.c.name, perms: X.permsOf(X.c) });
  });
  // игрок меняет ник или цвет прямо в игре
  on('me', m => {
    const base = String(m.name || '')
      .trim()
      .slice(0, 40);
    const old = X.c.name;
    if (base && base !== X.c.name) X.c.name = X.freeName(base, X.c);
    if (m.color) X.c.color = X.freeColor(m.color, X.c);
    // цели хранятся по нику: прежний ник — пустой список, иначе его уголки остались бы до конца игры
    if (old && old !== X.c.name) {
      const tg = { name: old, color: X.c.color, ids: [] };
      for (const o of X.H.clients.values()) if (o !== X.c && o.ok) X.send(o.ws, { t: 'tgts', m: tg });
      X.ev('tgts', { m: tg });
    }
    X.send(X.ws, { t: 'me', name: X.c.name, color: X.c.color });
    // доступ к персонажам, записки и разрешения ведущий раздает и по нику: с новым ником они другие
    if (old !== X.c.name) {
      X.sendPerms();
      X.pushNotes(X.c);
      return X.refreshChars();
    }
    return X.pushPlayers();
  });
  // метка игрока на карте: ведущему (все его окна) и другим игрокам; не чаще трех в секунду
  // щелчок игрока по зоне-триггеру: действие выполняет стол ведущего
  on('zone', (m, raw, now) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(typeof m.id === 'string')) return;
    if (now - (X.c.zoneT || 0) < 500) return;
    X.c.zoneT = now;
    // вещи на карте — только с разрешением «Брать вещи» и своим персонажем; поставить токен — только своим (аудит 5, п. 10)
    if (/^(take|stash):/.test(m.id) && (!X.permsOf(X.c).loot || !X.c.charId)) return;
    if (/^(p?place|sback|lamp|face|puz):/.test(m.id) && !X.c.charId) return;
    return X.evOne('zone', {
      id: m.id.slice(0, 40),
      ...(typeof m.ans === 'string' ? { ans: m.ans.slice(0, 400) } : {}),
      sid: String(m.sid || '').slice(0, 40),
      charId: X.c.charId || '',
      name: X.c.name,
      perms: X.permsOf(X.c),
    });
  });
  // цели игрока (клавиша T): видны ведущему и другим игрокам его цветом
  on('tgts', m => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!Array.isArray(m.ids)) return;
    const tg = {
      name: X.c.name,
      color: X.c.color,
      ids: m.ids.map(x => String(x).slice(0, 40)).slice(0, 20),
      src: String(m.src || '').slice(0, 40),
    };
    for (const o of X.H.clients.values()) if (o !== X.c && o.ok) X.send(o.ws, { t: 'tgts', m: tg });
    return X.ev('tgts', { m: tg });
  });
  on('mark', (m, raw, now) => {
    // вход: сообщение не того вида, размера или без нужных полей не разбирается
    if (!(Number.isFinite(+m.x) && Number.isFinite(+m.y))) return;
    // эффект атаки игрока (table-autofx.js): вид, стихия и числа; свой предел частоты
    const F = m.fx && typeof m.fx === 'object' ? m.fx : null,
      kT = F ? 'fxT' : 'markT';
    if (now - (X.c[kT] || 0) < (F ? 100 : 300)) return;
    X.c[kT] = now;
    const n6 = v => Math.max(-1e6, Math.min(1e6, Number(v) || 0));
    // сдвиг экранов к метке — только с разрешением ведущего
    const mk = {
      x: Math.max(0, +m.x),
      y: Math.max(0, +m.y),
      sid: String(m.sid || '').slice(0, 40),
      name: X.c.name,
      color: X.c.color,
      t: now,
      pull: !!m.pull && !!X.permsOf(X.c).pull,
      ...(F
        ? {
            fx: {
              k: String(F.k).slice(0, 10),
              el: String(F.el).slice(0, 12),
              x: n6(F.x),
              y: n6(F.y),
              x2: n6(F.x2),
              y2: n6(F.y2),
              n: n6(F.n),
              h: F.h ? 1 : 0,
            },
          }
        : {}),
    };
    for (const o of X.H.clients.values()) if (o !== X.c && o.ok) X.send(o.ws, { t: 'mark', m: mk });
    return X.ev('mark', { m: mk });
  });
  function onMsg(m, raw) {
    if (!X.c.ok) return hello(m, raw);
    // частота: не больше 40 сообщений в секунду (ходы токеном при перетаскивании), запросов — 10
    const now = Date.now();
    if (now - (X.c.win || 0) > 1000) {
      X.c.win = now;
      X.c.cnt = 0;
      X.c.rq = 0;
      X.c.ch = 0;
    }
    // листы персонажа: игрок шлет следующий только после ответа на прежний — больше 8 в секунду не бывает;
    // и не больше 256 МБ за 10 с от одного игрока (внешний аудит 2, п. 8: расход памяти и времени ведущего)
    if (now - (X.c.bw || 0) > 10000) ((X.c.bw = now), (X.c.bytes = 0));
    if ((X.c.bytes = (X.c.bytes || 0) + String(raw).length) > 256 * 1024 * 1024) return X.ws.close();
    if ((m.t === 'char' || m.t === 'offline') && ++X.c.ch > 8) return;
    // предел частоты: правки листа и просьбы (у них свой предел и ответ) не выбрасываются молча
    if (++X.c.cnt > 40 && m.t !== 'char' && m.t !== 'req') return;
    if (m.t === 'req' && ++X.c.rq > 10) return X.send(X.ws, { t: 'res', id: m.id, ok: false, text: 'Слишком часто — подожди секунду' });
    if (m.t === 'chat' && String(raw).length > ((m.m && m.m.kind) === 'img' ? 800 * 1024 : 64 * 1024)) return;
    const run = BY.get(m.t);
    return run ? run(m, raw, now) : undefined;
  }
  return { onMsg, types: () => [...BY.keys()] };
}
module.exports = { makeNetMsg };
