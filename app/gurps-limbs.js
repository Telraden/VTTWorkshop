import { reg } from './reg.js';
// GURPS и АвПП: состояние частей тела — выбита, искалечена, отсутствует (просьба автора 14.12.2026: «отображение и возможность
// поставить выбивание, калечение и пропажу конечностей … в зависимости от черт и выставленных опций»).
// Состав тела: тип тела персонажа из GCS (настройки файла, body_type: сколько рук, ног, есть ли крылья и хвост), иначе
// человекоподобное; сверху — черты: Extra Arm («Дополнительная рука», по уровням), Extra Legs («Дополнительные ноги»: число из
// модификатора, без числа — 4), One Arm («Однорукий»), One Hand («Одна кисть»), One Eye («Одноглазый»), Lame («Хромой»: Crippled
// Legs, Missing Legs, Legless, Paraplegic), No Legs («Безногий»), Extra Head («Дополнительная голова»), Flight с модификатором
// Winged (крылья), черта с хвостом (Striker на хвосте, Tail). Часть по черте закреплена и не снимается.
// Хранится только в приложении: D.limbs = { <ключ части>: 'out' | 'crip' | 'lost' }. В GCS и GMentor такого поля нет, при выгрузке
// оно не пишется. «Выбита» — только отметка, без правил (решение автора 14.12.2026).
// Последствия — по Basic Set (fx, rollMod, armsOut): искалеченная или отрубленная часть (с. 421, «Effects of Crippling Injury»)
// дает недостаток: кисть — One Hand, рука — One Arm (с. 147), ступня — Lame (Crippled Legs), нога — Lame (Missing Legs) (с. 141),
// глаз — One Eye (с. 147), все глаза — Blindness (с. 124). Lame (с. 141): Crippled Legs — −3 к навыкам, где нужны ноги, в том числе
// ко всем навыкам ближнего и безоружного боя (не стрелковым), Базовый ход не больше половины Базовой скорости (вниз); Missing
// Legs — −6, Базовый ход 2; Legless и Paraplegic — −6, Базовый ход 0, стоять и ходить нельзя. One Eye (с. 147): −1 к ЛВ в бою,
// −3 к дистанционным атакам (если не было Прицеливания). One Arm (с. 147): нельзя двуручное оружие, два оружия или оружие и щит.
// VTT Workshop © Sardor Isakhodjaev

// состояния: ключ, подпись части («Левая рука — …»), краткая метка
const ST = [
  ['', 'цела', ''],
  ['out', 'выбита', 'выб.'],
  ['crip', 'искалечена', 'иск.'],
  ['lost', 'отсутствует', 'нет'],
];
const stName = s => (ST.find(x => x[0] === s) || ST[0])[1];
const stShort = s => (ST.find(x => x[0] === s) || ST[0])[2];
// текст черты для сверки: английское и русское имя, заметки (у Striker часть тела — в имени или заметках)
const txt = t => `${t.name || ''} ${t.en || ''} ${t.ru || ''} ${t.notes || ''}`;
const has = (D, re) => (D.traits || []).filter(t => t && !t.disabled && re.test(txt(t)));
const lv = t => Math.max(1, Number(t.levels) || 1);
// включенные модификаторы черты (GCS: disabled у выключенных)
const mods = t => (t.modifiers || []).filter(m => !m.disabled).map(m => `${m.name || ''} ${m.notes || ''} ${m.ru || ''}`);
// тип тела из файла GCS (настройки персонажа); человекоподобное — как без него
function bodyType(D) {
  const B = (((D && D.gcsTop) || {}).settings || {}).body_type,
    L = (B && B.locations) || [];
  if (!L.length || /^humanoid$/i.test(B.name || '')) return null;
  const n = re => L.filter(l => re.test(String(l.id || '') + ' ' + String(l.choice_name || ''))).length;
  return {
    name: B.name || '',
    arms: n(/\barm|рук/i),
    legs: n(/\bleg|ног/i),
    wings: n(/wing|крыл/i),
    tail: n(/tail|хвост/i),
    eyes: n(/\beye|глаз/i),
  };
}
// уровень хромоты по черте (Lame, с. 141): 1 — Crippled Legs, 2 — Missing Legs, 3 — Legless, Paraplegic, No Legs
function lameTrait(D) {
  if (has(D, /legless|paraplegic|\bno legs\b|безноги/i).length) return 3;
  if (has(D, /missing legs/i).length) return 2;
  if (has(D, /crippled legs/i).length) return 1;
  return 0;
}
// части тела персонажа: [{ key, n (подпись), zone (ключ плитки «СП по частям тела»: skull, arm, hand, leg, foot, torso),
// side (сторона пары: руки и кисти, ноги и ступни), fixed ('lost' | 'crip' — по черте), why (черта) }]
function bodyOf(D) {
  if (!D) return [];
  const out = [],
    add = (key, n, zone, side, fixed = '', why = '') => out.push({ key, n, zone, side, fixed, why }),
    BT = bodyType(D);
  // руки: по типу тела (человекоподобное — 2) + Extra Arm; One Arm — левой нет; One Hand — нет левой кисти
  const xa = has(D, /\bextra arms?\b|дополнительн[а-яё]* рук/i).reduce((n, t) => n + lv(t), 0),
    nArms = (BT ? BT.arms : 2) + xa,
    oneArm = has(D, /\bone arm\b|одноруки/i)[0],
    oneHand = has(D, /\bone hand\b|одна кисть/i)[0];
  const pair = (n, a, b, word) =>
    n === 2
      ? [
          ['r', a],
          ['l', b],
        ]
      : Array.from({ length: n }, (_, i) => [String(i + 1), `${word} ${i + 1}`]);
  pair(nArms, 'Правая рука', 'Левая рука', 'Рука').forEach(([k, n], i) => {
    const last = i === nArms - 1 && nArms > 1,
      fx = (k === 'l' || (nArms !== 2 && last)) && oneArm ? ['lost', oneArm.ru || 'Однорукий'] : ['', ''];
    add(`arm-${k}`, n, 'arm', k, ...fx);
    const fh = fx[0] ? fx : (k === 'l' || (nArms !== 2 && last)) && oneHand ? ['lost', oneHand.ru || 'Одна кисть'] : ['', ''];
    add(`hand-${k}`, n.replace(/рука/i, 'кисть').replace(/^Рука/, 'Кисть'), 'hand', k, ...fh);
  });
  // ноги: по типу тела (2) или Extra Legs (число из модификатора «3 или 4», «5–6», «7+»; без числа — 4).
  // Lame (с. 141): Crippled Legs — одна больная нога (у человека); Missing Legs — нет части ног (у человека одной);
  // Legless — нет всех; Paraplegic — ноги есть, но парализованы; No Legs (с. 145) — ног нет у всей расы
  const xl = has(D, /\bextra legs?\b|дополнительн[а-яё]* ног/i)[0],
    nLegs = xl
      ? Math.max(
          3,
          ...[...mods(xl), txt(xl)].map(s => Math.max(0, ...(String(s).match(/\d+/g) || []).map(Number))).filter(n => n >= 3 && n <= 12),
          4
        )
      : BT
        ? BT.legs
        : 2,
    lame = has(D, /\blame\b|хромо|legless|paraplegic|\bno legs\b|безноги/i)[0],
    lt = lameTrait(D),
    why = lame ? lame.ru || lame.name : '';
  pair(nLegs, 'Правая нога', 'Левая нога', 'Нога').forEach(([k, n], i) => {
    const last = i === nLegs - 1;
    // Paraplegic — все ноги искалечены; Legless и No Legs — нет всех; Missing Legs и Crippled Legs — последняя (левая)
    const fx = /paraplegic/i.test(why + (lame ? txt(lame) : ''))
      ? ['crip', why]
      : lt === 3
        ? ['lost', why]
        : lt === 2 && last
          ? ['lost', why]
          : lt === 1 && last
            ? ['crip', why]
            : ['', ''];
    add(`leg-${k}`, n, 'leg', k, ...fx);
    add(`foot-${k}`, n.replace(/нога/i, 'ступня').replace(/^Нога/, 'Ступня'), 'foot', k, ...(fx[0] === 'lost' ? fx : ['', '']));
  });
  // глаза: One Eye — левого нет
  const oneEye = has(D, /\bone eye\b|одноглаз/i)[0];
  if (!BT || BT.eyes) {
    add('eye-r', 'Правый глаз', 'skull', 'r');
    add('eye-l', 'Левый глаз', 'skull', 'l', ...(oneEye ? ['lost', oneEye.ru || 'Одноглазый'] : ['', '']));
  }
  const xh = has(D, /\bextra heads?\b|дополнительн[а-яё]* голов/i).reduce((n, t) => n + lv(t), 0);
  for (let i = 0; i < xh; i++) add(`head-${i + 2}`, `Голова ${i + 2}`, 'skull', '');
  // крылья: тип тела, Flight (Winged) или черта с крыльями; хвост: тип тела, Striker на хвосте или черта с хвостом
  const fl = has(D, /\bflight\b|полет/i).find(t => mods(t).some(m => /winged|крыл/i.test(m)) || /winged|крыл/i.test(txt(t)));
  if ((BT && BT.wings) || fl || has(D, /\bwings?\b|крыль/i).length) {
    add('wing-r', 'Правое крыло', 'torso', 'r');
    add('wing-l', 'Левое крыло', 'torso', 'l');
  }
  if ((BT && BT.tail) || has(D, /\btail\b|хвост/i).length) add('tail', 'Хвост', 'torso', '');
  return out;
}
const stateOf = (D, p) => p.fixed || ((D && D.limbs) || {})[p.key] || '';
// поставить состояние (по черте закрепленное не меняется); '' — снять отметку
function setState(D, key, st) {
  const p = bodyOf(D).find(x => x.key === key);
  if (!p || p.fixed) return false;
  const L = (D.limbs = D.limbs || {});
  if (st) L[key] = st;
  else delete L[key];
  if (!Object.keys(L).length) delete D.limbs;
  return true;
}
// части не в порядке: [{ ...part, st }]
const hurt = D =>
  bodyOf(D)
    .map(p => ({ ...p, st: stateOf(D, p) }))
    .filter(p => p.st);
// плитка «СП по частям тела»: худшее состояние частей зоны (отсутствует > искалечена > выбита)
const RANK = { '': 0, out: 1, crip: 2, lost: 3 };
function zoneState(D, zone, side = '') {
  const P = bodyOf(D).filter(p => p.zone === zone && (!side || p.side === side));
  if (!P.length) return { parts: [], st: '', n: 0 };
  const S = P.map(p => stateOf(D, p)).filter(Boolean);
  return { parts: P, st: S.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), ''), n: S.length };
}
// плитки «СП по частям тела» — одни для всех мест листа (решение автора 16.12.2026): пара (руки, кисти, ноги, ступни) —
// одной плиткой «Руки», если у правой и левой стороны одно СП и одно состояние; иначе две плитки «П. рука» и «Л. рука»
// со своим СП и отметкой. ЖВО (жизненно важные органы, Basic Set с. 399; броня торса закрывает и их — engine-gurps.js drHit) —
// своей плиткой после торса. zones — DOLL_ZONES листа ([[части], подпись, …]); drOf(часть) — СП части.
// Плитка: { k (ключ: skull, torso, vitals, arm или rarm…), P (части для подробностей), n (подпись), zone, side ('r' | 'l' | '') }
const SIDE_T = {
  arm: [
    ['rarm', 'П. рука'],
    ['larm', 'Л. рука'],
  ],
  hand: [
    ['rhand', 'П. кисть'],
    ['lhand', 'Л. кисть'],
  ],
  leg: [
    ['rleg', 'П. нога'],
    ['lleg', 'Л. нога'],
  ],
  foot: [
    ['rfoot', 'П. ступня'],
    ['lfoot', 'Л. ступня'],
  ],
};
function drTiles(D, zones, drOf) {
  const body = bodyOf(D),
    out = [];
  for (const [P0, n] of zones) {
    const z = P0[0],
      P = P0.filter(g => g !== 'vitals');
    if (SIDE_T[z]) {
      const parts = body.filter(p => p.zone === z),
        st = sd =>
          parts
            .filter(p => p.side === sd)
            .map(p => stateOf(D, p))
            .join(','),
        [[kr, nr], [kl, nl]] = SIDE_T[z],
        two = parts.some(p => p.side === 'r') && parts.some(p => p.side === 'l');
      if (two && (drOf(kr) !== drOf(kl) || st('r') !== st('l'))) {
        out.push({ k: kr, P: [kr], n: nr, zone: z, side: 'r' }, { k: kl, P: [kl], n: nl, zone: z, side: 'l' });
        continue;
      }
    }
    out.push({ k: z, P, n, zone: z, side: '' });
    if (z === 'torso') out.push({ k: 'vitals', P: ['vitals'], n: 'ЖВО', zone: 'vitals', side: '' });
  }
  return out;
}
// плитка, в которой сейчас часть тела (после смены состояния пара может разойтись на стороны или сойтись в одну)
const tileOf = (T, zone, side) => T.find(t => t.zone === zone && (!t.side || t.side === side)) || null;
// ---------- последствия по Basic Set ----------
const bad = st => st === 'crip' || st === 'lost';
// { lame: 0–3, lameWhy, eyes: сколько глаз не видят, eyesAll, armsOut: сколько рук не держат, notes: [строки с. …] }
function fx(D) {
  const P = (D && (D.traits || D.limbs) ? bodyOf(D) : []).map(p => ({ ...p, st: stateOf(D, p) })),
    of = z => P.filter(p => p.zone === z),
    legs = of('leg'),
    feet = of('foot'),
    eyes = P.filter(p => /^eye-/.test(p.key)),
    lt = lameTrait(D || {});
  // калечение (с. 421): нога — Missing Legs, все ноги — Legless; ступня — Crippled Legs; по черте — ее уровень
  // (отметки из листа; закрепленное чертой уже дает свой уровень lt)
  const legSet = legs.filter(p => !p.fixed && bad(p.st)).length,
    legAll = legs.filter(p => bad(p.st)).length,
    footSet = feet.filter(p => !p.fixed && bad(p.st)).length,
    lameSt = legSet ? (legAll === legs.length ? 3 : 2) : footSet ? 1 : 0,
    lame = Math.max(lt, lameSt);
  // руки, которыми нельзя держать: искалеченная или отсутствующая рука или кисть (с. 421, 147)
  const sides = new Set([...of('arm'), ...of('hand')].filter(p => bad(p.st)).map(p => p.side)),
    eyeBad = eyes.filter(p => bad(p.st)).length,
    eyesAll = eyes.length > 0 && eyeBad === eyes.length;
  const notes = [];
  if (lame === 3) notes.push('ног нет: Базовый ход 0, стоять и ходить нельзя, −6 к навыкам, где нужны ноги (с. 141)');
  else if (lame === 2) notes.push('нет ноги: Базовый ход 2, −6 к навыкам, где нужны ноги, ходить — с костылем (с. 141)');
  else if (lame === 1)
    notes.push(
      'искалечена ступня или нога: Базовый ход — не больше половины Базовой скорости, −3 к навыкам ближнего и безоружного боя (с. 141)'
    );
  if (sides.size)
    notes.push(`рук не держат: ${sides.size}; без второй руки нельзя двуручное оружие, два оружия или оружие и щит (с. 147, 421)`);
  if (eyesAll) notes.push('все глаза: Слепота (с. 124)');
  else if (eyeBad) notes.push('один глаз: −1 к ЛВ в бою, −3 к дистанционным атакам без Прицеливания (с. 147)');
  return { lame, eyes: eyeBad, eyesAll, armsOut: sides.size, notes };
}
// поправка к броску (conds.js gurps): 'atk' — ближний и безоружный бой, 'ratk' — дистанционная атака
function rollMod(h, kind) {
  if (!h || !(h.traits || h.limbs) || (kind !== 'atk' && kind !== 'ratk')) return 0;
  const F = fx(h);
  let m = 0;
  if (kind === 'atk') m -= F.lame >= 2 ? 6 : F.lame === 1 ? 3 : 0;
  if (!F.eyesAll && F.eyes) m -= kind === 'atk' ? 1 : 3;
  return m;
}
// строка «откуда поправка» для окна броска
function rollWhy(h, kind) {
  if (!h || !(h.traits || h.limbs) || (kind !== 'atk' && kind !== 'ratk')) return '';
  const F = fx(h),
    L = [];
  if (kind === 'atk' && F.lame) L.push(`${F.lame >= 2 ? 'Нет ноги −6' : 'Хромота −3'}`);
  if (!F.eyesAll && F.eyes) L.push(`Один глаз −${kind === 'atk' ? 1 : 3}`);
  return L.join(', ');
}
// Базовый ход с учетом хромоты (с. 141): bm — Базовый ход, bs — Базовая скорость; null — без изменений
function basicMove(D, bm, bs) {
  const l = fx(D).lame;
  return l === 3 ? 0 : l === 2 ? Math.min(bm, 2) : l === 1 ? Math.min(bm, Math.floor(bs / 2)) : bm;
}
const armsOut = D => fx(D).armsOut;
const Limbs = {
  ST,
  stName,
  stShort,
  bodyOf,
  stateOf,
  setState,
  hurt,
  zoneState,
  drTiles,
  tileOf,
  fx,
  rollMod,
  rollWhy,
  basicMove,
  armsOut,
  bodyType,
};
reg({ Limbs: () => Limbs });
export { Limbs };
