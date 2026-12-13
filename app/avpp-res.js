import { TS } from './table-state.js';
import { G$, bus, reg } from './reg.js';
import { Dice } from './util.js';
import { Chars } from './data-io.js';
import { chCap } from './sys-ui.js';
// Ресурсы классов АвПП копятся сами (путеводитель АвПП 1.22b, текст черт «Запас сил» в avpp.json, classes[].traits, пункт «Откуда берется»):
//   Воин, Ярость: +1 за раунд, в котором воин бил сам или по нему шли атаки; вне боя не набирается, после боя сгорает.
//   Охотник, Концентрация: +1 за каждый маневр «Прицеливание» или «Концентрация» в бою; вне боя не набирается, после боя сгорает.
//   Разбойник, Кураж: +1, когда его атака прошла защиту; вне боя не набирается, после боя сгорает.
//   Чернокнижник, Осколки души: +1, когда враг умирает от его заклинания; только живые с душой (не нежить, элементали, механизмы, демоны);
//   после боя осколки не сгорают.
// Работает на шине событий: roundStart, attackRoll и attackLanded (attack.js), turnEnd (turn.js), condAdd (conds.js), combatEnd (table-events.js).
// Настройка «Копить ресурсы класса сами» (qol.js, avRes). Значения не выше максимума запаса (черта «Запас сил»).
// VTT Workshop © Sardor Isakhodjaev

const NAMES = { rage: 'Ярость', focus: 'Концентрация', pluck: 'Кураж', souls: 'Осколки души' };
// у кого нет души: осколок не дают (путеводитель, «Откуда берется»: нежить, элементали, механизмы и демоны)
const SOULLESS = /нежить|элементал|механизм|голем|демон|undead|elemental|construct|demon/i;
const on = () => !(G$.Qol && G$.Qol.get && G$.Qol.get('avRes') === false);
const chOf = t => (t && t.charId && TS.chars && TS.chars[t.charId]) || null;
const resOf = (ch, name) => (ch && ch.data && (ch.data.res || []).find(r => r.rsv && r.name === name)) || null;
const seen = new Set(); // «раунд + токен + причина»: не больше одного очка за раунд
let lastCast = null; // последнее заклинание, брошенное на столе: { cid, t }
let saveT = 0;

// прибавить n к запасу; возвращает фактическую прибавку
function bump(ch, name, n, why) {
  const r = resOf(ch, name);
  if (!r) return 0;
  const max = r.max != null && r.max !== '' ? Number(r.max) : Infinity,
    before = Number(r.v) || 0,
    v = Math.max(0, Math.min(max, before + n));
  if (v === before) return 0;
  r.v = v;
  // лист этого же персонажа, открытый отдельно: тот же запас
  const st = G$.state;
  if (st && st.char && st.char.id === ch.id && st.char !== ch) {
    const q = resOf(st.char, name);
    if (q) q.v = v;
  }
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      Chars.save(ch);
    } catch (e) {
      /* без сохранения запас остается в памяти до ближайшей записи */
    }
  }, 400);
  if (G$.TableFloat && why && TS.sc) {
    const tok = TS.sc.tokens.find(t => t.charId === ch.id);
    if (tok) G$.TableFloat.float(tok, `+${v - before} ${name}`, '#e8b24a');
  }
  if (G$.Table && G$.Table.panel) G$.Table.panel();
  return v - before;
}
// запас сгорает (после боя): только те, что по правилу сгорают
function burnAll() {
  if (!TS.sc) return;
  const done = new Set();
  for (const t of TS.sc.tokens) {
    const ch = chOf(t);
    if (!ch || done.has(ch.id)) continue;
    done.add(ch.id);
    for (const k of ['Ярость', 'Концентрация', 'Кураж']) {
      const r = resOf(ch, k);
      if (r && Number(r.v) > 0) bump(ch, k, -Number(r.v));
    }
  }
}
const key = (t, why) => `${TS.sc && TS.sc.id}|${(TS.sc && TS.sc.combat && TS.sc.combat.round) || 0}|${t.id}|${why}`;
function oncePerRound(t, why) {
  const k = key(t, why);
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
}
// ресурсы класса (мана, ярость, энергия) — у систем с признаком res (АвПП)
const avpp = ch => chCap(ch, 'res');

// ---------- события ----------
bus.on('attackRoll', e => {
  if (!on() || !e.att || !e.tgt) return;
  const a = chOf(e.att),
    g = chOf(e.tgt);
  // воин: бил сам или по нему шли атаки — одно очко за раунд на каждого
  if (avpp(a) && resOf(a, 'Ярость') && oncePerRound(e.att, 'rage')) bump(a, 'Ярость', 1, 'Ярость');
  if (avpp(g) && resOf(g, 'Ярость') && oncePerRound(e.tgt, 'rage')) bump(g, 'Ярость', 1, 'Ярость');
});
bus.on('attackLanded', e => {
  if (!on() || !e.att) return;
  const a = chOf(e.att);
  // разбойник: атака прошла защиту
  if (avpp(a) && resOf(a, 'Кураж')) bump(a, 'Кураж', 1, 'Кураж');
});
bus.on('turnEnd', e => {
  if (!on() || !TS.sc) return;
  const t = TS.sc.tokens.find(q => q.id === e.tid),
    ch = chOf(t);
  // охотник: маневр «Прицеливание» или «Концентрация» в бою
  if (t && avpp(ch) && resOf(ch, 'Концентрация') && (t.man === 'aim' || t.man === 'concentrate'))
    bump(ch, 'Концентрация', 1, 'Концентрация');
});
bus.on('roundStart', () => {
  // раунд новый — ключи прежних раундов не нужны
  if (seen.size > 400) seen.clear();
});
bus.on('combatEnd', () => {
  if (!on()) return;
  burnAll();
  seen.clear();
  lastCast = null;
});
// заклинание чернокнижника: запоминаем, кто и когда бросил
document.addEventListener('vtt-roll', () => {
  const sp = Dice && Dice.cur && Dice.cur.spec;
  if (sp && sp.spell && sp.cid && !sp.tech) lastCast = { cid: sp.cid, t: Date.now() };
});
bus.on('condAdd', e => {
  if (!on() || !e || e.id !== 'dead' || !lastCast || Date.now() - lastCast.t > 90000) return;
  const h = e.h;
  // цель — токен на столе (у токена есть id и на сцене лежит); персонажей-игроков и своих не считаем
  if (!h || !h.id || !TS.sc || !TS.sc.tokens.includes(h) || h.charId) return;
  const tags = [].concat(h.tags || [], h.name || '').join(' ');
  if (SOULLESS.test(tags)) return;
  const tok = TS.sc.tokens.find(t => t.charId === lastCast.cid),
    ch = chOf(tok);
  if (avpp(ch) && resOf(ch, 'Осколки души')) bump(ch, 'Осколки души', 1, 'Осколки души');
  lastCast = null;
});

const AvRes = { NAMES, bump, burnAll, SOULLESS };
reg({ AvRes: () => AvRes });
export { AvRes };
