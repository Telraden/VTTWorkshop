// Школы урона АвПП (путеводитель, 9.3–9.4): у каждого урона есть школа; сопротивление школе снимает N урона после СП,
// слабость умножает урон, прошедший доспех, до множителя раны. Работает, только когда цель или атакующий — из АвПП.
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';

const avS = () => {
  try {
    return (G$.Sys && G$.sysWith && G$.Sys.now(G$.sysWith('schools'))) || null;
  } catch (e) {
    return null;
  }
};
const rules = () => {
  const S = avS();
  return ((S && S.lib && S.lib.setting) || {}).rules || null;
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
const isAv = ch => !!(G$.chCap && G$.chCap(ch, 'schools'));
// школа заклинания (путеводитель 10.3: у любого урона есть школа). Сначала пометка «Школа урона: …» в описании; у заклинания,
// выученного позже из библиотеки GURPS, пометки нет — тогда по данным сеттинга:
// 1) свое правило класса (learn.schools: Лунный огонь друида — Тайная магия, 7.3);
// 2) то же заклинание в шаблоне своего класса (его пометка);
// 3) таблица школ (rules.schools: заклинания spells и названия в what — 10.3, 7.3);
// 4) то же заклинание в шаблоне любого класса (Кара жреца у паладина — Свет).
// Не определилось — '' (на столе школа выбирается вручную, иначе физический).
const bare = n =>
  String(n || '')
    .replace(/\s*\(.*\)\s*$/, '')
    .trim();
function spellSchool(sp, ch) {
  const own = schoolOfText((sp && (sp.local_notes || sp.notes)) || '');
  if (own || !sp || !isAv(ch)) return own;
  const S = avS(),
    X = (S && S.lib && S.lib.setting) || {},
    P = ((S && S.lib && S.lib.names) || {}).p || {},
    keys = new Set([sp.en, sp.enName, sp.name].filter(Boolean).map(bare)),
    ru = new Set([sp.ru, sp.name, ...[...keys].map(k => P[k])].filter(Boolean).map(x => bare(x).toLowerCase())),
    K = (X.classes || []).find(k => k.id === ((ch.data || {}).origin || {}).cls);
  const fromCls = k => {
    for (const set of (k && k.spells) || [])
      for (const x of set.list || []) if (keys.has(bare(x.en || x.enName)) && schoolOfText(x.text)) return schoolOfText(x.text);
    return '';
  };
  const byCls = K && K.learn && K.learn.schools ? [...keys].map(k => K.learn.schools[k]).find(Boolean) : '';
  if (byCls) return byCls;
  const mine = fromCls(K);
  if (mine) return mine;
  const T = ((X.rules || {}).schools || []).find(
    s =>
      s.id !== 'phys' &&
      ((s.spells || []).some(n => keys.has(n)) ||
        String(s.what || '')
          .split(/,\s*/)
          .some(w => ru.has(w.trim().toLowerCase())))
  );
  if (T) return T.id;
  for (const k of X.classes || []) {
    const v = fromCls(k);
    if (v) return v;
  }
  return '';
}
// школа атаки: выбранная у атакующего (поле tschool), иначе из описания заклинания или предмета (у заклинания — и по правилам
// сеттинга, см. spellSchool), иначе — физический
function schoolOf(t, a, ch) {
  if (t && t.tschool) return t.tschool;
  const d = (ch && ch.data) || {},
    name = String((a && (a.item || a.name)) || ''),
    src = [...(d.spells || []), ...(d.equip || []), ...(d.traits || [])].find(x => x.name === name || x.ru === name);
  if (src && (d.spells || []).includes(src)) return spellSchool(src, ch) || 'phys';
  return schoolOfText(src && (src.local_notes || src.notes || '')) || 'phys';
}
// «Сопротивление школе (Свет)» не бывает (10.3: «Сопротивления нет»): такую черту не взять
const noRes = n => {
  const m = /^Сопротивление школе \((.+)\)/.exec(String(n || ''));
  return !!m && WORD.some(([re, id]) => id === 'holy' && re.test(m[1]));
};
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
    // сопротивления Свету нет (10.3): «Сопротивление школе (Свет)» из старых файлов не действует
    let m = school === 'holy' ? null : /^Сопротивление школе \((.+)\)/.exec(n);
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
  if (!isAv(ach) && !isAv(gch) && !(G$.capOf && G$.capOf((TS.sc || {}).csys, 'schools'))) return null;
  const school = schoolOf(t, a, ach);
  return { school, ...targetVs(g, gch, school) };
}
const list = () => (rules() || {}).schools || [];
const AvSchools = { forHit, schoolOf, targetVs, list, schoolOfText, spellSchool, noRes };
reg({ AvSchools: () => AvSchools });
export { AvSchools };
