import { TS, clampZoom, dropToken, netOwn, can, myChar, panView } from './table-state.js';
import { G$ } from './reg.js';
import { $, askOk, toast, uid } from './util.js';
import { MAN, MOVE_RU, manYards, rangeModBy } from './combat.js';
import { Facing } from './table-facing.js';
import { Conds } from './conds.js';
import { Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
import { snapTok } from './grid-snap.js';
import { Terrain } from './terrain.js';
import { Sel } from './ui-select.js';
// Стол: мышь и клавиатура на полотне — выбор и перетаскивание токенов, стены, рисование, свет, линейка, масштаб, горячие клавиши.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
// Esc снимает выбор токенов, группы и рисунка (ui-select.js): последним — после окон, меню токена, HUD и заметок
let selT = null;
Sel.on({
  root: () => TS.root,
  has: () =>
    !!selT &&
    !!(TS.sel || (TS.multi || []).length || TS.selDraw) &&
    !TS.drag &&
    !TS.wallStart &&
    !$('#tkm') &&
    !(selT.hud && selT.hud.cur) &&
    !(selT.notes && $('.tb-note', TS.root)),
  clear: () => {
    TS.sel = TS.selDraw = null;
    TS.multi = [];
    selT.panel();
    selT.draw();
  },
  // пустое место полотна стол разбирает сам (щелчок мимо токена снимает выбор)
  blank: false,
});
function makeInput(T) {
  selT = T;
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  // предел движения за ход в единицах сцены: GURPS — по маневру (Basic Set, с. 363), D&D и PF2 — скорость персонажа
  const moveLimit = t => {
    const ch = t.charId && chars[t.charId],
      E = ch && engOf(t),
      S = ch && G$.Sys.now(ch.system);
    if (!ch || !E || !S) return null;
    try {
      if (S.engine === 'gurps4') {
        const D = E.defOf(S, ch.data),
          mv = D.move,
          post = D.movePost ? ` (${D.movePost})` : '';
        // сидя и оглушенным двигаться нельзя совсем; шаг (с. 368) от позы не зависит, кроме этих запретов
        if (mv === 0) return { lim: 0, why: D.movePost || 'ход 0' };
        if (t.man && MAN[t.man] && MAN[t.man][1]) {
          const base = MAN[t.man][1] === 'step' ? D.moveFull || mv : mv;
          return {
            lim: manYards(t.man, base),
            why: `маневр «${MAN[t.man][0]}» (${MOVE_RU[MAN[t.man][1]]})${MAN[t.man][1] === 'step' ? '' : post}`,
          };
        }
        return { lim: mv, why: 'ход' + post };
      }
      const K = E.calc ? E.calc(S, ch.data) : null;
      if (!K) return null;
      // PF2e: обездвиженный, схваченный, опутанный, парализованный и без сознания не могут перемещаться (описания состояний ORC)
      if (
        S.engine === 'pf2e' &&
        ['immobilized', 'grabbed', 'restrained', 'paralyzed', 'unconscious', 'petrified'].some(id => Conds.has(ch.data, id))
      )
        return { lim: 0, why: 'состояние не дает перемещаться' };
      // D&D 5.5e (SRD): лежащий ползет — каждый фут стоит лишний фут, то есть скорость вдвое меньше (правила перемещения: «Crawling»)
      if (S.engine === 'dnd2024' && Conds.has(ch.data, 'prone') && K.speed)
        return { lim: Math.floor(Number(K.speed) / 2), why: 'скорость, лежа ползком (лишний фут за фут)' };
      if (K.speed === 0 && S.engine === 'dnd2024' && (ch.data.conds || []).length) return { lim: 0, why: 'скорость 0 из-за состояния' };
      return K.speed ? { lim: Number(K.speed) || 0, why: 'скорость' } : null;
    } catch (e) {
      return null;
    }
  };
  // ход токена: он сам или член его группы с общей инициативой
  const turnMine = t => {
    const C = TS.sc.combat;
    if (!C || !C.active) return true;
    if (C.active === t.id) return true;
    const G = (T.initGroup && T.initGroup(C.active)) || [];
    return G.some(x => x.tid === t.id);
  };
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
  // выбранный свет, рисунок или стена — их свойства во вкладке «Токен» (выбранное) боковой панели
  // токен персонажа не проходит сквозь стену: путь из (sx, sy) к новому месту пересекает стену — true
  // цвет ведущего для метки (выбран на экране «Сетевая игра»); не выбран — бирюзовый
  const gmColor = () => {
    try {
      const c = JSON.parse(localStorage.getItem('vtt:net') || '{}').gmColor;
      return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
    } catch (e) {
      return '';
    }
  };
  function wallHit(t, sx, sy) {
    if (!t.charId) return false;
    const [ax, ay] = [sx + (t.size * cell()) / 2, sy + (t.size * cell()) / 2],
      [bx, by] = tc(t),
      hit = cast(ax, ay, bx - ax, by - ay, moveBlockers(t));
    return !!hit && Math.hypot(hit[0] - ax, hit[1] - ay) < Math.hypot(bx - ax, by - ay) - 1;
  }
  // выбранная группа света или стен (TS.selLights, TS.selWalls): действует, пока в ней есть «главный» выбранный (cur);
  // иначе — только он сам. Так любой сброс TS.selLight или TS.selWall (отмена, другая сцена) снимает и группу
  const selGroup = (k, cur) => {
    if (!cur) return [];
    const G = (TS[k] || []).filter(q => (k === 'selLights' ? TS.sc.lights : TS.sc.walls).includes(q));
    return G.includes(cur) ? G : [cur];
  };
  // Shift+щелчок: добавить к группе или убрать из нее; возвращает нового «главного»
  function selToggle(k, cur, q) {
    const G = selGroup(k, cur),
      i = G.indexOf(q);
    if (i >= 0) G.splice(i, 1);
    else G.push(q);
    TS[k] = G;
    return G.length ? (i >= 0 ? G[G.length - 1] : q) : null;
  }
  // Окно или дверь поверх стены: стена, на линии которой они лежат, делится на две части по их краям, а кусок под ними
  // убирается. Части наследуют все поля стены (вид, высоту, материал); id получает только одна. Края проема ставятся на линию
  // стены. Режутся только сплошные стены и невидимые (окна и двери друг друга не режут)
  function cutUnder(nw) {
    const tol = Math.max(2, cell() * 0.12),
      out = [];
    for (const w of TS.sc.walls) {
      if (w.door || w.kind === 'window') {
        out.push(w);
        continue;
      }
      const vx = w.x2 - w.x1,
        vy = w.y2 - w.y1,
        L2 = vx * vx + vy * vy;
      if (!L2) {
        out.push(w);
        continue;
      }
      const L = Math.sqrt(L2),
        // расстояние от концов проема до линии стены и их место вдоль стены (0 — начало, 1 — конец)
        off = (x, y) => Math.abs((x - w.x1) * vy - (y - w.y1) * vx) / L,
        par = (x, y) => ((x - w.x1) * vx + (y - w.y1) * vy) / L2;
      if (off(nw.x1, nw.y1) > tol || off(nw.x2, nw.y2) > tol) {
        out.push(w);
        continue;
      }
      const a = Math.max(0, Math.min(par(nw.x1, nw.y1), par(nw.x2, nw.y2))),
        b = Math.min(1, Math.max(par(nw.x1, nw.y1), par(nw.x2, nw.y2)));
      // проем не лежит на этой стене (меньше 2 px общего)
      if ((b - a) * L < 2) {
        out.push(w);
        continue;
      }
      const at = t => [w.x1 + vx * t, w.y1 + vy * t],
        { id, ...rest } = w;
      if (a * L >= 2) out.push({ ...w, x2: at(a)[0], y2: at(a)[1] });
      if ((1 - b) * L >= 2) out.push({ ...(a * L >= 2 ? rest : w), x1: at(b)[0], y1: at(b)[1] });
      // края проема — точно на линии стены
      const t1 = par(nw.x1, nw.y1),
        t2 = par(nw.x2, nw.y2);
      [nw.x1, nw.y1] = at(t1);
      [nw.x2, nw.y2] = at(t2);
    }
    TS.sc.walls = out;
  }
  const showSel = () =>
    TS.ui.autoTok !== false && !['chat', 'music'].includes(TS.ui.tab) && T.side && T.side.show('token', { keepFold: true });
  function onDown(e) {
    const [x, y] = toWorld(e);
    // игрок в сетевой игре: щелчок по вещи на полу или открываемому контейнеру — окно с содержимым
    if (TS.netp && e.button === 0) {
      const it2 = tokenAt(x, y) || T.tprops.at(x, y, cell());
      if (it2 && (it2.ground || it2.cont)) return T.items.open(it2, { x: e.clientX, y: e.clientY });
    }
    // ведущий: открываемый предмет обстановки на другом слое — окно с содержимым (без выбора)
    if (!TS.player && e.button === 0 && TS.tool === 'select' && !e.shiftKey && !tokenAt(x, y)) {
      const pc = T.tprops.at(x, y, cell());
      if (pc && pc.cont && (pc.layer || 'tok') !== (TS.layer || 'tok')) return T.items.open(pc, { x: e.clientX, y: e.clientY });
    }
    // значок двери (как в Foundry): щелчок — открыть или закрыть, правый щелчок у ведущего — запереть или отпереть
    const dw = (e.button === 0 || e.button === 2) && !e.altKey && !TS.spaceDown && TS.tool !== 'walls' && T.doorAt(x, y);
    if (dw && !(TS.player && !TS.netp)) {
      e.preventDefault();
      if (TS.netp) {
        if (e.button !== 0) return;
        if (dw.locked) return toast('Дверь заперта');
        if (Net.has('zone'))
          Net.send('zone', {
            id: 'door:' + (dw.id || `@${Math.round((dw.x1 + dw.x2) / 2)},${Math.round((dw.y1 + dw.y2) / 2)}`),
            sid: TS.sc.id,
          });
        return;
      }
      if (e.button === 2) {
        dw.locked = !dw.locked;
        if (!dw.locked) delete dw.locked;
        toast(dw.locked ? 'Дверь заперта: игроки ее не откроют' : 'Дверь отперта');
      } else {
        if (dw.locked) return toast('Дверь заперта. Правый щелчок по значку — отпереть');
        dw.open = !dw.open;
        if (dw.open && dw.secret) {
          delete dw.secret;
          toast('Тайная дверь открыта: игроки теперь видят ее как дверь');
        }
      }
      TS.dirtyVis = true;
      save();
      push();
      return draw();
    }
    if (T.lsw.down(e, x, y)) return;
    // прокладка маршрута партии: щелчки ставят точки
    if (!TS.player && (T.travel.down(e, x, y) || T.patrol.down(e, x, y))) return;
    if (T.targets.click(e, x, y)) return;
    if (e.button === 1 || (e.button === 2 && TS.tool !== 'walls') || (e.button === 0 && (e.altKey || TS.spaceDown))) {
      TS.drag = {
        pan: true,
        sx: e.clientX,
        sy: e.clientY,
        vx: TS.view.x,
        vy: TS.view.y,
        menuTok: e.button === 2 && TS.tool === 'select' ? menuTokAt(x, y) : null,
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
    if (TS.player && !TS.netp) {
      // сетевая игра: метка на карте — двойной щелчок или Ctrl+щелчок; ее видят ведущий и другие игроки
      const now = Date.now(),
        ld = TS.lastDown,
        dbl = ld && now - ld.t < 350 && Math.hypot(e.clientX - ld.x, e.clientY - ld.y) < 8;
      TS.lastDown = { t: now, x: e.clientX, y: e.clientY };
      if (TS.net && e.button === 0 && (e.ctrlKey || dbl || TS.markMode)) {
        TS.lastDown = null;
        // режим «Метка» с панели — на один щелчок
        if (TS.markMode) {
          TS.markMode = false;
          TS.cv.style.cursor = '';
          const mb = document.querySelector('.pl-bar [data-plb="mark"]');
          if (mb) mb.classList.remove('on');
        }
        TS.marks.push({ x, y, sid: TS.sc && TS.sc.id, name: TS.netName || '', color: TS.netColor || '', t: now });
        if (Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc && TS.sc.id });
        draw();
        return;
      }
      // сетевая игра: токен своего персонажа игрок двигает сам
      const own = TS.net && TS.netChar && e.button === 0 && tokenAt(x, y),
        P = TS.netPerms || {};
      // свой токен (если ведущий не запретил) или токен партии (если разрешил)
      if (own && ((myChar(own.charId) && P.move !== false) || (own.party && P.party))) {
        TS.drag = { netTok: own, ox: x - own.x, oy: y - own.y, sx: own.x, sy: own.y };
        return;
      }
      TS.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: TS.view.x, vy: TS.view.y };
      return;
    }
    if (TS.tool === 'fog') {
      TS.drag = T.fog.down(x, y);
      return;
    }
    if (TS.tool === 'ter' && !TS.player && e.button === 0) {
      TS.drag = T.ter.down(x, y, e);
      return;
    }
    // звуки на карте: щелчок ставит звук или выбирает готовый
    if (TS.tool === 'sound') return T.amb.down(e, x, y);
    if (TS.tool === 'measure') {
      const [a, b] = mSnapPt(x, y, e);
      TS.measure = [a, b, a, b];
      TS.drag = { measure: true };
      return;
    }
    // игрок в сетевой игре: метка своим цветом ведущему и другим игрокам; Shift — сдвинуть их экраны (если ведущий разрешил)
    if (TS.tool === 'ping' && TS.netp) {
      const pull = e.shiftKey && !!(TS.netPerms || {}).pull;
      if (e.shiftKey && !pull) toast('Сдвигать экраны других ведущий не разрешил: метка поставлена без сдвига');
      TS.marks.push({ x, y, sid: TS.sc.id, name: TS.netName || '', color: TS.netColor || '', t: Date.now() });
      if (Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc.id, pull });
      return draw();
    }
    // визуальный эффект: в точке — сразу; луч и струя — протянуть от источника до цели
    if (TS.tool === 'vfx' && !TS.player) {
      const V = (TS.vfx = TS.vfx || { k: 'burst', el: 'fire', r: 2 });
      if (T.vfxRanged(V.k)) {
        TS.drag = { vfx: true, x, y };
        return;
      }
      if (T.vfxHold(V.k)) {
        TS.drag = { vfxHold: true, last: Date.now() };
        T.vfxFire({ k: V.k, el: V.el, x, y, x2: x, y2: y });
        return;
      }
      T.vfxFire({ k: V.k, el: V.el, r: V.r, x, y, x2: x, y2: y });
      return;
    }
    // разрушение: проем в стене и разбитые объекты карты в круге
    if (TS.tool === 'break' && !TS.player) {
      const r = (TS.breakR || 0.75) * cell(),
        o = T.breakAt(TS.sc, x, y, r);
      if (!o.walls && !o.doors && !o.objs) return toast('Здесь нечего ломать: щелкни по стене или объекту карты');
      TS.dirtyVis = true;
      save();
      push();
      draw();
      return toast(
        [o.walls && `стен пробито: ${o.walls}`, o.doors && `дверей выбито: ${o.doors}`, o.objs && `объектов разбито: ${o.objs}`]
          .filter(Boolean)
          .join(', ')
      );
    }
    if (TS.tool === 'ping') {
      TS.pingAt = { x, y, t: Date.now(), focus: e.shiftKey, color: gmColor() };
      TS.sc._ping = { ...TS.pingAt };
      draw();
      push();
      if (e.shiftKey) toast('Экраны игроков перемещены к метке');
      return;
    }
    // заметка на карте, конец перехода: щелчок ставит новый
    if (TS.tool === 'note') return void T.notes.add(x, y);
    if (TS.tool === 'link') return void T.links.add(x, y);
    // подрежим «Цель» группы «Токены»: щелчок по токену отмечает или снимает цель
    if (TS.tool === 'target') {
      T.multi.target(tokenAt(x, y), true);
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
        // вид новой стены — из строки инструмента (стена, окно, невидимая, дверь, тайная дверь); с Ctrl — всегда дверь
        const nw = {
          x1: TS.wallStart[0],
          y1: TS.wallStart[1],
          x2: sx,
          y2: sy,
          door: e.ctrlKey,
          ...(TS.wallDef || {}),
          ...(e.ctrlKey || !G$.TableVision ? {} : G$.TableVision.wallProps(TS.wallKind || '')),
        };
        // окно и дверь на готовой стене встают в нее: отрезок стены под ними вырезается (Ctrl+Z — одним шагом)
        if (nw.door || nw.kind === 'window') cutUnder(nw);
        TS.sc.walls.push(nw);
        TS.wallStart = [sx, sy];
        TS.dirtyVis = true;
        save();
      }
      draw();
      return;
    }
    if (TS.tool === 'light') {
      // несколько источников — как токены: Shift+щелчок добавляет или убирает, рамка по пустому месту выбирает;
      // за любой выбранный тянется вся группа; Delete убирает все выбранные; Esc снимает выбор (selGroup)
      const l = lightAt(x, y);
      TS.sel = null;
      if (l && e.shiftKey) {
        TS.selLight = selToggle('selLights', TS.selLight, l);
        showSel();
        panel();
        return draw();
      }
      if (l) {
        if (!selGroup('selLights', TS.selLight).includes(l)) TS.selLights = [];
        TS.selLight = l;
        TS.drag = {
          light: l,
          ox: x - l.x,
          oy: y - l.y,
          group: selGroup('selLights', l)
            .filter(q => q !== l)
            .map(q => ({ q, sx: q.x - l.x, sy: q.y - l.y })),
        };
      } else
        // пустое место: щелчок ставит новый источник (на отпускании), протяжка — рамка выбора
        TS.drag = { lbox: true, box: [x, y, x, y], add: e.shiftKey, sx: e.clientX, sy: e.clientY };
      showSel();
      panel();
      draw();
      return;
    }
    // выбор и перемещение
    const w = wallAt(x, y);
    if (w && w.door && e.detail === 2) {
      w.open = !w.open;
      // открытая тайная дверь перестает быть тайной: игроки видят ее как дверь
      if (w.open && w.secret) {
        delete w.secret;
        toast('Тайная дверь открыта: игроки теперь видят ее как дверь');
      }
      TS.dirtyVis = true;
      save();
      draw();
      return;
    }
    const t = tokenAt(x, y);
    // Shift+щелчок по токену — добавить к выбранным или убрать из них
    if (t && e.shiftKey && !e.ctrlKey) {
      T.multi.toggle(t);
      TS.selLight = TS.selDraw = TS.selWall = null;
      panel();
      return draw();
    }
    // щелчок по токену вне группы снимает выделение группы
    if (!t || !T.multi.inMulti(t)) TS.multi = [];
    // повторный щелчок по выбранному токену (без сдвига) снимает выбор — на отпускании, иначе не перетащить (ui-select.js)
    const selAgain = !!(t && TS.sel === t && !(TS.multi || []).length);
    TS.sel = t || null;
    // двойной щелчок по токену персонажа — его окно (мини-лист: заклинания, техники, атаки, состояния); у игрока — только свой
    // (pointerdown не считает щелчки — своя отметка времени и токена)
    const lt = TS._lastTok,
      dbl2 = !!(t && lt && lt.id === t.id && Date.now() - lt.t < 400);
    TS._lastTok = t && e.button === 0 ? { id: t.id, t: Date.now(), x: e.clientX, y: e.clientY } : null;
    // (как у статиста — только на том же месте: щелчок и сразу перетаскивание своего токена окно не открывают)
    if (
      dbl2 &&
      t.charId &&
      Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 8 &&
      G$.Quick &&
      G$.Quick.win &&
      (!TS.player || (TS.netp && netOwn(t)))
    ) {
      TS._lastTok = null;
      G$.Quick.win(t.charId);
      return;
    }
    // двойной щелчок по статисту у ведущего — окно «Настройки токена» (token-cfg.js)
    // (только щелчок на том же месте: два быстрых перетаскивания подряд — не двойной щелчок)
    if (dbl2 && !t.charId && !TS.player && !TS.netp && T.tokCfg && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 8) {
      TS._lastTok = null;
      TS.sel = t;
      T.tokCfg.open(t);
      T.panel();
      return draw();
    }
    TS.selLight = null;
    TS.selDraw = null;
    const wasWall = TS.selWall;
    TS.selWall = null;
    // щелчок по токену только выбирает его, перетаскивание только двигает (замечание автора 13.12.2026: лист сам не открывается).
    // Мини-лист — двойным щелчком, кнопкой «Мини-лист» или настройкой стола «Щелчок по токену открывает мини-лист» (по умолчанию выкл.);
    // уже открытый мини-лист идет за выбором. Чужой статист у игрока — без окна (у чужого персонажа — только описание)
    if (t && TS.ui.autoTok !== false && e.button === 0) {
      if (T.mini && (TS.ui.autoTok === true || T.mini.shown()) && (!TS.player || t.charId || netOwn(t))) T.mini.open(t);
      // справа — вкладка «Токен»: журнал атак, командная строка, кнопки окон (если там не чат и не музыка)
      if (!['chat', 'music'].includes(TS.ui.tab) && T.side) T.side.show('token', { keepFold: true });
    }
    if (
      t &&
      !t.locked &&
      !TS.netp &&
      !e.ctrlKey &&
      (TS.sc.moveRule === 'none' || (TS.sc.moveRule === 'turn' && TS.sc.combat.on && TS.sc.combat.active && !turnMine(t)))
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
    // игрок в сетевой игре: при остановленном движении или чужом ходе ход уходит ведущему запросом
    if (
      t &&
      TS.netp &&
      netOwn(t) &&
      (TS.sc.moveRule === 'none' || (TS.sc.moveRule === 'turn' && TS.sc.combat.on && TS.sc.combat.active && !turnMine(t)))
    )
      toast('Сейчас двигаться нельзя: ход уйдет ведущему запросом, он решит');
    // пауза ведущего: игрок токен не двигает
    if (t && TS.netp && TS.sc.paused) {
      panel();
      draw();
      return toast('Пауза: ведущий остановил игру');
    }
    if (t && TS.sc.moveRule === 'warn' && TS.sc.combat.on && TS.sc.combat.active && !turnMine(t))
      toast(`${t.name || 'Токен'}: сейчас не его ход`, 'bad');
    // игрок: токен партии открывает окно партии — состав и общий инвентарь (взять, положить)
    if (t && TS.netp && t.party && !netOwn(t) && G$.Net && G$.Net.partyPop) {
      TS.sel = t;
      G$.Net.partyPop({ x: e.clientX, y: e.clientY });
      return draw();
    }
    // стол игрока в сетевой игре: чужой токен только выбирается (свойства, цель), двигать — только свой
    if (t && TS.netp && !netOwn(t)) {
      TS.sel = t;
      if (TS.ui.clickTgt && !t.prop && !t.ground) T.multi.target(t, e.shiftKey);
      panel();
      return draw();
    }
    // зона «игрок щелкает по зоне»: у игрока — запрос ведущему, у ведущего — Alt+щелчок для проверки
    if (!t && (TS.netp || e.altKey) && T.inZone) {
      const zc = (TS.sc.drawings || []).find(q => q.when === 'click' && q.trig && T.inZone(q, x, y));
      if (zc) {
        if (TS.netp) {
          if (Net.has('zone')) Net.send('zone', { id: zc.id, sid: TS.sc.id });
          return toast(`${zc.name || 'Зона'}: ведущему отправлено`);
        }
        return T.zoneClick(zc.id, '');
      }
    }
    if (t && t.locked) {
      panel();
      draw();
      return toast('Токен закреплен. Правая кнопка — меню токена');
    }
    if (t) {
      TS.drag = { tok: t, ox: x - t.x, oy: y - t.y, sx: t.x, sy: t.y, again: selAgain && !dbl2, cx: e.clientX, cy: e.clientY };
      // выбранная группа идет вместе с токеном, за который тянут
      if (T.multi.inMulti(t)) TS.drag.group = TS.multi.filter(q => q !== t && !q.locked).map(q => ({ q, sx: q.x, sy: q.y }));
    } else {
      const d = drawingAt(x, y),
        ww = !d && !TS.player && wallAt(x, y);
      // щелчок по стене или двери — выбрать ее: высота, дверь, удалить
      if (ww) {
        // Shift+щелчок — добавить стену к выбранным или убрать; за уже выбранную стену тянется вся группа (с привязкой к сетке, с Shift — без)
        if (e.shiftKey) {
          TS.selWall = selToggle('selWalls', wasWall, ww);
          showSel();
          panel();
          return draw();
        }
        const G = selGroup('selWalls', wasWall),
          was = G.includes(ww);
        if (!was) TS.selWalls = [];
        TS.selWall = ww;
        if (was) TS.drag = { walls: G.map(q => ({ q, x1: q.x1, y1: q.y1, x2: q.x2, y2: q.y2 })), ox: x, oy: y };
        showSel();
        panel();
        return draw();
      }
      if (d) {
        TS.selDraw = d;
        showSel();
        TS.drag = { mdraw: d, lx: x, ly: y };
      } else if (e.pointerType === 'mouse' || e.shiftKey) {
        // мышью по пустому месту — рамка выбора нескольких токенов (как в Foundry); карту двигают правая кнопка, колесико или пробел.
        // На сенсорном экране палец по-прежнему двигает карту.
        TS.drag = { box: [x, y, x, y], add: e.shiftKey, pan: false, sx: e.clientX, sy: e.clientY, vx: TS.view.x, vy: TS.view.y };
      } else TS.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: TS.view.x, vy: TS.view.y };
    }
    panel();
    draw();
  }
  // подсказка у токена при наведении (по мотивам token-tooltip-alt): имя, здоровье, состояния, высота, расстояние до выбранного.
  // Игроку числа здоровья — только у своих; у чужих — слово или деления, если ведущий так настроил сцену
  let tipT = null,
    tipTok = null;
  function tipHover(t, e) {
    const host = TS.cv && TS.cv.parentElement,
      box = host && host.querySelector('.tb-tip');
    if (TS.sc && TS.sc.tips === false) t = null;
    if (t && t.hidden && TS.player) t = null;
    if (t === tipTok) {
      if (t && box && e) place(box, e);
      return;
    }
    tipTok = t;
    clearTimeout(tipT);
    if (box) box.remove();
    if (!t || !e) return;
    const ev = { clientX: e.clientX, clientY: e.clientY };
    tipT = setTimeout(() => {
      if (tipTok !== t || !host) return;
      const el = document.createElement('div');
      el.className = 'tb-tip';
      el.innerHTML = tipHtml(t);
      host.appendChild(el);
      place(el, ev);
    }, 450);
  }
  function place(el, e) {
    const r = el.parentElement.getBoundingClientRect(),
      x = Math.min(e.clientX - r.left + 16, r.width - el.offsetWidth - 8),
      y = Math.min(e.clientY - r.top + 16, r.height - el.offsetHeight - 8);
    el.style.left = Math.max(4, x) + 'px';
    el.style.top = Math.max(4, y) + 'px';
  }
  function tipHtml(t) {
    const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      ch = t.charId && TS.chars[t.charId],
      mine = !TS.player || (TS.netp && netOwn(t)),
      L = [`<b>${e(T.shownName ? T.shownName(t) : t.name || 'Токен')}</b>`];
    const word = T.hpWord && T.hpWord(t),
      seg = T.hpSeg && T.hpSeg(t);
    if (mine)
      for (const b of (T.tokenBars ? T.tokenBars(t) : []).slice(0, 3))
        L.push(`<span class="tb-tip-b"><i style="background:${e(b.color)}"></i>${e(b.v)} / ${e(b.max)}</span>`);
    else if (word) L.push(`<span>${e(word)}</span>`);
    else if (seg != null) L.push(`<span>здоровье: ${'▮'.repeat(seg)}${'▯'.repeat(4 - seg)}</span>`);
    const cs = Conds.get(ch ? ch.data : t)
      .map(c => (Conds.def(Conds.eng(ch ? ch.system : TS.sc.csys), c.id) || {}).name)
      .filter(Boolean);
    if (cs.length) L.push(`<small>${e(cs.join(', '))}</small>`);
    const u = (TS.sc.grid && TS.sc.grid.unitName) || '';
    if (Number(t.elev)) L.push(`<small>высота ${e(t.elev)} ${e(u)}</small>`);
    // рельеф сцены: земля под токеном и разница высот с выбранным (расстояние — по карте)
    const ter = Terrain.on(TS.sc),
      r1 = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU');
    if (ter) L.push(`<small>земля ${e(r1(T.ground(t)))} ${e(u)}</small>`);
    if (TS.sel && TS.sel !== t && T.cellsD) {
      const [ax, ay] = T.tc(TS.sel),
        [bx, by] = T.tc(t),
        d = T.cellsD(bx - ax, by - ay) * (Number(TS.sc.grid.unit) || 1),
        dz = ter ? T.feet(t) - T.feet(TS.sel) : 0;
      L.push(
        `<small>до «${e(TS.sel.name || 'выбранного')}»: ${Math.round(d * 10) / 10} ${e(u)}${
          Math.abs(dz) >= 0.1 ? `, ${dz > 0 ? 'выше' : 'ниже'} на ${e(r1(Math.abs(dz)))} ${e(u)}` : ''
        }</small>`
      );
    }
    return L.join('');
  }
  function onMove(e) {
    // место мыши на карте — для вставки Ctrl+V
    // плашка «пустая сцена» лежит поверх карты: мышь над ней тоже над картой
    if (TS.cv && (e.target === TS.cv || (e.target.closest && e.target.closest('.tb-first')))) {
      TS.mouseW = toWorld(e);
      TS.mouseWAt = Date.now();
    }
    // эффект: наведение — линия до цели; горение и свечение — поток за мышью
    if (TS.drag && (TS.drag.vfx || TS.drag.vfxHold)) {
      const [mx, my] = toWorld(e),
        d = TS.drag;
      d.mx = mx;
      d.my = my;
      if (d.vfxHold && Date.now() - d.last > 110) {
        d.last = Date.now();
        const V = TS.vfx || {};
        T.vfxFire({ k: V.k, el: V.el, x: mx, y: my, x2: mx, y2: my });
      }
      return draw();
    }
    if (TS.drag && TS.drag.netTok) {
      const [mx, my] = toWorld(e),
        t = TS.drag.netTok;
      t.x = mx - TS.drag.ox;
      t.y = my - TS.drag.oy;
      return draw();
    }
    // токен под курсором — для клавиши T (цель атаки) и подсказки
    if (TS.cv && e.target === TS.cv && (!TS.player || TS.netp)) {
      const [hx, hy] = toWorld(e);
      TS.hoverAt = [hx, hy];
      if (!TS.drag) tipHover(tokenAt(hx, hy), e);
    } else tipHover(null);
    // круг кисти тумана идет за курсором
    if (TS.tool === 'fog' && !TS.player && TS.cv && e.target === TS.cv) {
      TS.fogCur = toWorld(e);
      if (!TS.drag) return draw();
    }
    if (TS.tool === 'ter' && !TS.player && TS.cv && e.target === TS.cv && !TS.drag) return T.ter.hover(...toWorld(e));
    if (!TS.drag) {
      if (TS.wallStart) {
        TS.drag = { cur: toWorld(e) };
        draw();
      }
      return;
    }
    const [x, y] = toWorld(e);
    if (TS.drag.fogTool) return T.fog.move(TS.drag, x, y);
    if (TS.drag.terTool) return T.ter.move(TS.drag, x, y);
    if (TS.drag.snd) return T.amb.move(TS.drag, x, y);
    if (TS.drag.box) {
      TS.drag.box[2] = x;
      TS.drag.box[3] = y;
      return draw();
    }
    if (TS.drag.pan) return panView(TS.drag, e) || draw();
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
      const L = TS.drag.light;
      L.x = x - (TS.drag.ox || 0);
      L.y = y - (TS.drag.oy || 0);
      for (const g of TS.drag.group || []) {
        g.q.x = L.x + g.sx;
        g.q.y = L.y + g.sy;
      }
      TS.drag.moved = true;
      TS.dirtyVis = true;
      return draw();
    }
    if (TS.drag.walls) {
      const D = TS.drag,
        dx = e.shiftKey ? x - D.ox : snap(x) - snap(D.ox),
        dy = e.shiftKey ? y - D.oy : snap(y) - snap(D.oy);
      for (const g of D.walls) {
        g.q.x1 = g.x1 + dx;
        g.q.y1 = g.y1 + dy;
        g.q.x2 = g.x2 + dx;
        g.q.y2 = g.y2 + dy;
      }
      if (dx || dy) D.moved = true;
      TS.dirtyVis = true;
      return draw();
    }
    if (TS.drag.tok) {
      const t = TS.drag.tok;
      t.x = x - TS.drag.ox;
      t.y = y - TS.drag.oy;
      const h = (t.size * cell()) / 2,
        [nx, ny] = snapTok(TS.sc.grid, t.size, t.x, t.y, e.shiftKey || t.free);
      TS.measure = [TS.drag.sx + h, TS.drag.sy + h, nx + h, ny + h];
      for (const g of TS.drag.group || []) {
        g.q.x = g.sx + t.x - TS.drag.sx;
        g.q.y = g.sy + t.y - TS.drag.sy;
      }
      TS.dirtyVis = true;
      draw();
    }
  }
  function onUp(e) {
    // нажатие ушло протяжкой (в том числе запрещенное правилом движения) — следующее нажатие не двойной щелчок
    const lt = TS._lastTok;
    if (lt && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) >= 8) TS._lastTok = null;
    if (!TS.drag) return;
    const d = TS.drag;
    // свой токен в сетевой игре: к сетке и ход ведущему (он проверит, что токен твой, и разошлет стол)
    if (d.netTok) {
      const t = d.netTok;
      TS.drag = null;
      if (!e.shiftKey && !t.free) [t.x, t.y] = snapTok(TS.sc.grid, t.size, t.x, t.y);
      if (t.x !== d.sx || t.y !== d.sy) {
        if (TS.sc.faceMove !== false && !e.altKey) Facing.toward(t, d.sx, d.sy, t.x, t.y);
        if (Net.has('move')) Net.send('move', { tokenId: t.id, x: t.x, y: t.y, face: Facing.has(t) ? t.face : undefined });
      }
      return draw();
    }
    if (d.poly) return;
    // щелчок без сдвига по токену партии: у ведущего — панель партии (состав, сводка, общий инвентарь), как сундук
    if (d.tok && d.tok.party && d.tok.x === d.sx && d.tok.y === d.sy && !TS.player) {
      TS.drag = null;
      TS.sel = d.tok;
      if (T.side) T.side.show('token');
      panel();
      return draw();
    }
    // щелчок без сдвига по вещи на полу или открываемому контейнеру — окно с содержимым
    if (d.tok && (d.tok.ground || d.tok.cont) && d.tok.x === d.sx && d.tok.y === d.sy && !TS.player) {
      TS.drag = null;
      T.items.open(d.tok, { x: e.clientX, y: e.clientY });
      return draw();
    }
    if (d.vfxHold) {
      TS.drag = null;
      push();
      return draw();
    }
    if (d.vfx) {
      TS.drag = null;
      const [x2, y2] = toWorld(e),
        V = TS.vfx || { k: 'beam', el: 'fire' },
        far = Math.hypot(x2 - d.x, y2 - d.y) > cell() * 0.3;
      // просто щелчок без протяжки — на 4 клетки вправо
      T.vfxFire({ k: V.k, el: V.el, x: d.x, y: d.y, x2: far ? x2 : d.x + cell() * 4, y2: far ? y2 : d.y });
      return;
    }
    if (d.fogTool) {
      TS.drag = null;
      return T.fog.up(d);
    }
    if (d.terTool) {
      TS.drag = null;
      return T.ter.up(d);
    }
    if (!d.cur) TS.drag = null;
    if (d.menuTok && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) {
      TS.sel = d.menuTok;
      TS.selLight = TS.selDraw = null;
      panel();
      draw();
      // круговое меню токена (как HUD в Foundry); в настройках стола можно вернуть короткое меню
      // у игрока — короткое меню своего токена (ресурсы, поворот, свет предмета)
      return !TS.player && TS.ui.hudOn !== false && T.hud ? T.hud.open(d.menuTok) : tokMenu(d.menuTok, e.clientX, e.clientY);
    }
    if (d.lbox) {
      const [x1, y1, x2, y2] = d.box;
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) {
        if (d.add) return draw();
        // щелчок по пустому месту — новый источник света
        const n = T.lamp.put(x1, y1) ? null : { id: uid(), x: x1, y: y1, bright: 2, dim: 4 };
        if (n) TS.sc.lights.push(n);
        TS.selLight = n;
        TS.selLights = [];
        TS.dirtyVis = true;
        save();
      } else {
        const [ax, bx, ay, by] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)],
          inBox = TS.sc.lights.filter(l => l.x >= ax && l.x <= bx && l.y >= ay && l.y <= by),
          G = d.add ? [...new Set([...selGroup('selLights', TS.selLight), ...inBox])] : inBox;
        TS.selLights = G;
        TS.selLight = G[G.length - 1] || null;
      }
      panel();
      return draw();
    }
    if (d.walls) {
      if (d.moved) {
        TS.dirtyVis = true;
        save();
      }
      return draw();
    }
    if (d.box) {
      const [x1, y1, x2, y2] = d.box;
      // почти без движения — простой щелчок по пустому месту: выбор снят (с Shift — оставлен)
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) {
        if (!d.add) TS.multi = [];
      } else T.multi.boxPick([x1, y1], [x2, y2], d.add);
      panel();
      return draw();
    }
    if (d.shape) {
      const S = d.shape;
      if (S.type === 'free') S.pts = simplify(S.pts, 1.5 / TS.view.s);
      const b = bbox(S);
      if (S.type !== 'free' && Math.hypot(b[2] - b[0], b[3] - b[1]) < 4) return draw();
      TS.sc.drawings.push(S);
      TS.selDraw = S;
      showSel();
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
      const hw = { ...(TS.wallDef || {}), ...(G$.TableVision ? G$.TableVision.wallProps(TS.wallKind || '') : {}) };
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
          ...T.tpl.props(),
          born: Date.now(),
        });
        T.tpl.placed();
        save();
        const sb = $('.tb-sub', TS.root);
        if (sb) sb.morphHTML = subBar();
        return draw();
      }
      // GURPS и АвПП: штраф за дальность с линейки — в корзину модификаторов (как линейка GURPS Game Aid); прежний заменяется
      if (gurpsy(TS.sc.csys) && G$.Basket && (TS.measure[0] !== TS.measure[2] || TS.measure[1] !== TS.measure[3])) {
        const [x1, y1, x2, y2] = TS.measure,
          m = T.cellsD(x2 - x1, y2 - y1) * (Number(TS.sc.grid.unit) || 1),
          u = String(TS.sc.grid.unitName || ''),
          yd = /м/i.test(u) ? m * 1.094 : /фт|ft|фут/i.test(u) ? m / 3 : m,
          v = rangeModBy(yd, TS.sc.rangeTable || ''),
          B = G$.Basket;
        B.items = B.items.filter(x => !/^дальность /.test(x.name));
        if (v) B.add(`дальность ${Math.round(yd)} ярд.`, v);
        else B.paint();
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
    // повторный щелчок по выбранному токену без сдвига — снять выбор (решение автора 15.12.2026)
    if (d.tok && d.again && d.tok.x === d.sx && d.tok.y === d.sy && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 4) {
      TS.drag = null;
      TS.sel = null;
      panel();
      return draw();
    }
    if (d.tok) {
      const t = d.tok;
      // без привязки к сетке (флажок у предмета обстановки или токена) — где отпустили, там и стоит
      if (!e.shiftKey && !t.free) [t.x, t.y] = snapTok(TS.sc.grid, t.size, t.x, t.y);
      // группа: тот же сдвиг, что у токена после привязки к сетке
      for (const g of d.group || []) {
        g.q.x = g.sx + t.x - d.sx;
        g.q.y = g.sy + t.y - d.sy;
      }
      // токен игрока не проходит сквозь стену; в группе — каждый токен сам (вожак уперся — стоит вся группа)
      if (!TS.player && !e.ctrlKey) {
        let blocked = 0;
        if (wallHit(t, d.sx, d.sy)) {
          t.x = d.sx;
          t.y = d.sy;
          for (const g of d.group || []) [g.q.x, g.q.y] = [g.sx, g.sy];
          blocked++;
        } else
          for (const g of d.group || [])
            if (wallHit(g.q, g.sx, g.sy)) {
              [g.q.x, g.q.y] = [g.sx, g.sy];
              blocked++;
            }
        if (blocked) toast('Стена мешает пройти. Ctrl — пройти сквозь');
      }
      // направление взгляда — по ходу движения (Basic Set, с. 386: шаг вперед поворачивает на грань); Alt — не поворачивать
      if (TS.sc.faceMove !== false && !e.altKey && (t.x !== d.sx || t.y !== d.sy)) {
        Facing.toward(t, d.sx, d.sy, t.x, t.y);
        for (const g of d.group || []) if (g.q.x !== g.sx || g.q.y !== g.sy) Facing.toward(g.q, g.sx, g.sy, g.q.x, g.q.y);
      }
      // движение за ход копится (несколько коротких перетаскиваний — одно движение); предел — по маневру GURPS или скорости
      // D&D и PF2; при превышении спрашивается подтверждение (один раз за ход), отказ возвращает токен на место
      const fin = () => {
        runZones(t, d.sx + (t.size * cell()) / 2, d.sy + (t.size * cell()) / 2);
        for (const g of d.group || [])
          if (g.q.x !== g.sx || g.q.y !== g.sy) runZones(g.q, g.sx + (g.q.size * cell()) / 2, g.sy + (g.q.size * cell()) / 2);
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
      };
      let held = false;
      if (TS.sc.combat.on && turnMine(t) && (t.x !== d.sx || t.y !== d.sy)) {
        const step = T.cellsD(t.x - d.sx, t.y - d.sy) * (Number(TS.sc.grid.unit) || 1),
          A = G$.TurnAct ? G$.TurnAct.ta(t) : {};
        A.moved = Math.round(((Number(A.moved) || 0) + step) * 10) / 10;
        const L = moveLimit(t);
        if (L && A.moved > L.lim + 0.01) {
          const msg = `${t.name}: за ход выйдет ${A.moved}, ${L.why} позволяет ${L.lim}`;
          if (A.moveOk || e.ctrlKey) toast(msg.replace('выйдет', 'пройдено'), 'bad');
          else {
            held = true;
            draw();
            askOk(`${msg}. Все равно идти?`, 'Идти').then(yes => {
              if (yes) A.moveOk = true;
              else {
                t.x = d.sx;
                t.y = d.sy;
                for (const g of d.group || []) [g.q.x, g.q.y] = [g.sx, g.sy];
                A.moved = Math.max(0, Math.round((A.moved - step) * 10) / 10);
              }
              fin();
            });
          }
        }
      }
      if (!held) fin();
    }
    if (d.light && d.moved) save();
    if (d.snd) T.amb.up(d);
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
  // токен под правой кнопкой для меню: у ведущего любой, у сетевого игрока только свой
  const menuTokAt = (x, y) => {
    const t = tokenAt(x, y);
    return t && can('menu', t) ? t : null;
  };
  // поворот токена: свой (у игрока в сетевой игре) или любой (у ведущего); окно игроков у телевизора не поворачивает
  const canTurn = t =>
    !!t &&
    (!TS.player ||
      (TS.net && ((t.charId && myChar(t.charId) && (TS.netPerms || {}).move !== false) || (t.party && (TS.netPerms || {}).party))));
  function onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey && TS.sc) {
      const [wx, wy] = toWorld(e),
        t = tokenAt(wx, wy) || TS.sel;
      if (canTurn(t)) {
        // плавно: 2° за щелчок колеса; с Shift — сразу на грань гекса (45° на квадратах)
        if (e.shiftKey) Facing.turn(t, e.deltaY > 0 ? 1 : -1);
        else Facing.turnDeg(t, e.deltaY > 0 ? 2 : -2);
        TS.dirtyVis = true;
        if (TS.player) {
          // поворот колесом — не чаще раза в 100 мс (последний уходит с задержкой): иначе сообщения упрутся в предел частоты
          clearTimeout(TS.turnT);
          const send = () => Net.has('move') && Net.send('move', { tokenId: t.id, x: t.x, y: t.y, face: t.face });
          if (Date.now() - (TS.turnAt || 0) > 100) {
            TS.turnAt = Date.now();
            send();
          } else TS.turnT = setTimeout(send, 120);
        } else save();
        draw();
        return;
      }
    }
    const r = TS.cv.getBoundingClientRect(),
      // в 3D масштаб — к середине экрана
      mx = TS.d3 ? r.width / 2 : e.clientX - r.left,
      my = TS.d3 ? r.height / 2 : e.clientY - r.top,
      k = e.deltaY < 0 ? 1.12 : 1 / 1.12,
      ns = clampZoom(TS.view.s * k);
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
    // ход в бою: PageDown — следующий (завершить ход), PageUp — ход назад; Ctrl+PageDown/PageUp остаются за вкладками
    if ((e.key === 'PageDown' || e.key === 'PageUp') && !e.ctrlKey && !e.metaKey && !TS.player && TS.sc.combat && TS.sc.combat.on) {
      e.preventDefault();
      return T.combatStep(e.key === 'PageDown' ? 'tcnext' : 'tcprev');
    }
    // отмена и повтор правок сцены: токены, стены, рисунки, свет, туман
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY') && !TS.player) {
      e.preventDefault();
      return T.histGo(e.code === 'KeyY' || e.shiftKey ? 1 : -1);
    }
    // Ctrl+C — запомнить выбранные токены; Ctrl+V — вставить под мышью отдельными существами:
    // у каждой копии свои хиты и состояния, имя со следующим номером («Гоблин 3»); копия персонажа — статист с его именем и картинкой
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && !TS.player) {
      const G = TS.multi.length ? TS.multi.filter(t => TS.sc.tokens.includes(t)) : TS.sel ? [TS.sel] : [];
      if (!G.length) return;
      e.preventDefault();
      TS.clip = G.map(t => JSON.parse(JSON.stringify(t)));
      return toast(`Скопировано: ${G.length}. Ctrl+V — вставить под мышью`);
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV' && !TS.player && (TS.clip || []).length) {
      e.preventDefault();
      const c = cell(),
        [mx, my] = TS.mouseW || T.viewCenter(),
        A = TS.clip,
        ox = Math.min(...A.map(t => t.x)),
        oy = Math.min(...A.map(t => t.y)),
        made = [];
      for (const src of A) {
        const t = JSON.parse(JSON.stringify(src));
        t.id = uid();
        // персонаж по ссылке — отдельный статист с его именем и картинкой, без связи с листом
        if (t.charId) {
          const ch = TS.chars[t.charId];
          t.img = t.img || (ch && ((ch.token && ch.token.img) || ch.portrait)) || '';
          delete t.charId;
          t.name = t.name || (ch && ch.name) || 'Статист';
        }
        if (!t.prop && !t.ground) t.name = T.multi.nextName(T.multi.baseName(t.name), true);
        delete t.party;
        delete t.att;
        t.x = Math.round((mx - c / 2 + (src.x - ox)) / c) * c;
        t.y = Math.round((my - c / 2 + (src.y - oy)) / c) * c;
        TS.sc.tokens.push(t);
        made.push(t);
      }
      TS.multi = made.length > 1 ? made : [];
      TS.sel = made.length === 1 ? made[0] : null;
      TS.dirtyVis = true;
      save();
      push();
      panel();
      draw();
      return toast(`Вставлено: ${made.length}`);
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
      if (T.hud && T.hud.cur) return T.hud.close();
      if (T.notes && $('.tb-note', TS.root)) return T.notes.shut();
      if (TS.drag && TS.drag.poly) return finishPoly(false);
      // выбранные свет и стены — снять выбор (токены, группу и рисунок снимает ui-select.js — после окон и меню)
      if (!TS.wallStart && !TS.drag && (TS.selLight || TS.selWall)) {
        TS.selLight = TS.selWall = null;
        TS.selLights = [];
        TS.selWalls = [];
        panel();
      }
      TS.wallStart = null;
      TS.drag = null;
      draw();
    }
    if (e.key === 'Enter' && TS.drag && TS.drag.poly) return finishPoly(true);
    // T над токеном — цель атаки (повторное T снимает), Shift+T — еще одна цель; над пустым местом — снять цели.
    // По коду клавиши: работает и в русской раскладке (там это «Е»)
    if (e.code === 'KeyT' && !e.ctrlKey && !e.metaKey && !e.altKey && (!TS.player || TS.netp) && !e.repeat) {
      e.preventDefault();
      const [hx, hy] = TS.hoverAt || [-1e9, -1e9];
      return T.multi.target(tokenAt(hx, hy), e.shiftKey);
    }
    if (T.targets.key(e)) return;
    // стрелки двигают выбранные токены на клетку, с Shift — на полклетки
    if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey && !TS.player && TS.tool === 'select') {
      const G = T.multi.group().filter(q => !q.locked);
      if (G.length) {
        e.preventDefault();
        const st = cell() * (e.shiftKey ? 0.5 : 1),
          dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0,
          dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0;
        for (const q of G) {
          const h = (q.size * cell()) / 2;
          q.x = Math.max(-h, Math.min(TS.sc.w - h, q.x + dx));
          q.y = Math.max(-h, Math.min(TS.sc.h - h, q.y + dy));
        }
        TS.dirtyVis = true;
        save();
        return draw();
      }
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && TS.tool === 'sound' && TS.selSnd && !TS.player) {
      e.preventDefault();
      return T.amb.drop(TS.selSnd);
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && TS.multi.length > 1 && !TS.player) {
      e.preventDefault();
      return T.multi.groupAct('drop');
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && TS.selDraw && !TS.player) {
      T.stayDrop(TS.selDraw);
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      if (TS.selDraw.blocks) TS.dirtyVis = true;
      TS.selDraw = null;
      save();
      panel();
      return draw();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (TS.sel || TS.selLight || TS.selWall) && !TS.player) {
      if (TS.sel) {
        // правки до удаления — отдельным шагом истории, удаление — своим (с подписью для Ctrl+Z)
        if (T.histNote) T.histNote();
        TS.histLab = 'удаление токена';
        dropToken(TS.sel);
        toast('Токен удален — Ctrl+Z вернуть');
      } else if (TS.selLight) {
        const G = new Set(selGroup('selLights', TS.selLight));
        TS.sc.lights = TS.sc.lights.filter(l => !G.has(l));
        TS.selLight = null;
        TS.selLights = [];
        if (G.size > 1) toast(`Убрано источников света: ${G.size}. Вернуть — Ctrl+Z`);
      } else {
        const G = new Set(selGroup('selWalls', TS.selWall));
        TS.sc.walls = TS.sc.walls.filter(w => !G.has(w));
        TS.selWall = null;
        TS.selWalls = [];
        if (G.size > 1) toast(`Убрано стен: ${G.size}. Вернуть — Ctrl+Z`);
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
      // метка — G (П): P (З) — книга заклинаний персонажа везде (hotkeys.js, решение автора 14.12.2026)
      g: 'ping',
      d: 'draw',
      f: 'fog',
      h: 'ter',
      р: 'ter',
      n: 'note',
      т: 'note',
      j: 'link',
      о: 'link',
      s: 'sound',
      ы: 'sound',
      а: 'fog',
      м: 'select',
      к: 'measure',
      ц: 'walls',
      д: 'light',
      п: 'ping',
      в: 'draw',
      x: 'vfx',
      ч: 'vfx',
      b: 'break',
      и: 'break',
    }[e.key.toLowerCase()];
    if (k && !e.ctrlKey && can('tool:' + k)) setTool(k);
  }
  // ход токеном со стороны (игрок по сети): к сетке, стены, зоны. false — путь закрыт стеной
  function stepTo(t, x, y) {
    const sx = t.x,
      sy = t.y;
    // ход игрока уже привязан у него; ведущий привязывает так же (сетка сцены одна), кроме токена «без привязки»
    [t.x, t.y] = snapTok(TS.sc.grid, t.size, x, y, t.free);
    if (wallHit(t, sx, sy)) {
      [t.x, t.y] = [sx, sy];
      return false;
    }
    if (t.x !== sx || t.y !== sy) runZones(t, sx + (t.size * cell()) / 2, sy + (t.size * cell()) / 2);
    return true;
  }
  return { onDown, onMove, onUp, onWheel, onKeyUp, onKey, stepTo, moveLimit };
}
export { makeInput };
