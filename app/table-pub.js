import { TS, layerOf } from './table-state.js';
import { G$ } from './reg.js';
import { Terrain } from './terrain.js';
// Стол игрокам по сети (аудит 5, п. 2): лист персонажа уходит только его игроку. Для остальных токенов с персонажем окно
// стола готовит то, что игроку нужно без листа: картинку, полоски, зрение и свет готовыми числами. Что из этого кому
// отдать, решает главный процесс (net-main.js playerView): у врага — картинка и свет, у персонажей партии — все.
// VTT Workshop © Sardor Isakhodjaev

// поля токена главнее настроек токена персонажа; пустое поле токена лист не перекрывает (как в table-vision.js)
const own = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));
const bar = b => ({
  ...(b.k != null ? { k: String(b.k) } : {}),
  n: String(b.n || ''),
  v: Number(b.v) || 0,
  max: Number(b.max) || 0,
  ...(b.color ? { color: String(b.color) } : {}),
});
function pubOf(tokens) {
  const o = {};
  for (const t of tokens || []) {
    const ch = t && t.charId && TS.chars[t.charId];
    if (!ch) continue;
    let bars = [];
    try {
      bars = ((G$.Sys && G$.Sys.bars(ch, () => {})) || []).filter(Boolean).map(bar);
    } catch {
      bars = [];
    }
    // зрение: темное зрение из листа (черта, преимущество) уже внутри «темного», ослепленный видит только соседние клетки
    const V = { ...((ch.token && ch.token.vision) || {}), ...own(t.vision) },
      S = G$.TableVision && G$.TableVision.sightOf ? G$.TableVision.sightOf(t) : null,
      vision =
        S && S.blind
          ? { range: S.range, dark: 0, auto: false }
          : { ...V, dark: S ? (Number.isFinite(S.dark) ? S.dark : 9999) : Number(V.dark) || 0, auto: false };
    let light = {};
    try {
      light = {
        ...((ch.token && ch.token.light) || {}),
        ...((G$.ItemLight && G$.ItemLight.of(ch)) || {}),
        ...own(t.light),
      };
    } catch {
      light = own(t.light);
    }
    // размер и поза — поправки к атаке по этому токену (attack-target.js): лист врага игроку не уходит, а бросает он сам
    const D = ch.data || {},
      sm = Number(D.sm) || 0,
      pose = POSES.find(k => (D.conds || []).some(x => x.id === k)) || '';
    o[t.id] = {
      sm,
      pose,
      img: (ch.token && ch.token.img) || ch.portrait || '',
      fig: (ch.token && ch.token.fig) || '',
      bars,
      vision,
      light,
    };
  }
  return o;
}

const POSES = ['prone', 'crawl', 'sit', 'kneel', 'crouch'];

// Туман решает компьютер ведущего (решение автора 26.12.2026): кого видит каждый токен персонажа. Игроку уходят только те
// чужие токены, которых видит кто-то из «своих» для него (net-main.js playerView). Ответ — { ид токена: [кто его видит] },
// '*' — открыто ведущим вручную; null — тумана нет. Порог чуть мягче, чем у игрока (table-draw.js seesPoint): край
// видимости отсекает его программа. Обстановка и слои карты сюда не входят: они рисуются под туманом.
const EDGE = 28;
const last = new Map(),
  px = new WeakMap(); // точки готовой канвы зрения: читаются один раз на пересчет
const dataOf = (c, k) => {
  let q = px.get(c);
  if (!q || q.k !== k) px.set(c, (q = { k, d: c.getContext('2d').getImageData(0, 0, c.width, c.height).data }));
  return q.d;
};
const underFog = t => t && !t.prop && layerOf(t, true) === 'tok';
function seesOf(sc, T, again) {
  if (!sc.fog && !sc.fogMan) return null;
  // сцена, на которой ведущего сейчас нет: считается так же, на время расчета она становится текущей
  const keep = TS.sc,
    own = sc === keep,
    W = Math.ceil(sc.w * TS.FK),
    H = Math.ceil(sc.h * TS.FK),
    out = { '*': [] };
  TS.sc = sc;
  const V = T.sight;
  try {
    let man = null;
    if (sc.fogMan) {
      if (own) man = T.manMask();
      else if (sc.fogMask) {
        const im = T.img(sc.fogMask);
        if (im) {
          man = T.mk(W, H);
          man.getContext('2d').drawImage(im, 0, 0);
        }
      }
      // открытое вручную еще читается с диска: пока прежний ответ, потом стол уйдет еще раз
      if (own ? TS.manLoad : sc.fogMask && !man && !(TS.imgs[sc.fogMask] || {})._bad) {
        setTimeout(again, 200);
        return last.get(sc.id) || out;
      }
    }
    const L = sc.tokens.filter(t => underFog(t) && !t.hidden).map(t => [t, ...T.tc(t)]),
      at = (d, x, y) => {
        const i = Math.floor(x * TS.FK),
          j = Math.floor(y * TS.FK);
        return i < 0 || j < 0 || i >= W || j >= H ? 0 : d[(j * W + i) * 4 + 3];
      };
    if (man) {
      const d = man.getContext('2d').getImageData(0, 0, W, H).data;
      for (const [t, x, y] of L) if (at(d, x, y) > EDGE) out['*'].push(t.id);
    }
    if (sc.fog) {
      V.losFresh();
      const amb = V.ambient(T.sceneDark()),
        lit = V.litMap(W, H),
        ter = Terrain.on(sc);
      for (const s of V.seers()) {
        const e = V.seerLayer(s, W, H, lit, amb),
          d = dataOf(e.v0 || e.v, e.key);
        for (const [t, x, y] of L)
          if (t !== s && at(d, x, y) > EDGE && (!ter || Terrain.clear(sc, ...e.at, x, y, T.eyes(t))))
            (out[t.id] = out[t.id] || []).push(s.id);
      }
    }
  } finally {
    TS.sc = keep;
  }
  last.set(sc.id, out);
  return out;
}
export { pubOf, seesOf };
