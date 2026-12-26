// Цветные исходы бросков: критический успех, успех, провал, критический провал — одинаково в чате, окне броска и на столе.
// Исход берется из строки вердикта (GURPS «Успех на 3», D&D «Успех (КС 12)», PF2e четыре степени «Критический провал (КС 15)») и
// натуральных 20 и 1 на d20. Цвет не единственный признак: у каждого исхода свой значок и слово («★ Критический успех», «✔ Успех»,
// «✖ Провал», «☠ Критический провал»). Выключается в настройках «Цветные броски» (класс no-rollfx на body).
// На столе после броска над токеном всплывает итог цветом исхода (table-float.js).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { Env } from './env.js';
import './dice-look.js';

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

// 3D-кубы (dice3d.js, ленивый модуль; у каждого игрока своя настройка «3D-кубы»): свой бросок — по событию броска,
// чужой по сети — по записи чата; скрытые броски приходят без граней (hidden) и не показываются.
// В окне игроков (?player=1) — открытые броски ведущего через table-player.js (dice3d). Под автопроверками — выключены
// (иначе слой кубов мешал бы снимкам), включает localStorage «vtt:d3test» = 1
const d3On = () => {
  const Q = G$.Qol;
  if (!Q || !Q.get || Q.get('dice3d') === false || (Q.still && Q.still())) return false;
  try {
    if (Env.off('dice3d')) return false;
  } catch (e) {
    return false;
  }
  return true;
};
const dice3d = x =>
  d3On() && G$.Lazy
    ? G$.Lazy.need('dice3d')
        .then(m => m.Dice3D.play(x))
        .catch(e => console.warn('3D-кубы', e))
    : null;
document.addEventListener('vtt-roll', e => {
  const r = e.detail || {};
  if (Array.isArray(r.parts) && r.parts.length)
    dice3d({ parts: r.parts, who: r.who || r.title, total: r.total, verdict: r.verdict, crit: r.crit, dl: r.dl });
});
if (typeof window !== 'undefined' && window.api && window.api.onNet)
  window.api.onNet(e => {
    const m = e && e.type === 'chat' && e.m;
    if (!m || m.kind !== 'roll' || m.hidden || !m.parts) return;
    // несколько окон приложения: кубы — в окне, где работают сейчас, или где открыт стол
    if (!(document.hasFocus() || (TS.root && TS.root.isConnected))) return;
    dice3d({ html: m.parts, expr: m.expr, who: m.who, total: m.total, verdict: m.verdict, crit: m.crit, dl: m.dl, net: 1 });
  });
const RollFx = { outcome, cls, badge, on, OUT, dice3d };
reg({ RollFx: () => RollFx });
export { RollFx, outcome, cls, badge };
