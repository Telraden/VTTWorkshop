import { TS } from './table-state.js';
import { G$, reg } from './reg.js';
import { HTM, esc, toast, uid } from './util.js';
import { Pop } from './table-pop.js';
import { bagOf, takeOut, putTo, qtyOf } from './inv-move.js';
import { Chars, Net } from './data-io.js';
// Предметы на карте: вещь на полу (значок предмета, лежит, пока ее не подберут) и контейнеры — сундук, полка, ящик:
// любой токен с отметкой «Открывается» по щелчку показывает содержимое, и из него можно взять вещь.
// Ведущий кладет вещи на пол и в контейнеры из сумки персонажа («Передать предмет» → «На пол» или в контейнер рядом).
// Игрок в сетевой игре берет вещь своему персонажу: просьба уходит ведущему (net.js, «take:»), тот переносит вещь.
// Предмет хранится целиком ({ it, sys }); вещь из другой системы переносится по названию, количеству и цене.
// VTT Workshop © Sardor Isakhodjaev
let T = null;
// адрес картинки предмета для холста: цветной рисунок или значок системы; нет — ''
function iconUrl(it, sys) {
  try {
    const S = G$.Sys && G$.Sys.now(sys),
      E = S && G$.Sys.eng(S),
      G = G$.GURPS4;
    let h = '';
    if (it.icon && typeof it.icon === 'string' && !it.icon.startsWith('ico:')) return it.icon;
    if (E && E.iconOf && /gurps|avpp/.test(sys)) h = E.iconOf(S, 'e', it);
    else if (G && G.artOf) h = G.artOf(it);
    const m = String(h || '').match(/(?:src="|url\(')([^"')]+)/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}
// вещи контейнера: целые предметы (items) и строки «Сундук или торговец» (loot)
const contents = t => [
  ...(t.items || []).map((x, i) => ({ k: 'i', i, name: x.it.name, qty: qtyOf(x.it), x })),
  ...(t.loot || []).map((x, i) => ({ k: 'l', i, name: x.name, qty: Number(x.qty) || 1, price: x.price, x })),
];
// положить вещь на пол рядом с токеном t
function drop(t, it, sys) {
  const c = T.cell(),
    [x, y] = T.freeCell(t.x + c, t.y, 0.5),
    g = { id: uid(), name: it.name || 'Предмет', x, y, size: 0.5, ground: { it, sys }, img: iconUrl(it, sys) };
  TS.sc.tokens.push(g);
  return g;
}
// забрать вещь n (из пола или контейнера) персонажу ch; true — получилось
async function take(t, n, ch, want) {
  if (!t || !ch || t._busy) return false;
  let it, sys;
  if (t.ground) {
    it = t.ground.it;
    sys = t.ground.sys;
  } else {
    const L = contents(t)[n];
    if (!L) return false;
    // просьба по сети: номер строки сверяется с названием (список у ведущего мог измениться)
    if (want && !String((L.x.it ? L.x.it.name : L.x.name) || '').startsWith(want)) return false;
    if (L.k === 'i') {
      it = L.x.it;
      sys = L.x.sys;
    } else {
      it = { name: L.x.name, qty: Number(L.x.qty) || 1, price: Number(L.x.price) || 0 };
      sys = '';
    }
  }
  // вещь снимается с места до ожидания: повторный щелчок или вторая просьба ее уже не найдут
  t._busy = 1;
  const where = t.ground ? null : contents(t)[n],
    arr = where ? (where.k === 'i' ? t.items : t.loot) : null,
    row = arr ? arr.splice(where.i, 1)[0] : null,
    tix = t.ground ? TS.sc.tokens.indexOf(t) : -1;
  if (t.ground) TS.sc.tokens = TS.sc.tokens.filter(q => q !== t);
  let ok = false;
  try {
    if (sys) ok = await putTo(ch, it, sys);
    else {
      const S = await G$.Sys.get(ch.system),
        E = G$.Sys.eng(S);
      if (E && E.addItem) {
        E.addItem(S, ch, { name: it.name, qty: qtyOf(it), price: Number(it.price) || 0 });
        ok = true;
      }
    }
  } finally {
    delete t._busy;
    if (!ok) {
      // не получилось — вещь возвращается на место
      if (row) arr.splice(where.i, 0, row);
      if (t.ground && !TS.sc.tokens.includes(t)) TS.sc.tokens.splice(Math.max(0, tix), 0, t);
    }
  }
  if (!ok) return (toast('Предмет из другой системы: добавь его на листе вручную', 'bad'), false);
  await Chars.save(ch);
  T.save();
  T.push();
  T.panel();
  T.draw();
  toast(`${ch.name || 'Персонаж'}: ${it.name || 'предмет'}${qtyOf(it) > 1 ? ' ×' + qtyOf(it) : ''}`);
  return true;
}
// кто может взять: у игрока — свой персонаж, у ведущего — персонажи на сцене
function takers() {
  if (TS.netp) return TS.netChar ? [{ id: TS.netChar, name: 'себе' }] : [];
  return [...new Set(TS.sc.tokens.filter(q => q.charId && TS.chars[q.charId]).map(q => q.charId))].map(id => ({
    id,
    name: TS.chars[id].name || 'Персонаж',
  }));
}
function popHTML(t) {
  const L = t.ground ? [{ name: t.ground.it.name, qty: qtyOf(t.ground.it) }] : contents(t),
    W = takers(),
    who =
      W.length > 1
        ? `<label class="f small">Кому<select data-tiwho="1">${W.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select></label>`
        : '';
  return HTM`${who}<ul class="ti-l">${
    L.map(
      (x, i) =>
        `<li><span>${esc(x.name || 'Предмет')}${x.qty > 1 ? ` <small class="muted">×${x.qty}</small>` : ''}</span>${
          W.length ? `<button type="button" class="btn ghost sm" data-titake="${i}">${t.ground ? 'Поднять' : 'Взять'}</button>` : ''
        }</li>`
    ).join('') || '<li class="muted small">Здесь ничего не лежит.</li>'
  }</ul>${
    // вещь на полу можно убрать в контейнер рядом
    t.ground
      ? near(t)
          .map(
            c => `<button type="button" class="btn ghost sm" data-tistash="${esc(c.id)}">Убрать в «${esc(c.name || 'контейнер')}»</button>`
          )
          .join('')
      : ''
  }${W.length ? '' : '<p class="small muted">Взять некому: на сцене нет персонажей.</p>'}`;
}
// щелчок по токену-вещи или открываемому контейнеру: окно с содержимым у места щелчка
function open(t, at) {
  if (!t || !(t.ground || t.cont)) return false;
  // на контейнере головоломка (table-puz.js): сначала решить ее
  if (T.puz.shut(t)) return T.puz.play(t);
  const box = Pop.open(at, popHTML(t), { title: t.ground ? 'Предмет на полу' : t.name || 'Контейнер', id: 'items-' + t.id, cls: 'ti-pop' });
  if (!box) return true;
  box.addEventListener('click', async e => {
    const st = e.target.closest('[data-tistash]');
    if (st) {
      if (TS.netp) {
        if (Net.has('zone')) Net.send('zone', { id: `stash:${t.id}:${st.dataset.tistash}`, sid: TS.sc.id });
        Pop.close();
        return toast('Просьба ушла ведущему');
      }
      stash(t, st.dataset.tistash);
      return Pop.close();
    }
    const b = e.target.closest('[data-titake]');
    if (!b) return;
    const n = Number(b.dataset.titake),
      sel = box.querySelector('[data-tiwho]'),
      cid = sel ? sel.value : (takers()[0] || {}).id;
    if (TS.netp) {
      if (Net.has('zone'))
        Net.send('zone', {
          id: `take:${t.id}:${n}:${String((contents(t)[n] || {}).x ? (x => (x.it ? x.it.name : x.name) || '')(contents(t)[n].x) : '').slice(0, 24)}`,
          sid: TS.sc.id,
        });
      Pop.close();
      return toast('Просьба взять вещь ушла ведущему');
    }
    await take(t, n, TS.chars[cid]);
    if (t.ground || !TS.sc.tokens.includes(t)) return Pop.close();
    // окно могли закрыть или открыть другое, пока сохранялся персонаж
    if (box.isConnected) Pop.fill(popHTML(t));
  });
  return true;
}
// вещь с пола — в контейнер рядом
function stash(t, cid) {
  const c = TS.sc.tokens.find(q => q.id === cid && q.cont);
  if (!t || !t.ground || !c) return false;
  (c.items = c.items || []).push({ it: t.ground.it, sys: t.ground.sys });
  TS.sc.tokens = TS.sc.tokens.filter(q => q !== t);
  T.save();
  T.push();
  T.panel();
  T.draw();
  toast(`${t.name || 'Предмет'}: в «${c.name || 'контейнер'}»`);
  return true;
}
// просьба игрока (net.js): взять вещь n из токена tid своему персонажу
async function netTake(tid, n, charId, name, want) {
  const t = TS.sc && TS.sc.tokens.find(q => q.id === tid),
    ch = charId && TS.chars[charId];
  // скрытое и слой ведущего игроку недоступны
  if (!t || !ch || !(t.ground || t.cont) || t.hidden || t.layer === 'gm' || T.puz.shut(t)) return;
  if (await take(t, n, ch, want)) toast(`${name || 'Игрок'} взял вещь`);
}
// «Передать предмет» → на пол или в контейнер рядом
function give(t, ch, i, n, where) {
  const bag = bagOf(ch);
  if (!bag[i]) return false;
  // контейнер ищется до того, как вещь вынута из сумки: если его уже нет, вещь остается у персонажа
  const c = where === '@floor' ? null : TS.sc.tokens.find(q => q.id === where && q.cont);
  if (where !== '@floor' && !c) return false;
  const copy = takeOut(bag, i, n);
  if (!c) drop(t, copy, ch.system);
  else (c.items = c.items || []).push({ it: copy, sys: ch.system });
  Chars.save(ch);
  T.save();
  T.push();
  T.panel();
  T.draw();
  toast(`${copy.name || 'Предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}: ${where === '@floor' ? 'на полу' : 'в контейнере'}`);
  return true;
}
// контейнеры рядом с токеном (до трех клеток)
const near = t => TS.sc.tokens.filter(q => q.cont && q !== t && Math.hypot(q.x - t.x, q.y - t.y) <= T.cell() * 3);
// вещь на полу: плитка со значком и числом
function drawGround(c, t, cx, cy, s, im) {
  const r = s / 2,
    k = 1 / TS.view.s;
  c.save();
  c.fillStyle = 'rgba(10,22,30,.85)';
  c.strokeStyle = 'rgba(94,232,220,.85)';
  c.lineWidth = 1.5 * k;
  c.beginPath();
  c.roundRect ? c.roundRect(cx - r, cy - r, s, s, r * 0.3) : c.rect(cx - r, cy - r, s, s);
  c.fill();
  c.stroke();
  if (im) c.drawImage(im, cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
  else {
    c.fillStyle = '#dbeef6';
    c.font = `600 ${r}px sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('?', cx, cy);
  }
  const q = qtyOf(t.ground.it);
  if (q > 1) {
    c.fillStyle = '#5ee8dc';
    c.font = `700 ${Math.max(9 * k, r * 0.55)}px sans-serif`;
    c.textAlign = 'right';
    c.textBaseline = 'alphabetic';
    c.fillText('×' + q, cx + r * 0.95, cy + r * 0.92);
  }
  c.restore();
}
const Items = { init: t => (T = t), open, stash, give, near, drop, take, netTake, drawGround, iconUrl, contents };
reg({ TableItems: () => Items });
export { Items };
