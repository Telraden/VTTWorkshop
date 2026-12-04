// Общие мелочи атаки на столе: время записи, названия типов урона, номер записи журнала.
import { uid } from './util.js';
// время записи журнала: всегда «чч:мм» (toLocaleTimeString().slice(0, 5) у часов до 10 давал «8:30:»)
export const hhmm = (d = new Date()) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
// типы урона по-русски: GURPS (подписи калькулятора урона листа) и D&D (SRD); неизвестный тип остается как есть
const DMG_RU = {
  cr: 'дробящий',
  cut: 'режущий',
  imp: 'колющий',
  'pi-': 'пробивающий малый',
  pi: 'пробивающий',
  'pi+': 'пробивающий крупный',
  'pi++': 'пробивающий огромный',
  burn: 'ожог',
  cor: 'кислота',
  tox: 'яд',
  fat: 'усталость',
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
// номер записи журнала: uid() плюс счетчик — две атаки подряд не получат один номер даже при одинаковом случайном числе
let recN = 0;
export const recId = () => uid() + (++recN).toString(36);
