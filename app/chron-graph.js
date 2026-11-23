import { $, cvFont, imgX } from './util.js';
import { G$ } from './reg.js';
// Хроника: карта связей (перетаскивание узлов, масштаб, фильтр, выгрузка PNG)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из chron.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGraph(X) {
  // ---------- карта связей ----------
  function graph(box) {
    if (!box) return;
    const d = X.D(),
      cv = $('canvas', box),
      W = box.clientWidth || 800,
      H = Math.max(460, Math.round(W * 0.6)),
      dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.height = H + 'px';
    const f = X.st.rf,
      R = d.rels.filter(r => !f || (X.RT[r.type] || X.RT.knows)[0] === f),
      refs = [...new Set(R.flatMap(r => [r.a, r.b]))].filter(r => X.ent(r)),
      N = refs.map(ref => {
        const e = X.ent(ref),
          p = d.pos[ref] || {};
        return {
          ref,
          e,
          x: p.x ?? W / 2 + (Math.random() - 0.5) * W * 0.6,
          y: p.y ?? H / 2 + (Math.random() - 0.5) * H * 0.6,
          fixed: !!d.pos[ref],
        };
      });
    const by = Object.fromEntries(N.map(n => [n.ref, n])),
      view = { s: 1, x: 0, y: 0 },
      imgs = {};
    // простая раскладка силами для новых узлов
    if (N.some(n => !n.fixed))
      for (let it = 0; it < 300; it++) {
        for (const a of N)
          for (const b of N) {
            if (a === b) continue;
            const dx = a.x - b.x,
              dy = a.y - b.y,
              dd = Math.max(30, Math.hypot(dx, dy)),
              k = 9000 / (dd * dd);
            if (!a.fixed) {
              a.x += (dx / dd) * k;
              a.y += (dy / dd) * k;
            }
          }
        for (const r of R) {
          const a = by[r.a],
            b = by[r.b];
          if (!a || !b) continue;
          const dx = b.x - a.x,
            dy = b.y - a.y,
            dd = Math.hypot(dx, dy) || 1,
            k = (dd - 190) * 0.02;
          if (!a.fixed) {
            a.x += (dx / dd) * k;
            a.y += (dy / dd) * k;
          }
          if (!b.fixed) {
            b.x -= (dx / dd) * k;
            b.y -= (dy / dd) * k;
          }
        }
        for (const n of N)
          if (!n.fixed) {
            n.x += (W / 2 - n.x) * 0.004;
            n.y += (H / 2 - n.y) * 0.004;
            n.x = Math.max(80, Math.min(W - 80, n.x));
            n.y = Math.max(30, Math.min(H - 30, n.y));
          }
      }
    const g = cv.getContext('2d'),
      cs = getComputedStyle(document.documentElement),
      col = k => cs.getPropertyValue(k).trim() || '#888';
    const im = src => {
      if (!src) return null;
      if (!imgs[src]) {
        const i = imgX();
        i.onload = paint;
        i.src = src;
        imgs[src] = i;
      }
      return imgs[src].complete && imgs[src].naturalWidth ? imgs[src] : null;
    };
    function paint() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = col('--c-panel-1');
      g.fillRect(0, 0, W, H);
      g.translate(view.x, view.y);
      g.scale(view.s, view.s);
      g.font = `600 11px ${cvFont()}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const r of R) {
        const a = by[r.a],
          b = by[r.b];
        if (!a || !b) continue;
        const T = X.RT[r.type] || X.RT.knows;
        g.strokeStyle = T[2];
        g.lineWidth = 2;
        g.setLineDash(['enemy', 'distrust', 'rival'].includes(r.type) ? [7, 5] : r.gm ? [2, 4] : []);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
        g.setLineDash([]);
        if (T[3]) {
          const ang = Math.atan2(b.y - a.y, b.x - a.x),
            ex = b.x - Math.cos(ang) * 34,
            ey = b.y - Math.sin(ang) * 34;
          g.fillStyle = T[2];
          g.beginPath();
          g.moveTo(ex, ey);
          g.lineTo(ex - Math.cos(ang - 0.4) * 12, ey - Math.sin(ang - 0.4) * 12);
          g.lineTo(ex - Math.cos(ang + 0.4) * 12, ey - Math.sin(ang + 0.4) * 12);
          g.closePath();
          g.fill();
        }
        const t = (r.label || T[1]).toUpperCase(),
          mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2,
          tw = g.measureText(t).width + 12;
        g.fillStyle = col('--c-bg');
        g.fillRect(mx - tw / 2, my - 9, tw, 18);
        g.strokeStyle = T[2];
        g.lineWidth = 1;
        g.strokeRect(mx - tw / 2, my - 9, tw, 18);
        g.fillStyle = T[2];
        g.fillText(t, mx, my);
      }
      for (const n of N) {
        const w = 168,
          h = 46,
          x = n.x - w / 2,
          y = n.y - h / 2;
        g.fillStyle = col('--c-panel-2');
        g.fillRect(x, y, w, h);
        g.strokeStyle = n.e.kind === 'pc' ? col('--c-turquoise') : n.e.kind === 'crew' ? col('--c-sea') : col('--c-line-strong');
        g.lineWidth = n.e.kind === 'pc' ? 2 : 1;
        g.strokeRect(x, y, w, h);
        const I = im(n.e.img);
        if (I) {
          const k = Math.max(36 / I.naturalWidth, 36 / I.naturalHeight);
          g.save();
          g.beginPath();
          g.rect(x + 5, y + 5, 36, 36);
          g.clip();
          g.drawImage(I, x + 23 - (I.naturalWidth * k) / 2, y + 23 - (I.naturalHeight * k) / 2, I.naturalWidth * k, I.naturalHeight * k);
          g.restore();
        } else {
          g.fillStyle = col('--c-panel-3');
          g.fillRect(x + 5, y + 5, 36, 36);
          g.fillStyle = col('--c-text-2');
          g.font = `700 16px ${cvFont()}`;
          g.fillText(n.e.name.slice(0, 1), x + 23, y + 23);
        }
        g.textAlign = 'left';
        g.fillStyle = col('--c-text');
        g.font = `600 12px ${cvFont()}`;
        g.fillText(n.e.name.length > 18 ? n.e.name.slice(0, 17) + '…' : n.e.name, x + 48, y + 17);
        g.fillStyle = col('--c-text-2');
        g.font = `500 10px ${cvFont()}`;
        const sub = n.e.sub || '';
        g.fillText(sub.length > 24 ? sub.slice(0, 23) + '…' : sub, x + 48, y + 32);
        g.textAlign = 'center';
      }
      if (!N.length) {
        g.fillStyle = col('--c-text-2');
        g.font = `500 14px ${cvFont()}`;
        g.fillText('Связей пока нет. Нажми «+ Связь».', W / 2, H / 2);
      }
    }
    paint();
    const pt = e => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left - view.x) / view.s, (e.clientY - r.top - view.y) / view.s];
    };
    const hit = (x, y) => N.find(n => Math.abs(n.x - x) < 84 && Math.abs(n.y - y) < 23);
    let drag = null;
    cv.onpointerdown = e => {
      const [x, y] = pt(e),
        n = hit(x, y);
      drag = n ? { n, ox: x - n.x, oy: y - n.y, moved: false } : { pan: true, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = e => {
      if (!drag) return;
      if (drag.pan) {
        view.x = drag.vx + e.clientX - drag.sx;
        view.y = drag.vy + e.clientY - drag.sy;
        return paint();
      }
      const [x, y] = pt(e);
      drag.n.x = x - drag.ox;
      drag.n.y = y - drag.oy;
      drag.moved = true;
      paint();
    };
    cv.onpointerup = () => {
      if (drag && drag.n) {
        if (drag.moved) {
          N.forEach(n => (d.pos[n.ref] = { x: Math.round(n.x), y: Math.round(n.y) }));
          X.save();
        } else {
          const r = drag.n.ref;
          drag = null;
          const [k, id] = r.split(':');
          if (k === 'c') {
            G$.state.char = null;
            return G$.go('char', { charId: id, tab: 'chron' });
          }
          X.sec = k === 'g' ? 'crews' : 'cast';
          X.st.cur = r;
          return X.draw();
        }
      }
      drag = null;
    };
    cv.onwheel = e => {
      e.preventDefault();
      const r = cv.getBoundingClientRect(),
        mx = e.clientX - r.left,
        my = e.clientY - r.top,
        k = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      view.x = mx - (mx - view.x) * k;
      view.y = my - (my - view.y) * k;
      view.s *= k;
      paint();
    };
    N.forEach(n => (d.pos[n.ref] = d.pos[n.ref] || { x: Math.round(n.x), y: Math.round(n.y) }));
    X.save();
  }
  return { graph };
}
export { makeGraph };
