// Школы урона АвПП (путеводитель, 9.3–9.4): у каждого урона есть школа; сопротивление школе снимает N урона после СП,
// слабость умножает урон, прошедший доспех, до множителя раны. Работает, только когда цель или атакующий — из АвПП.
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';

const rules = () => {
  try {
    const S = G$.Sys && G$.Sys.now('avpp');
    return ((S && S.lib && S.lib.setting) || {}).rules || null;
  } catch (e) {
    return null;
  }
};
// слова в названиях черт → школа
const WORD = [
  [/огон|огн|пламен/i, 'fire'],
  [/льд|лед|холод|стуж/i, 'frost'],
  [/природ|молни|яд/i, 'nature'],
  [/тайн|аркан/i, 'arcane'],
  [/тьм|тен|бездн/i, 'shadow'],
  [/свет/i, 'holy'],
  [/физич/i, 'phys'],
];
const schoolOfText = s => {
  const m = /Школа урона:\s*([А-Яа-яё ]+)/.exec(s || '');
  if (!m) return '';
  const w = WORD.find(([re]) => re.test(m[1]));
  return w ? w[1] : '';
};
const isAv = ch => !!ch && ch.system === 'avpp';
// школа атаки: выбранная у атакующего (поле tschool), иначе из описания заклинания или предмета, иначе — физический
function schoolOf(t, a, ch) {
  if (t && t.tschool) return t.tschool;
  const d = (ch && ch.data) || {},
    name = String((a && (a.item || a.name)) || ''),
    src = [...(d.spells || []), ...(d.equip || []), ...(d.traits || [])].find(x => x.name === name || x.ru === name);
  return schoolOfText(src && (src.local_notes || src.notes || '')) || 'phys';
}
// сопротивление, слабость и неуязвимость цели к школе
function targetVs(g, gch, school) {
  const R = rules(),
    out = { res: 0, x: 1, immune: false, notes: [] };
  if (!R || school === 'phys') return out;
  const name = (R.schools || []).find(s => s.id === school),
    sn = name ? name.name : school,
    // отдельные устойчивости к ядам, болезням, сну и ранениям — не школа
    notSchool = /^ядам|болезн|очаров|ранени/i,
    traits = (gch && gch.data && gch.data.traits) || [],
    tn = x => String(x.ru || x.name || '');
  for (const tr of traits) {
    const n = tn(tr),
      lv = Number(tr.levels) || 1;
    let m = /^Сопротивление школе \((.+)\)/.exec(n);
    if (m && WORD.some(([re, id]) => id === school && re.test(m[1]))) out.res = Math.max(out.res, lv);
    if (/^Сопротивление всей магии, кроме Света/.test(n) && school !== 'holy') out.res = Math.max(out.res, lv);
    // расовая устойчивость дает Сопротивление 1
    m = /^Устойчивость к (.+?) \(\+3\)/.exec(n);
    if (
      m &&
      !notSchool.test(m[1]) &&
      (/всех школ/.test(m[1]) ? school !== 'holy' : WORD.some(([re, id]) => id === school && re.test(m[1])))
    )
      out.res = Math.max(out.res, 1);
    m = /^Уязвимость(?: к школе)? \((.+?)(?: ×(\d))?[,)]/.exec(n);
    if (m && WORD.some(([re, id]) => id === school && re.test(m[1]))) out.x = Math.max(out.x, Number(m[2]) || 2);
  }
  // метки токена и персонажа: нежить, демон, бездна, элементали, растения
  const tags = [...((g && g.tags) || []), ...((gch && gch.tags) || [])].map(s => String(s).toLowerCase());
  for (const w of R.weak || []) {
    if (!tags.some(t => t.includes(w.tag))) continue;
    if (w.school === school) out.x = Math.max(out.x, w.x);
    if (w.immune === school) out.immune = true;
  }
  if (out.res) out.notes.push(`сопротивление школе «${sn}» ${out.res}`);
  if (out.x > 1) out.notes.push(`слабость к школе «${sn}» ×${out.x}`);
  if (out.immune) out.notes.push(`школа «${sn}» не вредит`);
  out.sname = sn;
  return out;
}
// для атаки со стола: null — правило не действует (не АвПП)
function forHit(t, g, ach, gch, a) {
  if (!isAv(ach) && !isAv(gch) && (TS.sc || {}).csys !== 'avpp') return null;
  const school = schoolOf(t, a, ach);
  return { school, ...targetVs(g, gch, school) };
}
const list = () => (rules() || {}).schools || [];
const AvSchools = { forHit, schoolOf, targetVs, list, schoolOfText };
reg({ AvSchools: () => AvSchools });
export { AvSchools };
