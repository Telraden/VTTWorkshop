// Вид «Инвентарь» GURPS и АвПП: части карточки вещи (sheet-gurps-inv.js): пояснение к полю «Где лежит» и докупка.
// Быстрая докупка (просьба автора 26.12.2026): количество, цена с вещи,
// списание с основных денег (Shop.pay) — и прибавка к той же записи, поэтому купленное лежит там же, где вещь.
// Кнопки − и + рядом с «Редактировать» остаются бесплатной правкой количества.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { HTM, Inv, esc, icon, toast, toastUndo } from './util.js';
import { Kind } from './item-kind.js';
import { Shop } from './shop.js';

// «Где лежит»: почему место недоступно этой вещи
export const whereWhy = (K, e, o) =>
  !o.eq
    ? '«Надето» — только для вещей, у которых есть место на фигуре.'
    : o.inv
      ? ''
      : K.isCons(e)
        ? 'Расходник при себе висит на поясе: это «Надето».'
        : K.isBox(e)
          ? 'Сумка при себе — в слоте «Сумки»: это «Надето».'
          : 'Боеприпасы при себе — в слоте «Боеприпасы»: это «Надето».';

const MAX = 9999;
// сколько докупали в прошлый раз (до закрытия программы): у каждой вещи свое число; боеприпасы начинают с 10
const last = new Map();
const nOf = e => last.get(e.name) || (Kind.ammo(e) ? 10 : 1);
const clamp = v => Math.min(MAX, Math.max(1, Math.floor(Number(v) || 1)));
// сумма: у монет АвПП доли медяка округляет сама оплата (вверх), у $ — до цента
const costOf = (G, S, e, n) => {
  const v = Shop.price(S, e) * n;
  return G.mrule(S) ? Math.round(v * 1e6) / 1e6 : Math.max(0.01, Math.round(v * 100) / 100);
};
// пробная оплата на копии: надпись кнопки — ровно то, что спишется, или чего не хватает
function quote(G, S, D, e, n) {
  const r = Shop.pay(S, { ...D }, costOf(G, S, e, n));
  if (r.ok) return { ok: true, txt: `Купить за ${r.text}`, why: '' };
  const cur = !G.mrule(S) && G.Purse && G.Purse.sum(D) > 0;
  return { ok: false, txt: 'Купить', why: r.text + (cur ? ' в основных деньгах, валюты кошелька не списываются' : '') };
}
// раздел карточки; у контейнеров и вещей без цены его нет
export function wvBuyHtml(K, e, i) {
  const { G, S, D } = K;
  if (K.isBox(e) || !Shop.can(S) || !(Shop.price(S, e) > 0)) return '';
  const n = nOf(e),
    q = quote(G, S, D, e, n);
  return HTM`<div class="wv-sec wv-buy" role="group" aria-label="Докупить"><small class="wv-wh">Докупить</small><div class="wv-buyr"><span class="stepper"><button type="button" data-wvbuyn="-1" aria-label="Докупить меньше">−</button><input type="number" min="1" max="${MAX}" step="1" inputmode="numeric" data-wvbuyq="${i}" value="${n}" aria-label="Сколько докупить"><button type="button" data-wvbuyn="1" aria-label="Докупить больше">+</button></span><button type="button" class="btn sm" data-wvbuy="${i}"${
    q.ok ? '' : ' disabled'
  }>${icon('u-coins')}<span>${esc(q.txt)}</span></button></div><p class="wv-why" role="status">${esc(q.why)}</p></div>`;
}
export function wvBuyBind(el, X) {
  const box = t => t.closest && t.closest('.wv-buy'),
    inp = b => b.querySelector('[data-wvbuyq]'),
    item = b => (X.D.equip || [])[Number(inp(b).dataset.wvbuyq)];
  // число изменилось: только надписи, без перерисовки листа
  const upd = b => {
    const e = item(b);
    if (!e) return;
    const n = clamp(inp(b).value),
      q = quote(X.G, X.S, X.D, e, n),
      go = b.querySelector('[data-wvbuy]');
    last.set(e.name, n);
    go.disabled = !q.ok;
    go.querySelector('span').textContent = q.txt;
    b.querySelector('.wv-why').textContent = q.why;
  };
  const buy = b => {
    const e = item(b);
    if (!e) return;
    const n = clamp(inp(b).value),
      r = Shop.pay(X.S, X.D, costOf(X.G, X.S, e, n));
    if (!r.ok) return toast(r.text, 'bad');
    last.set(e.name, n);
    e.qty = Inv.qty(e) + n;
    X.save(true);
    toastUndo(`Куплено: ${X.G.ruName(X.S, 'e', e) || e.name} ×${n} за ${r.text}. Осталось: ${Shop.wallet(X.S, X.D)}.`, () =>
      G$.undoChar(-1)
    );
  };
  el.addEventListener('input', e => {
    if (e.target.matches('[data-wvbuyq]')) upd(box(e.target));
  });
  // пустое или дробное число после ввода — то, которое и будет куплено
  el.addEventListener('focusout', e => {
    if (e.target.matches('[data-wvbuyq]')) e.target.value = clamp(e.target.value);
  });
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('[data-wvbuyq]')) return;
    e.preventDefault();
    e.stopPropagation();
    buy(box(e.target));
  });
  el.addEventListener('click', e => {
    const t = e.target.closest('[data-wvbuy],[data-wvbuyn]');
    if (!t) return;
    e.stopPropagation();
    e.preventDefault();
    const b = box(t);
    if (t.dataset.wvbuy !== undefined) return buy(b);
    inp(b).value = clamp(Number(inp(b).value) + Number(t.dataset.wvbuyn));
    upd(b);
  });
}
