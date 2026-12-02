// Цветные исходы бросков: критический успех, успех, провал, критический провал — одинаково в чате, окне броска и на столе.
// Исход берется из строки вердикта (GURPS «Успех на 3», D&D «Успех (КС 12)», PF2e четыре степени «Критический провал (КС 15)») и
// натуральных 20 и 1 на d20. Цвет не единственный признак: у каждого исхода свой значок и слово («★ Критический успех», «✔ Успех»,
// «✖ Провал», «☠ Критический провал»). Выключается в настройках «Цветные броски» (класс no-rollfx на body).
// На столе после броска над токеном всплывает итог цветом исхода (table-float.js).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';

// k: crit | ok | bad | cfail | '' ; ic — значок; col — цвет для карты (темный фон стола)
const OUT = {
  crit: { k: 'crit', ic: '★', w: 'Критический успех', col: '#ffd34d' },
  ok: { k: 'ok', ic: '✔', w: 'Успех', col: '#4cd68a' },
  bad: { k: 'bad', ic: '✖', w: 'Провал', col: '#ff5d57' },
  cfail: { k: 'cfail', ic: '☠', w: 'Критический провал', col: '#e23fd6' },
  none: { k: '', ic: '', w: '', col: '#d6cf9a' },
};
// исход по тексту вердикта; crit — 'n20' | 'n1' (натуральные 20 и 1 на d20 без КС)
function outcome(verdict, crit = '') {
  const v = String(verdict || '');
  if (/критическ\S*\s+(провал|промах)/i.test(v)) return OUT.cfail;
  if (/критическ\S*\s+(успех|попадание)/i.test(v)) return OUT.crit;
  if (/провал|промах/i.test(v)) return OUT.bad;
  if (/успех|попадание/i.test(v)) return OUT.ok;
  if (crit === 'n20') return { ...OUT.crit, w: 'Натуральная 20' };
  if (crit === 'n1') return { ...OUT.cfail, w: 'Натуральная 1' };
  return OUT.none;
}
const on = () => !(G$.Qol && G$.Qol.get && G$.Qol.get('rollColors') === false);
// класс исхода для карточки и окна: ok / bad / crit / cfail (ok и bad остаются прежними именами)
const cls = (verdict, crit = '') => {
  const o = outcome(verdict, crit);
  return o.k === 'crit' ? 'ok crit' : o.k === 'cfail' ? 'bad cfail' : o.k;
};
// строка исхода для чата: значок, слово исхода и сам вердикт
const badge = (verdict, crit = '') => {
  const o = outcome(verdict, crit);
  return o.k ? `<i class="ro-ic" aria-hidden="true">${o.ic}</i>` : '';
};

// токен, который бросал: по имени (персонаж или статист), иначе выбранный
function tokenOf(who) {
  const sc = TS.sc;
  if (!sc) return null;
  const n = String(who || '')
    .trim()
    .toLowerCase();
  if (n) {
    const t = sc.tokens.find(x => {
      const c = x.charId && TS.chars && TS.chars[x.charId];
      return String(x.name || '').toLowerCase() === n || (c && String(c.name || '').toLowerCase() === n);
    });
    if (t) return t;
  }
  return TS.sel && sc.tokens.includes(TS.sel) ? TS.sel : null;
}
// после броска: короткий цветной итог над токеном (не чаще раза в 400 мс, только открытые броски)
let last = 0;
document.addEventListener('vtt-roll', e => {
  const r = e.detail || {};
  if (!on() || !TS.root || !TS.root.isConnected || !TS.sc || !G$.TableFloat) return;
  // скрытые броски (шепот, слепой) на карту не выводятся: всплывающий текст уходит игрокам вместе со сценой
  if (r.vis && r.vis !== 'open') return;
  const o = outcome(r.verdict, r.crit);
  if (!o.k) return;
  const now = Date.now();
  if (now - last < 400) return;
  last = now;
  const t = tokenOf(r.who);
  if (!t) return;
  G$.TableFloat.float(t, `${o.ic} ${r.total}`, o.col);
});

const RollFx = { outcome, cls, badge, on, OUT };
reg({ RollFx: () => RollFx });
export { RollFx, outcome, cls, badge };
