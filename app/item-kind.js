// Вид вещи — одно место (аудит 8, В7). Прежде «щит», «броню», «расходник», «еду», «материал» узнавали по словам в названии
// в шести модулях, каждый своим выражением: вещь могла быть щитом для занятых рук и не быть им для слота.
// Порядок один для всех: 1) данные записи — поле kind (АвПП: melee, ranged, armor, shield), режимы атаки, СП, защита щита (DB);
// 2) метки библиотеки GCS («Shield», «Body Armor», «Potion»…) и группа АвПП — последняя часть («Оружие и доспехи / Щиты»),
// а не вся строка: «Оружие и доспехи» не делает точило доспехом, «Снаряжение и зелья» не делает кирку зельем;
// 3) название — только запасной путь для своих вещей без меток. Числа правил здесь не считаются.
// x — запись с учетом модификаторов (GURPS4.eqx(e)): у нее итоговые СП и DB; без нее берется сама запись.
// VTT Workshop © Sardor Isakhodjaev
const txt = e => `${e.name || ''} ${e.ru || ''} ${e.en || ''}`;
// название без английского: у вещи АвПП английское имя — справка («Blasting Powder» не делает взрывчатку порошком-зельем)
const nr = e => `${e.name || ''} ${e.ru || ''}`;
const meta = e => `${(e.tags || []).join(' ')} ${e.grp || ''}`;
const tag = (e, re) => (e.tags || []).some(t => re.test(t));
const grpEnd = (e, re) =>
  re.test(
    String(e.grp || '')
      .split('/')
      .pop()
      .trim()
  );

// «щит» в названии — только с начала слова: «Пулезащитные перчатки», «Защитный шлем», «зелье защиты» — не щиты;
// targe — целым словом (не «Target Pistol»)
const SHIELD_NAME = /(^|[^а-яёa-z])(щит|баклер|ротунд)|\bshields?\b|\bbuckler|\btarge\b|\bpavis/i;
// подвеска «…Щита», зелье и чары щита — не щит
const NOT_SHIELD = /подвеск|pendant|амулет|amulet|зель|potion|чары|enchant/i;
const ARMOR_TAG = /^(Body Armor|Limb Armor|Headgear|Gloves|Footwear|Environment Suits)$/i;
// «брон» — броня, брони, бронежилет, бронированный; не «бронзовый слиток»
const ARMOR_NAME =
  /\barmou?r\b|\bhelm(et)?\b|headgear|\bgloves?\b|gauntlet|footwear|доспех|(^|[^а-яё])брон(я|и|ю|е|ей|ежилет|иров)|шлем|перчат|обувь|сапог|ботин/i;
const AMMO_NAME = /ammunition|\bammo\b|боеприпас|патрон|стрел[аы]|(^|[^а-яё])болт/i;
const POTION_NAME = /\b(potion|elixir|ointment|powder|pastille)\b|зель|эликсир|мазь|порош|снадоб/i;
const FOOD_NAME = /\b(food|ration|drink)\b|(^|[^а-яё])(еда|паек)|напит|пищ/i;
const MED_NAME = /\bmedic|медицин|мед обор|аптечк|first aid|перевяз|bandage/i;
const MONEY_NAME = /\bmoney\b|деньги|монет|\bcoins?\b/i;
// расходник по названию: зелья, перевязка, свитки, масла и яды, гранаты, еда
const CONS_NAME =
  /\b(potion|elixir|antidote|ointment|salve|balm|tincture|draught|philter|food|ration|drink|oil|poison|grenade|bomb|scroll|bandage)\b|зель|эликсир|мазь|снадоб|(^|[^а-яё])(еда|яд|паек)|напит|пищ|масл|ядов|противояд|бомб|гранат|свит|настой|отвар|бинт|порошок/i;
const CONS_TAG = /^(Зелья и эликсиры|Еда|Напитки|Перевязка|Medical Gear|Food|Drink|Potion|Ointment|Powder|Pastille)$/i;
const MAT_NAME =
  /сырье|ингредиент|ресурс|материал|material|ingot|слит|руда|\bore\b|шкур|hide|herb|трав[аы]|ткань|cloth|нит[ки]|thread|кристалл|crystal|эссенц|essence|пыль|dust|reagent|реагент|древесин|lumber/i;
const RING_NAME = /\bring\b|кольц|перстен/i;
const NECK_NAME = /amulet|necklace|pendant|talisman|амулет|ожерел|подвеск|медальон|кулон|талисман|оберег/i;
const CLOAK_NAME = /cloak|cape|mantle|плащ|накидк|мантия|пелерин/i;
const POISON_NAME = /(^|[^а-яё])яд(?![а-яё])|ядовит|poison/i;
// источник света D&D и PF2e (радиус — из текста SRD, item-light.js); у GURPS — таблица с. 574 в gurps-light.js
const LIGHT_NAME = /torch|факел|lantern|фонар|lamp|ламп|candle|свеч/i;

const drOf = x => (Array.isArray(x.dr) ? x.dr.length > 0 : false);
const weapon = e => (e.weapons || []).length > 0;
const rangedMode = w => !!(w.ranged || (w.range && !w.reach));
const ranged = e => weapon(e) && e.weapons.every(rangedMode);
// доспех по данным (без названия): СП, вид, метка, группа
const armorData = (e, x = e) => drOf(x) || e.kind === 'armor' || tag(e, ARMOR_TAG) || grpEnd(e, /^Доспехи$/i);
const armor = (e, x = e) => armorData(e, x) || (!weapon(e) && !shieldData(e, x) && !craft(e) && !service(e) && ARMOR_NAME.test(txt(e)));
// надетое на тело рук не занимает (одежда — тоже)
const worn = (e, x = e) => armorData(e, x) || tag(e, /^Clothing$/i);
const shieldData = (e, x = e) => Number(x.db) > 0 || e.kind === 'shield' || tag(e, /^shields?$/i) || grpEnd(e, /^Щиты$/i);
const shield = (e, x = e) => shieldData(e, x) || (!worn(e, x) && SHIELD_NAME.test(txt(e)) && !NOT_SHIELD.test(txt(e)));
const ammo = e => !weapon(e) && (tag(e, /^Ammunition$|^AmmoType:/i) || grpEnd(e, /^Боеприпасы$/i) || AMMO_NAME.test(nr(e)));
// обвес оружия: отметка «прикреплено» или вид из библиотеки
const att = e => !!e.att || /модификатор оружия|weapon modifier/i.test(meta(e));
const money = e => tag(e, /^Money\b/i) || MONEY_NAME.test(nr(e));
const med = e => tag(e, /^Medical Gear$/i) || grpEnd(e, /^Перевязка$/i) || MED_NAME.test(nr(e));
const potion = e =>
  !weapon(e) &&
  (tag(e, /^(Potion|Ointment|Powder|Pastille|Зелья и эликсиры)$/i) || grpEnd(e, /^Зелья и эликсиры$/i) || POTION_NAME.test(nr(e)));
const food = e => !!e && (tag(e, /^(Еда|Напитки|Food|Drink)$/i) || grpEnd(e, /^(Еда|Напитки)$/i) || FOOD_NAME.test(txt(e)));
const drink = e => /Напит|drink/i.test(meta(e));
// услуга (ночлег, перевозка, чары у мастера) — не вещь: не материал и не расходник
const service = e => /Услуги/i.test(meta(e)) || /^Услуга:/i.test(e.name || '');
// сырье, ингредиенты рецептов, наложение чар: не применяются («Масло черноротика», «Малая ядовитая железа»)
const craft = e => !service(e) && /Сырье и ремесло|Ингредиент|Ресурсы:|Наложение чар/i.test(meta(e));
// «Усиления оружия» АвПП (точила, грузила, масла, накладки) тратятся при применении
const cons = e =>
  !weapon(e) &&
  !craft(e) &&
  !service(e) &&
  (tag(e, CONS_TAG) || grpEnd(e, CONS_TAG) || grpEnd(e, /^Усиления оружия$/i) || CONS_NAME.test(txt(e)));
const mat = (e, x = e) => !weapon(e) && !drOf(x) && (craft(e) || MAT_NAME.test(`${meta(e)} ${txt(e)}`));
const ring = (e, x = e) => !drOf(x) && RING_NAME.test(txt(e));
const neck = e => NECK_NAME.test(txt(e));
const cloak = e => CLOAK_NAME.test(txt(e));
const poison = e => POISON_NAME.test(txt(e));
const light = e => LIGHT_NAME.test(String((e && e.name) || ''));

// «Можно применить» — кнопка у вещи любой системы (item-use.js): слова в названии, последней части группы, виде (cat, type
// у D&D и PF2e) и метках; общий раздел «Снаряжение и зелья» (кирки, нитки, прицелы) не в счет. Уже, чем cons: граната,
// еда и яд применяются своими путями, а накладки и точила — по тексту эффекта
const USE_WORDS =
  /potion|elixir|antidote|bandage|ointment|salve|balm|tincture|draught|philter|scroll|oil of|healing|зель|эликсир|настой|настойк|бинт|мазь|порошок|противояд|масло|свиток|снадоб|отвар/i;
const useText = e =>
  [
    e.name,
    e.ru,
    String(e.grp || '')
      .split('/')
      .pop(),
    e.cat,
    e.type,
    ...(e.tags || []).filter(t => !/Снаряжение и зелья/i.test(t)),
  ]
    .filter(Boolean)
    .join(' ');
const consumable = e => USE_WORDS.test(useText(e));
// оружие, доспех или щит по полю type (D&D, PF2e) не применяется — кроме зелья
const gearType = e => /weapon|armor|shield|оружие|доспех|щит/i.test(String(e.type || '')) && !/potion|зель/i.test(useText(e));

// вкладки «Снаряжения» собираются сами по виду вещи; без вида — «Прочее», чтобы ни одна вещь не пропадала
const CATS = ['Оружие', 'Броня', 'Боеприпасы', 'Обвесы', 'Медицина', 'Зелья и эликсиры', 'Деньги', 'Прочее'];
const cats = (e, x = e) => {
  const out = [];
  if (weapon(e)) out.push('Оружие');
  if (armor(e, x) || shield(e, x)) out.push('Броня');
  if (ammo(e)) out.push('Боеприпасы');
  if (att(e)) out.push('Обвесы');
  if (money(e)) out.push('Деньги');
  if (med(e)) out.push('Медицина');
  if (potion(e)) out.push('Зелья и эликсиры');
  if (!out.length) out.push('Прочее');
  return out;
};

const Kind = {
  CATS,
  weapon,
  ranged,
  rangedMode,
  armor,
  worn,
  shield,
  ammo,
  att,
  money,
  med,
  potion,
  food,
  drink,
  craft,
  service,
  cons,
  mat,
  ring,
  neck,
  cloak,
  poison,
  light,
  consumable,
  gearType,
  cats,
  POISON_NAME,
};
export { Kind };
