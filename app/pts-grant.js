import { G$, reg } from './reg.js';
import { askOk } from './util.js';
import { Chars } from './data-io.js';
// Выдача очков и опыта ведущим: число вписывает сам ведущий (по умолчанию поле пустое — никаких заранее
// вписанных 5), кому — один персонаж, выбранные или вся партия; до записи — подтверждение «кому и сколько»,
// после — запись в журнал персонажа (GURPS и АвПП: d.ptsLog, видно в «+ очки» → «Подробнее») и в журнал кампании.
// Правил «столько-то очков за повышение» у АвПП нет: сколько выдать, решает ведущий (Basic Set, с. 290–292).
// VTT Workshop © Sardor Isakhodjaev

// что и сколько сейчас у персонажа: GURPS и АвПП — очки персонажа, D&D — опыт на листе, остальные — счетчик опыта
function kindOf(c) {
  const S = G$.Sys && G$.Sys.now(c.system),
    e = S && S.engine;
  if (e === 'gurps4' || /^(gurps|avpp)/.test(c.system || '')) return { k: 'pts', word: 'оч.', have: Number(c.data && c.data.total) || 0 };
  if (e === 'dnd2024') return { k: 'dxp', word: 'опыта', have: Number(c.data && c.data.xp) || 0 };
  return { k: 'xp', word: 'опыта', have: Number(c.xp) || 0 };
}
// число из поля: пусто или не число — null (ничего не выдаем), можно со знаком минус и с запятой
function num(v) {
  const s = String(v == null ? '' : v)
    .trim()
    .replace(',', '.');
  if (!s) return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) && n ? n : null;
}
// сколько каждому: поровну — целая доля, остаток не выдается
const each = (total, count, split) => (split ? Math.trunc(total / Math.max(1, count)) : total);
// текст подтверждения: кому и сколько
function confirmText(list, n, why) {
  const s = n > 0 ? '+' + n : String(n),
    who = list.map(c => `${c.name || 'Без имени'} ${s} ${kindOf(c).word}`).join(', ');
  return `Выдать: ${who}${why ? ` — «${why}»` : ''}?`;
}
// записать в персонажа (без сохранения)
function grantOne(c, n, why) {
  const K = kindOf(c);
  c.data = c.data || {};
  if (K.k === 'pts') {
    if (G$.GURPS4 && G$.GURPS4.grantPts) G$.GURPS4.grantPts(c.data, n, why);
    else {
      (c.data.ptsLog = Array.isArray(c.data.ptsLog) ? c.data.ptsLog : []).push({
        when: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
        pts: n,
        why: why || 'Заработано',
      });
      c.data.total = (Number(c.data.total) || 0) + n;
    }
  } else if (K.k === 'dxp') c.data.xp = (Number(c.data.xp) || 0) + n;
  else c.xp = (Number(c.xp) || 0) + n;
  return n;
}
// выдать с подтверждением: list — персонажи, n — каждому. Возвращает true, если выдано
async function give(list, n, why, o = {}) {
  list = (list || []).filter(Boolean);
  n = num(n);
  if (!list.length || !n) return false;
  why = String(why || '').trim() || 'Заработано';
  if (!o.noAsk && !(await askOk(confirmText(list, n, why), 'Выдать'))) return false;
  for (const c of list) {
    grantOne(c, n, why);
    await Chars.save(c, 'pts-grant');
  }
  if (G$.CampLog && o.log !== false)
    G$.CampLog.add('xp', `${why}: ${n > 0 ? '+' : ''}${n} — ${list.map(c => c.name || 'Без имени').join(', ')}`, {
      each: n,
      who: list.map(c => c.name || 'Без имени'),
    });
  return true;
}

const PtsGrant = { kindOf, num, each, confirmText, grantOne, give };
reg({ PtsGrant: () => PtsGrant });
export { PtsGrant };
