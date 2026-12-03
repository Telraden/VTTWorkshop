import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { HTM, esc, toast } from './util.js';
import { Party } from './party.js';
import { qtyOf } from './inv-move.js';
// Казна партии (поле `cash` записи партии): сумма в одной денежной единице (ЗМ, $, серебро АвПП…), «Поделить поровну»
// с остатком, продажа вещей из общего инвентаря по цене. Доли и налог настраивает ведущий: в книгах правил таких чисел
// нет, по умолчанию налога нет, продажа — по полной цене предмета.
// Деньги персонажа: у D&D и PF2e — монеты (d.coins), у GURPS и АвПП — d.money; у FoM2 денег нет.
// VTT Workshop © Sardor Isakhodjaev
const sysOf = ch => G$.Sys.now(ch.system);
const moneyOn = ch => {
  const S = ch && sysOf(ch);
  return !!(S && G$.Shop && G$.Shop.can(S));
};
const unitOf = ch => (moneyOn(ch) ? G$.Shop.unit(sysOf(ch)) : '');
const r2 = n => Math.round(Number(n) * 100) / 100;
// записать деньги персонажу (amount в его единице; ЗМ у монетных систем)
function earn(ch, amount) {
  const S = sysOf(ch),
    d = ch.data || (ch.data = {});
  if (!moneyOn(ch)) return false;
  if (S.engine === 'dnd2024' || S.engine === 'pf2e') {
    const m = (d.coins = d.coins || {}),
      cp = Math.round(Number(amount) * 100);
    m.gp = (Number(m.gp) || 0) + Math.floor(cp / 100);
    m.sp = (Number(m.sp) || 0) + Math.floor((cp % 100) / 10);
    m.cp = (Number(m.cp) || 0) + (cp % 10);
    return true;
  }
  d.money = r2((Number(d.money) || 0) + Number(amount));
  return true;
}
const cashOf = P => {
  const c = (P.cash = P.cash && typeof P.cash === 'object' ? P.cash : {});
  c.amount = Number(c.amount) || 0;
  c.tax = Math.max(0, Math.min(100, Number(c.tax) || 0));
  c.sell = Math.max(0, Number(c.sell ?? 100));
  c.unit = c.unit || '';
  return c;
};
const camp = () => TS.store.camp || '';
const onScene = () => [...new Set(TS.sc.tokens.filter(q => q.charId && TS.chars[q.charId]).map(q => TS.chars[q.charId]))];
const who = () => {
  const M = Party.of(camp()).members,
    L = onScene(),
    P = L.filter(c => M.includes(c.id));
  return P.length ? P : L;
};
// кусок панели партии
function html() {
  const P = Party.of(camp()),
    c = cashOf(P),
    unit = c.unit || who().map(unitOf).find(Boolean) || '';
  return HTM`<h4>Казна <small class="muted">${esc(String(r2(c.amount)))} ${esc(unit)}</small></h4>
    <div class="row gap"><input type="number" step="0.01" min="0" data-tpcv="1" placeholder="сумма" style="width:6.5rem"><button type="button" class="btn ghost sm" data-tpc="add">В казну</button><button type="button" class="btn ghost sm" data-tpc="give" title="Выдать из казны персонажу, выбранному ниже">Из казны выбранному</button><button type="button" class="btn sm" data-tpc="share" title="Поровну между персонажами партии на сцене (с той же денежной единицей); остаток остается в казне">Поделить поровну</button></div>
    <div class="grid2 small"><label class="f" title="Сколько процентов суммы остается в казне при делении (налог партии); решает ведущий">Остается в казне при делении, %<input type="number" min="0" max="100" data-tpcs="tax" value="${c.tax}"></label>
    <label class="f" title="Какую долю цены дают за вещь из общего инвентаря; решает ведущий">Цена продажи, % от цены<input type="number" min="0" data-tpcs="sell" value="${c.sell}"></label></div>`;
}
async function click(b, ctx = {}) {
  const k = b.dataset.tpc,
    P = Party.of(camp()),
    c = cashOf(P),
    root = TS.root,
    val = Number(((root && root.querySelector('[data-tpcv]')) || document.querySelector('[data-tpcv]') || {}).value) || 0,
    done = async text => {
      await Party.save();
      if (ctx.panel) ctx.panel();
      if (text) toast(text);
    };
  if (k === 'add') {
    if (val <= 0) return toast('Впиши сумму', 'bad');
    c.unit = c.unit || who().map(unitOf).find(Boolean) || '';
    c.amount = r2(c.amount + val);
    if (G$.CampLog) G$.CampLog.add('money', `В казну: ${val} ${c.unit}, всего ${c.amount}`, { amount: val, unit: c.unit });
    return done(`В казне ${c.amount} ${c.unit}`);
  }
  if (k === 'give') {
    const ch = TS.chars[((root && root.querySelector('[data-tpwho]')) || {}).value];
    if (!ch) return toast('Выбери персонажа ниже: он должен стоять на сцене', 'bad');
    if (unitOf(ch) !== c.unit)
      return toast(`У ${ch.name} другая денежная единица (${unitOf(ch) || 'денег нет'}), в казне — ${c.unit}`, 'bad');
    const n = val > 0 ? Math.min(val, c.amount) : c.amount;
    if (n <= 0) return toast('В казне пусто', 'bad');
    earn(ch, n);
    c.amount = r2(c.amount - n);
    await api.charSave(ch);
    if (G$.CampLog) G$.CampLog.add('money', `${ch.name}: ${n} ${c.unit} из казны`, { who: ch.name, amount: n, unit: c.unit });
    return done(`${ch.name} получает ${n} ${c.unit}`);
  }
  if (k === 'share') {
    const L = who().filter(ch => moneyOn(ch) && unitOf(ch) === c.unit),
      skip = who()
        .filter(ch => !L.includes(ch))
        .map(ch => ch.name);
    if (!c.unit || !L.length) return toast('Нет персонажей с денежной единицей казны на сцене', 'bad');
    if (c.amount <= 0) return toast('В казне пусто', 'bad');
    const pool = r2((c.amount * (100 - c.tax)) / 100),
      part = Math.floor((pool * 100) / L.length) / 100,
      spent = r2(part * L.length);
    if (part <= 0) return toast('Слишком мало на каждого', 'bad');
    for (const ch of L) {
      earn(ch, part);
      await api.charSave(ch);
    }
    c.amount = r2(c.amount - spent);
    const text = `Деление казны: по ${part} ${c.unit} — ${L.map(ch => ch.name).join(', ')}; в казне осталось ${c.amount} ${c.unit}${
      skip.length ? '; без доли (другая единица денег): ' + skip.join(', ') : ''
    }`;
    if (G$.CampLog) G$.CampLog.add('money', text, { part, left: c.amount, who: L.map(ch => ch.name) });
    return done(text);
  }
  if (k.startsWith('sell|')) {
    const i = Number(k.split('|')[1]),
      e = P.stash[i];
    if (!e) return;
    const S = await G$.Sys.get(e.sys);
    if (!G$.Shop.can(S)) return toast('В системе этой вещи деньги не считаются', 'bad');
    const unit = G$.Shop.unit(S);
    if (c.unit && c.unit !== unit) return toast(`Цена вещи в ${unit}, в казне — ${c.unit}`, 'bad');
    const one = G$.Shop.price(S, e.it),
      total = r2((one * qtyOf(e.it) * c.sell) / 100);
    if (!one) return toast('У вещи нет цены в данных: продать нельзя', 'bad');
    c.unit = c.unit || unit;
    c.amount = r2(c.amount + total);
    P.stash.splice(i, 1);
    if (G$.CampLog)
      G$.CampLog.add('money', `Продано из общего инвентаря: ${e.it.name} ×${qtyOf(e.it)} за ${total} ${c.unit} (в казне ${c.amount})`, {
        item: e.it.name,
        amount: total,
      });
    return done(`Продано: ${e.it.name}, +${total} ${c.unit}`);
  }
}
// настройки казны: поле «налог» и «цена продажи»
function setting(t) {
  const c = cashOf(Party.of(camp()));
  c[t.dataset.tpcs] = Number(t.value) || 0;
  Party.save();
}
const PartyMoney = { html, click, setting, earn, unitOf, cashOf };
reg({ PartyMoney: () => PartyMoney });
export { PartyMoney };
