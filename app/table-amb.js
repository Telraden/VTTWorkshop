import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, esc, icon, toast, uid } from './util.js';
// Стол: звуки на карте (как источники звука в Foundry). У звука место, радиус в клетках, громкость и файл; чем дальше
// слушатель, тем тише (линейно до нуля на краю радиуса); стены и закрытые двери могут глушить звук совсем.
// Слушатель — выбранный токен; без него — токены персонажей (берется самый громкий); без них — центр экрана.
// В сцене: sc.sounds = [{ id, name, x, y, r, vol, fid, walls, off }]. Играет звук модуль sound.js (канал «Обстановка»).
// T — доступ к состоянию и функциям стола. VTT Workshop © Sardor Isakhodjaev
function makeAmb(T) {
  const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
  const list = (sc = TS.sc) => (sc && sc.sounds) || [];
  // пересекаются ли отрезки a–b и c–d
  function cross(ax, ay, bx, by, cx, cy, dx, dy) {
    const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d,
      u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
    return t > 0 && t < 1 && u >= 0 && u <= 1;
  }
  // звук глушат стены, окна, закрытые двери и рисунки-преграды; открытая дверь и невидимая стена — нет
  function blocked(ax, ay, bx, by, sc = TS.sc) {
    for (const w of sc.walls || []) {
      if ((w.door && w.open) || w.kind === 'invis') continue;
      if (cross(ax, ay, bx, by, w.x1, w.y1, w.x2, w.y2)) return true;
    }
    for (const d of sc.drawings || [])
      if (d.blocks) for (const [x1, y1, x2, y2] of T.outlineSegs(d)) if (cross(ax, ay, bx, by, x1, y1, x2, y2)) return true;
    return false;
  }
  // громкость звука s в точке (x, y): 0…1
  function volAt(s, x, y, sc = TS.sc) {
    if (!s || s.off) return 0;
    const R = (Number(s.r) || 0) * sc.grid.size,
      d = Math.hypot(x - s.x, y - s.y);
    if (!(R > 0) || d >= R) return 0;
    if (s.walls !== false && blocked(x, y, s.x, s.y, sc)) return 0;
    return clamp(s.vol ?? 0.8) * (1 - d / R);
  }
  // точки, откуда слушают
  function ears() {
    const sc = TS.sc;
    if (TS.sel && !TS.sel.party && sc.tokens.includes(TS.sel)) return [T.tc(TS.sel)];
    const P = sc.tokens.filter(t => (t.charId || t.pc) && !t.hidden && !t.party);
    return P.length ? P.map(t => T.tc(t)) : [T.viewCenter()];
  }
  // что слышно сейчас: [{ id, fid, vol }]
  function heard() {
    if (!TS.sc) return [];
    const E = ears();
    return list()
      .map(s => ({ id: s.id, fid: s.fid, vol: Math.max(0, ...E.map(([x, y]) => volAt(s, x, y))) }))
      .filter(x => x.vol > 0);
  }
  // передать звуковому модулю, что должно играть; вне стола и в окне игроков — тишина
  let last = '';
  function tick() {
    const S = G$.Sound;
    if (!S || !S.ambSet || TS.player) return;
    const on = TS.root && TS.root.isConnected && TS.sc && document.querySelector('.tb'),
      L = on && !TS.ambMute ? heard() : [],
      key = L.map(x => `${x.id}:${x.fid}:${x.vol.toFixed(2)}`).join('|');
    if (key === last) return;
    last = key;
    S.ambSet(L);
  }
  if (!makeAmb._on) {
    makeAmb._on = true;
    setInterval(tick, 400);
  }
  const at = (x, y) => [...list()].reverse().find(s => Math.hypot(x - s.x, y - s.y) < 16 / TS.view.s);
  // ---------- мышь (инструмент «Звуки») ----------
  function down(e, x, y) {
    const s = at(x, y);
    if (e.button === 2) {
      if (s) drop(s);
      return;
    }
    if (s) {
      TS.selSnd = s;
      TS.drag = { snd: s, ox: x - s.x, oy: y - s.y };
    } else {
      const F = (G$.Sound && G$.Sound.files) || [],
        n = {
          id: uid(),
          name: 'Звук ' + (list().length + 1),
          x,
          y,
          r: 6,
          vol: 0.8,
          fid: (TS.selSnd && TS.selSnd.fid) || (F[0] || {}).id || '',
          walls: true,
        };
      TS.sc.sounds = [...list(), n];
      TS.selSnd = n;
      T.save();
      if (!n.fid) toast('Звук поставлен. Выбери для него файл во вкладке «Выбранное» справа');
    }
    TS.sel = TS.selLight = TS.selDraw = TS.selWall = null;
    if (T.side) T.side.show('token', { keepFold: true });
    T.panel();
    T.draw();
    tick();
  }
  function move(d, x, y) {
    d.snd.x = x - d.ox;
    d.snd.y = y - d.oy;
    d.moved = true;
    T.draw();
  }
  function up(d) {
    if (d.moved) T.save();
    tick();
  }
  function drop(s) {
    TS.sc.sounds = list().filter(x => x !== s);
    if (TS.selSnd === s) TS.selSnd = null;
    T.save();
    T.panel();
    T.draw();
    tick();
  }
  // ---------- отрисовка (только у ведущего) ----------
  function draw() {
    if (TS.player || !list().length) return;
    const c = TS.ctx,
      k = 1 / TS.view.s,
      show = TS.tool === 'sound';
    c.save();
    for (const s of list()) {
      const sel = s === TS.selSnd && show,
        R = (Number(s.r) || 0) * T.cell();
      c.globalAlpha = s.off ? 0.4 : 1;
      if (show || sel) {
        c.setLineDash([8 * k, 6 * k]);
        c.strokeStyle = sel ? '#5ee8dc' : 'rgba(95,180,255,.55)';
        c.lineWidth = (sel ? 2 : 1.2) * k;
        c.beginPath();
        c.arc(s.x, s.y, R, 0, 7);
        c.stroke();
        c.setLineDash([]);
        if (sel) {
          c.fillStyle = 'rgba(63,214,198,.06)';
          c.fill();
        }
      }
      // значок: кружок с тремя дугами
      c.fillStyle = 'rgba(8,18,26,.88)';
      c.strokeStyle = sel ? '#ffffff' : '#7fd4ff';
      c.lineWidth = 1.6 * k;
      c.beginPath();
      c.arc(s.x, s.y, 11 * k, 0, 7);
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(s.x - 3 * k, s.y, 2.2 * k, 0, 7);
      c.fillStyle = sel ? '#ffffff' : '#7fd4ff';
      c.fill();
      for (const r of [5, 8]) {
        c.beginPath();
        c.arc(s.x - 3 * k, s.y, r * k, -0.8, 0.8);
        c.stroke();
      }
    }
    c.restore();
  }
  // ---------- панель выбранного звука ----------
  function panelHTML() {
    const s = TS.selSnd;
    if (!s || !list().includes(s)) return '';
    const F = (G$.Sound && G$.Sound.files) || [],
      E = ears(),
      v = Math.max(0, ...E.map(([x, y]) => volAt(s, x, y)));
    return HTM`<h3>${icon('u-sound-on')} Звук на карте</h3>\
      <label class="f">Название<input data-tsn="name" value="${esc(s.name || '')}"></label>\
      <label class="f">Файл<select data-tsn="fid"><option value="">— выбрать файл —</option>${F.map(
        f => `<option value="${f.id}"${f.id === s.fid ? ' selected' : ''}>${esc(f.name)}</option>`
      ).join('')}</select></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tsnd="file" title="Добавить свои файлы: mp3, ogg, wav, flac, m4a">${icon('u-upload')}Добавить файл…</button></div>\
      <div class="grid2 small"><label class="f" title="Дальше этого расстояния звук не слышен">Радиус, клеток<input type="number" min="0.5" step="0.5" data-tsn="r" value="${Number(s.r) || 0}"></label>\
      <label class="f" title="Громкость у самого источника; к краю радиуса звук затихает до нуля">Громкость <output>${Math.round(clamp(s.vol ?? 0.8) * 100)}%</output><input type="range" min="0" max="1" step="0.05" data-tsn="vol" value="${clamp(s.vol ?? 0.8)}"></label></div>\
      <label class="chk" title="За стеной, окном или закрытой дверью звук не слышен. Без галочки стены звуку не мешают"><input type="checkbox" data-tsn="walls"${s.walls !== false ? ' checked' : ''}><span>Стены глушат звук</span></label>\
      <label class="chk"><input type="checkbox" data-tsn="off"${s.off ? ' checked' : ''}><span>Выключен</span></label>\
      <p class="small muted" data-tsnow="1">Сейчас слышно: ${Math.round(v * 100)}%. Слушает выбранный токен; без него — персонажи на сцене.</p>\
      <div class="row gap"><button type="button" class="btn danger sm" data-tsnd="del">${icon('delete')}Убрать</button></div>`;
  }
  function onField(t) {
    const k = t.dataset.tsn,
      s = TS.selSnd;
    if (!k || !s) return false;
    if (k === 'walls' || k === 'off') s[k] = t.checked;
    else if (k === 'r') s.r = Math.max(0.5, Number(t.value) || 0.5);
    else if (k === 'vol') {
      s.vol = clamp(t.value);
      const o = t.closest('label').querySelector('output');
      if (o) o.textContent = Math.round(s.vol * 100) + '%';
    } else s[k] = t.value;
    T.save();
    T.draw();
    tick();
    // строка «Сейчас слышно» обновляется на месте
    const now = TS.root && TS.root.querySelector('[data-tsnow]');
    if (now) {
      const v = Math.max(0, ...ears().map(([x, y]) => volAt(s, x, y)));
      now.textContent = `Сейчас слышно: ${Math.round(v * 100)}%. Слушает выбранный токен; без него — персонажи на сцене.`;
    }
    return true;
  }
  async function onClick(b) {
    const k = b.dataset.tsnd;
    if (!k) return false;
    if (k === 'del' && TS.selSnd) drop(TS.selSnd);
    if (k === 'file' && G$.Sound) {
      const ids = await G$.Sound.pickFiles();
      if (ids.length && TS.selSnd) {
        TS.selSnd.fid = ids[0];
        T.save();
      }
      T.panel();
      tick();
    }
    if (k === 'mute') {
      TS.ambMute = !TS.ambMute;
      T.setTool(TS.tool);
      tick();
    }
    return true;
  }
  const subBar = tip =>
    HTM`<button type="button" class="tb-ib wide${TS.ambMute ? ' on' : ''}" data-tsnd="mute" title="Звуки карты: выключить или включить у себя">${icon(TS.ambMute ? 'u-sound-off' : 'u-sound-on')}<span>${TS.ambMute ? 'Звуки карты выключены' : 'Звуки карты включены'}</span></button>` +
    tip(
      'Щелчок по карте ставит звук, щелчок по значку — выбрать и перетащить, Delete — убрать. Файл, радиус и громкость — во вкладке «Выбранное» справа. Чем дальше слушатель, тем тише; стены могут глушить звук.'
    );
  return { list, volAt, blocked, ears, heard, tick, down, move, up, drop, draw, panelHTML, onField, onClick, subBar, at };
}
export { makeAmb };
