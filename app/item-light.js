import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { Inv } from './util.js';
import { GLight } from './gurps-light.js';
import { gurpsy } from './sys-ui.js';
// Свет от предметов: факел, фонарь, лампа, свеча в руке персонажа (D&D 5.5e и PF2e: отметка «надето/в руках») дает его токену свет. Радиусы берутся из
// текста самого предмета (SRD 5.2.1: «Bright Light in a 20-foot radius and Dim Light for an additional 20 feet»; PF2e: «sheds bright light in a 20-foot
// radius (and dim light to the next 20 feet)», «dim light in a 10-foot radius»), футы переводятся в клетки по масштабу сцены на столе. Конус «Bullseye» не
// считается (световые конусы стол не рисует). У GURPS радиуса света в данных нет: при схеме сцены «по таблице освещенности» (Basic Set, с. 574) факел, свеча и фонарик дают свой штраф; иначе свет задает ведущий вручную.
// Свет самого токена («Зрение, свет и ауры») главнее света предметов.
// VTT Workshop © Sardor Isakhodjaev
const SRC = /torch|факел|lantern|фонар|lamp|ламп|candle|свеч/i;
const BR = [/bright light in an? (\d+)[-‐ ]*(?:foot|feet|ft)[^.]*?radius/i, /bright light in an? (\d+)[-‐ ]*(?:foot|feet|ft) radius/i],
  DM = [
    /dim light for an additional (\d+)[-‐ ]*(?:foot|feet|ft)/i,
    /dim light (?:in|to) the next (\d+)[-‐ ]*(?:foot|feet|ft)/i,
    /and dim light to the next (\d+)/i,
  ];
const first = (re, s) => {
  for (const r of re) {
    const m = r.exec(s);
    if (m) return Number(m[1]);
  }
  return 0;
};
// радиусы в футах из текста предмета: { bright, dim } (dim — дополнительные фут к яркому), без «радиуса» — ничего
function radii(text) {
  const s = String(text || '').replace(/\u2010|\u2011/g, '-');
  if (/cone/i.test(s) && !/radius/i.test(s)) return null;
  const only = /dim light in an? (\d+)[-‐ ]*(?:foot|feet|ft)[^.]*radius/i.exec(s);
  const bright = first(BR, s),
    dim = first(DM, s);
  if (bright) return { bright, dim };
  if (only) return { bright: 0, dim: Number(only[1]) };
  return null;
}
// свет персонажа от предметов: { bright, dim, color } в клетках, либо null
// футов в клетке сцены: единицы сцены «фут» или «м» (1 фут = 0,3048 м); другие единицы (мили, км) — неизвестно
function ftPerCell() {
  const g = (TS.sc && TS.sc.grid) || {},
    u = Number(g.unit) || 0,
    n = String(g.unitName || '').toLowerCase();
  if (!u) return 0;
  if (/^(ft|фут)/.test(n)) return u;
  if (/^(м|m)$/.test(n)) return u / 0.3048;
  return 0;
}
// GURPS и АвПП: факел, свеча, фонарик в руках дают штраф источника по таблице Basic Set Revised, с. 574 (gurps-light.js);
// действует, когда в сцене выбран свет GURPS «по таблице освещенности»
function ofGurps(ch) {
  if (GLight.mode(TS.sc) !== 'b574') return null;
  const L = ch.data.equip || [];
  let best = null;
  for (const e of L) {
    if (e.disabled || e.destroyed || !Inv.carried(L, e, 'equipped')) continue;
    const b = GLight.itemBase(`${e.en || ''} ${e.name || ''}`);
    if (b != null && (best == null || b > best)) best = b;
  }
  return best == null ? null : { gp: best, color: '#ffc060' };
}
function of(ch) {
  if (ch && ch.data && gurpsy(ch.system)) return ofGurps(ch);
  if (!ch || !ch.data || !['dnd2024', 'pf2e'].includes(ch.system)) return null;
  const cellFt = ftPerCell();
  if (!cellFt) return null;
  const S = G$.Sys && G$.Sys.now(ch.system),
    lib = (S && S.lib && S.lib.equipment) || [],
    ft = cellFt;
  let b = 0,
    d = 0;
  for (const e of ch.data.equip || []) {
    if (!e.equipped || !SRC.test(String(e.name || ''))) continue;
    const li = lib.find(x => x.id === e.id || x.name === e.name) || {},
      r = radii(li.desc || e.desc);
    if (!r) continue;
    // у стола dim — полный радиус сумеречного света (яркий + дополнительные футы), bright — радиус яркого
    b = Math.max(b, r.bright / ft);
    d = Math.max(d, (r.bright + r.dim) / ft);
  }
  return b || d ? { bright: Math.round(b * 100) / 100, dim: Math.round(d * 100) / 100, color: '#ffc060' } : null;
}
const ItemLight = { radii, of };
reg({ ItemLight: () => ItemLight });
export { ItemLight };
