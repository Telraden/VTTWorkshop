// Общие мелочи атаки на столе: время записи, названия типов урона, номер записи журнала.
import { uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
// время записи журнала: всегда «чч:мм» (toLocaleTimeString().slice(0, 5) у часов до 10 давал «8:30:»)
export const hhmm = (d = new Date()) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
// типы урона по-русски: GURPS (подписи калькулятора урона листа) и D&D (SRD); неизвестный тип остается как есть
const DMG_RU = {
  // GURPS — из общего словаря GURPS4.DMG_RU (engine-gurps.js)
  ...Object.fromEntries(Object.entries(GURPS4.DMG_RU).map(([k, v]) => [k, v[1]])),
  slashing: 'рубящий',
  piercing: 'колющий',
  bludgeoning: 'дробящий',
  acid: 'кислота',
  cold: 'холод',
  fire: 'огонь',
  force: 'силовое поле',
  lightning: 'электричество',
  necrotic: 'некротическая энергия',
  poison: 'яд',
  psychic: 'психическая энергия',
  radiant: 'излучение',
  thunder: 'звук',
};
export const dmgRu = t => DMG_RU[String(t || '').toLowerCase()] || t || '';
// способ атаки GURPS в скобках у названия: «Broadsword (Swung)»
const USE_RU = {
  swung: 'замах',
  swing: 'замах',
  thrust: 'укол',
  thrown: 'бросок',
  shooting: 'выстрел',
  shot: 'выстрел',
  'shield bash': 'удар щитом',
};
// русское название атаки для стола, мини-листа и окна персонажа; английское остается в подсказке (en).
// GURPS и АвПП — словарь системы (names.json, ruName движка GURPS: предмет, затем навык); D&D и PF2e — как в данных.
export function atkRu(a, S, ruName) {
  if (a && a.kind === 'gurps' && S && ruName) {
    const base = ruName(S, 'e', a.item || a.name) || ruName(S, 's', a.item || a.name),
      use = (String(a.name).match(/\(([^)]*)\)\s*$/) || [])[1] || '',
      useRu = USE_RU[use.toLowerCase()] || (use && GURPS4.usageRu ? GURPS4.usageRu(use, S, base) : use);
    if (base) return { ru: base + (useRu ? ` (${useRu})` : ''), en: a.name };
    // «Punch», «Kick» без скобок: имя без уточнения
    const bare = String(a.name).replace(/\s*\([^)]*\)\s*$/, '');
    const b2 = bare !== String(a.name) ? ruName(S, 'e', bare) || ruName(S, 's', bare) : '';
    if (b2) return { ru: b2 + (useRu ? ` (${useRu})` : ''), en: a.name };
    if (use && useRu !== use) return { ru: (a.item || bare) + ` (${useRu})`, en: a.name };
  }
  return { ru: (a && a.name) || '', en: '' };
}
// урон GURPS по-русски для кнопки: «1d-3 cr» → «1к-3 дробящий»
export const dmgRuShort = raw =>
  String(raw || '')
    .replace(/(\d*)d6?(?=[\s+\-×x*]|$)/g, '$1к')
    .replace(/\s([a-z]+[+-]*)$/i, (m, t) => ' ' + dmgRu(t));
// номер записи журнала: uid() плюс счетчик — две атаки подряд не получат один номер даже при одинаковом случайном числе
let recN = 0;
export const recId = () => uid() + (++recN).toString(36);
