import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, esc, icon, toast, roll3d6 } from './util.js';
import { tokNs, actorOf } from './actor.js';
import { sideOf } from './token-side.js';
import { Facing } from './table-facing.js';
import { findPath, hits, snapMid } from './table-path.js';
// Стол: патрули НИП (решение автора 26.12.2026, по мотивам Patrol). Токен обходит точки или область (нарисованную зону)
// сам, в обход стен; двери открывает и закрывает за собой. Три состояния: обход → подозрение → тревога. Заметил —
// останавливается, поворачивается, идет туда, где видел в последний раз, осматривается и возвращается к обходу; тревога —
// сигнал ведущему, соседние патрульные, которые видят поднявшего тревогу, присоединяются.
// Замечает зрением: дуга обзора, стены, свет и темнота — те же, что у атаки (T.lookAt). С отметкой «Крадется» решает
// бросок: GURPS и АвПП — состязание Восприятия (со штрафом темноты) и Скрытности, D&D и PF2e — Скрытность против пассивного
// Восприятия. В бою патрули стоят; после боя продолжают, только если ведущий это включил (по умолчанию нет).
// Настройки — в токене (t.mod.patrol), игрокам не уходят (net-view.js); ход обхода — в памяти. Работает у ведущего на
// открытой сцене. VTT Workshop © Sardor Isakhodjaev
const DEF = { on: false, mode: 'pts', pts: [], back: false, zone: '', how: 'in', sec: 1.5, wait: 0, door: true, lock: false, secret: false, forget: 0, see: 3, hours: '' }; // prettier-ignore
// сколько раз ждать занятую клетку, прежде чем искать обход; радиус, в котором соседи присоединяются (клеток)
const WAITS = 5,
  CALL = 12;
const LOOKS = 4;
const init = () => ({ ...DEF, pts: [] });
const mid = w => [(w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2];
const passive = (c, re) => {
  const x = (G$.Sys ? G$.Sys.checks(c) : []).find(q => re.test(q.name));
  return x ? Number(x.v) || 0 : null;
};
function makePatrol(T) {
  // состояние обхода по токену: { st, heat, i, dir, path, wait, next, goal, last, look, rolls, doors }
  const RUN = new Map();
  let route = null, // id токена, которому ставят точки
    savedAt = 0;
  const get = t => (t && t.mod && t.mod.patrol) || null,
    conf = t => ({ ...DEF, ...(get(t) || {}) }),
    fresh = () => ({ st: '', heat: 0, i: 0, dir: 1, path: null, wait: 0, next: 0, goal: null, last: null, look: 0, rolls: {}, doors: [] }),
    run = t => RUN.get(t.id) || (RUN.set(t.id, fresh()), RUN.get(t.id)),
    tok = id => TS.sc.tokens.find(q => q.id === id),
    down = t => !!(T.multi && T.multi.isDown(t)),
    gm = () => !!(TS.sc && TS.store && !TS.player && !TS.netp && TS.root && TS.root.isConnected),
    zones = () => (TS.sc.drawings || []).filter(d => d.type !== 'text' && d.type !== 'line' && !d.roof),
    far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / T.cell();

  // ---------- двери и путь ----------
  const canDoor = (p, w) => p.door && (!w.locked || p.lock) && (!w.secret || p.secret);
  // стены, через которые патрульный не пройдет: без дверей, которые ему разрешено открыть
  function walls(t, p) {
    const D = TS.sc.walls.filter(w => w.door && !w.open && canDoor(p, w));
    return T.way.moveBlockers(t).filter(s => !D.some(w => w.x1 === s[0] && w.y1 === s[1] && w.x2 === s[2] && w.y2 === s[3]));
  }
  const others = t => TS.sc.tokens.filter(q => q !== t && !q.ground && !q.prop && !q.hidden && !down(q));
  const busyAt = (t, x, y) =>
    others(t).some(q => {
      const c = T.tc(q);
      return far(c, [x, y]) < ((Number(q.size) || 1) + (Number(t.size) || 1)) / 2 - 0.3;
    });
  const way = (t, p, to, around) =>
    findPath({
      sc: TS.sc,
      size: t.size,
      cast: T.way.cast,
      S: walls(t, p),
      from: T.tc(t),
      to,
      ...(around ? { busy: (x, y) => busyAt(t, x, y) } : {}),
    });

  // ---------- куда идти ----------
  // край области: точки контура через клетку, сдвинутые внутрь
  function edge(z, t) {
    const L = T.way.shapePts(z).pts,
      c = T.cell(),
      out = [],
      m = L.reduce((a, q) => [a[0] + q[0] / L.length, a[1] + q[1] / L.length], [0, 0]);
    for (let i = 0; i < L.length; i++) {
      const a = L[i],
        b = L[(i + 1) % L.length],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / c));
      for (let k = 0; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n,
          y = a[1] + ((b[1] - a[1]) * k) / n,
          d = Math.hypot(m[0] - x, m[1] - y) || 1,
          q = snapMid(TS.sc.grid, t.size, x + ((m[0] - x) / d) * c * 0.7, y + ((m[1] - y) / d) * c * 0.7),
          e = out.at(-1);
        if (T.inZone(z, ...q) && !(e && far(e, q) < 0.5)) out.push(q);
      }
    }
    return out;
  }
  const points = (t, p) => {
    if (p.mode !== 'area') return p.pts;
    const z = zones().find(d => d.id === p.zone);
    return z ? edge(z, t) : [];
  };
  // следующая цель обхода и путь к ней; null — идти некуда
  function nextLeg(t, p, r) {
    if (p.mode === 'area' && p.how !== 'edge') {
      const z = zones().find(d => d.id === p.zone);
      if (!z) return null;
      const b = T.bbox(z);
      for (let n = 0; n < 12; n++) {
        const q = snapMid(TS.sc.grid, t.size, b[0] + Math.random() * (b[2] - b[0]), b[1] + Math.random() * (b[3] - b[1]));
        if (!T.inZone(z, ...q) || far(q, T.tc(t)) < 1) continue;
        const L = way(t, p, q);
        if (L && L.length) return L;
      }
      return null;
    }
    const P = points(t, p);
    if (!P.length) return null;
    // недоступную точку обход пропускает
    for (let n = 0; n < P.length * 2; n++) {
      if (r.i >= P.length || r.i < 0) {
        if (p.back && P.length > 1) ((r.dir = -r.dir), (r.i = r.i < 0 ? 1 : P.length - 2));
        else r.i = 0;
      }
      const L = way(t, p, P[r.i]);
      r.i += r.dir;
      if (L && L.length) return L;
    }
    return null;
  }

  // ---------- кого видно ----------
  // цели патруля: у врага — союзники (персонажи игроков), у союзника и нейтрала — враги
  const foes = t => {
    const me = sideOf(t);
    return TS.sc.tokens.filter(q => {
      if (q === t || q.hidden || q.prop || q.ground || (q.mod && q.mod.unseen) || down(q)) return false;
      const s = sideOf(q);
      return me === 'enemy' || me === 'secret' ? s === 'ally' : s === 'enemy';
    });
  };
  function inView(t, q) {
    const a = T.tc(t),
      b = T.tc(q),
      s = T.way.sightOf(t),
      d = far(a, b) - ((Number(q.size) || 1) - 1) / 2;
    if (s.blind || (s.range > 0 && d > s.range + 0.01)) return null;
    if (Facing.has(t)) {
      const off = Math.abs(((((Facing.dir(...a, ...b) - Facing.f(t) + 180) % 360) + 360) % 360) - 180);
      if (off > Facing.visHalf(t) + 1) return null;
    }
    if (hits(T.way.cast, T.way.blockers(T.way.eyes(t)), a, b)) return null;
    const L = T.lookAt(t, q);
    return L.seen ? L : null;
  }
  // «Крадется»: бросок один раз, пока цель в поле зрения; ушла и вернулась — новый
  function spots(t, q, L, r) {
    if (!(q.mod && q.mod.sneak)) return true;
    if (r.rolls[q.id] !== undefined) return r.rolls[q.id];
    const A = actorOf(t),
      B = actorOf(q),
      G = G$.GURPS4;
    let ok = false,
      txt = '';
    if (B.gurps && G) {
      const pen = G$.LightFx ? G$.LightFx.gurps(L).mod : 0,
        per = (A.ch ? G.calc(A.ch.data).per : Number(t.per) || 10) + pen,
        st = B.ch ? G.stealth(B.ch.data) : { v: Number(q.stealth) || 10 },
        a = roll3d6(),
        b = roll3d6(),
        ma = per - a,
        mb = st.v == null ? -99 : st.v - b;
      ok = ma >= 0 && ma > mb;
      txt = `Восприятие ${a} против ${per}, Скрытность ${st.v == null ? 'недоступна' : `${b} против ${st.v}`}`;
    } else if (/dnd|pf2/.test(B.eng)) {
      const st = (B.ch && passive(B.ch, /^Скрытность/)) || 0,
        dc = 10 + ((A.ch && passive(A.ch, /^(Восприятие|Внимательность)/)) || 0),
        d = 1 + Math.floor(Math.random() * 20);
      ok = d + st < dc;
      txt = `Скрытность ${d + st} против ${dc}`;
    }
    r.rolls[q.id] = ok;
    if (txt) say(t, `${ok ? 'замечает' : 'не замечает'}: ${B.name}. ${txt}`);
    return ok;
  }
  const nm = t => t.name || 'Патрульный';
  // записи патруля в чате видит только ведущий
  const say = (t, text) => G$.Chat && G$.Chat.add({ kind: 'sys', who: 'Патруль', text: `${nm(t)}: ${text}`, vis: 'gm' });
  const float = (t, s, c) => !t.hidden && G$.TableFloat && G$.TableFloat.float(t, s, c);
  const face = (t, to) => TS.sc.facing !== false && Facing.toward(t, ...T.tc(t), ...to);

  // ---------- состояния ----------
  function alarm(t, r, last, by) {
    if (r.st === 'alarm') return;
    Object.assign(r, { st: 'alarm', last, path: null, look: 0 });
    float(t, '!', '#ff6b6b');
    if (by) return say(t, `присоединяется к тревоге (${nm(by)})`);
    toast(`Тревога: ${nm(t)}`, 'bad');
    say(t, 'поднимает тревогу');
    for (const q of TS.sc.tokens) {
      const p = q !== t && get(q);
      if (!p || !p.on || down(q) || sideOf(q) !== sideOf(t) || far(T.tc(q), T.tc(t)) > CALL) continue;
      if (!hits(T.way.cast, T.way.blockers(T.way.eyes(q)), T.tc(q), T.tc(t))) alarm(q, run(q), last, t);
    }
  }
  function calm(r) {
    Object.assign(r, { st: '', heat: 0, path: null, last: null, look: 0, wait: 0 });
  }
  function watch(t, p, r) {
    const V = foes(t)
      .map(q => [q, inView(t, q)])
      .filter(x => x[1]);
    for (const id of Object.keys(r.rolls)) if (!V.some(([q]) => q.id === id)) delete r.rolls[id];
    const L = V.filter(([q, l]) => spots(t, q, l, r)).map(x => x[0]);
    if (!L.length) return null;
    const a = T.tc(t),
      q = L.sort((x, y) => far(T.tc(x), a) - far(T.tc(y), a))[0];
    r.heat++;
    r.last = T.tc(q);
    r.look = 0;
    if (r.heat >= p.see) alarm(t, r, r.last);
    else if (!r.st) {
      r.st = 'susp';
      r.path = null;
      float(t, '?', '#ffd166');
    }
    return q;
  }

  // ---------- шаг ----------
  // дверь на пути: открыть; пройденную — закрыть, если не забыл и в проеме никого
  function doorsOn(t, p, r, a, b) {
    for (const w of TS.sc.walls)
      if (w.door && !w.open && canDoor(p, w) && hits(T.way.cast, [[w.x1, w.y1, w.x2, w.y2]], a, b)) {
        w.open = true;
        r.doors.push(w.id || w);
        return true;
      }
    return false;
  }
  function shut(t, p, r) {
    r.doors = r.doors.filter(k => {
      const w = TS.sc.walls.find(x => x === k || (x.id && x.id === k));
      if (!w || !w.open) return false;
      const m = mid(w);
      if (far(m, T.tc(t)) < 0.9 || busyAt({ size: 0.4 }, ...m)) return true;
      if (Math.random() * 100 >= p.forget) w.open = false;
      return false;
    });
  }
  // один шаг по r.path; false — стоит
  function step(t, p, r) {
    const a = T.tc(t),
      b = r.path[0];
    if (busyAt(t, ...b)) {
      if (++r.wait < WAITS) return false;
      r.wait = 0;
      r.path = way(t, p, r.path.at(-1), true);
      return false;
    }
    r.wait = 0;
    // дверь открывается за один шаг, проход — следующим
    if (doorsOn(t, p, r, a, b)) return true;
    // стену поставили или дверь закрыли, пока он шел
    if (hits(T.way.cast, walls(t, p), a, b)) return ((r.path = null), false);
    const q = ((Number(t.size) || 1) * T.cell()) / 2;
    r.path.shift();
    if (!T.stepTo(t, b[0] - q, b[1] - q)) return ((r.path = null), false);
    face(t, [b[0] * 2 - a[0], b[1] * 2 - a[1]]);
    return true;
  }
  function act(t, p, r, now) {
    r.next = now + p.sec * 1000;
    const q = watch(t, p, r);
    shut(t, p, r);
    if (r.st) {
      // подозрение и цель на виду: стоит и смотрит; тревога: идет к ней и останавливается рядом
      if (q && (r.st === 'susp' || far(T.tc(q), T.tc(t)) < 1.6)) return face(t, r.last);
      if (r.last && !r.look) {
        const e = r.path && r.path.at(-1);
        if (!e || far(e, r.last) > 0.6) r.path = way(t, p, r.last);
        if (r.path && r.path.length && (r.path.length > 1 || !busyAt(t, ...r.path[0]))) return step(t, p, r);
      }
      // на месте: осматривается на четыре стороны и возвращается к обходу
      if (r.look < LOOKS) {
        if (TS.sc.facing !== false) t.face = (Facing.f(t) + 90) % 360;
        r.look++;
        return true;
      }
      say(t, 'никого не нашел, возвращается к обходу');
      calm(r);
      return true;
    }
    r.heat = Math.max(0, r.heat - 1);
    const dark = T.sceneDark() >= 0.5;
    if ((p.hours === 'day' && dark) || (p.hours === 'night' && !dark)) return false;
    if (!r.path || !r.path.length) {
      const had = !!r.path;
      r.path = nextLeg(t, p, r);
      // пауза на точке; идти некуда — следующая попытка нескоро, чтобы не считать путь зря
      if (!r.path) return ((r.next = now + 5000), false);
      if (had && p.wait > 0) return ((r.next = now + p.wait * 1000), false);
    }
    return step(t, p, r);
  }
  function tick(now = Date.now()) {
    if (!gm() || TS.sc.paused || (TS.sc.combat && TS.sc.combat.on)) return;
    let ch = false;
    for (const t of [...TS.sc.tokens]) {
      const p = get(t);
      if (!p || !p.on || t.locked || down(t) || route === t.id || (TS.drag && TS.sel === t)) continue;
      const r = run(t);
      if (now >= r.next && act(t, conf(t), r, now)) ch = true;
    }
    if (!ch) return;
    TS.dirtyVis = true;
    T.draw();
    T.push();
    // весь стол на диск — не на каждый шаг
    if (now - savedAt > 15000) {
      savedAt = now;
      T.save(false, true);
    }
  }
  setInterval(tick, 250);
  // бой кончился: без настройки сцены патрули остаются на месте, пока ведущий не запустит их сам
  bus.on('combatEnd', d => {
    const L = ((d && d.sc && d.sc.tokens) || []).filter(t => get(t) && get(t).on);
    if (!L.length) return;
    for (const t of L) {
      calm(run(t));
      if (!d.sc.patrolBack) get(t).on = false;
    }
    if (!d.sc.patrolBack) toast('Патрули остановлены после боя. Запустить — в настройках токена, «Патруль»');
  });
  bus.on('sceneEnter', () => (RUN.clear(), (route = null)));

  // ---------- точки обхода щелчками ----------
  function downAt(e, x, y) {
    const t = route && tok(route);
    if (!t) return ((route = null), false);
    if (e.button === 2) return (endRoute(), true);
    if (e.button !== 0 || e.altKey || TS.spaceDown) return false;
    tokNs(t, 'patrol', init()).pts.push(snapMid(TS.sc.grid, t.size, x, y));
    T.save();
    T.draw();
    return true;
  }
  function endRoute() {
    const t = route && tok(route);
    route = null;
    if (t) T.tokCfg.open(t, 'patrol');
    T.draw();
  }
  document.addEventListener(
    'keydown',
    e => {
      if (!route || !gm() || !['Escape', 'Enter', 'Backspace'].includes(e.key)) return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const t = tok(route);
      if (e.key !== 'Backspace' || !t) return endRoute();
      get(t).pts.pop();
      T.save();
      T.draw();
    },
    true
  );
  // маршрут выбранного патруля и значки состояния — только у ведущего
  function draw() {
    if (!gm()) return;
    const c = TS.ctx,
      k = 1 / TS.view.s;
    for (const t of TS.sc.tokens) {
      if (!get(t)) continue;
      const p = conf(t),
        r = RUN.get(t.id),
        own = route === t.id || TS.sel === t;
      c.save();
      if (own) {
        const P = points(t, p);
        c.strokeStyle = c.fillStyle = '#5ee8dc';
        c.lineWidth = 2 * k;
        c.setLineDash([8 * k, 6 * k]);
        c.beginPath();
        P.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)));
        if (P.length > 2 && (p.mode === 'area' || !p.back)) c.closePath();
        c.stroke();
        c.setLineDash([]);
        if (p.mode !== 'area') {
          c.font = `600 ${12 * k}px Roboto, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          P.forEach((q, i) => {
            c.beginPath();
            c.arc(...q, 9 * k, 0, 7);
            c.fillStyle = '#081e2c';
            c.fill();
            c.stroke();
            c.fillStyle = '#5ee8dc';
            c.fillText(i + 1, ...q);
          });
        }
      }
      if (p.on && r && r.st) {
        const [x, y] = T.tc(t),
          R = 10 * k,
          a = r.st === 'alarm';
        c.beginPath();
        c.arc(x + ((Number(t.size) || 1) * T.cell()) / 2 - R / 2, y - ((Number(t.size) || 1) * T.cell()) / 2 + R / 2, R, 0, 7);
        c.fillStyle = a ? '#c93636' : '#e6c440';
        c.fill();
        c.fillStyle = a ? '#fff' : '#1a1400';
        c.font = `700 ${15 * k}px Roboto, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(a ? '!' : '?', x + ((Number(t.size) || 1) * T.cell()) / 2 - R / 2, y - ((Number(t.size) || 1) * T.cell()) / 2 + R / 2);
      }
      c.restore();
    }
  }

  // ---------- вкладка «Патруль» окна «Настройки токена» ----------
  function html(t) {
    const p = conf(t),
      Z = zones(),
      all = TS.sc.tokens.filter(get),
      sel = (k, L) =>
        `<select data-ptf="${k}">${L.map(([v, n]) => `<option value="${esc(v)}"${String(p[k]) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`,
      chk = (k, n, tip = '') =>
        `<label class="chk"${tip ? ` data-tip="${esc(tip)}"` : ''}><input type="checkbox" data-ptf="${k}"${p[k] ? ' checked' : ''}><span>${n}</span></label>`,
      num = (k, n, min, max, st) =>
        `<label class="f">${n}<input type="number" data-ptf="${k}" min="${min}" max="${max}" step="${st}" value="${p[k]}"></label>`,
      flag = (k, n, tip) =>
        `<label class="chk" data-tip="${tip}"><input type="checkbox" data-ptm="${k}"${t.mod && t.mod[k] ? ' checked' : ''}><span>${n}</span></label>`,
      ready = p.mode === 'area' ? Z.some(d => d.id === p.zone) : p.pts.length > 0;
    return HTM`<div class="row gap wrap"><button type="button" class="btn sm" data-ptgo="${p.on ? 'stop' : 'run'}"${ready || p.on ? '' : ' disabled'}>\
      ${icon(p.on ? 'close' : 'chevron')}${p.on ? 'Остановить' : 'Запустить'}</button>\
      ${p.on ? '<button type="button" class="btn ghost sm" data-ptgo="calm" data-tip="Снять подозрение или тревогу и вернуть к обходу">Успокоить</button>' : ''}</div>\
      <label class="f">Маршрут${sel('mode', [
        ['pts', 'по точкам'],
        ['area', 'по области'],
      ])}</label>${
        p.mode === 'area'
          ? HTM`<div class="grid2 small"><label class="f">Область${sel('zone', [['', Z.length ? '— зона —' : 'на сцене нет рисунков'], ...Z.map((d, i) => [d.id, d.name || `Рисунок ${i + 1}`])])}</label>\
            <label class="f">Как ходить${sel('how', [
              ['in', 'внутри'],
              ['edge', 'вдоль края'],
            ])}</label></div>`
          : HTM`<div class="row gap wrap"><button type="button" class="btn ghost sm" data-ptgo="pts">Поставить точки</button>\
            <button type="button" class="btn ghost sm" data-ptgo="clr"${p.pts.length ? '' : ' disabled'}>Стереть точки</button><span class="small muted">Точек: ${p.pts.length}</span></div>\
            ${chk('back', 'Туда и обратно', 'Без отметки — по кругу: с последней точки на первую')}`
      }\
      <div class="grid2 small">${num('sec', 'Секунд на клетку', 0.5, 30, 0.5)}${num('wait', 'Стоит на точке, с', 0, 600, 1)}\
      <label class="f">Когда ходит${sel('hours', [
        ['', 'всегда'],
        ['day', 'только днем'],
        ['night', 'только ночью'],
      ])}</label>${num('see', 'Шагов до тревоги', 1, 20, 1)}</div>\
      <h4>Двери</h4>${chk('door', 'Открывает двери и закрывает за собой')}${p.door ? chk('lock', 'И запертые: есть ключ') + chk('secret', 'И тайные') + num('forget', 'Забывает закрыть, %', 0, 100, 5) : ''}\
      <h4>Кого замечает</h4>${flag('sneak', 'Этот токен крадется', 'Патрульный замечает его только броском: Восприятие против Скрытности. В Fate не замечает, пока отметка стоит')}\
      ${flag('unseen', 'Этот токен патрули не замечают', 'Свой, переодетый или невидимый')}\
      <h4>Все патрули сцены</h4><label class="chk" data-tip="Без отметки после боя патрули стоят, пока их не запустят"><input type="checkbox" data-ptsc="1"${TS.sc.patrolBack ? ' checked' : ''}>\
      <span>Продолжить патруль после боя</span></label><div class="row gap wrap"><button type="button" class="btn ghost sm" data-ptgo="allrun"${all.length ? '' : ' disabled'}>Запустить все</button>\
      <button type="button" class="btn ghost sm" data-ptgo="allstop"${all.some(q => get(q).on) ? '' : ' disabled'}>Остановить все</button></div>`;
  }
  // поле вкладки; true — разобрано
  function field(t, el) {
    const d = el.dataset;
    if (d.ptsc) {
      if (el.checked) TS.sc.patrolBack = true;
      else delete TS.sc.patrolBack;
    } else if (d.ptm) {
      tokNs(t, d.ptm, false);
      if (el.checked) t.mod[d.ptm] = true;
      else delete t.mod[d.ptm];
    } else if (d.ptf) {
      const k = d.ptf,
        p = tokNs(t, 'patrol', init());
      if (el.type === 'number') {
        const v = Number(el.value);
        if (el.value === '' || !Number.isFinite(v)) return true;
        p[k] = Math.min(Number(el.max), Math.max(Number(el.min), v));
      } else p[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (['mode', 'zone', 'how', 'back', 'door', 'lock', 'secret'].includes(k)) Object.assign(run(t), { path: null, i: 0, dir: 1 });
    } else return false;
    T.save();
    T.draw();
    return true;
  }
  const ready = t => {
    const p = conf(t);
    return p.mode === 'area' ? zones().some(d => d.id === p.zone) : p.pts.length > 0;
  };
  function start(t) {
    RUN.set(t.id, fresh());
    tokNs(t, 'patrol', init()).on = true;
  }
  function click(t, k) {
    const p = tokNs(t, 'patrol', init());
    if (k === 'run') start(t);
    if (k === 'stop') ((p.on = false), calm(run(t)));
    if (k === 'calm') calm(run(t));
    if (k === 'clr') ((p.pts = []), (p.on = false));
    if (k === 'allrun') TS.sc.tokens.filter(q => get(q) && ready(q) && !down(q)).forEach(start);
    if (k === 'allstop') TS.sc.tokens.filter(get).forEach(q => ((get(q).on = false), calm(run(q))));
    if (k === 'pts') {
      route = t.id;
      T.tokCfg.close();
      toast('Щелкай по карте: точки обхода по порядку. Backspace — убрать последнюю, Enter или правая кнопка — готово');
    }
    T.save();
    T.draw();
  }
  return { tick, down: downAt, draw, html, field, click, way: (t, to) => way(t, conf(t), to), state: t => (RUN.get(t.id) || fresh()).st, _run: RUN }; // prettier-ignore
}
export { makePatrol };
