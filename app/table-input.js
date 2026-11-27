import { TS, dropToken } from './table-state.js';
import { G$ } from './reg.js';
import { $, toast, uid } from './util.js';
import { MAN, MOVE_RU, manYards } from './combat.js';
// Стол: мышь и клавиатура на полотне — выбор и перетаскивание токенов, стены, рисование, свет, линейка, масштаб, горячие клавиши.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeInput(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const bbox = (...a) => T.bbox(...a),
    moveBlockers = (...a) => T.moveBlockers(...a),
    cast = (...a) => T.cast(...a),
    cell = (...a) => T.cell(...a),
    draw = (...a) => T.draw(...a),
    drawingAt = (...a) => T.drawingAt(...a),
    engOf = (...a) => T.engOf(...a),
    lightAt = (...a) => T.lightAt(...a),
    mSnapPt = (...a) => T.mSnapPt(...a),
    panel = (...a) => T.panel(...a),
    push = (...a) => T.push(...a),
    runZones = (...a) => T.runZones(...a),
    save = (...a) => T.save(...a),
    setTool = (...a) => T.setTool(...a),
    simplify = (...a) => T.simplify(...a),
    snap = (...a) => T.snap(...a),
    subBar = (...a) => T.subBar(...a),
    tc = (...a) => T.tc(...a),
    toWorld = (...a) => T.toWorld(...a),
    tokMenu = (...a) => T.tokMenu(...a),
    tokenAt = (...a) => T.tokenAt(...a),
    wallAt = (...a) => T.wallAt(...a),
    wallShapePts = (...a) => T.wallShapePts(...a);
  // постоянные объекты стола
  const { chars, ui } = TS;
  function onDown(e) {
    const [x, y] = toWorld(e);
    // прокладка маршрута партии: щелчки ставят точки
    if (!TS.player && T.travel.down(e, x, y)) return;
    if (e.button === 1 || (e.button === 2 && TS.tool !== 'walls') || (e.button === 0 && (e.altKey || TS.spaceDown))) {
      TS.drag = {
        pan: true,
        sx: e.clientX,
        sy: e.clientY,
        vx: TS.view.x,
        vy: TS.view.y,
        menuTok: e.button === 2 && !TS.player && TS.tool === 'select' ? tokenAt(x, y) : null,
      };
      return;
    }
    if (e.button === 2 && TS.tool === 'walls') {
      e.preventDefault();
      const w = wallAt(x, y);
      if (w) {
        TS.sc.walls = TS.sc.walls.filter(z => z !== w);
        TS.dirtyVis = true;
        save();
        draw();
      }
      TS.wallStart = null;
      return;
    }
    if (TS.player) {
      TS.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: TS.view.x, vy: TS.view.y };
      return;
    }
    if (TS.tool === 'fog') {
      TS.drag = T.fog.down(x, y);
      return;
    }
    if (TS.tool === 'measure') {
      const [a, b] = mSnapPt(x, y, e);
      TS.measure = [a, b, a, b];
      TS.drag = { measure: true };
      return;
    }
    if (TS.tool === 'ping') {
      TS.pingAt = { x, y, t: Date.now(), focus: e.shiftKey };
      TS.sc._ping = { ...TS.pingAt };
      draw();
      push();
      if (e.shiftKey) toast('Экраны игроков перемещены к метке');
      return;
    }
    if (TS.tool === 'walls' && TS.wallMode !== 'seg') {
      const sx = e.shiftKey || TS.wallMode === 'free' ? x : snap(x),
        sy = e.shiftKey || TS.wallMode === 'free' ? y : snap(y);
      TS.drag = { wshape: TS.wallMode === 'free' ? { mode: 'free', pts: [[x, y]] } : { mode: TS.wallMode, a: [sx, sy], b: [sx, sy] } };
      return;
    }
    if (TS.tool === 'draw') {
      if (TS.drawMode === 'text') {
        const d = { id: uid(), type: 'text', pts: [[x, y]], text: 'Текст', ...TS.style };
        TS.sc.drawings.push(d);
        TS.selDraw = d;
        TS.sel = TS.selLight = null;
        save();
        panel();
        draw();
        setTimeout(() => {
          const i = $('[data-td="text"]', TS.root);
          if (i) {
            i.focus();
            i.select();
          }
        }, 30);
        return;
      }
      if (TS.drawMode === 'poly') {
        if (TS.drag && TS.drag.shape && TS.drag.shape.type === 'poly') {
          if (e.detail === 2) {
            finishPoly();
            return;
          }
          TS.drag.shape.pts.push([x, y]);
          draw();
          return;
        }
        TS.drag = {
          shape: {
            id: uid(),
            type: 'poly',
            pts: [
              [x, y],
              [x, y],
            ],
            closed: false,
            ...TS.style,
          },
          poly: true,
        };
        return;
      }
      TS.drag = {
        shape: {
          id: uid(),
          type: TS.drawMode,
          pts:
            TS.drawMode === 'free'
              ? [[x, y]]
              : [
                  [x, y],
                  [x, y],
                ],
          ...TS.style,
        },
      };
      return;
    }
    if (TS.tool === 'walls') {
      const sx = e.shiftKey ? x : snap(x),
        sy = e.shiftKey ? y : snap(y);
      if (!TS.wallStart) {
        TS.wallStart = [sx, sy];
        TS.drag = { cur: [sx, sy] };
      } else {
        TS.sc.walls.push({ x1: TS.wallStart[0], y1: TS.wallStart[1], x2: sx, y2: sy, door: e.ctrlKey, ...(TS.wallDef || {}) });
        TS.wallStart = [sx, sy];
        TS.dirtyVis = true;
        save();
      }
      draw();
      return;
    }
    if (TS.tool === 'light') {
      const l = lightAt(x, y);
      if (l) {
        TS.selLight = l;
        TS.sel = null;
        TS.drag = { light: l };
      } else {
        const n = { id: uid(), x, y, bright: 2, dim: 4 };
        TS.sc.lights.push(n);
        TS.selLight = n;
        TS.sel = null;
        TS.dirtyVis = true;
        save();
      }
      panel();
      draw();
      return;
    }
    // выбор и перемещение
    const w = wallAt(x, y);
    if (w && w.door && e.detail === 2) {
      w.open = !w.open;
      TS.dirtyVis = true;
      save();
      draw();
      return;
    }
    const t = tokenAt(x, y);
    TS.sel = t || null;
    TS.selLight = null;
    TS.selDraw = null;
    TS.selWall = null;
    if (
      t &&
      !t.locked &&
      !e.ctrlKey &&
      (TS.sc.moveRule === 'none' || (TS.sc.moveRule === 'turn' && TS.sc.combat.on && TS.sc.combat.active && TS.sc.combat.active !== t.id))
    ) {
      panel();
      draw();
      return toast(
        TS.sc.moveRule === 'none'
          ? 'Движение на сцене остановлено (настройки сцены). С Ctrl — сдвинуть все равно'
          : 'Сейчас ход другого токена (правило движения сцены). С Ctrl — сдвинуть все равно'
      );
    }
    // «предупреждать» (как режим Warning в модуле Not Your Turn): токен двигается, но ведущий видит, что ход чужой
    if (t && TS.sc.moveRule === 'warn' && TS.sc.combat.on && TS.sc.combat.active && TS.sc.combat.active !== t.id)
      toast(`${t.name || 'Токен'}: сейчас не его ход`, 'bad');
    if (t && t.locked) {
      panel();
      draw();
      return toast('Токен закреплен. Правая кнопка — меню токена');
    }
    if (t) TS.drag = { tok: t, ox: x - t.x, oy: y - t.y, sx: t.x, sy: t.y };
    else {
      const d = drawingAt(x, y),
        ww = !d && !TS.player && wallAt(x, y);
      // щелчок по стене или двери — выбрать ее: высота, дверь, удалить
      if (ww) {
        TS.selWall = ww;
        panel();
        return draw();
      }
      if (d) {
        TS.selDraw = d;
        TS.drag = { mdraw: d, lx: x, ly: y };
      } else TS.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: TS.view.x, vy: TS.view.y };
    }
    panel();
    draw();
  }
  function onMove(e) {
    // круг кисти тумана идет за курсором
    if (TS.tool === 'fog' && !TS.player && TS.cv && e.target === TS.cv) {
      TS.fogCur = toWorld(e);
      if (!TS.drag) return draw();
    }
    if (!TS.drag) {
      if (TS.wallStart) {
        TS.drag = { cur: toWorld(e) };
        draw();
      }
      return;
    }
    const [x, y] = toWorld(e);
    if (TS.drag.fogTool) return T.fog.move(TS.drag, x, y);
    if (TS.drag.pan) {
      TS.view.x = TS.drag.vx + e.clientX - TS.drag.sx;
      TS.view.y = TS.drag.vy + e.clientY - TS.drag.sy;
      return draw();
    }
    if (TS.drag.measure) {
      const [a, b] = mSnapPt(x, y, e);
      TS.measure[2] = a;
      TS.measure[3] = b;
      return draw();
    }
    if (TS.drag.shape) {
      const S = TS.drag.shape;
      if (S.type === 'free') {
        const l = S.pts[S.pts.length - 1];
        if (Math.hypot(x - l[0], y - l[1]) > 2 / TS.view.s) S.pts.push([x, y]);
      } else S.pts[S.pts.length - 1] = [x, y];
      return draw();
    }
    if (TS.drag.wshape) {
      const W = TS.drag.wshape;
      if (W.mode === 'free') {
        const l = W.pts[W.pts.length - 1];
        if (Math.hypot(x - l[0], y - l[1]) > 3 / TS.view.s) W.pts.push([x, y]);
      } else W.b = e.shiftKey ? [x, y] : [snap(x), snap(y)];
      return draw();
    }
    if (TS.drag.mdraw) {
      const dx = x - TS.drag.lx,
        dy = y - TS.drag.ly;
      TS.drag.mdraw.pts = TS.drag.mdraw.pts.map(([a, b]) => [a + dx, b + dy]);
      TS.drag.lx = x;
      TS.drag.ly = y;
      if (TS.drag.mdraw.blocks) TS.dirtyVis = true;
      return draw();
    }
    if (TS.drag.cur) {
      TS.drag.cur = [e.shiftKey ? x : snap(x), e.shiftKey ? y : snap(y)];
      return draw();
    }
    if (TS.drag.light) {
      TS.drag.light.x = x;
      TS.drag.light.y = y;
      TS.dirtyVis = true;
      return draw();
    }
    if (TS.drag.tok) {
      const t = TS.drag.tok;
      t.x = x - TS.drag.ox;
      t.y = y - TS.drag.oy;
      const h = (t.size * cell()) / 2,
        sn = v => (e.shiftKey ? v : Math.round(v / cell()) * cell());
      TS.measure = [TS.drag.sx + h, TS.drag.sy + h, sn(t.x) + h, sn(t.y) + h];
      TS.dirtyVis = true;
      draw();
    }
  }
  function onUp(e) {
    if (!TS.drag) return;
    const d = TS.drag;
    if (d.poly) return;
    if (d.fogTool) {
      TS.drag = null;
      return T.fog.up(d);
    }
    if (!d.cur) TS.drag = null;
    if (d.menuTok && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) {
      TS.sel = d.menuTok;
      TS.selLight = TS.selDraw = null;
      panel();
      draw();
      return tokMenu(d.menuTok, e.clientX, e.clientY);
    }
    if (d.shape) {
      const S = d.shape;
      if (S.type === 'free') S.pts = simplify(S.pts, 1.5 / TS.view.s);
      const b = bbox(S);
      if (S.type !== 'free' && Math.hypot(b[2] - b[0], b[3] - b[1]) < 4) return draw();
      TS.sc.drawings.push(S);
      TS.selDraw = S;
      TS.sel = TS.selLight = null;
      if (S.blocks) TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (d.wshape) {
      let P = wallShapePts(d.wshape);
      if (d.wshape.mode === 'free') P = simplify(P, 4 / TS.view.s);
      if (P.length < 2) return draw();
      const closed = d.wshape.mode !== 'free';
      const hw = TS.wallDef || {};
      for (let i = 1; i < P.length; i++) TS.sc.walls.push({ x1: P[i - 1][0], y1: P[i - 1][1], x2: P[i][0], y2: P[i][1], ...hw });
      if (closed) TS.sc.walls.push({ x1: P[P.length - 1][0], y1: P[P.length - 1][1], x2: P[0][0], y2: P[0][1], ...hw });
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (d.mdraw) {
      save();
      return;
    }
    if (d.measure) {
      if (TS.mKeep && TS.mShape !== 'line' && (TS.measure[0] !== TS.measure[2] || TS.measure[1] !== TS.measure[3])) {
        (TS.sc.templates = TS.sc.templates || []).push({
          id: uid(),
          shape: TS.mShape,
          pts: [...TS.measure],
          color: TS.style.color,
          born: Date.now(),
        });
        TS.measure = null;
        save();
        const sb = $('.tb-sub', TS.root);
        if (sb) sb.innerHTML = subBar();
        return draw();
      }
      const lg = ui.linger ?? 1500;
      if (lg >= 0)
        setTimeout(() => {
          if (!TS.drag) {
            TS.measure = null;
            draw();
          }
        }, lg);
      return;
    }
    if (d.tok) {
      const t = d.tok;
      if (!e.shiftKey) {
        t.x = Math.round(t.x / cell()) * cell();
        t.y = Math.round(t.y / cell()) * cell();
      }
      // токен игрока не проходит сквозь стену
      if (t.charId && !TS.player) {
        const [ax, ay] = [d.sx + (t.size * cell()) / 2, d.sy + (t.size * cell()) / 2],
          [bx, by] = tc(t);
        const S = moveBlockers(t);
        const hit = cast(ax, ay, bx - ax, by - ay, S);
        if (hit && Math.hypot(hit[0] - ax, hit[1] - ay) < Math.hypot(bx - ax, by - ay) - 1 && !e.ctrlKey) {
          t.x = d.sx;
          t.y = d.sy;
          toast('Стена мешает пройти. Ctrl — пройти сквозь');
        }
      }
      // маневр GURPS ограничивает перемещение в бою: превышение не запрещается, но о нем сообщается
      if (TS.sc.combat.on && t.man && MAN[t.man] && MAN[t.man][1] && (t.x !== d.sx || t.y !== d.sy)) {
        const gch2 = t.charId && chars[t.charId],
          GE2 = gch2 && engOf(t),
          mv = gch2 && GE2 && GE2.defOf ? GE2.defOf(G$.Sys.now(gch2.system), gch2.data).move : null,
          yd = (Math.hypot(t.x - d.sx, t.y - d.sy) / cell()) * (Number(TS.sc.grid.unit) || 1);
        if (mv != null) {
          const lim = manYards(t.man, mv);
          if (yd > lim + 0.01)
            toast(
              `${t.name}: пройдено ${Math.round(yd * 10) / 10}, а маневр «${MAN[t.man][0]}» позволяет ${lim} (${MOVE_RU[MAN[t.man][1]]})`,
              'bad'
            );
        }
      }
      runZones(t, d.sx + (t.size * cell()) / 2, d.sy + (t.size * cell()) / 2);
      if (TS.measure) {
        TS.measure = [d.sx + (t.size * cell()) / 2, d.sy + (t.size * cell()) / 2, ...tc(t)];
        if (TS.measure[0] === TS.measure[2] && TS.measure[1] === TS.measure[3]) TS.measure = null;
        else
          setTimeout(() => {
            if (!TS.drag) {
              TS.measure = null;
              draw();
            }
          }, 1200);
      }
      TS.dirtyVis = true;
      save();
      draw();
    }
    if (d.light) save();
  }
  function finishPoly(close) {
    const S = TS.drag && TS.drag.shape;
    TS.drag = null;
    if (!S) return;
    S.pts.pop();
    if (S.pts.length < 2) return draw();
    S.closed =
      close ??
      ((S.pts.length > 2 &&
        Math.hypot(S.pts[0][0] - S.pts[S.pts.length - 1][0], S.pts[0][1] - S.pts[S.pts.length - 1][1]) < 20 / TS.view.s) ||
        S.fill);
    TS.sc.drawings.push(S);
    TS.selDraw = S;
    if (S.blocks) TS.dirtyVis = true;
    save();
    panel();
    draw();
  }
  function onWheel(e) {
    e.preventDefault();
    const r = TS.cv.getBoundingClientRect(),
      mx = e.clientX - r.left,
      my = e.clientY - r.top,
      k = e.deltaY < 0 ? 1.12 : 1 / 1.12,
      ns = Math.max(0.1, Math.min(4, TS.view.s * k));
    TS.view.x = mx - ((mx - TS.view.x) * ns) / TS.view.s;
    TS.view.y = my - ((my - TS.view.y) * ns) / TS.view.s;
    TS.view.s = ns;
    draw();
  }
  function onKeyUp(e) {
    if (e.key === 'Alt' && TS.altHi) {
      TS.altHi = false;
      draw();
    }
    if (e.code === 'Space') {
      TS.spaceDown = false;
      if (TS.cv) TS.cv.style.cursor = TS.tool === 'select' ? 'default' : 'crosshair';
    }
  }
  function onKey(e) {
    if (!TS.root || !TS.root.isConnected) {
      document.removeEventListener('keyup', onKeyUp);
      return document.removeEventListener('keydown', onKey);
    }
    // фокус в поле (командная строка, числа панели): Enter и Backspace принадлежат полю, а не прокладке маршрута
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
    if (T.travel.key(e)) return;
    // отмена и повтор правок сцены: токены, стены, рисунки, свет, туман
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY') && !TS.player) {
      e.preventDefault();
      return T.histGo(e.code === 'KeyY' || e.shiftKey ? 1 : -1);
    }
    if (e.key === 'Alt' && !e.repeat && !TS.player) {
      e.preventDefault(); // иначе Electron уводит фокус в меню окна
      TS.altHi = true;
      if (!TS.altBlur) {
        TS.altBlur = true;
        addEventListener(
          'blur',
          () => {
            TS.altBlur = false;
            TS.altHi = false;
            draw();
          },
          { once: true }
        );
      }
      return draw();
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!TS.spaceDown) {
        TS.spaceDown = true;
        TS.cv.style.cursor = 'grab';
      }
      return;
    }
    if (e.key === 'Escape') {
      // открытое меню токена закрывается первым
      const tkm = $('#tkm');
      if (tkm) return void tkm.remove();
      if (TS.drag && TS.drag.poly) return finishPoly(false);
      TS.wallStart = null;
      TS.drag = null;
      draw();
    }
    if (e.key === 'Enter' && TS.drag && TS.drag.poly) return finishPoly(true);
    if ((e.key === 'Delete' || e.key === 'Backspace') && TS.selDraw && !TS.player) {
      T.stayDrop(TS.selDraw);
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      if (TS.selDraw.blocks) TS.dirtyVis = true;
      TS.selDraw = null;
      save();
      panel();
      return draw();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (TS.sel || TS.selLight) && !TS.player) {
      if (TS.sel) {
        dropToken(TS.sel);
      } else {
        TS.sc.lights = TS.sc.lights.filter(l => l !== TS.selLight);
        TS.selLight = null;
      }
      TS.dirtyVis = true;
      save();
      panel();
      draw();
    }
    const k = {
      v: 'select',
      r: 'measure',
      w: 'walls',
      l: 'light',
      p: 'ping',
      d: 'draw',
      f: 'fog',
      а: 'fog',
      м: 'select',
      к: 'measure',
      ц: 'walls',
      д: 'light',
      з: 'ping',
      в: 'draw',
    }[e.key.toLowerCase()];
    if (k && !TS.player && !e.ctrlKey) setTool(k);
  }
  return { onDown, onMove, onUp, onWheel, onKeyUp, onKey };
}
export { makeInput };
