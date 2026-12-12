// Урон боевых заклинаний GURPS и АвПП — по Basic Set (B240–241, B244–253) и GURPS Magic (числа из книг, описания —
// своими словами в листе). k: missile — снаряд (энергия до Магичности ×m за секунду, 1–3 секунды, попадание —
// Природная атака; блок и уклонение, без парирования); jet — струя или дыхание (энергия cost, попадание — ЛВ hit
// или Природная атака; без парирования); melee — касание (попадание — ЛВ или Борьба).
// d — кубики за единицу энергии (per — за сколько единиц), t — тип урона ('' — в книге не указан), arm — СП:
// 'none' — броня не защищает, 'nat' — защищает только природная. Для снарядов без строки здесь — общее правило B240:
// 1d за единицу энергии, тип — в окне сотворения.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';

const M = (d, t, half, max, acc, o = {}) => ({ k: 'missile', d, t, half, max, acc, per: 1, m: 1, ...o });
const J = (d, t, cost, hit, o = {}) => ({ k: 'jet', d, t, cost, hit, per: 1, ...o });
const T = (d, t, cost, o = {}) => ({ k: 'melee', d, t, cost, per: 1, ...o });
const TABLE = {
  Fireball: M('1d', 'burn', 25, 50, 1, { ref: 'B247, M74', note: 'Поджигает горючее.' }),
  'Explosive Fireball': M('1d', 'burn', 25, 50, 1, {
    per: 2,
    m: 2,
    boom: 1,
    ref: 'B247, M75',
    note: 'Взрыв: цель и все ближе 1 ярда — полный урон, дальше — урон делится на 3× расстояние. По стене или полу +4 к попаданию.',
  }),
  Lightning: M('1d-1', 'burn', 50, 100, 3, {
    ref: 'B244, M26',
    note: 'Металлическая броня — СП 1. Раненая цель: бросок ЗД с −1 за каждые 2 ЕЖ, иначе оглушена.',
    stun: 1,
  }),
  'Explosive Lightning': M('1d-1', 'burn', 50, 100, 3, {
    per: 2,
    m: 2,
    boom: 1,
    stun: 1,
    ref: 'M26',
    note: 'Взрыв, как у взрывного огненного шара; действие молнии.',
  }),
  'Ball of Lightning': M('1d-1', 'burn', 0, 0, 0, {
    per: 2,
    m: 2,
    boom: 1,
    stun: 1,
    ref: 'M27',
    note: 'Взрыв в 1 ярде, дальше — делится на 3× расстояние.',
  }),
  'Stone Missile': M('1d+1', 'cr', 40, 80, 2, { ref: 'M52' }),
  'Ice Sphere': M('1d', 'cr', 40, 80, 2, { ref: 'M186', note: 'Сфера в 1d тушит огонь в радиусе 1 ярда.' }),
  'Ice Dagger': M('1d-1', 'imp', 30, 60, 3, { ref: 'M188' }),
  Concussion: M('1d', 'cr', 20, 40, 1, { per: 2, m: 2, boom: 1, ref: 'M26', note: 'Взрыв (B414).' }),
  Sunbolt: M('1d-1', 'imp', 75, 150, 2, {
    ref: 'M114',
    note: 'Обжигает, как лазер. В лицо — ослепление без броска ЗД; в глаза — двойной урон.',
  }),
  'Acid Ball': M('1d', 'cor', 20, 40, 1, { ref: 'M191' }),
  'Shuriken Leaf': M('1d', 'cut', 20, 40, 1, {
    ref: 'PS19',
    note: '1d рубящего или 1d−1 проникающего по форме листа; за 3 энергии — 1d+2 и 1d+1.',
  }),
  'Flame Jet': J('1d', 'burn', 3, -4, {
    ref: 'M73',
    note: 'Можно блокировать и уклоняться, нельзя парировать. Дальность — по числу кубиков.',
  }),
  'Breathe Fire': J('1d+1', 'burn', 4, -2, { ref: 'M76', note: 'Изо рта, без жестов; не поддерживается.' }),
  'Steam Jet': J('1d-1', '', 3, -4, {
    ref: 'M191',
    note: 'Обжигающий пар (тип в книге не назван); отбрасывание, двойной урон существам огня и льда.',
  }),
  'Breathe Steam': J('1d', '', 4, -2, { ref: 'M192', note: 'Как струя пара, изо рта.' }),
  'Acid Jet': J('1d-1', 'cor', 3, -4, { ref: 'M192', dodgeOnly: 1, note: 'Только уклонение: без блока и парирования.' }),
  'Spit Acid': J('1d', 'cor', 4, -2, { ref: 'M192', dodgeOnly: 1 }),
  'Icy Breath': J('1d+1', '', 4, -4, { ref: 'M192', note: 'Град и холод изо рта (тип в книге не назван).' }),
  'Lightning Stare': J('1d', 'burn', 4, -4, { ref: 'M27', stun: 1, note: 'Молния из глаз.' }),
  Deathtouch: T('1d', '', 3, {
    arm: 'none',
    inj: 1,
    ref: 'B245, M41',
    note: 'Травма напрямую: место удара не важно, броня не защищает; действует на нежить.',
  }),
  'Burning Touch': T('1d', 'burn', 3, { arm: 'nat', ref: 'M76', note: 'Броня не защищает, природная СП — защищает.' }),
  'Shocking Touch': T('1d+1', 'burn', 3, { arm: 'none', ref: 'M26', stun: 1, note: 'Броня не защищает, место попадания не важно.' }),
};
// данные заклинания: своя запись (s.sdmg) важнее таблицы; снаряд без данных — по общему правилу B240
function spellDmg(s) {
  if (!s) return null;
  const own = s.sdmg && typeof s.sdmg === 'object' ? s.sdmg : null,
    key = [s.en, s.name].find(n => n && TABLE[n]),
    base = key
      ? TABLE[key]
      : /missile|снаряд/i.test(String(s.spell_class || s.cls || ''))
        ? M('1d', '', 0, 0, 1, { gen: 1, ref: 'B240' })
        : null;
  if (!base && !own) return null;
  return { ...(base || { k: 'jet', d: '1d', t: '', cost: 3, hit: -4, per: 1 }), ...(own || {}) };
}
// урон по вложенной энергии: «1d+1» × 3 → «3d+3»; per 2 — 1d за каждые полные 2 единицы
function dmgFor(info, energy) {
  const m = String(info.d || '1d').match(/^(\d+)d([+-]\d+)?$/),
    n = Math.floor((Number(energy) || 0) / (info.per || 1));
  if (!m || n < 1) return '';
  const dice = Number(m[1]) * n,
    add = (Number(m[2]) || 0) * n;
  return `${dice}d${add ? (add > 0 ? '+' : '') + add : ''}`;
}
// снижение стоимости за высокий уровень (B236): 15+ — на 1, 20+ — на 2 и еще на 1 за каждые полные 5 уровней
const costCut = lvl => (lvl >= 20 ? 2 + Math.floor((lvl - 20) / 5) : lvl >= 15 ? 1 : 0);
const SpellDmg = { TABLE, spellDmg, dmgFor, costCut };
reg({ SpellDmg: () => SpellDmg });
export { SpellDmg, spellDmg, dmgFor, costCut };
