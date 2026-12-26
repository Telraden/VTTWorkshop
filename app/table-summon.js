import { TS, dropToken } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, $, h, clone, esc, icon, rollExpr, toast } from './util.js';
import { Net } from './data-io.js';
import { Act } from './actions.js';
import { snapTok } from './grid-snap.js';
import { charSide, combatSide, sideOf } from './token-side.js';
// Стол: призыв и превращение (решения автора 26.12.2026 по Automated Evocations и Portal: «2 да, 3 да»). Окно «Призыв»:
// кого (спутник персонажа, заготовка, другой лист кампании), сколько (число или бросок), дальность; дальше место выбирается щелчком по
// карте: круг дальности, тень токена на клетке, стена не пускает (Shift у ведущего — все равно поставить). Призванный помнит,
// кто его призвал (t.sum), «Отпустить призванных» убирает всех. Игрок ставит только своих спутников: просьба ведущему
// «pplace» с точкой (net-zone.js). Превращение: облик (имя, картинка, размер) или целиком числа заготовки либо другой лист;
// прежний токен лежит в t.was, «Вернуть облик» возвращает его. Модуль ленивый (lazy.js, summon). VTT Workshop © Sardor Isakhodjaev
const kit = () => G$.Table.kit;
const cell = () => kit().cell();
const mine = id => TS.sc.tokens.filter(t => t.sum === id);
const nm = t => t.name || 'Токен';
const FX = [
  ['arcane', 'Магия'],
  ['fire', 'Огонь'],
  ['frost', 'Лед'],
  ['holy', 'Святой свет'],
  ['shadow', 'Тьма'],
  ['slime', 'Природа, слизь'],
  ['smoke', 'Дым'],
  ['', 'без эффекта'],
];
const boom = (x, y, el, size = 1) => el && kit().vfxFire({ k: 'summon', el, x, y, x2: x + cell() * size, y2: y, n: 1, h: 1 });

// ---------- место на карте ----------
let P = null;
// можно ли поставить в точку: '' или причина отказа
function why(o, x, y) {
  const T = kit();
  if (x < 0 || y < 0 || x > TS.sc.w || y > TS.sc.h) return 'За краем карты';
  if (!o.from) return '';
  const [ax, ay] = T.tc(o.from),
    d = Math.hypot(x - ax, y - ay);
  if (o.range && d > (o.range + (Number(o.from.size) || 1) / 2 + 0.01) * cell()) return 'Дальше, чем можно';
  if (d > 1) {
    const hit = T.cast(ax, ay, x - ax, y - ay, T.moveBlockers(o.from));
    if (hit && Math.hypot(hit[0] - ax, hit[1] - ay) < d - 1) return 'Мешает стена';
  }
  return '';
}
function spot(o, e) {
  const [mx, my] = kit().toWorld(e),
    s = (Number(o.size) || 1) * cell(),
    [x, y] = snapTok(TS.sc.grid, Number(o.size) || 1, mx - s / 2, my - s / 2, e.altKey);
  return [x + s / 2, y + s / 2];
}
function stop(done) {
  if (!P) return;
  const p = P;
  P = null;
  TS.placing = null;
  p.bar.remove();
  for (const [ev, f] of p.on) window.removeEventListener(ev, f, true);
  if (TS.cv) TS.cv.style.cursor = '';
  kit().draw();
  p.res(done ? p.out : p.out.length ? p.out : null);
}
// o = { from, range (клеток), size, n, name, img, each(x, y) }; ответ — точки [[x, y], …] или null
function place(o) {
  stop();
  return new Promise(res => {
    const T = kit(),
      bar = h('<div class="tb-place" role="status"></div>'),
      text = () =>
        (bar.innerHTML = HTM`<span>Поставь: <b>${esc(o.name)}</b>${o.n > 1 ? `, осталось ${o.n - P.out.length}` : ''}</span>\
          <button type="button" class="btn ghost sm" data-plx="1">${P.out.length ? 'Хватит' : 'Отмена'}</button>`);
    const over = e => e.target === TS.cv,
      move = e => {
        if (!TS.cv || !TS.cv.isConnected) return stop();
        P.at = over(e) ? spot(o, e) : null;
        P.no = P.at ? why(o, ...P.at) : '';
        TS.cv.style.cursor = P.no ? 'not-allowed' : 'copy';
        T.draw();
      },
      down = e => {
        if (e.target.closest && e.target.closest('[data-plx]')) return;
        if (!over(e) || e.button === 1) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.button === 2) return stop();
        const at = spot(o, e),
          no = why(o, ...at);
        if (no && !(e.shiftKey && !TS.player)) return toast(no + (TS.player ? '' : '. Shift+щелчок — все равно поставить'), 'bad');
        P.out.push(at);
        if (o.each) o.each(...at);
        if (P.out.length >= o.n) return stop(true);
        text();
      },
      // щелчок и меню после нажатия карте не нужны
      eat = e => over(e) && (e.preventDefault(), e.stopImmediatePropagation()),
      key = e => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        stop();
      };
    P = { res, out: [], bar, at: null, no: '', on: [['pointermove', move], ['pointerdown', down], ['contextmenu', eat], ['keydown', key]] }; // prettier-ignore
    bar.onclick = e => e.target.closest('[data-plx]') && stop();
    text();
    (TS.cv.parentElement || TS.root).appendChild(bar);
    for (const [ev, f] of P.on) window.addEventListener(ev, f, true);
    // рисует кадр стола (table-draw.js): круг дальности, занятые точки и тень токена
    TS.placing = c => {
      const g = cell(),
        k = 1 / TS.view.s,
        s = (Number(o.size) || 1) * g;
      c.save();
      if (o.from && o.range) {
        const [ax, ay] = T.tc(o.from);
        c.beginPath();
        c.arc(ax, ay, (o.range + (Number(o.from.size) || 1) / 2) * g, 0, 7);
        c.fillStyle = 'rgba(94,232,220,.07)';
        c.fill();
        c.lineWidth = 2 * k;
        c.strokeStyle = 'rgba(94,232,220,.8)';
        c.setLineDash([8 * k, 6 * k]);
        c.stroke();
        c.setLineDash([]);
      }
      if (P && P.at) {
        const [x, y] = P.at,
          im = o.img && T.img(o.img);
        c.globalAlpha = P.no ? 0.35 : 0.75;
        c.beginPath();
        c.arc(x, y, s / 2 - 2, 0, 7);
        c.fillStyle = '#1a8f86';
        c.fill();
        if (im) {
          c.save();
          c.clip();
          const r = Math.max(s / im.width, s / im.height);
          c.drawImage(im, x - (im.width * r) / 2, y - (im.height * r) / 2, im.width * r, im.height * r);
          c.restore();
        }
        c.globalAlpha = 1;
        c.lineWidth = 3 * k;
        c.strokeStyle = P.no ? '#ff6b6b' : '#5ee8dc';
        c.stroke();
      }
      c.restore();
    };
    T.draw();
  });
}

// ---------- кого можно призвать ----------
async function choices(from) {
  const out = [],
    ch = from && from.charId && TS.chars[from.charId],
    pets = ch && G$.Pets ? await G$.Pets.petsOf(ch) : [];
  for (const c of pets) out.push({ k: 'c:' + c.id, g: 'Спутники', name: c.name || 'Без имени', img: (c.token || {}).img || c.portrait || '', size: Number((c.token || {}).size) || 1, pet: c }); // prettier-ignore
  if (TS.player) return out;
  for (const m of TS.mooks || []) out.push({ k: 'm:' + m.id, g: 'Заготовки', name: m.name, img: m.tok.img || '', size: Number(m.tok.size) || 1, mook: m }); // prettier-ignore
  const L = (await api.charList().catch(() => [])) || [],
    camp = TS.store.camp || '';
  for (const c of L)
    if (!c.petOf && c.id !== from.charId && (c.campId || '') === camp)
      out.push({ k: 'c:' + c.id, g: 'Листы кампании', name: c.name || 'Без имени', img: c.portrait || '', size: 1 });
  return out;
}
const options = (L, sel) =>
  [...new Set(L.map(x => x.g))]
    .map(
      g =>
        `<optgroup label="${g}">${L.filter(x => x.g === g)
          .map(x => `<option value="${esc(x.k)}"${x.k === sel ? ' selected' : ''}>${esc(x.name)}</option>`)
          .join('')}</optgroup>`
    )
    .join('');
// число или формула: 3, 1d4, 2к6+1
function count(v) {
  const s = String(v || '1').trim().replace(/[кдk]/gi, 'd') || '1'; // prettier-ignore
  if (/^\d+$/.test(s)) return { n: Math.max(1, Math.min(30, Number(s))) };
  try {
    const n = rollExpr(s).total;
    return Number.isFinite(n) ? { n: Math.max(0, Math.min(30, n)), roll: s.replace(/d/g, 'к') } : null;
  } catch (e) {
    return null;
  }
}
const unit = () => Number((TS.sc.grid || {}).unit) || 1;
const say = text => G$.Chat && G$.Chat.add({ kind: 'sys', who: 'Призыв', text, vis: 'open' });

// ---------- окно «Призыв» ----------
async function open(from) {
  from = from || TS.sel;
  if (!from) return toast('Выбери токен того, кто призывает');
  const L = await choices(from);
  if (!L.length)
    return toast(TS.player ? 'У персонажа нет спутников: раздел листа «Спутники»' : 'Призывать некого: добавь спутника в листе, сохрани заготовку или создай НИП', 'bad'); // prettier-ignore
  const key = from.charId || from.from || from.id,
    was = (!TS.player && (TS.store.summon || {})[key]) || {},
    un = (TS.sc.grid || {}).unitName || 'клеток',
    box = G$.Modal.open(
      HTM`<h2>Призыв: ${esc(nm(from))}</h2>\
        <div class="grid2"><label class="f">Кого<select data-su="who">${options(L, was.who)}</select></label>\
        <label class="f">Эффект<select data-su="fx">${FX.map(([k, n]) => `<option value="${k}"${k === (was.fx ?? 'arcane') ? ' selected' : ''}>${n}</option>`).join('')}</select></label>\
        <label class="f" data-tip="Число или бросок: 3, 1d4, 2d6+1">Сколько<input data-su="n" value="${esc(was.n || '1')}"></label>\
        <label class="f">Дальность, ${esc(un)}<input data-su="r" inputmode="decimal" value="${esc(was.r || '')}" placeholder="без предела"></label></div>\
        <p class="small muted" data-su-note></p>\
        <div class="row gap wrap"><button type="button" class="btn" data-sugo="1">${icon('u-summon')}Выбрать место</button>${
          mine(from.id).length
            ? `<button type="button" class="btn ghost" data-suoff="1">Отпустить призванных: ${mine(from.id).length}</button>`
            : ''
        }</div>`
    ),
    f = k => $(`[data-su="${k}"]`, box),
    cur = () => L.find(x => x.k === f('who').value) || L[0],
    note = () => {
      const x = cur(),
        one = !x.mook;
      f('n').disabled = one;
      $('[data-su-note]', box).textContent = one
        ? 'У этого существа свой лист, поэтому токен один. Уже стоящий на сцене перейдет на новое место.'
        : 'Каждое существо ставится своим щелчком. Числа берутся из заготовки.';
    };
  note();
  f('who').onchange = note;
  box.onclick = async e => {
    if (e.target.closest('[data-suoff]')) {
      G$.Modal.close();
      return release(from);
    }
    if (!e.target.closest('[data-sugo]')) return;
    const x = cur(),
      c = x.mook ? count(f('n').value) : { n: 1 },
      r = Number(String(f('r').value).replace(',', '.')) || 0,
      fx = f('fx').value;
    if (!c) return toast('Не понимаю, сколько: напиши число или бросок, например 1d4', 'bad');
    if (!TS.player) {
      TS.store.summon = { ...(TS.store.summon || {}), [key]: { who: x.k, n: f('n').value, r: f('r').value, fx } };
      kit().save();
    }
    G$.Modal.close();
    if (c.roll) say(`${nm(from)}: ${c.roll} = ${c.n}`);
    if (!c.n) return toast('Никто не пришел');
    return put(from, x, c.n, r / unit(), fx);
  };
}
// поставить: каждый щелчок — токен
function put(from, x, n, range, fx = 'arcane') {
  const live = () => TS.sc.tokens.find(t => t.id === from.id) || from;
  return place({ from: live(), range, n, name: x.name, img: x.img, size: x.size, each: (px, py) => add(live(), x, px, py, fx) });
}
async function add(from, x, px, py, fx) {
  const T = kit();
  if (TS.netp) {
    Net.send('zone', { id: `pplace:${x.k.slice(2)}:${Math.round(px)},${Math.round(py)}`, sid: TS.sc.id });
    return toast(`«${x.name}»: просьба ушла ведущему`);
  }
  const cid = x.k[0] === 'c' ? x.k.slice(2) : '',
    old = cid && TS.sc.tokens.find(t => t.charId === cid);
  let t = old;
  if (old) {
    const s = ((Number(old.size) || 1) * cell()) / 2;
    old.x = px - s;
    old.y = py - s;
    TS.dirtyVis = true;
    T.save();
  } else if (cid) {
    await T.need([cid]);
    const c = TS.chars[cid];
    if (!c) return toast('Лист не найден', 'bad');
    t = T.addToken({ name: c.name || x.name, charId: cid, size: x.size, ...charSide(c) }, [px, py], true);
  } else t = T.multi.addMooks(1, [px, py], x.mook)[0];
  if (!t) return;
  t.sum = from.id;
  // призванный на стороне призвавшего и скрыт вместе с ним
  if (!old) {
    if (from.side) t.side = from.side;
    else if (!cid && (from.charId || from.pc)) t.side = sideOf(from);
    if (from.hidden) t.hidden = true;
    const row = (TS.sc.combat.list || []).find(q => q.tid === t.id);
    if (row) row.side = combatSide(t);
  }
  if (!t.hidden) boom(px, py, fx, Number(t.size) || 1);
  T.save();
  T.draw();
  return t;
}
function release(from) {
  const L = mine(from.id),
    T = kit();
  if (!L.length) return toast('Призванных нет');
  for (const t of L) {
    if (!t.hidden) boom(...T.tc(t), 'smoke', Number(t.size) || 1);
    dropToken(t);
  }
  TS.dirtyVis = true;
  T.save();
  T.panel();
  T.draw();
  toast(`Призванные отпущены: ${L.length}`);
}

// ---------- превращение ----------
// что остается за токеном при любом облике: место, сторона, слой, кто призвал
const STAY = ['id', 'x', 'y', 'face', 'side', 'layer', 'hidden', 'locked', 'sum', 'floor', 'z'];
async function morph(t) {
  if (!t || TS.player) return;
  if (t.was) return back(t);
  const L = await choices(t);
  let img = '';
  const box = G$.Modal.open(
      HTM`<h2>Превращение: ${esc(nm(t))}</h2>\
        <div class="grid2"><label class="f">В кого<select data-su="who"><option value="">своя картинка</option>${options(L)}</select></label>\
        <label class="f">Эффект<select data-su="fx">${FX.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>\
        <label class="f">Имя<input data-su="name" value="${esc(nm(t))}"></label>\
        <label class="f">Размер, клеток<input type="number" min="0.5" step="0.5" data-su="size" value="${Number(t.size) || 1}"></label></div>\
        <div class="row gap wrap"><button type="button" class="btn ghost sm" data-suimg="1">Картинка…</button>\
        <label class="chk"><input type="checkbox" data-su="all"><span>Вместе с числами: хиты, защиты и атаки нового облика</span></label></div>\
        <p class="small muted">Прежний токен сохранится целиком. «Вернуть облик» — в меню токена.</p>\
        <div class="row gap"><button type="button" class="btn" data-sugo="1">Превратить</button></div>`
    ),
    f = k => $(`[data-su="${k}"]`, box),
    cur = () => L.find(x => x.k === f('who').value),
    sync = () => {
      const x = cur();
      f('all').disabled = !x;
      if (!x) f('all').checked = false;
      else {
        f('name').value = x.name;
        f('size').value = x.size;
      }
    };
  sync();
  f('who').onchange = sync;
  box.onclick = async e => {
    if (e.target.closest('[data-suimg]')) {
      const s = await api.imgPick({ ref: true });
      if (s) {
        img = s;
        toast('Картинка выбрана');
      }
      return;
    }
    if (!e.target.closest('[data-sugo]')) return;
    const x = cur(),
      v = { name: f('name').value.trim() || nm(t), size: Math.max(0.5, Number(f('size').value) || 1), all: f('all').checked, img: img || (x && x.img) || '', fx: f('fx').value }; // prettier-ignore
    if (!x && !img) return toast('Выбери существо или картинку', 'bad');
    G$.Modal.close();
    return turn(t, x, v);
  };
}
async function turn(t, x, v) {
  const T = kit(),
    was = clone(t);
  if (v.all && x) {
    const cid = x.k[0] === 'c' ? x.k.slice(2) : '';
    if (cid) await T.need([cid]);
    for (const k of Object.keys(t)) if (!STAY.includes(k)) delete t[k];
    Object.assign(t, { vision: { dark: 0 }, light: { dim: 0 } }, cid ? { charId: cid } : clone(x.mook.tok));
    if (!cid) t.from = x.mook.id;
  }
  Object.assign(t, { name: v.name, size: v.size }, v.img ? { img: v.img } : {});
  t.was = was;
  after(t, v.fx);
  toast(`${was.name || 'Токен'}: теперь «${t.name}»`);
}
function back(t) {
  const w = t && t.was;
  if (!w) return;
  // числа остались своими — раны, полученные в облике, остаются; с чужими числами возвращаются прежние
  const own = t.charId === w.charId && t.from === w.from,
    keep = own ? ['hp', 'b2', 'b3', 'conds', 'man'] : [];
  const now = {};
  for (const k of [...STAY, ...keep]) if (t[k] !== undefined) now[k] = t[k];
  for (const k of Object.keys(t)) delete t[k];
  Object.assign(t, clone(w), now);
  delete t.was;
  after(t, 'arcane');
  toast(`Облик вернулся: ${nm(t)}`);
}
function after(t, fx) {
  const T = kit();
  if (!t.hidden) boom(...T.tc(t), fx, Number(t.size) || 1);
  TS.dirtyVis = true;
  T.save();
  T.panel();
  T.draw();
}

// ---------- просьбы игрока (net-zone.js) ----------
// точка игрока: сцена, стена между хозяином и местом; не годится — рядом с хозяином
function netAt(owner, x, y) {
  return owner && Number.isFinite(x) && Number.isFinite(y) && !why({ from: owner }, x, y) ? [x, y] : null;
}

Act.add('summonOff', {
  name: 'Отпустить призванных',
  kind: 'Стол',
  when: () => !!(TS.root && TS.root.isConnected && !TS.player && TS.sel && mine(TS.sel.id).length),
  run: () => release(TS.sel),
});
const Summon = { open, place, put, add, release, morph, back, turn, count, choices, why, netAt, mine, stop };
export { Summon };
