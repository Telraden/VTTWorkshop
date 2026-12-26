// Следы крови на столе (решение автора 26.12.2026 «Splatter - да»): брызги под раненым, след за тяжело раненным, кровь на
// самом токене. Цвет — по виду существа (группы бестиария) или один на всю сцену. Стены обрезают пятно в момент, когда оно
// появилось; старые пятна бледнеют и уходят. Пятна ставит только стол ведущего и хранит в сцене: splats, запись
// { x, y, r, s, c, o?, d?, a? } — место, размер, зерно рисунка, цвет, край по стенам (24 луча), у капли следа — вытянутость и угол.
// Скрытые токены следов не оставляют, под туманом игрок пятен не видит.
// VTT Workshop © Sardor Isakhodjaev
import { TS, layerOf } from './table-state.js';
import { Bst } from './bestiary-net.js';
import { hits } from './table-path.js';

const opts = (L, cur) => L.map(([k, n]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${n}</option>`).join('');

const COL = {
  // прежние три цвета сцены
  on: [70, 90, 190],
  ink: [60, 50, 150],
  frost: [80, 170, 210],
  red: [138, 14, 24],
  dark: [62, 24, 26],
  oil: [30, 36, 46],
  sap: [74, 122, 44],
  slime: [96, 176, 62],
  violet: [112, 48, 150],
  gold: [206, 172, 84],
};
const NAMES = [
  ['red', 'красная'],
  ['dark', 'темная, запекшаяся'],
  ['oil', 'масло'],
  ['sap', 'сок растений'],
  ['slime', 'слизь'],
  ['violet', 'фиолетовая'],
  ['gold', 'золотая'],
  ['on', 'синяя'],
  ['frost', 'иней'],
];
// группа бестиария → цвет; остальные — красная
const KIND = {
  Нежить: 'dark',
  'Демоны и исчадия': 'dark',
  Элементали: 'none',
  Конструкты: 'oil',
  Феи: 'violet',
  Аберрации: 'violet',
  Слизи: 'slime',
  Растения: 'sap',
  Небожители: 'gold',
};
const GHOST = /призрак|привидени|ghost|spirit|wraith/i;
const LIMIT = 240, // пятен на сцене
  FADE = 90, // столько самых старых бледнеют, когда сцена заполнена
  RAYS = 24,
  HURT = 0.5, // от половины хитов тянется след
  JUMP = 15; // дальше стольких клеток за раз — перенос, а не шаг

const tagsOf = t => (Array.isArray(t.tags) ? t.tags : String(t.tags || '').split(/[,;]/)).map(x => String(x).trim()).filter(Boolean);
// цвет по виду существа: метки и название токена
function kindCol(t) {
  if (t.charId || t.pc || t.party) return 'red';
  const tags = tagsOf(t);
  if (GHOST.test([t.name, ...tags].join(' '))) return 'none';
  return KIND[Bst.autoGrp({ tags, title: t.name || '' })] || 'red';
}
const colOf = (t, sc) => {
  if (t.blood) return t.blood;
  const k = TS.player && t.bk ? t.bk : kindCol(t);
  return k === 'none' || sc.splat === 'kind' ? k : sc.splat;
};
const rndOf = s => {
  let q = s;
  return () => (q = (q * 9301 + 49297) % 233280) / 233280;
};
// насколько ранен: 0 — цел, 1 — задет, 2 — ранен, 3 — тяжело, 4 — при нуле и ниже
const level = k => (k <= 0 ? 4 : k <= 0.25 ? 3 : k <= 0.5 ? 2 : k <= 0.75 ? 1 : 0);

function makeBlood(T) {
  // прошлое состояние токена; по самому объекту — после «Отменить» токены новые, и отмена следов не оставляет
  let seen = new WeakMap();
  const hpOf = t => {
    const L = T.tokenBars(t),
      b = L.find(x => x.k === 'hp') || L[0];
    return b && Number(b.max) > 0 ? { v: Number(b.v) || 0, max: Number(b.max) } : null;
  };
  // край пятна по стенам: только если хотя бы один луч упирается
  function edge(x, y, r) {
    const S = T.way.blockers();
    let hit = false;
    const o = [];
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * 2 * Math.PI,
        q = T.way.cast(x, y, Math.cos(a), Math.sin(a), S),
        d = q ? Math.hypot(q[0] - x, q[1] - y) : Infinity;
      if (d < r * 1.3) hit = true;
      o.push(Math.round(Math.min(d, r * 1.3)));
    }
    return hit ? o : null;
  }
  const clear = (ax, ay, bx, by) => !hits(T.way.cast, T.way.blockers(), [ax, ay], [bx, by]);
  function put(sc, x, y, r, c, drop) {
    const p = { x: Math.round(x), y: Math.round(y), r: Math.max(2, Math.round(r)), s: Math.floor(Math.random() * 1e5), c },
      o = edge(x, y, r);
    if (o) p.o = o;
    if (drop) Object.assign(p, drop);
    sc.splats = (sc.splats || []).concat(p).slice(-LIMIT);
  }
  const moving = t => {
    const D = TS.drag;
    return !!D && (D.tok === t || D.netTok === t || (D.group || []).some(g => g.q === t));
  };
  // след: капли вдоль пройденного, чаще у тяжелых, у лежащего без сил — сплошная полоса
  function trail(sc, t, w, x, y, k, c) {
    const cell = T.cell(),
      dx = x - w.x,
      dy = y - w.y,
      len = Math.hypot(dx, dy);
    if (len > cell * JUMP || !clear(w.x, w.y, x, y)) return ((w.rest = 0), false);
    const lv = level(k),
      gap = cell * (lv >= 4 ? 0.3 : lv === 3 ? 0.55 : 1.1),
      r = (Number(t.size) || 1) * cell * (lv >= 4 ? 0.24 : lv === 3 ? 0.15 : 0.11);
    const drop = { d: lv >= 4 ? 2 : 1.3, a: Math.round((Math.atan2(dy, dx) * 180) / Math.PI) };
    let at = gap - w.rest,
      any = false;
    for (; at <= len; at += gap) {
      const q = at / len,
        j = () => (Math.random() - 0.5) * cell * 0.22;
      put(sc, w.x + dx * q + j(), w.y + dy * q + j(), r * (0.75 + Math.random() * 0.5), c, drop);
      any = true;
    }
    w.rest = len - (at - gap);
    return any;
  }
  // что изменилось с прошлого кадра (только стол ведущего)
  function step(sc) {
    let hurt = false,
      drops = false;
    for (const t of sc.tokens) {
      if (t.prop || t.ground) continue;
      const h = hpOf(t);
      if (!h || moving(t)) continue;
      const [x, y] = T.tc(t),
        k = h.v / h.max,
        w = seen.get(t),
        hid = t.hidden || layerOf(t, true) !== 'tok',
        kind = k < 1 ? kindCol(t) : '';
      if (kind && t.bk !== kind) t.bk = kind;
      if (!w || w.sc !== sc.id || hid) {
        seen.set(t, { sc: sc.id, v: h.v, x, y, rest: 0 });
        continue;
      }
      const c = colOf(t, sc);
      if (c !== 'none') {
        if ((x !== w.x || y !== w.y) && k <= HURT && sc.splatTrail !== false) drops = trail(sc, t, w, x, y, k, c) || drops;
        if (h.v < w.v) {
          const r = (t.size * T.cell()) / 2,
            a = Math.random() * 2 * Math.PI,
            q = Math.random() * r * 0.4,
            px = x + Math.cos(a) * q,
            py = y + Math.sin(a) * q,
            ok = clear(x, y, px, py);
          put(sc, ok ? px : x, ok ? py : y, r * (0.5 + Math.min(1, (w.v - h.v) / h.max) * 0.8), c);
          hurt = true;
        }
      }
      Object.assign(w, { v: h.v, x, y });
    }
    if (hurt || drops) setTimeout(() => T.save(false, !hurt), 0);
  }
  // клякса с неровным краем: k — вытянутость вдоль угла a
  function blob(c, rnd, x, y, r, a, k) {
    const N = 9,
      ca = Math.cos(a),
      sa = Math.sin(a),
      P = Array.from({ length: N }, (_, i) => {
        const f = (i / N) * 2 * Math.PI,
          q = r * (0.72 + rnd() * 0.5),
          u = Math.cos(f) * q * k,
          v = Math.sin(f) * q;
        return [x + u * ca - v * sa, y + u * sa + v * ca];
      }),
      mid = i => [(P[i % N][0] + P[(i + 1) % N][0]) / 2, (P[i % N][1] + P[(i + 1) % N][1]) / 2];
    c.moveTo(...mid(0));
    for (let i = 1; i <= N; i++) c.quadraticCurveTo(...P[i % N], ...mid(i));
    c.closePath();
  }
  function blot(c, p) {
    const rnd = rndOf(p.s);
    c.beginPath();
    if (p.d) {
      // капля следа или мазок: d — вытянутость, a — куда шел, в градусах
      const a = ((p.a || 0) * Math.PI) / 180;
      blob(c, rnd, p.x, p.y, p.r * 0.7, a, p.d);
      for (let i = 0; i < 2; i++) {
        const f = rnd() * 6.28,
          d = p.r * (0.9 + rnd() * 0.8);
        blob(c, rnd, p.x + Math.cos(f) * d, p.y + Math.sin(f) * d, p.r * (0.1 + rnd() * 0.16), a, 1.3);
      }
    } else {
      blob(c, rnd, p.x, p.y, p.r * 0.52, rnd() * 6.28, 1.15);
      // брызги летят от середины: чем дальше, тем мельче и длиннее
      for (let i = 0; i < 13; i++) {
        const f = rnd() * 6.28,
          far = rnd(),
          d = p.r * (0.4 + far * 0.8);
        blob(c, rnd, p.x + Math.cos(f) * d, p.y + Math.sin(f) * d, p.r * (0.04 + (1 - far) * rnd() * 0.16), f, 1.2 + far * 1.6);
      }
    }
    c.fill();
  }
  function draw() {
    const sc = TS.sc;
    if (!sc.splat) {
      seen = new WeakMap();
      return;
    }
    if (!TS.player && !TS.netp) step(sc);
    const L = sc.splats || [],
      old = L.length - (LIMIT - FADE),
      fog = TS.player && T.fogOn(),
      c = TS.ctx;
    c.save();
    L.forEach((p, i) => {
      if (fog && !T.seesPoint(p.x, p.y)) return;
      const [r, g, b] = COL[p.c] || COL.red;
      c.globalAlpha = i < old ? (i + 1) / (old + 1) : 1;
      c.fillStyle = `rgba(${r},${g},${b},0.6)`;
      if (!p.o) return blot(c, p);
      c.save();
      c.beginPath();
      p.o.forEach((d, j) => {
        const a = (j / p.o.length) * 2 * Math.PI;
        c.lineTo(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
      });
      c.closePath();
      c.clip();
      blot(c, p);
      c.restore();
    });
    c.restore();
  }
  // кровь на самом токене: чем меньше хитов, тем больше; лицо в середине почти чистое. hid — здоровье от зрителя скрыто
  function onToken(t, cx, cy, s, outline, hid) {
    const sc = TS.sc;
    if (!sc.splat || sc.splatTok === false || hid) return;
    const h = hpOf(t),
      lv = h ? level(h.v / h.max) : 0,
      col = lv ? colOf(t, sc) : 'none';
    if (col === 'none') return;
    const [r, g, b] = COL[col] || COL.red,
      c = TS.ctx,
      rnd = rndOf([...String(t.id)].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 233280, 7));
    c.save();
    outline(0);
    c.clip();
    c.fillStyle = `rgba(${r},${g},${b},0.62)`;
    c.beginPath();
    for (let i = 0; i < [0, 4, 9, 15, 22][lv]; i++) {
      const a = rnd() * 6.28,
        d = s * (0.27 + rnd() * 0.23),
        q = s * (0.025 + rnd() * 0.06),
        x = cx + Math.cos(a) * d,
        y = cy + Math.sin(a) * d;
      blob(c, rnd, x, y, q, a, 1.4);
    }
    c.fill();
    c.restore();
  }
  // ---------- настройки ----------
  // сцена: «Настройки сцены» → «Подсказки и метки боя» (поля data-ts пишет table-events.js)
  function sceneHtml() {
    const sc = TS.sc,
      n = (sc.splats || []).length,
      chk = (k, txt, tip) =>
        `<label class="chk" data-tip="${tip}"><input type="checkbox" data-ts="${k}"${sc[k] !== false ? ' checked' : ''}><span>${txt}</span></label>`;
    return `<label class="f">Следы крови<select data-ts="splat">${opts(
      [
        ['', 'нет'],
        ['kind', 'цвет по виду существа'],
        ['red', 'красные'],
        ['on', 'синие'],
        ['ink', 'чернильные'],
        ['frost', 'иней'],
      ],
      sc.splat || ''
    )}</select></label>${
      sc.splat
        ? chk('splatTrail', 'След за раненым', 'Капли тянутся за теми, у кого осталась половина хитов и меньше') +
          chk('splatTok', 'Кровь на токене', 'Чем меньше хитов, тем больше крови на портрете')
        : ''
    }${n ? `<button type="button" class="btn ghost sm" data-tsplatclr="1">Убрать следы (${n})</button>` : ''}`;
  }
  // токен: «Настройки токена» → «Вид»
  const html = t =>
    `<label class="f">Кровь<select data-tkblood="1">${opts([['', 'по виду существа'], ...NAMES, ['none', 'нет']], t.blood || '')}</select></label>`;
  function field(t, el) {
    if (el.dataset.tkblood === undefined) return false;
    if (el.value) t.blood = el.value;
    else delete t.blood;
    T.save();
    T.draw();
    return true;
  }
  return { draw, onToken, sceneHtml, html, field };
}
export { makeBlood, kindCol };
