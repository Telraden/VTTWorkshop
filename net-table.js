const { WebSocket } = require('ws');
// Стол игрокам: снимок сцены, разница с тем, что уже у игрока, очередь и крупные части кусками, отстающие игроки
// VTT Workshop © Sardor Isakhodjaev. Вынесено из net-main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makeTable(X) {
  // ---------- стол игрокам ----------
  // Что уходит игроку: после полной сцены (при входе, смене сцены, по запросу) — только разница с тем, что у него уже есть:
  // изменившиеся и удаленные токены с порядком, измененные поля сцены и верхнего уровня (стены, рисунки, заметки, персонажи…), разведанное и маска тумана.
  // Состояние игрока — ссылка на слепок рассылки (c.tP): игроки с одним и тем же слепком получают одну и ту же строку (сериализуется и сжимается один раз).
  // Игрок, у которого очередь отправки переполнена (медленная связь), пропускает промежуточные состояния: следующая отправка уже сравнивается с тем, что у него реально есть.
  const SLOTS = ['explored', 'fogMask'];
  const SAMEM = '\u0002same';
  const LAGB = 384 * 1024; // больше этого в очереди — игрок не успевает, новые состояния ждут
  const CHUNK = 160 * 1024; // крупные части режутся на куски: между ними проходят чат и броски
  const BIGMIN = 200 * 1024; // меньше этого крупные части уходят внутри сообщения о столе
  function snap(o, prev) {
    const sc = o && o.scene;
    if (!sc || typeof sc !== 'object' || !Array.isArray(sc.tokens)) return null;
    const P = { o, tok: new Map(), tv: new Map(), ordL: [], sc: new Map(), scV: {}, top: new Map(), topV: {}, slot: {} };
    for (const t of sc.tokens) {
      const id = String(t && t.id);
      P.tok.set(id, JSON.stringify(t));
      P.tv.set(id, t);
      P.ordL.push(id);
    }
    P.ord = P.ordL.join('\u0001');
    for (const k of Object.keys(sc))
      if (k !== 'tokens' && !SLOTS.includes(k)) {
        P.sc.set(k, JSON.stringify(sc[k]));
        P.scV[k] = sc[k];
      }
    for (const k of Object.keys(o))
      if (k !== 'scene') {
        P.top.set(k, JSON.stringify(o[k]));
        P.topV[k] = o[k];
      }
    // метка «без изменений» берет прежнее настоящее значение
    for (const k of SLOTS) P.slot[k] = sc[k] === SAMEM || sc[k] === undefined ? (prev ? prev.slot[k] : null) : sc[k] || null;
    return P;
  }
  function diffP(A, B) {
    const up = [],
      del = [],
      sc = {},
      scDel = [],
      top = {},
      topDel = [],
      slots = {};
    for (const [id, j] of B.tok) if (A.tok.get(id) !== j) up.push(B.tv.get(id));
    for (const id of A.tok.keys()) if (!B.tok.has(id)) del.push(id);
    const moved = A.ord !== B.ord;
    for (const [k, j] of B.sc) if (A.sc.get(k) !== j) sc[k] = B.scV[k];
    for (const k of A.sc.keys()) if (!B.sc.has(k)) scDel.push(k);
    for (const [k, j] of B.top) if (A.top.get(k) !== j) top[k] = B.topV[k];
    for (const k of A.top.keys()) if (!B.top.has(k)) topDel.push(k);
    for (const k of SLOTS) if (A.slot[k] !== B.slot[k]) slots[k] = B.slot[k];
    const d = {};
    if (up.length) d.up = up;
    if (del.length) d.del = del;
    if (moved) d.ord = B.ordL;
    if (Object.keys(sc).length) d.sc = sc;
    if (scDel.length) d.scDel = scDel;
    if (Object.keys(top).length) d.top = top;
    if (topDel.length) d.topDel = topDel;
    if (Object.keys(slots).length) d.slots = slots;
    const hasSlots = !!d.slots,
      json = JSON.stringify(d);
    if (hasSlots) delete d.slots;
    // то же без тумана: разведанное и маска — самые тяжелые строки, они уходят не чаще раза в 0,7 с
    return {
      empty: !Object.keys(d).length && !hasSlots,
      emptyNo: !Object.keys(d).length,
      json,
      jsonNo: hasSlots ? JSON.stringify(d) : json,
      hasSlots,
    };
  }
  // очередь «не срочного» (крупные картинки по кускам и стол после них): мелкие сообщения (чат, броски, ходы) идут мимо нее
  function qsend(c, s, type, low) {
    if (!c.lowQ) c.lowQ = [];
    if (!low && !c.lowQ.length) return X.sendS(c.ws, s, type);
    c.lowQ.push([s, type]);
    pump(c);
  }
  function pump(c) {
    if (c.pump) return;
    const step = () => {
      c.pump = null;
      const ws = c.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        c.lowQ.length = 0;
        return;
      }
      let n = 0;
      while (c.lowQ.length && ws.bufferedAmount < 256 * 1024 && n++ < 8) {
        const [s, t] = c.lowQ.shift();
        X.sendS(ws, s, t);
      }
      if (c.lowQ.length) c.pump = setTimeout(step, 15);
    };
    c.pump = setTimeout(step, 0);
  }
  const lagging = c => !!c.ws && (c.ws.bufferedAmount > LAGB || (c.lowQ && c.lowQ.length > 40));
  function sendBig(c, big) {
    const ks = Object.keys(big);
    if (!ks.length) return false;
    const bytes = ks.reduce((n, k) => n + String(big[k]).length, 0);
    if (bytes < BIGMIN) return false;
    for (const k of ks) {
      const v = String(big[k]),
        n = Math.max(1, Math.ceil(v.length / CHUNK));
      for (let i = 0; i < n; i++) qsend(c, JSON.stringify({ t: 'bigc', k, i, n, d: v.slice(i * CHUNK, (i + 1) * CHUNK) }), 'bigc', true);
    }
    return true;
  }
  function sendTable(c, o, refs, full, P, memo) {
    c.big = c.big || new Set();
    let big = {};
    for (const r of refs) if (!c.big.has(r)) ((big[r] = X.H.big[r]), c.big.add(r));
    P = P || snap(o, null);
    if (!P) {
      c.tv = 0;
      c.tP = null;
      return X.send(c.ws, { t: 'table', d: { ...o, big, now: Date.now() } });
    }
    if (!full && c.tv && c.tP) {
      // не успевает: состояние не отправляется, а сравнивается позже с тем, что у игрока есть сейчас; недосланные картинки — вернуть в «не отправлены»
      if (lagging(c)) {
        for (const r of Object.keys(big)) c.big.delete(r);
        c.tLag = true;
        return;
      }
      let d = memo && memo.get(c.tP);
      if (!d) {
        d = diffP(c.tP, P);
        if (memo) memo.set(c.tP, d);
      }
      // туман не чаще раза в 0,7 с: остальное уходит сразу, а туман — следующей отправкой (c.tLag будит lagFlush)
      const hold = d.hasSlots && c.tP.scV.id === P.scV.id && Date.now() - (c.slotAt || 0) < 700;
      if (hold ? d.emptyNo && !Object.keys(big).length : d.empty && !Object.keys(big).length) {
        if (hold) c.tLag = true;
        else c.tP = P;
        return;
      }
      const chunked = sendBig(c, big);
      const head =
        `{"t":"tdiff","base":${c.tv},"v":${c.tv + 1},` + (!chunked && Object.keys(big).length ? `"big":${JSON.stringify(big)},` : '');
      c.tv++;
      if (hold) {
        // у игрока прежний туман: состояние для следующего сравнения — новое, но с его разведанным и маской
        c.tP = { ...P, slot: c.tP.slot };
        c.tLag = true;
      } else {
        if (d.hasSlots) c.slotAt = Date.now();
        c.tP = P;
        c.tLag = false;
      }
      return qsend(c, head + (hold ? d.jsonNo : d.json).slice(1), 'tdiff', chunked);
    }
    // полная сцена: настоящее разведанное и маска (метка «без изменений» игроку, у которого прежнего нет, ничего не даст)
    const chunked = sendBig(c, big);
    c.tv = (c.tv || 0) + 1;
    c.tP = P;
    c.tLag = false;
    const sc = o.scene;
    const msg = {
      t: 'table',
      v: c.tv,
      d: {
        ...o,
        scene: { ...sc, explored: P.slot.explored || null, fogMask: P.slot.fogMask || null },
        big: chunked ? {} : big,
        now: Date.now(),
      },
    };
    qsend(c, JSON.stringify(msg), 'table', chunked);
  }
  // Своя копия стола каждому игроку (аудит 5, п. 2; X.playerView в net-main.js): копия зависит от своего персонажа,
  // разрешения «Токен партии» и того, кого взяли игроки. Игроки с одинаковой копией делят ее слепок, ссылки на крупные
  // части и разницу (memo по прежнему слепку игрока); копии считаются один раз на каждый новый стол ведущего.
  const VC = { last: null, pcs: '', m: new Map() };
  function viewOf(c) {
    const last = X.H.last,
      pcs = X.pcsNow(),
      pk = JSON.stringify([...pcs].sort());
    if (VC.last !== last || VC.pcs !== pk) {
      VC.last = last;
      VC.pcs = pk;
      VC.m = new Map();
    }
    const w = X.whoOf(c, pcs),
      k = JSON.stringify([w.charId, w.party ? 1 : 0]);
    let v = VC.m.get(k);
    if (!v) {
      const o = X.playerView(last, w);
      v = { k: k + pk, o, refs: refsOf(o), P: snap(o, null), memo: new Map() };
      VC.m.set(k, v);
    }
    return v;
  }
  // полная сцена одному игроку: вход, обрыв и возврат, просьба «пришли заново»
  function fullTable(c) {
    if (!X.H.last) return;
    c.tP = null;
    c.tv = 0;
    const v = viewOf(c);
    c.tKey = v.k;
    sendTable(c, v.o, v.refs, true, v.P);
  }
  // игроки с накопившейся очередью получают последнее состояние, когда очередь рассосалась; игрок, у которого копия
  // поменялась (взял персонажа, другой игрок взял своего, разрешение «Токен партии»), — разницу до новой копии
  function lagFlush() {
    if (!X.H.last) return;
    for (const c of X.H.clients.values()) {
      if (!c.ok) continue;
      const v = viewOf(c),
        moved = !!c.tP && c.tKey !== v.k;
      if ((c.tLag || moved) && !lagging(c) && (!c.ws || c.ws.bufferedAmount < LAGB / 4)) {
        c.tKey = v.k;
        sendTable(c, v.o, v.refs, false, v.P, v.memo);
      }
    }
  }
  // разведанное и маска тумана — большие строки: в перечне ссылок на картинки не просматриваются
  function refsOf(o) {
    const out = new Set(),
      sc = o && o.scene && typeof o.scene === 'object' ? { ...o.scene, explored: 0, fogMask: 0 } : o && o.scene;
    JSON.stringify({ ...o, scene: sc }, (k, v) => (typeof v === 'string' && v.length < 12 && X.H.big[v] !== undefined && out.add(v), v));
    return out;
  }
  // стол ведущего приходит от окна стола (до 7 раз в секунду); игрокам — не чаще 20 раз в секунду с самым свежим состоянием
  function tablePush(d) {
    if (!X.H.server || !d) return;
    X.H.big = { ...X.H.big, ...(d.big || {}) };
    if (!d.scene) {
      flushTable();
      return applyTable(d);
    }
    // разведанное и маска: настоящее значение, пропущенное при слиянии, не теряется (в новом — метка «без изменений»)
    const prev = X.H.tPend && X.H.tPend.scene;
    if (prev) {
      const sc = { ...d.scene };
      for (const k of [...SLOTS, 'terD']) if (sc[k] === SAMEM && prev[k] !== undefined && prev[k] !== SAMEM) sc[k] = prev[k];
      d = { ...d, scene: sc };
    }
    X.H.tPend = d;
    const wait = 50 - (Date.now() - (X.H.tAt || 0));
    if (wait <= 0) return flushTable();
    if (!X.H.tTimer) X.H.tTimer = setTimeout(flushTable, wait);
  }
  function flushTable() {
    clearTimeout(X.H.tTimer);
    X.H.tTimer = null;
    const d = X.H.tPend;
    X.H.tPend = null;
    if (!d) return;
    X.H.tAt = Date.now();
    applyTable(d);
  }
  function applyTable(d) {
    const o = X.forPlayers(d);
    // новому игроку — последнее настоящее разведанное и маска тумана, а не метка «без изменений»
    const sc = o.scene || {};
    X.H.slot = X.H.slot || {};
    const kept = {};
    for (const k of [...SLOTS, 'terD']) {
      if (sc[k] !== SAMEM) X.H.slot[k] = sc[k] || null;
      kept[k] = X.H.slot[k] || null;
    }
    X.H.last = o.scene ? { ...o, scene: { ...sc, ...kept } } : o;
    for (const c of X.H.clients.values())
      if (c.ok) {
        const v = viewOf(c);
        c.tKey = v.k;
        sendTable(c, v.o, v.refs, false, v.P, v.memo);
      }
  }
  return { fullTable, lagFlush, tablePush };
}
module.exports = { makeTable };
