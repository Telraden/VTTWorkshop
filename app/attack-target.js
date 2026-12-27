// Цель и окружение атаки на столе: дальность, размер и поза цели, укрытие и фланг по карте
// (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { Conds } from './conds.js';
import { sideOf } from './token-side.js';
import { coverByShare, flankLine, postOn, rangeModBy, segCircle } from './combat.js';
import { Terrain } from './terrain.js';

// h — функции стола: tc, cell, cast, cellsD, blockers, eyes, tokH
export function makeTarget(h) {
  const { chars } = TS;
  const tc = (...a) => h.tc(...a),
    cell = (...a) => h.cell(...a),
    cast = (...a) => h.cast(...a),
    cellsD = (...a) => h.cellsD(...a),
    blockers = (...a) => h.blockers(...a),
    eyes = (...a) => h.eyes(...a);
  // GURPS, поправки «на цель»: дальность по таблице скорости и дальности (Basic Set, с. 550), модификатор размера цели,
  // поза цели для дальнего боя (с. 551). Считаются по расстоянию между токенами и состояниям цели, уходят в корзину.
  const gurpsTok = t => {
    const ch = t.charId && chars[t.charId],
      S = ch && G$.Sys.now(ch.system);
    return !!(S && S.engine === 'gurps4');
  };
  const rangeMod = yd => rangeModBy(yd, TS.sc.rangeTable || '');
  function targetCalc(t) {
    const g = TS.sc.tokens.find(q => q.id === t.tgt);
    if (!g) return null;
    const [ax, ay] = tc(t),
      [bx, by] = tc(g),
      cells = cellsD(bx - ax, by - ay),
      dist = Math.round(cells * TS.sc.grid.unit * 10) / 10,
      toYd = /м/i.test(TS.sc.grid.unitName || '') ? 1.094 : 1,
      yd0 = dist * toYd,
      // Стрельба вверх и вниз (Basic Set, с. 407), GURPS и АвПП: цель выше — +1 ярд к дальности за каждый ярд высоты;
      // цель ниже — −1 ярд за каждые 2 ярда высоты, но не меньше половины расстояния по земле. Высота — ноги токена:
      // земля под ним (рельеф сцены) плюс его «высота» (22.12.2026, решение автора «все делаем»)
      dh = gurpsTok(t) ? (eyes(g) - h.tokH(g) - (eyes(t) - h.tokH(t))) * toYd : 0,
      up = Math.abs(dh) < 1 ? 0 : dh > 0 ? Math.floor(dh) : -Math.min(Math.floor(-dh / 2), yd0 / 2),
      yd = yd0 + up;
    const P = smPost(g),
      // размер в ближнем бою: обычно размер цели; с настройкой сцены — разница размеров цели и атакующего (как в GURPS Game Aid)
      own = TS.sc.relSM ? smPost(t).sm : 0;
    const r = { g, dist, yd: Math.round(yd * 10) / 10, up: Math.round(up * 10) / 10, range: rangeMod(yd), ...P, smM: P.sm - own };
    // те же поправки по одной — в запись броска (замечание автора 27.12.2026: одной суммой не видно, учтен ли размер).
    // Дальний бой и заклинание-снаряд: дальность + размер + поза (поза — только по торсу, паху и ногам, с. 548); ближний — размер
    r.parts = (ranged, loc) =>
      (ranged
        ? [
            [`дальность ${String(r.yd).replace('.', ',')} ярд.`, r.range],
            ['размер цели', r.sm],
            r.post && postOn(loc) && ['цель ' + r.post[0], r.post[1]],
          ]
        : [[TS.sc.relSM ? 'разница размеров' : 'размер цели', r.smM]]
      )
        .filter(x => x && x[1])
        .map(([n, v]) => ({ n, v }));
    return r;
  }
  // размер и поза токена как поправки стрелку (Basic Set, с. 551)
  function smPost(g) {
    const gch = g.charId && chars[g.charId],
      sm = Number(gch ? gch.data.sm || 0 : g.sm || 0) || 0,
      C = gch ? gch.data.conds || [] : g.conds || [],
      // у игрока в сетевой игре листа врага нет: размер и поза приходят готовыми (net-view.js, table-pub.js)
      has = id => C.some(c => c.id === id) || (!gch && g.pose === id);
    const post = has('prone')
      ? ['лежит', -2]
      : has('crawl')
        ? ['ползет', -2]
        : has('sit')
          ? ['сидит', -2]
          : has('kneel')
            ? ['на коленях', -2]
            : has('crouch')
              ? ['пригнулась', -2]
              : null;
    return { sm, post };
  }
  // укрытие по карте. PF2e (Player Core, с. 424): линия от центра к центру; преграда — обычное укрытие, существо на линии — малое.
  // D&D (SRD 5.2.1, Cover): половинное — закрыта хотя бы половина цели или мешает существо, три четверти — хотя бы три четверти, полное — вся;
  // доля считается по девяти точкам клетки цели, закрытым стенами от центра атакующего
  function mapCover(t, g, K, wallsOnly = false) {
    const [ax, ay] = tc(t),
      [bx, by] = tc(g),
      S = blockers(eyes(t)),
      // рельеф сцены: точку цели (на середине ее роста) закрывает и холм между глазами атакующего и ею
      ter = Terrain.on(TS.sc),
      zMid = ter ? eyes(g) - (h.tokH ? h.tokH(g) : 0) / 2 : 0,
      blocked = (x, y) => {
        const hit = cast(ax, ay, x - ax, y - ay, S);
        if (hit && Math.hypot(hit[0] - ax, hit[1] - ay) < Math.hypot(x - ax, y - ay) - 1) return true;
        return ter && !Terrain.clear(TS.sc, ax, ay, eyes(t), x, y, zMid);
      },
      body = wallsOnly
        ? null
        : TS.sc.tokens.find(
            q => q !== t && q !== g && !q.hidden && segCircle([ax, ay], [bx, by], tc(q), ((Number(q.size) || 1) * cell()) / 2 - 2)
          );
    if (K === 'pf2e') {
      if (blocked(bx, by)) return { k: 'std', why: 'преграда на линии' };
      if (!body) return { k: '' };
      // существо на два размера больше и атакующего, и цели дает обычное укрытие (Player Core, с. 424)
      // категории размера по клеткам токена: меньше клетки — крошечный, 1 — маленький или средний, 2 — большой, 3 — огромный, 4+ — исполинский
      const cat = q => ((Number(q.size) || 1) < 1 ? 0 : Math.min(5, Math.floor(Number(q.size) || 1) + 1)),
        big = cat(body) >= Math.max(cat(t), cat(g)) + 2;
      return { k: big ? 'std' : 'lesser', why: `на линии ${body.name || 'токен'}${big ? ' (намного крупнее)' : ''}` };
    }
    const sz = (Number(g.size) || 1) * cell(),
      P = [];
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) P.push([g.x + sz * fx, g.y + sz * fy]);
    const n = P.filter(p => blocked(p[0], p[1])).length,
      k = coverByShare(n / P.length);
    if (k) return { k, why: `закрыто ${n} из ${P.length} точек цели` };
    return body ? { k: 'half', why: 'на линии ' + (body.name || 'токен') } : { k: '' };
  }
  // фланг PF2e по карте: союзник (та же сторона: персонажи или статисты) вплотную к цели, и линия между центрами проходит через
  // противоположные стороны или углы ее клетки
  function mapFlank(t, g, reachA = false) {
    const c = cell(),
      sz = q => (Number(q.size) || 1) * c,
      // в досягаемости: вплотную, с «длинным» оружием — на клетку дальше
      adj = (q, reach) => {
        const [qx, qy] = tc(q),
          [gx, gy] = tc(g),
          lim = (sz(q) + sz(g)) / 2 + c * 0.1 + (reach ? c : 0);
        return Math.abs(qx - gx) <= lim && Math.abs(qy - gy) <= lim;
      },
      // длинное оружие союзника — по его ударам; способен действовать — не без сознания, не парализован, не окаменел, не при смерти
      reachOf = q => {
        const qc = q.charId && chars[q.charId],
          QS = qc && G$.Sys.now(qc.system),
          QE = QS && G$.Sys.eng(QS);
        try {
          return !!(QE && QE.strikeList && QE.strikeList(QS, qc.data, qc).some(x => x.reach && !x.ranged));
        } catch (e) {
          return false;
        }
      },
      acts = q => {
        const hold = q.charId && chars[q.charId] ? chars[q.charId].data : q;
        return !['unconscious', 'paralyzed', 'petrified', 'dying', 'dead'].some(k => Conds.has(hold, k));
      };
    if (!adj(t, reachA)) return null;
    const ally = TS.sc.tokens.find(
      q =>
        q !== t &&
        q !== g &&
        !q.hidden &&
        sideOf(q) === sideOf(t) &&
        acts(q) &&
        adj(q, reachOf(q)) &&
        flankLine(tc(t), tc(q), [g.x, g.y, sz(g), sz(g)])
    );
    return ally ? ally.name || 'союзник' : null;
  }
  return { gurpsTok, rangeMod, targetCalc, smPost, mapCover, mapFlank };
}
