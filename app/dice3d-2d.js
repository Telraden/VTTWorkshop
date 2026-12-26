// 3D-кубы без видеокарты: те же кубы и тот же полет (dice3d-geo.js), но рисует Canvas 2D — видимые грани с заливкой
// по свету и число на верхних гранях. Включается сам, когда WebGL нет или он программный (без аппаратного ускорения),
// и по выбору «2D» в настройках. Часть dice3d.js.
// VTT Workshop © Sardor Isakhodjaev
import { solid, qMul, qSlerp, qRot, dot, add } from './dice3d-geo.js';
import { faceBasis, labelOf, rgb, inkOf, shade, backArt, FONT } from './dice3d-art.js';

const L = (() => {
  const v = [-0.35, 0.85, 0.4],
    l = Math.hypot(...v);
  return v.map(x => x / l);
})();
export function make2D(canvas) {
  const x = canvas.getContext('2d');
  if (!x) return null;
  const view = { w: 1, h: 1, ppu: 30, H: 60, dpr: 1 };
  let set = [];
  // мир → экран: камера сверху, ближе к ней — крупнее
  const pr = p => {
    const k = view.H / Math.max(1, view.H - p[1]);
    return [view.w / 2 + p[0] * view.ppu * k, view.h / 2 + p[2] * view.ppu * k, k];
  };
  function drawDie(d, f) {
    const S = solid(d.n),
      fr = d.fr,
      i = Math.min(Math.floor(f), fr.length - 1),
      j = Math.min(i + 1, fr.length - 1),
      u = Math.min(1, Math.max(0, f - i)),
      a = fr[i],
      b = fr[j],
      p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u],
      q = qMul(qSlerp(a.slice(3), b.slice(3), u), d.fix),
      W = S.V.map(v => add(p, qRot(q, v))),
      Pj = W.map(pr),
      c = rgb(d.look.color),
      dim = d.dim && f >= fr.length - 1,
      m0 = d.look.mat,
      glass = m0 === 'glass' || m0 === 'gem',
      col = inkOf(d.look);
    // тень
    const sp = pr([p[0] + p[1] * 0.25, 0, p[2] + p[1] * 0.12]),
      sr = S.r * 1.15 * view.ppu * (1 + p[1] * 0.05);
    x.save();
    x.globalAlpha = Math.max(0.08, 0.32 - p[1] * 0.04);
    x.fillStyle = 'rgb(0,0,0)';
    x.beginPath();
    x.ellipse(sp[0], sp[1], sr, sr * 0.9, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
    x.save();
    if (dim) x.globalAlpha = 0.4;
    else if (glass) x.globalAlpha = 0.85;
    const faces = S.F.map((F, fi) => ({ F, fi, n: qRot(q, F.n), cy: add(p, qRot(q, F.c))[1] }))
      .filter(o => o.n[1] > 0.01)
      .sort((m, k) => m.cy - k.cy);
    for (const o of faces) {
      const lit = Math.max(0, dot(o.n, L)),
        spec = m0 === 'metal' || m0 === 'gem' ? Math.pow(lit, 12) * 0.9 : m0 === 'stone' || m0 === 'wood' ? 0 : Math.pow(lit, 24) * 0.35;
      x.beginPath();
      o.F.ids.forEach((vi, k) => (k ? x.lineTo(Pj[vi][0], Pj[vi][1]) : x.moveTo(Pj[vi][0], Pj[vi][1])));
      x.closePath();
      x.fillStyle = shade(c, m0 === 'glow' ? 1.05 + 0.3 * lit : 0.42 + 0.7 * lit + spec);
      x.fill();
      // узорный материал: картинка грани, сверху — свет
      if (['stone', 'marble', 'wood', 'stars', 'gem'].includes(m0)) {
        const xs = o.F.ids.map(vi => Pj[vi][0]),
          ys = o.F.ids.map(vi => Pj[vi][1]),
          [l, t] = [Math.min(...xs), Math.min(...ys)];
        x.save();
        x.clip();
        x.drawImage(backArt(d.look, o.fi), l, t, Math.max(...xs) - l, Math.max(...ys) - t);
        x.fillStyle = `rgba(0,0,0,${Math.max(0, 0.55 - 0.6 * lit)})`;
        x.fillRect(l, t, Math.max(...xs) - l, Math.max(...ys) - t);
        x.restore();
      }
      x.strokeStyle = shade(c, 0.45);
      x.lineWidth = 1;
      x.stroke();
      const th = S.n === 4 ? 0.2 : 0.35;
      if (o.n[1] < th) continue;
      // число: верх числа — проекция оси грани
      const B = faceBasis(S, o.fi),
        cc = pr(add(p, qRot(q, B.c))),
        tip = pr(add(p, qRot(q, add(B.c, B.up)))),
        ang = Math.atan2(tip[0] - cc[0], -(tip[1] - cc[1])),
        fs = B.R * view.ppu * cc[2] * (S.n === 4 ? 0.55 : S.n === 6 ? 0.85 : S.n === 12 ? 0.74 : 0.62) * Math.sqrt(o.n[1]);
      x.save();
      x.globalAlpha *= Math.min(1, (o.n[1] - th) * 3);
      x.fillStyle = col;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `700 ${Math.max(7, Math.round(fs))}px ${FONT[d.look.font] || FONT.sans}`;
      const put = (s, wp, an) => {
        const sp2 = pr(wp);
        x.save();
        x.translate(sp2[0], sp2[1]);
        x.rotate(an);
        x.fillText(s, 0, 0);
        x.restore();
      };
      if (S.n === 4)
        for (const vi of o.F.ids) {
          const wv = add(
              p,
              qRot(
                q,
                add(
                  B.c,
                  S.V[vi].map((v, m) => (v - B.c[m]) * 0.52)
                )
              )
            ),
            sv = pr(wv),
            tv = pr(add(p, qRot(q, S.V[vi])));
          put(String(S.val[vi]), wv, Math.atan2(tv[0] - sv[0], -(tv[1] - sv[1])));
        }
      else put(labelOf(d.kind, S.n, S.val[o.fi]), add(p, qRot(q, B.c)), ang);
      x.restore();
    }
    x.restore();
  }
  return {
    kind: '2d',
    lost: () => false,
    resize(w, h, px, ppu) {
      view.dpr = Math.min(window.devicePixelRatio || 1, px);
      canvas.width = Math.round(w * view.dpr);
      canvas.height = Math.round(h * view.dpr);
      view.w = w;
      view.h = h;
      view.ppu = ppu;
      view.H = h / 2 / ppu / Math.tan((15 * Math.PI) / 180);
    },
    pixelRatio() {},
    start(th, look) {
      set = th.dice.map(d => ({ ...d, look }));
    },
    frame(f) {
      x.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      x.clearRect(0, 0, view.w, view.h);
      // дальние (ниже) — первыми
      for (const d of [...set].sort(
        (m, k) => (m.fr[Math.min(Math.floor(f), m.fr.length - 1)][1] || 0) - (k.fr[Math.min(Math.floor(f), k.fr.length - 1)][1] || 0)
      ))
        drawDie(d, f);
    },
    project: p => pr(p).slice(0, 2),
    clear() {
      set = [];
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
