import { cvFont } from './util.js';
import { TS } from './table-state.js';
// Полоски ресурсов токена на полотне стола (вынесено из table-draw.js 23.12.2026). nums — писать «сейчас/всего».
// VTT Workshop © Sardor Isakhodjaev
// полоски ресурсов токена от верхнего края y0 вниз; возвращает нижний край (или y0, если полосок нет)
function drawBars(bars, cx, y0, s, nums) {
  if (!bars.length) return y0;
  const c = TS.ctx,
    u = 1 / TS.view.s,
    // подписи и числа — когда токен на экране не меньше 40 точек; иначе узкие полоски без текста
    big = s * TS.view.s >= 40,
    bh = (big ? 12 : 4) * u,
    gap = (big ? 2 : 1.5) * u,
    bw = big ? Math.max(s * 0.9, 72 * u) : s * 0.8,
    bx = cx - bw / 2;
  let y = y0 + 2 * u;
  for (const b of bars) {
    const max = Number(b.max) || 0,
      v = Number(b.v) || 0,
      k = Math.max(0, Math.min(1, v / Math.max(1, max)));
    c.fillStyle = 'rgba(4,10,14,.82)';
    c.fillRect(bx, y, bw, bh);
    c.fillStyle = b.color;
    c.fillRect(bx, y, bw * k, bh);
    if (big) {
      c.strokeStyle = 'rgba(233,239,241,.28)';
      c.lineWidth = 1 * u;
      c.strokeRect(bx, y, bw, bh);
      c.font = `700 ${9.5 * u}px ${cvFont()}`;
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 2.5 * u;
      c.strokeStyle = 'rgba(0,0,0,.85)';
      c.fillStyle = '#ffffff';
      const ty = y + bh / 2 + 0.5 * u,
        num = nums ? `${v}/${max}` : '',
        nw = num ? c.measureText(num).width : 0,
        room = bw - 8 * u - (nw ? nw + 6 * u : 0);
      let lab = String(b.n || '');
      if (lab && c.measureText(lab).width > room) lab = labelFitW(lab, room);
      if (lab) {
        c.textAlign = 'left';
        c.strokeText(lab, bx + 4 * u, ty);
        c.fillText(lab, bx + 4 * u, ty);
      }
      if (num) {
        c.textAlign = lab ? 'right' : 'center';
        const nx = lab ? bx + bw - 4 * u : cx;
        c.strokeText(num, nx, ty);
        c.fillText(num, nx, ty);
      }
    }
    y += bh + gap;
  }
  return y;
}
// текст под ширину room с многоточием (шрифт уже выставлен); не помещается и одна буква — пусто
function labelFitW(txt, room) {
  const m = x => TS.ctx.measureText(x).width;
  for (let n = txt.length - 1; n > 0; n--) if (m(txt.slice(0, n).trimEnd() + '…') <= room) return txt.slice(0, n).trimEnd() + '…';
  return '';
}
export { drawBars };
