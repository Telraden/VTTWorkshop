// GURPS и АвПП: состояние частей тела — выбита, искалечена, отсутствует (просьба автора 14.12.2026: «отображение и возможность
// поставить выбивание, калечение и пропажу конечностей … в зависимости от черт и выставленных опций»).
// Состав тела берется из черт персонажа: Extra Arm («Дополнительная рука», по уровням), Extra Legs («Дополнительные ноги»),
// One Arm («Однорукий»), One Hand («Одна кисть»), One Eye («Одноглазый»), Lame (Missing Legs / Legless) и No Legs («Безногий»),
// Lame (Crippled Legs), Extra Head («Дополнительная голова»), Flight с модификатором Winged (крылья), черта с хвостом (Striker
// на хвосте, Tail). Часть, которой нет по черте, — «отсутствует» без возможности снять; ноги при Lame (Crippled Legs) —
// «искалечена» так же.
// Хранится только в приложении: D.limbs = { <ключ части>: 'out' | 'crip' | 'lost' }. В GCS и GMentor такого поля нет, при выгрузке
// оно не пишется. Последствия (Движение, Уклонение, оружие в руке) лист не считает: отметка, подпись и строка в чат.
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
const has = (D, re) => (D.traits || []).filter(t => !t.disabled && re.test(txt(t)));
const lv = t => Math.max(1, Number(t.levels) || 1);
// включенные модификаторы черты (GCS: disabled у выключенных)
const mods = t => (t.modifiers || []).filter(m => !m.disabled).map(m => `${m.name || ''} ${m.notes || ''} ${m.ru || ''}`);

// части тела персонажа: [{ key, n (подпись), zone (ключ плитки «СП по частям тела»: skull, arm, hand, leg, foot, torso),
// fixed ('lost' | 'crip' — по черте), why (черта) }]
function bodyOf(D) {
  if (!D) return [];
  const out = [],
    add = (key, n, zone, fixed = '', why = '') => out.push({ key, n, zone, fixed, why });
  // руки: 2 + Extra Arm; One Arm — левой нет; One Hand — нет левой кисти
  const xa = has(D, /\bextra arms?\b|дополнительн[а-яё]* рук/i).reduce((n, t) => n + lv(t), 0),
    oneArm = has(D, /\bone arm\b|одноруки/i)[0],
    oneHand = has(D, /\bone hand\b|одна кисть/i)[0];
  const arms = [['r', 'Правая'], ['l', 'Левая'], ...Array.from({ length: xa }, (_, i) => [String(i + 3), `Рука ${i + 3}:`])];
  arms.forEach(([k, n]) => {
    const fx = k === 'l' && oneArm ? ['lost', 'Однорукий'] : ['', ''];
    add(`arm-${k}`, /:$/.test(n) ? n.replace(':', '') : `${n} рука`, 'arm', ...fx);
    const fh = fx[0] ? fx : k === 'l' && oneHand ? ['lost', 'Одна кисть'] : ['', ''];
    add(`hand-${k}`, /:$/.test(n) ? `Кисть ${k}` : `${n} кисть`, 'hand', ...fh);
  });
  // ноги: 2 или по Extra Legs (число из модификатора «3 или 4», «5–6», «7+»; без числа — 4); нет ног — Lame (Missing Legs),
  // Legless, No Legs; Lame (Crippled Legs) — искалечены
  const xl = has(D, /\bextra legs?\b|дополнительн[а-яё]* ног/i)[0],
    nLegs = xl
      ? Math.max(
          3,
          ...[...mods(xl), txt(xl)].map(s => Math.max(0, ...(String(s).match(/\d+/g) || []).map(Number))).filter(n => n >= 3 && n <= 12),
          4
        )
      : 2,
    noLegs = has(D, /missing legs|legless|\bno legs\b|безноги/i)[0],
    cripLegs = has(D, /crippled legs/i)[0];
  const legs =
    nLegs === 2
      ? [
          ['r', 'Правая'],
          ['l', 'Левая'],
        ]
      : Array.from({ length: nLegs }, (_, i) => [String(i + 1), `Нога ${i + 1}:`]);
  legs.forEach(([k, n]) => {
    const fx = noLegs ? ['lost', noLegs.ru || noLegs.name] : cripLegs ? ['crip', cripLegs.ru || cripLegs.name] : ['', ''];
    add(`leg-${k}`, /:$/.test(n) ? n.replace(':', '') : `${n} нога`, 'leg', ...fx);
    add(`foot-${k}`, /:$/.test(n) ? `Ступня ${k}` : `${n} ступня`, 'foot', ...(noLegs ? fx : ['', '']));
  });
  // глаза: One Eye — левого нет
  const oneEye = has(D, /\bone eye\b|одноглаз/i)[0];
  add('eye-r', 'Правый глаз', 'skull');
  add('eye-l', 'Левый глаз', 'skull', ...(oneEye ? ['lost', 'Одноглазый'] : ['', '']));
  const xh = has(D, /\bextra heads?\b|дополнительн[а-яё]* голов/i).reduce((n, t) => n + lv(t), 0);
  for (let i = 0; i < xh; i++) add(`head-${i + 2}`, `Голова ${i + 2}`, 'skull');
  // крылья: Flight (Winged) или черта с крыльями; хвост: Striker на хвосте или черта с хвостом
  const fl = has(D, /\bflight\b|полет/i).find(t => mods(t).some(m => /winged|крыл/i.test(m)) || /winged|крыл/i.test(txt(t)));
  if (fl || has(D, /\bwings?\b|крыль/i).length) {
    add('wing-r', 'Правое крыло', 'torso');
    add('wing-l', 'Левое крыло', 'torso');
  }
  if (has(D, /\btail\b|хвост/i).length) add('tail', 'Хвост', 'torso');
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
function zoneState(D, zone) {
  const P = bodyOf(D).filter(p => p.zone === zone);
  if (!P.length) return { parts: [], st: '', n: 0 };
  const S = P.map(p => stateOf(D, p)).filter(Boolean);
  return { parts: P, st: S.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), ''), n: S.length };
}
const Limbs = { ST, stName, stShort, bodyOf, stateOf, setState, hurt, zoneState };
export { Limbs };
