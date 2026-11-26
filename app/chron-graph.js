import { cvFont } from './util.js';
import { Graph } from './graph-core.js';
import { G$ } from './reg.js';
// Хроника: карта связей (перетаскивание узлов, масштаб, фильтр, выгрузка PNG)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из chron.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGraph(X) {
  // ---------- карта связей ----------
  function graph(box) {
    if (!box) return;
    const d = X.D(),
      S = Graph.stage(box),
      { cv, g, W, H, col } = S,
      f = X.st.rf,
      R = d.rels.filter(r => !f || (X.RT[r.type] || X.RT.knows)[0] === f),
      refs = [...new Set(R.flatMap(r => [r.a, r.b]))].filter(r => X.ent(r)),
      N = refs.map(ref => ({ ref, e: X.ent(ref), ...Graph.seed(d.pos[ref], W, H) }));
    const by = Object.fromEntries(N.map(n => [n.ref, n])),
      view = { s: 1, x: 0, y: 0 };
    Graph.layout(
      N,
      R.map(r => [by[r.a], by[r.b]]).filter(([a, b]) => a && b),
      W,
      H
    );
    const im = Graph.images(() => paint());
    function paint() {
      Graph.frame(S, view, col('--c-panel-1'));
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
    Graph.interact(cv, view, {
      hit: (x, y) => N.find(n => Math.abs(n.x - x) < 84 && Math.abs(n.y - y) < 23),
      paint,
      onMoved: () => {
        N.forEach(n => (d.pos[n.ref] = { x: Math.round(n.x), y: Math.round(n.y) }));
        X.save();
      },
      onPick: n => {
        const [k, id] = n.ref.split(':');
        if (k === 'c') return G$.go('char', { charId: id, tab: 'chron', char: null });
        X.sec = k === 'g' ? 'crews' : 'cast';
        X.st.cur = n.ref;
        X.draw();
      },
    });
    N.forEach(n => (d.pos[n.ref] = d.pos[n.ref] || { x: Math.round(n.x), y: Math.round(n.y) }));
    X.save();
  }
  return { graph };
}
export { makeGraph };
