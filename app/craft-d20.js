// Общее для ремесла D&D 5.5e и PF2e (craft-dnd.js, craft-pf2.js): монеты в медяках, оплата и возврат,
// выдача готовой вещи в снаряжение стопкой, текст дней. Ход работ хранится в персонаже: D.craft = { tools, formulas, jobs }.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { esc, uid, clone, Inv } from './util.js';

// 1 ЗМ = 100 ММ, 1 СМ = 10 ММ, 1 ПМ = 1000 ММ, 1 ЭМ = 50 ММ (SRD 5.2.1, «Coins»; Player Core, «Currency» — без ЭМ)
const CPV = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
// «1500 gp», «5 sp» (D&D) или { gp: 4, sp: 5 } (PF2e) -> медяки
const cpOf = p => {
  if (p && typeof p === 'object') return Object.entries(p).reduce((s, [k, v]) => s + (Number(v) || 0) * (CPV[k] || 0), 0);
  const m = String(p || '')
    .replace(/,/g, '')
    .match(/([\d.]+)\s*(pp|gp|ep|sp|cp)/i);
  return m ? Math.round(Number(m[1]) * CPV[m[2].toLowerCase()]) : 0;
};
// медяки -> «12 ЗМ 5 СМ»
const coinTxt = cp => {
  cp = Math.max(0, Math.round(cp));
  if (!cp) return '0 ЗМ';
  const g = Math.floor(cp / 100),
    s = Math.floor((cp % 100) / 10),
    c = cp % 10;
  return [g && `${g.toLocaleString('ru-RU')} ЗМ`, s && `${s} СМ`, c && `${c} ММ`].filter(Boolean).join(' ');
};
const purse = D => {
  const m = D.coins || {};
  return Object.entries(CPV).reduce((s, [k, v]) => s + (Number(m[k]) || 0) * v, 0);
};
// оплата монетами персонажа (как в лавке: Shop.coinsPay, сдача мелочью)
function pay(D, cp) {
  if (cp <= 0) return { ok: true, text: '0 ЗМ' };
  if (G$.Shop) {
    const r = G$.Shop.coinsPay(D, cp / 100);
    return r.ok ? { ok: true, text: coinTxt(cp) } : r;
  }
  return { ok: false, text: 'Нет модуля лавки' };
}
// возврат (спасенные материалы): в золото, серебро и медь
function refund(D, cp) {
  cp = Math.max(0, Math.round(cp));
  if (!cp) return;
  const m = (D.coins = D.coins || {});
  m.gp = (Number(m.gp) || 0) + Math.floor(cp / 100);
  m.sp = (Number(m.sp) || 0) + Math.floor((cp % 100) / 10);
  m.cp = (Number(m.cp) || 0) + (cp % 10);
}
const qty = e => Number(e.qty ?? e.quantity ?? 1) || 1;
// готовая вещь: такая же (тот же id из библиотеки, не в контейнере, не магическая с настройкой) — в ту же стопку
function give(D, o, n) {
  D.equip = D.equip || [];
  const same = D.equip.find(
    e => e.id === o.id && e.name === o.name && !Inv.inBox(D.equip, e) && !Inv.isBox(D.equip, e) && !e.attuned && !e.invested && !e.stored
  );
  if (same) {
    same.qty = qty(same) + n;
    return same;
  }
  const x = clone(o);
  delete x.desc;
  x.uid = uid();
  x.qty = n;
  D.equip.push(x);
  return x;
}
const box = D => {
  const c = (D.craft = D.craft || {});
  c.tools = c.tools || [];
  c.formulas = c.formulas || [];
  c.jobs = c.jobs || [];
  return c;
};
const dayTxt = n => {
  n = Math.round(n * 100) / 100;
  const s = String(n).replace('.', ','),
    k = Math.floor(Math.abs(n));
  if (n !== k) return s + ' дн.';
  return s + (k % 10 === 1 && k % 100 !== 11 ? ' день' : [2, 3, 4].includes(k % 10) && ![12, 13, 14].includes(k % 100) ? ' дня' : ' дней');
};
const opt = (v, t, sel, dis = false) => `<option value="${esc(v)}"${sel ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(t)}</option>`;
const say = (who, text) => G$.Chat && G$.Chat.add({ kind: 'sys', who, text });

const CraftD20 = { CPV, cpOf, coinTxt, purse, pay, refund, give, box, dayTxt, opt, say, qty };
export { CraftD20 };
