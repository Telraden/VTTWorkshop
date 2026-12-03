import { reg } from './reg.js';
// Импорт GCS и gmentor: свойства записей (features), которые приложение не считает. Они сохраняются в записи и уходят обратно при экспорте,
// но на расчет листа не влияют — игрок видит предупреждение «не учтено: N свойств» с названиями записей и может внести прибавку руками.
// Учитываются: attribute_bonus (характеристики и защиты), skill_bonus по названию навыка, reaction_bonus (реакции, влияние),
// dr_bonus (СП доспеха). Остальные типы (weapon_bonus, spell_bonus, move_bonus, skill_point_bonus, cost_reduction и т. д.) не считаются.
// VTT Workshop © Sardor Isakhodjaev
const OK = new Set(['attribute_bonus', 'skill_bonus', 'reaction_bonus', 'dr_bonus']);
// skill_bonus считается только по названию навыка; другие способы выбора (метки, специализация по оружию) — нет
const okFeature = f => OK.has(f.type) && (f.type !== 'skill_bonus' || f.selection_type === 'skills_with_name');
function unsupported(d) {
  const out = [];
  for (const k of ['traits', 'skills', 'spells', 'equip'])
    for (const e of (d && d[k]) || [])
      for (const f of e.features || [])
        if (!okFeature(f))
          out.push({
            name: e.ru || e.name || e.en || 'Запись',
            type: f.type === 'skill_bonus' ? 'skill_bonus (по метке)' : f.type || '?',
            list: k,
          });
  return out;
}
// строка для сообщения: «не учтено: 3 свойства — Название (weapon_bonus), …»
function text(d) {
  const L = unsupported(d);
  if (!L.length) return '';
  const names = [...new Set(L.map(x => `${x.name} (${x.type})`))];
  const n = L.length,
    w =
      n % 10 === 1 && n % 100 !== 11 ? 'свойство' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'свойства' : 'свойств';
  return `Не учтено при расчете: ${n} ${w} — ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' и другие' : ''}. Они сохранены и вернутся при экспорте.`;
}
const ImportWarn = { unsupported, text };
reg({ ImportWarn: () => ImportWarn });
export { ImportWarn };
