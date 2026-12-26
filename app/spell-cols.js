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
  None: 'нет',
  '1 to 3': 'от 1 до 3',
  '1 to 2#': 'от 1 до 2 #',
  '30xcapacity#': '30 × вместимость #',
  '1 per DB': '1 за единицу БЗ',
  '2 per DB': '2 за единицу БЗ',
  '3/pt of energy': '3 за единицу энергии',
  '2-2xMagery': '2 – 2 × Магичность',
  '2-2xMagery#': '2 – 2 × Магичность #',
  '1-3xMagery': '1 – 3 × Магичность',
  '2 moon, 4 torch, 6 day': '2 луна, 4 факел, 6 день',
  '2 candle, 4 torch, 6 day': '2 свеча, 4 факел, 6 день',
  '1 candle, 2 torch, 3 day': '1 свеча, 2 факел, 3 день',
  '50x$ value#': '50 × стоимость в $ #',
  '1 x TL x lbs': '1 × ТУ × фунты',
  '1/10 Rads': '1 за 10 рад',
  '1/10 rads/hr': '1 за 10 рад/ч',
  '1/-ST': '1 за −1 СЛ',
  '2/+ST': '2 за +1 СЛ',
  '2/-HT': '2 за −1 ЗД',
  '2/+HT': '2 за +1 ЗД',
  '4/+DX': '4 за +1 ЛВ',
  '1/meal': '1 за порцию',
  '2/meal': '2 за порцию',
  '1/subject': '1 за цель',
  '2/level': '2 за уровень',
  '5+1/ton': '5 + 1 за тонну',
  '1/area, min 2': '1 за область, минимум 2',
  '1 min per area': '1 мин. на область',
  '1/4th displaced spell': '1/4 цены вытесняемого заклинания',
  '1/10th suspended spell': '1/10 цены приостановленного заклинания',
  '1/pt of IQ & DX loss': '1 за −1 к ИН и ЛВ',
  '4/pt of IQ': '4 за 1 ИН',
  '1/pt of DR': '1 за 1 СП',
  '1/pt of Will increase': '1 за +1 к Воле',
  '2/pt of Will decrease': '2 за −1 к Воле',
  '2 per 1 pt of bonus': '2 за +1 бонуса',
  '2 + time modifier': '2 + поправка за время',
  '3 + Time modifier': '3 + поправка за время',
  '2 per +1 SM': '2 за +1 к размеру',
  '2 per -1 SM': '2 за −1 к размеру',
  '8 per cubic yard': '8 за куб. ярд',
  '1 per cubic yard': '1 за куб. ярд',
  '6 per cu yard (4 for soft metals)': '6 за куб. ярд (4 для мягких металлов)',
  '1/lb of fuel': '1 за фунт топлива',
  '4/lb of fuel': '4 за фунт топлива',
  '1/2 per lb of material': '1/2 за фунт материала',
  '1/sq foot of surface': '1 за кв. фут поверхности',
  '1 per 2 ST of pull': '1 за 2 СЛ притяжения',
  '1 per 2 ST of repulsion': '1 за 2 СЛ отталкивания',
  '1/6" of edge': '1 за 6 дюймов лезвия',
  '2xgolem': '2 × цена голема',
  '20xspell cost': '20 × цена заклинания',
  '30xspell cost': '30 × цена заклинания',
  '200xspell cost': '200 × цена заклинания',
  '2/1 yard wall': '2 за ярд стены',
  '1 per 5 yd strand; max 100 yards': '1 за 5 ярдов нити; не больше 100 ярдов',
  '1 per CP stolen': '1 за украденное очко персонажа',
  'cost of subject spell': 'цена целевого заклинания',
  'same as underlying spell': 'как у основного заклинания',
  'same as Teleport': 'как у «Телепортации»',
  'maint cost of lent spell': 'поддержание переданного заклинания',
  'maint cost of subject spell': 'поддержание целевого заклинания',
  'maint cost of stolen spell': 'поддержание украденного заклинания',
  '1 min or until free': '1 мин. или пока не вырвется',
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
  [/\b(?:yards?|yds?)\b/gi, 'ярд.'],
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
const RES = {
  Special: 'особое',
  Automatic: 'автоматически',
  Gate: 'врата',
  Healing: 'лечение',
  'Subject spell': 'целевое заклинание',
  'Subject spells': 'целевые заклинания',
  'Spell on subject': 'заклинание на цели',
  'Zombie spell': 'заклинание зомби',
  'Information spells': 'информационные заклинания',
  'Intruding spells': 'вторгающиеся заклинания',
  'Spells that conceal magic': 'заклинания, скрывающие магию',
  'Spells to conceal magic': 'заклинания, скрывающие магию',
  'Spells that block sound': 'заклинания, глушащие звук',
  'Spells cast through it': 'заклинания, сотворенные сквозь него',
  'All spells cast through it': 'все заклинания, сотворенные сквозь него',
  'Attempts to cross it': 'попытки пройти сквозь него',
  'Attempts to tamper with its subject spell': 'попытки изменить целевое заклинание',
  'Gaze attacks': 'атаки взглядом',
  'HT or effective skill for magic weapons': 'ЗД или эффективный навык магического оружия',
  Magelock: '«Волшебный замок»',
  Lockmaster: '«Повелитель замков»',
  'Hide Path': '«Скрыть следы»',
  'Madness or Permanent Madness': '«Безумие» или «Постоянное безумие»',
};
export const resRu = v =>
  RES[String(v || '').trim()] ||
  String(v || '')
    .replace(/\bSpirit's (Will|IQ)\b/g, (m, a) => `${ATTR_RU[a]} духа`)
    .replace(/\bMagery\b/g, 'Магичность')
    .replace(/\bSM\b/g, 'размер')
    .replace(/\bskill\b/g, 'навык')
    .replace(/\b(HT|DX|IQ|ST|Will|Per)\b/g, m => ATTR_RU[m])
    .replace(/\bor\b/g, 'или')
    .replace(/\bHigher of\b/g, 'большее из');
// уточнение в скобках по словарю names.json → x: целиком, иначе по частям — «Physical, Ice Worlds», «[City]; Lived there»,
// «[Skill] [Attack]/Arm». По словам — только у подстановок и пар: «Large Cats» наполовину по-русски не переводится
export const specRu = (X, t) => {
  const part = q =>
    X[q] ||
    (/[[/]/.test(q)
      ? q.replace(/\[([^\]]*)\]/g, (z, a) => (X[a] ? `[${X[a]}]` : z)).replace(/[A-Z][A-Za-z-]+(?![^[]*\])/g, w => X[w] || w)
      : q);
  return (
    X[t] ||
    String(t || '')
      .split(/(; |, (?![^[]*\]))/)
      .map(q => (/^[;,] $/.test(q) ? q : part(q)))
      .join('')
  );
};
