import { G$, reg } from './reg.js';
import { esc, icon, toast } from './util.js';
import { Morph } from './ui-morph.js';
import { Shop } from './shop.js';
// Корзина лавки: предметы откладываются в список, потом покупаются или добавляются разом. Одна логика для всех лавок: компендиум
// (кнопка «Добавить или купить предмет» на листе), «Снаряжение» в «Создании» GURPS, АвПП, D&D и PF2e. У FoM2 лавки нет.
// Вызывающий задает, КАК предмет попадает к персонажу (give), цену за штуку и ключ строки; корзина считает итог, вес и остаток денег,
// платит одним списанием (Shop.pay) и выдает все строки тем же способом, что и одиночная покупка.
// Корзина хранится в памяти по персонажу, пока открыто окно; после покупки или добавления очищается.
// VTT Workshop © Sardor Isakhodjaev
const ST = new Map(); // id персонажа → { S, c, lines: [{ key, item, name, price, qty, give }], after }

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const r1 = n => Math.round((Number(n) || 0) * 10) / 10;
const get = c => {
  let s = ST.get(c.id);
  if (!s) ST.set(c.id, (s = { lines: [], after: null }));
  return s;
};
// вес одной строки в числах системы: GURPS и АвПП — вес предмета, D&D — wt (фунты), PF2e — массивность
// у GURPS и АвПП вес — строка вида «2.5 kg» или «5 lb»: в фунты через GURPS4.lbs
const wNum = (S, it) =>
  S.engine === 'dnd2024'
    ? Number(it.wt)
    : S.engine === 'pf2e'
      ? Number(it.bulk)
      : G$.GURPS4 && G$.GURPS4.lbs
        ? G$.GURPS4.lbs(it.weight) || 0
        : Number(it.weight);
function wFmt(S, c, total) {
  if (!(total > 0)) return '';
  if (S.engine === 'dnd2024') return `${r1(total)} фнт.`;
  if (S.engine === 'pf2e') return `массивность ${total < 1 ? 'L' : r1(total)}`; // без слова «вес»
  return G$.GURPS4 && G$.GURPS4.wf ? G$.GURPS4.wf(S, c.data, total) : String(r1(total));
}
const totals = (S, c, s) => {
  let sum = 0,
    w = 0,
    n = 0;
  for (const l of s.lines) {
    sum += (Number(l.price) || 0) * l.qty;
    const x = wNum(S, l.item || {});
    if (x > 0) w += x * l.qty;
    n += l.qty;
  }
  return { sum: r2(sum), w, n };
};
// хватит ли денег: пробное списание на копии данных персонажа
function canPay(S, c, sum) {
  if (sum <= 0) return { ok: true, text: '' };
  const sim = JSON.parse(JSON.stringify(c.data));
  return Shop.pay(S, sim, sum);
}
const cur = id => {
  const st = G$.state;
  return st && st.char && st.char.id === id ? st.char : (ST.get(id) || {}).c;
};
// разметка панели: пустая корзина прячется, но узел остается, чтобы панель появилась без перерисовки лавки
function inner(S, c) {
  const s = get(c);
  if (!s.lines.length) return '';
  const T = totals(S, c, s),
    pay = canPay(S, c, T.sum),
    u = Shop.unit(S),
    wt = wFmt(S, c, T.w);
  const rows = s.lines
    .map(
      l => `<li class="cart-row" data-cartkey="${esc(l.key)}"><span class="cart-n" title="${esc(l.name)}">${esc(l.name)}</span>\
<span class="stepper"><button type="button" data-cart="q|${esc(l.key)}|-1" aria-label="Меньше"${l.qty <= 1 ? ' disabled' : ''}>−</button><small>×${l.qty}</small><button type="button" data-cart="q|${esc(l.key)}|1" aria-label="Больше">+</button></span>\
<span class="cart-p">${Shop.fmt(r2(l.price * l.qty))} ${esc(u)}</span>\
<button type="button" class="x" data-cart="del|${esc(l.key)}" title="Убрать из корзины" aria-label="Убрать из корзины">${icon('close')}</button></li>`
    )
    .join('');
  return `<div class="cart${s.open === false ? ' min' : ''}" role="region" aria-label="Корзина">\
<div class="cart-h"><b>${icon('u-cart')}Корзина</b><small class="muted">${s.lines.length} поз., ${T.n} шт.</small><span class="sp"></span>\
<button type="button" class="x" data-cart="fold" title="${s.open === false ? 'Развернуть' : 'Свернуть'}" aria-label="Свернуть или развернуть корзину">${s.open === false ? '▴' : '▾'}</button></div>\
<ul class="cart-l">${rows}</ul>\
<p class="cart-t small">Итого: <b>${Shop.fmt(T.sum)} ${esc(u)}</b>${wt ? ` · ${/^массив/.test(wt) ? '' : 'вес '}${esc(wt)}` : ''} · в кошельке: ${esc(Shop.wallet(S, c.data))}</p>\
${pay.ok ? '' : `<p class="cart-bad small bad" role="alert">${esc(pay.text)}: купить все не получится. Убери часть или добавь без оплаты.</p>`}\
<div class="row gap cart-a"><button type="button" class="btn sm" data-cart="buy"${pay.ok ? '' : ' disabled'} title="Списать деньги, добавить предметы">${icon('check')}Купить все</button>\
<button type="button" class="btn ghost sm" data-cart="free" title="Выдал ведущий, трофей">Добавить без оплаты</button>\
<button type="button" class="btn ghost sm" data-cart="clear">Очистить</button></div></div>`;
}
// узел панели: вставляется в разметку лавки; after — что сделать после покупки (сохранить, перерисовать)
function html(S, c, after) {
  if (!S || !c || !Shop.can(S)) return '';
  const s = get(c);
  s.S = S;
  s.c = c;
  if (after) s.after = after;
  return `<div class="cart-host" data-cartid="${esc(c.id)}">${inner(S, c)}</div>`;
}
function refresh(id) {
  const s = ST.get(id);
  if (!s || !s.S) return;
  const c = cur(id) || s.c;
  document.querySelectorAll(`.cart-host[data-cartid="${CSS.escape(id)}"]`).forEach(h => Morph.html(h, inner(s.S, c)));
}
// положить в корзину: e = { key, item, name, price, qty, give(c, q, p) }; та же строка (ключ) — количество растет
function add(S, c, e) {
  const s = get(c);
  s.S = S;
  s.c = c;
  e.key = String(e.key).replace(/\|/g, '~');
  const q = Math.max(1, Math.floor(Number(e.qty) || 1)),
    l = s.lines.find(x => x.key === e.key);
  if (l) {
    l.qty += q;
    l.price = Number(e.price) || 0;
    l.give = e.give;
  } else s.lines.push({ key: e.key, item: e.item, name: e.name, price: Number(e.price) || 0, qty: q, give: e.give });
  s.open = true;
  refresh(c.id);
  toast(`В корзине: ${e.name} ×${l ? l.qty : q}`);
  return s.lines.length;
}
const count = c => (ST.get(c.id) ? ST.get(c.id).lines.length : 0);
const clear = c => {
  const s = ST.get(c.id);
  if (s) s.lines = [];
  refresh(c.id);
};
async function run(id, act, key, d) {
  const s = ST.get(id);
  if (!s) return;
  const c = cur(id);
  if (!c) return;
  const l = key != null && s.lines.find(x => x.key === key);
  if (act === 'q' && l) l.qty = Math.max(1, l.qty + d);
  else if (act === 'del') s.lines = s.lines.filter(x => x.key !== key);
  else if (act === 'clear') s.lines = [];
  else if (act === 'fold') s.open = s.open === false;
  else if (act === 'buy' || act === 'free') {
    if (!s.lines.length) return;
    const T = totals(s.S, c, s),
      L = s.lines.slice();
    if (act === 'buy') {
      const r = Shop.pay(s.S, c.data, T.sum);
      if (!r.ok) return toast(r.text, 'bad');
      for (const x of L) x.give(c, x.qty, x.price);
      toast(`Куплено: ${L.length} поз. (${T.n} шт.), списано ${r.text}. Осталось: ${Shop.wallet(s.S, c.data)}`);
    } else {
      for (const x of L) x.give(c, x.qty, 0);
      toast(`Добавлено без оплаты: ${L.length} поз. (${T.n} шт.)`);
    }
    s.lines = [];
    refresh(id);
    if (s.after) await s.after();
    return;
  }
  refresh(id);
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-cart]');
  if (!b) return;
  const host = b.closest('.cart-host');
  if (!host) return;
  e.preventDefault();
  const [act, key, d] = b.dataset.cart.split('|');
  run(host.dataset.cartid, act, key === undefined ? null : key, Number(d) || 0);
});
const Cart = { html, add, count, clear, refresh };
reg({ Cart: () => Cart });
export { Cart };
