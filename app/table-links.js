import { TS, scr, dropToken, layerOf, netMine } from './table-state.js';
import { HTM, $, esc, icon, toast, toastUndo, uid } from './util.js';
import { snapTok } from './grid-snap.js';
import { Net } from './data-io.js';
import { G$, bus } from './reg.js';
// Стол: переходы — лестница, люк, портал, проход. У перехода два конца, на одной сцене или на разных (обычной и 3D):
// sc.links = [{ id, x, y, name, k, to: { sid, id }, locked, hidden }].
// Ведущий: инструмент «Переходы» (J) — первый щелчок ставит конец, второй (здесь или на другой сцене) ставит другой и
// связывает их. Щелчок по значку с выбранными токенами переносит их и ведет ведущего следом; без токенов — показывает
// вторую сторону. Правый щелчок — карточка перехода.
// Игрок: щелчок по значку, когда его токен рядом, — просьба ведущему (net-zone.js); токен переносит компьютер ведущего.
// Партия разделилась: store.plOwn = { t, m: { персонаж: сцена } } — игрок видит сцену, где его токен, а не ту, где ведущий.
// «Позвать всех сюда» собирает всех обратно. VTT Workshop © Sardor Isakhodjaev
const KINDS = {
  stairs: ['Лестница', 'u-sort'],
  hatch: ['Люк', 'u-arrow-down'],
  portal: ['Портал', 'u-teleport'],
  pass: ['Проход', 'u-door'],
};
const kindOf = l => KINDS[l.k] || KINDS.stairs;
const cellOf = sc => Number(sc && sc.grid && sc.grid.size) || 70;
const sceneBy = id => ((TS.store && TS.store.scenes) || []).find(s => s.id === id) || null;
const endOf = to => {
  const s = to && sceneBy(to.sid),
    l = s && (s.links || []).find(q => q.id === to.id);
  return l ? { s, l } : null;
};
// токен стоит на переходе или в соседней клетке
function nearLink(sc, t, l) {
  const g = cellOf(sc),
    s = (Number(t.size) || 1) * g,
    dx = Math.max(t.x - l.x, 0, l.x - t.x - s),
    dy = Math.max(t.y - l.y, 0, l.y - t.y - s);
  return Math.hypot(dx, dy) < g;
}
const crosses = (a, b, c, d, w) => {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(a, b, c, d, w.x1, w.y1) * o(a, b, c, d, w.x2, w.y2) < 0 && o(w.x1, w.y1, w.x2, w.y2, a, b) * o(w.x1, w.y1, w.x2, w.y2, c, d) < 0;
};
// свободное место у выхода: ближайшие соседние клетки — без чужих токенов, не за стеной и в границах сцены
function spot(sc, t, x, y, busy) {
  const g = cellOf(sc),
    n = Number(t.size) || 1,
    at = (dx, dy) => snapTok(sc.grid || {}, n, x + dx * g - (n * g) / 2, y + dy * g - (n * g) / 2, t.free),
    fits = ([px, py]) => {
      const cx = px + (n * g) / 2,
        cy = py + (n * g) / 2;
      if (cx < 0 || cy < 0 || cx > sc.w || cy > sc.h) return false;
      if ((sc.walls || []).some(w => !(w.door && w.open) && crosses(x, y, cx, cy, w))) return false;
      return !busy.some(q => {
        const m = Number(q.size) || 1;
        return Math.hypot(q.x + (m * g) / 2 - cx, q.y + (m * g) / 2 - cy) < ((n + m) * g) / 2 - g * 0.2;
      });
    };
  // на самом выходе — в последнюю очередь: там лестница и значок, который нужен следующему
  for (const r of [1, 2, 3, 4, 5, 0]) {
    const ring = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy, Math.hypot(dx, dy)]);
    ring.sort((a, b) => a[2] - b[2]);
    for (const [dx, dy] of ring) {
      const p = at(dx, dy);
      if (fits(p)) return p;
    }
  }
  return at(0, 0);
}
const party = t => !!t.charId && t.side !== 'enemy' && !t.hidden;
const ownerId = t => (G$.Pets && G$.Pets.ownerOf && G$.Pets.ownerOf(t.charId)) || t.charId;

// ---------- разделенная партия ----------
function ownMap() {
  const st = TS.store,
    o = st && st.plOwn;
  if (o && (Number(st.plPull) || 0) > (Number(o.t) || 0)) delete st.plOwn;
  return (st && st.plOwn && st.plOwn.m) || {};
}
function setOwn(m) {
  if (Object.keys(m).length) TS.store.plOwn = { t: Date.now(), m };
  else delete TS.store.plOwn;
}
// какие сцены уходят игрокам кроме общей: { at: { персонаж: сцена }, list: [сцены] }
function split(P) {
  const at = {},
    list = new Set();
  for (const [ch, sid] of Object.entries(ownMap())) {
    if (P.tokens.some(t => t.charId === ch)) continue;
    const s = sceneBy(sid);
    if (!s || !(s.tokens || []).some(t => t.charId === ch)) continue;
    at[ch] = sid;
    list.add(s);
  }
  return { at, list: [...list] };
}
// имена персонажей, которые видят эту сцену отдельно от остальных
const who = s => (s.tokens || []).filter(t => t.charId && ownMap()[t.charId] === s.id).map(t => t.name || 'Токен');

// ---------- перенос ----------
// перенести токены со сцены S на сцену D: spotOf(t, занятые) — куда. go — ведущий идет следом
function carry(T, toks, S, D, spotOf, go) {
  const busy = D.tokens.filter(q => !toks.includes(q) && !q.prop && !q.ground && layerOf(q, true) === 'tok');
  if (S !== D) {
    const m = { ...ownMap() },
      rest = S.tokens.filter(t => party(t) && !toks.includes(t)),
      split0 = Object.keys(m).length > 0;
    for (const t of toks) {
      dropToken(t, S);
      // тот же персонаж уже стоял на той сцене: остается пришедший
      if (party(t))
        for (const q of D.tokens.filter(q => q.charId === t.charId)) (dropToken(q, D), busy.includes(q) && busy.splice(busy.indexOf(q), 1));
    }
    // вся партия ушла вместе с ведущим — делить нечего; иначе каждый видит сцену, где его токен
    if (toks.some(party)) {
      if (go && !rest.length && !split0) setOwn({});
      else {
        for (const t of rest) if (!m[ownerId(t)]) m[ownerId(t)] = S.id;
        for (const t of toks) if (party(t)) m[ownerId(t)] = D.id;
        setOwn(m);
      }
    }
  }
  for (const t of toks) {
    [t.x, t.y] = spotOf(t, busy);
    if (S !== D) {
      t.via = D.id;
      D.tokens.push(t);
    }
    busy.push(t);
  }
  TS.dirtyVis = true;
  if (go && S !== D && T.goScene) {
    // правка уходящей сцены — тоже шаг ее истории
    T.goScene(D);
    TS.sel = toks[0] || null;
    TS.multi = toks.length > 1 ? toks.slice() : [];
    T.panel();
  }
  T.save();
  T.need(D.tokens.map(t => t.charId).filter(Boolean)).then(() => {
    T.push();
    T.draw();
  });
}
// Ctrl+Z: токен, ушедший переходом на другую сцену, не возвращается двойником, а пришедший не пропадает
function keepMoved(sc, before) {
  const away = new Set(TS.store.scenes.filter(s => s !== sc).flatMap(s => (s.tokens || []).filter(t => t.via === s.id).map(t => t.id))),
    have = new Set(sc.tokens.map(t => t.id));
  sc.tokens = [...sc.tokens.filter(t => !away.has(t.id)), ...before.filter(t => t.via === sc.id && !have.has(t.id))];
}

function makeLinks(T) {
  const list = () => (TS.sc && TS.sc.links) || [];
  const byId = id => list().find(l => l.id === id);
  let from = null, // первый конец, который ждет пары: { sid, id }
    ask = null, // просьба игрока: где стоял его токен
    rq = 0;
  const layer = () => {
    const c = TS.root && $('.tb-notes', TS.root);
    if (!c) return null;
    let L = $('.tb-links', TS.root);
    if (!L) {
      L = document.createElement('div');
      L.className = 'tb-notes tb-links';
      L.dataset.mkeep = '1';
      c.after(L);
      L.addEventListener('click', e => {
        const b = e.target.closest('[data-tlink]');
        if (b) use(b.dataset.tlink, e.shiftKey);
      });
      L.addEventListener('contextmenu', e => {
        const b = e.target.closest('[data-tlink]');
        if (!b) return;
        e.preventDefault();
        if (!TS.player) open(b.dataset.tlink);
      });
      L.addEventListener('pointerdown', e => e.target.closest('[data-tlink]') && e.stopPropagation());
    }
    return L;
  };
  const center = (x, y, s) => {
    if (!TS.cv) return;
    if (s) TS.view.s = s;
    TS.view.x = TS.cv.clientWidth / 2 - x * TS.view.s;
    TS.view.y = TS.cv.clientHeight / 2 - y * TS.view.s;
    T.draw();
  };
  // клетка на новой сцене того же размера на экране, что и на прежней
  const look = (s, x, y) => {
    const px = TS.view.s * cellOf(TS.sc);
    if (s !== TS.sc) T.goScene(s);
    center(x, y, px / cellOf(s));
  };
  const visible = l => !l.hidden && (!T.fogOn() || T.seesPoint(l.x, l.y));
  const tipOf = l => {
    const E = TS.player ? null : endOf(l.to),
      n = l.name || kindOf(l)[0];
    if (TS.player) return l.locked ? `${n}: закрыто` : n;
    return `${n}${E ? (E.s === TS.sc ? ': на этой сцене' : `: на сцену «${E.s.name}»`) : ': второй конец не поставлен'}${l.locked ? ', заперт' : ''}${l.hidden ? ', игроки не видят' : ''}. С выбранным токеном переносит его. Правый щелчок — настройки`;
  };
  function place() {
    if (!TS.sc || !TS.cv || rq) return;
    if (!list().length && !(TS.root && $('.tb-links', TS.root))) return;
    rq = requestAnimationFrame(() => {
      rq = 0;
      placeNow();
    });
  }
  function placeNow() {
    const L = TS.sc && TS.cv && layer();
    if (!L) return;
    if (ask) jumped();
    const N = list().filter(l => !(TS.player || TS.preview) || visible(l)),
      r = TS.cv.getBoundingClientRect(),
      c = L.getBoundingClientRect(),
      at = l => {
        const q = scr(l.x, l.y);
        return [Math.round(r.left - c.left + q[0]), Math.round(r.top - c.top + q[1])];
      },
      pairs = TS.player || TS.tool !== 'link' ? [] : N.filter(l => l.to && l.to.sid === TS.sc.id && l.id < l.to.id && byId(l.to.id));
    const html =
      `<svg class="tb-lnk-l" aria-hidden="true">${pairs.map(l => `<line data-l="${esc(l.id)}"/>`).join('')}</svg>` +
      N.map(
        l =>
          HTM`<button type="button" class="tb-pin tb-lnk${l.hidden ? ' gm' : ''}${!TS.player && !l.to ? ' half' : ''}" data-tlink="${esc(l.id)}" data-tip="${esc(tipOf(l))}" aria-label="${esc(tipOf(l))}">${icon(l.locked ? 'u-lock' : kindOf(l)[1])}${l.name ? `<span>${esc(l.name)}</span>` : ''}</button>`
      ).join('');
    if (L._key !== html) {
      L._key = html;
      L.morphHTML = html;
    }
    for (const l of N) {
      const b = L.querySelector(`[data-tlink="${CSS.escape(l.id)}"]`),
        q = at(l);
      if (b) Object.assign(b.style, { left: q[0] + 'px', top: q[1] + 'px' });
    }
    for (const l of pairs) {
      const s = L.querySelector(`line[data-l="${CSS.escape(l.id)}"]`),
        [a, b] = [at(l), at(byId(l.to.id))];
      if (s) for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] })) s.setAttribute(k, v);
    }
  }
  // ---------- ведущий: поставить и связать ----------
  function add(x, y, k) {
    const g = cellOf(TS.sc),
      [px, py] = snapTok(TS.sc.grid || {}, 1, x - g / 2, y - g / 2),
      F = from && endOf(from),
      l = { id: uid(), x: px + g / 2, y: py + g / 2, name: F ? F.l.name || '' : '', k: k || (F ? F.l.k : 'stairs') };
    (TS.sc.links = TS.sc.links || []).push(l);
    if (F && !F.l.to) {
      F.l.to = { sid: TS.sc.id, id: l.id };
      l.to = { sid: F.s.id, id: F.l.id };
      from = null;
      toast(F.s === TS.sc ? 'Переход готов: концы связаны' : `Переход готов: «${F.s.name}» и «${TS.sc.name}»`);
    } else {
      from = { sid: TS.sc.id, id: l.id };
      toast('Теперь щелкни, куда он ведет: здесь или на другой сцене');
    }
    T.save();
    T.setTool('link');
    place();
    return l;
  }
  // второй конец сразу на выбранной сцене: на этаже того же здания — на том же месте, иначе в середине
  function pairOn(l, s) {
    const same = s.stack && s.stack === TS.sc.stack,
      k = cellOf(s) / cellOf(TS.sc),
      g = cellOf(s),
      [px, py] = snapTok(s.grid || {}, 1, (same ? l.x * k : s.w / 2) - g / 2, (same ? l.y * k : s.h / 2) - g / 2),
      e = { id: uid(), x: px + g / 2, y: py + g / 2, name: l.name || '', k: l.k, to: { sid: TS.sc.id, id: l.id } };
    unpair(l);
    (s.links = s.links || []).push(e);
    l.to = { sid: s.id, id: e.id };
    if (from && from.id === l.id) from = null;
    T.save();
    place();
    toast(
      same
        ? 'Второй конец стоит на том же месте этого этажа'
        : `Второй конец — в середине сцены «${s.name}»: перейди туда и поставь на место`
    );
  }
  function unpair(l) {
    const E = endOf(l.to);
    if (E) delete E.l.to;
    delete l.to;
  }
  function remove(l) {
    const E = endOf(l.to);
    // убирается весь переход: одинокий второй конец никуда не ведет
    if (E) E.s.links = E.s.links.filter(q => q !== E.l);
    TS.sc.links = list().filter(q => q !== l);
    if (from && from.id === l.id) from = null;
    T.save();
    shut();
    place();
  }
  const shut = () => T.notes.shut();
  function open(id) {
    const l = byId(id);
    shut();
    if (!l || TS.player) return;
    const E = endOf(l.to),
      others = TS.store.scenes.filter(s => s !== TS.sc && (s.camp || '') === (TS.sc.camp || '')),
      box = document.createElement('div');
    box.className = 'tb-note tb-lcard';
    box.innerHTML = HTM`<header><b>Переход</b><button type="button" class="x" data-lx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>\
      <label class="f">Вид<select data-lf="k">${Object.entries(KINDS)
        .map(([k, v]) => `<option value="${k}"${(l.k || 'stairs') === k ? ' selected' : ''}>${v[0]}</option>`)
        .join('')}</select></label>\
      <label class="f">Подпись<input data-lf="name" value="${esc(l.name || '')}" placeholder="без подписи"></label>\
      <label class="chk"><input type="checkbox" data-lf="locked"${l.locked ? ' checked' : ''}><span>Заперт для игроков</span></label>\
      <label class="chk"><input type="checkbox" data-lf="hidden"${l.hidden ? ' checked' : ''}><span>Видит только ведущий</span></label>\
      <label class="chk" data-tip="Если лестница уже нарисована на карте"><input type="checkbox" data-lf="flat"${l.flat ? ' checked' : ''}><span>В 3D без модели</span></label>\
      <label class="f">Поворот в 3D<select data-lf="r">${[0, 90, 180, 270].map(v => `<option value="${v || ''}"${(Number(l.r) || 0) === v ? ' selected' : ''}>${v}°</option>`).join('')}</select></label>\
      ${
        E
          ? `<p class="small">Ведет ${E.s === TS.sc ? 'в другое место этой сцены' : `на сцену «${esc(E.s.name)}»`}</p>`
          : HTM`<p class="small muted">Второй конец: щелкни место на этой или другой сцене${others.length ? ' либо выбери сцену' : ''}.</p>${
              others.length
                ? `<label class="f">Поставить на сцену<select data-lpair="1"><option value="">выбери</option>${others.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label>`
                : ''
            }`
      }\
      <div class="row gap"><button type="button" class="btn sm" data-lx="1">Готово</button>${E ? `<button type="button" class="btn ghost sm" data-lgo="1">${icon('u-show')}Другая сторона</button>` : ''}<button type="button" class="btn danger sm" data-ldel="1">${icon('delete')}Убрать</button></div>`;
    const L = layer();
    L.parentElement.appendChild(box);
    const c = box.parentElement.getBoundingClientRect(),
      r = TS.cv.getBoundingClientRect(),
      q = scr(l.x, l.y);
    box.style.left = Math.max(8, Math.min(c.width - box.offsetWidth - 8, r.left - c.left + q[0] + 18)) + 'px';
    box.style.top = Math.max(8, Math.min(c.height - box.offsetHeight - 8, r.top - c.top + q[1] - 10)) + 'px';
    if (!l.to) from = { sid: TS.sc.id, id: l.id };
    box.addEventListener('pointerdown', e => e.stopPropagation());
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ldel) return remove(l);
      shut();
      if (b.dataset.lgo) peek(l);
    });
    box.addEventListener('input', e => {
      const f = e.target.dataset.lf;
      if (e.target.dataset.lpair) {
        const s = sceneBy(e.target.value);
        if (s) (pairOn(l, s), open(l.id));
        return;
      }
      if (!f) return;
      const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value,
        P = endOf(l.to);
      // вид и подпись — у каждого конца свои; замок общий: запертая дверь не открывается и с другой стороны
      for (const o of f === 'locked' && P ? [l, P.l] : [l])
        if (v) o[f] = v;
        else delete o[f];
      T.save();
      place();
    });
  }
  function peek(l) {
    const E = endOf(l.to);
    if (!E) return toast('Второй конец перехода не поставлен', 'bad');
    look(E.s, E.l.x, E.l.y);
  }
  // ---------- пройти ----------
  function cross(toks, S, l, go) {
    const E = endOf(l.to);
    if (!E || !toks.length) return false;
    if (go) {
      const px = TS.view.s * cellOf(TS.sc);
      carry(T, toks, S, E.s, (t, busy) => spot(E.s, t, E.l.x, E.l.y, busy), true);
      center(E.l.x, E.l.y, px / cellOf(E.s));
    } else carry(T, toks, S, E.s, (t, busy) => spot(E.s, t, E.l.x, E.l.y, busy), false);
    return true;
  }
  function use(id, card) {
    const l = byId(id);
    if (!l) return;
    if (TS.player) return askGo(l);
    if (card || TS.tool === 'link') {
      const F = from && endOf(from);
      // щелчок по второму одинокому концу связывает его с первым
      if (F && !F.l.to && F.l !== l && !l.to) {
        F.l.to = { sid: TS.sc.id, id: l.id };
        l.to = { sid: F.s.id, id: F.l.id };
        from = null;
        T.save();
        place();
        return toast('Концы связаны');
      }
      return open(id);
    }
    const toks = [...new Set([TS.sel, ...(TS.multi || [])])].filter(t => t && TS.sc.tokens.includes(t) && !t.locked);
    if (!toks.length) return peek(l);
    if (!cross(toks, TS.sc, l, true)) toast('Второй конец перехода не поставлен', 'bad');
  }
  // ---------- игрок ----------
  function askGo(l) {
    if (!TS.netp) return;
    if (TS.sc.paused) return toast('Пауза: ведущий остановил движение');
    if (l.locked) return toast(`${l.name || kindOf(l)[0]}: закрыто`);
    const t = TS.sc.tokens.find(q => q.charId && q.charId === TS.netChar);
    if (!t) return toast('Твоего токена на этой сцене нет');
    if (!nearLink(TS.sc, t, l)) return toast('Подойди вплотную: токен должен стоять рядом');
    if (!Net.has('zone')) return;
    ask = { sid: TS.sc.id, x: t.x, y: t.y, t: Date.now() };
    Net.send('zone', { id: 'link:' + l.id, sid: TS.sc.id });
  }
  const mine = () => TS.sc && (TS.sc.tokens.find(q => q.charId && q.charId === TS.netChar) || TS.sc.tokens.find(netMine));
  const toMine = () => {
    const t = mine(),
      g = cellOf(TS.sc),
      h = t && ((Number(t.size) || 1) * g) / 2;
    if (t) center(t.x + h, t.y + h, Math.max(TS.view.s, 48 / g));
  };
  // перенос внутри одной сцены: экран переходит к токену
  function jumped() {
    const t = mine();
    if (Date.now() - ask.t > 8000 || !TS.sc || ask.sid !== TS.sc.id) return void (ask = null);
    if (!t || (Math.abs(t.x - ask.x) < 1 && Math.abs(t.y - ask.y) < 1)) return;
    ask = null;
    toMine();
  }
  // игроку пришла другая сцена: вписать ее, а если там стоит его токен — показать его
  function arrive() {
    ask = null;
    T.fit();
    if (TS.netp) toMine();
  }
  // просьба игрока на компьютере ведущего (net-zone.js)
  function netGo(e, S) {
    const l = (S.links || []).find(q => 'link:' + q.id === e.id),
      nm = e.name || 'Игрок';
    if (!l || l.hidden || S.paused || !e.charId) return;
    if (l.locked) return toast(`${nm} пробует пройти: «${l.name || kindOf(l)[0]}» заперт`);
    const E = endOf(l.to);
    if (!E) return toast(`${nm} пробует пройти, но второй конец перехода не поставлен`, 'bad');
    const hero = () => S.tokens.find(t => t.charId === e.charId && !t.hidden && !t.locked);
    if (!hero() || !nearLink(S, hero(), l)) return;
    if (e.perms && e.perms.move === false) return;
    const run = () => {
        const h = hero();
        if (!h) return;
        // спутник, который стоит рядом с хозяином, идет с ним
        const c = cellOf(S),
          pets = S.tokens.filter(
            t => t !== h && t.charId && !t.hidden && ownerId(t) === e.charId && Math.hypot(t.x - h.x, t.y - h.y) < c * 2.5
          );
        cross([h, ...pets], S, l, false);
        if (E.s !== TS.sc) toastUndo(`${h.name || nm} переходит на сцену «${E.s.name}»`, () => look(E.s, E.l.x, E.l.y), 'Перейти следом');
      },
      C = S.combat || {};
    // правило движения сцены: как у обычного хода игрока (net.js applyPatch)
    if (S.moveRule === 'none' || (S.moveRule === 'turn' && C.on && C.active && C.active !== hero().id))
      return toastUndo(`${nm} просит пройти: «${l.name || kindOf(l)[0]}»`, run, 'Разрешить');
    run();
  }
  function subBar(tip) {
    const F = from && endOf(from);
    return (
      HTM`<div class="tb-nl"><small>Переходы сцены: ${list().length}</small>${F && !F.l.to ? `<small>Ждет пары: ${esc(F.l.name || kindOf(F.l)[0])}${F.s === TS.sc ? '' : ` («${esc(F.s.name)}»)`}</small><button type="button" class="tb-ib wide" data-tlinkoff="1">Не ждать</button>` : ''}</div>` +
      tip(
        'Первый щелчок ставит один конец перехода, второй — другой: на этой сцене или на любой другой. Щелчок по значку открывает его настройки. С инструментом «Токены» щелчок по значку переносит выбранных. Игрок проходит сам, когда его токен стоит рядом.'
      )
    );
  }
  function click(b) {
    if (!b.dataset.tlinkoff) return false;
    from = null;
    T.setTool('link');
    return true;
  }
  // ведущий ушел на сцену, где нет разделившихся игроков: они видят свои сцены, позвать — одной кнопкой
  bus.on('sceneEnter', ({ sc }) => {
    if (TS.player || !TS.store || !TS.netOwners) return;
    const away = Object.entries(ownMap()).filter(([ch]) => TS.netOwners[ch] && !(sc.tokens || []).some(t => t.charId === ch));
    if (!away.length) return;
    setTimeout(() => {
      if (TS.sc !== sc) return;
      const L = [...new Set(away.map(([, sid]) => sceneBy(sid)).filter(s => s && s !== sc))];
      if (!L.length) return;
      toastUndo(
        `Игроки остались там, где их токены: ${L.map(s => '«' + s.name + '»').join(', ')}`,
        () => {
          TS.store.plScene = '';
          TS.store.plPull = Date.now();
          delete TS.store.plOwn;
          T.save();
          T.push();
        },
        'Позвать сюда'
      );
    }, 400);
  });
  return {
    place,
    add,
    open,
    use,
    cross,
    subBar,
    click,
    arrive,
    netGo,
    // этаж выше или ниже: те же координаты
    floor: (t, s) => {
      const k = cellOf(s) / cellOf(TS.sc),
        [x, y] = [t.x * k, t.y * k];
      carry(T, [t], TS.sc, s, () => [x, y], false);
    },
  };
}
const TabLinks = { split, who, keepMoved, nearLink };
export { makeLinks, TabLinks };
