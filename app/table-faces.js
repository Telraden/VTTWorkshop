import { TS, can } from './table-state.js';
import { HTM, esc, icon, toast, uid } from './util.js';
import { Net } from './data-io.js';
import { Act } from './actions.js';
import { Pop } from './table-pop.js';
// Стол: облики токена (решение автора 26.12.2026 по Token Flip: «можно добить нашу»). У токена несколько картинок: щелчок по
// кнопке меню токена — следующая, удержание или правый щелчок — список. t.faces — [{ id, name, img, as, size, gm }]: as — имя
// токена в этом облике, size — размер, gm — игроку не видно (net-view.js). К ним добавляются облики персонажа из хроники
// (c.looks). t.fid — какой сейчас. Игрок с правом «Имя и картинка» меняет облик просьбой face:<токен>:<облик> (net-zone.js).
// Смена картинки у любого токена видна переворотом. VTT Workshop © Sardor Isakhodjaev
const MS = 340;
function makeFaces(T) {
  const seen = new Map();
  const charOf = t => t.charId && TS.chars[t.charId];
  function list(t) {
    const own = t.faces || [],
      c = charOf(t),
      looks = ((c && c.looks) || []).filter(l => l && l.img && !own.some(f => f.img === l.img)),
      // своих обликов нет, а в хронике есть: первый — картинка самого персонажа
      base = !own.length && looks.length ? [{ id: 'base', name: 'Обычный', img: '' }] : [];
    return [...base, ...own, ...looks.map(l => ({ id: l.id, name: l.name || 'Облик', img: l.img }))];
  }
  const cur = (t, L = list(t)) =>
    Math.max(
      0,
      L.findIndex(f => (t.fid ? f.id === t.fid : (f.img || '') === (t.img || '')))
    );
  const src = (t, f) => {
    const c = charOf(t);
    return f.img || (c && ((c.token && c.token.img) || c.portrait)) || '';
  };
  function put(t, id) {
    const f = list(t).find(q => q.id === id);
    if (!f) return;
    if (TS.netp) return Net.send('zone', { id: `face:${t.id}:${f.id}`, sid: TS.sc.id });
    if (f.img) t.img = f.img;
    else delete t.img;
    if (f.as) t.name = f.as;
    if (f.size) t.size = f.size;
    t.fid = f.id;
    TS.dirtyVis = true;
    T.save();
    T.push();
    T.panel();
    T.draw();
    return f;
  }
  function next(t) {
    const L = list(t);
    if (L.length < 2) return toast('Облик один. Добавить другие — «Настройки токена», вкладка «Вид»');
    return put(t, L[(cur(t, L) + 1) % L.length].id);
  }
  function pick(t, at) {
    const L = list(t),
      i = cur(t, L),
      el = Pop.open(
        at || T.menus.tokRect(t),
        `<div class="fcs">${L.map(
          (f, n) =>
            `<button type="button" class="fcs-b${n === i ? ' on' : ''}" data-fcs="${esc(f.id)}" aria-pressed="${n === i}">${src(t, f) ? `<img src="${esc(src(t, f))}" alt="">` : icon('u-token')}<span>${esc(f.name)}</span></button>`
        ).join('')}</div>`,
        { title: 'Облик: ' + (t.name || 'токен'), id: 'faces', cls: 'fcs-pop' }
      );
    if (el)
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-fcs]'),
          q = TS.sc.tokens.find(x => x.id === t.id);
        if (!b) return;
        Pop.close();
        if (q) put(q, b.dataset.fcs);
      });
  }
  // ---------- вкладка «Вид» настроек токена ----------
  const html = t =>
    HTM`<h4>Облики</h4>${(t.faces || [])
      .map(
        f => HTM`<div class="fcs-r">${src(t, f) ? `<img src="${esc(src(t, f))}" alt="">` : `<span class="fcs-n">${icon('u-token')}</span>`}\
          <input data-fcf="name" data-fid="${esc(f.id)}" value="${esc(f.name)}" aria-label="Название облика" data-tip="Название в списке">\
          <input data-fcf="as" data-fid="${esc(f.id)}" value="${esc(f.as || '')}" placeholder="имя токена" aria-label="Имя токена в этом облике" data-tip="Имя токена в этом облике. Пусто — не меняется">\
          <input type="number" min="0.5" step="0.5" data-fcf="size" data-fid="${esc(f.id)}" value="${f.size || ''}" aria-label="Размер" data-tip="Размер, клеток">\
          <button type="button" class="btn ghost sm" data-fcgm="${esc(f.id)}" aria-pressed="${!!f.gm}" data-tip="${f.gm ? 'Игрок этого облика не видит' : 'Игрок видит этот облик в списке'}" aria-label="Виден игроку">${icon(f.gm ? 'u-hide' : 'u-show')}</button>\
          <button type="button" class="btn ghost sm" data-fcx="${esc(f.id)}" data-tip="Убрать облик" aria-label="Убрать облик">${icon('delete')}</button></div>`
      )
      .join('')}<button type="button" class="btn ghost sm" data-fcadd="1">Добавить облик…</button>\
      <p class="small muted">Кнопка «Облик» в меню токена: щелчок — следующий, удержание — список.${
        charOf(t) && (charOf(t).looks || []).length ? ' Облики персонажа из хроники уже в списке.' : ''
      }</p>`;
  // поля и кнопки вкладки; true — разобрано (token-cfg.js)
  function field(t, el) {
    const f = el.dataset.fcf && (t.faces || []).find(q => q.id === el.dataset.fid);
    if (!f) return false;
    const v = el.value.trim();
    if (el.dataset.fcf === 'size') {
      if (Number(v) > 0) f.size = Math.max(0.5, Number(v));
      else delete f.size;
    } else if (v || el.dataset.fcf === 'as') f[el.dataset.fcf] = v;
    T.save();
    return true;
  }
  async function click(t, b, redraw) {
    const D = b.dataset;
    if (D.fcadd) {
      const img = await api.imgPick({ ref: true });
      if (!img) return true;
      t.faces = t.faces || [];
      // первый облик — тот, что сейчас
      if (!t.faces.length) t.faces.push({ id: uid(), name: 'Обычный', img: t.img || '', as: t.name || '', size: Number(t.size) || 1 });
      t.faces.push({ id: uid(), name: 'Облик ' + (t.faces.length + 1), img, as: t.name || '', size: Number(t.size) || 1 });
    } else if (D.fcx) {
      t.faces = t.faces.filter(f => f.id !== D.fcx);
      if (!t.faces.length) delete t.faces;
    } else if (D.fcgm) {
      const f = t.faces.find(q => q.id === D.fcgm);
      if (f.gm) delete f.gm;
      else f.gm = true;
    } else return false;
    T.save();
    redraw();
    return true;
  }
  // ---------- переворот при смене картинки ----------
  // s — картинка токена сейчас; ответ — какую рисовать, ширина переворота — в T.motion.around
  function turn(t, s) {
    const o = seen.get(t.id);
    if (!o || o.sc !== TS.sc.id) return (seen.set(t.id, { sc: TS.sc.id, src: s, t0: 0, old: '' }), s);
    if (o.src !== s) Object.assign(o, { old: o.src, src: s, t0: performance.now() });
    if (!o.t0) return s;
    const u = (performance.now() - o.t0) / MS;
    if (u >= 1 || !o.old) return ((o.t0 = 0), s);
    requestAnimationFrame(() => T.draw());
    return u < 0.5 ? o.old : s;
  }
  function squash(t) {
    const o = seen.get(t.id);
    return o && o.t0 ? Math.max(0.04, Math.abs(Math.cos(((performance.now() - o.t0) / MS) * Math.PI))) : 1;
  }
  // просьба игрока: свой токен, право «Имя и картинка», облик не для ведущего
  function netGo(e, own) {
    const m = String(e.id).match(/^face:([^:]+):([^:]+)$/),
      t = m && TS.sc.tokens.find(q => q.id === m[1]),
      f = t && list(t).find(q => q.id === m[2]);
    if (!t || !f || f.gm || !own(t.charId) || !(e.perms || {}).look) return;
    put(t, f.id);
  }
  // удержание кнопки «Облик» и правый щелчок по ней — список
  let hold = 0,
    held = false;
  const btn = e => TS.root && e.target.closest && e.target.closest('[data-hud="face"]'),
    openList = b => {
      const t = T.hud.cur;
      held = true;
      if (t) pick(t, b.getBoundingClientRect());
    };
  document.addEventListener(
    'pointerdown',
    e => {
      const b = btn(e);
      clearTimeout(hold);
      held = false;
      if (b && e.button === 0) hold = setTimeout(() => openList(b), 420);
      if (b && e.button === 2) openList(b);
    },
    true
  );
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => clearTimeout(hold), true);
  Act.add('tokFace', {
    name: 'Следующий облик токена',
    kind: 'Стол',
    when: () => !!(TS.root && TS.root.isConnected && TS.sel && list(TS.sel).length > 1 && (!TS.player || can('look', TS.sel))),
    run: () => next(TS.sel),
  });
  return { list, cur, put, next, pick, html, field, click, turn, squash, netGo, held: () => held };
}
export { makeFaces };
