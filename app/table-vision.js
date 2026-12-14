import { G$, reg } from './reg.js';
import { TS, onSceneLeave } from './table-state.js';
import { HTM, esc, imgX, numRu, toast } from './util.js';
import { Facing } from './table-facing.js';
import { GLight } from './gurps-light.js';
import { Terrain } from './terrain.js';
import { TerrainTable } from './terrain-table.js';
// Стол: геометрия фигур, стены как отрезки, линия видимости, зрение и свет токенов, туман войны.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeVision(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const draw = (...a) => T.draw(...a);
  // постоянные объекты стола
  const { chars } = TS;
  // ---------- геометрия: видимость лучами ----------
  // контур фигуры рисунка: для отрисовки, выбора и перекрытия обзора
  function shapePts(d) {
    if (d.type === 'rect') {
      const [[x1, y1], [x2, y2]] = d.pts;
      return {
        pts: [
          [x1, y1],
          [x2, y1],
          [x2, y2],
          [x1, y2],
        ],
        closed: true,
      };
    }
    if (d.type === 'ellipse') {
      const [[x1, y1], [x2, y2]] = d.pts,
        cx = (x1 + x2) / 2,
        cy = (y1 + y2) / 2,
        rx = Math.abs(x2 - x1) / 2,
        ry = Math.abs(y2 - y1) / 2;
      return {
        pts: Array.from({ length: 32 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 16), cy + ry * Math.sin((i * Math.PI) / 16)]),
        closed: true,
      };
    }
    if (d.type === 'text') return { pts: [], closed: false };
    return { pts: d.pts, closed: !!d.closed };
  }
  function outlineSegs(d) {
    const { pts, closed } = shapePts(d),
      S = [];
    for (let i = 1; i < pts.length; i++) S.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
    if (closed && pts.length > 2) S.push([pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]]);
    return S;
  }
  function simplify(P, tol) {
    // Рамер — Дуглас — Пекер
    if (P.length < 3) return P;
    let dmax = 0,
      idx = 0;
    const [ax, ay] = P[0],
      [bx, by] = P[P.length - 1],
      L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = 1; i < P.length - 1; i++) {
      const d = Math.abs((by - ay) * P[i][0] - (bx - ax) * P[i][1] + bx * ay - by * ax) / L;
      if (d > dmax) {
        dmax = d;
        idx = i;
      }
    }
    return dmax > tol ? [...simplify(P.slice(0, idx + 1), tol).slice(0, -1), ...simplify(P.slice(idx), tol)] : [P[0], P[P.length - 1]];
  }
  // высота стен и препятствий (по мотивам модуля Wall Height): низ b и верх t в единицах сцены, пусто — без предела.
  // Обзор: стена закрывает, если глаза на высоте z между ее низом и верхом; z == null — закрывают все стены.
  const num = (v, d) => (v === '' || v == null || isNaN(Number(v)) ? d : Number(v));
  // с рельефом сцены (terrain.js) низ и верх стены отсчитываются от земли под ее серединой
  const span = o => {
    const b = num(o.b, -Infinity),
      t = num(o.t, Infinity);
    if (!Terrain.on(TS.sc) || (b === -Infinity && t === Infinity)) return [b, t];
    const g = o.x1 != null ? Terrain.at(TS.sc, (o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2) : groundOfShape(o);
    return [b + g, t + g];
  };
  const groundOfShape = d => {
    const B = T.bbox(d);
    return B ? Terrain.at(TS.sc, (B[0] + B[2]) / 2, (B[1] + B[3]) / 2) : 0;
  };
  const unit = () => Number(TS.sc.grid.unit) || 1;
  // земля под токеном (0 без рельефа); ноги — земля + «над полом»; глаза — ноги + рост
  const ground = t => (Terrain.on(TS.sc) ? Terrain.at(TS.sc, ...tc(t)) : 0);
  const feet = t => ground(t) + num(t.elev, 0);
  // рост токена: свой или по размеру (клетка в единицах сцены × размер)
  const tokH = t => num(t.h, (Number(t.size) || 1) * unit());
  const eyes = t => feet(t) + tokH(t);
  // обзор закрывают стены и закрытые двери (тайная дверь — тоже дверь); окно и невидимая стена (w.kind) обзор не закрывают
  function blockers(z) {
    const on = o => {
      if (z == null) return true;
      const [b, t] = span(o);
      return z >= b && z <= t;
    };
    const S = TS.sc.walls.filter(w => !(w.door && w.open) && !w.kind && on(w)).map(w => [w.x1, w.y1, w.x2, w.y2]);
    (TS.sc.drawings || []).filter(d => d.blocks && on(d)).forEach(d => S.push(...outlineSegs(d)));
    return S;
  }
  // проход: мешает стена, перекрывающая токен по высоте (от ног до макушки); через низкую стену
  // (не выше половины роста над ногами) можно перелезть, если сцена это разрешает. Окно и невидимая стена проход закрывают
  function moveBlockers(t) {
    const f = feet(t),
      h = tokH(t),
      vault = TS.sc.vault !== false,
      on = o => {
        const [b, top] = span(o);
        if (!(b < f + h && top > f)) return false;
        return !(vault && top - f <= h / 2);
      };
    const S = TS.sc.walls.filter(w => !(w.door && w.open) && on(w)).map(w => [w.x1, w.y1, w.x2, w.y2]);
    (TS.sc.drawings || []).filter(d => d.blocks && on(d)).forEach(d => S.push(...outlineSegs(d)));
    return S;
  }
  function segments(z) {
    const S = blockers(z);
    S.push([0, 0, TS.sc.w, 0], [TS.sc.w, 0, TS.sc.w, TS.sc.h], [TS.sc.w, TS.sc.h, 0, TS.sc.h], [0, TS.sc.h, 0, 0]);
    return S;
  }
  function cast(ox, oy, dx, dy, S) {
    let best = Infinity;
    for (const [x1, y1, x2, y2] of S) {
      const sx = x2 - x1,
        sy = y2 - y1,
        den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - ox) * sy - (y1 - oy) * sx) / den,
        u = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best === Infinity ? null : [ox + dx * best, oy + dy * best];
  }
  // линия видимости — дорогой расчет (лучи ко всем концам стен), поэтому:
  // 1) у источника с радиусом (свет) берутся только стены в его квадрате, а границей служит сам квадрат;
  // 2) готовые многоугольники кэшируются по точке, высоте и радиусу, пока стены сцены не менялись —
  //    при перетаскивании токена пересчитывается только он, а не весь свет сцены
  const losCache = new Map();
  let losSig = '';
  function wallSig() {
    let a = 0;
    for (const w of TS.sc.walls)
      a +=
        w.x1 * 1.31 +
        w.y1 * 2.71 +
        w.x2 * 3.17 +
        w.y2 * 4.39 +
        (w.door ? (w.open ? 5 : 7) : 0) +
        (w.kind ? 17 : 0) +
        num(w.b, 0) * 11 +
        num(w.t, 0) * 13;
    for (const d of TS.sc.drawings || [])
      if (d.blocks) for (const p of d.pts || []) a += p[0] * 1.7 + p[1] * 2.3 + num(d.b, 0) * 5 + num(d.t, 0) * 9;
    return `${TS.sc.id}:${TS.sc.walls.length}:${TS.sc.w}x${TS.sc.h}:${a.toFixed(2)}:${Terrain.sig(TS.sc)}`;
  }
  // кэш линии видимости сбрасывается, когда стены или двери поменялись
  function losFresh() {
    const sg = wallSig();
    if (sg !== losSig) {
      losCache.clear();
      losSig = sg;
    }
  }
  function los(ox, oy, z, r = Infinity) {
    const key = `${Math.round(ox)},${Math.round(oy)},${z},${Math.round(r)}`;
    if (losCache.has(key)) return losCache.get(key);
    if (losCache.size > 400) losCache.clear();
    let S;
    if (r < Infinity) {
      const x0 = Math.max(0, ox - r),
        y0 = Math.max(0, oy - r),
        x1 = Math.min(TS.sc.w, ox + r),
        y1 = Math.min(TS.sc.h, oy + r);
      S = blockers(z).filter(
        ([ax, ay, bx, by]) => Math.max(ax, bx) >= x0 && Math.min(ax, bx) <= x1 && Math.max(ay, by) >= y0 && Math.min(ay, by) <= y1
      );
      S.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
    } else S = segments(z);
    const P = losRays(ox, oy, S);
    losCache.set(key, P);
    return P;
  }
  function losRays(ox, oy, S) {
    const angs = [];
    for (const [x1, y1, x2, y2] of S)
      for (const [px, py] of [
        [x1, y1],
        [x2, y2],
      ]) {
        const a = Math.atan2(py - oy, px - ox);
        angs.push(a - 1e-4, a, a + 1e-4);
      }
    return angs
      .map(a => [a, cast(ox, oy, Math.cos(a), Math.sin(a), S)])
      .filter(x => x[1])
      .sort((p, q) => p[0] - q[0])
      .map(x => x[1]);
  }
  const cell = () => TS.sc.grid.size;
  const tc = t => [t.x + (t.size * cell()) / 2, t.y + (t.size * cell()) / 2];
  function polyPath(c, P, k) {
    c.beginPath();
    P.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k)));
    c.closePath();
  }
  // точка внутри рисунка: замкнутая фигура — по контуру (четность пересечений), иначе — по рамке
  function inShape(d, x, y) {
    const { pts, closed } = shapePts(d);
    if (!closed || pts.length < 3) {
      const b = T.bbox(d);
      return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
    }
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i],
        [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // ---------- зрение и свет токенов ----------
  // поля токена главнее настроек токена персонажа; пустое поле токена лист не перекрывает
  const own = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));
  function tokVision(t) {
    const ch = t.charId && chars[t.charId],
      v = { ...((ch && ch.token && ch.token.vision) || {}), ...own(t.vision) };
    return {
      bright: Number(v.bright) || 0,
      dim: Number(v.dim) || 0,
      dark: Number(v.dark) || 0,
      range: Number(v.range) || 0,
      auto: v.auto !== false,
    };
  }
  function tokLight(t) {
    const ch = t.charId && chars[t.charId],
      // свет от предметов в руках (факел, фонарь: item-light.js) — под светом токена, который задал ведущий
      l = { ...((ch && ch.token && ch.token.light) || {}), ...((ch && G$.ItemLight && G$.ItemLight.of(ch)) || {}), ...own(t.light) };
    return { bright: Number(l.bright) || 0, dim: Number(l.dim) || 0, color: l.color || '', gp: gpOf(l.gp), flk: Number(l.flk) || 0 };
  }
  // штраф источника GURPS на 1 ярде (с. 574): число или null, если не задан
  function gpOf(v) {
    return v === '' || v == null || isNaN(Number(v)) ? null : Math.max(-10, Math.min(0, Number(v)));
  }
  // свет токена с учетом «света по умолчанию» сцены (у кого своего нет)
  function tokLightEff(t) {
    const L = tokLight(t),
      D = TS.sc.defLight;
    if (L.bright || L.dim || L.gp != null || !D) return L;
    const b = Number(D.bright) || 0,
      d = Number(D.dim) || 0;
    if (!(b || d) || !(D.who === 'all' || t.charId || t.pc)) return L;
    return { bright: b, dim: d, color: L.color || D.color || '' };
  }
  // футы из данных системы — в клетки сцены: по единице сетки (футы как есть, иначе считаем метрами)
  function ftCells(ft) {
    const g = TS.sc.grid,
      u = Number(g.unit) || 1,
      n = String(g.unitName || '').trim();
    const v = /^(фт|фут|ft|feet|foot)/i.test(n) ? ft / u : (ft * 0.3048) / u;
    return Math.round(v * 2) / 2;
  }
  const on = x => x && !x.disabled && x.enabled !== false;
  // темное зрение из данных персонажа: только то, что прямо есть в данных проекта.
  // D&D — черта вида «Darkvision (N ft.)»; GURPS — преимущество Dark Vision (видит в полной темноте);
  // остальное (PF2e без дальности, ночное и сумеречное зрение) — только подсказка, дальность задается вручную
  function autoSight(t) {
    const ch = t.charId && chars[t.charId],
      d = ch && ch.data;
    if (!d) return null;
    const S =
        G$.Sys &&
        G$.Sys.now(ch.system, () => {
          TS.dirtyVis = true;
          draw();
        }),
      E = (S && S.engine) || '',
      L = (S && S.lib) || {};
    if (E === 'dnd2024' || (!E && d.species)) {
      const sp = (L.species || []).find(x => x.id === d.species);
      if (!sp) return null;
      const sub = (sp.subs || []).find(x => x.id === d.sub),
        tr = [...(sp.traits || []), ...((sub && sub.traits) || [])];
      let ft = 0;
      for (const x of tr) {
        const m =
          String(x.name || '').match(/Darkvision\s*\((\d+)\s*ft/i) || String(x.desc || '').match(/Darkvision with a range of (\d+) feet/i);
        if (m) ft = Math.max(ft, Number(m[1]));
      }
      return ft ? { cells: ftCells(ft), label: `Темное зрение ${ft} фт. (${numRu(ftCells(ft), 1)} кл.) — по виду персонажа` } : null;
    }
    if (E === 'pf2e' || (!E && d.anc)) {
      const an = (L.ancestries || []).find(x => x.id === d.anc);
      // черты персонажа PF2e: слот → id черты; названия берутся из библиотеки
      const fn = Object.values(d.feats || {}).map(id => {
        const f = (L.feats || []).find(x => x.id === id);
        return String((f && f.name) || id || '');
      });
      if (fn.some(n => /^darkvision$/i.test(n)))
        return {
          dvAny: true,
          cells: 0,
          label: 'Темное зрение (черта): в темноте видит как при ярком свете, дальности нет (Player Core); учитывается само',
        };
      if (fn.some(n => /^low-light vision$/i.test(n)))
        return { ll: true, cells: 0, label: 'Сумеречное зрение (черта): тусклый свет — как яркий, учитывается само' };
      if (an && an.vision === 'darkvision')
        return {
          dvAny: true,
          cells: 0,
          label: 'Темное зрение народа: в темноте видит как при ярком свете, дальности нет; учитывается само',
        };
      if (an && an.vision === 'low-light-vision')
        return { ll: true, cells: 0, label: 'Сумеречное зрение народа: тусклый свет — как яркий, учитывается само' };
      return null;
    }
    const T2 = (d.traits || []).filter(on),
      nm = x => [String((x && x.en) || ''), String((x && x.name) || '')].join(' | ');
    // GURPS (Basic Set Revised): Dark Vision (с. 47; с улучшением Color Vision видит цвета), Night Vision (с. 71),
    // Infravision (с. 60), Night Blindness (с. 144) — черты складываются
    const A = { cells: 0 },
      lab = [];
    const dvT = T2.find(x => /(^|\| )(Dark Vision|Темное зрение|Зрение в темноте)\b/i.test(nm(x)));
    if (dvT) {
      A.cells = Infinity;
      A.dvColor = (dvT.mods || []).some(m => m && m.on && /color vision|цветное зрение|видит цвета/i.test(String(m.name || '')));
      lab.push(`Зрение в темноте (Dark Vision): видит в полной темноте${A.dvColor ? ', в цвете' : ', без цветов'}`);
    }
    const nv = T2.find(x => /(^|\| )(Night Vision|Ночное зрение|Адаптация к темноте)\b/i.test(nm(x)));
    if (nv && !dvT) {
      A.nv = Math.max(1, Math.min(9, Number(nv.levels) || Number((/(\d+)\s*$/.exec(String(nv.name || '')) || [])[1]) || 1));
      lab.push(
        `Адаптация к темноте (Night Vision) ${Number(nv.levels) || ''}: меньше штраф за темноту, дальность не меняется`.replace('  ', ' ')
      );
    }
    if (T2.some(x => /(^|\| )(Infravision|Инфразрение)\b/i.test(nm(x)))) {
      A.ir = true;
      lab.push('Инфразрение (Infravision): теплые цели видны и в полной темноте');
    }
    if (!dvT && !nv && T2.some(x => /(^|\| )(Night Blindness|Куриная слепота)\b/i.test(nm(x)))) {
      A.nb = true;
      lab.push('Куриная слепота (Night Blindness): штраф за темноту больше');
    }
    if (!lab.length) return null;
    A.label = lab.join('; ');
    return A;
  }
  // итоговое зрение токена: темное зрение (клетки, Infinity — без предела) и дальность (0 — без предела)
  function sightOf(t) {
    const V = tokVision(t),
      A = V.auto ? autoSight(t) : null,
      dark = Math.max(V.dark, V.dim, V.bright, (A && A.cells) || 0),
      range = V.range > 0 ? V.range : Number(TS.sc.defSight) > 0 ? Number(TS.sc.defSight) : 0;
    // ослепленный ничего не видит (GURPS «Blindness», D&D и PF2e «Blinded»): остается только своя клетка и соседние,
    // темное зрение не помогает
    if (isBlind(t)) return { dark: 0, range: (Number(t.size) || 1) / 2 + 0.5, auto: null, blind: true };
    return { dark, range, auto: A };
  }
  function isBlind(t) {
    const C = G$.Conds,
      ch = t.charId && chars[t.charId],
      h = ch ? ch.data : t;
    return !!(C && h && (C.has(h, 'blind') || C.has(h, 'blindness') || C.has(h, 'blinded')));
  }
  const seers = () => TS.sc.tokens.filter(t => (t.charId || t.pc) && !t.hidden);
  // источники света сцены и токенов: точка, высота, радиус r и яркий радиус b в px
  // у источника со штрафом GURPS (схема с. 574) радиусы считаются из штрафа. Для расчета (rr) — докуда он светлее общего
  // освещения сцены (по формуле с. 574 факел в полной темноте дает −9 и за сотни ярдов). Для картинки: круг света r — докуда штраф
  // лучше −5, яркая середина b — лучше −3 (и то и другое не дальше rr). Без схемы с. 574 источник светит своими радиусами
  function gpRadii(gp, flk, r0, b0) {
    if (gp == null || GLight.mode(TS.sc) !== 'b574') return [r0, b0, r0];
    const k = cell() / GLight.ydPerCell(TS.sc.grid),
      amb = ambPen(),
      rr = GLight.reach(gp, amb, flk) * k;
    return [Math.min(rr, GLight.reach(gp, Math.max(amb, -5), flk) * k), Math.min(rr, GLight.reach(gp, Math.max(amb, -3), flk) * k), rr];
  }
  function lightSources() {
    return [
      ...TS.sc.lights.map(l => {
        const gp = gpOf(l.gp),
          [r, b, rr] = gpRadii(
            gp,
            Number(l.flk) || 0,
            Math.max(Number(l.dim) || 0, Number(l.bright) || 0) * cell(),
            (Number(l.bright) || 0) * cell()
          );
        // с рельефом высота источника — над землей; для тени от холмов источник без высоты висит на высоте клетки
        const g0 = Terrain.on(TS.sc) ? Terrain.at(TS.sc, l.x, l.y) : 0,
          ev = l.elev === '' || l.elev == null ? null : Number(l.elev);
        return {
          x: l.x,
          y: l.y,
          z: ev == null ? null : ev + g0,
          zt: (ev == null ? unit() : ev) + g0,
          r,
          b,
          rr,
          gp,
          flk: Number(l.flk) || 0,
          l,
        };
      }),
      // скрытый токен не светит: его свет открыл бы игрокам область (и попал бы в разведанное, которое уходит игрокам)
      ...TS.sc.tokens
        .filter(t => !t.hidden)
        .map(t => {
          const L = tokLightEff(t),
            [x, y] = tc(t),
            [r, b, rr] = gpRadii(L.gp, L.flk, Math.max(L.dim, L.bright) * cell(), L.bright * cell());
          return {
            x,
            y,
            z: eyes(t),
            zt: eyes(t),
            r,
            b,
            rr,
            gp: L.gp,
            flk: L.flk,
            l: L.color ? { color: L.color, x, y } : null,
          };
        })
        .filter(l => l.rr > 0),
      ...dayLights(),
    ];
  }
  // ---------- помещения: замкнутые стены и потолки (решение автора 14.12.2026) ----------
  // Внутри помещения нет дневного и лунного света и погоды. Помещение — то, куда с края сцены нельзя пройти, не пересекая
  // стену, окно или дверь (открытую тоже: она — часть контура комнаты), если у сцены включено «Замкнутые стены — помещения»
  // (sc.rooms, по умолчанию да), и все под рисунками с флажком «Потолок» (d.roof). Маска — в масштабе канвы тумана (TS.FK).
  // Дневной свет действует только у «Сцены на улице»: снаружи темнота по часу календаря, внутри — «Темнота в помещениях»
  // (sc.inDark, пусто — как ночью на улице), свет дня заходит в открытые двери, окна и открытые края потолка.
  const roofs = (sc = TS.sc) => (sc.drawings || []).filter(d => d.roof && d.type !== 'text');
  let IN = null;
  function inMask(W, H) {
    const sc = TS.sc,
      R = roofs(sc),
      useW = sc.rooms !== false && sc.walls.some(w => w.kind !== 'invis');
    if (!useW && !R.length) return null;
    losFresh();
    const key = `${W}x${H}|${losSig}|${useW ? 1 : 0}|${R.map(d => `${d.id}:${JSON.stringify(d.pts || d.r || '')}`).join(';')}`;
    if (IN && IN.key === key) return IN.c ? IN : null;
    const c = mk(W, H),
      x = c.getContext('2d', { willReadFrequently: true }),
      k = TS.FK;
    let any = false;
    if (useW) {
      const wc = mk(W, H),
        g = wc.getContext('2d', { willReadFrequently: true });
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      for (const w of sc.walls) {
        if (w.kind === 'invis') continue;
        g.moveTo(w.x1 * k, w.y1 * k);
        g.lineTo(w.x2 * k, w.y2 * k);
      }
      g.stroke();
      const wd = g.getImageData(0, 0, W, H).data,
        N = W * H,
        wall = i => wd[i * 4 + 3] > 100,
        seen = new Uint8Array(N),
        q = new Int32Array(N);
      let qh = 0,
        qt = 0;
      const add = i => {
        if (!seen[i] && !wall(i)) {
          seen[i] = 1;
          q[qt++] = i;
        }
      };
      for (let i = 0; i < W; i++) (add(i), add((H - 1) * W + i));
      for (let j = 0; j < H; j++) (add(j * W), add(j * W + W - 1));
      while (qh < qt) {
        const i = q[qh++],
          cx = i % W;
        if (cx > 0) add(i - 1);
        if (cx < W - 1) add(i + 1);
        if (i >= W) add(i - W);
        if (i < N - W) add(i + W);
      }
      const im = x.createImageData(W, H),
        o = im.data;
      for (let i = 0; i < N; i++) {
        // внутри — не достигнутое с края; стена — внутри, если рядом есть внутреннее
        let v = !seen[i] && !wall(i);
        if (!v && wall(i)) {
          const cx = i % W;
          v =
            (cx > 0 && !seen[i - 1] && !wall(i - 1)) ||
            (cx < W - 1 && !seen[i + 1] && !wall(i + 1)) ||
            (i >= W && !seen[i - W] && !wall(i - W)) ||
            (i < N - W && !seen[i + W] && !wall(i + W));
        }
        if (v) {
          o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = o[i * 4 + 3] = 255;
          any = true;
        }
      }
      x.putImageData(im, 0, 0);
    }
    for (const d of R) {
      const { pts, closed } = shapePts(d);
      if (!closed || pts.length < 3) continue;
      x.fillStyle = '#fff';
      polyPath(x, pts, k);
      x.fill();
      any = true;
    }
    IN = { key, c: any ? c : null, W, H, a: null };
    return any ? IN : null;
  }
  // внутри ли точка сцены (по маске помещений)
  function isIn(px, py) {
    const W = Math.ceil(TS.sc.w * TS.FK),
      H = Math.ceil(TS.sc.h * TS.FK),
      M = inMask(W, H);
    if (!M) return false;
    if (!M.a) M.a = M.c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const i = Math.floor(px * TS.FK),
      j = Math.floor(py * TS.FK);
    return i >= 0 && j >= 0 && i < W && j < H && M.a[(j * W + i) * 4 + 3] > 127;
  }
  // темнота в помещениях: своя у сцены или как ночью; null — помещения не отличаются от улицы (не «Сцена на улице»)
  function inDark(sc = TS.sc) {
    if (!sc.outdoor) return null;
    const v = sc.inDark === '' || sc.inDark == null ? Number(sc.darkness) || 0 : Number(sc.inDark) || 0;
    return Math.max(v, T.sceneDark(sc));
  }
  // помещения действуют: сцена на улице, внутри темнее, чем снаружи, и есть что считать помещением
  function indoor(W, H) {
    const d = inDark();
    if (d == null || d <= T.sceneDark() + 0.001) return null;
    const M = inMask(W, H);
    return M ? { c: M.c, key: M.key + '|' + d, d } : null;
  }
  // свет дня в проемах: открытые двери и окна на границе помещения, открытые края потолков; сила — по разнице темноты
  let DL = { key: '', v: [] };
  function dayLights() {
    const sc = TS.sc,
      d = inDark(sc),
      out = T.sceneDark(sc);
    if (d == null || d - out < 0.05) return [];
    const W = Math.ceil(sc.w * TS.FK),
      H = Math.ceil(sc.h * TS.FK),
      M = inMask(W, H);
    if (!M) return [];
    const f = Math.min(1, (d - out) / Math.max(0.05, d)),
      key = `${M.key}|${f.toFixed(2)}|${sc.walls.map(w => (w.door && w.open ? 1 : 0)).join('')}`;
    if (DL.key === key) return DL.v;
    const C = cell(),
      pts = [],
      side = (x, y, nx, ny) => {
        const a = isIn(x + nx * C * 0.35, y + ny * C * 0.35),
          b = isIn(x - nx * C * 0.35, y - ny * C * 0.35);
        return a !== b;
      };
    for (const w of sc.walls) {
      if (!((w.door && w.open) || w.kind === 'window')) continue;
      const mx = (w.x1 + w.x2) / 2,
        my = (w.y1 + w.y2) / 2,
        L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      if (side(mx, my, -(w.y2 - w.y1) / L, (w.x2 - w.x1) / L)) pts.push([mx, my]);
    }
    // края потолков без стен: точки через клетку, где снаружи улица и путь внутрь не закрыт стеной
    for (const r of roofs(sc)) {
      const { pts: P, closed } = shapePts(r);
      if (!closed || P.length < 3) continue;
      let run = 0;
      for (let i = 0; i < P.length; i++) {
        const [ax, ay] = P[i],
          [bx, by] = P[(i + 1) % P.length],
          L = Math.hypot(bx - ax, by - ay);
        if (!L) continue;
        const nx = -(by - ay) / L,
          ny = (bx - ax) / L;
        for (let s = C / 2; s < L; s += C) {
          const x = ax + ((bx - ax) * s) / L,
            y = ay + ((by - ay) * s) / L,
            o1 = [x + nx * C * 0.35, y + ny * C * 0.35],
            o2 = [x - nx * C * 0.35, y - ny * C * 0.35];
          if (isIn(...o1) !== isIn(...o2) && lineClear(o1[0], o1[1], o2[0], o2[1], null)) {
            if (run++ % 3 === 0) pts.push([x, y]);
          } else run = 0;
        }
      }
    }
    const b = 1.5 * C * f,
      r = 5 * C * f;
    DL = {
      key,
      v: pts.map(([x, y]) => ({
        x,
        y,
        z: null,
        zt: (Terrain.on(sc) ? Terrain.at(sc, x, y) : 0) + unit() * 2,
        r,
        b,
        rr: r,
        gp: null,
        flk: 0,
        l: null,
        day: true,
      })),
    };
    return DL.v;
  }
  // ---------- освещенность в точке и видимость цели для расчета атаки ----------
  // свободна ли прямая между точками (стены, закрытые двери; окна и невидимые стены не мешают свету)
  function lineClear(x1, y1, x2, y2, z) {
    const dx = x2 - x1,
      dy = y2 - y1,
      len = Math.hypot(dx, dy);
    if (len < 1) return true;
    const h = cast(x1, y1, dx, dy, blockers(z));
    return !h || Math.hypot(h[0] - x1, h[1] - y1) >= len - 0.5;
  }
  // свет источника s доходит до точки (x, y) на высоте z (пусто — земля) над рельефом сцены
  function terLit(s, x, y, z) {
    if (!Terrain.on(TS.sc)) return true;
    return Terrain.clear(TS.sc, s.x, s.y, s.zt, x, y, z == null ? Terrain.at(TS.sc, x, y) : z);
  }
  // сцена влияет на броски: настройка сцены «Освещение влияет на броски» (по умолчанию да) и есть темнота
  const lightFxOn = (sc = TS.sc) =>
    sc.lightFx !== false &&
    (GLight.mode(sc) === 'b574' ? ambPen(sc) < 0 || (inDark(sc) || 0) > 0.0001 : T.sceneDark(sc) > 0.0001 || (inDark(sc) || 0) > 0.0001);
  // общий штраф сцены GURPS по таблице с. 574 (схема 'b574'); не задан — по темноте сцены (100% = −10)
  function ambPen(sc = TS.sc) {
    if (sc.gAmb !== '' && sc.gAmb != null && !isNaN(Number(sc.gAmb))) return Math.max(-10, Math.min(0, Math.round(Number(sc.gAmb))));
    return -Math.round(10 * (T.sceneDark(sc) || 0));
  }
  // уровень света в точке: 'bright' (яркий радиус или общий свет), 'dim' (сумрак источника), 'dark' (нет света)
  function lightLvl(x, y, z = null) {
    // в помещении у «Сцены на улице» — своя темнота, без дневного света (inDark)
    const dIn = inDark(),
      inside = dIn != null && dIn > T.sceneDark() + 0.001 && isIn(x, y),
      dark = inside ? dIn : T.sceneDark();
    if (!lightFxOn()) return { on: false, level: 'bright', dark };
    // GURPS по таблице с. 574: лучший штраф из общего освещения и видимых источников (каждый слабеет с расстоянием)
    if (GLight.mode(TS.sc) === 'b574') {
      losFresh();
      const ypc = GLight.ydPerCell(TS.sc.grid);
      let pen = inside ? Math.min(ambPen(), -Math.round(10 * dark)) : ambPen(),
        src = false;
      for (const s of lightSources()) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d > s.rr || !lineClear(s.x, s.y, x, y, z == null ? s.z : z) || !terLit(s, x, y, z)) continue;
        const p = s.gp != null ? GLight.srcPen(s.gp, (d / cell()) * ypc, s.flk) : d <= s.b ? 0 : -3;
        if (p > pen) {
          pen = p;
          src = true;
        }
      }
      pen = Math.max(-10, pen);
      return { on: true, level: pen >= 0 ? 'bright' : pen <= -10 ? 'dark' : 'dim', dark, src, pen, b574: true, inside };
    }
    if (ambient(dark)) return { on: true, level: 'bright', amb: true, dark, inside };
    losFresh();
    let v = 0,
      src = null;
    for (const s of lightSources()) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d > s.r || !lineClear(s.x, s.y, x, y, z == null ? s.z : z) || !terLit(s, x, y, z)) continue;
      const q = d <= s.b ? 2 : 1;
      if (q > v) {
        v = q;
        src = s;
      }
    }
    return { on: true, level: v === 2 ? 'bright' : v === 1 ? 'dim' : 'dark', dark, src: !!src, inside };
  }
  // видит ли атакующий t цель g: свет в точке цели и зрение атакующего (темное зрение: дальность в клетках, Infinity — без предела;
  // ночное зрение GURPS — уровни, снижающие штраф за неполную темноту)
  function lookAt(t, g) {
    const [gx, gy] = tc(g),
      [tx, ty] = tc(t),
      L = lightLvl(gx, gy, eyes(g)),
      sg = sightOf(t),
      cells = Math.hypot(gx - tx, gy - ty) / cell(),
      dv = sg.dark > 0 && cells <= sg.dark + 0.01,
      nv = (sg.auto && sg.auto.nv) || 0,
      dvAny = !!(sg.auto && sg.auto.dvAny),
      ll = !!(sg.auto && (sg.auto.ll || sg.auto.dvAny)),
      // Infravision (с. 60): теплую цель видно и в полной темноте — все токены, кроме мебели и вещей, считаются теплыми
      ir = !!(sg.auto && sg.auto.ir) && !g.prop && !g.ground,
      nb = !!(sg.auto && sg.auto.nb);
    return {
      ...L,
      dv: dv || dvAny,
      nv,
      ll,
      ir,
      nb,
      seen: !L.on || L.level !== 'dark' || dv || dvAny || ir,
      cells: Math.round(cells * 10) / 10,
      sight: sg.auto ? sg.auto.label : '',
    };
  }
  // многоугольник, освещенный источником (из кэша линии видимости): для маски света и для свечения в каждом кадре
  const lightPoly = s => los(s.x, s.y, s.z, s.r + 2);
  // ---------- настройки сцены ----------
  // разведанное: 'off' — не запоминать, 'shared' — общее для отряда (старые сцены), 'self' — у каждого токена свое
  const expMode = (sc = TS.sc) =>
    sc.fogExplore === false || sc.fogExplore === 'off' ? 'off' : sc.fogExplore === 'self' ? 'self' : 'shared';
  // общий свет: пока темнота ниже порога, в поле зрения видно все и без источников (как раньше: порог 50%)
  const ambient = (dark, sc = TS.sc) => (sc.globalLight !== false && dark < num(sc.glThr, 0.5) ? 1 : 0);
  // свет с мягким краем: яркий круг, за ним сумрак, к краю плавно гаснет
  function lightGrad(c, s, k) {
    const R = Math.max(1, s.r * k),
      fb = Math.min(1, Math.max(0, s.b / Math.max(1, s.r))),
      g = c.createRadialGradient(s.x * k, s.y * k, 0, s.x * k, s.y * k, R),
      st =
        fb > 0
          ? [
              [0, 1],
              [fb * 0.9, 1],
              [Math.min(0.97, fb + (1 - fb) * 0.25), 0.62],
            ]
          : [[0, 0.66]];
    st.push([Math.max(st[st.length - 1][0], 0.8), 0.52], [1, 0]);
    for (const [o, a] of st) g.addColorStop(o, `rgba(255,255,255,${a})`);
    return g;
  }
  // круг с краем, гаснущим от доли f радиуса до края
  function fadeGrad(c, x, y, R, f, a = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, Math.max(1, R));
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(f, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    return g;
  }
  // карта освещенности (непрозрачность — сила света): пересчет, только когда свет или стены поменялись
  let LIT = null;
  function litMap(W, H) {
    const L = lightSources(),
      key = `${W}x${H}|${losSig}|${L.map(s => `${Math.round(s.x)},${Math.round(s.y)},${s.z},${Math.round(s.r)},${Math.round(s.b)}`).join(';')}`;
    if (LIT && LIT.width === W && LIT.height === H && LIT.key === key) return LIT;
    LIT = fresh(LIT, W, H);
    const c = LIT.getContext('2d'),
      k = TS.FK,
      ter = Terrain.on(TS.sc);
    for (const s of L) {
      // рельеф: за холмом от источника тень (маска узлов, где земля видна с высоты источника)
      const m = ter ? Terrain.maskOf(TS.sc, s.x, s.y, s.zt, 0, s.r) : null,
        x = m ? scratch(6, W, H).getContext('2d') : c;
      x.save();
      polyPath(x, lightPoly(s), k);
      x.clip();
      x.fillStyle = lightGrad(x, s, k);
      x.beginPath();
      x.arc(s.x * k, s.y * k, s.r * k, 0, 7);
      x.fill();
      x.restore();
      if (m) {
        x.globalCompositeOperation = 'destination-in';
        Terrain.drawMask(x, m.g, m.c, k);
        x.globalCompositeOperation = 'source-over';
        c.drawImage(x.canvas, 0, 0);
      }
    }
    LIT.key = key;
    return LIT;
  }
  // что видит один токен: своя канва, пересчет только когда он сдвинулся или поменялись свет, стены, темнота.
  // v — видимость (непрозрачность — насколько видно), d — где он видит темным зрением (для затемнения)
  const SEER = new Map();
  function seerLayer(t, W, H, lit, amb) {
    const [x, y] = tc(t),
      z = eyes(t),
      S = sightOf(t),
      // зрение по направлению взгляда (сцена, «Зрение по направлению»): видна только дуга зрения, свой гекс и соседние — всегда
      // дуга зрения — только у токена, которого явно повернули (круг обзора без поворота зрение не сужает)
      fh = Facing.visOn(t) && Number.isFinite(Number(t.face)) ? Facing.visHalf(t) : 180,
      // помещения: общий свет улицы внутрь не заходит, если внутри темнее порога
      IM = amb > 0 ? indoor(W, H) : null,
      ambIn = IM ? ambient(IM.d) : amb,
      key = [
        W,
        H,
        Math.round(x),
        Math.round(y),
        z,
        S.dark,
        S.range,
        amb,
        lit.key,
        t.size,
        fh < 180 ? Math.round(t.face) + '/' + fh : '',
        Terrain.sig(TS.sc),
        IM ? IM.key + ambIn : '',
      ].join('|');
    let e = SEER.get(t.id);
    if (e && e.key === key) return e;
    if (!e) SEER.set(t.id, (e = {}));
    e.key = key;
    const P = los(x, y, z),
      k = TS.FK,
      X = x * k,
      Y = y * k,
      C = cell() * k;
    e.v = fresh(e.v, W, H);
    const c = e.v.getContext('2d');
    if (amb > 0) {
      c.fillStyle = `rgba(255,255,255,${amb})`;
      c.fillRect(0, 0, W, H);
      if (IM && ambIn < amb) {
        c.globalCompositeOperation = 'destination-out';
        c.drawImage(IM.c, 0, 0);
        c.globalCompositeOperation = 'source-over';
      }
    }
    if (amb < 1 || ambIn < 1) {
      c.drawImage(lit, 0, 0);
      if (S.dark === Infinity) {
        c.fillStyle = '#fff';
        c.fillRect(0, 0, W, H);
      } else if (S.dark > 0) {
        c.fillStyle = fadeGrad(c, X, Y, S.dark * C, 0.7);
        c.fillRect(0, 0, W, H);
      }
      // себя и соседние клетки видно всегда
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(X, Y, ((Number(t.size) || 1) / 2 + 0.5) * C, 0, 7);
      c.fill();
    }
    const clip = cc => {
      cc.globalCompositeOperation = 'destination-in';
      if (S.range > 0) {
        cc.fillStyle = fadeGrad(cc, X, Y, S.range * C, 0.8);
        cc.fillRect(0, 0, W, H);
      }
      polyPath(cc, P, k);
      cc.fillStyle = '#fff';
      cc.fill();
      if (fh < 180) {
        cc.beginPath();
        Facing.wedge(cc, X, Y, Math.hypot(W, H) * 2, Number(t.face), fh);
        cc.moveTo(X + ((Number(t.size) || 1) / 2 + 0.5) * C, Y);
        cc.arc(X, Y, ((Number(t.size) || 1) / 2 + 0.5) * C, 0, 7);
        cc.fill();
      }
      cc.globalCompositeOperation = 'source-over';
    };
    clip(c);
    // рельеф: что видно без холмов (e.v0 — для токенов: их видно, если видна макушка, см. seesTok),
    // и маска земли, которую не закрывают холмы
    const tm = Terrain.on(TS.sc) ? Terrain.maskOf(TS.sc, x, y, z, 0, S.range > 0 ? S.range * cell() : Infinity) : null;
    e.at = [x, y, z];
    if (tm) {
      e.v0 = fresh(e.v0, W, H);
      e.v0.getContext('2d').drawImage(e.v, 0, 0);
      e.v0A = null;
      c.globalCompositeOperation = 'destination-in';
      Terrain.drawMask(c, tm.g, tm.c, k);
      c.globalCompositeOperation = 'source-over';
    } else e.v0 = e.v0A = null;
    e.hasD = (amb < 1 || ambIn < 1) && S.dark > 0;
    if (e.hasD) {
      e.d = fresh(e.d, W, H);
      const dc = e.d.getContext('2d');
      if (S.dark === Infinity) {
        dc.fillStyle = 'rgba(255,255,255,.5)';
        dc.fillRect(0, 0, W, H);
      } else {
        dc.fillStyle = fadeGrad(dc, X, Y, S.dark * C, 0.7, 0.5);
        dc.fillRect(0, 0, W, H);
      }
      clip(dc);
      if (tm) {
        dc.globalCompositeOperation = 'destination-in';
        Terrain.drawMask(dc, tm.g, tm.c, k);
        dc.globalCompositeOperation = 'source-over';
      }
    }
    return e;
  }
  // виден ли токен при рельефе: хоть один зрячий видит его клетку без учета холмов (стены, свет, дальность — e.v0)
  // и линия от его глаз до макушки токена не уходит в землю. Без рельефа — null (решает обычная карта видимости)
  function seesTok(t) {
    if (!Terrain.on(TS.sc) || !TS.sc.fog) return null;
    const [x, y] = tc(t),
      top = eyes(t),
      px = Math.floor(x * TS.FK),
      py = Math.floor(y * TS.FK);
    for (const s of seers()) {
      const e = SEER.get(s.id);
      if (!e || !e.at) continue;
      if (s === t) return true;
      const src = e.v0 || e.v;
      if (!src || px < 0 || py < 0 || px >= src.width || py >= src.height) continue;
      if (!e.v0A || e.v0A.src !== src || e.v0A.k !== e.key)
        e.v0A = { src, k: e.key, d: src.getContext('2d').getImageData(0, 0, src.width, src.height).data };
      if (e.v0A.d[(py * src.width + px) * 4 + 3] <= 40) continue;
      if (Terrain.clear(TS.sc, e.at[0], e.at[1], e.at[2], x, y, top)) return true;
    }
    // открытое ведущим вручную видно и так
    const man = TS.sc.fogMan && T.manMask();
    if (man) {
      const d = man
        .getContext('2d')
        .getImageData(Math.min(man.width - 1, Math.max(0, px)), Math.min(man.height - 1, Math.max(0, py)), 1, 1).data;
      if (d[3] > 40) return true;
    }
    return false;
  }
  // разведанное у каждого токена свое (режим 'self'): канва токена читается из сцены (sc.expTok — сжатая запись, см. packExp);
  // у старых сцен записи нет — канва начинается с общего разведанного
  function expOf(t, W, H) {
    if (!TS.expBy || TS.expBy.sid !== TS.sc.id || TS.expBy.W !== W) TS.expBy = Object.assign(new Map(), { sid: TS.sc.id, W });
    let c = TS.expBy.get(t.id);
    if (!c || c.width !== W || c.height !== H) {
      c = mk(W, H);
      const st = TS.sc.expTok && TS.sc.expTok[t.id];
      if (st) unpackExp(st, c);
      else if (!TS.sc.expTok && TS.expC) c.getContext('2d').drawImage(TS.expC, 0, 0);
      TS.expBy.set(t.id, c);
    }
    return c;
  }
  // ---------- разведанное каждого токена на диске ----------
  // Канва токена уменьшается вдвое, каждая точка — «разведано или нет». Точки идут строками, запись — длины серий
  // (сначала закрытые, потом открытые, по очереди) числами по основанию 36 через точку: «ширина x высота : серии».
  // Сцена 30×20 клеток — обычно 1–3 КБ на токен вместо картинки PNG.
  function packExp(c) {
    const w = Math.max(1, Math.round(c.width / 2)),
      h = Math.max(1, Math.round(c.height / 2)),
      s = scratch(5, w, h),
      x = s.getContext('2d', { willReadFrequently: true });
    x.drawImage(c, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data,
      out = [];
    let cur = 0,
      run = 0;
    for (let i = 3; i < d.length; i += 4) {
      const v = d[i] > 60 ? 1 : 0;
      if (v === cur) run++;
      else {
        out.push(run.toString(36));
        cur = v;
        run = 1;
      }
    }
    out.push(run.toString(36));
    // ничего не разведано — пустая запись
    return out.length > 1 ? `${w}x${h}:${out.join('.')}` : '';
  }
  function unpackExp(str, c) {
    const m = /^(\d+)x(\d+):(.*)$/.exec(str || '');
    if (!m) return false;
    const w = Number(m[1]),
      h = Number(m[2]);
    if (!(w > 0 && h > 0) || w * h > 4e6) return false;
    const s = mk(w, h),
      x = s.getContext('2d'),
      im = x.createImageData(w, h),
      d = im.data;
    let p = 0,
      on = 0;
    for (const r of m[3].split('.')) {
      const n = parseInt(r, 36) || 0;
      if (on) for (let i = p; i < Math.min(p + n, w * h); i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = 255;
      p += n;
      on ^= 1;
    }
    x.putImageData(im, 0, 0);
    const cc = c.getContext('2d');
    cc.imageSmoothingEnabled = true;
    cc.drawImage(s, 0, 0, c.width, c.height);
    return true;
  }
  // записать разведанное токенов в сцену (перед сохранением, уходом со сцены и отправкой игрокам);
  // канва пакуется заново, только если в нее рисовали (c._n)
  function storeExp(sc = TS.sc) {
    if (!sc || expMode(sc) !== 'self' || !TS.expBy || TS.expBy.sid !== sc.id) return sc && sc.expTok;
    const o = {},
      old = sc.expTok || {};
    for (const t of sc.tokens) {
      const c = TS.expBy.get(t.id);
      if (!c) {
        if (old[t.id]) o[t.id] = old[t.id];
        continue;
      }
      if (!c._pk || c._pk.n !== (c._n || 0)) c._pk = { n: c._n || 0, s: packExp(c) };
      if (c._pk.s) o[t.id] = c._pk.s;
    }
    sc.expTok = o;
    return o;
  }
  onSceneLeave(sc => storeExp(sc));
  // цвет темноты: нейтральный или с холодным оттенком (sc.darkHue — тон 170…250, sc.darkSat — насыщенность 0…1)
  const tintOf = (sc, a) => {
    const h = Number(sc.darkHue);
    if (!sc.darkHue || !(h >= 0)) return `rgba(2,6,14,${a})`;
    const s = Math.max(0, Math.min(1, sc.darkSat ?? 0.6));
    return `hsla(${Math.max(170, Math.min(250, h))},${Math.round(s * 85)}%,${Math.round(5 + s * 7)}%,${a})`;
  };
  // затемнение сцены: темнота минус свет (и минус темное зрение персонажей)
  function darkLayer(W, H, dark, lit, dv) {
    const d = scratch(2, W, H),
      dc = d.getContext('2d'),
      IM = indoor(W, H);
    dc.fillStyle = tintOf(TS.sc, Math.min(1, dark) * 0.82);
    dc.fillRect(0, 0, W, H);
    // помещения: внутри своя темнота (без дневного света)
    if (IM) {
      dc.globalCompositeOperation = 'destination-out';
      dc.drawImage(IM.c, 0, 0);
      dc.globalCompositeOperation = 'source-over';
      const m = scratch(7, W, H),
        mc = m.getContext('2d');
      mc.fillStyle = tintOf(TS.sc, Math.min(1, IM.d) * 0.82);
      mc.fillRect(0, 0, W, H);
      mc.globalCompositeOperation = 'destination-in';
      mc.drawImage(IM.c, 0, 0);
      mc.globalCompositeOperation = 'source-over';
      dc.drawImage(m, 0, 0);
    }
    dc.globalCompositeOperation = 'destination-out';
    dc.drawImage(lit, 0, 0);
    if (dv) dc.drawImage(dv, 0, 0);
    dc.globalCompositeOperation = 'source-over';
    return d;
  }
  // темнота без тумана (зрение и туман вручную выключены): только затемнение со светом, кэш по свету и темноте
  let DK = null;
  function darkOnly() {
    if (!TS.sc) return null;
    const dark = T.sceneDark(),
      W = Math.ceil(TS.sc.w * TS.FK),
      H = Math.ceil(TS.sc.h * TS.FK),
      IM = indoor(W, H);
    if (!(dark > 0) && !IM) return null;
    losFresh();
    const lit = litMap(W, H),
      key = `${lit.key}|${dark}|${TS.sc.darkHue || ''}|${TS.sc.darkSat ?? ''}|${IM ? IM.key : ''}`;
    if (DK && DK.width === W && DK.height === H && DK.key === key) return DK;
    DK = fresh(DK, W, H);
    DK.getContext('2d').drawImage(darkLayer(W, H, dark, lit, null), 0, 0);
    DK.key = key;
    return DK;
  }
  // карта видимости в координатах канвы тумана. Зрение по стенам (sc.fog) и туман вручную (sc.fogMan) работают вместе и порознь:
  // открытое ведущим считается видимым, закрытое кистью стирается и из разведанного
  function computeVis() {
    const W = Math.ceil(TS.sc.w * TS.FK),
      H = Math.ceil(TS.sc.h * TS.FK),
      byWalls = !!TS.sc.fog,
      mode = expMode();
    if (!TS.visC || TS.visC.width !== W || TS.visC.height !== H) {
      TS.visC = mk(W, H);
      TS.fogC = mk(W, H);
    }
    if (byWalls && (!TS.expC || TS.expC.width !== W || TS.expC.height !== H)) {
      const E = (TS.expC = mk(W, H)),
        sid = TS.sc.id;
      TS.expBy = null;
      // чья канва разведанного и загружена ли: пока картинка сцены не легла в канву, записывать канву нельзя —
      // пустая канва затерла бы разведанное (table.js expOut)
      TS.expSid = sid;
      TS.expLoad = !!TS.sc.explored;
      if (TS.sc.explored) {
        const i = imgX();
        // картинка грузится не сразу: рисуем только в ту канву и ту сцену, для которых начали загрузку
        i.onload = () => {
          if (TS.expC !== E || !TS.sc || TS.sc.id !== sid) return;
          E.getContext('2d').drawImage(i, 0, 0, W, H);
          TS.expLoad = false;
          TS.expBy = null;
          TS.dirtyVis = true;
          draw();
        };
        i.onerror = () => {
          if (TS.expC === E) TS.expLoad = false;
        };
        i.src = TS.sc.explored;
      }
    }
    losFresh();
    const dark = T.sceneDark(),
      amb = ambient(dark),
      lit = litMap(W, H),
      v = TS.visC.getContext('2d'),
      dvU = scratch(1, W, H),
      dvc = dvU.getContext('2d'),
      S = byWalls ? seers() : [],
      L = S.map(t => seerLayer(t, W, H, lit, amb));
    v.clearRect(0, 0, W, H);
    let anyDv = false;
    for (const e of L) {
      v.drawImage(e.v, 0, 0);
      if (e.hasD) {
        dvc.drawImage(e.d, 0, 0);
        anyDv = true;
      }
    }
    if (SEER.size > S.length * 2 + 8) for (const id of SEER.keys()) if (!S.some(t => t.id === id)) SEER.delete(id);
    const man = TS.sc.fogMan && T.manMask();
    if (man) v.drawImage(man, 0, 0);
    // разведанное копится, только когда видимое поменялось: иначе полупрозрачный край от повторных пересчетов
    // постепенно стал бы «разведанным» целиком
    const mem = byWalls && mode !== 'off',
      ek = `${L.map(e => e.key).join('#')}|${man ? TS.manVer || 0 : '-'}`;
    if (mem && TS.expC._k !== ek) {
      // свои канвы токенов заводятся до записи в общее: иначе новый токен «вспомнил» бы то, что видят сейчас другие
      if (mode === 'self') for (const t of S) expOf(t, W, H);
      TS.expC.getContext('2d').drawImage(TS.visC, 0, 0);
      if (mode === 'self')
        S.forEach((t, i) => {
          const ec = expOf(t, W, H),
            x = ec.getContext('2d');
          x.drawImage(L[i].v, 0, 0);
          if (man) x.drawImage(man, 0, 0);
          ec._n = (ec._n || 0) + 1;
        });
      TS.expC._k = ek;
    }
    // туман: неразведанное — своим цветом, разведанное — притушенной памятью, видимое прозрачное
    const sc = TS.sc,
      f = TS.fogC.getContext('2d');
    f.globalCompositeOperation = 'source-over';
    f.globalAlpha = 1;
    f.clearRect(0, 0, W, H);
    f.fillStyle = sc.fogColor || '#05080a';
    f.fillRect(0, 0, W, H);
    // картинка поверх цвета на неразведанном (старинная карта, облака): вписывается с обрезкой краев
    const fi = sc.fogImg && T.img(sc.fogImg);
    if (fi) {
      const k = Math.max(W / fi.width, H / fi.height);
      f.drawImage(fi, (W - fi.width * k) / 2, (H - fi.height * k) / 2, fi.width * k, fi.height * k);
    }
    if (mem) {
      let M = TS.expC;
      if (mode === 'self') {
        M = scratch(3, W, H);
        const mc = M.getContext('2d');
        for (const t of S) mc.drawImage(expOf(t, W, H), 0, 0);
      }
      f.globalCompositeOperation = 'destination-out';
      f.drawImage(M, 0, 0);
      const ex = scratch(4, W, H),
        xc = ex.getContext('2d');
      xc.fillStyle = sc.expColor || sc.fogColor || '#05080a';
      xc.globalAlpha = 0.55;
      xc.fillRect(0, 0, W, H);
      xc.globalAlpha = 1;
      xc.globalCompositeOperation = 'destination-in';
      xc.drawImage(M, 0, 0);
      f.globalCompositeOperation = 'source-over';
      f.drawImage(ex, 0, 0);
    }
    f.globalCompositeOperation = 'destination-out';
    f.drawImage(TS.visC, 0, 0);
    f.globalCompositeOperation = 'source-over';
    // темнота сцены поверх, свет и темное зрение ее снимают
    // (только на видимом: память и так притушена, ночью она не должна пропадать совсем)
    if (dark > 0 || indoor(W, H)) {
      const dl = darkLayer(W, H, dark, lit, anyDv ? dvU : null),
        dc = dl.getContext('2d');
      dc.globalCompositeOperation = 'destination-in';
      dc.drawImage(TS.visC, 0, 0);
      dc.globalCompositeOperation = 'source-over';
      f.drawImage(dl, 0, 0);
    }
    // цветовое зрение: что токен видит только благодаря темному зрению — серым, ночное и сумеречное — приглушенно и холодно
    buildMono(W, H, dark, amb, lit, S, L);
    // прозрачность видимого читается лениво, при первой проверке токена (seesToken): ведущему она почти не нужна
    TS.visA = null;
    // счетчик пересчетов: по нему проверки видят, что анимация света зрение не пересчитывает
    TS.visN = (TS.visN || 0) + 1;
    TS.dirtyVis = false;
  }
  // маска «серого» (TS.monoC, белая с прозрачностью) и холодного оттенка (TS.coolC): рисуются у стола после тумана
  // ведущий видит от лица выбранного токена-зрячего, иначе по всем; только при слабом свете (не при общем свете и не при ярком)
  function buildMono(W, H, dark, amb, lit, S, L) {
    const sc = TS.sc;
    if (sc.colorVis === false || !(dark > 0) || amb >= 1) {
      TS.monoC = TS.coolC = null;
      return;
    }
    const sel = !TS.player && S.includes(TS.sel) ? TS.sel : null,
      use = L.map((e, i) => ({ e, t: S[i], A: sightOf(S[i]).auto || {} })).filter(x => !sel || x.t === sel);
    let dvAny = false,
      nvAny = false;
    const M = fresh(TS.monoC, W, H),
      mc = M.getContext('2d'),
      C = fresh(TS.coolC, W, H),
      cc = C.getContext('2d');
    for (const { e, A } of use) {
      if (e.hasD && !A.dvColor) {
        mc.drawImage(e.d, 0, 0);
        dvAny = true;
      } else if (A.nv || A.ll) {
        // ночное и сумеречное зрение: видимое, но не залитое светом — приглушенно
        mc.globalAlpha = 0.45;
        mc.drawImage(e.v, 0, 0);
        mc.globalAlpha = 1;
        cc.drawImage(e.v, 0, 0);
        nvAny = true;
      }
    }
    if (!dvAny && !nvAny) {
      TS.monoC = TS.coolC = null;
      return;
    }
    for (const x of [mc, cc]) {
      x.globalCompositeOperation = 'destination-out';
      x.drawImage(lit, 0, 0);
      x.globalCompositeOperation = 'source-over';
    }
    if (dvAny) {
      // сероватость темного зрения плотнее: поверх себя
      const tmp = scratch(3, W, H);
      tmp.getContext('2d').drawImage(M, 0, 0);
      mc.drawImage(tmp, 0, 0);
    }
    cc.globalCompositeOperation = 'source-in';
    cc.fillStyle = 'rgba(70,120,190,0.22)';
    cc.fillRect(0, 0, W, H);
    cc.globalCompositeOperation = 'source-over';
    TS.monoC = M;
    TS.coolC = nvAny ? C : null;
  }
  // канва под размер: создать или очистить
  const fresh = (c, w, h) => {
    if (!c || c.width !== w || c.height !== h) return mk(w, h);
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, w, h);
    return c;
  };
  // служебные канвы для computeVis: создаются один раз и очищаются, а не создаются заново в каждом кадре перетаскивания
  const SCR = [];
  const scratch = (k, w, h) => {
    let c = SCR[k];
    if (!c || c.width !== w || c.height !== h) return (SCR[k] = mk(w, h));
    const x = c.getContext('2d');
    if (x.reset) x.reset();
    else {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
      x.clearRect(0, 0, w, h);
    }
    return c;
  };
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    return c;
  };

  VIS = { T, tokVision, tokLight, sightOf, isBlind, autoSight, expMode, ambPen, ambient, darkOnly, storeExp, packExp, unpackExp };
  return {
    shapePts,
    outlineSegs,
    simplify,
    blockers,
    moveBlockers,
    eyes,
    feet,
    ground,
    seesTok,
    isIn,
    // маска помещений (замкнутые стены и потолки) в масштабе канвы тумана или null
    indoorMask: () => {
      const M = TS.sc && inMask(Math.ceil(TS.sc.w * TS.FK), Math.ceil(TS.sc.h * TS.FK));
      return M ? M.c : null;
    },
    tokH,
    span,
    cast,
    cell,
    tc,
    tokVision,
    tokLight,
    computeVis,
    inShape,
    lightSources,
    lightLvl,
    ambPen,
    lookAt,
    lightFxOn,
    lightPoly,
    losFresh,
    mk,
    sightOf,
    darkOnly,
    storeExp,
  };
}
// ---------- настройки зрения, света и тумана для панелей стола ----------
// Разметку и обработку полей отдает TableVision (G$.TableVision): панели сцены и токена только вставляют ее и
// передают события. Поля сцены — data-tvis="…", поля токена — data-tvt="…".
let VIS = null;
// цвета тумана и света — только холодные
const FOG_COLORS = [
  ['#05080a', 'почти черный'],
  ['#060d1a', 'темно-синий'],
  ['#04141a', 'темно-бирюзовый'],
  ['#0b1422', 'сине-серый'],
  ['#0e2233', 'сумеречно-синий'],
];
const LIGHT_COLORS = [
  ['', 'без свечения'],
  ['#cfe8ff', 'холодный белый'],
  ['#5fb4ff', 'лазурный'],
  ['#3fd6c6', 'бирюзовый'],
  ['#4a7dff', 'синий'],
];
// оттенок темноты: только холодные тона (число — тон цвета)
const DARK_TINTS = [
  ['', 'нейтральная'],
  ['215', 'синяя ночь'],
  ['198', 'лазурные сумерки'],
  ['180', 'бирюзовая глубина'],
  ['235', 'глубокий синий'],
];
// виды стен: что закрывают
const WALL_KINDS = [
  ['', 'Стена', 'закрывает обзор и проход'],
  ['window', 'Окно', 'проход закрыт, обзор и свет открыты'],
  ['invis', 'Невидимая стена', 'закрывает только проход'],
  ['door', 'Дверь', 'закрытая закрывает обзор и проход; двойной щелчок открывает'],
  ['secret', 'Тайная дверь', 'для игроков — стена, пока ведущий не откроет или не покажет ее'],
];
const wallKind = w => (w.door ? (w.secret ? 'secret' : 'door') : w.kind === 'window' || w.kind === 'invis' ? w.kind : '');
// поля стены по виду (для новой стены и для смены вида готовой)
const wallProps = k => (k === 'door' ? { door: true } : k === 'secret' ? { door: true, secret: true } : k ? { kind: k } : {});
function setWallKind(w, k) {
  const was = w.open && w.door;
  delete w.kind;
  delete w.door;
  delete w.secret;
  delete w.open;
  Object.assign(w, wallProps(k));
  if (was && w.door && !w.secret) w.open = true;
  if (TS.sc && (TS.sc.walls || []).includes(w)) TS.dirtyVis = true;
  return w;
}
const opt = (L, cur) => L.map(([k, n]) => `<option value="${k}"${(cur || '') === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
const pct = v => `${Math.round((Number(v) || 0) * 100)}%`;
const numOr = v => (v === '' || v == null ? '' : Number(v));
// плавно довести темноту до цели (кнопки «День» и «Ночь»)
let anim = 0;
function fadeDark(sc, to, ms = 700) {
  const T = VIS && VIS.T,
    from = Number(sc.darkness) || 0,
    t0 = performance.now(),
    id = ++anim;
  return new Promise(res => {
    const step = now => {
      if (id !== anim) return res(false);
      const k = Math.min(1, (now - t0) / ms);
      sc.darkness = Math.round((from + (to - from) * k) * 100) / 100;
      if (sc === TS.sc) TS.dirtyVis = true;
      if (T) T.draw();
      if (k < 1) requestAnimationFrame(step);
      else {
        sc.darkness = to;
        if (T) {
          T.save();
          T.panel();
        }
        res(true);
      }
    };
    requestAnimationFrame(step);
  });
}
const TableVision = {
  FOG_COLORS,
  LIGHT_COLORS,
  DARK_TINTS,
  WALL_KINDS,
  wallKind,
  wallProps,
  setWallKind,
  // разведанное токенов: записать в сцену (sc.expTok), сжать и развернуть одну канву
  storeExplored: sc => (VIS ? VIS.storeExp(sc || TS.sc) : null),
  packExp: c => (VIS ? VIS.packExp(c) : ''),
  unpackExp: (s, c) => (VIS ? VIS.unpackExp(s, c) : false),
  // день и ночь: темнота плавно уходит в 0 или 1 (сохранение и перерисовка — сами)
  day: sc => fadeDark(sc || TS.sc, 0),
  night: sc => fadeDark(sc || TS.sc, 1),
  // забыть разведанное сцены (у всех токенов). Ctrl+Z возвращает: прежнее разведанное запоминается под номером сброса
  // (sc.expReset — в истории стола, сами картинки — в TS.expUndo, их в историю не кладем: они большие), table.js histGo
  resetExplored(sc = TS.sc) {
    if (sc === TS.sc && VIS && VIS.storeExp) VIS.storeExp(sc);
    const n = (Number(sc.expReset) || 0) + 1;
    (TS.expUndo = TS.expUndo || new Map()).set(sc.id + ':' + n, {
      explored: sc === TS.sc && TS.expC && !TS.expLoad && TS.expSid === sc.id ? TS.expC.toDataURL('image/png') : sc.explored || null,
      expTok: sc.expTok ? JSON.parse(JSON.stringify(sc.expTok)) : null,
    });
    sc.expReset = n;
    sc.explored = null;
    // у каждого токена память тоже чистая (пустая запись: новые канвы не берут общее разведанное)
    if (sc.expTok) sc.expTok = {};
    if (sc === TS.sc) {
      TS.expC = null;
      TS.expBy = null;
      TS.dirtyVis = true;
    }
    if (VIS) {
      VIS.T.save();
      VIS.T.draw();
    }
  },
  // закрыть все двери сцены
  closeDoors(sc = TS.sc) {
    let n = 0;
    for (const w of sc.walls || [])
      if (w.door && w.open) {
        w.open = false;
        n++;
      }
    if (sc === TS.sc) TS.dirtyVis = true;
    if (VIS) {
      VIS.T.save();
      VIS.T.draw();
    }
    return n;
  },
  expMode: sc => (VIS ? VIS.expMode(sc || TS.sc) : 'shared'),
  // общий штраф сцены GURPS (схема с. 574)
  ambPen: sc => (VIS ? VIS.ambPen(sc || TS.sc) : 0),
  sightOf: t => (VIS ? VIS.sightOf(t) : null),
  isBlind: t => !!(VIS && VIS.isBlind(t)),
  // затемнение сцены без тумана (для отрисовки, когда зрение и туман выключены)
  darkOnly: () => (VIS ? VIS.darkOnly() : null),
  // раздел настроек сцены: зрение, туман, темнота, свет по умолчанию.
  // part: 'vis' — только «Зрение и туман», 'light' — только «Свет и темнота», пусто — оба блока подряд
  settingsHtml(sc = TS.sc, part = '') {
    const D = sc.defLight || {},
      mode = TableVision.expMode(sc),
      u = esc(sc.grid.unitName || '');
    const vis = HTM`<h4>Зрение и туман</h4>\
      <label class="chk" title="Игроки видят только то, что видят их токены: стены и закрытые двери закрывают обзор"><input type="checkbox" data-tvis="fog"${sc.fog ? ' checked' : ''}><span>Зрение токенов</span></label>\
      <label class="f" title="Как туман ведет себя там, где токены уже побывали">Туман войны<select data-tvis="fogExplore">${opt(
        [
          ['shared', 'разведанное остается открытым (общее для отряда)'],
          ['self', 'разведанное остается открытым (у каждого токена свое)'],
          ['off', 'видно только то, что видят сейчас'],
        ],
        mode
      )}</select></label>\
      <label class="chk" title="Ведущий сам открывает и закрывает области инструментом «Туман вручную» (F)"><input type="checkbox" data-tvis="fogMan"${sc.fogMan ? ' checked' : ''}><span>Туман вручную</span></label>\
      <div class="grid2 small"><label class="f">Неразведанное<select data-tvis="fogColor">${opt(FOG_COLORS, sc.fogColor || '#05080a')}</select></label>\
      <label class="f">Разведанное<select data-tvis="expColor">${opt(FOG_COLORS, sc.expColor || sc.fogColor || '#05080a')}</select></label></div>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tvis="fogImg" title="Картинка поверх цвета там, где еще не были: старая карта, облака, узор">Картинка неразведанного…</button>${
        sc.fogImg ? '<button type="button" class="btn ghost sm" data-tvis="fogImgX">Без картинки</button>' : ''
      }</div>\
      <label class="chk" title="Игроки видят значки дверей. Тайные двери не отмечаются, пока их не откроют"><input type="checkbox" data-tvis="doorMarks"${sc.doorMarks !== false ? ' checked' : ''}><span>Двери видны игрокам значками</span></label>\
      <label class="chk" title="Ведущий видит стол так же, как окно игроков"><input type="checkbox" data-tvis="preview"${TS.preview ? ' checked' : ''}><span>Как видят игроки</span></label>\
      ${TerrainTable.settingsHtml(sc)}\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tvis="reset">Сбросить разведанное</button><button type="button" class="btn ghost sm" data-tvis="doors">Закрыть все двери</button></div>\
      <p class="small muted">Разведанное «у каждого токена свое» сохраняется вместе со сценой.</p>`;
    const light = HTM`<h4>Темнота и свет</h4>\
      <label class="f">${sc.outdoor ? 'Темнота ночью' : 'Темнота сцены'} <output data-tvo="darkness">${pct(sc.darkness)}</output><input type="range" min="0" max="1" step="0.05" data-tvis="darkness" value="${Number(sc.darkness) || 0}"></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tvis="day" title="Плавно убрать темноту">День</button><button type="button" class="btn ghost sm" data-tvis="night" title="Плавно сделать полную темноту">Ночь</button></div>\
      <div class="grid2 small"><label class="f" title="Цвет темноты: только холодные тона">Оттенок темноты<select data-tvis="darkHue">${opt(DARK_TINTS, String(sc.darkHue || ''))}${
        sc.darkHue && !DARK_TINTS.some(x => x[0] === String(sc.darkHue))
          ? `<option value="${esc(String(sc.darkHue))}" selected>свой тон</option>`
          : ''
      }</select></label>\
      <label class="f" title="Тон цвета темноты: от бирюзового до синего">Тон <output data-tvo="darkHueN">${sc.darkHue ? esc(String(sc.darkHue)) + '°' : '—'}</output><input type="range" min="170" max="250" step="1" data-tvis="darkHueN" value="${Number(sc.darkHue) || 215}"${sc.darkHue ? '' : ' disabled'}></label>\
      <label class="f tb-span" title="Насколько оттенок заметен">Насыщенность оттенка <output data-tvo="darkSat">${pct(sc.darkSat ?? 0.6)}</output><input type="range" min="0" max="1" step="0.05" data-tvis="darkSat" value="${sc.darkSat ?? 0.6}"${sc.darkHue ? '' : ' disabled'}></label></div>\
      <label class="chk" title="Куда с края сцены нельзя пройти, не пересекая стену, окно или дверь, — помещение: дневной и лунный свет «Сцены на улице» и погода туда не заходят, свет дня — только через открытые двери и окна. Пещеру с открытым входом закрой рисунком с флажком «Потолок»"><input type="checkbox" data-tvis="rooms"${sc.rooms !== false ? ' checked' : ''}><span>Замкнутые стены — помещения</span></label>${
        sc.outdoor
          ? HTM`<label class="f" title="Внутри помещений и под потолками у сцены на улице; свет дня внутрь не заходит">Темнота в помещениях<select data-tvis="inDark">${opt(
              [
                ['', 'как ночью на улице'],
                ['0.5', 'сумрак'],
                ['0.85', 'темно'],
                ['1', 'полная тьма'],
              ],
              sc.inDark == null ? '' : String(sc.inDark)
            )}</select></label>`
          : ''
      }\
      <label class="chk" title="Пока темнота ниже порога, в поле зрения видно все и без источников света"><input type="checkbox" data-tvis="globalLight"${sc.globalLight !== false ? ' checked' : ''}><span>Общий свет</span></label>\
      <label class="chk" title="Темнота и свет сцены меняют броски атаки: штраф GURPS за темноту, помеха D&D, скрытая цель PF2e. Без темноты на сцене ничего не меняется"><input type="checkbox" data-tvis="lightFx"${sc.lightFx !== false ? ' checked' : ''}><span>Освещение влияет на броски атаки</span></label>
      <label class="chk" title="У токенов с темным зрением область, которую видно только благодаря ему, показывается серой; у ночного и сумеречного зрения — приглушенно, с холодным оттенком. При ярком свете фильтра нет"><input type="checkbox" data-tvis="colorVis"${sc.colorVis !== false ? ' checked' : ''}><span>Цветовое зрение (серая картинка в темноте у темного зрения)</span></label>
      ${
        GLight.mode(sc) === 'b574'
          ? HTM`<label class="f" title="Общий штраф сцены по примерам с. 574; при сильной облачности ночью — еще −1. Затемнение на экране следует за ним">Освещение сцены (GURPS)<select data-tvis="gAmb">${opt(
              GLight.AMB.map(([v, n]) => [String(v), n]),
              String(TableVision.ambPen(sc))
            )}</select></label>`
          : ''
      }\
      <label class="f">Общий свет, пока темнота ниже <output data-tvo="glThr">${pct(sc.glThr ?? 0.5)}</output><input type="range" min="0" max="1" step="0.05" data-tvis="glThr" value="${sc.glThr ?? 0.5}"${sc.globalLight === false ? ' disabled' : ''}></label>\
      <div class="grid2 small"><label class="f" title="Свет у токенов, у которых своего нет">Свет по умолчанию: ярко, клеток<input type="number" min="0" step="0.5" data-tvis="dlBright" value="${numOr(D.bright)}" placeholder="0"></label>\
      <label class="f">Сумрак, клеток<input type="number" min="0" step="0.5" data-tvis="dlDim" value="${numOr(D.dim)}" placeholder="0"></label>\
      <label class="f">У кого<select data-tvis="dlWho">${opt(
        [
          ['', 'персонажи'],
          ['all', 'все токены'],
        ],
        D.who
      )}</select></label>\
      <label class="f" title="Дальше токены не видят, даже при свете. Пусто — без предела">Дальность зрения, клеток<input type="number" min="0" step="1" data-tvis="defSight" value="${numOr(sc.defSight)}" placeholder="без предела"></label></div>\
      <p class="small muted">Клетка — ${esc(String(sc.grid.unit))} ${u}. Свет: яркий круг, за ним сумрак. Темное зрение берется из листа.</p>`;
    return `<div class="tv-set">${part === 'vis' ? vis : part === 'light' ? light : vis + light}</div>`;
  },
  // поле или кнопка из settingsHtml; true — обработано (сцена изменена, вызывающий сохраняет и перерисовывает)
  onSettings(t, sc = TS.sc) {
    const k = t && t.dataset && t.dataset.tvis;
    if (!k) return false;
    // рельеф сцены (terrain-table.js): включение, из карты, выровнять — сохраняет и перерисовывает сам
    if (k === 'ter' || k === 'terMap' || k === 'terFlat') return TerrainTable.onSettings(t, sc, VIS && VIS.T);
    const n = () => (t.value === '' ? null : Math.max(0, Number(t.value) || 0)),
      out = v => {
        const o = t.closest('label') && t.closest('label').querySelector('output');
        if (o) o.textContent = pct(v);
      };
    if (t.tagName === 'BUTTON') {
      if (k === 'day') TableVision.day(sc);
      else if (k === 'night') TableVision.night(sc);
      else if (k === 'reset') {
        TableVision.resetExplored(sc);
        toast('Туман сброшен. Ctrl+Z — вернуть');
      } else if (k === 'doors') TableVision.closeDoors(sc);
      else if (k === 'fogImg' || k === 'fogImgX') {
        const set = src => {
          if (src) sc.fogImg = src;
          else delete sc.fogImg;
          if (sc === TS.sc) TS.dirtyVis = true;
          if (VIS) {
            VIS.T.save();
            VIS.T.panel();
            VIS.T.draw();
          }
        };
        if (k === 'fogImgX') set('');
        else api.imgPick().then(src => src && set(src));
      }
      return true;
    }
    if (k === 'fog' || k === 'fogMan' || k === 'globalLight' || k === 'doorMarks' || k === 'lightFx' || k === 'colorVis') sc[k] = t.checked;
    else if (k === 'rooms') {
      if (t.checked) delete sc.rooms;
      else sc.rooms = false;
    } else if (k === 'inDark') {
      if (t.value === '') delete sc.inDark;
      else sc.inDark = Number(t.value);
    } else if (k === 'gLight') {
      if (t.value === 'b574') {
        sc.gLight = 'b574';
        // начальный штраф сцены — по текущей темноте (100% = −10)
        if (sc.gAmb == null) sc.gAmb = -Math.round(10 * (Number(sc.darkness) || 0));
      } else delete sc.gLight;
    } else if (k === 'gAmb') {
      // затемнение на экране следует за штрафом: −10 — полная темнота
      anim++;
      sc.gAmb = Math.max(-10, Math.min(0, Number(t.value) || 0));
      sc.darkness = -sc.gAmb / 10;
    } else if (k === 'darkHue' || k === 'darkHueN') {
      if (t.value) sc.darkHue = Number(t.value);
      else delete sc.darkHue;
      if (k === 'darkHueN') {
        const o = t.closest('label') && t.closest('label').querySelector('output');
        if (o) o.textContent = t.value + '°';
      }
    } else if (k === 'darkSat') {
      sc.darkSat = Math.max(0, Math.min(1, Number(t.value) || 0));
      out(sc.darkSat);
    } else if (k === 'fogExplore') sc.fogExplore = t.value;
    else if (k === 'fogColor' || k === 'expColor') sc[k] = t.value;
    else if (k === 'darkness' || k === 'glThr') {
      anim++;
      sc[k] = Math.max(0, Math.min(1, Number(t.value) || 0));
      out(sc[k]);
    } else if (k === 'dlBright' || k === 'dlDim' || k === 'dlWho') {
      sc.defLight = sc.defLight || {};
      if (k === 'dlWho') sc.defLight.who = t.value;
      else sc.defLight[k === 'dlBright' ? 'bright' : 'dim'] = n() || 0;
    } else if (k === 'defSight') {
      if (n()) sc.defSight = n();
      else delete sc.defSight;
    } else if (k === 'preview') {
      TS.preview = t.checked;
      const b = document.getElementById('tbPrev');
      if (b) b.checked = t.checked;
      if (b) b.parentElement.classList.toggle('f-on', t.checked); // флажок без события change (ui-flags.js)
    } else return false;
    if (sc === TS.sc) TS.dirtyVis = true;
    return true;
  },
  // поля зрения и света у токена; part: 'vis' — только зрение, 'light' — только свет (окно «Настройки токена»), без part — все
  tokenVisionHtml(tok, part = '') {
    if (!VIS) return '';
    const V = VIS.tokVision(tok),
      L = VIS.tokLight(tok),
      ch = tok.charId && TS.chars[tok.charId],
      S = VIS.sightOf(tok),
      A = S && S.auto,
      ds = Number(TS.sc && TS.sc.defSight) || 0;
    const sight = HTM`\
      <label class="f" title="Дальше токен не видит, даже при свете">Видит, кл.<input type="number" min="0" step="1" data-tvt="range" value="${V.range || ''}" placeholder="${ds ? ds : 'без предела'}"></label>\
      <label class="f" title="Видит без света на это расстояние, с мягким краем">Темное зрение, кл.<input type="number" min="0" step="0.5" data-tvt="dark" value="${V.dark || ''}" placeholder="${A && A.cells ? (A.cells === Infinity ? 'без предела' : A.cells) : 0}"></label>`,
      light = HTM`\
        <label class="f">Свет ярко, кл.<input type="number" min="0" step="0.5" data-tvt="lBright" value="${L.bright || ''}" placeholder="0"></label>\
        <label class="f">Свет сумрак, кл.<input type="number" min="0" step="0.5" data-tvt="lDim" value="${L.dim || ''}" placeholder="0"></label>\
        <label class="f tb-span">Свечение света<select data-tvt="lColor">${opt(LIGHT_COLORS, L.color)}</select></label>${
          GLight.mode(TS.sc) === 'b574'
            ? HTM`<label class="f" title="Штраф на 1 ярде по таблице Basic Set, с. 574; дальше он растет с расстоянием. Задан — радиусы света считаются из него">Свет GURPS<select data-tvt="lgp">${opt(
                [['', 'нет'], ...GLight.SRC],
                L.gp == null ? '' : String(L.gp)
              )}</select></label>\
              <label class="f" title="Мерцающий свет и тени: еще −1…−3 (с. 574)">Мерцание<select data-tvt="lflk">${opt(
                [
                  ['', 'нет'],
                  ['1', '−1'],
                  ['2', '−2'],
                  ['3', '−3'],
                ],
                L.flk ? String(L.flk) : ''
              )}</select></label>`
            : ''
        }`,
      own = HTM`${
        ch
          ? HTM`<label class="chk" title="Темное зрение из данных персонажа, если оно там есть"><input type="checkbox" data-tvt="auto"${V.auto ? ' checked' : ''}><span>Темное зрение из листа</span></label>`
          : ''
      }${A ? HTM`<p class="small muted" data-tvauto="1">${esc(A.label)}</p>` : ''}`;
    if (part === 'vis') return `<div class="tv-tok"><div class="grid2 small">${sight}</div>${own}</div>`;
    if (part === 'light') return `<div class="tv-tok"><div class="grid2 small">${light}</div></div>`;
    return `<div class="tv-tok"><h4>Зрение и свет</h4><div class="grid2 small">${sight}${light}</div>${own}</div>`;
  },
  // поле из tokenVisionHtml; true — обработано
  onTokenVision(t, tok) {
    const k = t && t.dataset && t.dataset.tvt;
    if (!k || !tok) return false;
    const n = t.value === '' ? null : Math.max(0, Number(t.value) || 0);
    tok.vision = tok.vision || {};
    tok.light = tok.light || {};
    if (k === 'range' || k === 'dark') {
      if (n == null) delete tok.vision[k];
      else tok.vision[k] = n;
    } else if (k === 'auto') tok.vision.auto = t.checked;
    else if (k === 'lBright' || k === 'lDim') {
      const f = k === 'lBright' ? 'bright' : 'dim';
      if (n == null) delete tok.light[f];
      else tok.light[f] = n;
    } else if (k === 'lColor') tok.light.color = t.value;
    else if (k === 'lgp' || k === 'lflk') {
      const f = k === 'lgp' ? 'gp' : 'flk';
      if (t.value === '') delete tok.light[f];
      else tok.light[f] = Number(t.value);
    } else return false;
    TS.dirtyVis = true;
    return true;
  },
};
reg({ TableVision: () => TableVision });
export { makeVision, TableVision };
