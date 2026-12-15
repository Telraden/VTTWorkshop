import { G$ } from './reg.js';
import { cvFont, esc } from './util.js';
import { Conds } from './conds.js';
import { TS, layerOf, netOwn, pickable, myChar } from './table-state.js';
import { MAN } from './combat.js';
import { Doors } from './table-doors.js';
import { TableProps } from './table-props.js';
import { floorTex, wallTex, pattern } from './wall-mats.js';
import { sideColor } from './token-side.js';
import { Facing } from './table-facing.js';
// Отрисовка стола: сцена, рисунки, сетка, токены и их полоски.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
// цвет метки: #rrggbb → [r, g, b]; чужое значение — бирюзовый
const rgbOf = h => (/^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : [52, 214, 200]);
function makeDraw(T) {
  // ---------- отрисовка ----------
  // draw() только просит кадр: десяток вызовов за одно событие мыши дают одну перерисовку
  let drawQ = 0;
  // надпись «Пауза» поверх стола (в экранных точках): у игроков крупно, у ведущего — напоминанием
  function drawPause() {
    if (!TS.sc || !TS.sc.paused || !TS.cv) return;
    const c = TS.ctx,
      W = TS.cv.width,
      H = TS.cv.height;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const big = TS.player || TS.netp,
      fs = Math.round((big ? 44 : 20) * (W / Math.max(1, TS.cv.getBoundingClientRect().width)));
    c.font = `700 ${fs}px ${cvFont()}`;
    const txt = 'Пауза',
      tw = c.measureText(txt).width,
      y = big ? H / 2 : fs * 2.2;
    c.fillStyle = 'rgba(4,19,18,.72)';
    c.fillRect(W / 2 - tw / 2 - fs * 0.6, y - fs * 1.05, tw + fs * 1.2, fs * 1.5);
    c.fillStyle = '#5ee8dc';
    c.fillText(txt, W / 2 - tw / 2, y);
    c.restore();
  }
  function draw() {
    // новая сцена: запомнить исходное состояние для отмены, пока ее еще не меняли
    if (TS.sc && !TS.player && (!TS.hist || TS.hist.sid !== TS.sc.id)) {
      TS.selWall = null;
      T.histNote();
    }
    if (drawQ) return;
    drawQ = requestAnimationFrame(() => {
      drawQ = 0;
      drawNow();
    });
  }
  let viewR = null;
  function drawNow() {
    if (!TS.cv || !TS.sc) return;
    const W = TS.cv.clientWidth,
      H = TS.cv.clientHeight,
      dpr = window.devicePixelRatio || 1;
    if (TS.cv.width !== W * dpr || TS.cv.height !== H * dpr) {
      TS.cv.width = W * dpr;
      TS.cv.height = H * dpr;
    }
    TS.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    TS.ctx.fillStyle = '#05080a';
    TS.ctx.fillRect(0, 0, W, H);
    TS.ctx.setTransform(dpr * TS.view.s, 0, 0, dpr * TS.view.s, dpr * TS.view.x, dpr * TS.view.y);
    // видимая часть сцены в координатах сцены: токены за краем экрана не рисуются (drawToken)
    viewR = [-TS.view.x / TS.view.s, -TS.view.y / TS.view.s, (W - TS.view.x) / TS.view.s, (H - TS.view.y) / TS.view.s];
    TS.ctx.fillStyle = TS.sc.bg || '#0d1418';
    TS.ctx.fillRect(0, 0, TS.sc.w, TS.sc.h);
    const m = TS.sc.map && T.img(TS.sc.map);
    if (m) TS.ctx.drawImage(m, 0, 0, TS.sc.w, TS.sc.h);
    drawGrid();
    // высоты рельефа цветом, пока выбрана кисть «Рельеф» (terrain-table.js)
    if (T.ter) T.ter.under();
    drawDrawings();
    drawWallTex();
    T.drawRubble(TS.ctx, TS.sc);
    (TS.sc.templates || []).forEach(t => T.drawTpl(t, false));
    T.fx.under();
    if (!TS.player) {
      // стены и свет видит только ведущий
      // выбранные стены: одна или группа (Shift+щелчок, table-input.js)
      const wSel = new Set(TS.selWall ? ((TS.selWalls || []).includes(TS.selWall) ? TS.selWalls : [TS.selWall]) : []);
      for (const w of TS.sc.walls) {
        const low = w.b != null || w.t != null,
          k = 1 / TS.view.s;
        // вид стены цветом и штрихом: окно — голубой короткий штрих, невидимая — редкие точки, тайная дверь — синий штрих
        TS.ctx.strokeStyle = wSel.has(w)
          ? '#ffffff'
          : w.door
            ? w.open
              ? '#4cc98a'
              : w.secret
                ? '#5a8dff'
                : '#eaf6ff'
            : w.kind === 'window'
              ? '#7fd4ff'
              : w.kind === 'invis'
                ? '#5fb4ff'
                : low
                  ? '#4fb6e8'
                  : '#8f86ff';
        TS.ctx.lineWidth = (wSel.has(w) ? 6 : w.kind === 'invis' ? 2.5 : 4) / TS.view.s;
        TS.ctx.setLineDash(
          w.door
            ? w.secret
              ? [9 * k, 4 * k]
              : []
            : w.kind === 'window'
              ? [5 * k, 4 * k]
              : w.kind === 'invis'
                ? [2 * k, 7 * k]
                : low
                  ? [10 * k, 5 * k]
                  : []
        );
        TS.ctx.beginPath();
        if (w.door) {
          // дверь: створка на петле поворачивается при открытии; проем открытой двери — тонким пунктиром
          const [a, b, c2, d2] = Doors.leaf(w);
          TS.ctx.moveTo(a, b);
          TS.ctx.lineTo(c2, d2);
          TS.ctx.stroke();
          if (Doors.angle(w) > 0.05) {
            TS.ctx.save();
            TS.ctx.globalAlpha = 0.35;
            TS.ctx.lineWidth = 1.5 / TS.view.s;
            TS.ctx.setLineDash([4 * k, 4 * k]);
            TS.ctx.beginPath();
            TS.ctx.moveTo(w.x1, w.y1);
            TS.ctx.lineTo(w.x2, w.y2);
            TS.ctx.stroke();
            TS.ctx.restore();
          }
        } else {
          TS.ctx.moveTo(w.x1, w.y1);
          TS.ctx.lineTo(w.x2, w.y2);
          TS.ctx.stroke();
        }
        TS.ctx.setLineDash([]);
      }
      // высота стен подписью посередине (как в Wall Height): в режиме стен и у выбранной
      if (TS.tool === 'walls' || TS.selWall) {
        const k = 1 / TS.view.s;
        TS.ctx.font = `600 ${12 * k}px Roboto, sans-serif`;
        TS.ctx.textAlign = 'center';
        for (const w of TS.sc.walls) {
          if (w.b == null && w.t == null) continue;
          const s = `${w.b ?? '…'}–${w.t ?? '…'}`,
            mx = (w.x1 + w.x2) / 2,
            my = (w.y1 + w.y2) / 2,
            tw = TS.ctx.measureText(s).width + 8 * k;
          TS.ctx.fillStyle = 'rgba(8,18,26,.85)';
          TS.ctx.fillRect(mx - tw / 2, my - 9 * k, tw, 17 * k);
          TS.ctx.fillStyle = '#bfe6f7';
          TS.ctx.fillText(s, mx, my + 4 * k);
        }
      }
      // выбранные источники: один или группа — белым с бирюзовым кольцом
      const lSel = new Set(TS.selLight ? ((TS.selLights || []).includes(TS.selLight) ? TS.selLights : [TS.selLight]) : []);
      for (const l of TS.sc.lights) {
        TS.ctx.fillStyle = lSel.has(l) ? '#ffffff' : '#eaf6ff';
        TS.ctx.beginPath();
        TS.ctx.arc(l.x, l.y, 9 / TS.view.s, 0, 7);
        TS.ctx.fill();
        if (lSel.has(l)) {
          TS.ctx.strokeStyle = '#5ee8dc';
          TS.ctx.lineWidth = 2.5 / TS.view.s;
          TS.ctx.beginPath();
          TS.ctx.arc(l.x, l.y, 13 / TS.view.s, 0, 7);
          TS.ctx.stroke();
        }
        TS.ctx.strokeStyle = 'rgba(120,200,255,.35)';
        TS.ctx.lineWidth = 1 / TS.view.s;
        TS.ctx.beginPath();
        TS.ctx.arc(l.x, l.y, (Number(l.dim) || 0) * T.cell(), 0, 7);
        TS.ctx.stroke();
      }
      // звуки на карте: значок и радиус
      if (T.amb) T.amb.draw();
    }
    // нижний этаж просвечивает: токены этажа ниже рисуются бледными (только у ведущего)
    if (!TS.player && TS.ui.below) {
      const lo = T.floorNext(-1);
      if (lo) {
        TS.ctx.save();
        TS.ctx.globalAlpha = 0.3;
        for (const t of lo.tokens) drawToken(t);
        TS.ctx.restore();
      }
    }
    drawAuras();
    T.travel.drawRoutes();
    attachFollow();
    splats();
    reachRings();
    drawTurnStart();
    bossBar();
    // слои: токены слоя карты — под остальными, слоя ведущего — только у ведущего, передний план — над всеми
    const lay = t => layerOf(t, true);
    for (const t of TS.sc.tokens) if (lay(t) === 'map' && (!TS.player || !t.hidden)) drawToken(t);
    for (const t of TS.sc.tokens) {
      const L = lay(t);
      if (L === 'tok' && (!TS.player || t.charId || t.pc || t.party)) drawToken(t);
      else if (L === 'gm' && !TS.player) {
        TS.ctx.save();
        TS.ctx.globalAlpha = 0.5;
        drawToken(t);
        TS.ctx.restore();
      }
    }
    // зоны с затемнением внутри (пещера на открытой карте): темная заливка по контуру
    for (const z of TS.sc.drawings || []) {
      const a = Number(z.zdark) || 0;
      if (!a || z.type === 'text') continue;
      const P = T.shapePts(z).pts;
      if (P.length < 3) continue;
      TS.ctx.save();
      TS.ctx.fillStyle = `rgba(0,0,0,${TS.player ? a : a * 0.7})`;
      TS.ctx.beginPath();
      P.forEach(([x, y], i) => (i ? TS.ctx.lineTo(x, y) : TS.ctx.moveTo(x, y)));
      TS.ctx.closePath();
      TS.ctx.fill();
      TS.ctx.restore();
    }
    const fore = () => {
      drawDrawings(true);
      for (const t of TS.sc.tokens) if (lay(t) === 'fore' && (!TS.player || !t.hidden)) drawToken(t);
    };
    if (!TS.player) fore();
    // разведанное копится, даже когда ведущий не смотрит туман: иначе в сохранение ушла бы старая канва
    // (когда туман не показан, считаем с задержкой, чтобы не тормозить перетаскивание)
    const fogOn = T.fogOn(),
      fogShown = fogOn && (TS.player || TS.gmFog || TS.preview);
    if (fogOn && TS.dirtyVis) {
      if (fogShown) {
        T.computeVis();
        // у игроков лента хода зависит от видимости — перестраивается после пересчета
        if (TS.player && TS.plEl) T.ribbon(TS.plEl);
      } else {
        clearTimeout(TS.visT);
        TS.visT = setTimeout(() => TS.sc && T.fogOn() && TS.dirtyVis && T.computeVis(), 300);
      }
    }
    if (fogShown) {
      TS.ctx.globalAlpha = TS.player || TS.preview ? 1 : 0.55;
      TS.ctx.drawImage(TS.fogC, 0, 0, TS.sc.w, TS.sc.h);
      TS.ctx.globalAlpha = 1;
      // цветовое зрение (table-vision.js, buildMono): серая картинка там, где видно только темным зрением; холодный оттенок у ночного
      if (TS.monoC) {
        TS.ctx.globalCompositeOperation = 'saturation';
        TS.ctx.globalAlpha = TS.player || TS.preview ? 1 : 0.8;
        TS.ctx.drawImage(TS.monoC, 0, 0, TS.sc.w, TS.sc.h);
        TS.ctx.globalCompositeOperation = 'source-over';
        if (TS.coolC) TS.ctx.drawImage(TS.coolC, 0, 0, TS.sc.w, TS.sc.h);
        TS.ctx.globalAlpha = 1;
      }
    } else if (!fogOn) {
      // зрение и туман выключены, а темнота есть: только затемнение, свет его снимает (у ведущего — слабее)
      const TV = G$.TableVision,
        dk = TV && TV.darkOnly && TV.darkOnly();
      if (dk) {
        TS.ctx.globalAlpha = TS.player || TS.preview ? 1 : 0.6;
        TS.ctx.drawImage(dk, 0, 0, TS.sc.w, TS.sc.h);
        TS.ctx.globalAlpha = 1;
      }
    }
    if (TS.player)
      for (const t of TS.sc.tokens.filter(t => !t.hidden && layerOf(t, true) === 'tok' && (t.charId || t.pc || !fogOn || seesToken(t))))
        drawToken(t, true); // токены поверх тумана, если их видно
    if (TS.player) fore();
    T.vfxDraw();
    drawDoorMarks();
    // наведение эффекта: пунктир от источника до мыши
    if (TS.drag && TS.drag.vfx && TS.drag.mx != null) {
      const k = 1 / TS.view.s;
      TS.ctx.save();
      TS.ctx.strokeStyle = 'rgba(234,246,255,.8)';
      TS.ctx.lineWidth = 2 * k;
      TS.ctx.setLineDash([7 * k, 5 * k]);
      TS.ctx.beginPath();
      TS.ctx.moveTo(TS.drag.x, TS.drag.y);
      TS.ctx.lineTo(TS.drag.mx, TS.drag.my);
      TS.ctx.stroke();
      TS.ctx.restore();
    }
    T.fx.over();
    T.fog.drawCursor();
    if (T.ter) T.ter.cursor();
    // зажатый Alt (как в Foundry): у ведущего подсвечиваются все токены с именами, скрытые — пунктиром
    if (TS.altHi && !TS.player) {
      const c = TS.ctx,
        k = 1 / TS.view.s;
      c.save();
      c.font = `600 ${13 * k}px Roboto, sans-serif`;
      c.textAlign = 'center';
      for (const t of TS.sc.tokens) {
        const [x, y] = T.tc(t),
          r = (t.size * T.cell()) / 2;
        c.setLineDash(t.hidden ? [6 * k, 4 * k] : []);
        c.strokeStyle = t.charId || t.pc ? '#3fd6c6' : '#7fb4ff';
        c.lineWidth = 3 * k;
        c.beginPath();
        c.arc(x, y, r + 2 * k, 0, 7);
        c.stroke();
        const nm = t.name || 'Токен',
          w = c.measureText(nm).width + 10 * k;
        c.setLineDash([]);
        c.fillStyle = 'rgba(8,18,26,.85)';
        c.fillRect(x - w / 2, y + r + 4 * k, w, 18 * k);
        c.fillStyle = '#e6f3f7';
        c.fillText(nm, x, y + r + 17 * k);
      }
      c.restore();
    }
    // путь токена считается с трудной местностью; обычная линейка — по прямой
    if (TS.measure)
      T.drawTpl({ shape: TS.drag && TS.drag.tok ? 'line' : TS.mShape, pts: TS.measure, path: !!(TS.drag && TS.drag.tok) }, true);
    // рамка выбора нескольких токенов
    if (TS.drag && TS.drag.box) {
      const [x1, y1, x2, y2] = TS.drag.box;
      TS.ctx.fillStyle = 'rgba(94,232,220,.08)';
      TS.ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      TS.ctx.strokeStyle = '#5ee8dc';
      TS.ctx.lineWidth = 1.5 / TS.view.s;
      TS.ctx.setLineDash([6 / TS.view.s, 4 / TS.view.s]);
      TS.ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      TS.ctx.setLineDash([]);
    }
    if (TS.wallStart && TS.drag && TS.drag.cur) {
      TS.ctx.strokeStyle = '#8f86ff';
      TS.ctx.lineWidth = 3 / TS.view.s;
      TS.ctx.beginPath();
      TS.ctx.moveTo(TS.wallStart[0], TS.wallStart[1]);
      TS.ctx.lineTo(TS.drag.cur[0], TS.drag.cur[1]);
      TS.ctx.stroke();
    }
    if (TS.beam) {
      // вспышка-луч от атакующего к цели (по мотивам Sequencer): гаснет за 0,7 с
      const a = Math.max(0, 1 - (Date.now() - TS.beam.t) / 700);
      if (a > 0) {
        TS.ctx.strokeStyle = TS.beam.hit ? `rgba(143,134,255,${a})` : `rgba(160,176,190,${a})`;
        TS.ctx.lineWidth = (2 + 4 * a) / TS.view.s;
        TS.ctx.beginPath();
        TS.ctx.moveTo(TS.beam.a[0], TS.beam.a[1]);
        TS.ctx.lineTo(
          TS.beam.a[0] + (TS.beam.b[0] - TS.beam.a[0]) * Math.min(1, (1 - a) * 3),
          TS.beam.a[1] + (TS.beam.b[1] - TS.beam.a[1]) * Math.min(1, (1 - a) * 3)
        );
        TS.ctx.stroke();
        // попадание: когда луч долетел — расходящееся кольцо на цели
        if (TS.beam.hit && a < 0.67) {
          const k = (0.67 - a) / 0.67;
          TS.ctx.strokeStyle = `rgba(120,220,255,${0.9 * (1 - k)})`;
          TS.ctx.lineWidth = (3 * (1 - k) + 1) / TS.view.s;
          TS.ctx.beginPath();
          TS.ctx.arc(TS.beam.b[0], TS.beam.b[1], T.cell() * (0.2 + 0.9 * k), 0, 7);
          TS.ctx.stroke();
        }
        requestAnimationFrame(draw);
      } else TS.beam = null;
    }
    if (TS.marks && TS.marks.length) {
      const now = Date.now();
      TS.marks = TS.marks.filter(m => now - m.t < 2500);
      for (const m of TS.marks) {
        if (m.sid && TS.sc && m.sid !== TS.sc.id) continue;
        const a = Math.max(0, 1 - (now - m.t) / 2500),
          [r, g, b] = rgbOf(m.color),
          s = TS.view.s,
          c = TS.ctx;
        c.lineWidth = 4 / s;
        for (const k of [0, 0.35]) {
          const f = Math.min(1, ((now - m.t) / 1200 + k) % 1);
          c.strokeStyle = `rgba(${r},${g},${b},${a * (1 - f)})`;
          c.beginPath();
          c.arc(m.x, m.y, f * 90 + 8, 0, 7);
          c.stroke();
        }
        c.fillStyle = `rgba(${r},${g},${b},${a})`;
        c.beginPath();
        c.arc(m.x, m.y, 6 / s, 0, 7);
        c.fill();
        if (m.name) {
          const fs = 13 / s;
          c.font = `600 ${fs}px Roboto, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          const tw = c.measureText(m.name).width + 12 / s,
            y = m.y - 34 / s;
          c.fillStyle = `rgba(6,16,26,${0.85 * a})`;
          c.fillRect(m.x - tw / 2, y - fs * 0.75, tw, fs * 1.5);
          c.fillStyle = `rgba(${r},${g},${b},${a})`;
          c.fillText(m.name, m.x, y);
        }
      }
      if (TS.marks.length) requestAnimationFrame(draw);
    }
    if (TS.pingAt) {
      const a = Math.max(0, 1 - (Date.now() - TS.pingAt.t) / 1500);
      if (a > 0) {
        const [pr, pg, pb] = rgbOf(TS.pingAt.color || '#34d6c8');
        TS.ctx.strokeStyle = `rgba(${pr},${pg},${pb},${a})`;
        TS.ctx.lineWidth = 4 / TS.view.s;
        TS.ctx.beginPath();
        TS.ctx.arc(TS.pingAt.x, TS.pingAt.y, (1 - a) * 120 + 10, 0, 7);
        TS.ctx.stroke();
        requestAnimationFrame(draw);
      } else TS.pingAt = null;
    }
    drawPause();
    T.fx.kick();
  }

  // стены с материалом — картинкой материала (assets/walls/<материал>.webp), видны всем как часть карты.
  // Толщина — по стене (дюймы; клетка — ярд), но не тоньше 6 точек. Нет картинки — ничего не рисуется (как раньше)
  function drawWallTex() {
    const c = TS.ctx,
      cl = T.cell();
    for (const w of TS.sc.walls || []) {
      if (!w.mat || w.kind === 'invis' || (w.door && w.open)) continue;
      const im = wallTex(w.mat);
      if (!im) continue;
      const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1),
        th = Math.max(6, ((Number(w.thick) || 6) / 36) * cl);
      c.save();
      c.translate(w.x1, w.y1);
      c.rotate(Math.atan2(w.y2 - w.y1, w.x2 - w.x1));
      const p = pattern(c, im),
        k = th / im.height;
      if (p.setTransform) p.setTransform(new DOMMatrix().scale(k, k));
      c.fillStyle = p;
      c.fillRect(0, -th / 2, L, th);
      c.restore();
    }
  }
  function drawShape(d, preview) {
    // разбитый объект карты: бледнее и пунктиром (обзор больше не закрывает)
    if (d.broken && !preview) {
      TS.ctx.save();
      TS.ctx.globalAlpha *= 0.45;
      TS.ctx.setLineDash([6 / TS.view.s, 5 / TS.view.s]);
      drawShape({ ...d, broken: false }, false);
      TS.ctx.restore();
      return;
    }
    TS.ctx.save();
    if (d.gm) TS.ctx.globalAlpha = 0.55;
    TS.ctx.strokeStyle = d.color;
    TS.ctx.fillStyle = d.color;
    TS.ctx.lineWidth = d.width;
    TS.ctx.lineCap = 'round';
    TS.ctx.lineJoin = 'round';
    if (d.type === 'text') {
      TS.ctx.font = `600 ${d.size || 28}px ${cvFont()}`;
      TS.ctx.textBaseline = 'top';
      TS.ctx.fillText(d.text || 'Текст', d.pts[0][0], d.pts[0][1]);
    } else {
      const { pts, closed } = T.shapePts(d);
      if (pts.length) {
        TS.ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? TS.ctx.lineTo(x, y) : TS.ctx.moveTo(x, y)));
        if (closed) TS.ctx.closePath();
        // покрытие пола (доски, камень, трава…): картинка assets/floors/<вид>.webp узором; нет картинки — цвет заливки
        const fl = d.pat && closed && floorTex(d.pat);
        if (fl) {
          TS.ctx.save();
          // плитка пола — 2 × 2 клетки сцены
          const pt = pattern(TS.ctx, fl),
            k = (2 * T.cell()) / fl.width;
          if (pt.setTransform) pt.setTransform(new DOMMatrix().scale(k, k));
          TS.ctx.fillStyle = pt;
          TS.ctx.fill();
          TS.ctx.restore();
        } else if ((d.fill || d.pat) && closed) {
          TS.ctx.globalAlpha *= 0.35;
          TS.ctx.fill();
          TS.ctx.globalAlpha = d.gm ? 0.55 : 1;
        }
        TS.ctx.stroke();
      }
    }
    if (!TS.player && d.blocks) {
      const { pts } = T.shapePts(d);
      TS.ctx.setLineDash([6 / TS.view.s, 6 / TS.view.s]);
      TS.ctx.strokeStyle = '#8f86ff';
      TS.ctx.lineWidth = 2 / TS.view.s;
      TS.ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? TS.ctx.lineTo(x, y) : TS.ctx.moveTo(x, y)));
      if (T.shapePts(d).closed) TS.ctx.closePath();
      TS.ctx.stroke();
      TS.ctx.setLineDash([]);
    }
    // трудная местность: синий пунктир у ведущего
    if (!TS.player && d.rough && d.type !== 'text') {
      const { pts, closed } = T.shapePts(d);
      TS.ctx.setLineDash([3 / TS.view.s, 5 / TS.view.s]);
      TS.ctx.strokeStyle = '#4fb6e8';
      TS.ctx.lineWidth = 2 / TS.view.s;
      TS.ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? TS.ctx.lineTo(x, y) : TS.ctx.moveTo(x, y)));
      if (closed) TS.ctx.closePath();
      TS.ctx.stroke();
      TS.ctx.setLineDash([]);
    }
    if (d === TS.selDraw) {
      const b = bbox(d);
      TS.ctx.setLineDash([8 / TS.view.s, 5 / TS.view.s]);
      TS.ctx.strokeStyle = '#5ee8dc';
      TS.ctx.lineWidth = 2 / TS.view.s;
      TS.ctx.strokeRect(b[0] - 6, b[1] - 6, b[2] - b[0] + 12, b[3] - b[1] + 12);
      TS.ctx.setLineDash([]);
    }
    TS.ctx.restore();
  }
  function bbox(d) {
    if (d.type === 'text') {
      const n = (d.text || 'Текст').length * (d.size || 28) * 0.55;
      return [d.pts[0][0], d.pts[0][1], d.pts[0][0] + n, d.pts[0][1] + (d.size || 28)];
    }
    const P = T.shapePts(d).pts;
    return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
  }
  // рисунки слоя карты и ведущего (передний план — отдельно, над токенами); слой ведущего у ведущего — полупрозрачным
  // потолок (рисунок с флажком «Потолок»): у игрока пропадает, когда под ним стоит его токен или токен партии;
  // у ведущего — полупрозрачный, чтобы видеть комнату под ним
  const underRoof = d => {
    const S = T.shapePts(d);
    if (!S.closed || S.pts.length < 3) return false;
    return TS.sc.tokens.some(t => {
      if (t.hidden || !(t.pc || t.party || (t.charId && (!TS.netp || myChar(t.charId))))) return false;
      return T.inShape(d, ...T.tc(t));
    });
  };
  function drawDrawings(fore = false) {
    for (const d of TS.sc.drawings || []) {
      const L = layerOf(d, false);
      if ((L === 'fore') !== fore) continue;
      if (L === 'gm' && TS.player) continue;
      if (d.roof && d.type !== 'text' && (TS.player ? underRoof(d) : true)) {
        if (TS.player) continue;
        TS.ctx.save();
        TS.ctx.globalAlpha = TS.preview && !underRoof(d) ? 1 : 0.45;
        drawShape(d);
        TS.ctx.restore();
        continue;
      }
      if (L === 'gm') {
        TS.ctx.save();
        TS.ctx.globalAlpha = 0.55;
        drawShape(d);
        TS.ctx.restore();
      } else drawShape(d);
    }
    if (fore) return;
    if (TS.drag && TS.drag.shape) drawShape(TS.drag.shape, true);
    if (TS.drag && TS.drag.wshape) {
      TS.ctx.save();
      TS.ctx.strokeStyle = '#8f86ff';
      TS.ctx.lineWidth = 3 / TS.view.s;
      const P = wallShapePts(TS.drag.wshape);
      TS.ctx.beginPath();
      P.forEach(([x, y], i) => (i ? TS.ctx.lineTo(x, y) : TS.ctx.moveTo(x, y)));
      if (TS.drag.wshape.mode !== 'free') TS.ctx.closePath();
      TS.ctx.stroke();
      TS.ctx.restore();
    }
  }
  function wallShapePts(w) {
    if (w.mode === 'free') return w.pts;
    const [x1, y1] = w.a,
      [x2, y2] = w.b;
    if (w.mode === 'rect')
      return [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ];
    const r = Math.hypot(x2 - x1, y2 - y1),
      n = Math.max(12, Math.min(48, Math.round(r / 12)));
    return Array.from({ length: n }, (_, i) => [x1 + r * Math.cos((i * 2 * Math.PI) / n), y1 + r * Math.sin((i * 2 * Math.PI) / n)]);
  }
  function drawingAt(x, y) {
    const tol = 10 / TS.view.s;
    return [...(TS.sc.drawings || [])].reverse().find(d => {
      if (!pickable(d, false)) return false;
      const b = bbox(d);
      if (d.type === 'text' || (d.fill && T.shapePts(d).closed))
        return x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol;
      return T.outlineSegs(d).some(([x1, y1, x2, y2]) => {
        const dx = x2 - x1,
          dy = y2 - y1,
          L = dx * dx + dy * dy || 1,
          u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L));
        return Math.hypot(x - (x1 + u * dx), y - (y1 + u * dy)) < tol + d.width / 2;
      });
    });
  }
  // ауры токенов (по мотивам Token Auras): радиус от края токена в единицах сцены; круг или квадрат по клеткам.
  // Игрокам не видны ауры «только ведущему» и ауры скрытых токенов.
  function drawAuras() {
    const c = TS.ctx,
      px = T.cell() / (Number(TS.sc.grid.unit) || 1);
    for (const t of TS.sc.tokens) {
      if (!t.auras || (TS.player && t.hidden)) continue;
      const [x, y] = T.tc(t),
        half = ((Number(t.size) || 1) * T.cell()) / 2;
      for (const a of t.auras) {
        if (!a || !(a.r > 0) || (TS.player && a.who === 'gm')) continue;
        const R = half + a.r * px;
        c.save();
        c.globalAlpha = a.op ?? 0.25;
        c.fillStyle = a.color || '#3fbfd9';
        c.beginPath();
        if (a.sq) c.rect(x - R, y - R, 2 * R, 2 * R);
        else c.arc(x, y, R, 0, 7);
        c.fill();
        c.globalAlpha = Math.min(1, (a.op ?? 0.25) * 2.5);
        c.strokeStyle = a.color || '#3fbfd9';
        c.lineWidth = 2 / TS.view.s;
        c.stroke();
        c.restore();
      }
    }
  }
  // двери, отмеченные значком у игроков (настройка сцены «Двери видны игрокам значками»): тайные не отмечаются;
  // seen — только те, чью середину сейчас видно (так рисует окно игроков)
  function doorMarks(seen) {
    if (!TS.sc || TS.sc.doorMarks === false) return [];
    return TS.sc.walls.filter(w => w.door && !w.secret && (!seen || !T.fogOn() || seesPoint((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2)));
  }
  // значок двери под мышью (table-doors.js)
  const doorAt = (x, y) => Doors.at(x, y, seesPoint, T.fogOn());
  function drawDoorMarks() {
    Doors.draw(TS.ctx, seesPoint, T.fogOn());
    // створка еще поворачивается — следующий кадр
    if (Doors.busy()) requestAnimationFrame(() => T.draw());
  }
  // с рельефом сцены токен виден, если видна его макушка (table-vision.js seesTok), иначе — по карте видимости
  const seesToken = t => {
    const r = T.seesTok && TS.visC ? T.seesTok(t) : null;
    return r == null ? seesPoint(...T.tc(t)) : r;
  };
  function seesPoint(x, y) {
    // карта видимости еще не посчитана (новая сцена): при тумане чужое считается невидимым, иначе выдали бы засаду
    if (!TS.visC) return !T.fogOn();
    const W = TS.visC.width,
      H = TS.visC.height,
      px = Math.floor(x * TS.FK),
      py = Math.floor(y * TS.FK);
    // одно чтение всей карты видимости на пересчет: окно игроков проверяет каждый токен в каждом кадре
    if (!TS.visA || TS.visA.w !== W || TS.visA.h !== H) TS.visA = { w: W, h: H, d: TS.visC.getContext('2d').getImageData(0, 0, W, H).data };
    const A = TS.visA;
    if (px < 0 || py < 0 || px >= A.w || py >= A.h) return false;
    // слабый край (сумрак, гаснущее темное зрение) токен не выдает: нужна заметная видимость
    return A.d[(py * A.w + px) * 4 + 3] > 40;
  }
  function drawGrid() {
    const g = TS.sc.grid;
    if (g.type === 'none') return;
    TS.ctx.save();
    TS.ctx.globalAlpha = Number(g.alpha) || 0.2;
    TS.ctx.strokeStyle = g.color || '#fff';
    TS.ctx.lineWidth = 1 / TS.view.s;
    // сдвиг сетки под картинку карты (настройки сцены «Сдвиг сетки»); привязка токенов — по той же сетке (grid-snap.js)
    const ox = Number(g.ox) || 0,
      oy = Number(g.oy) || 0;
    if (ox || oy) TS.ctx.translate(ox, oy);
    TS.ctx.beginPath();
    if (g.type === 'hex') {
      const r = g.size / Math.sqrt(3),
        hw = g.size,
        hh = r * 1.5;
      // только клетки на экране: у большой сцены вся сетка — десятки тысяч линий в каждом кадре
      const vx0 = -TS.view.x / TS.view.s - ox,
        vy0 = -TS.view.y / TS.view.s - oy,
        vx1 = vx0 + (TS.cv.clientWidth || TS.sc.w) / TS.view.s,
        vy1 = vy0 + (TS.cv.clientHeight || TS.sc.h) / TS.view.s,
        r0 = Math.max(-1, Math.floor(vy0 / hh) - 1),
        r1 = Math.min(Math.ceil((TS.sc.h + hh) / hh), Math.ceil(vy1 / hh) + 1),
        c0 = Math.max(-1, Math.floor(vx0 / hw) - 1),
        c1 = Math.min(Math.ceil((TS.sc.w + hw) / hw), Math.ceil(vx1 / hw) + 1);
      for (let row = r0; row < r1; row++)
        for (let col = c0; col < c1; col++) {
          const cx = col * hw + (row % 2 ? hw / 2 : 0),
            cy = row * hh;
          for (let i = 0; i < 6; i++) {
            const a = Math.PI / 6 + (i * Math.PI) / 3,
              px = cx + r * Math.cos(a),
              py = cy + r * Math.sin(a);
            i ? TS.ctx.lineTo(px, py) : TS.ctx.moveTo(px, py);
          }
          TS.ctx.closePath();
        }
    } else {
      // со сдвигом — линии и слева и сверху от начала (сдвиг бывает и отрицательным)
      const x0 = -Math.ceil(ox / g.size) * g.size,
        y0 = -Math.ceil(oy / g.size) * g.size;
      for (let x = x0; x <= TS.sc.w - ox; x += g.size) {
        TS.ctx.moveTo(x, -oy);
        TS.ctx.lineTo(x, TS.sc.h - oy);
      }
      for (let y = y0; y <= TS.sc.h - oy; y += g.size) {
        TS.ctx.moveTo(-ox, y);
        TS.ctx.lineTo(TS.sc.w - ox, y);
      }
    }
    TS.ctx.stroke();
    TS.ctx.restore();
  }
  // полоса босса вверху стола (по мотивам bossbar): у токенов с отметкой «Босс»; игрок видит полосу без чисел
  let bossKey = '';
  function bossBar() {
    // над картой: блок холста задает координаты (корень стола их не задает)
    const root = TS.cv && TS.cv.parentElement;
    if (!root) return;
    const L = TS.sc.tokens.filter(t => t.boss && !(t.hidden && TS.player)),
      rows = L.map(t => {
        const b = tokenBars(t)[0];
        return { id: t.id, name: t.name || 'Босс', v: b ? Number(b.v) || 0 : null, max: b ? Number(b.max) || 0 : 0 };
      }),
      key = JSON.stringify([rows, !!TS.player]);
    let el = root.querySelector('.tb-boss');
    // блок могли перерисовать — тогда полосу ставим заново
    if (key === bossKey && (el || !rows.length)) return;
    bossKey = key;
    if (!rows.length) return el && el.remove();
    if (!el) {
      el = document.createElement('div');
      el.className = 'tb-boss';
      el.setAttribute('aria-label', 'Здоровье босса');
      root.appendChild(el);
    }
    el.innerHTML = rows
      .map(r => {
        const p = r.max ? Math.max(0, Math.min(100, (r.v / r.max) * 100)) : 100;
        return `<div class="tb-boss-r" data-boss="${esc(r.id)}"><b>${esc(r.name)}</b><span class="tb-boss-b"><i style="width:${p.toFixed(1)}%"></i></span>${
          TS.player || r.v == null ? '' : `<small>${r.v} / ${r.max}</small>`
        }</div>`;
      })
      .join('');
  }
  // пятна под ранеными (по мотивам splatter, в холодной палитре): включаются в настройках сцены; хиты упали — новое пятно
  const hpSeen = new Map();
  function splats() {
    const sc = TS.sc;
    if (!sc.splat) return void hpSeen.clear();
    if (!TS.player)
      for (const t of sc.tokens) {
        const b = tokenBars(t)[0];
        if (!b || !b.max) continue;
        const k = t.id + '|' + sc.id,
          was = hpSeen.get(k),
          v = Number(b.v) || 0;
        hpSeen.set(k, v);
        if (was === undefined || v >= was) continue;
        const [cx, cy] = T.tc(t),
          r = (t.size * T.cell()) / 2;
        sc.splats = (sc.splats || [])
          .concat({
            x: Math.round(cx + (Math.random() - 0.5) * r * 0.6),
            y: Math.round(cy + (Math.random() - 0.5) * r * 0.6),
            r: Math.round(r * (0.45 + Math.min(1, (was - v) / b.max) * 0.6)),
            s: Math.floor(Math.random() * 1e6),
            c: sc.splat,
          })
          .slice(-120);
        if (T.save) setTimeout(T.save, 0);
      }
    const col = { on: [70, 90, 190], ink: [60, 50, 150], frost: [80, 170, 210] },
      c = TS.ctx;
    for (const p of sc.splats || []) {
      const [r, g, b] = col[p.c] || col.on;
      let q = p.s;
      const rnd = () => (q = (q * 9301 + 49297) % 233280) / 233280;
      c.fillStyle = `rgba(${r},${g},${b},0.38)`;
      c.beginPath();
      c.arc(p.x, p.y, p.r * 0.55, 0, 7);
      for (let i = 0; i < 7; i++) {
        const a = rnd() * 6.28,
          d = p.r * (0.3 + rnd() * 0.7);
        c.moveTo(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
        c.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, p.r * (0.08 + rnd() * 0.2), 0, 7);
      }
      c.fill();
    }
  }
  // досягаемость оружия ближнего боя GURPS у выбранного токена (по мотивам gurps-gridless): круг на каждую досягаемость
  const reachCache = new Map();
  function reachList(t) {
    const ch = t.charId && TS.chars[t.charId];
    if (!ch) return [];
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.strikeList || (S.engine || '') !== 'gurps4') return [];
    const key = ch.id + '|' + (ch.rev || 0) + '|' + (ch.data.equip || []).length;
    if (reachCache.has(key)) return reachCache.get(key);
    let L = [];
    try {
      const set = new Set();
      for (const x of E.strikeList(S, ch.data, ch)) {
        if (!x.reach || x.ranged) continue;
        for (const m of String(x.reach).matchAll(/\d+/g)) set.add(Number(m[0]));
        if (/C/i.test(x.reach)) set.add(0);
      }
      L = [...set].filter(n => n <= 10).sort((a, b) => a - b);
    } catch {
      L = [];
    }
    reachCache.set(key, L);
    return L;
  }
  function reachRings() {
    const t = TS.sel;
    if (!t || TS.sc.reach === false || (t.hidden && TS.player)) return;
    const L = reachList(t).filter(n => n > 0);
    if (!L.length) return;
    const [cx, cy] = T.tc(t),
      c = TS.ctx,
      cell = T.cell(),
      s = t.size * cell,
      k = 1 / TS.view.s;
    c.save();
    c.setLineDash([4 * k, 4 * k]);
    c.lineWidth = 1.5 * k;
    L.forEach((n, i) => {
      const r = s / 2 + n * cell;
      c.strokeStyle = `rgba(143,123,255,${0.75 - i * 0.12})`;
      c.fillStyle = 'rgba(143,123,255,0.05)';
      c.beginPath();
      c.arc(cx, cy, r, 0, 7);
      if (i === 0) c.fill();
      c.stroke();
      c.font = `${11 * k}px ${cvFont()}`;
      c.fillStyle = 'rgba(190,180,255,0.9)';
      c.textAlign = 'center';
      c.fillText(`досягаемость ${n}`, cx, cy - r - 3 * k);
    });
    c.restore();
  }
  // привязанные к токену объекты (по мотивам token-attacher): свет, рисунки и токены едут вместе с ним
  // база — место токена при привязке (t.attXY): перенос не зависит от того, сколько раз стол успел перерисоваться
  function attachFollow() {
    if (TS.player) return;
    let moved = false;
    for (const t of TS.sc.tokens) {
      if (!(t.att || []).length) {
        delete t.attXY;
        continue;
      }
      if (TS.drag && TS.drag.tok === t) continue; // во время перетаскивания — после отпускания
      const L = t.attXY || [t.x, t.y],
        dx = t.x - L[0],
        dy = t.y - L[1];
      t.attXY = [t.x, t.y];
      if (!dx && !dy) continue;
      for (const a of t.att) {
        if (a.k === 'light') {
          const l = TS.sc.lights.find(q => q.id === a.id);
          if (l) ((l.x += dx), (l.y += dy));
        } else if (a.k === 'draw') {
          const q = (TS.sc.drawings || []).find(z => z.id === a.id);
          if (q && q.pts) q.pts = q.pts.map(([x, y, ...r]) => [x + dx, y + dy, ...r]);
        } else if (a.k === 'tok') {
          const q = TS.sc.tokens.find(z => z.id === a.id);
          if (q && q !== t) {
            q.x += dx;
            q.y += dy;
            if (q.attXY) q.attXY = [q.attXY[0] + dx, q.attXY[1] + dy];
          }
        }
      }
      moved = true;
    }
    if (moved) {
      TS.dirtyVis = true;
      if (T.save) setTimeout(T.save, 0);
    }
  }
  // уголки-прицел вокруг точки
  function corners(cx, cy, R, k, color, w) {
    const c = TS.ctx;
    c.save();
    c.strokeStyle = color;
    c.lineWidth = w / TS.view.s;
    c.beginPath();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      c.moveTo(cx + sx * R, cy + sy * (R - k));
      c.lineTo(cx + sx * R, cy + sy * R);
      c.lineTo(cx + sx * (R - k), cy + sy * R);
    }
    c.stroke();
    c.restore();
  }
  // в бою: откуда ходящий начал ход — пунктирный круг и линия до токена (видно, сколько уже прошел)
  function drawTurnStart() {
    const C = TS.sc.combat;
    if (!C || !C.on || !C.active || TS.sc.turnStart === false) return;
    const at = TS.sc.tokens.find(t => t.id === C.active);
    if (!at) return;
    const S = TS.turnStart;
    if (!S || S.id !== C.active || S.sid !== TS.sc.id || S.r !== C.round) {
      TS.turnStart = { id: C.active, sid: TS.sc.id, r: C.round, x: at.x, y: at.y };
      return;
    }
    if ((at.hidden && TS.player) || (at.x === S.x && at.y === S.y)) return;
    const [ax, ay] = T.tc(at),
      [sx, sy] = T.tc({ ...at, x: S.x, y: S.y }),
      r = (at.size * T.cell()) / 2 - 2,
      c = TS.ctx,
      k = 1 / TS.view.s;
    c.save();
    c.setLineDash([6 * k, 5 * k]);
    c.lineWidth = 2 * k;
    c.strokeStyle = 'rgba(52,214,200,0.75)';
    c.beginPath();
    c.arc(sx, sy, r, 0, 7);
    c.stroke();
    c.globalAlpha = 0.5;
    c.beginPath();
    c.moveTo(sx, sy);
    c.lineTo(ax, ay);
    c.stroke();
    // пройдено за ход и предел (turn-act.js: t.mod.turn.moved; T.moveLimit — маневр GURPS или скорость D&D и PF2)
    const done = (G$.TurnAct ? G$.TurnAct.ta(at).moved : 0) || 0,
      L = !TS.player && T.moveLimit ? T.moveLimit(at) : null;
    if (done) {
      const txt = `${done}${L ? ' / ' + L.lim : ''} ${TS.sc.grid.unitName || ''}`;
      c.globalAlpha = 1;
      c.setLineDash([]);
      c.font = `${13 * k}px ${cvFont()}`;
      c.fillStyle = 'rgba(4,19,18,.8)';
      const tw = c.measureText(txt).width;
      c.fillRect(sx - tw / 2 - 5 * k, sy + r + 4 * k, tw + 10 * k, 18 * k);
      c.fillStyle = L && done > L.lim ? '#ff8a8a' : '#5ee8dc';
      c.fillText(txt, sx - tw / 2, sy + r + 17 * k);
    }
    c.restore();
  }
  function drawToken(t, over) {
    if ((t.hidden || layerOf(t, true) === 'gm') && TS.player) return;
    // обстановка: стол, шкаф, сундук… — картинкой по материалу
    if (t.prop) {
      const [px, py] = T.tc(t);
      return TableProps.draw(TS.ctx, t, px, py, T.cell());
    }
    // вещь на полу — плитка со значком предмета
    if (t.ground) {
      const [gx, gy] = T.tc(t);
      return T.items.drawGround(TS.ctx, t, gx, gy, t.size * T.cell(), t.img ? T.img(t.img) : null);
    }
    const s = t.size * T.cell();
    // токен целиком за краем экрана — пропустить: запас на кольца, полоски, имя и значки (полтора размера и 120 точек экрана)
    if (viewR) {
      const [qx, qy] = T.tc(t),
        m = s * 1.5 + 120 / TS.view.s;
      if (qx + m < viewR[0] || qx - m > viewR[2] || qy + m < viewR[1] || qy - m > viewR[3]) return;
    }
    const ch = t.charId && TS.chars[t.charId],
      src = t.img || (ch && ((ch.token && ch.token.img) || ch.portrait)),
      im = T.img(src);
    TS.ctx.save();
    if (t.hidden) TS.ctx.globalAlpha = 0.45;
    const [cx, cy] = T.tc(t),
      // токен из мастерской с прозрачной формой: рисуется своей формой, кольца идут по ее контуру
      P = im ? Facing.profile(im) : null,
      // контур токена: окружность или форма картинки, с отступом pad
      outline = pad => {
        TS.ctx.beginPath();
        if (P) {
          Facing.arcPath(TS.ctx, P, cx, cy, s / 2, pad, 0, 360);
          TS.ctx.closePath();
        } else TS.ctx.arc(cx, cy, s / 2 - 2 + pad, 0, 7);
      };
    if (P) {
      const k = Math.min(s / im.width, s / im.height);
      TS.ctx.drawImage(im, cx - (im.width * k) / 2, cy - (im.height * k) / 2, im.width * k, im.height * k);
    } else {
      TS.ctx.beginPath();
      TS.ctx.arc(cx, cy, s / 2 - 2, 0, 7);
      TS.ctx.closePath();
      TS.ctx.fillStyle = t.color || (t.charId ? '#1a8f86' : '#33306e');
      TS.ctx.fill();
    }
    if (P) {
      /* форма уже нарисована */
    } else if (im) {
      TS.ctx.save();
      TS.ctx.clip();
      const r = Math.max(s / im.width, s / im.height);
      TS.ctx.drawImage(im, cx - (im.width * r) / 2, cy - (im.height * r) / 2, im.width * r, im.height * r);
      TS.ctx.restore();
    } else {
      TS.ctx.fillStyle = '#e9eff1';
      TS.ctx.font = `600 ${s * 0.32}px ${cvFont()}`;
      TS.ctx.textAlign = 'center';
      TS.ctx.textBaseline = 'middle';
      TS.ctx.fillText(
        (t.name || '?')
          .split(/\s+/)
          .map(w => w[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
        cx,
        cy
      );
    }
    const active = TS.sc.combat.on && TS.sc.combat.active === t.id;
    TS.ctx.lineWidth = (t === TS.sel ? 3 : 2) / TS.view.s; // толщина кольца постоянна на экране: при приближении оно не закрывает круг обзора и стрелку
    // кольцо по стороне токена (token-side.js); выбранный и ходящий токены выделяются поверх
    TS.ctx.strokeStyle = active ? '#eaf6ff' : t === TS.sel ? '#5ee8dc' : sideColor(t, TS.player);
    outline(P ? 1 / TS.view.s : 0);
    TS.ctx.stroke();
    // сетевая игра: персонаж подключенного игрока — тонкое внешнее кольцо цвета этого игрока
    // направление взгляда: стрелка у края токена; у выделенного (или у всех — настройка сцены) — сектора: перед, бока, тыл
    // круг обзора (GURPS): зеленый — видит прямо, желтый — защита со штрафом, красный — слепая зона; размер — по токену;
    // пока токен не повернули — ровное серое кольцо. Линия тонкая и одной толщины на экране при любом масштабе: 1,5 точки, отступ 3 точки
    const ringPad = 4 / TS.view.s,
      ringW = 3.5 / TS.view.s,
      ringOn = Facing.ringOn(t);
    if (ringOn) Facing.ring(TS.ctx, t, cx, cy, P ? s / 2 : s / 2 - 2, ringPad, ringW, P);
    if (Facing.has(t)) {
      const c = TS.ctx,
        f = Facing.f(t),
        vs = Math.min(1, TS.view.s);
      if (TS.sc.faceAll && !Facing.ringOn(t)) {
        const R = s / 2 + s * 0.9,
          [fr, sd] = Facing.edges(t),
          seg = (mid, half, [r, g, b], a) => {
            c.beginPath();
            Facing.wedge(c, cx, cy, R, mid, half);
            c.fillStyle = `rgba(${r},${g},${b},${a})`;
            c.fill();
            c.strokeStyle = `rgba(${r},${g},${b},${Math.min(1, a * 5)})`;
            c.lineWidth = 1.5 / vs;
            c.stroke();
          },
          K = Facing.COL;
        // перед, бока и тыл — по секторам гексов (Basic Set, с. 385, 151): перед до 90°, бока до 150°, тыл дальше
        if (sd < 180) seg(f + 180, 180 - sd, K.back, 0.1);
        if (sd > fr) {
          seg(f + (fr + sd) / 2, (sd - fr) / 2, K.side, 0.1);
          seg(f - (fr + sd) / 2, (sd - fr) / 2, K.side, 0.1);
        }
        seg(f, fr, K.front, 0.14);
      }
      // стрелка: треугольник на краю токена
      const a = ((f - 90) * Math.PI) / 180,
        r0 = (P ? (s / 2) * Facing.pr(P, f) : s / 2) + 1 / vs,
        w = Math.max(5, s * 0.13);
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r0 + w * 1.3), cy + Math.sin(a) * (r0 + w * 1.3));
      c.lineTo(cx + Math.cos(a + 0.32) * r0, cy + Math.sin(a + 0.32) * r0);
      c.lineTo(cx + Math.cos(a - 0.32) * r0, cy + Math.sin(a - 0.32) * r0);
      c.closePath();
      c.fillStyle = 'rgba(52,214,200,0.95)';
      c.fill();
      c.strokeStyle = 'rgba(4,20,24,0.9)';
      c.lineWidth = 1 / vs;
      c.stroke();
    }
    const own = t.charId && TS.netOwners && TS.netOwners[t.charId];
    if (own) {
      const [r, g, b] = rgbOf(own);
      TS.ctx.lineWidth = 2 / Math.min(1, TS.view.s);
      TS.ctx.strokeStyle = `rgba(${r},${g},${b},0.95)`;
      outline(2 / Math.min(1, TS.view.s) + (P ? 1 : 0));
      TS.ctx.stroke();
    }
    Conds.drawOn(TS.ctx, Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : t, cx, t.y, s, TS.view.s);
    // маневр GURPS — подпись под токеном
    if (((t.man && MAN[t.man]) || t.reload) && !(TS.player && TS.sc.manVis === 'gm')) {
      // в окне игроков маневр можно показывать без подробностей (настройка сцены, как в GURPS Game Aid):
      // без вида тотальной атаки и защиты или с финтом, показанным как обычная атака
      const mv = TS.player ? TS.sc.manVis : '',
        mk =
          mv === 'general' && /^aoa/.test(t.man)
            ? 'Тотальная атака'
            : mv === 'general' && /^aod/.test(t.man)
              ? 'Тотальная защита'
              : (mv === 'nofeint' || mv === 'general') && t.man === 'feint'
                ? MAN.attack[0]
                : mv === 'nofeint' && t.man === 'aoa_feint'
                  ? 'Тотальная атака'
                  : MAN[t.man] && MAN[t.man][0];
      const txt = t.reload ? `Перезарядка: еще ${t.reload.left}` : mk.replace('Тотальная атака', 'ТА').replace('Тотальная защита', 'ТЗ');
      // подпись маневра — мелкая и постоянного размера на экране (при приближении карты не раздувается); на очень мелком токене не рисуется
      const px = 1 / TS.view.s;
      if (s * TS.view.s >= 26) {
        const short = txt.length > 12 ? txt.slice(0, 11) + '…' : txt;
        TS.ctx.font = `600 ${10.5 * px}px ${cvFont()}`;
        TS.ctx.textAlign = 'center';
        TS.ctx.textBaseline = 'bottom';
        const w = TS.ctx.measureText(short).width,
          h = 14 * px;
        TS.ctx.fillStyle = 'rgba(5,8,10,.72)';
        TS.ctx.fillRect(cx - w / 2 - 4 * px, t.y - h - 1 * px, w + 8 * px, h);
        TS.ctx.fillStyle = t.man && MAN[t.man] && MAN[t.man][2] === 'none' ? '#8f86ff' : '#5ee8dc';
        TS.ctx.fillText(short, cx, t.y - 2 * px);
      }
    }
    // полоски: стресс и мана для персонажей FoM2, хиты для статистов; у игроков противник может показывать слово вместо них
    const word = T.hpWord(t),
      seg = word || !T.hpSeg ? null : T.hpSeg(t),
      bars = word || seg != null || foeHid(t) ? [] : barsShown(t);
    if (word) T.drawWord(t, word, cx, s);
    // деления «примерного здоровья» у игрока — тонкая полоска внизу токена
    const bh = Math.max(2 / TS.view.s, Math.min(s * 0.09, 5 / TS.view.s)),
      bbot = t.y + s - bh - Math.max(1.5 / TS.view.s, s * 0.04);
    if (seg != null) {
      const bw = s * 0.8,
        gap = Math.max(1, s * 0.02),
        sw = (bw - gap * 3) / 4,
        by = bbot;
      for (let i = 0; i < 4; i++) {
        TS.ctx.fillStyle = i < seg ? (seg <= 1 ? '#8f7bff' : '#5b8cff') : 'rgba(0,0,0,.7)';
        TS.ctx.fillRect(cx - bw / 2 + i * (sw + gap), by, sw, bh);
      }
    }
    // полоски ресурсов — под токеном (под кругом обзора), сверху вниз: хиты, ЕУ, запасы сил. Размер постоянный на экране;
    // на крупном токене в полоске название и «сейчас/всего» из листа. Игрок видит числа только у персонажей, у статистов — полосу
    drawBars(t, bars, cx, cy + s / 2 + (ringOn ? ringPad + ringW : 2 / TS.view.s), s);
    // выбран вместе с другими (рамка, Shift+щелчок): пунктирное кольцо
    if (!TS.player && (TS.multi || []).includes(t)) {
      TS.ctx.setLineDash([6 / TS.view.s, 4 / TS.view.s]);
      TS.ctx.strokeStyle = '#5ee8dc';
      TS.ctx.lineWidth = 2.5 / TS.view.s;
      TS.ctx.beginPath();
      TS.ctx.arc(cx, cy, s / 2 + 4 / TS.view.s, 0, 7);
      TS.ctx.stroke();
      TS.ctx.setLineDash([]);
    }
    // цели других участников сетевой игры: уголки их цветом, чуть шире своих
    Object.values(TS.netTgtsBy || {})
      .filter(m => (m.ids || []).includes(t.id))
      .forEach((m, i) => corners(cx, cy, s / 2 + (12 + i * 5) / TS.view.s, Math.min(s * 0.18, 11 / TS.view.s), m.color || '#8fd8ff', 2));
    // цель атаки (клавиша T): четыре уголка-прицела вокруг токена (у игрока в сетевой игре — его цветом)
    if ((!TS.player || TS.netp) && (TS.tgts || []).includes(t.id)) {
      const R = s / 2 + 7 / TS.view.s,
        k = Math.min(s * 0.22, 14 / TS.view.s);
      TS.ctx.strokeStyle = TS.netp && TS.netColor ? TS.netColor : '#8fd8ff';
      TS.ctx.lineWidth = 3 / TS.view.s;
      TS.ctx.beginPath();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        TS.ctx.moveTo(cx + sx * R, cy + sy * (R - k));
        TS.ctx.lineTo(cx + sx * R, cy + sy * R);
        TS.ctx.lineTo(cx + sx * (R - k), cy + sy * R);
      }
      TS.ctx.stroke();
    }
    // высота над полом: значок в правом верхнем углу (летит, на балконе, в яме)
    const el = Number(t.elev) || 0;
    if (el) {
      const fs = Math.max(11, s * 0.17),
        txt = `${el > 0 ? '▲' : '▼'}${Math.abs(el)}`;
      TS.ctx.font = `600 ${fs}px ${cvFont()}`;
      TS.ctx.textAlign = 'center';
      TS.ctx.textBaseline = 'middle';
      const w = TS.ctx.measureText(txt).width + 8;
      TS.ctx.fillStyle = 'rgba(8,30,44,.9)';
      TS.ctx.fillRect(t.x + s - w + 2, t.y - 2, w, fs + 4);
      TS.ctx.fillStyle = '#7fd4ff';
      TS.ctx.fillText(txt, t.x + s - w / 2 + 2, t.y + fs / 2);
    }
    TS.ctx.restore();
  }
  // полоски ресурсов токена от верхнего края y0 вниз; возвращает нижний край (или y0, если полосок нет)
  function drawBars(t, bars, cx, y0, s) {
    if (!bars.length) return y0;
    const c = TS.ctx,
      u = 1 / TS.view.s,
      // подписи и числа — когда токен на экране не меньше 40 точек; иначе узкие полоски без текста
      big = s * TS.view.s >= 40,
      nums = barNums(t),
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
  function tokenBars(t) {
    const ch = t.charId && TS.chars[t.charId];
    if (ch) {
      const b = G$.Sys.bars(ch, () => draw());
      if (b) return b;
    }
    // токен с персонажем без листа у игрока по сети: полоски готовыми числами от ведущего (net-main.js playerView)
    if (!ch && Array.isArray(t.pbars)) return t.pbars;
    const o = [];
    if (t.hp && t.hp.max) o.push({ k: 'hp', v: t.hp.v, max: t.hp.max, color: '#ef4a5f' });
    if (t.b2 && t.b2.max) o.push({ k: 'b2', v: t.b2.v, max: t.b2.max, color: '#4a8fe7' });
    if (t.b3 && t.b3.max) o.push({ k: 'b3', v: t.b3.v, max: t.b3.max, color: '#4cc98a' });
    return o;
  }
  // окно игроков у ведущего: у противника по умолчанию полосок нет, только арт (решение автора 14.12.2026, аудит 5, п. 2);
  // «Здоровье противников» → «полосками» или «Числа видят все» их показывают. Игрок по сети здоровья врага и не получает
  const foeHid = t => TS.player && !TS.net && !TS.netp && !(t.charId || t.pc || t.party) && !TS.sc.hpWords && t.barNums !== 'all';
  // полоски, которые видны на токене: в «Настройках токена» (token-cfg.js) часть можно скрыть (t.barOff — ключи полосок)
  function barsShown(t) {
    const L = tokenBars(t),
      off = t.barOff;
    return off && off.length ? L.filter((b, i) => !off.includes(String(b.k || b.n || i))) : L;
  }
  // кто видит «сейчас/всего» на полосках (t.barNums): по умолчанию ведущий, а игроки — у персонажей
  function barNums(t) {
    const m = t.barNums || '',
      gm = !TS.player,
      own = gm || !!(TS.netp && netOwn(t));
    if (m === 'none') return false;
    if (m === 'all') return true;
    if (m === 'gm') return gm;
    if (m === 'own') return own;
    return gm || !!t.charId;
  }

  return { draw, drawNow, bbox, wallShapePts, drawingAt, seesToken, seesPoint, doorMarks, doorAt, tokenBars };
}
export { makeDraw };
