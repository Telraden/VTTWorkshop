import { TS, netOwn } from './table-state.js';
import { memo, memoSet } from './map-3d.js';
import { Facing } from './table-facing.js';
import { icon, toast } from './util.js';
// 3D-стол: «Следить» и «Из глаз» (находки по 3D Canvas, решение автора 26.12.2026; код свой).
//  — «Следить»: камера плавно встает над тем, чей ход, над выбранным токеном и идет за ним. Свой выбор на каждом компьютере;
//  — «Из глаз»: сцена глазами выбранного токена (у игрока — своего). Правая кнопка — оглядеться, Esc, колесо назад и та же
//    кнопка возвращают обычный вид. Туман и скрытое — как в обычном виде: ничего лишнего игрок не увидит.
// VTT Workshop © Sardor Isakhodjaev
const btnHtml = () =>
  [
    ['follow', 'u-target', 'Следить за тем, чей ход, и за выбранным токеном'],
    ['eye', 'u-show', 'Смотреть глазами выбранного токена; Esc — обратно'],
  ]
    .map(
      ([k, i, n]) =>
        `<button type="button" class="tb-ib" data-m3="${k}" data-tip="${n}" aria-label="${n}" aria-pressed="false">${icon(i)}</button>`
    )
    .join('');
const me = () =>
  !TS.sc || !TS.player
    ? null
    : TS.sc.tokens.find(t => t.charId && t.charId === TS.netChar) || (TS.netp && TS.sc.tokens.find(t => netOwn(t))) || null;
const byId = id => (id && TS.sc && TS.sc.tokens.find(t => t.id === id)) || null;

// o: { S() — сцена 3D, T() — стол, cam() — перерисовать камеру, seen(t), k(sc) — точек карты в единице высоты }
function makeCam(o) {
  let was = {}, // за кем шли: { act, sel, id, at }
    eye = null, // { id, face, yaw, pitch — прежняя камера, s }
    raf = 0;
  const center = (x, y) => {
    const V = TS.view;
    V.x = TS.cv.clientWidth / 2 - x * V.s;
    V.y = TS.cv.clientHeight / 2 - y * V.s;
  };
  // плавно, но коротко; без анимации, если так настроена система
  function fly(x, y) {
    cancelAnimationFrame(raf);
    const V = TS.view,
      sc = TS.sc,
      a = [(TS.cv.clientWidth / 2 - V.x) / V.s, (TS.cv.clientHeight / 2 - V.y) / V.s],
      t0 = performance.now(),
      ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 380;
    const step = () => {
      raf = 0;
      if (!o.S() || TS.sc !== sc || (TS.drag && TS.drag.pan)) return;
      const k = Math.min(1, (performance.now() - t0) / ms),
        e = 1 - Math.pow(1 - k, 3);
      center(a[0] + (x - a[0]) * e, a[1] + (y - a[1]) * e);
      o.cam();
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  // зовет каждая перерисовка стола (не камеры): сменился ход, выбор или место того, за кем идем
  function follow() {
    const sc = TS.sc,
      act = sc.combat && sc.combat.on ? sc.combat.active : '',
      sel = (TS.sel && TS.sel.id) || '';
    if (was.sc !== sc.id) was = { sc: sc.id, act, sel, id: '', at: '' };
    if (act !== was.act) was.id = act || sel;
    else if (sel && sel !== was.sel) was.id = sel;
    was.act = act;
    was.sel = sel;
    const t = byId(was.id),
      at = t && o.seen(t) ? o.T().tc(t) : null,
      sig = at ? was.id + at.map(Math.round) : '';
    if (sig === was.at || TS.drag) return;
    was.at = sig;
    if (at && memo().follow && !eye && !o.busy()) fly(...at);
  }
  // глаза стоят на высоте головы фигурки; повернули токен — повернулся и взгляд
  function look() {
    if (!eye) return;
    const S = o.S(),
      t = byId(eye.id);
    if (!t || eye.sc !== TS.sc.id || !o.seen(t) || TS.view.s < eye.s * 0.98) return leave();
    const [x, y] = o.T().tc(t),
      s = t.size * o.T().cell(),
      f = Facing.has(t) ? Facing.f(t) : null;
    if (f != null && f !== eye.face) S.v.yaw = (-f * Math.PI) / 180;
    eye.face = f;
    const h = S.hAt(x, y) + Math.max(0, (Number(t.elev) || 0) * o.k(TS.sc)) + s * 0.88,
      sig = [x, y, h, s].join();
    if (eye.sig === sig) return;
    eye.sig = sig;
    S.eyeAt({ x, y, h, near: s * 0.04 });
  }
  function enter() {
    const S = o.S(),
      t = (TS.sel && (!TS.player || !TS.netp || netOwn(TS.sel)) && TS.sel) || me();
    if (!t || t.prop) return toast(TS.player ? 'На этой сцене нет твоего токена' : 'Сначала выбери токен', 'bad');
    eye = { id: t.id, sc: TS.sc.id, yaw: S.v.yaw, pitch: S.v.pitch, s: TS.view.s, face: null };
    center(...o.T().tc(t));
    if (Facing.has(t)) S.v.yaw = (-Facing.f(t) * Math.PI) / 180;
    look();
    o.T().draw();
  }
  function leave() {
    if (!eye) return;
    const S = o.S(),
      e = eye,
      t = byId(e.id);
    eye = null;
    if (S) {
      Object.assign(S.v, { yaw: e.yaw, pitch: e.pitch });
      S.eyeAt(null);
    }
    if (e.sc === (TS.sc && TS.sc.id)) {
      TS.view.s = e.s;
      if (t && TS.cv) center(...o.T().tc(t));
      if (S) o.T().draw();
    }
    o.sync();
  }
  return {
    follow,
    look,
    leave,
    // чьими глазами: эту фигурку не рисуем, стены — в полный рост
    eyeId: () => (eye ? eye.id : ''),
    act(k) {
      if (k === 'eye') eye ? leave() : enter();
      else {
        memoSet({ follow: !memo().follow });
        was.at = '';
        if (!was.id && TS.sel) was.id = TS.sel.id;
        o.T().draw();
      }
      o.sync();
    },
    end() {
      cancelAnimationFrame(raf);
      eye = null;
      was = {};
    },
  };
}
export { makeCam, btnHtml };
