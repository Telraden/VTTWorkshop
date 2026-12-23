import { TS } from './table-state.js';
import { Parts, esc, toast } from './util.js';
import { G$ } from './reg.js';
import { MapNest } from './map-nest.js';
// Стол: блок «масштаб карты» в углу для вложенных карт (мир → материк → зона → подробная карта). Кнопка «+» открывает карту,
// привязанную к месту под курсором (или к центру экрана), «−» — родительскую карту, крошки «Мир › Материк › Зона» — любую
// из цепочки. Сцена карты создается один раз (поле mapId) и дальше переиспользуется; токены остаются в своих сценах.
// Связи хранятся в самих картах (map-nest.js, поля child и parent). Блок виден только у ведущего на сцене, сделанной из карты.
// VTT Workshop © Sardor Isakhodjaev
const kit = () => G$.Table && G$.Table.kit;
let key = '',
  busy = false,
  cache = null, // { maps, t }
  pop = false,
  cur = { x: 0, y: 0, t: 0 }; // последняя точка курсора над столом, в координатах сцены
const hud = () => TS.root && TS.root.querySelector('.tb-nest');
async function maps(fresh) {
  if (!fresh && cache && Date.now() - cache.t < 2500) return cache.maps;
  const st = await Parts.load('maps', 'maps').catch(() => null);
  cache = { maps: (st && st.maps) || [], t: Date.now() };
  return cache.maps;
}
// где сейчас смотрит ведущий: курсор над столом (если двигали недавно), иначе центр видимой части; в координатах карты
function focusPoint(sc) {
  const k = sc.mapK || 1,
    cv = TS.cv;
  if (cur.t && Date.now() - cur.t < 6000) return [cur.x / k, cur.y / k];
  if (!cv) return [sc.w / 2 / k, sc.h / 2 / k];
  return [(cv.clientWidth / 2 - TS.view.x) / TS.view.s / k, (cv.clientHeight / 2 - TS.view.y) / TS.view.s / k];
}
// перейти на сцену карты id: найденная переиспользуется, иначе создается из карты; focus — точка карты, к которой подвести вид
async function go(id, focus) {
  if (busy) return;
  busy = true;
  try {
    // сцена карты — в кампании текущей сцены: из другой кампании стол ушел бы при следующем открытии
    const camp = (TS.sc && TS.sc.camp) || '';
    let sc = TS.store.scenes.find(s => s.mapId === id && (s.camp || '') === camp);
    if (!sc) {
      sc = await G$.Maps.sceneOf(id);
      if (!sc) return toast('Карта не найдена', 'bad');
      sc.camp = camp;
      TS.store.scenes.push(sc);
    }
    cur.t = 0;
    kit().goScene(sc);
    if (focus && TS.cv) {
      const k = sc.mapK || 1,
        s = Math.min(TS.view.s * 2.6, 12);
      TS.view.s = s;
      TS.view.x = TS.cv.clientWidth / 2 - focus[0] * k * s;
      TS.view.y = TS.cv.clientHeight / 2 - focus[1] * k * s;
      kit().draw();
    }
  } catch (e) {
    toast('Не удалось открыть карту: ' + (e.message || e), 'bad');
  } finally {
    busy = false;
    key = '';
  }
}
async function zoomIn(btn) {
  const all = await maps(true),
    sc = TS.sc,
    m = MapNest.byId(all, sc.mapId);
  if (!m) return;
  const [x, y] = focusPoint(sc),
    hit = MapNest.hitLink(all, m, x, y, m.cell * 1.5),
    kids = MapNest.children(all, m.id);
  if (hit) return go(hit.child);
  if (kids.length === 1) return go(kids[0].id);
  if (!kids.length) return toast('К этой карте ничего не привязано: свяжи область или метку с вложенной картой в Картографе', 'bad');
  pop = !pop;
  render(btn);
}
async function zoomOut() {
  const all = await maps(true),
    sc = TS.sc,
    m = MapNest.byId(all, sc.mapId),
    P = m && m.parent && MapNest.byId(all, m.parent);
  if (!P) return;
  const lk = MapNest.linksOf(all, P).find(l => l.child === m.id);
  go(P.id, lk ? [lk.anchor.x, lk.anchor.y] : null);
}
// низ блока — над тем, что лежит поверх карты внизу справа: панель быстрых действий (1440) и нижняя шторка панели (390).
// Берется полоса наибольшей ширины блока (с раскрытым списком), чтобы блок не прыгал, когда список открывают.
function place(el) {
  const holder = el.parentElement;
  if (!holder) return;
  const H = holder.getBoundingClientRect(),
    wMax = Math.min(innerWidth * 0.46, 420) + 16,
    x1 = H.right - 12 - wMax,
    x2 = H.right - 12;
  let b = 12;
  for (const o of (el.closest('.tb') || holder).querySelectorAll('.tb-hot, .tb-side')) {
    const cs = getComputedStyle(o);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !/absolute|fixed/.test(cs.position)) continue;
    const r = o.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= x1 || r.left >= x2 || r.bottom < H.bottom - 40) continue;
    b = Math.max(b, Math.round(H.bottom - r.top + 8));
  }
  // над шторкой блок не должен уходить выше середины карты
  b = Math.min(b, Math.round(H.height * 0.7));
  if (el.style.bottom !== b + 'px') el.style.bottom = b + 'px';
}
async function render() {
  const el = hud(),
    sc = TS.sc;
  if (!el || !sc) return;
  const all = await maps(),
    m = MapNest.byId(all, sc.mapId);
  if (!m) return el.remove();
  // фокус на кнопке блока переживает перерисовку («+» раскрывает список, а фокус остается на «+»)
  const fa = el.contains(document.activeElement) ? document.activeElement : null,
    fk =
      fa &&
      (fa.dataset.nsin
        ? '[data-nsin]'
        : fa.dataset.nsout
          ? '[data-nsout]'
          : fa.dataset.nsgo
            ? `[data-nsgo="${CSS.escape(fa.dataset.nsgo)}"]`
            : '');
  const C = MapNest.chain(all, m.id),
    kids = MapNest.children(all, m.id);
  el.morphHTML = `<div class="tb-nest-cr" aria-label="Вложенность карт">${C.map((x, i) =>
    i === C.length - 1
      ? `<b>${esc(x.name)}</b>`
      : `<button type="button" class="tb-nest-c" data-nsgo="${esc(x.id)}">${esc(x.name)}</button>`
  ).join(
    '<span class="muted"> › </span>'
  )}</div><div class="tb-nest-b"><button type="button" class="tb-ib" data-nsout="1" data-tip="Наружу: к родительской карте" aria-label="Наружу: к родительской карте"${m.parent && MapNest.byId(all, m.parent) ? '' : ' disabled'}>−</button><button type="button" class="tb-ib" data-nsin="1" data-tip="Вглубь: в карту, привязанную к месту под курсором или в центре экрана" aria-label="Вглубь: в карту, привязанную к месту под курсором или в центре экрана"${kids.length ? '' : ' disabled'}>+</button></div>${
    pop && kids.length
      ? `<ul class="tb-nest-l">${kids.map(k => `<li><button type="button" class="tb-nest-c" data-nsgo="${esc(k.id)}">${esc(k.name)}</button></li>`).join('')}</ul>`
      : ''
  }`;
  const nb = el.querySelector('[data-nsin]');
  if (nb) nb.setAttribute('aria-expanded', pop && kids.length ? 'true' : 'false');
  if (fk) {
    const f = el.querySelector(fk);
    if (f && !f.disabled) f.focus();
  }
  place(el);
}
function mount() {
  const root = TS.root,
    sc = TS.sc;
  if (!root || !sc || TS.player || !sc.mapId) {
    const h = hud();
    if (h) h.remove();
    key = '';
    return;
  }
  const holder = root.querySelector('.tb-c');
  if (!holder) return;
  let el = hud();
  if (!el) {
    el = document.createElement('div');
    el.className = 'tb-nest';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Масштаб карты');
    holder.appendChild(el);
    key = '';
    el.addEventListener('pointerdown', e => e.stopPropagation());
    // Esc закрывает раскрытый список вложенных карт и возвращает фокус на «+»
    el.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !pop) return;
      e.preventDefault();
      e.stopPropagation();
      pop = false;
      const f = el.querySelector('[data-nsin]');
      if (f) f.focus();
      render();
    });
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.nsgo) {
        pop = false;
        return go(b.dataset.nsgo);
      }
      if (b.dataset.nsout) return zoomOut();
      if (b.dataset.nsin) return zoomIn(b);
    });
    const cv = TS.cv;
    if (cv && !cv._nest) {
      cv._nest = true;
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect();
        if (TS.d3) return void (cur = { x: TS.mouseW ? TS.mouseW[0] : 0, y: TS.mouseW ? TS.mouseW[1] : 0, t: TS.mouseW ? Date.now() : 0 });
        cur = { x: (e.clientX - r.left - TS.view.x) / TS.view.s, y: (e.clientY - r.top - TS.view.y) / TS.view.s, t: Date.now() };
      });
    }
  }
  const k = sc.id + '|' + sc.mapId;
  if (k !== key) {
    key = k;
    pop = false;
    cache = null;
    render();
  } else place(el);
}
setInterval(mount, 500);
const MapNestTable = { go, zoomIn, zoomOut, mount, render };
export { MapNestTable };
