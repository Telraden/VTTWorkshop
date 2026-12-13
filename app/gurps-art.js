import { icoTag } from './util.js';
// Значки и рисунки записей GURPS и АвПП: значок по категории, цветные рисунки предметов по названию, виду, ступени и материалу
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeArt(X) {
  // Значок записи: одноцветный рисунок красится цветом текста (маска). kind: t — черта, s — навык или техника, p — заклинание.
  // рисунки пакета АвПП, которые не подходят к предмету: av-19 «Бутылка молодого вина» нарисована кружкой
  const AV_ART_OFF = /^systems\/avpp\/art\/items\/(av-19)\.webp$/;
  const iconOf = (S, kind, x) => {
    const I = (S.lib || {}).icons || {},
      n = String((x && x.name) || ''),
      v = I[kind + '|' + n] || I[kind + '|' + n.split(' (')[0]];
    if (x && kind === 'e' && AV_ART_OFF.test(x.icon || '')) return eqIcon(S, x);
    // рисунок предмета АвПП из пакета v1.22b — свой, главнее общих цветных значков
    if (x && kind === 'e' && /^systems\/avpp\/art\/items\/.+\.webp$/.test(x.icon || ''))
      return `<img class="g-ic g-art" src="${x.icon}" alt="" loading="lazy">`;
    // новый цветной рисунок (расходники по виду и ступени, материалы, рецепты, наборы мастеров) главнее собственного значка предмета
    if (x && x.icon && kind === 'e' && ART_HAVE) {
      const art = itemArt([x.name || '', x.ru || ''].join(' | '));
      if (
        art &&
        /^(mat-|recipe-|blueprint-|kit-|rod-|potion-|elixir-|tincture-|ointment-|powder-|oil-|scroll-rank-|bandage-|flask-travel-)/.test(
          art
        )
      )
        return eqIcon(S, x);
    }
    if (x && x.icon) return /\.svg$/i.test(x.icon) ? `<span class="g-ic" style="--i:url('${x.icon}')"></span>` : icoTag(x.icon);
    if (kind === 'e') return eqIcon(S, x);
    const c = v || (x ? 'c/' + catIcon(kind, x) : '');
    return c ? icFile(S, c) : '';
  };
  const icFile = (S, v) =>
    `<span class="g-ic" style="--i:url('systems/${S.libFrom || S.base || S.id}/icons/${v[0] === 'i' ? 'items' : 'categories'}/${v.slice(2)}.svg')"></span>`;
  // значок по категории: навык — по меткам, черта — по виду и знаку стоимости, заклинание — по школе
  const SKC = [
    [/Technique/, 'technique'],
    [/Melee/, 'melee'],
    [/Ranged/, 'ranged'],
    [/Vehicle/, 'vehicle'],
    [/Alchemy/, 'alchemy'],
    [/Medical/, 'medical'],
    [/Natural Science/, 'natural-science'],
    [/Social Science/, 'social-science'],
    [/Repair|Maintenance/, 'repair'],
    [/Craft/, 'craft'],
    [/Arts|Entertainment/, 'arts'],
    [/Athletic/, 'athletic'],
    [/Outdoor|Exploration/, 'outdoor'],
    [/Animal/, 'animal'],
    [/Plant/, 'plant'],
    [/Criminal|Street/, 'criminal'],
    [/Spy/, 'spy'],
    [/Police/, 'police'],
    [/Military/, 'military'],
    [/Business/, 'business'],
    [/Magical|Occult/, 'magical'],
    [/Esoteric/, 'esoteric'],
    [/Design|Invention|Engineer/, 'design'],
    [/Technical/, 'technical'],
    [/Humanities/, 'humanities'],
    [/Knowledge|Scholarly/, 'knowledge'],
    [/Social/, 'social'],
    [/Everyman/, 'everyman'],
    [/Cinematic/, 'cinematic'],
    [/Combat|Weapon/, 'melee'],
  ];
  const catIcon = (kind, x) => {
    const tg = (x.tags || []).join(' ');
    if (kind === 's') return 'skill-' + ((SKC.find(([r]) => r.test(tg)) || [])[1] || 'generic');
    if (kind === 'p') {
      const co = String((x.college || [])[0] || '')
        .toLowerCase()
        .replace(/\b(and|&)\b/g, ' ')
        .replace(/[^a-z]+/g, '-')
        .replace(/^-|-$/g, '');
      return co ? 'college-' + co : 'skill-magical';
    }
    for (const [r, f] of [
      [/Perk/, 'perk'],
      [/Quirk/, 'quirk'],
      [/Language/, 'language'],
      [/Wealth/, 'wealth'],
      [/Talent/, 'talent'],
      [/Attribute/, 'attribute'],
      [/Reputation/, 'reputation'],
    ])
      if (r.test(tg)) return 'trait-' + f;
    const dis = /Disadvantage/.test(tg) || (!/Advantage/.test(tg) && (Number(x.base_points) || 0) + (Number(x.points_per_level) || 0) < 0);
    const k = (tg.match(/Supernatural|Exotic|Social|Mental|Physical/) || ['Physical'])[0].toLowerCase();
    return `trait-${k}-${dis ? 'dis' : 'adv'}`;
  };
  // значок снаряжения: оружие — значок его навыка, иначе по виду предмета (метки, название)
  const EQI = [
    [/Shield|(^|[^а-яё])щит/i, 'shield'],
    [/Armor|Headgear|Gloves|Footwear|Suit|брон|доспех|шлем|перчат|ботин|сапог|кольчуг/i, 'u-armor'],
    [/magazine|clip|обойм|магазин/i, 'u-magazine'],
    [/Ammunition|AmmoType|патрон|стрел|болт|\bпул/i, 'u-ammo'],
    [/quiver|колчан|кобур|holster/i, 'u-container'],
    [/backpack|рюкзак|сумк|\bbag|pouch|подсумк|разгрузк|\bvest|мешок|sack|ранец/i, 'backpack'],
    [/Potion|Ointment|Pastille|Powder|зель|мазь|эликсир/i, 'u-potion'],
    [/Money|Coin|монет|деньг|\$/i, 'u-coins'],
    [/Powerstone|камень силы/i, 'u-rune'],
    [/Medical|First Aid|аптеч|медиц|обезбол|гипс|стимул|ожог|бинт|лекар/i, 'u-heal'],
    [/scroll|свиток/i, 'u-scroll'],
    [/book|книг|справочн|grimoire|гримуар/i, 'u-spellbook'],
    [/Optics|Sensor|scope|прицел|бинокл|лазер|очки|goggles/i, 'u-target'],
    [/Communication|радио|рация|телефон|компьютер/i, 'u-chat'],
    [/watch|часы|compass|компас/i, 'u-compass-rose'],
    [/lamp|lantern|torch|flashlight|фонар|факел|ламп|свеч/i, 'u-light-source'],
    [/Clothing|одежд|плащ|куртк|костюм|рубах/i, 'u-equipment'],
    [/Camping|Survival|Food|веревк|палатк|спальн|фляг|бурдюк|паек|пайк|пищ|еда|флакон/i, 'package'],
    [/Tools|Thief|инструмент|набор|kit|лаборат|отмычк|снаряжени/i, 'u-builder-item'],
  ];
  // цветной значок предмета (app/assets/items, листы из design/icons-leonardo): по названию, от частного к общему
  const NB = '(^|[^а-яёa-z])';
  const R = (src, n) => [new RegExp(src, 'i'), n];
  // точное имя предмета целиком (англ. или рус.): для редкого оружия, у которого нет своего рисунка, — ближайший по виду из имеющихся
  const RX = (names, n) => R('(^|\\| )(' + names + ')( \\||,| \\(|$)', n);
  const ITEM_ART = [
    // поправки по обходу значков всех систем (названия, которые общие правила путали): идут первыми
    // 0.043: бурдюк — мешок из кожи, а не фляга; ведерный шлем — шлем, а не бочка; кольцо и перчатки «лазания» — кольцо и перчатки
    R('wineskin|waterskin|бурдюк', 'waterskin'),
    RX('Barrel Helm|Ведерный шлем', 'head-great'),
    R('brewer.s supplies|инструменты пивовара', 'barrel'),
    R('(^|\\| )ring of ', 'ring'),
    R('(^|\\| )gloves of ', 'gloves-leather'),
    R('(^|\\| )(wine|cheap young wine)( \\||$)|бутылка (молодого )?вина|(^|\\| )вино( \\||$)', 'wine'),
    R(NB + 'ring mail|кольчужное кольцо|' + NB + 'кольчатый доспех', 'body-ringmail'),
    R(NB + 'chain mail|elven chain|кольчуга', 'body-mail'),
    R('adamantine armor|адамантитовый доспех', 'body-plate'),
    R('(light )?scale (armor|mail|sleeves)|dragon scale mail|чешуйчатая броня|чешуйчатый доспех', 'body-scale'),
    R('scale leggings|чешуйчатые поножи', 'legs-scale'),
    R('(^|\\| )saw, 5\\.56|(^|\\| )SAW,', 'lmg-light'),
    R('dart rifle|духовое ружье со шприц|дротиковая винтовка', 'gun-rifle'),
    R('(^|\\| )sap( \\||$)|(^|\\| )sap,|кистень свинцовый', 'baton'),
    R('arrow-catching shield|щит.*ловл.* стрел', 'shield-round'),
    R('yurt|юрта', 'tent'),
    R('trident of fish command|трезубец повеления рыбами', 'pole-spear'),
    R('matchstick|спичк', 'matches'),
    R('taper of sanctification|свеча освящ', 'candle'),
    R('(^|\\| )ink( \\||$)|ghost ink|чернила', 'bottle'),
    R('(^|\\| )barrel( \\||$)|(^|\\| )бочк', 'chest'),
    R('(^|\\| )bucket( \\||$)|(^|\\| )ведро', 'cookpot'),
    R('concealed sheath|parrying scabbard|ножны', 'holster-belt'),
    R('hearing aid|brass ear|слуховой аппарат', 'headphones'),
    R('wheelchair|traveler.s chair|кресло', 'camp-chair'),
    R('(heavy )?plate arms|тяжелые пластинчатые наруч', 'bracers-steel'),
    R('goggles of night|очки ночного', 'nvg'),
    // клинки
    RX('Dao|Дао', 'blade-saber'),
    RX('Jian|Цзянь', 'blade-arming'),
    RX('Estoc|Эсток', 'blade-long'),
    RX('Mensursch(l|л)(ä|a)ger|Мензурный шлегер', 'blade-rapier'),
    RX('Dusack|Дюсак', 'blade-falchion'),
    RX('Kukri|Кукри', 'blade-machete'),
    RX('Katar|Катар', 'blade-dagger'),
    RX('Large Katar|Большой катар', 'blade-short'),
    RX('Straight Razor|Опасная бритва|Balisong|Балисонг', 'blade-knife'),
    RX('Qian Kun Ri Yue Dao|Цянь кунь жи юэ дао', 'blade-scimitar'),
    RX('Deer Antlers|Оленьи рога', 'sickle'),
    RX('Slashing Wheel|Режущее колесо', 'shuriken'),
    // древковое и гибкое
    RX('Bill|Билль|Dueling Bill|Дуэльный билль|Lajatang|Ладжатанг', 'pole-glaive'),
    RX('Heavy Horse-Cutter|Тяжелый конерез|Light Horse-Cutter|Легкий конерез', 'pole-glaive'),
    RX('Poleaxe|Полэкс|Dueling Pollaxe|Дуэльный полэкс', 'pole-halberd'),
    RX('Trident|Трезубец', 'pole-spear'),
    RX('Sodegarami|Содэгарами', 'pole-pike'),
    RX('Urumi|Уруми', 'whip'),
    RX('Weighted Scarf|Шарф с грузом', 'kusari'),
    RX('Garrote|Гаррота|Удавка', 'cable'),
    // дробящее
    RX('Tonfa|Тонфа|Stun Gun|Электрошокер', 'baton'),
    RX('Jo|Дзе|Eku|Эку', 'staff-quarter'),
    RX('Bokken|Боккен', 'blade-katana'),
    RX('Tetsubo|Тэцубо', 'club-studded'),
    RX('Gada|Гада', 'mace-flanged'),
    RX('Jutte|Дзюттэ', 'sai'),
    RX('Sap|Мешочек с песком', 'pouch'),
    // на руку
    RX('Brass Knuckles|Кастет|Kakute|Какутэ', 'gauntlets-spiked'),
    RX('Cestus|Цестус|Myrmex|Мирмекс', 'gloves-studded'),
    RX('Bladed Hand|Когти на руку|Боевые когти', 'gauntlets-clawed'),
    // метательное
    RX('Hungamunga|Хунга-мунга|Large Hungamunga|Большая хунга-мунга', 'throwing-axe'),
    RX('Discus|Диск|Chakram|Чакра', 'shuriken'),
    // бумеранг — свой рисунок (tools/icon-art.js из значка game-icons «boomerang»), не палица
    RX('Boomerang|Бумеранг', 'boomerang'),
    RX('Throwing Stick|Метательная палка', 'club-studded'),
    RX('Molotov Cocktail|Коктейль Молотова', 'bottle'),
    RX('Scorpion|Скорпион', 'crossbow-heavy'),
    // стрелковое
    RX('Derringer|Дерринджер', 'gun-pistol-1'),
    RX('Heavy Blaster|Тяжелый бластер', 'gun-pistol-5'),
    RX('ICW|Индивидуальное боевое оружие', 'rifle-assault'),
    RX('PDW|Оружие самообороны', 'smg-small'),
    RX('RPG|РПГ|SAM|ПЗРК', 'launcher'),
    // снаряжение
    RX('Lanyard, Leather|Темляк кожаный|Cord|Шнур', 'rope'),
    RX('Oil, Lantern|Масло для фонаря', 'bottle'),
    RX('Web Gear|Разгрузочная система', 'vest-tactical'),
    RX('Personal Basics|Личный базовый набор|Group Basics|Базовый набор группы', 'backpack'),
    RX('Cutting Torch|Газовый резак|Portable Tool Kit|Переносной набор инструментов', 'toolkit'),
    RX('Crash Kit|Реанимационный набор', 'medkit'),
    RX('Face Mask|Маска для лица', 'head-mask'),
    RX('Starting Wealth|Начальное богатство', 'coin-purse'),
    RX('Грубый кожаный жилет', 'body-jerkin'),
    RX('Кирбули-жилет|Комплект из дубленой кожи', 'body-leather-cuirass'),
    RX('Комплект из полированной чешуи', 'body-scale'),
    R('shoulder quiver|наплечный колчан', 'quiver-shoulder'),
    R('nunchaku|нунчак', 'nunchaku'),
    R('kusari|кусари', 'kusari'),
    R('scythe|' + NB + 'коса([^а-яё]|$)', 'scythe'),
    R(NB + 'sai([^a-z]|$)|' + NB + 'сай([^а-яё]|$)', 'sai'),
    R('wooden stake|деревянный кол', 'stake'),
    R('crowbar|' + NB + 'лом([^а-яё]|$)', 'crowbar'),
    R('chainsaw|бензопил', 'chainsaw'),
    R('baton|nightstick|blackjack|дубинка|электропогонялк|cattle prod', 'baton'),
    R('combat fan|war fan|веер', 'war-fan'),
    R(NB + 'cane([^a-z]|$)|трость', 'cane'),
    R('bolas?([^a-z]|$)|бола', 'bolas'),
    R('lasso|lariat|лассо|аркан', 'lasso'),
    R('shuriken|сюрикен', 'shuriken'),
    R(NB + 'dart([^a-z]|$)|plumbata|плюмбат', 'dart'),
    R('shoulder holster|кобура наплечная|наплечная кобура', 'holster-shoulder'),
    R('holster|кобур', 'holster-belt'),
    R('lorica|segmentata|лорика|сегментат', 'armor-segmented'),
    R('laminar|ламинарн', 'armor-laminar'),
    R('buff coat|buff leather|колет', 'coat-buff'),
    R('loincloth|набедренн', 'loincloth-fur'),
    R('mail sleeves|кольчужные рукава', 'sleeves-mail'),
    R('sleeves|рукава', 'sleeves-cloth'),
    R('leather skirt|studded skirt|юбка', 'skirt-studded'),
    R('^(?!.*(шлем|helm|забрал|visor)).*(flak|trauma plate|armor plate|противоосколочн|бронепластин)', 'vest-flak'),
    R('nbc suit|hazmat|рхб', 'suit-hazmat'),
    R(
      '^(?!.*(шлем|helm|забрал|visor)).*(combat hardsuit|battlesuit|space armor|боевой (жесткий )?скафандр|космическая броня)',
      'suit-combat'
    ),
    R('^(?!.*(шлем|helm|забрал|visor)).*(vacc suit|space suit|скафандр)', 'suit-space'),
    R('ballistic suit|tactical suit|баллистический костюм|тактический костюм', 'suit-ballistic'),
    R('parachute|парашют', 'parachute'),
    R('scuba|aqualung|акваланг', 'scuba'),
    R('suitcase|attache|чемодан', 'suitcase'),
    R('antibiotic|antitoxin|антибиотик|противояди|таблетк', 'antibiotics'),
    R('skeletal (horse|steed)|скелетный конь', 'mount-skeletal'),
    R('mechanostrider|механостраус|крылобег', 'mount-ostrich'),
    R('saber ?cat|nightsaber|саблезуб', 'mount-sabercat'),
    R('raptor|раптор', 'mount-raptor'),
    R('kodo|кодо|elekk|элекк', 'mount-kodo'),
    R('(^|\\| )(ram|баран)( \\||$)', 'mount-ram'),
    R('(^|\\| )(wolf|волк)( \\||$)', 'mount-wolf'),
    R('(^|\\| )(horse|лошадь|конь)( \\||$)' + '|боевой ездовой|warhorse|боевой конь', 'mount-horse'),
    R('copper (coin|farthing)|медн(ая|ый) (монет|фартинг)', 'coin-copper'),
    R('silver coin|серебряная монета', 'coin-silver'),
    R('gold coin|золотая монета', 'coin-gold'),
    R('powerstone|камень силы', 'powerstone'),
    // АвПП: камень возвращения и обучение верховой езде
    R('камень возвращения|hearthstone', 'rune-stone'),
    R('обучение верховой езде', 'mount-horse'),
    R('thread|' + NB + 'нить', 'thread'),
    R(NB + 'bait|наживк', 'bait-jar'),
    R('handcuff|наручник', 'handcuffs'),
    R('bug (detector|stomper|sweeper)|глушилка', 'bug-detector'),
    R(NB + 'bug([^a-z]|$)|жучок', 'bug'),
    R('disguise|маскировк', 'disguise-kit'),
    R('beacon|радиомаяк', 'beacon'),
    R('television|телевизор', 'tv'),
    R('typewriter|пишущая машинк', 'typewriter'),
    R('binocular|бинокл', 'binoculars'),
    R('night.?vision|ночного видения', 'nvg'),
    R('video ?camera|camcorder|видеокамер', 'videocam'),
    R('camera|фотоаппарат|камера', 'camera'),
    R('satellite phone|спутниковый телефон', 'satphone'),
    R('cell ?phone|mobile phone|сотовый|' + NB + 'телефон', 'phone'),
    R('recorder|диктофон', 'recorder'),
    R('batter(y|ies)|батаре', 'batteries'),
    R(NB + 'gps([^a-z]|$)', 'gps'),
    R('saddlebag|седельн', 'saddlebags'),
    R('war saddle|боевое седло', 'saddle-war'),
    R('saddle|седло', 'saddle'),
    R('bridle|уздечк|удила', 'bridle'),
    R('horseshoe|подков', 'horseshoes'),
    R(NB + 'spurs|шпоры', 'spurs'),
    R('stirrup|стремена', 'stirrups'),
    R('formal (wear|clothes|clothing)|парадная одежда', 'clothes-formal'),
    R('winter cloth|зимняя одежда', 'clothes-winter'),
    R('ordinary cloth|' + NB + 'clothes|' + NB + 'clothing|одежда', 'clothes'),
    R('cosmetic|makeup|косметик', 'cosmetics'),
    R('candle|свеч', 'candle'),
    R('match(es)?([^a-z]|$)|спичк', 'matches'),
    R('gasoline|kerosene|fuel|бензин|керосин|канистр', 'fuel-can'),
    R('life jacket|life vest|спасательный жилет', 'life-jacket'),
    R('bandage|бинт', 'bandages'),
    R(NB + 'saw([^a-z]|$)|' + NB + 'пила', 'saw'),
    R('whetstone|точильн|точило', 'whetstone'),
    // наборы мастеров АвПП и мелкие предметы со своими рисунками
    R('набор травника', 'kit-herbalist'),
    R('алхимическая лаборатория', 'kit-alchemy-lab'),
    R('набор кузнеца', 'kit-blacksmith'),
    R('набор кожевника', 'kit-leatherworker'),
    R('набор портного', 'kit-tailor'),
    R('набор инженера', 'kit-engineer'),
    R('набор ювелира', 'kit-jeweler'),
    R('copper rod|медный жезл', 'rod-copper'),
    R('wristwatch|wrist watch|наручные часы', 'watch-wrist'),
    R('pocket ?watch|карманные часы|' + NB + 'watch' + '(?!man)', 'watch-pocket'),
    R('magnifying|magnifier|' + NB + 'loupe|лупа|монокль', 'magnifier'),
    R(NB + 'mirror|зеркал', 'mirror-hand'),
    R(NB + '(barrel|keg|cask)|бочк|бочонок', 'barrel'),
    R(NB + '(bucket|pail)|ведро|ведр', 'bucket'),
    R('prosthe|peg leg|протез', 'prosthetic-leg'),
    R(NB + 'crutch|костыл', 'crutch'),
    R('bear trap|капкан', 'trap-bear'),
    R(NB + '(snare|trap)|силок|силки|ловушк', 'trap-snare'),
    R(NB + 'scythe|' + NB + 'коса', 'scythe'),
    R('war fan|боевой веер', 'war-fan'),
    R(NB + 'stake(?!s)|осиновый кол', 'stake'),
    R('flintlock pistol|кремнев\\S* пистолет', 'pistol-flint'),
    R(NB + 'musket|мушкет(?!он)', 'musket'),
    R('blunderbuss|мушкетон', 'blunderbuss'),
    R('mining hammer|горный молот', 'hammer-mining'),
    R(NB + 'anvil|наковальн', 'anvil'),
    R(NB + 'needle|игла|иголк', 'sewing-needle'),
    R(NB + 'crucible|тигель', 'crucible'),
    // сырье и ремесло АвПП (листы 4×4 из ChatGPT, mat-*, recipe-*): по названию; общие правила для других систем
    R('медная руда|copper ore', 'mat-ore-1'),
    R('оловянная руда|tin ore', 'mat-ore-2'),
    R('серебряная руда|silver ore', 'mat-ore-3'),
    R('железная руда|iron ore', 'mat-ore-4'),
    R('мифриловая руда|mithril ore', 'mat-ore-5'),
    R('золотая руда|gold ore', 'mat-ore-6'),
    R('ториевая руда|thorium ore', 'mat-ore-7'),
    R('руда истинного серебра|truesilver ore', 'mat-ore-8'),
    RX('Темное железо|Руда черного железа', 'mat-ore-9'),
    R('(слиток|ingot|\\bbar\\b).*(медн|copper)|(медн|copper).*(слиток|ingot)', 'mat-ingot-1'),
    R('(слиток|ingot|\\bbar\\b).*(олов|\\btin\\b)|(олов|\\btin\\b).*(слиток|ingot)', 'mat-ingot-2'),
    R('(слиток|ingot|\\bbar\\b).*(бронз|bronze)|(бронз|bronze).*(слиток|ingot)', 'mat-ingot-3'),
    R('(слиток|ingot|\\bbar\\b).*(желез|\\biron\\b)|(желез|\\biron\\b).*(слиток|ingot)', 'mat-ingot-4'),
    R('(слиток|ingot|\\bbar\\b).*(стал|steel)|(стал|steel).*(слиток|ingot)', 'mat-ingot-5'),
    R('(слиток|ingot|\\bbar\\b).*(мифрил|mithril)|(мифрил|mithril).*(слиток|ingot)', 'mat-ingot-6'),
    R('(слиток|ingot|\\bbar\\b).*(тори|thorium)|(тори|thorium).*(слиток|ingot)', 'mat-ingot-7'),
    R('(слиток|ingot|\\bbar\\b).*(истинн\\S* серебр|truesilver)|(истинн\\S* серебр|truesilver).*(слиток|ingot)', 'mat-ingot-8'),
    R('(слиток|ingot|\\bbar\\b).*(темн\\S* желез|dark ?iron)|(темн\\S* желез|dark ?iron).*(слиток|ingot)', 'mat-ingot-9'),
    R('(слиток|ingot|\\bbar\\b).*(арканит|arcanite)|(арканит|arcanite).*(слиток|ingot)', 'mat-ingot-10'),
    R('(слиток|ingot|\\bbar\\b).*(серебр|silver)|(серебр|silver).*(слиток|ingot)', 'mat-ingot-11'),
    R('(слиток|ingot|\\bbar\\b).*(золот|\\bgold\\b)|(золот|\\bgold\\b).*(слиток|ingot)', 'mat-ingot-12'),
    R('(слиток|ingot|\\bbar\\b).*(латун|brass)|(латун|brass).*(слиток|ingot)', 'mat-ingot-13'),
    R('мироцвет', 'mat-herb-1'),
    R('сребролист', 'mat-herb-2'),
    R('магороза', 'mat-herb-3'),
    R('королевская кровь', 'mat-herb-4'),
    R('златошип', 'mat-herb-5'),
    R('солнечник', 'mat-herb-6'),
    R('чумоцвет', 'mat-herb-7'),
    R('черный лотос', 'mat-herb-8'),
    R('грубая кожа', 'mat-leather-1'),
    R('легкая кожа|тонкая кожа', 'mat-leather-2'),
    R('средняя кожа|жесткая кожа', 'mat-leather-3'),
    R('тяжелая кожа|толстая кожа', 'mat-leather-4'),
    R('плотная кожа', 'mat-leather-5'),
    R('рунная кожа|руническая кожа', 'mat-leather-6'),
    R('сырая шкура|raw hide', 'mat-leather-7'),
    R('шкура волка|wolf pelt', 'mat-leather-8'),
    R('льняная ткань|льняной материал|linen cloth', 'mat-cloth-1'),
    R('шерстяная ткань|' + NB + 'шерсть( |$)|wool cloth', 'mat-cloth-2'),
    R('шелковая ткань|шелковый материал|silk cloth', 'mat-cloth-3'),
    R('магическая ткань', 'mat-cloth-4'),
    R('руническая ткань|рунная ткань|runecloth', 'mat-cloth-5'),
    R('луноткан', 'mat-cloth-6'),
    R('черный бархат|black velvet', 'mat-cloth-7'),
    R('странная пыль|strange dust', 'mat-reagent-1'),
    R('малая магическая сущность|простая магическая субстанция|lesser magic essence', 'mat-reagent-3'),
    R('малый мерцающий осколок|small glimmering shard', 'mat-reagent-5'),
    R('большой сияющий осколок|большой сверкающий осколок|large radiant shard', 'mat-reagent-6'),
    RX('Ruby|Рубин', 'mat-gem-1'),
    RX('Sapphire|Сапфир', 'mat-gem-2'),
    RX('Emerald|Изумруд', 'mat-gem-3'),
    RX('Topaz|Топаз', 'mat-gem-4'),
    RX('Amethyst|Аметист', 'mat-gem-5'),
    RX('Diamond|Алмаз|Бриллиант', 'mat-gem-6'),
    RX('Onyx|Оникс', 'mat-gem-7'),
    RX('Citrine|Цитрин', 'mat-gem-8'),
    RX('Rose Quartz|Розовый кварц', 'mat-gem-9'),
    RX('Moonstone|Лунный камень', 'mat-gem-13'),
    RX('Jade|Нефрит', 'mat-gem-14'),
    RX('Pearl|Жемчуг|Жемчужина', 'mat-gem-15'),
    RX('Amber|Янтарь', 'mat-gem-16'),
    R('Рецепт обычный', 'recipe-plain'),
    R('выкройка|sewing pattern', 'recipe-pattern'),
    R('blueprint|чертеж|чертёж', 'blueprint-roll'),
    R('schematic|схема', 'recipe-schematic'),
    R('(^|[^а-яёa-z])recipe|(^|[^а-яё])рецепт', 'recipe-plain'),
    R('blacksmith|smith.?s hammer|кузнечный молот', 'hammer-smith'),
    R('miner|шахтер', 'pickaxe-miner'),
    R('skinning|снятия шкур', 'knife-skinning'),
    R('fishing|fishhook|рыболов|удочк', 'fishing-rod'),
    R(NB + 'scales?([^a-z]|$)|balance and weights|весы', 'scales'),
    R('knitting|вязальн', 'knitting'),
    R('spinning wheel|прялк', 'spinning-wheel'),
    R('wheelbarrow|тачка', 'wheelbarrow'),
    R('plow|plough|плуг', 'plow'),
    R('tool ?kit|набор инструмент', 'toolkit'),
    R('climbing|альпинист', 'climbing-gear'),
    R('grappl|крюк-кошк', 'grapple'),
    R('iron spike|piton|костыль', 'spike'),
    R('cable|' + NB + 'трос', 'cable'),
    R('copper ore|медная руда', 'ore-copper'),
    R('(silver|gold|mithril|thorium|truesilver) ore|(серебряная|золотая|мифриловая|ториевая) руда|руда истинного серебра', 'ore-silver'),
    R(NB + 'ore([^a-z]|$)|руда|темное железо', 'ore-iron'),
    R('flatbread|лепешк', 'flatbread'),
    R('bread|хлеб', 'bread'),
    R(NB + 'pie([^a-z]|$)|пирог', 'pie'),
    R('apple|яблок', 'apple'),
    R('banana|банан', 'banana'),
    R('jerky|вялен', 'jerky'),
    R(NB + 'ham([^a-z]|$)|окорок', 'ham'),
    R('roast|жарен|блюдо', 'roast'),
    R('cheese|' + NB + 'сыр([^а-яё]|$)', 'cheese'),
    R(NB + 'fish([^a-z]|$)|рыба', 'fish'),
    R(NB + 'wine|' + NB + 'вино', 'wine'),
    R(NB + 'ale([^a-z]|$)|beer|' + NB + 'эль([^а-яё]|$)|пиво', 'ale'),
    R('quiver|колчан', 'quiver'),
    R('ointment|' + NB + 'мазь', 'jar-ointment'),
    R('salve|бальзам', 'tin-salve'),
    R('pastille|lozenge|пастилк', 'pastilles'),
    R('^(?!.*(grenade|гранат|порох)).*(' + NB + 'powder|порошок)', 'pouch-powder'),
    R('lead (vial|flask)|свинцовый флакон|освинцованная колба', 'vial-lead'),
    R('crystal (vial|flask)|хрустальный флакон|хрустальная колба', 'vial-crystal'),
    R('empty (vial|flask|bottle)|пустой флакон|пустая колба|' + NB + 'vial|флакон|пузырек', 'vial-empty'),
    R('mortar|ступк', 'mortar'),
    R('dropper|пипетк|капли', 'dropper'),
    R('мироцвет|сребролист|магороз|королевская кровь|златошип', 'herbs-flowers'),
    R(NB + 'herbs?([^a-z]|$)|трав[аы]', 'herbs'),
    R('arbalest|heavy crossbow|тяжелый арбалет|арбалет с воротом', 'crossbow-heavy'),
    R('harpoon|гарпун', 'harpoon'),
    R(NB + 'net([^a-z]|$)|' + NB + 'сеть', 'net'),
    R(NB + 'whip|кнут|хлыст', 'whip'),
    R('sickle|серп', 'sickle'),
    R('matchlock|handgonne|фитильн|ручниц', 'gun-matchlock'),
    R('flamethrower|огнемет', 'flamethrower'),
    R('rocket|bazooka|' + NB + 'atgm|' + NB + 'law([^a-z]|$)|базук|гранатомет|птур|ракетниц', 'launcher'),
    R('heavy machine gun|' + NB + 'hmg|крупнокалиберный пулемет|станковый пулемет', 'mg-heavy'),
    R('^(?!.*(submachine|пистолет-пулемет)).*(machine gun|' + NB + 'lmg|пулемет)', 'lmg-light'),
    R('gauss|гаусс', 'rifle-gauss'),
    R('blaster rifle|laser rifle|бластерная винтовк|лазерная винтовк', 'rifle-blaster'),
    R('lever-action|lever action|рычажн', 'rifle-lever'),
    R('semi-auto(matic)? rifle|self-loading rifle|automatic rifle|самозарядная винтовк|автоматическая винтовк', 'rifle-semi'),
    R('bolt-action|bolt action|продольно-скольз', 'rifle-bolt'),
    R('double.{0,12}shotgun|двуствол', 'shotgun-double'),
    R('auto shotgun|автоматический дробовик', 'shotgun-auto'),
    R('pump.{0,10}shotgun|помпов', 'shotgun-pump'),
    R(NB + 'tent([^a-z]|$)|палатк', 'tent'),
    R('thermos|термос', 'thermos'),
    R('camp stove|stove|горелк|плитк|примус', 'camp-stove'),
    R(NB + 'mug([^a-z]|$)|' + NB + 'cup([^a-z]|$)|кружк', 'mug'),
    R('folding chair|camp chair|складн(ой|ое) (стул|кресл)', 'camp-chair'),
    R('air mattress|inflatable|pillow|надувн|подушк|матрас', 'air-pillow'),
    R('plastic bag|ziploc|пластиков(ый|ые) (пакет|мешок)|' + NB + 'пакет', 'plastic-bag'),
    R(NB + 'bottle|бутыл', 'bottle'),
    R('blanket|одеял|плед', 'blanket'),
    R('cooler|ice chest|термоконтейнер|сумка-холодильник', 'cooler-box'),
    R('bicycle|велосипед', 'veh-bicycle'),
    R('sport ?bike|спортбайк', 'veh-sportbike'),
    R('motorcycle|мотоцикл', 'veh-motorcycle'),
    R(NB + 'atv([^a-z]|$)|квадроцикл', 'veh-atv'),
    R('jeep|' + NB + 'suv([^a-z]|$)|внедорожник|джип', 'veh-jeep'),
    R(NB + 'truck|грузовик|фургон', 'veh-truck'),
    R('sedan|automobile|' + NB + 'car([^a-z]|$)|автомобил|легков(ой|ая|ушк)', 'veh-car'),
    R('carriage|coach|карет|экипаж|дилижанс', 'veh-carriage'),
    R(NB + 'wagon|повозк', 'veh-wagon'),
    R(NB + 'cart([^a-z]|$)|телег|тележк', 'veh-cart'),
    R('laptop|notebook computer|ноутбук', 'laptop'),
    R('computer|компьютер|терминал', 'computer'),
    R('searchlight|spotlight|прожектор', 'searchlight'),
    R('shoulder bag|satchel|сумка через плечо|наплечная сумк|ягдташ', 'bag-shoulder'),
    R('motorcycle helmet|crash helmet|мотошлем|мотоциклетный шлем', 'helmet-moto'),
    R('riot helmet|шлем с забралом-сетк|противоударный шлем', 'helmet-riot'),
    R('morion|cabasset|морион|кабассет', 'head-morion'),
    R('armet|bascinet|sallet|close helm|армет|бацинет|салад|закрытый шлем', 'head-armet'),
    R('visored helm|шлем с забралом', 'head-visor-1'),
    R('headset radio|radio headset|рация-гарнитур', 'radio-headset'),
    R('silenced pistol|suppressed pistol|бесшумный пистолет', 'gun-pistol-silenced'),
    R('silenced revolver|бесшумный револьвер', 'gun-revolver-silenced'),
    R('radio|' + NB + 'рация|walkie|радиоприемник', 'radio'),
    R('blunderbuss|мушкетон', 'blunderbuss'),
    R('ammo belt|ammunition belt|патронная лента|пулеметная лента', 'ammo-belt'),
    R('crest|гербов(ый|ая) щит', 'shield-crest'),
    R('suit of armor|full plate|полный (латный )?доспех|комплект (доспех|брон)', 'armor-suit'),
    R('medic(al)? (pack|bag|backpack)|медицинск(ий|ая) (рюкзак|сумк|укладк)', 'medic-pack'),
    R('first aid|first-aid|аптечк', 'medkit'),
    R('flashlight|фонарик|тактический фонарь', 'flashlight'),
    R('ballistic gloves|tactical gloves|баллистические перчат|тактические перчат', 'gloves-tactical'),
    R('balaclava|балаклав|подшлемник-маск', 'balaclava'),
    R('headphone|headset|earmuff|hearing protect|наушник|гарнитур', 'headphones'),
    R('canteen|фляг', 'canteen'),
    R('lighter|зажигалк', 'lighter'),
    R(NB + 'flare|фальшфейер|сигнальн(ый|ая) (факел|огонь|шашк)', 'flare'),
    R('gas mask|противогаз', 'gasmask'),
    R('ballistic helmet|frag helmet|kevlar helmet|баллистический шлем|кевларов(ый|ая) (шлем|каск)|' + NB + 'каска', 'helmet-ballistic'),
    R('tactical vest|load-bearing|ballistic vest|flak|бронежилет|разгрузк|тактический жилет', 'vest-tactical'),
    R('laser sight|targeting laser|лазерн(ый|ая) (прицел|целеуказ)|целеуказател', 'laser-sight'),
    R(NB + 'scope([^a-z]|$)|telescopic sight|оптический прицел|' + NB + 'прицел', 'scope'),
    R('grenade|гранат', 'grenade'),
    R('survival knife|combat knife|bayonet|боевой нож|армейский нож|штык', 'knife-combat'),
    R('submachine|' + NB + 'smg([^a-z]|$)|machine pistol|пистолет-пулемет', 'gun-smg'),
    R('sniper|снайперск', 'gun-sniper'),
    R('shotgun|дробовик|ружье', 'gun-shotgun'),
    R('revolver|револьвер', 'gun-revolver'),
    R('assault rifle|assault carbine|battle rifle|автомат([^а-яё]|$)|штурмовая винтовк', 'gun-rifle'),
    R(NB + 'rifle|carbine|винтовк|карабин', 'gun-sniper'),
    R('pistol crossbow|пистолетный арбалет', 'crossbow'),
    R('sling stone|камень для пращи|sling bullet|пуля для пращи|lead pellet', 'pouch'),
    R('blowpipe darts|дротики для духовой', 'dart'),
    R('prodd|шнеппер', 'crossbow'),
    R('auto pistol|' + NB + 'pistol|пистолет', 'gun-pistol'),
    R(NB + 'wand([^a-z]|$)|волшебная палочк|' + NB + 'жезл', 'wand-wood'),
    R('wizard.?s staff|magic staff|mage staff|посох (мага|волшебн|чародея)|магический посох', 'staff-crystal'),
    R('rune|руна|руны|рунн', 'rune-stone'),
    R('talisman|талисман|оберег', 'talisman'),
    R('totem|тотем', 'totem'),
    R('lockpick|отмычк', 'lockpicks'),
    R('first aid|first-aid|medical kit|surgical|аптечк|сумка лекаря|набор лекаря|хирургическ', 'healing-kit'),
    R('telescope|spyglass|подзорн', 'spyglass'),
    R(NB + 'torch([^a-z]|$)|факел', 'torch'),
    R(NB + 'chest([^a-z]|$)|сундук|ларец', 'chest'),
    R(NB + 'rations?([^a-z]|$)|паек|пайк|провизи', 'rations'),
    R('^(?!.*(спальн|sleeping)).*(' + NB + 'sack([^a-z]|$)|мешок)', 'sack'),
    R('pouch|подсумок|поясная сумк', 'pouch'),
    R('spellbook|spell book|grimoire|гримуар|книга заклинан', 'spellbook'),
    R('scroll|свиток', 'scroll'),
    R('potion|elixir|зель|эликсир', 'potion-vial'),
    R('crystal ball|' + NB + 'orb([^a-z]|$)|хрустальный шар|' + NB + 'сфера', 'orb'),
    R('signet|печатк', 'ring-signet'),
    R(NB + 'ring([^a-z]|$)|' + NB + 'кольцо|перстень', 'ring'),
    R('amulet|амулет|медальон', 'amulet'),
    R('pendant|кулон|подвеск', 'pendant'),
    R('bracelet|браслет', 'bracelet'),
    R('brooch|брошь|брошк|фибул', 'brooch'),
    R('backpack|рюкзак|ранец', 'backpack'),
    R('bedroll|sleeping bag|спальн|скатк|одеяло', 'bedroll'),
    R(NB + 'rope|веревк|канат', 'rope'),
    R('lantern|фонарь', 'lantern'),
    R(NB + 'map([^a-z]|$)|' + NB + 'карта', 'map'),
    R('compass|компас', 'compass'),
    R('waterskin|canteen|wineskin|бурдюк|фляг', 'waterskin'),
    R('cooking pot|cookpot|котел|котелок', 'cookpot'),
    R('tinderbox|flint and steel|огниво', 'tinderbox'),
    R('shovel|spade|лопат', 'shovel'),
    R('pickaxe|' + NB + 'pick([^a-z]|$)|кирк', 'pickaxe'),
    R('purse|кошел', 'coin-purse'),
    R('crossbow bolt|арбалетн(ый|ые) болт|' + NB + 'болт', 'bolts'),
    R(NB + 'arrow|' + NB + 'стрел[аы]', 'arrows'),
    R('crossbow|арбалет', 'crossbow'),
    R('longbow|длинный лук', 'bow-long'),
    R('composite bow|recurve|составной лук', 'bow-recurve'),
    R(NB + 'bow([^a-z]|$)|' + NB + 'лук([^а-яё]|$)', 'bow-short'),
    R(NB + 'sling|пращ', 'sling'),
    R('blowpipe|blowgun|духов', 'blowgun'),
    R(NB + 'bolas|болас', 'bolas'),
    R('musket|мушкет', 'musket'),
    R('flintlock|кремнев', 'pistol-flint'),
    R('throwing knife|метательн(ый|ые) нож', 'throwing-knife'),
    R('throwing axe|метательн(ый|ые) топор', 'throwing-axe'),
    R('javelin|дротик|метательное копь', 'javelin'),
    R('stiletto|стилет', 'blade-stiletto'),
    R('dagger|кинжал|main-gauche', 'blade-dagger'),
    R('katana|катан', 'blade-katana'),
    R('rapier|рапир|smallsword|шпаг', 'blade-rapier'),
    R('saber|sabre|сабл|cutlass|абордаж', 'blade-saber'),
    R('scimitar|ятаган|шамшир|скимитар', 'blade-scimitar'),
    R('falchion|фальшион', 'blade-falchion'),
    R('machete|мачете', 'blade-machete'),
    R('cleaver|тесак', 'blade-cleaver'),
    R('greatsword|two-handed sword|двуручный меч|bastard sword|полуторн', 'blade-great'),
    R('shortsword|short sword|короткий меч', 'blade-short'),
    R('broadsword|широкий меч|палаш', 'blade-broad'),
    R('longsword|длинный меч', 'blade-long'),
    R(NB + 'sword|' + NB + 'меч', 'blade-arming'),
    R(NB + 'knife|' + NB + 'нож([^а-яё]|$)', 'blade-knife'),
    R('hatchet|топорик', 'axe-hatchet'),
    R('great axe|greataxe|секир|двуручный топор', 'axe-great'),
    R(NB + 'axe|топор', 'axe-battle'),
    R('morningstar|morning star|моргенштерн', 'flail-morning'),
    R(NB + 'flail|' + NB + 'цеп([^а-яё]|$)|кистен', 'flail-ball'),
    R(NB + 'maul|кувалд', 'hammer-maul'),
    R('warhammer|war hammer|' + NB + 'молот', 'hammer-war'),
    R(NB + 'mace|булав', 'mace-flanged'),
    R(NB + 'club|дубин|палиц|knobbed', 'club-studded'),
    R('quarterstaff|' + NB + 'staff|посох|' + NB + 'шест([^а-яё]|$)', 'staff-quarter'),
    R('halberd|алебард', 'pole-halberd'),
    R('glaive|глеф|naginata|нагинат', 'pole-glaive'),
    R(NB + 'pike|' + NB + 'пик[аиу]([^а-яё]|$)', 'pole-pike'),
    R(NB + 'spear|копь', 'pole-spear'),
    R('buckler|баклер', 'shield-buckler'),
    R('large shield|tower shield|большой щит|ростов', 'shield-tower'),
    R('medium shield|средний щит', 'shield-heater'),
    R('kite shield|каплевид', 'shield-kite'),
    R(NB + 'shield|' + NB + 'щит', 'shield-round'),
    R('gauntlet|латные (рукавиц|перчат)', 'gauntlets-plate'),
    R('mitten|варежк|рукавиц', 'mittens-fur'),
    R('steel bracer|стальные наруч', 'bracers-steel'),
    R('bracer|vambrace|наруч(?!ник|ные час)', 'bracers-leather'),
    R('mail gloves|кольчужные перчат', 'gloves-mail'),
    R('cloth gloves|тканевые перчат', 'gloves-cloth'),
    R('glove|перчат', 'gloves-leather'),
    R('great helm|greathelm|топфхельм|большой шлем', 'head-great'),
    R('barbute|барбют', 'head-barbute'),
    R('mail coif|кольчужный (койф|капюшон)', 'head-mail'),
    R(NB + 'coif|подшлемник', 'head-coif'),
    R(NB + 'hood([^a-z]|$)|капюшон', 'head-hood'),
    R('circlet|диадем|венец|обруч', 'head-circlet'),
    R('leather helm|leather cap|кожаный шлем', 'head-leather'),
    R('pot-helm|pot helm|' + NB + 'helm|шлем', 'head-open'),
    R(NB + 'hat([^a-z]|$)|шляп', 'head-magehat'),
    R('шапк|кепк|бандан', 'head-cap'),
    R('sabaton|sollerets|латные (ботин|сапог)', 'boots-plate'),
    R('sandal|сандал', 'boots-sandals'),
    R(NB + 'shoes|туфл|башмак', 'boots-shoes'),
    R(NB + 'boots|сапог', 'boots-leather'),
    R('greaves|понож', 'legs-greaves'),
    R('mail leggings|кольчужные (штан|чулк)', 'legs-mail'),
    R('leather (leggings|pants)|кожаные штан', 'legs-leather'),
    R('leggings|trousers|штаны|брюки', 'legs-cloth'),
    R(NB + 'kilt|килт', 'legs-kilt'),
    R('pauldron|наплеч', 'shoulders-plate'),
    R('brigandine|бригантин', 'body-brigandine'),
    R('lamellar|ламелляр', 'body-lamellar'),
    R('breastplate|нагрудник', 'body-breastplate'),
    R('corselet|cuirass|кирас|plate armor|латн(ый|ая|ые) (доспех|брон)|' + NB + 'латы', 'body-plate'),
    R('scale armor|чешуйчат', 'body-scale'),
    R('mail (shirt|hauberk|armor)|кольчуг', 'body-mail'),
    R('gambeson|cloth armor|стеган', 'body-gambeson'),
    R('leather (armor|jacket)|кожан(ый|ая) (доспех|брон|куртк)', 'body-jerkin'),
    R('fur (coat|armor)|шуба', 'body-furcoat'),
    R(NB + 'robe|мантия|ряса|балахон', 'body-robe'),
    R('hooded cloak|плащ с капюшон', 'cloak-hooded'),
    R(NB + 'cloak|' + NB + 'плащ([^а-яё]|$)', 'cloak-long'),
    R(NB + 'cape([^a-z]|$)|накидк', 'cloak-short'),
    R(NB + 'shirt|рубах|рубашк|туник', 'body-shirt'),
    R(NB + 'belt|' + NB + 'пояс([^а-яё]|$)|ремень', 'belt-leather'),
  ];
  // какие значки есть на диске (list.json пишет tools/item-icons-import.js): берется первый подходящий из имеющихся
  let ART_HAVE = null;
  if (typeof fetch === 'function')
    fetch('assets/items/list.json')
      .then(r => (r.ok ? r.json() : null))
      .then(j => (ART_HAVE = j && new Set(j)))
      .catch(() => {});
  // не предметы этих видов, хотя слово в названии есть
  const ART_NOT =
    /^(?!(molotov cocktail|коктейль молотова|oil, lantern|масло для фонаря|cutting torch \||газовый резак \||portable tool kit|переносной набор инструментов)).*(molotov|молотов|услуга|service|масло|(^|[^a-z])oil|cutting|резак|баллон|detector|металлоиск|electronic|электрон|глушител|suppressor|silencer|копьеметалк|microphone|микрофон)/i;
  // Расходники по виду и ступени: зелья (цвет жидкости и форма стекла по виду), эликсиры, настойки, мази, порошки, масла, бинты, свитки,
  // походные фляги. Файлы <вид>-<1..4>.webp; ступень — по словам названия (малое 1 … великое 4), без слов у зелья — 2, у прочих — по названию.
  const POTION_KIND = [
    ['cure', /лечение болезн|излечение|cure disease|remove disease|disease cure/i],
    ['antidote', /противояд|antidote|antivenom|antiplague|antitoxin|panacea|нейтрализатор/i],
    ['poison', /poison|venom|(^|[^а-яё])яд([^а-яё]|$)|ядовит|отрав/i],
    ['mana', /\bmana\b|(^|[^а-яё])(мана|маны|ману|маной)([^а-яё]|$)|arcane essence/i],
    ['energy', /энерги|запаса сил|energy|fatigue|stamina|vigor|бодрост/i],
    ['fire', /огнен|огнестойк|fire|flame|пламен/i],
    ['frost', /ледян|frost|\bice\b|\bcold\b|холод|мороз/i],
    ['lightning', /молни|lightning|electric|шторм/i],
    ['holy', /свят|holy|radiant|благослов|bless/i],
    ['dark', /тьм|тен[ьи]|dark|shadow|necrotic|void|мрак/i],
    ['strength', /(^|[^а-яё])сил[аыу]([^а-яё]|$)|strength|giant|bull.s|мощь/i],
    ['speed', /скорост|ловкост|speed|haste|agility|swift|ускорен|проворн/i],
    ['endurance', /выносливост|стойкост|endurance|fortitude|toughness/i],
    ['invisible', /невидим|invisib/i],
    ['nightvision', /ночн\S* зрен|night ?vision|darkvision|cat.s eye|кошачий глаз/i],
    ['health', /леч[еи]б|исцел|здоров|heal|health|vitality|regenerat|восстановлен|cure (light|moderate|serious|critical|wounds)/i],
  ];
  const consumableArt = t => {
    const T4 = /supreme|greatest|\btrue\b|major|epic|великое|великий|превосходн|мощн|совершенн|легендарн/i,
      T3 = /greater|superior|большое|большая|большой|крупное|крупная|крупный|сильн/i,
      T1 = /lesser|minor|\bleast\b|малое|малая|малый|слабое|слабая|слабый|прост|мелк/i;
    const tier = T4.test(t) ? 4 : T3.test(t) ? 3 : T1.test(t) ? 1 : 0,
      h = [...t].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7),
      any = tier || 1 + (h % 4);
    if (
      /gunpowder|порох|lamp|lantern|фонар|ламп|torch|факел|spell|заклинани|oil of vitriol|brewer|пивовар/i.test(t) &&
      !/potion|зель|эликсир/i.test(t)
    )
      return '';
    if (/potion|elixir|draught|philter|brew|зель|эликсир|настой|снадоб|отвар/i.test(t)) {
      const k = POTION_KIND.find(([, r]) => r.test(t));
      if (k) return `potion-${k[0]}-${tier || 2}`;
      if (/настой|tincture|decoction|отвар/i.test(t)) return `tincture-${any}`;
      if (/elixir|эликсир/i.test(t)) return `elixir-${any}`;
      // зелье без узнаваемого действия: один из «нейтральных» видов по названию (чтобы зелья не сливались в один флакон)
      const N = [
        'elixir',
        'tincture',
        'potion-speed',
        'potion-endurance',
        'potion-nightvision',
        'potion-energy',
        'potion-invisible',
        'potion-cure',
      ];
      return `${N[h % N.length]}-${tier || 1 + ((h >>> 5) % 4)}`;
    }
    if (/\bscroll\b|свиток/i.test(t)) return `scroll-rank-${any}`;
    if (/ointment|salve|balm|unguent|мазь|бальзам/i.test(t)) return `ointment-${any}`;
    if (/bandage|first aid|бинт|перевязк/i.test(t)) return `bandage-${any}`;
    if (/canteen|фляг/i.test(t) && !/waterskin|wineskin|бурдюк/i.test(t)) return `flask-travel-${any}`;
    if (/powder|порошок|пыль|\bdust\b/i.test(t) && !/странн\S* пыль|strange dust/i.test(t)) return `powder-${any}`;
    if (/\boil\b|масло/i.test(t)) return `oil-${any}`;
    return '';
  };
  // рисунок по названию считается перебором ~900 регулярных выражений: результат запоминается (одно и то же название в каждой
  // перерисовке списков и компендиума); память сбрасывается, когда список файлов рисунков (ART_HAVE) заменили
  let artMemo = new Map(),
    artMemoFor = null;
  const itemArt0 = t => {
    const c = consumableArt(String(t || ''));
    if (c && ART_HAVE && ART_HAVE.has(c)) return c;
    return ART_HAVE && !ART_NOT.test(t) ? (ITEM_ART.find(([r, n]) => ART_HAVE.has(n) && r.test(t)) || [])[1] : null;
  };
  const itemArt = t => {
    if (!ART_HAVE) return itemArt0(t);
    if (artMemoFor !== ART_HAVE) {
      artMemo = new Map();
      artMemoFor = ART_HAVE;
    }
    const k = String(t);
    let v = artMemo.get(k);
    if (v === undefined) {
      v = itemArt0(t);
      if (artMemo.size > 20000) artMemo.clear();
      artMemo.set(k, v == null ? null : v);
    }
    return v;
  };
  // Вариации: у похожих предметов разный рисунок — по калибру, размеру и ТУ (не случайно).
  // Калибр из названия: «9 мм», «.45», «.357 Магнум» → миллиметры.
  const calMM = t => {
    const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:mm|мм)/i);
    if (m) return parseFloat(m[1].replace(',', '.'));
    const i = t.match(/(?:^|[^\d])\.(\d{2,3})(?!\d)/);
    return i ? parseFloat('0.' + i[1]) * 25.4 : 0;
  };
  const tlOf = x => parseInt(String(x.tech_level ?? x.tl ?? '').replace(/[^\d]/g, ''), 10) || 0;
  const artVary = (pic, x, t) => {
    const has = n => ART_HAVE && ART_HAVE.has(n),
      pick = (...L) => L.find(has) || pic,
      mm = calMM(t),
      tl = tlOf(x),
      w = parseFloat(String(x.weight || '').replace(',', '.')) || 0;
    if (pic === 'gun-pistol') {
      // карманный и малый калибр — компактный; 9 мм — обычный; 10 мм — крупнее; .44–.50 — тяжелый; ТУ9+ — с прицелом
      if (tl >= 9) return pick('gun-pistol-5');
      if (/holdout|pocket|derringer|карманн|дерринджер|компактн/i.test(t) || (mm && mm < 8)) return pick('gun-pistol-1');
      if (mm >= 11) return pick('gun-pistol-4');
      if (mm >= 9.8) return pick('gun-pistol-3');
      if (tl && tl <= 6) return pick('gun-pistol-2');
      return pic;
    }
    if (pic === 'gun-revolver') {
      // короткий ствол — курносый; малый калибр — малый; .357 — средний плюс; .44 и больше — тяжелый
      if (/snub|короткоствол/i.test(t)) return pick('gun-revolver-1');
      if (mm >= 10.9) return pick('gun-revolver-5');
      if (/magnum|магнум/i.test(t)) return pick('gun-revolver-4');
      if (mm && mm < 8.5) return pick('gun-revolver-3');
      if (tl && tl <= 5) return pick('gun-revolver-2');
      return pic;
    }
    if (pic === 'lantern' && (tl >= 6 || /electric|электр|gas|газов|кемпинг/i.test(t))) return pick('camp-lantern');
    if (pic === 'cookpot' && tl >= 6) return pick('camp-pot');
    if (pic === 'backpack' && (tl >= 7 || /frame|станков|туристич/i.test(t))) return pick('backpack-hiking');
    if (pic === 'axe-hatchet' && tl >= 6) return pick('axe-wood');
    if (pic === 'gun-sniper' && !/sniper|снайпер/i.test(t)) {
      // винтовка без уточнения — по ТУ: рычажная, с продольным затвором, самозарядная, дальше гаусс
      if (tl >= 9) return pick('rifle-gauss');
      if (tl === 7) return pick('rifle-semi');
      if (tl === 6) return pick('rifle-bolt');
      if (tl && tl <= 5) return pick('rifle-lever');
      return pic;
    }
    if (pic === 'gun-rifle') return tl >= 9 ? pick('rifle-gauss') : tl === 8 ? pick('rifle-assault') : pic;
    if (pic === 'gun-smg')
      return /machine pistol|автоматический пистолет/i.test(t) || (w && w < 5) ? pick('smg-small') : tl >= 8 ? pick('smg-large') : pic;
    if (pic === 'gun-shotgun') return tl >= 8 ? pick('shotgun-pump') : tl && tl <= 5 ? pick('shotgun-double') : pic;
    if (pic === 'body-jerkin' && /armor|доспех|брон/i.test(t)) return pick('body-leather-cuirass');
    if (pic === 'head-armet') return pick('head-sallet');
    if (pic === 'radio') {
      // крохотная — малая; ранцевая или тяжелая — большая; дальше по ТУ
      if (/tiny|мини|карманн|приемник/i.test(t) || (w && w < 0.3)) return pick('radio-small');
      if (/backpack|ранцев|base|стационар/i.test(t) || w >= 8) return pick('radio-5');
      if (tl >= 9) return pick('radio-3');
      if (tl === 8) return pick('radio-2');
      if (tl && tl <= 6) return pick('radio-1');
      return pic;
    }
    if (pic === 'helmet-ballistic') {
      // ТУ6 — стальная каска; ТУ7 — без обвеса; ТУ8 — с очками; ТУ9+ — со связью; забрало — с очками
      if (/visor|забрал/i.test(t)) return pick('helmet-goggles-2');
      if (tl >= 9) return pick(tl >= 10 ? 'helmet-comm-3' : 'helmet-comm-1');
      if (tl === 8) return pick('helmet-goggles-1');
      if (tl === 7) return pic;
      if (tl && tl <= 6) return pick('helmet-open', 'helmet-ballistic-2');
      return pic;
    }
    if (pic === 'head-open') {
      // бронза и ранние ТУ — с наносником; закрытые и горшки — с забралом; скафандры — шлем со связью
      if (/vacc|space|скафандр|battlesuit/i.test(t)) return pick('helmet-comm-5', 'helmet-comm-2');
      if (/bronze|бронз/i.test(t) || (tl && tl <= 1)) return pick('head-nasal');
      if (/pot|bucket|горшок|ведерн/i.test(t)) return pick('head-visor-2');
      if (/plate|латн|закрыт/i.test(t)) return pick('head-visor-1');
      return pic;
    }
    return pic;
  };
  const ART_MAT = [
    // по самому предмету, а не по материалу из названия
    [/molotov|молотов/i, 'fire'],
    [/bokken|боккен/i, 'wood'],
    [/bronze|бронз/i, 'bronze'],
    [/copper|медн/i, 'copper'],
    [/gold|золот/i, 'gold'],
    [/truesilver|истинного серебра|mithril|мифрил/i, 'mithril'],
    [/silver|серебр/i, 'silver'],
    [/thorium|ториев/i, 'thorium'],
    [/dark iron|темное железо|темного железа|blackened|воронен|черн(ый|ая|ое|ые) /i, 'dark'],
    [/obsidian|обсидиан|stone|каменн/i, 'stone'],
    [/bone|костян|ivory|слонов/i, 'bone'],
    [/wooden|деревянн/i, 'wood'],
    [/crystal|хрустальн|кристалл/i, 'crystal'],
    [/(^|[^a-z])(fire|flame|flaming)([^a-z]|$)|огненн|пламен|огнестойк/i, 'fire'],
    [/(^|[^a-z])(frost|ice|cold)([^a-z]|$)|ледян|морозн|холод/i, 'frost'],
    [/poison|venom|ядовит|отравл/i, 'venom'],
  ];
  const artMat = t => (ART_MAT.find(([r]) => r.test(t)) || [])[1];
  const artImg0 = n => `<img class="g-ic g-art" src="assets/items/${n}.webp" alt="" loading="lazy">`;
  // рисунок с оттенком материала (класс mat-…); оттенок не ставится, если сам рисунок уже из этого материала
  const artImg = (n, t) => {
    const m = t && artMat(t),
      skip =
        m &&
        ((m === 'wood' && /club|staff|wand|bow|chest|cart|wagon|totem/.test(n)) ||
          (m === 'crystal' && /crystal|vial|orb/.test(n)) ||
          (m === 'fire' && /flamethrower|torch|lighter|flare/.test(n)));
    return m && !skip ? artImg0(n).replace('g-ic g-art', 'g-ic g-art mat-' + m) : artImg0(n);
  };
  // Рисунки для английских названий D&D 5.5e и PF2e (правила ITEM_ART писались под названия GURPS): от частного к общему.
  const W = src => '(^|[^a-z])(' + src + ')([^a-z]|$)';
  // имя руны или свойства целиком, с уровнем в скобках («Flaming (Greater)», «Weapon Potency (+1)»)
  const RN = names => '^(' + names + ')( \\(.*\\))?$';
  const ART_EN = [
    // предметы GURPS и АвПП, которым не нашлось рисунка по общим правилам
    R(W('комната|ложа'), 'bedroll'),
    R(W('дирижабль|корабль'), 'map'),
    R(W('специи|пряные травы'), 'herbs'),
    R(W('услуга: чары'), 'rune-stone'),
    R(W('выкройка'), 'scroll'),
    R(W('рассекатель'), 'blade-ornate'),
    R(W('cutting torch gas bottle'), 'fuel-can'),
    R(W('electronic .lockpicks.'), 'lockpicks'),
    R(W('laser microphone|shotgun mike'), 'recorder'),
    R(W('metal detector'), 'bug-detector'),
    R(W('silencer'), 'gun-pistol-silenced'),
    R(W('wax tablet'), 'scroll'),
    // свойства и руны оружия и доспеха
    R(
      RN(
        'weapon potency|armor potency|striking|resilient|fortification|flaming|frost|shock|thundering|corrosive|keen|vorpal|ghost touch|holy|unholy|returning|shifting|wounding|grievous|ready|winged|astral|brilliant|decaying|fearsome|invisibility|shadow|slick|antimagic|energy-resistant|size-changing|extending|animated|quickstrike|vitalizing|spell reservoir|shockwave|bane|disrupting|impactful|glamered|crushing|cunning|merciful|serrating|anchoring|speed|spell-storing|ethereal'
      ),
      'rune-stone'
    ),
    // алхимия
    R(W('mutagen|serum|bravo.s brew|brew|tonic'), 'potion-flask'),
    R(W('elixir|potion|antidote|antiplague|panacea|nectar|draught|philter|cordial|tincture'), 'potion-vial'),
    R(W('holy water|unholy water|perfume'), 'vial-crystal'),
    R(
      W(
        'alchemist.s fire|acid flask|bomb|ampoule|blasting stone|smoke ball|storm flash|crystal shards|thunderstone|tanglefoot|bottled lightning|frost vial|necklace of fireballs|bead of force|acid'
      ),
      'flask-stand'
    ),
    R(
      W(
        'poison|venom|toxin|arsenic|belladonna|hemlock|wolfsbane|black lotus|nettleweed|graveroot|spider root|king.s sleep|lethargy|leadenleg|nethershade|cytillesh|mindfog|tears of death|brimstone fumes|blightburn|murderer.s knot|fearflower|tangle root|whisper of the first lie|poisoner.s kit'
      ),
      'vial-lead'
    ),
    R(W('oil|salve|liniment|ointment|medicines|universal solvent|sovereign glue'), 'jar-ointment'),
    R(W('glue|adhesive|solvent|resin|pigments|dye|soap|chalk|lava|salts'), 'jar-sealed'),
    R(W('dust|powder|incense|ash|ashes|beans'), 'pouch-powder'),
    // ловушки
    R(W('caltrops?|spikes?|savior spike'), 'spike'),
    R(W('hunting trap|snare|net'), 'net'),
    // камни, амулеты и талисманы
    R(
      W(
        'aeon stone|ioun stone|orb|crystal ball|elemental gem|gem of brightness|gem of seeing|pearl|everlight crystal|crystal|luckstone|philosopher.s stone|potency crystal'
      ),
      'orb'
    ),
    R(W('chunk|ingot|lumber|branch|adamantine|dawnsilver|orichalcum|cold iron|duskwood'), 'ore-iron'),
    R(W('silver piece|coin'), 'coin-silver'),
    R(W('gem|opal|jade|emerald|onyx|basilisk eye|fear gem|cabochon'), 'circlet-gem'),
    R(
      W(
        'talisman|charm|token|feather|fang|tooth|claw|trophy|menuki|scarab|pin|beak|paw|bat|figurine|miniature|grasshopper|panther|cat|bauble|bulb|navette|mistletoe|sliver|cube'
      ),
      'talisman'
    ),
    R(W('ring|rings|band'), 'ring'),
    R(
      W(
        'amulet|necklace|periapt|medallion|choker|gorget|collar|pendant|holy symbol|religious symbol|symbol|emblem|reliquary|badge|wayfinder'
      ),
      'amulet'
    ),
    R(W('crown|diadem|circlet|headband|tiara|headwrap'), 'circlet-gem'),
    R(W('mask|veil|blindfold|guise'), 'head-mask'),
    R(W('goggles|lenses|eyepiece|spectacles|eyes of|third eye|periscope|magnifying glass|mirror|spyglass'), 'spyglass'),
    // книги, свитки, жезлы
    R(W('scroll|parchment|paper|letters|slates|writing set|ink pen|map|deck'), 'scroll'),
    R(W('book|tome|manual|journal|text|compendium|formula|grimoire|libram|spellbook'), 'spellbook'),
    R(W('wand|rod|glow rod|taper|candle'), 'wand-wood'),
    R(W('staff|khakkhara'), 'staff-gnarled'),
    R(W('broom|broomstick|pole|ladder|crutch'), 'staff-quarter'),
    // одежда и мелкое снаряжение
    R(W('cloak|mantle|cape|scarf|shawl|wings of flying'), 'cloak-hooded'),
    R(W('robe|vestments|raiment|clothing|clothes|costume|outfit|cincture'), 'clothes'),
    R(W('boots|slippers|shoes'), 'boots-leather'),
    R(W('handwraps'), 'wraps-mage'),
    R(W('gloves|gauntlets'), 'gloves-leather'),
    R(W('bracers|armbands|bands of force|iron bands'), 'bracers-leather'),
    R(W('belt|sash|girdle'), 'belt-leather'),
    R(W('bag|haversack|pouch|pocket|portable hole|basket|sack'), 'sack'),
    R(W('pack|yurt'), 'backpack'),
    R(W('healer.s kit|healer.s tools|herbalism kit|medical'), 'healing-kit'),
    R(W('thieves. tools|thieves. toolkit|skeleton key|sneaky key|filcher.s fork|lock'), 'lockpicks'),
    R(W('climber.s kit|climbing kit|grappling hook|block and tackle'), 'climbing-gear'),
    R(W('cook.s utensils|cookware|pot|cauldron|bowl|censer|brazier|thurible|chalice|urn'), 'cookpot'),
    R(W('alchemist.s lab|alchemist.s supplies|brewer.s supplies'), 'flask-stand'),
    R(W('lamp|lantern|everburning'), 'lantern'),
    R(W('torch'), 'torch'),
    R(W('manacles|shackles'), 'handcuffs'),
    R(W('chain'), 'kusari'),
    R(W('rope|string|twine|silk'), 'rope'),
    R(W('needles|thread|weaver.s tools|sewing'), 'thread'),
    R(W('flask|jug|bottle|vial|decanter'), 'bottle'),
    R(W('waterskin'), 'waterskin'),
    R(W('rations|food'), 'rations'),
    R(W('bedroll|blanket'), 'bedroll'),
    R(W('tent'), 'tent'),
    R(W('tack|saddle|barding'), 'saddle-war'),
    R(W('ram, portable|portable ram|battering ram'), 'hammer-maul'),
    R(W('hourglass|sundial|compass'), 'compass'),
    R(W('whistle|horn|instrument|lute|lyre|flute|drum|bagpipes|dulcimer|shawm|viol|pipes|chime|bell'), 'u-music'),
    // оружие
    R(W('greataxe'), 'axe-great'),
    R(W('battleaxe|battle axe'), 'axe-battle'),
    R(W('handaxe|hatchet|hand adze|adze'), 'axe-hatchet'),
    R(W('greatclub|club|cudgel|equalizer'), 'club-studded'),
    R(W('maul|greatmaul'), 'hammer-maul'),
    R(W('warhammer|war hammer|light hammer|hooked hammer|sky hammer|hammer'), 'hammer-war'),
    R(W('flail|flickmace|morningstar'), 'flail-morning'),
    R(W('mace'), 'mace-flanged'),
    R(W('greatpick|pick|war pick'), 'pickaxe'),
    R(W('glaive|guisarme|ranseur|spetum|horsechopper|bardiche'), 'pole-glaive'),
    R(W('halberd'), 'pole-halberd'),
    R(W('pike|longspear'), 'pole-pike'),
    R(W('lance|trident|spear|fork'), 'pole-spear'),
    R(W('greatsword|bastard sword|zweihander'), 'blade-great'),
    R(
      W(
        'longsword|long sword|elven curve blade|sun blade|luck blade|holy avenger|defender|dragon slayer|giant slayer|nine lives stealer|frost brand|flame tongue|vicious weapon|weapon of warning'
      ),
      'blade-long'
    ),
    R(W('shortsword|short sword|gladius|wakizashi'), 'blade-short'),
    R(W('scimitar|falchion|khopesh|kukri|dogslicer|necksplitter'), 'blade-scimitar'),
    R(W('rapier|main-gauche|spellguard blade'), 'blade-rapier'),
    R(W('katana|nodachi|tengu gale blade'), 'blade-katana'),
    R(W('sickle|kama|scythe'), 'sickle'),
    R(W('claw blade|bladed gauntlet|fighting claws'), 'gauntlets-clawed'),
    R(W('dagger|knife|starknife|blade'), 'blade-dagger'),
    R(W('whip|scourge'), 'whip'),
    R(W('bola|bolas'), 'bolas'),
    R(W('sling'), 'sling'),
    R(W('dart|shuriken'), 'dart'),
    R(W('javelin'), 'javelin'),
    R(W('mambele|throwing axe|dwarven thrower'), 'throwing-axe'),
    R(W('blowgun'), 'blowgun'),
    R(W('longbow|daikyu|greatbow'), 'bow-long'),
    R(W('composite'), 'bow-recurve'),
    R(W('heavy crossbow'), 'crossbow-heavy'),
    R(W('crossbow'), 'crossbow'),
    R(W('shortbow|bow'), 'bow-short'),
    R(W('musket'), 'musket'),
    R(W('pistol'), 'pistol-flint'),
    R(W('arrows?'), 'arrows'),
    R(W('bolts?'), 'bolts'),
    R(W('bullets?|stone bullet|ammunition'), 'pouch'),
    // доспехи и щиты
    R(W('full plate|plate armor|dragonplate|unholy plate|tideplate|plate'), 'body-plate'),
    R(W('half plate|breastplate'), 'body-breastplate'),
    R(W('splint'), 'body-lamellar'),
    R(W('scale'), 'body-scale'),
    R(W('ring mail|chain shirt'), 'body-ringmail'),
    R(W('chain mail|elven chain|mail|hauberk'), 'body-mail'),
    R(W('studded'), 'body-studded'),
    R(W('hide|eelskin'), 'body-hide'),
    R(W('padded'), 'body-gambeson'),
    R(W('leather armor|leather'), 'body-leather-cuirass'),
    R(W('tower shield'), 'shield-tower'),
    R(W('buckler'), 'shield-buckler'),
    R(W('spiked shield'), 'shield-spiked'),
    R(W('shield|bulwark'), 'shield-heater'),
    R(W('armor'), 'body-mail'),
    R(W('weapon|ammunition'), 'blade-short'),
  ];
  // запасной рисунок по виду предмета: группа оружия, вид доспеха, признаки и категории из данных D&D и PF2e
  const ART_KIND = [
    [/\bmutagen\b/, 'potion-flask'],
    [/\b(elixir|potion|healing)\b/, 'potion-vial'],
    [/\bbomb\b/, 'flask-stand'],
    [/\bpoison\b/, 'vial-lead'],
    [/\boil\b/, 'jar-ointment'],
    [/\b(snare|trap)\b/, 'net'],
    [/\btalisman\b/, 'talisman'],
    [/\bscroll\b/, 'scroll'],
    [/\bwand\b/, 'wand-wood'],
    [/\bstaff\b/, 'staff-gnarled'],
    [/\bprecious\b/, 'ore-iron'],
    [/\bsword\b/, 'blade-long'],
    [/\bknife\b/, 'blade-dagger'],
    [/\baxe\b/, 'axe-battle'],
    [/\bclub\b/, 'club-studded'],
    [/\bflail\b/, 'flail-morning'],
    [/\bhammer\b/, 'hammer-war'],
    [/\bpick\b/, 'pickaxe'],
    [/\bpolearm\b/, 'pole-glaive'],
    [/\bspear\b/, 'pole-spear'],
    [/\bcrossbow\b/, 'crossbow'],
    [/\bbow\b/, 'bow-short'],
    [/\bsling\b/, 'sling'],
    [/\bdart\b/, 'dart'],
    [/\bbrawling\b/, 'gloves-studded'],
    [/\bfirearm\b/, 'pistol-flint'],
    [/barding/, 'saddle-war'],
    [/\bheavy(-armor)?\b/, 'body-plate'],
    [/\bmedium(-armor)?\b/, 'body-mail'],
    [/\b(light(-armor)?|unarmored)\b/, 'body-leather-cuirass'],
    [/\bshields?\b/, 'shield-heater'],
    [/\b(ammo|ammunition)\b/, 'arrows'],
    [/\bbackpack\b/, 'backpack'],
    [/musical-instruments/, 'u-music'],
    [/gaming-sets/, 'pouch'],
    [/holy-symbols/, 'amulet'],
    [/arcane-foci/, 'orb'],
    [/druidic-foci/, 'totem'],
    [/equipment-packs/, 'backpack'],
    [/artisans-tools|other-tools|\btools\b|\bkit\b/, 'toolkit'],
    [/\binvested\b/, 'amulet'],
    [/\bweapons?\b/, 'blade-short'],
    [/\barmor\b/, 'body-leather-cuirass'],
    [/wondrous items/, 'talisman'],
    [/\brings?\b/, 'ring'],
    [/\bconsumable\b/, 'potion-vial'],
    [/\bmagical\b/, 'talisman'],
    [/adventuring-gear|\bequipment\b/, 'pouch'],
  ];
  // рисунок предмета для любой системы (D&D, PF2e, FoM2): по названию и русскому имени, затем по виду предмета
  const artPick = (x, extra = '') => {
    const t = [x.name || '', x.ru || '', extra].join(' | '),
      en = String(x.name || '').toLowerCase(),
      has = n => n.startsWith('u-') || (ART_HAVE && ART_HAVE.has(n)),
      a = itemArt(t) || (ART_EN.find(([r, n]) => has(n) && r.test(en)) || [])[1];
    if (a) return [a, t];
    const k = [x.type, x.cat, x.group, x.category, ...(x.traits || []), ...(x.cats || [])].filter(Boolean).join(' ').toLowerCase();
    return [(ART_KIND.find(([r, n]) => has(n) && r.test(k)) || [])[1] || '', t];
  };
  // '<img …>' цветного рисунка, маска-значок (u-music) или '' — если ничего не подошло
  const artOf = (x, extra = '') => {
    if (!x) return '';
    const [pic, t] = artPick(x, extra);
    if (!pic) return '';
    if (pic.startsWith('u-')) return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${pic}"/></svg>`;
    return artImg(artVary(pic, x, t), t);
  };
  const eqIcon = (S, x) => {
    if (!x) return '';
    const I = (S.lib || {}).icons || {},
      // метка UsesAmmoType у оружия (арбалет, лук) — не признак боеприпаса
      t = [...(x.tags || []).filter(g => !/^UsesAmmoType:/.test(g)), x.name || '', x.ru || '', x.grp || ''].join(' '),
      nm = [x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | '),
      pic = itemArt([x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | ')),
      own = (EQI.find(([r]) => r.test(t)) || [])[1],
      W = x.weapons || [];
    if (own === 'u-magazine' && ART_HAVE && ART_HAVE.has('mag-pistol'))
      return artImg(
        /rifle|винтов|автомат|carbine|карабин/i.test(t) ? 'mag-rifle' : 'mag-pistol',
        [x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | ')
      );
    // коробка патронов — только у патронов огнестрела: по названию или калибру в метке AmmoType, а не у стрел и болтов
    if (
      own === 'u-ammo' &&
      !/sling|пращ|prodd|шнеппер/i.test(nm) &&
      (/патрон|cartridge|rounds?([^a-z]|$)|(^|[^а-яё])пул[яи]/i.test(nm) || (x.tags || []).some(g => /^AmmoType:.*\d/.test(g))) &&
      ART_HAVE &&
      ART_HAVE.has('ammo-box')
    )
      return artImg('ammo-box', [x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | '));
    if (
      pic &&
      own !== 'u-magazine' &&
      (own !== 'u-container' || /^(quiver|holster)/.test(pic)) &&
      (own !== 'u-ammo' || /arrows|bolts|dart|pouch/.test(pic) || W.length)
    )
      return artImg(
        artVary(pic, x, [x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | ')),
        [x.name || '', x.ru || '', X.ruName(S, 'e', x) || ''].join(' | ')
      );
    if (!pic) {
      const en = String(x.name || '').toLowerCase(),
        a = (ART_EN.find(([r, n]) => (n.startsWith('u-') || (ART_HAVE && ART_HAVE.has(n))) && r.test(en)) || [])[1];
      if (a && a.startsWith('u-')) return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${a}"/></svg>`;
      if (a) return artImg(a, [x.name || '', x.ru || ''].join(' | '));
    }
    if (W.length && !/u-magazine|u-ammo|shield/.test(own || '')) {
      for (const w of W)
        for (const d of (w.defaults || []).filter(q => q.type === 'skill' && !q.modifier)) {
          const v = I['s|' + d.name];
          if (v) return icFile(S, v);
        }
      return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${W.some(w => w.range || w.ranged) ? 'u-attack-ranged' : 'u-weapon'}"/></svg>`;
    }
    return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${own || 'u-equipment'}"/></svg>`;
  };
  return { iconOf, R, W, artOf };
}
export { makeArt };
