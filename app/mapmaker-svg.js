import { areaD, hdOf, pathD, polyD, ptsOf, smoothD } from './mapmaker-geom.js';
import { rnd, wobble } from './mapmaker-gen.js';
import { esc } from './util.js';
import { compassSVG, scaleBarSVG } from './mapmaker-scale.js';
import { AREAS, LABELS, LINES } from './mapmaker-data.js';
// Картограф: отрисовка карты в SVG — материалы, высоты, узоры и россыпь, значки и текстуры, сетка, предметы, подземелье, номера комнат
// VTT Workshop © Sardor Isakhodjaev. Вынесено из mapmaker.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeMSvg(X) {
  // материал или высота на клетках: map ключ клетки → значение; v = null стирает
  function paintMap(L, field, x1, y1, x2, y2, v, round) {
    const Mp = (L[field] = L[field] || {});
    for (const k of X.cellsIn(x1, y1, x2, y2, round)) {
      if (v === null || v === undefined || v === 0) delete Mp[k];
      else Mp[k] = v;
    }
  }
  // клетки по значению: { значение: [ключи] }
  function groups(Mp) {
    const g = {};
    for (const [k, v] of Object.entries(Mp || {})) (g[v] = g[v] || []).push(k);
    return g;
  }
  // полы: каждый материал — слитный контур с заливкой и узором
  function matSVG(L, m) {
    const G = groups(L.mat);
    return Object.entries(G)
      .map(([val, cells]) => {
        // значение клетки: «материал» или «материал|#цвет» (свой оттенок)
        const [mid, tint] = String(val).split('|'),
          A = X.matOf(mid);
        if (!A) return '';
        const d = X.loops(cells, X.step(m))
          .map(P => polyD(P, true))
          .join(' ');
        // узор пола в масштабе карты («Узоры ×»), как у областей
        const pk = Math.round((Number(m.patK) || 1) * 100) / 100,
          pid = `mm-pk-${A.pat}-${String(pk).replace('.', '_')}`,
          pat = !A.pat
            ? ''
            : pk !== 1
              ? `<defs><pattern id="${pid}" href="#mm-p-${A.pat}" patternTransform="scale(${pk})"/></defs><path d="${d}" fill="url(#${pid})"/>`
              : `<path d="${d}" fill="url(#mm-p-${A.pat})"/>`;
        return `<path d="${d}" fill="${tint || A.fill}"/>${pat}<path d="${d}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.2"/>`;
      })
      .join('');
  }
  // высоты: уровни снизу вверх; у каждого — тень вниз-вправо, светлее заливка, кромка обрыва и отметка уровня
  function elevSVG(L, m) {
    const G = groups(L.elev),
      s = X.step(m);
    let out = '';
    // ниже земли: уровень −N включает клетки с высотой ≤ −N, тень у верхнего и левого края внутрь (яма)
    for (const lv of X.ELEV_DN) {
      const cells = Object.entries(G)
        .filter(([v]) => Number(v) <= -lv)
        .flatMap(([, c]) => c);
      if (!cells.length) continue;
      const P = X.loops(cells, s),
        d = P.map(p => polyD(p, true)).join(' '),
        sh = 3 + lv * 2,
        id = `mm-pit-${L.id}-${lv}`;
      out += `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="#04080c" fill-opacity="${0.08 + lv * 0.05}"/><path d="${d}" clip-path="url(#${id})" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="${sh * 2}" transform="translate(${sh / 2} ${sh / 2})"/><path d="${d}" fill="none" stroke="#0e1a20" stroke-opacity=".7" stroke-width="${1.5 + lv * 0.6}" stroke-linejoin="round"/>`;
      for (const p of P) {
        const x = Math.min(...p.map(q => q[0])),
          y = Math.min(...p.map(q => q[1]));
        out += `<text x="${x + 6}" y="${y + 14}" font-family="Roboto, 'Segoe UI', sans-serif" font-size="12" font-weight="700" fill="#eef6f9" stroke="#0e1a20" stroke-width="3" paint-order="stroke">−${lv}</text>`;
      }
    }
    for (const lv of X.ELEV) {
      // уровень N включает все клетки с высотой ≥ N: плато лежат друг на друге
      const cells = Object.entries(G)
        .filter(([v]) => Number(v) >= lv)
        .flatMap(([, c]) => c);
      if (!cells.length) continue;
      const P = X.loops(cells, s),
        d = P.map(p => polyD(p, true)).join(' '),
        sh = 3 + lv * 2;
      out += `<path d="${d}" transform="translate(${sh} ${sh})" fill="#000" fill-opacity=".28"/><path d="${d}" fill="#dff1f6" fill-opacity="${0.05 + lv * 0.035}" stroke="#0e1a20" stroke-opacity=".7" stroke-width="${1.5 + lv * 0.6}" stroke-linejoin="round"/>`;
      // отметка уровня — в верхнем левом углу каждого плато
      for (const p of P) {
        const x = Math.min(...p.map(q => q[0])),
          y = Math.min(...p.map(q => q[1]));
        out += `<text x="${x + 6}" y="${y + 14}" font-family="Roboto, 'Segoe UI', sans-serif" font-size="12" font-weight="700" fill="#eef6f9" stroke="#0e1a20" stroke-width="3" paint-order="stroke">+${lv}</text>`;
      }
    }
    return out;
  }
  function paintCells(L, x1, y1, x2, y2, on, round, rad) {
    const S = new Set(L.cells || []);
    for (const k of X.cellsIn(x1, y1, x2, y2, round, rad)) {
      if (on) S.add(k);
      else S.delete(k);
    }
    L.cells = [...S];
  }

  // ---------- SVG ----------
  // штриховка «старая школа»: пучки из трех коротких штрихов под случайным углом (рисуется один раз, повторяемо)
  const OLD_HATCH = (() => {
    const R = rnd('hatch');
    let d = '';
    for (let k = 0; k < 11; k++) {
      const cx = 7 + R() * 26,
        cy = 7 + R() * 26,
        a = R() * Math.PI,
        ux = Math.cos(a),
        uy = Math.sin(a);
      for (let t = -1; t <= 1; t++) {
        const ox = cx - uy * t * 2.3,
          oy = cy + ux * t * 2.3;
        d += `M${(ox - ux * 4.5).toFixed(1)} ${(oy - uy * 4.5).toFixed(1)}L${(ox + ux * 4.5).toFixed(1)} ${(oy + uy * 4.5).toFixed(1)}`;
      }
    }
    return d;
  })();
  // Узоры природы — россыпью: крупная плитка, в ней значки по сетке со случайным сдвигом, размером, отражением и пропусками
  // (зерно постоянное: карта всегда рисуется одинаково). Значки у края плитки повторяются с другой стороны — стык не виден.
  // Плитки, кирпич, доски, ковер и штриховка остаются ровными: им повтор к месту.
  const SCATTER = {
    forest: {
      c: [15, 13],
      n: [12, 12],
      j: 0.8,
      p: 0.88,
      s: [0.7, 1.25],
      st: [
        [3, '<circle r="5.5" fill="#000" fill-opacity=".22"/><circle cx="-1.4" cy="-1.4" r="2.6" fill="#fff" fill-opacity=".14"/>'],
        [1, '<circle r="3" fill="#000" fill-opacity=".16"/>'],
      ],
    },
    pines: {
      c: [12, 12],
      n: [14, 14],
      j: 0.7,
      p: 0.85,
      s: [0.75, 1.3],
      flip: 1,
      st: [[1, '<path d="M0 -5 L5 5 H-5 Z" fill="#000" fill-opacity=".26"/><path d="M0 -5 L2.5 5 H5 Z" fill="#fff" fill-opacity=".1"/>']],
    },
    mount: {
      c: [21, 17],
      n: [9, 9],
      j: 0.75,
      p: 0.62,
      s: [0.6, 1.35],
      flip: 1,
      st: [
        [
          3,
          '<path d="M0 -8 L8 6 H0 Z" fill="#000" fill-opacity=".16"/><path d="M-9 6 L0 -8 L8 6" fill="none" stroke="#000" stroke-opacity=".42" stroke-width="1.6" stroke-linejoin="round"/><path d="M-2 -5 L0 -8 L2 -5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/>',
        ],
        [
          2,
          '<path d="M0 -5 L6 5 H0 Z" fill="#000" fill-opacity=".14"/><path d="M-6 5 L0 -5 L6 5" fill="none" stroke="#000" stroke-opacity=".38" stroke-width="1.4" stroke-linejoin="round"/>',
        ],
      ],
    },
    hill: {
      c: [17, 12],
      n: [11, 13],
      j: 0.75,
      p: 0.8,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [
          2,
          '<path d="M-7 4 Q0 -7 7 4" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.5"/><path d="M7 4 Q0 -3 0 4 Z" fill="#000" fill-opacity=".1"/>',
        ],
        [1, '<path d="M-5 3 Q0 -4 5 3" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.2"/>'],
      ],
    },
    swamp: {
      c: [14, 11],
      n: [13, 15],
      j: 0.8,
      p: 0.75,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [
          2,
          '<path d="M-4 3 H4" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/><path d="M-1 3 V-2 M1 3 L2 -1" stroke="#000" stroke-opacity=".35" stroke-width="1"/>',
        ],
        [1, '<path d="M-4 1 H4" stroke="#fff" stroke-opacity=".3" stroke-width="1.2"/>'],
      ],
    },
    grass: {
      c: [11, 11],
      n: [16, 16],
      j: 0.85,
      p: 0.7,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [1, '<path d="M-2 2 l2 -4 l2 4" fill="none" stroke="#000" stroke-opacity=".24" stroke-width="1.1"/>'],
        [1, '<path d="M-3 2 l1.5 -3 l1.5 3 M0 2 l1.5 -3.5 l1.5 3.5" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1"/>'],
      ],
    },
    rubble: {
      c: [13, 13],
      n: [13, 13],
      j: 0.8,
      p: 0.7,
      s: [0.6, 1.4],
      rot: 1,
      st: [
        [1, '<path d="M-4 0 L0 -4 L4 -1 L1 3 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
        [1, '<path d="M-3 -1 L2 -3 L4 2 L-1 4 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
        [1, '<path d="M-2 -2 L2 -2 L2 2 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
      ],
    },
    dots: {
      c: [8, 8],
      n: [20, 20],
      j: 0.9,
      p: 0.75,
      s: [0.6, 1.4],
      st: [
        [3, '<circle r="1.1" fill="#000" fill-opacity=".28"/>'],
        [1, '<circle r=".7" fill="#fff" fill-opacity=".3"/>'],
      ],
    },
  };
  const SCATTER_DEFS = Object.entries(SCATTER)
    .map(([id, o]) => {
      const R = rnd('pat-' + id),
        [cw, ch] = o.c,
        [cols, rows] = o.n,
        W = cw * cols,
        H = ch * rows,
        tot = o.st.reduce((n, x) => n + x[0], 0),
        L = [];
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          if (R() > o.p) continue;
          const x = (c + 0.5 + (R() - 0.5) * o.j) * cw,
            y = (r + 0.5 + (R() - 0.5) * o.j) * ch,
            k = o.s[0] + R() * (o.s[1] - o.s[0]);
          let w = R() * tot,
            st = o.st[0][1];
          for (const [wt, b] of o.st)
            if ((w -= wt) < 0) {
              st = b;
              break;
            }
          const fl = o.flip && R() < 0.5 ? -1 : 1,
            ro = o.rot ? Math.round(R() * 360) : 0;
          L.push([y, x, k, fl, ro, st]);
        }
      // нижние рисуются позже: горы и холмы перекрывают задние
      L.sort((p, q) => p[0] - q[0]);
      const pad = Math.max(cw, ch) * 1.2,
        body = L.flatMap(([y, x, k, fl, ro, st]) => {
          const xs = [x, ...(x < pad ? [x + W] : []), ...(x > W - pad ? [x - W] : [])],
            ys = [y, ...(y < pad ? [y + H] : []), ...(y > H - pad ? [y - H] : [])];
          return xs.flatMap(xx =>
            ys.map(
              yy =>
                `<g transform="translate(${xx.toFixed(1)} ${yy.toFixed(1)})${ro ? ` rotate(${ro})` : ''} scale(${(k * fl).toFixed(2)} ${k.toFixed(2)})">${st}</g>`
            )
          );
        }).join('');
      return `<pattern id="mm-p-${id}" width="${W}" height="${H}" patternUnits="userSpaceOnUse">${body}</pattern>`;
    })
    .join('');
  const PATS = st => `${SCATTER_DEFS}
    <pattern id="mm-p-rows" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 4 H16 M0 12 H16" stroke="#000" stroke-opacity=".16" stroke-width="2"/><path d="M0 8 H16" stroke="#fff" stroke-opacity=".12" stroke-width="1"/></pattern>
    <pattern id="mm-p-blocks" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M2 2 h8 v6 h-8 Z M13 2 h9 v9 h-9 Z M2 12 h6 v10 h-6 Z M11 14 h11 v8 h-11 Z" fill="#000" fill-opacity=".2" stroke="#000" stroke-opacity=".35" stroke-width=".8"/></pattern>
    <pattern id="mm-p-tile" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0 H20 V20" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.4"/><path d="M1.5 1.5 H18" stroke="#fff" stroke-opacity=".16" stroke-width="1"/></pattern>
    <pattern id="mm-p-brick" width="24" height="16" patternUnits="userSpaceOnUse"><path d="M0 0 H24 M0 8 H24 M6 0 V8 M18 8 V16" fill="none" stroke="#000" stroke-opacity=".32" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-planks" width="40" height="10" patternUnits="userSpaceOnUse"><path d="M0 0 H40 M28 0 V10" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.2"/><path d="M4 5 H18" stroke="#000" stroke-opacity=".1" stroke-width="1"/></pattern>
    <pattern id="mm-p-veins" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M0 18 Q20 8 34 22 T60 30 M10 60 Q24 44 44 50" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="1"/><path d="M0 0 H60 V60" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="1"/></pattern>
    <pattern id="mm-p-carpet" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 1 L15 8 L8 15 L1 8 Z" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/><circle cx="8" cy="8" r="1.4" fill="#fff" fill-opacity=".25"/></pattern>
    <pattern id="mm-p-waves" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 8 Q7 3 14 8 T28 8" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-cracks" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M4 10 L18 20 L16 34 M18 20 L36 16 L46 26 M26 44 L36 34" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="1.1"/></pattern>
    <pattern id="mm-p-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V9" stroke="${st.hatch}" stroke-width="2"/></pattern>
    <pattern id="mm-p-hatch-cross" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V9 M0 0 H9" stroke="${st.hatch}" stroke-width="1.4"/></pattern>
    <pattern id="mm-p-hatch-old" width="40" height="40" patternUnits="userSpaceOnUse"><path d="${OLD_HATCH}" stroke="${st.hatch}" stroke-width="1.3" stroke-linecap="round"/></pattern>
    <filter id="mm-tex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .5 -.12"/></filter>
    <pattern id="mm-p-tex" width="256" height="256" patternUnits="userSpaceOnUse"><rect width="256" height="256" filter="url(#mm-tex)"/></pattern>`;
  // описания значков не меняются: собираются один раз
  let SPR_DEFS = '';
  // свои шаблоны пользователя — общие для всех карт: lib.spr — значки, lib.pat — узоры
  // { name, cat, vb: [x, y, w, h] — участок карты, с которого снят шаблон, body — SVG, fill — фон узора }
  const lib = () => {
    if (!X.store) return { spr: {}, pat: {} };
    X.store.lib = X.store.lib || {};
    X.store.lib.spr = X.store.lib.spr || {};
    X.store.lib.pat = X.store.lib.pat || {};
    return X.store.lib;
  };
  const userDefs = () => {
    const L = lib();
    return (
      Object.entries(L.spr)
        .map(([k, v]) => `<symbol id="mm-s-${k}" viewBox="${v.vb.join(' ')}">${v.body}</symbol>`)
        .join('') +
      Object.entries(L.pat)
        .map(
          ([k, v]) =>
            `<pattern id="mm-p-${k}" patternUnits="userSpaceOnUse" width="${v.vb[2]}" height="${v.vb[3]}" viewBox="${v.vb.join(' ')}">${v.body}</pattern>`
        )
        .join('')
    );
  };
  // текстуры, которые есть на карте (в материалах пола и узорах областей): замощение 2×2 с отражением — швов нет
  const texUsed = m => {
    if (!X.TEXREG.size) return [];
    const ids = new Set(JSON.stringify(m.layers || []).match(/tx_[a-z0-9_]+/g) || []);
    return [...ids].filter(id => X.TEXREG.has(id));
  };
  const texDefs = m => {
    return texUsed(m)
      .map(id => {
        const t = X.TEXREG.get(id),
          // готовые плитки — клетка пола 2,5 клетки карты; зеркалимые — крупнее, чтобы отражение не бросалось в глаза
          S = m.cell * (t.tile === 'plain' ? 2.5 : 4),
          ar = t.ar || 1,
          w = ar >= 1 ? S : S * ar,
          h = ar >= 1 ? S / ar : S,
          href = esc(X.ASSET_DATA.get(t.src) || 'assets/' + t.src),
          im = tr =>
            `<image href="${href}" x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none"${tr ? ` transform="${tr}"` : ''}/>`,
          W2 = (2 * w).toFixed(2),
          H2 = (2 * h).toFixed(2);
        if (t.tile === 'plain')
          return `<pattern id="mm-p-${id}" patternUnits="userSpaceOnUse" width="${w.toFixed(2)}" height="${h.toFixed(2)}">${im('')}</pattern>`;
        return `<pattern id="mm-p-${id}" patternUnits="userSpaceOnUse" width="${W2}" height="${H2}">${im('')}${im(`translate(${W2} 0) scale(-1 1)`)}${im(`translate(0 ${H2}) scale(1 -1)`)}${im(`translate(${W2} ${H2}) scale(-1 -1)`)}</pattern>`;
      })
      .join('');
  };
  const sprName = id => (X.SPR[id] || [])[0] || (lib().spr[id] || {}).name;
  const spriteDefs = () => (SPR_DEFS || (SPR_DEFS = spriteDefsNow())) + userDefs();
  const spriteDefsNow = () =>
    Object.entries(X.SPR)
      .map(([id, [, , body]]) => `<symbol id="mm-s-${id}" viewBox="0 0 100 100">${body}</symbol>`)
      .join('');
  function gridSVG(m, clipId, color) {
    const g = m.grid || {};
    if (!g.show || g.type === 'none') return '';
    const c = m.cell,
      col = color || '#cfe7ef',
      a = g.alpha ?? 0.2,
      clip = clipId ? ` clip-path="url(#${clipId})"` : '';
    // большая карта: сетка плиткой-узором (путь через каждую клетку на сотнях тысяч клеток слишком велик)
    if ((m.w / c) * (m.h / c) > 40000) {
      const id = `mm-grid-${g.type}-${Math.round(c * 10)}`;
      let pt;
      if (g.type === 'hex') {
        const r = c / Math.sqrt(3),
          w = c,
          H = 3 * r,
          half = (cx, cy) => `M${cx} ${cy - r}l${w / 2} ${r / 2}v${r}l${-w / 2} ${r / 2}`;
        pt = `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${w}" height="${H}"><path d="${half(0, 0)}${half(0, H)}${half(w / 2, 1.5 * r)}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"/></pattern>`;
      } else
        pt = `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c}" height="${c}"><path d="M0 0V${c}M${c} 0V${c}M0 0H${c}M0 ${c}H${c}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"/></pattern>`;
      return `<defs>${pt}</defs><rect width="${m.w}" height="${m.h}" fill="url(#${id})" pointer-events="none"${clip}/>`;
    }
    if (g.type === 'hex') {
      // шестиугольники «острым верхом»: ширина √3·r, шаг по высоте 1.5·r
      const r = c / Math.sqrt(3),
        w = c,
        h = 1.5 * r;
      let d = '';
      for (let row = 0, y = 0; y < m.h + r; row++, y += h)
        for (let x = (row % 2) * (w / 2); x < m.w + w; x += w) {
          const cx = x,
            cy = y;
          d += `M${cx.toFixed(1)} ${(cy - r).toFixed(1)}l${(w / 2).toFixed(1)} ${(r / 2).toFixed(1)}v${r.toFixed(1)}l${(-w / 2).toFixed(1)} ${(r / 2).toFixed(1)}`;
        }
      return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1" pointer-events="none"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
    }
    let d = '';
    for (let x = c; x < m.w; x += c) d += `M${x} 0V${m.h}`;
    for (let y = c; y < m.h; y += c) d += `M0 ${y}H${m.w}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1" pointer-events="none"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
  }
  // сколько в клетке (на карте мира и региона — пока не задано пользователем) и в чем
  const tactical = m => m.kind === 'battle' || m.kind === 'dungeon';
  const unitOf = m => ({ v: Number(m.unit ?? (tactical(m) ? 1.5 : 0)) || 0, n: m.unitName || (tactical(m) ? 'м' : 'км') });
  function itemSVG(it, m, edit, nums) {
    const id = edit ? ` data-id="${it.id}"` : '';
    if (it.t === 'room') {
      if (!m.nums) return '';
      const z = it.size || Math.max(18, m.cell * 0.7),
        st = X.dst(m);
      return `<g${id} class="mm-room" transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})"><rect x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}" rx="${z * 0.22}" fill="${st.wall}" fill-opacity=".88" stroke="${st.floor}" stroke-width="${z * 0.06}"/><text text-anchor="middle" dominant-baseline="central" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${z * 0.56}" font-weight="700" fill="${st.floor}">${(nums && nums.get(it.id)) || '?'}</text></g>`;
    }
    if (it.t === 'scale' || it.t === 'compass') {
      const D = X.sprDef(m),
        col = it.color || D.color,
        fill = it.fill || D.fill;
      return it.t === 'scale' ? scaleBarSVG(it, m, unitOf(m), col, fill, id) : compassSVG(it, col, fill, id);
    }
    if (it.t === 'area') {
      const A = AREAS[it.kind] || AREAS.land,
        d = it.rings ? areaD(it) : pathD(it, true),
        fr = it.rings ? ' fill-rule="evenodd" clip-rule="evenodd"' : '',
        fill = it.fill || A.fill,
        stroke = it.stroke || A.stroke,
        sw = it.sw ?? (A.stroke === 'none' ? 0 : 1.6),
        op = it.op ?? A.op ?? 1,
        cid = `mm-c-${it.id}`,
        clip = `<clipPath id="${cid}"><path d="${d}"${fr}/></clipPath>`;
      let s = '';
      // береговая линия: полосы воды вокруг суши под заливкой
      if (A.coast)
        s += [30, 18, 9]
          .map(
            (w, i) =>
              `<path d="${d}" fill="none" stroke="#9fd6e8" stroke-opacity="${[0.08, 0.16, 0.32][i]}" stroke-width="${w}" stroke-linejoin="round"/>`
          )
          .join('');
      if (it.elev) s += `<path d="${d}"${fr} transform="translate(${it.elev * 3} ${it.elev * 3})" fill="#000" fill-opacity=".3"/>`;
      s += `<g${op < 1 ? ` opacity="${op}"` : ''}><path d="${d}"${fr} fill="${fill}"/>`;
      const pat = it.pat === 'none' ? '' : it.pat || A.pat;
      if (pat) {
        const pk = Math.round((Number(it.pk) || 1) * (Number(m.patK) || 1) * 100) / 100;
        if (pk !== 1) {
          // узор того же рисунка, увеличенный: свой pattern ссылается на общий
          const pid = `mm-pk-${pat}-${String(pk).replace('.', '_')}`;
          s += `<defs><pattern id="${pid}" href="#mm-p-${pat}" patternTransform="scale(${pk})"/></defs><path d="${d}"${fr} fill="url(#${pid})" stroke="none"/>`;
        } else s += `<path d="${d}"${fr} fill="url(#mm-p-${pat})" stroke="none"/>`;
      }
      // объем: темнее у края изнутри, светлый блик сверху слева
      if (A.shade)
        s += `${clip}<g clip-path="url(#${cid})"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="16" stroke-linejoin="round"/><path d="${d}" transform="translate(-3 -3)" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="5" stroke-linejoin="round"/></g>`;
      // у воды — светлая полоса вдоль берега и рябь кругами внутрь
      if (A.water)
        s += `${clip}<g clip-path="url(#${cid})" fill="none" stroke="#9fd6e8" stroke-linejoin="round"><path d="${d}" stroke-opacity=".32" stroke-width="10"/><path d="${d}" stroke-opacity=".16" stroke-width="30" stroke-dasharray="18 10"/><path d="${d}" stroke-opacity=".08" stroke-width="56" stroke-dasharray="30 22"/></g>`;
      if (sw > 0 && stroke !== 'none') s += `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      s += '</g>';
      return `<g${id}>${s}</g>`;
    }
    if (it.t === 'line') {
      const Ln = LINES[it.kind] || LINES.road,
        w = it.w || (Ln.w * m.cell) / 50, // ширина по умолчанию — в масштабе клетки карты
        col = it.color || Ln.color,
        op = it.op ?? Ln.op ?? 1,
        oa = op < 1 ? ` opacity="${op}"` : '';
      if (Ln.taper && it.pts.length > 1 && !it.closed) {
        const P = ptsOf(it, false);
        return `<g${id}${oa}><path d="${X.taperD(P, w, hdOf(it))}" fill="${col}" stroke="${col}" stroke-width="1" stroke-linejoin="round"/><path d="${X.taperD(P, w * 0.35, hdOf(it))}" fill="#fff" fill-opacity=".18"/></g>`;
      }
      const dd = pathD(it, !!it.closed),
        cap = Ln.cap || (Ln.dash ? 'butt' : 'round');
      let extra = '';
      // у дороги — темная обочина под полотном
      const casing = Ln.casing
        ? `<path d="${dd}" fill="none" stroke="${Ln.casing}" stroke-opacity=".7" stroke-width="${w * 2}" stroke-linecap="round" stroke-linejoin="round"/>`
        : '';
      if (Ln.inner)
        extra += `<path d="${dd}" fill="none" stroke="${Ln.inner.color}" stroke-width="${(Ln.inner.w * w) / Ln.w}" stroke-linecap="${Ln.inner.cap || 'butt'}" stroke-linejoin="round" stroke-dasharray="${Ln.inner.dash}"/>`;
      if (Ln.posts) extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="${w} ${w * 7}"/>`;
      if (Ln.ticks)
        extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="1.5 7" transform="translate(${w} ${w})" stroke-opacity=".7"/>`;
      return `<g${id}${oa}>${casing}<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"${Ln.dash ? ` stroke-dasharray="${Ln.dash}"` : ''}/>${extra}${
        edit ? `<path d="${dd}" fill="none" stroke="transparent" stroke-width="${Math.max(14, w + 8)}"/>` : ''
      }</g>`;
    }
    if (it.t === 'sprite') {
      const z = it.size || 48,
        D = X.sprDef(m),
        col = it.color || D.color,
        c2 = it.fill || D.fill,
        op = it.op ?? 1;
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})${it.flip ? ' scale(-1 1)' : ''}" style="color:${col};--mm2:${c2}"${op < 1 ? ` opacity="${op}"` : ''}><use href="#mm-s-${it.s}" x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}"/></g>`;
    }
    // ассет (картинка из app/assets: мебель, свет, обломки, эффекты по стилям); при выгрузке — встроенной картинкой
    if (it.t === 'asset') {
      // коробка предмета: size — длинная сторона, ar — отношение сторон «клеток по ширине / по высоте» (у мебели из таблицы
      // обстановки); картинка вписывается в коробку без искажения (meet), поэтому предмет не вылезает за свое место
      const z = it.size || m.cell,
        ar = Number(it.ar) > 0 ? Number(it.ar) : 1,
        bw = z * Math.min(1, ar),
        bh = z * Math.min(1, 1 / ar),
        href = X.ASSET_DATA.get(it.src) || 'assets/' + it.src;
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})${it.flip ? ' scale(-1 1)' : ''}"${(it.op ?? 1) < 1 ? ` opacity="${it.op}"` : ''}><image href="${esc(href)}" x="${(-bw / 2).toFixed(1)}" y="${(-bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" preserveAspectRatio="xMidYMid meet"/></g>`;
    }
    if (it.t === 'door') {
      const st = X.dst(m),
        L = m.cell * 0.8,
        T = m.cell * 0.22;
      return `<g${id} transform="translate(${it.x} ${it.y}) rotate(${it.v ? 90 : 0})"><rect x="${-L / 2}" y="${-T / 2}" width="${L}" height="${T}" fill="${st.floor}" stroke="${st.wall}" stroke-width="2.5"/></g>`;
    }
    if (it.t === 'pin') {
      const z = it.size || Math.max(30, m.cell * 0.9),
        { p, title } = X.loreOf(it),
        tip = p
          ? (p.html || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 200)
          : '';
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})"><title>${esc(title)}${tip ? ' — ' + esc(tip) : ''}</title><path d="M0 0 C${-z * 0.12} ${-z * 0.35} ${-z * 0.42} ${-z * 0.5} ${-z * 0.42} ${-z * 0.82} A${z * 0.42} ${z * 0.42} 0 1 1 ${z * 0.42} ${-z * 0.82} C${z * 0.42} ${-z * 0.5} ${z * 0.12} ${-z * 0.35} 0 0Z" fill="${it.color || '#2aa7c9'}" stroke="#0d1a20" stroke-width="1.5"/><circle cy="${-z * 0.82}" r="${z * 0.16}" fill="#e6f3f7"/><text y="${-z * 1.4}" text-anchor="middle" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${z * 0.5}" font-weight="600" fill="#0d1a20" stroke="#f7fafb" stroke-opacity=".8" stroke-width="${z * 0.1}" paint-order="stroke">${esc(title)}</text></g>`;
    }
    if (it.t === 'label') {
      const T = LABELS[it.kind] || LABELS.place,
        size = it.size || T.size,
        col = it.color || T.color,
        halo = T.light ? '#f7fafb' : '#0d1a20';
      return `<text${id} x="${it.x.toFixed(1)}" y="${it.y.toFixed(1)}" transform="rotate(${it.rot || 0} ${it.x.toFixed(1)} ${it.y.toFixed(1)})" text-anchor="middle" dominant-baseline="middle" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${size}" font-weight="${T.weight || 500}"${T.italic ? ' font-style="italic"' : ''} letter-spacing="${T.ls || 0}" fill="${col}" stroke="${halo}" stroke-opacity=".55" stroke-width="${Math.max(2, size / 10)}" paint-order="stroke" stroke-linejoin="round">${esc(T.caps ? String(it.text).toUpperCase() : it.text)}</text>`;
    }
    return '';
  }
  // вид подземелья: штриховка вокруг, тень у стен, стены «от руки» (дрожание 0–3), скругленные углы.
  // Общий для карты (m.dlook), у слоя может быть свой (L.dlook). По умолчанию — как было до настроек.
  const LOOK = { hatch: 'lines', shadow: 'hard', rough: 0, round: false };
  const HATCH = { lines: 'Косые линии', cross: 'Сетка', old: 'Старая школа', none: 'Без штриховки' };
  const SHADOW = { hard: 'Полоса у стен', soft: 'Мягкая тень', none: 'Без тени' };
  const lookOf = (L, m) => ({ ...LOOK, ...(m.dlook || {}), ...(L.dlook || {}) });
  // замкнутая ломаная со скругленными углами: у каждого угла кривая радиусом до r (не больше половины соседних сторон)
  function roundD(P, r) {
    const n = P.length,
      f = q => q[0].toFixed(1) + ' ' + q[1].toFixed(1),
      to = (a, b, k) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [a[0] + ((b[0] - a[0]) * k) / L, a[1] + ((b[1] - a[1]) * k) / L];
      };
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = P[(i - 1 + n) % n],
        p = P[i],
        b = P[(i + 1) % n],
        k = Math.min(r, Math.hypot(p[0] - a[0], p[1] - a[1]) / 2, Math.hypot(b[0] - p[0], b[1] - p[1]) / 2);
      d += `${i ? 'L' : 'M'}${f(to(p, a, k))} Q${f(p)} ${f(to(p, b, k))} `;
    }
    return d + 'Z';
  }
  // контур пола слоя; salt — другое дрожание для второго, «карандашного» штриха
  function outlineD(L, m, look, salt = '') {
    const s = X.step(m),
      P = X.loops(L.cells, s);
    if (look.rough) return P.map((p, i) => smoothD(wobble(p, s * 0.08 * look.rough, s, L.id + salt + i, true), true)).join(' ');
    // ступеньки полуклеток сначала спрямляются в наклонные отрезки, потом углы скругляются
    if (look.round) return P.map(p => roundD(X.simplifyRing([...p, p[0]], s * 0.75), m.cell * 0.75)).join(' ');
    return P.map(p => polyD(p, true)).join(' ');
  }
  // слой подземелья: штриховка вокруг, пол, сетка по полу, стены
  // part: 'under' — штриховка, тень и пол; 'over' — мягкая тень, сетка по полу и стены (поверх материалов и высот)
  function dungeonSVG(L, m, part) {
    if (!(L.cells || []).length) return '';
    const st = X.dst(m),
      look = lookOf(L, m),
      d = outlineD(L, m, look),
      cid = 'mm-f-' + L.id,
      ww = Math.max(3, m.cell / 9),
      join = look.rough || look.round ? 'round' : 'miter';
    if (part === 'over') {
      const soft =
          look.shadow === 'soft'
            ? `<g clip-path="url(#${cid})"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="${m.cell * 0.45}" filter="url(#mm-blur)"/></g>`
            : '',
        // второй тонкий штрих рядом с основным — как набросок карандашом
        sketch = look.rough
          ? `<path d="${outlineD(L, m, look, '~')}" fill="none" stroke="${st.wall}" stroke-opacity=".55" stroke-width="${ww * 0.35}" stroke-linejoin="round"/>`
          : '';
      return `${soft}${gridSVG({ ...m, grid: { ...m.grid, show: true, type: 'square' } }, cid, st.grid)}
      <path d="${d}" fill="none" stroke="${st.wall}" stroke-width="${ww}" stroke-linejoin="${join}"/>${sketch}`;
    }
    const hatch =
        look.hatch === 'none'
          ? ''
          : `<path d="${d}" fill="none" stroke="url(#mm-p-hatch${look.hatch === 'lines' ? '' : '-' + look.hatch})" stroke-width="${m.cell * 0.9}" stroke-linejoin="round"/>`,
      shadow =
        look.shadow === 'hard'
          ? `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="${m.cell * 0.35}" stroke-linejoin="round"/>`
          : look.shadow === 'soft'
            ? `<path d="${d}" fill="#000" fill-opacity=".45" transform="translate(${m.cell * 0.12} ${m.cell * 0.12})" filter="url(#mm-blur)"/>`
            : '';
    return `<clipPath id="${cid}"><path d="${d}" fill-rule="nonzero"/></clipPath>${hatch}${shadow}
      <path d="${d}" fill="${st.floor}" fill-rule="nonzero"/>`;
  }
  // только для ведущего: метки лора и номера комнат не уходят на стол и в печать для игроков
  const GM_ONLY = new Set(['pin', 'room']);
  // номера комнат по порядку предметов на карте (слои снизу вверх)
  const roomNums = m => new Map(m.layers.flatMap(L => L.items.filter(it => it.t === 'room')).map((it, i) => [it.id, i + 1]));
  // карта целиком. opt.edit — с id для выбора; opt.inkscape — слои Inkscape; opt.noGrid — без общей сетки (на стол);
  // opt.noGrid и opt.players — без отметок ведущего (GM_ONLY)
  function svgOf(m, o = {}) {
    const st = X.dst(m),
      bg = m.kind === 'dungeon' ? st.bg : m.bg,
      nums = roomNums(m),
      gm = !(o.noGrid || o.players);
    const layers = m.layers
      .filter(L => L.visible !== false || o.edit)
      .map(L => {
        const body =
          dungeonSVG(L, m, 'under') +
          matSVG(L, m) +
          elevSVG(L, m) +
          dungeonSVG(L, m, 'over') +
          L.items
            .filter(it => (gm || !GM_ONLY.has(it.t)) && !(o.skip && o.skip(it)))
            .map(it => itemSVG(it, m, o.edit, nums))
            .join('');
        const attrs = o.inkscape ? ` inkscape:groupmode="layer" inkscape:label="${esc(L.name)}"` : ` data-layer="${L.id}"`;
        const hid = L.visible === false ? ' style="display:none"' : '';
        return `<g id="layer-${L.id}"${attrs}${hid}${L.opacity < 1 ? ` opacity="${L.opacity}"` : ''}>${body}</g>`;
      })
      .join('');
    const grid = m.kind === 'dungeon' || o.noGrid ? '' : gridSVG(m);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${
      o.inkscape ? ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"' : ''
    } viewBox="0 0 ${m.w} ${m.h}" width="${o.w || m.w}" height="${o.h || m.h}"><defs>${PATS(st)}${spriteDefs()}${texDefs(m)}<filter id="mm-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(m.cell * 0.12).toFixed(1)}"/></filter></defs>\
  <rect width="${m.w}" height="${m.h}" fill="${bg}"/>${layers}${
    m.tex ? `<rect width="${m.w}" height="${m.h}" fill="url(#mm-p-tex)" opacity="${m.tex}" pointer-events="none"/>` : ''
  }${grid ? `<g${o.inkscape ? ' inkscape:groupmode="layer" inkscape:label="Сетка"' : ''}>${grid}</g>` : ''}</svg>`;
  }
  return { paintMap, paintCells, lib, sprName, tactical, unitOf, itemSVG, HATCH, SHADOW, lookOf, roomNums, svgOf, texUsed };
}
export { makeMSvg };
