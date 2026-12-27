import { G$, reg } from './reg.js';
import { HTM, $, esc, icon, numRu, toast } from './util.js';
import { Sys } from './systems.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Shop: () => Shop });
// Покупка предметов: цена из справочника (можно поменять), количество, списание денег с персонажа.
// D&D: монеты ПМ/ЗМ/ЭМ/СМ/ММ, цена вводится в ЗМ. GURPS: деньги в $. FoM2 — богатство условное, покупки нет.
// VTT Workshop © Sardor Isakhodjaev
const Shop = (() => {
  const CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 },
    CN = { pp: 'ПМ', gp: 'ЗМ', ep: 'ЭМ', sp: 'СМ', cp: 'ММ' };
  const M = S => {
    const E = Sys.eng(S);
    return (E && (E.moneyFor ? E.moneyFor(S) : E.money)) || null;
  };
  const can = S => !!M(S),
    price = (S, it) => (M(S) ? M(S).price(it) : 0),
    unit = S => M(S).unit,
    wallet = (S, d) => M(S).wallet(d);
  function pay(S, d, cost) {
    if (cost <= 0) return { ok: true, text: 'бесплатно' };
    return M(S).pay(d, cost);
  }
  // монеты D&D и PF2e: сначала мелкие, сдача мелочью; ПМ и ЭМ размениваются, только если без них не хватает
  const coinsTxt = d => {
    const m = d.coins || {};
    return (
      Object.keys(CP)
        .filter(k => m[k])
        .map(k => `${m[k]} ${CN[k]}`)
        .join(', ') || 'пусто'
    );
  };
  function coinsPay(d, cost) {
    const m = (d.coins = d.coins || {}),
      need = Math.round(cost * 100),
      small = (m.gp || 0) * 100 + (m.sp || 0) * 10 + (m.cp || 0),
      all = small + (m.pp || 0) * 1000 + (m.ep || 0) * 50;
    if (all < need) return { ok: false, text: `Не хватает ${fmt((need - all) / 100)} ЗМ` };
    let rest = small - need;
    if (rest < 0) {
      rest += (m.pp || 0) * 1000 + (m.ep || 0) * 50;
      m.pp = 0;
      m.ep = 0;
    }
    m.gp = Math.floor(rest / 100);
    m.sp = Math.floor((rest % 100) / 10);
    m.cp = rest % 10;
    return { ok: true, text: `${fmt(cost)} ЗМ` };
  }
  const fmt = n => numRu(n);
  // кусок окна покупки: вставляется в компендиум или в отдельное окно
  // наценка системы за персонажа (GURPS: одежда и доспех по фигуре, B20); цену в окне можно поправить
  const fitOf = (S, c, it) => {
    const E = Sys.eng(S);
    return (E && E.fit && c && E.fit(S, c.data, it)) || null;
  };
  const cost = (S, c, it) => {
    const f = fitOf(S, c, it);
    return f ? Math.round(price(S, it) * f.k * 100) / 100 : price(S, it);
  };
  // lbl — подпись кнопки и заголовка («Купить весь комплект», «Купить пару»)
  const form = (S, c, it, lbl = 'Купить') =>
    HTM`<div class="buy"><b>${esc(lbl)}</b><label class="f">Цена за шт., ${unit(S)}<input type="number" min="0" step="0.01" data-buyp value="${cost(S, c, it)}">\
      </label><label class="f">Кол-во<input type="number" min="1" step="1" data-buyq value="1"></label>
    ${
      fitOf(S, c, it)
        ? `<small class="muted buy-fit">${esc(fitOf(S, c, it).why)}. Готовое по фигуре бывает в большом городе на ТУ6+ — тогда верни обычную цену.</small>`
        : ''
    }<span class="buy-t">Итого: <b data-buyt>${fmt(cost(S, c, it))}</b> \
      ${unit(S)} · в кошельке: <span data-buyw>${esc(wallet(S, c.data))}</span>\
      </span><button type="button" class="btn sm" data-buy="1">${icon('check')}${esc(lbl)}</button></div>`;
  // что уже есть у персонажа: функция «сколько таких, как запись библиотеки». Версии вещи по ТУ — разные вещи
  const have = data => {
    const m = new Map();
    for (const v of Object.values(data || {}))
      if (Array.isArray(v))
        for (const x of v) {
          if (typeof x === 'string') m.set('#' + x, 1);
          if (!x || typeof x.name !== 'string') continue;
          const k = x.tl ? x.name + '|' + x.tl : x.name;
          m.set(k, (m.get(k) || 0) + (Number(x.qty ?? x.n ?? 1) || 1));
        }
    return e => {
      const R = e.raw || {},
        got = n => (n && ((R.tl && m.get(n + '|' + R.tl)) || m.get(n))) || 0;
      return got(e.name) || got(e.alt) || (R.id != null && m.get('#' + R.id)) || 0;
    };
  };
  // имя для показа: у системы может быть свой перевод (D&D: «Русское (English)»), в данных остается как было
  const shown = (S, it) => {
    const E = S && Sys.eng(S);
    try {
      return (E && E.nmItem && E.nmItem(S, it)) || it.name;
    } catch (e) {
      return it.name;
    }
  };
  function bind(root, S, c, it, add, after) {
    const P = () => Math.max(0, Number(($('[data-buyp]', root) || {}).value) || 0),
      Q = () => Math.max(1, Math.floor(Number(($('[data-buyq]', root) || {}).value) || 1));
    root.addEventListener('input', e => {
      if (e.target.matches('[data-buyp],[data-buyq]')) {
        const t = $('[data-buyt]', root);
        if (t) t.textContent = fmt(P() * Q());
      }
    });
    root.addEventListener('click', async e => {
      if (!e.target.closest('[data-buy]')) return;
      const r = pay(S, c.data, P() * Q());
      if (!r.ok) return toast(r.text, 'bad');
      add(Q(), P());
      toast(`Куплено: ${shown(S, it)} ×${Q()}, списано ${r.text}. Осталось: ${wallet(S, c.data)}`);
      after && after();
    });
  }
  function open(S, c, it, add, after) {
    const box = G$.Modal.open(
      `<h2>${esc(shown(S, it))}</h2><p class="muted">Цену можно поменять: торг, скидка, наценка.</p>${form(S, c, it)}`
    );
    bind(box, S, c, it, add, () => {
      G$.Modal.close();
      after && after();
    });
  }
  return { unit, can, price, cost, shown, have, wallet, pay, form, bind, open, fmt, CP, coinsTxt, coinsPay };
})();

export { Shop };
