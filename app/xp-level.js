import { reg } from './reg.js';
// Опыт и уровень: сколько опыта до следующего уровня и хватает ли его для кнопки «Уровень».
// PF2e: 1000 опыта за уровень (GM Core, «Experience Points»; в шаблоне системы pf2e у персонажа xp.max = 1000), лишнее переносится.
// D&D 5.5e: пороги опыта лежат в systems/dnd2024/lib/xp.json (суммарный опыт для уровней 2…20); пустой список — подсказок нет.
// Числа сверены 09.12.2026 с SRD 5.2.1, таблица Character Advancement, с. 23 — совпадают (проверка rul6).
// VTT Workshop © Sardor Isakhodjaev
const PF2_PER_LEVEL = 1000;
const XpLevel = {
  // { xp, lvl, next (опыта на следующий уровень всего), need (еще нужно), ready } или null, если порогов нет
  info(S, c) {
    if (!c || !S) return null;
    const xp = Number(c.xp) || 0;
    if (S.engine === 'pf2e') {
      const lvl = Number((c.data || {}).level) || 1;
      if (lvl >= 20) return { xp, lvl, next: null, need: 0, ready: false, per: PF2_PER_LEVEL };
      return { xp, lvl, next: PF2_PER_LEVEL, need: Math.max(0, PF2_PER_LEVEL - xp), ready: xp >= PF2_PER_LEVEL, per: PF2_PER_LEVEL };
    }
    if (S.engine === 'dnd2024') {
      const T = (S.lib && S.lib.xp) || [];
      const d = c.data || {},
        lvl = (d.hist || []).length || 1;
      if (!T.length || lvl >= 20 || !Number.isFinite(Number(T[lvl - 1]))) return null;
      const dx = Number(d.xp) || xp;
      return { xp: dx, lvl, next: Number(T[lvl - 1]), need: Math.max(0, Number(T[lvl - 1]) - dx), ready: dx >= Number(T[lvl - 1]) };
    }
    return null;
  },
  // повышение уровня PF2e: списать 1000 опыта, лишнее остается
  spend(S, c) {
    if (S && S.engine === 'pf2e' && (Number(c.xp) || 0) >= PF2_PER_LEVEL) c.xp = (Number(c.xp) || 0) - PF2_PER_LEVEL;
  },
};
reg({ XpLevel: () => XpLevel });
export { XpLevel };
