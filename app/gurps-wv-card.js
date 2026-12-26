// Вид «Инвентарь» GURPS и АвПП: части карточки вещи (sheet-gurps-inv.js): пояснение к полю «Где лежит» и докупка.
// Быстрая докупка (просьба автора 26.12.2026): количество, цена с вещи,
// списание с основных денег (Shop.pay) — и прибавка к той же записи, поэтому купленное лежит там же, где вещь.
// Кнопки − и + рядом с «Редактировать» остаются бесплатной правкой количества.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { Ammo, HTM, Inv, clone, esc, icon, toast, toastUndo, uid } from './util.js';
import { Kind } from './item-kind.js';
import { Shop } from './shop.js';

// вместимость — только из текста предмета (заметка, описание): «Держит до 20 кг», «входит до 100 фунтов», «Holds 20 arrows», «на 100 стрел»
export function capOf(K, b) {
  const t = `${b.name || ''} ${b.ru || ''} ${b.notes || ''} ${(K.G.descOf && K.G.descOf(K.S, b)) || ''}`;
  let m = /(?:держит|входит|вмещает|holds)\s+(?:до\s+|up to\s+)?(\d+(?:[.,]\d+)?)\s*(кг|kg|фунт|lbs?)/i.exec(t);
  if (m) return { lb: K.G.lbs(`${m[1].replace(',', '.')} ${/кг|kg/i.test(m[2]) ? 'kg' : 'lb'}`) };
  m = /(?:на|входит|holds|:)\s*(\d+)\s*(стрел|болт|выстрел|пул|патрон|arrow|bolt)/i.exec(t);
  return m ? { n: Number(m[1]) } : null;
}
// штук в колчане: «Стрелы, 20 шт» × количество
// у магазина (mag) — тот же остаток, что в «Атаках» и на столе
export const ammoN = (K, b) =>
  b.mag
    ? Ammo.sync(K.L, b).mag.cur
    : Inv.kids(K.L, b)
        .filter(k => !k.att)
        .reduce((n, k) => n + Inv.qty(k) * Ammo.per(k), 0);
// колчан и магазин (контейнер только с боеприпасами или «на 100 стрел»): не место на полке, а вещь со своим содержимым —
// число патронов на значке, сами патроны — в карточке (как строка «внутри: 30 × …» прежнего списка)
export const ammoBox = (K, b) => !!b.mag || (K.isBox(b) && (K.isQuiver(b) || !!(capOf(K, b) || {}).n));
export const placeBox = (K, b) => K.isBox(b) && !ammoBox(K, b);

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
    // патроны в магазине: внутрь — сколько войдет, остальные — рядом с магазином
    const L = X.D.equip,
      m = Ammo.magOf(L, e),
      put = m ? Math.min(n, Math.max(0, Math.floor((m.mag.cap - m.mag.cur) / Ammo.per(e)))) : n;
    e.qty = Inv.qty(e) + put;
    if (put < n) {
      const at = m.inside || '',
        same = L.find(x => x !== e && x.name === e.name && (x.inside || '') === at && !x.att && !x.stored === !m.stored);
      if (same) same.qty = Inv.qty(same) + n - put;
      else {
        const x = { ...clone(e), id: uid(), qty: n - put, inside: at, equipped: m.equipped };
        delete x.gcs;
        L.push(x);
      }
    }
    X.save(true);
    toastUndo(
      `Куплено: ${X.G.ruName(X.S, 'e', e) || e.name} ×${n} за ${r.text}.${put < n ? ` В магазин вошло ${put}, остальные рядом с ним.` : ''} Осталось: ${Shop.wallet(X.S, X.D)}.`,
      () => G$.undoChar(-1)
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
