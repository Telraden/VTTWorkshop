import { TS, netMine } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, toast } from './util.js';
import { Net } from './data-io.js';
// Стол: выключатели света (решение автора 26.12.2026 по Lightswitch: «можно, но с умом и возможностью мастеру поставить
// включаемость выключаемость»). У источника l.off — погашен, l.sw — кто переключает: '' — только ведущий, near — игрок, чей
// токен вплотную, see — игрок, чей токен видит светильник. Значок-лампа стоит на источнике; у игроков его можно убрать
// настройкой сцены lampMarks. Щелчок игрока — просьба ведущему lamp:<id> (net-zone.js), условие проверяется еще раз здесь.
// VTT Workshop © Sardor Isakhodjaev
const WHO = [
  ['', 'только ведущий'],
  ['near', 'игрок вплотную'],
  ['see', 'игрок, который видит'],
];
const R = 10; // половина значка в точках экрана
// настройка сцены (table-vision.js)
const lampOpt = sc =>
  `<label class="chk" data-tip="Лампы, которые ведущий разрешил переключать. Кто переключает — в настройках источника света"><input type="checkbox" data-tvis="lampMarks"${sc.lampMarks !== false ? ' checked' : ''}><span>Выключатели света у игроков</span></label>`;
function makeLightSw(T) {
  // от края токена до светильника не больше клетки
  const near = (t, l, g = T.cell()) => {
    const s = (Number(t.size) || 1) * g,
      dx = Math.max(t.x - l.x, 0, l.x - t.x - s),
      dy = Math.max(t.y - l.y, 0, l.y - t.y - s);
    return Math.max(dx, dy) <= g;
  };
  // между токеном и светильником нет стены
  const sees = (t, l) => {
    const [ax, ay] = T.tc(t),
      d = Math.hypot(l.x - ax, l.y - ay);
    if (d < 1) return true;
    const hit = T.cast(ax, ay, l.x - ax, l.y - ay, T.blockers(null));
    return !hit || Math.hypot(hit[0] - ax, hit[1] - ay) >= d - 1;
  };
  const show = l => {
    if (!l.sw && !(l.off && !TS.player)) return false;
    if (!TS.player) return true;
    if (!l.sw || TS.sc.lampMarks === false) return false;
    if (!T.fogOn() || T.seesPoint(l.x, l.y)) return true;
    // в темноте выключатель рядом можно нащупать
    return TS.sc.tokens.some(t => netMine(t) && near(t, l));
  };
  const list = () => (TS.sc && TS.tool !== 'light' ? TS.sc.lights.filter(show) : []);
  const group = () => (TS.selLight ? ((TS.selLights || []).includes(TS.selLight) ? TS.selLights : [TS.selLight]) : []);
  function done() {
    TS.dirtyVis = true;
    T.save();
    T.push();
    T.draw();
  }
  function set(l, off) {
    if (off) l.off = true;
    else delete l.off;
  }
  const M = {
    at: (x, y) => list().find(l => Math.abs(l.x - x) <= R / TS.view.s && Math.abs(l.y - y) <= R / TS.view.s) || null,
    draw() {
      const c = TS.ctx,
        k = 1 / TS.view.s;
      for (const l of list()) {
        const { x, y } = l,
          col = l.off ? '#8fa6b4' : '#ffd77a';
        c.save();
        c.beginPath();
        c.arc(x, y, R * k, 0, 7);
        c.fillStyle = 'rgba(6,14,20,.88)';
        c.fill();
        c.lineWidth = 1.5 * k;
        c.strokeStyle = col;
        c.stroke();
        // лампа: колба и цоколь; горит — залита и с лучами, погашена — контуром
        c.beginPath();
        c.arc(x, y - 1.5 * k, 4 * k, 0, 7);
        c.fillStyle = col;
        if (l.off) c.stroke();
        else c.fill();
        c.fillRect(x - 2 * k, y + 3.6 * k, 4 * k, 2 * k);
        if (!l.off) {
          c.lineWidth = k;
          c.beginPath();
          for (let i = 0; i < 5; i++) {
            const a = Math.PI + (i * Math.PI) / 4;
            c.moveTo(x + Math.cos(a) * 5.6 * k, y - 1.5 * k + Math.sin(a) * 5.6 * k);
            c.lineTo(x + Math.cos(a) * 7.6 * k, y - 1.5 * k + Math.sin(a) * 7.6 * k);
          }
          c.stroke();
        }
        c.restore();
      }
    },
    // нажатие на карте; true — разобрано (table-input.js)
    down(e, x, y) {
      if (e.button !== 0 || e.altKey || e.shiftKey || TS.spaceDown || (TS.player && !TS.netp) || !(TS.netp || TS.tool === 'select'))
        return false;
      const l = M.at(x, y);
      if (!l) return false;
      e.preventDefault();
      M.click(l);
      return true;
    },
    // горящие источники — для света и тени (table-vision.js)
    lit: () => TS.sc.lights.filter(l => !l.off),
    click(l) {
      if (TS.netp) {
        if (Net.has('zone')) Net.send('zone', { id: 'lamp:' + l.id, sid: TS.sc.id });
        return;
      }
      set(l, !l.off);
      done();
    },
    // просьба игрока: e.charId — его персонаж
    netGo(e) {
      const l = TS.sc.lights.find(q => q.id === String(e.id).slice(5)),
        own = c => !!c && (c === e.charId || (G$.Pets && G$.Pets.mineId(c, e.charId))),
        L = TS.sc.tokens.filter(t => !t.hidden && e.charId && own(t.charId));
      if (!l || !l.sw || TS.sc.paused) return;
      if (!L.some(t => near(t, l) || (l.sw === 'see' && sees(t, l))))
        return toast(`${e.name || 'Игрок'} тянется к светильнику, но отсюда не достать`);
      set(l, !l.off);
      done();
      toast(`${e.name || 'Игрок'} ${l.off ? 'гасит' : 'зажигает'} свет`);
    },
    html: l =>
      HTM`<div class="grid2 small"><label class="chk"><input type="checkbox" data-tlsw="on"${l.off ? '' : ' checked'}><span>Горит</span></label>\
        <label class="f" data-tip="На светильнике появится значок-лампа: щелчок гасит и зажигает">Переключает<select data-tlsw="sw">${WHO.map(
          ([k, n]) => `<option value="${k}"${(l.sw || '') === k ? ' selected' : ''}>${n}</option>`
        ).join('')}</select></label></div>`,
  };
  document.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.tlsw;
    if (!k || !TS.selLight || TS.player) return;
    for (const l of group()) {
      if (k === 'on') set(l, !e.target.checked);
      else if (e.target.value) l.sw = e.target.value;
      else delete l.sw;
    }
    done();
  });
  return M;
}
export { makeLightSw, lampOpt };
