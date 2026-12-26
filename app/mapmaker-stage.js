import { MapNest } from './map-nest.js';
import { askText, toast, uid } from './util.js';
import { handlesOf, hdShift, sampleB } from './mapmaker-geom.js';
import { Sel } from './ui-select.js';
import { LABELS, ROOM_THEMES, TOOLS } from './mapmaker-data.js';
// Картограф: холст — указатель (рисование, выбор, перетаскивание, кисть), клавиши, вставка, перенос и двери
// VTT Workshop © Sardor Isakhodjaev. Вынесено из mapmaker.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeMStage(X) {
  function bindStage(cv) {
    // размер холста поменялся (панели, окно) — viewBox под новый размер без сдвига масштаба
    if (window.ResizeObserver && !cv._ro) {
      cv._ro = new ResizeObserver(() => X.setView());
      cv._ro.observe(cv);
    }
    cv.oncontextmenu = e => e.preventDefault();
    cv.onwheel = e => {
      e.preventDefault();
      const k = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      if (X.m3d.on) return X.m3d.zoom(k);
      const [mx, my] = X.toMap(e);
      X.view.s = Math.max(0.002, Math.min(64, X.view.s * k));
      const s = X.svgEl(),
        r = s.getBoundingClientRect();
      X.view.x = mx - (e.clientX - r.left) / X.view.s;
      X.view.y = my - (e.clientY - r.top) / X.view.s;
      X.setView();
      X.selBox();
      X.tmp();
    };
    let lastDown = null;
    cv.onpointerdown = e => {
      const p = X.toMap(e),
        // что под мышью: в 3D разметка карты лежит под объемным видом, ее элемент находит луч (mapmaker-3d.js)
        tg = X.m3d.on ? X.m3d.target(p) : e.target,
        now = Date.now(),
        dbl = !!lastDown && now - lastDown.t < 450 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 6;
      lastDown = dbl ? null : { t: now, x: e.clientX, y: e.clientY };
      cv.setPointerCapture(e.pointerId);
      // сдвиг: инструмент «Сдвиг», средняя или правая кнопка, пробел
      if (X.tool === 'pan' || e.button === 1 || e.button === 2 || spaceDown) {
        X.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: X.view.x, vy: X.view.y };
        return;
      }
      if (e.button !== 0) return;
      const hitId = ((tg.closest && tg.closest('[data-id]')) || {}).dataset?.id;
      // двойной щелчок по предмету с вложенной картой — открыть ее
      if (dbl && !X.draft) {
        const L1 = hitId ? X.findItem(hitId) : null,
          lk =
            (L1 && L1.child && MapNest.byId(X.store.maps, L1.child) && { child: L1.child }) ||
            MapNest.hitLink(X.store.maps, X.M, p[0], p[1]);
        if (lk) {
          X.drag = null;
          return void X.gotoMap(lk.child);
        }
      }
      if (X.tool === 'select') {
        // двойной щелчок по контуру выбранной фигуры — новая точка
        if (dbl && e.button === 0 && !(tg.closest && tg.closest('[data-vtx], [data-vh]')) && insertOnContour(p)) return;
        // щелчок рядом с контуром выбранной фигуры (снаружи) не снимает выбор: первый щелчок двойного
        if (
          !hitId &&
          X.sel &&
          e.button === 0 &&
          !(tg.closest && tg.closest('[data-vtx], [data-vins], [data-vh]')) &&
          insertOnContour(p, true)
        )
          return;
        // точки выбранной линии или области
        const vt = tg.closest && tg.closest('[data-vtx], [data-vins], [data-vh]'),
          cur = X.sel && X.findItem(X.sel);
        if (vt && cur && cur.pts) {
          const L = X.layerOf(X.sel);
          if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
          if (vt.dataset.vh !== undefined) {
            const [i, k] = vt.dataset.vh.split('|').map(Number);
            if (e.altKey && cur.hd && cur.hd[i]) {
              X.snapshot();
              delete cur.hd[i];
              X.persist();
              X.paint();
              return X.side();
            }
            X.drag = { vh: i, side: k, moved: false };
            return;
          }
          if (vt.dataset.vtx !== undefined) {
            const i = Number(vt.dataset.vtx);
            if (e.altKey) {
              if (cur.pts.length <= (X.isClosed(cur) ? 3 : 2)) return toast('Меньше точек у этой фигуры быть не может', 'bad');
              X.snapshot();
              cur.pts.splice(i, 1);
              hdShift(cur, i, -1);
              X.vsel = null;
              X.persist();
              X.paint();
              return X.side();
            }
            X.drag = { vtx: i, moved: false };
            X.vsel = { id: cur.id, i };
            X.paint();
            return;
          }
          const i = Number(vt.dataset.vins),
            a = cur.pts[i],
            b = cur.pts[(i + 1) % cur.pts.length];
          X.snapshot();
          cur.pts.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
          hdShift(cur, i + 1, 1);
          X.vsel = { id: cur.id, i: i + 1 };
          X.drag = { vtx: i + 1, moved: true };
          X.paint();
          return X.side();
        }
        // ожидается вторая область для объединения или вычитания
        if (X.boolOp) {
          const A = X.findItem(X.boolOp.id),
            B = hitId && X.findItem(hitId),
            op = X.boolOp.op;
          X.boolOp = null;
          if (A && B && B !== A && B.t === 'area') {
            const R = X.areaBool(A, B, op);
            if (!R && op === 'cut') return toast('Вторая область закрывает первую целиком — ничего не останется', 'bad');
            if (!R) return toast('Не получилось построить контур', 'bad');
            X.snapshot();
            A.pts = R[0];
            if (R.length > 1) A.rings = R.slice(1);
            else delete A.rings;
            delete A.rough;
            const L = X.layerOf(B.id);
            if (L) L.items = L.items.filter(x => x !== B);
            X.sel = A.id;
            X.persist();
            X.paint();
            toast(op === 'cut' ? 'Вычтено' : 'Объединено');
            X.tools();
            X.side();
            return X.selBox();
          }
          toast('Нужно щелкнуть по другой области', 'bad');
        }
        // повторный щелчок по выбранному без сдвига снимает выбор — на отпускании (ui-select.js, решение автора 15.12.2026)
        // второй щелчок двойного (ожидание снятия еще идет) — не «повторный»: двойной щелчок по контуру добавляет точку
        const again = !Sel.wait() && !!hitId && X.sel === hitId;
        X.sel = hitId || null;
        if (X.sel) {
          const L = X.layerOf(X.sel);
          if (L && L.locked) {
            X.sel = null;
            toast(`Слой «${L.name}» закрыт от правки`, 'bad');
          } else X.drag = { move: true, from: p, moved: false, again };
        }
        X.tools();
        X.side();
        return X.selBox();
      }
      // шаблон: рамка без привязки к сетке
      if (X.tool === 'grab') {
        X.draft = { t: 'rect', r: [...p, ...p] };
        X.drag = { grab: true };
        return X.tmp();
      }
      if (X.tool === 'erase') {
        if (!hitId) return;
        const L = X.layerOf(hitId);
        if (L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        X.snapshot();
        L.items = L.items.filter(x => x.id !== hitId);
        if (X.sel === hitId) X.sel = null;
        X.persist();
        X.paint();
        return X.side();
      }
      if (X.tool === 'area' || X.tool === 'line') {
        if (!X.canEdit()) return;
        const kind = X.tool === 'area' ? X.opt.area : X.opt.line,
          shape = X.tool === 'line' && X.opt.shape === 'blob' ? 'ellipse' : X.opt.shape;
        // кисть области: мазок, потом слияние с такой же местностью
        if (X.tool === 'area' && shape === 'brush') {
          X.draft = { t: 'abrush', kind, pts: [p], w: (Number(X.opt.abw) || 2) * X.M.cell, erase: e.altKey, col: X.drawCol() };
          X.drag = { abrush: true };
          return X.tmp();
        }
        // фигура: ведение от угла до угла или от центра
        if (shape !== 'pts' && !X.draft) {
          X.draft = { t: 'shape', of: X.tool, kind, shape, a: p, b: p, sq: e.shiftKey, seed: uid(), col: X.drawCol() };
          X.drag = { shape: true };
          return X.tmp();
        }
        if (!X.draft) X.draft = { t: X.tool, kind, pts: [p], smooth: X.opt.smooth, free: false, col: X.drawCol() };
        else X.draft.pts.push(p);
        X.drag = { draw: true, from: p, n: X.draft.pts.length };
        return X.tmp();
      }
      if (X.tool === 'floor' || X.tool === 'height') {
        if (!X.canEdit()) return;
        const field = X.tool === 'floor' ? 'mat' : 'elev',
          tint = X.tool === 'floor' && (X.opt.col['mat:' + X.opt.mat] || {}).fill,
          val = e.altKey
            ? null
            : X.tool === 'floor'
              ? tint && tint !== X.colDef('mat:' + X.opt.mat).fill
                ? X.opt.mat + '|' + tint
                : X.opt.mat
              : X.opt.elev;
        if (X.opt.pmode === 'brush') {
          X.snapshot();
          X.drag = { paint: true, field, val };
          paintAt(p, field, val);
          return X.paint();
        }
        const a = [X.snap(p[0]), X.snap(p[1])];
        X.draft = { t: 'rect', r: [...a, ...a], erase: e.altKey, field, val, round: X.opt.pmode === 'ellipse' };
        X.drag = { room: true, field, val };
        return X.tmp();
      }
      if (X.tool === 'room') {
        if (!X.canEdit()) return;
        const a = [X.snap(p[0]), X.snap(p[1])],
          round = X.opt.rshape === 'ellipse';
        X.draft = { t: 'rect', r: [...a, ...a], erase: e.altKey, round, rad: round ? 0 : (Number(X.opt.rrad) || 0) * X.M.cell };
        X.drag = { room: true };
        return X.tmp();
      }
      if (X.tool === 'brush') {
        if (!X.canEdit()) return;
        X.snapshot();
        X.drag = { brush: true, erase: e.altKey };
        brushAt(p, e.altKey);
        return X.paint();
      }
      if (X.tool === 'door') {
        if (!X.canEdit()) return;
        return toggleDoor(p);
      }
      if (X.tool === 'asset' && X.opt.asset) {
        if (X.scat.on()) return X.scat.start(p, e.altKey);
        if (!X.canEdit()) return;
        X.snapshot();
        const it = X.addItem({ t: 'asset', src: X.opt.asset, x: p[0], y: p[1], size: X.assetSize(X.opt.asset), ...X.assetAr(X.opt.asset) });
        if (it) X.sel = it.id;
        X.persist();
        X.paint();
        return X.side();
      }
      if (X.tool === 'sprite') {
        if (!X.canEdit()) return;
        X.snapshot();
        placeSprite(p);
        X.drag = { scatter: true, last: p };
        X.persist();
        return X.paint();
      }
      if (X.tool === 'deco') {
        if (!X.canEdit()) return;
        const it = X.addItem(
          X.opt.deco === 'scale'
            ? { t: 'scale', x: p[0], y: p[1], cells: Math.max(1, Math.round(Number(X.opt.decoCells) || 5)), k: Number(X.opt.decoK) || 1 }
            : { t: 'compass', x: p[0], y: p[1], size: Math.round(X.M.cell * (Number(X.opt.decoSize) || 3)), style: X.opt.deco }
        );
        if (it) X.sel = it.id;
        X.paint();
        return X.side();
      }
      // путь по гексам: точки встают в середины гексов; черновик — обычная линия-тропа
      if (X.tool === 'route') {
        if (X.M.grid.type !== 'hex') return toast('Путь по гексам — для карты с сеткой шестиугольников', 'bad');
        if (!X.canEdit()) return;
        const q = X.hexSnap(p),
          end = X.draft && X.draft.pts[X.draft.pts.length - 1];
        if (!X.draft) X.draft = { t: 'line', kind: 'trail', pts: [q], smooth: false, free: false, col: {}, route: true };
        else if (Math.hypot(end[0] - q[0], end[1] - q[1]) > 1) X.draft.pts.push(q);
        return X.tmp();
      }
      if (X.tool === 'river') {
        if (!X.canEdit()) return;
        return X.riverFrom(p);
      }
      if (X.tool === 'pin') {
        if (!X.canEdit()) return;
        X.askLorePage().then(r => {
          if (!r) return;
          const it = X.addItem({ t: 'pin', ...r, x: p[0], y: p[1] });
          if (it) X.sel = it.id;
          X.paint();
          X.side();
        });
        return;
      }
      if (X.tool === 'text') {
        if (!X.canEdit()) return;
        const col = X.drawCol();
        askText('Подпись', '').then(t => {
          if (!t) return;
          const it = X.addItem({ t: 'label', kind: X.opt.label, text: String(t), x: p[0], y: p[1], ...col });
          if (it) X.sel = it.id;
          X.paint();
          X.side();
        });
      }
    };
    cv.onpointermove = e => {
      const p = X.toMap(e);
      if (X.drag && X.drag.pan) {
        if (X.m3d.on) return X.m3d.drag(X.drag, e);
        X.view.x = X.drag.vx - (e.clientX - X.drag.sx) / X.view.s;
        X.view.y = X.drag.vy - (e.clientY - X.drag.sy) / X.view.s;
        X.setView();
        return;
      }
      if (X.drag && X.drag.vh !== undefined && X.sel) {
        const it = X.findItem(X.sel);
        if (!it) return;
        if (!X.drag.moved) X.snapshot();
        X.drag.moved = true;
        const i = X.drag.vh,
          q = it.pts[i],
          H = handlesOf(it.pts, X.isClosed(it), i, it.hd),
          v = [p[0] - q[0], p[1] - q[1]],
          other = H[1 - X.drag.side];
        let o = other;
        // по умолчанию узел гладкий: вторая сторона поворачивается напротив, со своей длиной
        if (other && !e.altKey) {
          const L0 = Math.hypot(...other),
            Lv = Math.hypot(...v) || 1;
          o = [(-v[0] / Lv) * L0, (-v[1] / Lv) * L0];
        }
        const inn = X.drag.side === 0 ? v : o || [0, 0],
          out = X.drag.side === 1 ? v : o || [0, 0];
        it.hd = { ...(it.hd || {}), [i]: [...inn, ...out].map(x => Math.round(x * 10) / 10) };
        return X.paint();
      }
      if (X.drag && X.drag.vtx !== undefined && X.sel) {
        const it = X.findItem(X.sel);
        if (!it) return;
        if (!X.drag.moved) X.snapshot();
        X.drag.moved = true;
        // Shift — точка к сетке полуклеток
        it.pts[X.drag.vtx] = e.shiftKey ? [X.snap(p[0]), X.snap(p[1])] : p;
        return X.paint();
      }
      if (X.drag && X.drag.move && X.sel) {
        const dx = p[0] - X.drag.from[0],
          dy = p[1] - X.drag.from[1];
        if (!dx && !dy) return;
        if (!X.drag.moved) X.snapshot();
        X.drag.from = p;
        X.drag.moved = true;
        moveItem(X.findItem(X.sel), dx, dy);
        X.paint();
        return;
      }
      if (X.drag && X.drag.shape && X.draft) {
        X.draft.b = p;
        X.draft.sq = e.shiftKey;
        return X.tmp();
      }
      if (X.drag && X.drag.draw && X.draft) {
        // ведение с зажатой кнопкой — рисование от руки
        const last = X.draft.pts[X.draft.pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 4 / X.view.s) {
          X.draft.free = true;
          X.draft.pts.push(p);
          X.tmp();
        }
        return;
      }
      if (X.drag && X.drag.grab && X.draft) {
        X.draft.r[2] = p[0];
        X.draft.r[3] = p[1];
        return X.tmp();
      }
      if (X.drag && X.drag.room && X.draft) {
        X.draft.r[2] = X.snap(p[0]);
        X.draft.r[3] = X.snap(p[1]);
        return X.tmp();
      }
      if (X.drag && X.drag.paint) {
        X.hoverP = p;
        paintAt(p, X.drag.field, X.drag.val);
        return X.paint();
      }
      if (X.drag && X.drag.abrush && X.draft) {
        X.hoverP = p;
        const q = X.draft.pts[X.draft.pts.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > X.draft.w / 8) X.draft.pts.push(p);
        return X.tmp();
      }
      if (X.drag && X.drag.brush) {
        X.hoverP = p;
        brushAt(p, X.drag.erase);
        return X.paint();
      }
      if (X.drag && X.drag.dab) {
        X.hoverP = p;
        return X.scat.move(p);
      }
      if (X.drag && X.drag.scatter) {
        const gap = (X.opt.spriteSize * 0.9) / X.opt.scatter;
        if (X.opt.smode === 'path') {
          // цепочка: значки ровно через шаг вдоль пути мыши, повернуты по ходу
          let d = Math.hypot(p[0] - X.drag.last[0], p[1] - X.drag.last[1]);
          if (d < gap) return;
          const ux = (p[0] - X.drag.last[0]) / d,
            uy = (p[1] - X.drag.last[1]) / d,
            dir = (Math.atan2(uy, ux) * 180) / Math.PI;
          while (d >= gap) {
            X.drag.last = [X.drag.last[0] + ux * gap, X.drag.last[1] + uy * gap];
            placeSprite(X.drag.last, true, dir);
            d -= gap;
          }
          return X.paint();
        }
        if (Math.hypot(p[0] - X.drag.last[0], p[1] - X.drag.last[1]) > gap) {
          placeSprite(p, true);
          X.drag.last = p;
          X.paint();
        }
        return;
      }
      if (X.draft && (X.draft.t === 'area' || X.draft.t === 'line')) {
        X.draft.hover = X.draft.route ? X.hexSnap(p) : p;
        return X.tmp();
      }
      if (X.brushMode()) {
        X.hoverP = p;
        X.tmp();
      }
    };
    cv.onpointerleave = () => {
      if (X.hoverP && !X.drag) {
        X.hoverP = null;
        X.tmp();
      }
    };
    cv.onpointerup = e => {
      const d = X.drag;
      X.drag = null;
      if (!d) return;
      if (d.abrush && X.draft) {
        const dr = X.draft;
        X.draft = null;
        X.brushArea(dr);
        X.paint();
        X.tmp();
        return X.side();
      }
      if (d.move && d.again && !d.moved) {
        const id = X.sel;
        Sel.soon(() => {
          if (X.sel !== id) return;
          X.sel = null;
          X.selBox();
          X.tools();
          X.side();
        });
        return X.side();
      }
      if (d.move || d.vtx !== undefined || d.vh !== undefined) {
        if (d.moved) X.persist();
        X.side();
      }
      if (d.shape && X.draft) {
        const dr = X.draft;
        X.draft = null;
        // щелчок без ведения — не фигура
        if (Math.hypot(dr.b[0] - dr.a[0], dr.b[1] - dr.a[1]) * X.view.s > 4) {
          const it = X.addItem(X.shapeItem(dr));
          if (it) X.sel = it.id;
          if (it && it.t === 'area' && X.opt.amode !== 'over') {
            const j = X.joinSame(it);
            if (j) X.sel = j.id;
          }
        }
        X.paint();
        X.side();
      }
      if (d.grab && X.draft) {
        const r = X.draft.r;
        X.draft = null;
        X.tmp();
        X.saveTpl(...r);
      }
      if (d.draw && X.draft && X.draft.free) X.finishDraft();
      if (d.room && X.draft) {
        const [x1, y1, x2, y2] = X.draft.r,
          { round, rad } = X.draft;
        X.draft = null;
        if (x1 !== x2 && y1 !== y2) {
          X.snapshot();
          const L = X.layer(),
            add = !d.erase && !e.altKey;
          if (d.field) X.paintMap(L, d.field, x1, y1, x2, y2, d.val, round);
          else {
            X.paintCells(L, x1, y1, x2, y2, add, round, rad);
            if (!add) X.dropRooms(L);
            // при включенных номерах новая комната получает свой номер
            else if (X.M.nums) L.items.push({ id: uid(), t: 'room', x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
          }
          if (!d.field && !d.erase && !e.altKey && String(X.opt.furn).startsWith('purpose:')) {
            const gid = X.furnishDrawn(x1, y1, x2, y2, X.opt.furn.slice(8), uid(), round);
            X.lastFurn = gid ? { r: [x1, y1, x2, y2], theme: X.opt.furn, gid, round } : null;
            X.tools();
          } else if (!d.field && !d.erase && !e.altKey && X.opt.furn && ROOM_THEMES[X.opt.furn]) {
            const gid = X.furnish(x1, y1, x2, y2, X.opt.furn, uid(), round);
            X.lastFurn = gid ? { r: [x1, y1, x2, y2], theme: X.opt.furn, gid, round } : null;
            X.tools();
          }
          X.persist();
        }
        X.paint();
        X.side();
      }
      if (d.brush || d.scatter || d.paint) {
        if (d.brush && d.erase) X.dropRooms(X.layer());
        X.persist();
        X.side();
      }
    };
    cv.ondblclick = e => {
      // двойной щелчок по выбранному — свое действие, выбор не снимается
      Sel.wait();
      if (X.draft && (X.draft.t === 'area' || X.draft.t === 'line')) {
        if (!X.draft.route) X.draft.pts.pop(); // второй щелчок двойного добавил лишнюю точку (в пути по гексам — нет: тот же гекс)
        X.draft.hover = null;
        X.finishDraft();
        return;
      }
    };
  }
  // новая точка на контуре выбранной линии или области там, где дважды щелкнули; false — щелчок не у контура
  function insertOnContour(p, dry) {
    const it = X.tool === 'select' && X.sel && X.findItem(X.sel);
    if (!it || !it.pts || it.pts.length < 2) return false;
    const L = X.layerOf(X.sel);
    if (L && L.locked) return false;
    const cl = X.isClosed(it),
      seg = [],
      S = it.smooth !== false ? sampleB(it.pts, 24, cl, it.hd, seg) : [];
    let best = -1,
      bd = Infinity,
      bq = null;
    if (it.smooth === false) {
      // ломаная: ближайшая точка на отрезках
      const n = it.pts.length;
      for (let i = 0; i < (cl ? n : n - 1); i++) {
        const a = it.pts[i],
          b = it.pts[(i + 1) % n],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))),
          q = [a[0] + dx * t, a[1] + dy * t],
          dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < bd) [bd, best, bq] = [dd, i, q];
      }
    } else
      S.forEach((q, k) => {
        const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < bd) [bd, best, bq] = [dd, seg[k], q];
      });
    if (best < 0 || bd * X.view.s > 14) return false;
    if (dry) return true;
    X.snapshot();
    it.pts.splice(
      best + 1,
      0,
      bq.map(v => Math.round(v * 10) / 10)
    );
    hdShift(it, best + 1, 1);
    X.vsel = { id: it.id, i: best + 1 };
    X.persist();
    X.paint();
    X.side();
    toast('Новая точка');
    return true;
  }
  let spaceDown = false;
  // копия предмета в текущий слой, со сдвигом на полклетки
  function pasteItem(src) {
    if (!src || !X.canEdit()) return;
    X.snapshot();
    const c = JSON.parse(JSON.stringify(src));
    c.id = uid();
    if (c.seed) c.seed = uid();
    moveItem(c, X.M.cell / 2, X.M.cell / 2);
    X.layer().items.push(c);
    X.sel = c.id;
    X.clip = c;
    X.persist();
    X.paint();
    X.tools();
    X.side();
  }
  function onKey(e) {
    if (!X.root || !X.root.isConnected)
      return (document.removeEventListener('keydown', onKey), document.removeEventListener('keyup', onKeyUp));
    if (!X.M) return; // список карт: клавиши редактора не нужны, но обработчик остается
    // поле ввода — клавиша не наша; галочка свойств в фокусе (сверка панели фокус не снимает) Ctrl-сочетаниям не мешает
    const inp = e.target.closest && e.target.closest('input, textarea, select, .mdl');
    if (inp && !((e.ctrlKey || e.metaKey) && inp.matches('input[type="checkbox"], input[type="radio"]'))) return;
    if (e.key === ' ') {
      spaceDown = true;
      e.preventDefault(); // пробел — сдвиг карты, а не нажатие кнопки в фокусе и не прокрутка
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      return X.undoStep(!e.shiftKey);
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
      e.preventDefault();
      return X.undoStep(false);
    }
    // копирование по клавише на месте (KeyC), а не по букве: работает и в русской раскладке
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && X.sel && X.findItem(X.sel)) {
      e.preventDefault();
      X.clip = JSON.parse(JSON.stringify(X.findItem(X.sel)));
      return toast('Скопировано: ' + X.itemName(X.clip));
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV' && X.clip) {
      e.preventDefault();
      return pasteItem(X.clip);
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD' && X.sel) {
      e.preventDefault();
      return pasteItem(X.findItem(X.sel));
    }
    if (e.key === 'Enter' && X.draft) return X.finishDraft();
    if (e.key === 'Escape') {
      if (X.boolOp) {
        X.boolOp = null;
        return toast('Объединение или вычитание отменено');
      }
      if (X.draft) {
        X.draft = null;
        return X.tmp();
      }
      X.sel = null;
      X.selBox();
      X.tools();
      return X.side();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && X.sel) {
      const L = X.layerOf(X.sel);
      if (!L || L.locked) return;
      X.snapshot();
      L.items = L.items.filter(x => x.id !== X.sel);
      X.sel = null;
      X.persist();
      X.paint();
      X.tools();
      return X.side();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(),
      ru = {
        м: 'v',
        р: 'h',
        ф: 'a',
        д: 'l',
        к: 'r',
        и: 'b',
        в: 'd',
        ы: 's',
        е: 't',
        у: 'e',
        а: 'f',
        п: 'g',
        л: 'k',
        ь: 'm',
        т: 'n',
        з: 'p',
        ц: 'w',
      },
      T = TOOLS.find(t => t[3].toLowerCase() === (ru[k] || k));
    if (T) setTool(T[0]);
  }
  function setTool(t) {
    X.tool = t;
    X.boolOp = null;
    X.layerFor(X.tool);
    X.draft = null;
    X.hoverP = null;
    X.tmp();
    X.tools();
    X.side();
    X.selBox();
  }
  const onKeyUp = e => {
    if (e.key === ' ') spaceDown = false;
  };
  // поворот, размер и отражение вокруг середины предмета
  function transform(it, k) {
    if (it.pts) {
      const xs = it.pts.map(p => p[0]),
        ys = it.pts.map(p => p[1]),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2,
        a = ((k === 'rl' ? -15 : 15) * Math.PI) / 180,
        z = k === 'up' ? 1.1 : 1 / 1.1;
      const f = ([x, y]) => {
        const dx = x - cx,
          dy = y - cy;
        if (k === 'rl' || k === 'rr') return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
        if (k === 'fh') return [cx - dx, y];
        if (k === 'fv') return [x, cy - dy];
        return [cx + dx * z, cy + dy * z];
      };
      it.pts = it.pts.map(f);
      if (it.rings) it.rings = it.rings.map(r => r.map(f));
      // рычаги — векторы: тот же поворот, отражение, размер без сдвига
      if (it.hd)
        for (const [k2, v] of Object.entries(it.hd)) {
          const g = (x, y) => {
            const [a2, b2] = f([cx + x, cy + y]);
            return [a2 - cx, b2 - cy];
          };
          it.hd[k2] = [...g(v[0], v[1]), ...g(v[2], v[3])];
        }
      return;
    }
    if (k === 'rl' || k === 'rr') it.rot = (((it.rot || 0) + (k === 'rl' ? -15 : 15) + 540) % 360) - 180;
    if (it.t === 'scale' && (k === 'up' || k === 'dn')) {
      it.k = Math.round(Math.max(0.5, Math.min(10, (Number(it.k) || 1) * (k === 'up' ? 1.25 : 0.8))) * 100) / 100;
      return;
    }
    if (k === 'up' || k === 'dn') {
      const base = it.size || (it.t === 'label' ? (LABELS[it.kind] || LABELS.place).size : 48);
      it.size = Math.max(6, Math.round(base * (k === 'up' ? 1.1 : 1 / 1.1)));
    }
    if (k === 'fh') it.flip = !it.flip;
  }
  function moveItem(it, dx, dy) {
    if (!it) return;
    if (it.pts) {
      it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy]);
      if (it.rings) it.rings = it.rings.map(r => r.map(p => [p[0] + dx, p[1] + dy]));
    } else {
      it.x += dx;
      it.y += dy;
    }
  }
  function paintAt(p, field, val) {
    const r = (X.opt.brush * X.M.cell) / 2;
    X.paintMap(X.layer(), field, p[0] - r, p[1] - r, p[0] + r, p[1] + r, val, X.opt.bshape !== 'square');
  }
  function brushAt(p, erase) {
    const r = (X.opt.brush * X.M.cell) / 2;
    X.paintCells(X.layer(), p[0] - r, p[1] - r, p[0] + r, p[1] + r, !erase, X.opt.bshape !== 'square');
  }
  // значок: в россыпи — случайный сдвиг и размер (как кисть рассеивания в Dungeondraft и Wonderdraft),
  // в цепочке — точно по линии и повернут по ее направлению (dir); случайный поворот ± opt.srot
  function placeSprite(p, jitter, dir) {
    const path = X.opt.smode === 'path',
      v = Math.max(0, Math.min(60, Number(X.opt.svar ?? 20))) / 100,
      z = X.opt.spriteSize * (jitter && !path ? 1 - v + Math.random() * 2 * v : 1),
      j = jitter && !path ? X.opt.spriteSize * 0.3 : 0,
      rr = Number(X.opt.srot) || 0,
      rot = Math.round((path && dir !== undefined ? dir : 0) + (rr ? (Math.random() * 2 - 1) * rr : 0));
    X.layer().items.push({
      id: uid(),
      t: 'sprite',
      s: X.opt.sprite,
      x: p[0] + (Math.random() - 0.5) * j,
      y: p[1] + (Math.random() - 0.5) * j,
      size: Math.round(z),
      ...(rot ? { rot: ((rot + 540) % 360) - 180 } : {}),
      ...X.drawCol(),
    });
  }
  // дверь — на ближайшем ребре клеточной сетки (по полной клетке), повторный щелчок убирает
  function toggleDoor(p) {
    if (!X.canEdit()) return;
    const s = X.step(),
      gx = Math.round(p[0] / s) * s,
      gy = Math.round(p[1] / s) * s,
      v = Math.abs(p[0] - gx) < Math.abs(p[1] - gy), // ближе к вертикальной линии — дверь в вертикальной стене
      x = v ? gx : Math.round(p[0] / s) * s,
      y = v ? Math.round(p[1] / s) * s : gy;
    X.snapshot();
    const L = X.layer(),
      had = L.items.find(d => d.t === 'door' && Math.abs(d.x - x) < 1 && Math.abs(d.y - y) < 1);
    if (had) L.items = L.items.filter(d => d !== had);
    else L.items.push({ id: uid(), t: 'door', x, y, v });
    X.persist();
    X.paint();
    X.side();
  }
  return { bindStage, onKey, setTool, onKeyUp, transform, moveItem };
}
export { makeMStage };
