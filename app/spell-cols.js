// Школы и классы заклинаний GURPS по-русски, как в русском издании «Магии» (оглавление и таблица заклинаний): окно «Добавить» и выбор заклинаний АвПП.
// VTT Workshop © Sardor Isakhodjaev
export const COL_RU = {
  Air: 'Воздух',
  Animal: 'Животные',
  'Body Control': 'Контроль тела',
  'Communication & Empathy': 'Общение и понимание',
  Earth: 'Земля',
  Enchantment: 'Наложение чар',
  Fire: 'Огонь',
  Food: 'Пища',
  Gate: 'Врата',
  Healing: 'Лечение',
  'Illusion & Creation': 'Иллюзия и создание',
  Knowledge: 'Знание',
  'Light & Darkness': 'Свет и тьма',
  'Making & Breaking': 'Починка и поломка',
  Meta: 'Метамагия',
  'Mind Control': 'Контроль разума',
  Movement: 'Движение',
  Necromancy: 'Некромантия',
  Plant: 'Растения',
  'Protection & Warning': 'Защита и предупреждение',
  Sound: 'Звук',
  Technological: 'Технологии',
  Water: 'Вода',
  Weather: 'Погода',
};
export const SCL_RU = {
  Regular: 'Обычное',
  Missile: 'Метательное',
  Melee: 'Касательное',
  Area: 'Областное',
  Blocking: 'Блокирующее',
  Info: 'Информационное',
  Information: 'Информационное',
  Enchantment: 'Чары',
  Special: 'Особое',
};

// Параметры заклинания по-русски (время, длительность, поддержание, цена, класс): свой перевод сокращений GCS;
// английское значение остается в данных и в подсказке. Неизвестное — как есть.
const WHOLE = {
  '-': '—',
  Instant: 'мгновенно',
  'Instant #': 'мгновенно #',
  Permanent: 'постоянно',
  'Permanent #': 'постоянно #',
  'Semi-permanent': 'почти постоянно',
  Indefinite: 'бессрочно',
  'Indefinite #': 'бессрочно #',
  Varies: 'по-разному',
  Variable: 'переменная',
  Special: 'особая',
  Same: 'та же',
  Half: 'половина',
  'While touching someone': 'пока касается цели',
  'Until awakened': 'до пробуждения',
  'Until Awakened': 'до пробуждения',
  'Until next call': 'до следующего вызова',
  'until used': 'до использования',
  'Until eat/rest': 'до еды или отдыха',
  'Until drink/rest': 'до питья или отдыха',
  'Until illusion ends': 'пока длится иллюзия',
  'Until scratched': 'пока не почешут',
  'Until fulfilled': 'до исполнения',
  'Until triggered': 'до срабатывания',
  'Until recovery roll made': 'до удачного броска восстановления',
  'Until spell dissipates': 'пока заклинание не рассеется',
  'Until thrown': 'до броска',
  'until destroyed': 'до уничтожения',
  '1 Crop or Season': 'один урожай или сезон',
  'Turned undead will avoid caster for 1 day': 'отогнанная нежить избегает заклинателя 1 день',
  'Instant; aging starts immediately': 'мгновенно; старение начинается сразу',
  'sec=cost': 'секунд — сколько энергии',
  'cost=sec': 'секунд — сколько энергии',
  'min=cost': 'минут — сколько энергии',
  'days=cost': 'дней — сколько энергии',
  'sec=radius in yards': 'секунд — сколько ярдов радиус',
  'Half countered spell': 'половина цены отменяемого заклинания',
};
const UNIT = [
  [/\bsecs?\b\.?/gi, 'сек.'],
  [/\bmins?\b\.?/gi, 'мин.'],
  [/\b(?:hrs?|hours?)\b\.?/gi, 'ч'],
  [/\bdays?\b/gi, 'дн.'],
  [/\bweeks?\b/gi, 'нед.'],
  [/\bmonths?\b/gi, 'мес.'],
  [/\bnights?\b/gi, 'ночь'],
  [/\byears?\b/gi, 'год'],
  [/\bmiles?\b/gi, 'миль'],
  [/\blbs?\b\.?/gi, 'фунт.'],
  [/\bsq ft\b/gi, 'кв. фут.'],
  [/\bsq foot\b/gi, 'кв. фут'],
  [/\bcu ft\b/gi, 'куб. фут.'],
  [/\bgal\b/gi, 'галлон'],
  [/\bquart\b/gi, 'кварту'],
  [/\byds?\b/gi, 'ярд.'],
  [/\bpts?\b/gi, 'очко'],
  [/\bHP\b/g, 'ЕЖ'],
  [/\bFP\b/g, 'ЕУ'],
  [/\bDR\b/g, 'СП'],
  [/\bMR\b/g, 'СМ'],
  [/\bCP\b/g, 'очков персонажа'],
  [/\bMagery\b/g, 'Магичность'],
  [/\bper\b/gi, 'на'],
  [/\bor\b/gi, 'или'],
  [/\bUp to\b/gi, 'до'],
  [/\bincrease\b/gi, 'увеличения'],
  [/\bdecrease\b/gi, 'уменьшения'],
  [/\bper area\b/gi, 'на область'],
  [/\bdrained\b/gi, 'выкачанных'],
  [/\bcost\b/gi, 'энергии'],
  [/\bminimum\b/gi, 'минимум'],
  [/\breaction roll\b/gi, 'бросок реакции'],
  [/\bof aging\b/gi, 'старения'],
];
// «1 sec», «10 min», «1 sec/cost», «2/pt increase», «1-3 sec»
export function spRu(v) {
  if (v == null || v === '' || v === 'undefined') return '';
  const s = String(v).trim();
  if (WHOLE[s]) return WHOLE[s];
  let t = s.replace(/(\d)d\b/g, '$1к');
  for (const [rx, ru] of UNIT) t = t.replace(rx, ru);
  return t
    .replace(/\//g, ' / ')
    .replace(/\s+/g, ' ')
    .replace(/(\d) - (\d)/g, '$1–$2')
    .trim();
}
// класс: «Regular/Area», «Missile; Special», «Regular or Blocking»
export const sclRu = v =>
  String(v || '')
    .split(/(\/|;\s*|\s+or\s+)/)
    .map(p => (SCL_RU[p.trim()] ? SCL_RU[p.trim()] : /^\s+or\s+$/.test(p) ? ' или ' : p))
    .join('');
// сопротивление: «HT», «Will», «HT or DX»
const ATTR_RU = { HT: 'ЗД', DX: 'ЛВ', IQ: 'ИН', ST: 'СЛ', Will: 'Воля', Per: 'Восприятие' };
export const resRu = v =>
  String(v || '')
    .replace(/\b(HT|DX|IQ|ST|Will|Per)\b/g, m => ATTR_RU[m])
    .replace(/\bor\b/g, 'или')
    .replace(/\bHigher of\b/g, 'большее из');
