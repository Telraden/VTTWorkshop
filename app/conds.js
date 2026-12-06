import { G$, reg, bus } from './reg.js';
import { cvFont, HTM, $, esc, icon, smartHit } from './util.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Conds: () => Conds });
// Состояния и метки: списки по системам, окно выбора с поиском, значки на токенах, счетчик раундов,
// автоматика бросков (D&D 5.5e по SRD 5.2, GURPS — позы, шок, оглушение). Хранятся: у персонажа c.conds, у статиста t.conds.
// VTT Workshop © Sardor Isakhodjaev
const Conds = (() => {
  // id, название, значок (1–2 буквы), цвет, макс. значение (0 — без числа), описание, автоматика
  const DND = [
    [
      'blinded',
      'Ослеплен',
      'Сл',
      '#9fb3bf',
      0,
      'Не видит, проваливает проверки, требующие зрения. Атаки по нему с преимуществом, его атаки с помехой.',
      { atk: -1 },
    ],
    [
      'charmed',
      'Очарован',
      'Оч',
      '#7a9bff',
      0,
      'Не может атаковать очаровавшего; тот получает преимущество на социальные проверки против него.',
      {},
    ],
    ['deafened', 'Оглох', 'Гл', '#9fb3bf', 0, 'Не слышит, проваливает проверки, требующие слуха.', {}],
    [
      'exhaustion',
      'Истощение',
      'Ис',
      '#8fb8ff',
      6,
      'Уровни 1–6 (на 6 смерть). Каждый тест d20 уменьшается на 2 × уровень, скорость — на 5 фт × уровень. Долгий отдых снимает 1 уровень.',
      { d20: -2, speed: -5 },
    ],
    [
      'frightened',
      'Испуган',
      'Ип',
      '#8fb8ff',
      0,
      'Помеха на проверки характеристик и атаки, пока источник страха в поле зрения; не может добровольно приближаться к нему.',
      { atk: -1, chk: -1 },
    ],
    ['grappled', 'Схвачен', 'Сх', '#7c8cff', 0, 'Скорость 0. Помеха на атаки по всем, кроме схватившего.', { speed0: 1 }],
    [
      'incapacitated',
      'Недееспособен',
      'Нд',
      '#ef4a5f',
      0,
      'Не может совершать действия, бонусные действия и реакции; концентрация прерывается; не может говорить; помеха на инициативу.',
      { init: -1 },
    ],
    [
      'invisible',
      'Невидим',
      'Нв',
      '#7ad1ff',
      0,
      'Преимущество на инициативу. Атаки по нему с помехой, его атаки с преимуществом (если его не видят).',
      { atk: 1, init: 1 },
    ],
    [
      'paralyzed',
      'Парализован',
      'Пр',
      '#ef4a5f',
      0,
      'Недееспособен, скорость 0, автоматически проваливает спасброски Силы и Ловкости. Атаки по нему с преимуществом, попадание вплотную — критическое.',
      { speed0: 1, fail: ['str', 'dex'], init: -1 },
    ],
    [
      'petrified',
      'Окаменел',
      'Ок',
      '#9fb3bf',
      0,
      'Превращен в камень: недееспособен, скорость 0, проваливает спасброски Силы и Ловкости, сопротивление всему урону.',
      { speed0: 1, fail: ['str', 'dex'], init: -1 },
    ],
    ['poisoned', 'Отравлен', 'Отр', '#4cc98a', 0, 'Помеха на атаки и проверки характеристик.', { atk: -1, chk: -1 }],
    [
      'prone',
      'Лежит',
      'Лж',
      '#c9a0ff',
      0,
      'Ползает или тратит половину скорости, чтобы встать. Его атаки с помехой. Атаки по нему вплотную с преимуществом, издалека — с помехой.',
      { atk: -1 },
    ],
    [
      'restrained',
      'Опутан',
      'Оп',
      '#7c8cff',
      0,
      'Скорость 0. Его атаки с помехой, атаки по нему с преимуществом, помеха на спасброски Ловкости.',
      { speed0: 1, atk: -1, sdis: ['dex'] },
    ],
    [
      'stunned',
      'Ошеломлен',
      'Ош',
      '#ef4a5f',
      0,
      'Недееспособен, проваливает спасброски Силы и Ловкости, атаки по нему с преимуществом.',
      { fail: ['str', 'dex'], init: -1 },
    ],
    [
      'unconscious',
      'Без сознания',
      'БС',
      '#ef4a5f',
      0,
      'Недееспособен и лежит, роняет вещи, скорость 0, проваливает спасброски Силы и Ловкости. Атаки по нему с преимуществом, вплотную — критические.',
      { speed0: 1, fail: ['str', 'dex'], init: -1 },
    ],
    ['concentration', 'Концентрация', 'К', '#34d6c8', 0, 'Поддерживает заклинание. При уроне — спасбросок Телосложения.', {}],
  ];
  const GURPS = [
    [
      'shock',
      'Шок',
      'Шк',
      '#8fb8ff',
      4,
      'На следующий ход −1 за каждую потерянную ЕЖ (до −4) к ЛВ, ИН и навыкам на их основе.',
      { dxiq: -1 },
    ],
    [
      'stun',
      'Оглушен',
      'Ог',
      '#ef4a5f',
      0,
      'Только «Ничего не делать», активные защиты −4. В конце хода бросок ЗД, чтобы прийти в себя.',
      { def: -4 },
    ],
    ['mstun', 'Ошеломлен (разум)', 'ОР', '#c9a0ff', 0, 'Как оглушение, но прийти в себя — бросок ИН.', { def: -4 }],
    ['prone', 'Лежа', 'Лж', '#c9a0ff', 0, 'Атака в ближнем бою −4, активные защиты −3; стрелкам по нему −2.', { atk: -4, def: -3 }],
    ['kneel', 'На коленях', 'Кл', '#c9a0ff', 0, 'Атака в ближнем бою −2, активные защиты −2; стрелкам по нему −2.', { atk: -2, def: -2 }],
    ['crouch', 'Пригнувшись', 'Пг', '#c9a0ff', 0, 'Атака в ближнем бою −2; стрелкам по нему −2.', { atk: -2 }],
    ['grappled', 'Схвачен', 'Сх', '#7c8cff', 0, 'ЛВ −4, пока держат.', { dx: -4 }],
    ['reeling', 'Шатается (ЕЖ < 1/3)', 'ЕЖ', '#ef4a5f', 0, 'Ход и уклонение вдвое меньше.', {}],
    // общий штраф или бонус ко всем броскам (как Bad Thing в GURPS Game Aid); значение — сколько
    ['badthing', 'Плохо (−N ко всем броскам)', '−', '#ef4a5f', 10, 'Штраф ко всем броскам на значение состояния.', { all: -1 }],
    ['goodthing', 'Хорошо (+N ко всем броскам)', '+', '#4cc98a', 10, 'Бонус ко всем броскам на значение состояния.', { all: 1 }],
    [
      'berserk',
      'Неистовство (ярость)',
      'Яр',
      '#e8411c',
      0,
      'Тотальная атака каждый ход, пока враг в досягаемости. Шок и оглушение не действуют, раны не снижают ход; броски сознания и жизни — ЗД +4; падает только на −5×ЕЖ (Basic Set, с. 124).',
      {},
    ],
    ['tired', 'Вымотан (ЕУ < 1/3)', 'ЕУ', '#4cc98a', 0, 'Ход, уклонение и СЛ вдвое меньше (кроме ЕЖ и урона).', {}],
    [
      'blind',
      'Слепой',
      'Сл',
      '#9fb3bf',
      0,
      'Внезапно ослеп или в полной темноте (B394, B547): атака −10. Врага ищет броском Слух −2 (игрок сам бросает Слух и при необходимости добавляет бонусы и штрафы вручную: острый слух, шум, помехи), иначе бьет наугад, часть тела выпадает случайно. Уклонение −4; парировать и блокировать можно после броска Слух −2 (тоже −4). Стрельба вслепую: −10, навык не выше 9, без Прицеливания (B389). Двигаться — медленно или с проводником, решает ведущий (B124).',
      { hit: -10, def: -4 },
    ],
    [
      'blindness',
      'Слепота',
      'Сп',
      '#9fb3bf',
      0,
      'Привык к слепоте (черта «Слепота», B124): −6 ко всем боевым навыкам, часть тела выбрать нельзя, за темноту штрафа нет. Врага находит броском Слух −2 (B394); игрок сам бросает Слух и при необходимости добавляет бонусы и штрафы вручную. Уклонение −4; парировать и блокировать — после броска Слух −2. Двигаться — медленно или с проводником, решает ведущий.',
      { hit: -6, def: -4 },
    ],
    ['disarmed', 'Обезоружен', 'Об', '#9fb3bf', 0, 'Оружие выбито или потеряно.', {}],
    [
      'deaf',
      'Оглох',
      'Гл',
      '#9fb3bf',
      0,
      'Ничего не слышит (B129): броски Слуха невозможны, общаться можно письмом и жестами. Слепой без слуха не находит врага (B394).',
      {},
    ],
    [
      'mute',
      'Нем',
      'Нм',
      '#9fb3bf',
      0,
      'Не может говорить (B125). Заклинание с навыком 14 и ниже требует слов — не прочитать; с навыком 15–19 хватит жеста; с 20 и выше ритуала нет (B237).',
      {},
    ],
    [
      'burning',
      'Горит',
      'Гр',
      '#ef4a5f',
      0,
      'Загорелась часть одежды (B434): 1d−4 ожога в секунду, ЛВ −2. Потушить: бросок ЛВ, каждая попытка — маневр «Подготовка». Урон в начале хода идет по ЕЖ, без СП одежды; броня защищает как обычно.',
      { dx: -2, dmg: '1d6-4', dtype: 'ожог' },
    ],
    [
      'burning2',
      'Горит вся одежда',
      'Г2',
      '#ef4a5f',
      0,
      'Загорелась вся одежда (10 и больше базового ожога за удар, B434): 1d−1 ожога в секунду, ЛВ −3 (кроме броска потушить). Потушить: перекатиться по земле, ЛВ, три «Подготовки» на попытку; прыжок в воду гасит за секунду.',
      { dx: -3, dmg: '1d6-1', dtype: 'ожог' },
    ],
    [
      'bleeding',
      'Кровотечение',
      'Кр',
      '#ef4a5f',
      0,
      'Необязательное правило (B420): в конце каждой минуты бросок ЗД с −1 за каждые 5 потерянных ЕЖ; провал — −1 ЕЖ, критический провал — −3, критический успех останавливает. Три минуты подряд без потерь — останавливается. Остановить: Первая помощь (B424), за минуту жгут или давящая повязка возвращают 1 ЕЖ.',
      {},
    ],
    [
      'poisoned',
      'Отравлен',
      'Яд',
      '#4cc98a',
      0,
      'Действует яд (B437): доставка, задержка, бросок сопротивления и ущерб заданы описанием яда. Урон по ходам можно вписать формулой в окне срока состояния.',
      {},
    ],
    [
      'suffocating',
      'Задыхается',
      'Зд',
      '#7ad1ff',
      0,
      'Нет воздуха (B436): −1 ЕУ в секунду, то есть в начале каждого хода. Утопающий после проваленного Плавания дышит, но глотает воду: бросок Плавания раз в 5 секунд, провал — −1 ЕУ. Задержка дыхания — B351.',
      {},
    ],
    ['flying', 'Летит', 'Лт', '#7ad1ff', 0, 'В воздухе. Скорость и маневры — по способу полета (черта «Полет»).', {}],
    [
      'falling',
      'Падает',
      'Пд',
      '#7ad1ff',
      0,
      'Падение (B430–431): дробящий урон (ЕЖ × скорость)/100 кубиков, на твердой поверхности ЕЖ удваиваются. Команда /fall 10 [мягкая] считает скорость по таблице и наносит урон.',
      {},
    ],
    [
      'pinned',
      'Прижат',
      'Пж',
      '#7c8cff',
      0,
      'Прижат (B370): противник держит торс лежащего, победив в Состязании Силы (+3 за каждый пункт Модификатора размера сверху и +3 тому, у кого больше свободных рук). Беспомощен, пока держат; держащий может освободить одну руку.',
      {},
    ],
    [
      'sneaking',
      'Крадется',
      'Ск',
      '#9fb3bf',
      0,
      'Скрытно (Скрытность, B222): штраф по нагрузке, −5 к бесшумному движению быстрее Хода 1; против собак и других с тонким нюхом −5. Кашель и чихание лишают Скрытности.',
      {},
    ],
    [
      'sprinting',
      'Бежит',
      'Бг',
      '#4cc98a',
      0,
      'Спринт (B354): после первой секунды бега Ход +20%, дроби отбрасываются, но не меньше +1.',
      {},
    ],
    ['sit', 'Сидя', 'Сд', '#c9a0ff', 0, 'Атака в ближнем бою −2, активные защиты −2; стрелкам по нему −2.', { atk: -2, def: -2 }],
    ['crawl', 'Ползком', 'Пз', '#c9a0ff', 0, 'Атака в ближнем бою −4, активные защиты −3; стрелкам по нему −2.', { atk: -4, def: -3 }],
    ['nauseated', 'Тошнота', 'Тш', '#4cc98a', 0, '−2 ко всем атрибутам и навыкам, активные защиты −1.', { all: -2, def: -1 }],
    ['coughing', 'Кашель', 'Кш', '#9fb3bf', 0, 'ЛВ −3, ИН −1; Скрытность недоступна (B428).', { dx: -3, iq: -1 }],
    [
      'retching',
      'Рвота',
      'Рв',
      '#4cc98a',
      0,
      '−5 к ЛВ, ИН и Восприятию, маневр «Сосредоточение» не удается; в конце рвоты −1 ЕУ (B429).',
      { mind: -5 },
    ],
    ['tipsy', 'Навеселе', 'Нв', '#7ad1ff', 0, '−1 к ИН и ЛВ, −2 к самоконтролю.', { mind: -1 }],
    ['drunk', 'Пьян', 'Пн', '#7ad1ff', 0, '−2 к ИН и ЛВ, −4 к самоконтролю.', { mind: -2 }],
    ['euphoria', 'Эйфория', 'Эф', '#c9a0ff', 0, '−3 к ИН, ЛВ и самоконтролю.', { mind: -3 }],
    ['drowsy', 'Сонливость', 'Сн', '#9fb3bf', 0, '−2 к ИН, ЛВ и самоконтролю.', { mind: -2 }],
    [
      'pain',
      'Боль',
      'Бл',
      '#ef4a5f',
      6,
      'Штраф к ИН, ЛВ и самоконтролю по силе боли: легкая −1, умеренная −2 или −3, сильная −4 или −5, ужасная −6.',
      { mind: -1 },
    ],
    ['unconscious', 'Без сознания', 'БС', '#ef4a5f', 0, 'Выбыл из боя.', {}],
  ];
  // PF2e: fx.pen — [тип, метки, на единицу значения или число]; метки: all, check, dc, ac, save, fortitude, reflex, will, perception,
  // skill, attack, melee, ranged, spell, str…cha
  const PF = [
    [
      'frightened',
      'Напуган',
      'Нп',
      '#8fb8ff',
      4,
      'Статусный штраф −N ко всем проверкам и КС. В конце хода значение уменьшается на 1.',
      { pen: [['status', ['all'], -1]], dec: 1 },
    ],
    [
      'sickened',
      'Тошнота',
      'Тш',
      '#4cc98a',
      4,
      'Статусный штраф −N ко всем проверкам и КС; нельзя добровольно что-то проглотить. Действие «рвотный позыв» — спасбросок Стойкости.',
      { pen: [['status', ['all'], -1]] },
    ],
    [
      'clumsy',
      'Неуклюж',
      'Нк',
      '#7ad1ff',
      4,
      'Статусный штраф −N к проверкам и КС на Ловкости: КД, Реакция, дальние атаки, Акробатика, Скрытность, Воровство.',
      { pen: [['status', ['dex'], -1]] },
    ],
    [
      'enfeebled',
      'Ослаблен',
      'Ос',
      '#ef4a5f',
      4,
      'Статусный штраф −N к проверкам и КС на Силе: ближние атаки и их урон, Атлетика.',
      { pen: [['status', ['str'], -1]] },
    ],
    [
      'drained',
      'Обескровлен',
      'Об',
      '#ef4a5f',
      4,
      'Статусный штраф −N к проверкам на Телосложении (Стойкость); теряет N × уровень ОЗ и столько же максимума.',
      { pen: [['status', ['con'], -1]] },
    ],
    [
      'stupefied',
      'Одурманен',
      'Од',
      '#c9a0ff',
      4,
      'Статусный штраф −N к проверкам и КС на Интеллекте, Мудрости и Харизме: Воля, Восприятие, заклинания. При сотворении — чистая проверка КС 5 + N.',
      { pen: [['status', ['int', 'wis', 'cha'], -1]] },
    ],
    [
      'fatigued',
      'Утомлен',
      'Ут',
      '#9fb3bf',
      0,
      'Статусный штраф −1 к КД и спасброскам; в разведке нельзя выбирать занятия.',
      { pen: [['status', ['ac', 'save'], -1]] },
    ],
    ['off-guard', 'Застигнут врасплох', 'ЗВ', '#8fb8ff', 0, 'Штраф обстоятельств −2 к КД.', { pen: [['circumstance', ['ac'], -2]] }],
    [
      'prone',
      'Лежит',
      'Лж',
      '#c9a0ff',
      0,
      'Застигнут врасплох, штраф обстоятельств −2 к атакам. Встать — действие.',
      {
        pen: [
          ['circumstance', ['ac'], -2],
          ['circumstance', ['attack'], -2],
        ],
      },
    ],
    [
      'grabbed',
      'Схвачен',
      'Сх',
      '#7c8cff',
      0,
      'Застигнут врасплох и обездвижен; действия с манипуляцией требуют чистой проверки КС 5.',
      { pen: [['circumstance', ['ac'], -2]] },
    ],
    [
      'restrained',
      'Опутан',
      'Оп',
      '#7c8cff',
      0,
      'Застигнут врасплох и обездвижен; нельзя атаковать и действовать, кроме попыток вырваться.',
      { pen: [['circumstance', ['ac'], -2]] },
    ],
    ['paralyzed', 'Парализован', 'Пр', '#ef4a5f', 0, 'Застигнут врасплох, не может действовать.', { pen: [['circumstance', ['ac'], -2]] }],
    [
      'unconscious',
      'Без сознания',
      'БС',
      '#ef4a5f',
      0,
      'Статусный штраф −4 к КД, Восприятию и Реакции; ослеплен и застигнут врасплох.',
      {
        pen: [
          ['status', ['ac', 'perception', 'reflex'], -4],
          ['circumstance', ['ac'], -2],
        ],
      },
    ],
    [
      'dying',
      'При смерти',
      'ПС',
      '#ef4a5f',
      4,
      'Без сознания; в начале хода чистая проверка восстановления. При «при смерти 4» (минус «обречен») — смерть.',
      {},
    ],
    [
      'wounded',
      'Ранен',
      'Рн',
      '#ef4a5f',
      3,
      'При новом «при смерти» значение растет на «ранен». Снимается лечением до полных ОЗ или отдыхом.',
      {},
    ],
    ['doomed', 'Обречен', 'Обр', '#9b8cff', 3, 'Смерть наступает при «при смерти» 4 минус N. Ежедневный отдых снижает на 1.', {}],
    ['slowed', 'Замедлен', 'Зм', '#7ad1ff', 3, 'Теряет N действий в начале хода.', {}],
    ['stunned', 'Оглушен', 'Ог', '#8fb8ff', 4, 'Теряет N действий (или на время), не может реагировать.', {}],
    ['quickened', 'Ускорен', 'Ус', '#4cc98a', 0, 'Дополнительное действие в ход (только указанное).', {}],
    [
      'blinded',
      'Ослеплен',
      'Сл',
      '#9fb3bf',
      0,
      'Все поверхности — сложная местность, все существа скрыты от него; проверки, требующие зрения, проваливаются; статусный штраф −4 к Восприятию, если зрение — единственное точное чувство.',
      { pen: [['status', ['perception'], -4]] },
    ],
    ['dazzled', 'Ослеплен светом', 'Св', '#e6edf2', 0, 'Все существа и предметы для него скрыты (чистая проверка КС 5 при атаке).', {}],
    ['deafened', 'Оглох', 'Гл', '#9fb3bf', 0, 'Статусный штраф −2 к Восприятию на инициативу и проверки, где важен звук.', {}],
    [
      'fascinated',
      'Заворожен',
      'Зв',
      '#ff7ab6',
      0,
      'Статусный штраф −2 к Восприятию и навыкам; нельзя использовать действия с признаком «концентрация», не связанные с источником.',
      { pen: [['status', ['perception', 'skill'], -2]] },
    ],
    ['petrified', 'Окаменел', 'Ок', '#9fb3bf', 0, 'Превращен в камень: не действует и ничего не ощущает, становится предметом.', {}],
    [
      'controlled',
      'Под контролем',
      'Кн',
      '#7a9bff',
      0,
      'Воля подчинена: действиями, включая атаки и реакции, распоряжается тот, кто контролирует.',
      {},
    ],
    [
      'fleeing',
      'Бежит прочь',
      'Бг',
      '#8fb8ff',
      0,
      'Вынужден убегать: в свой ход тратит все действия, чтобы уйти от источника состояния.',
      {},
    ],
    [
      'cursebound',
      'Скован проклятием',
      'Ск',
      '#6f8fd8',
      4,
      'Только для существ с проклятием оракула: значение растет, когда оракул черпает силу мистерии.',
      {},
    ],
    [
      'observed',
      'На виду',
      'Вд',
      '#7fd4e6',
      0,
      'Существо видно наблюдателю; если оно прячется, может стать спрятанным или необнаруженным.',
      {},
    ],
    [
      'undetected',
      'Не обнаружен',
      'Но',
      '#5f7f99',
      0,
      'Наблюдатель не видит существо и не знает, какую клетку оно занимает; выбрать его целью нельзя, области действуют.',
      {},
    ],
    ['unnoticed', 'Не замечен', 'Нз', '#4f6f89', 0, 'Наблюдатель не подозревает о присутствии существа; оно при этом и не обнаружено.', {}],
    ['helpful', 'Отношение: готов помочь', 'О+', '#5fd4c0', 0, 'Отношение существа к персонажу (НИП): готов помочь.', {}],
    ['friendly', 'Отношение: дружелюбен', 'Од', '#6fc8d8', 0, 'Отношение существа к персонажу (НИП): дружелюбен.', {}],
    ['indifferent', 'Отношение: безразличен', 'Об', '#9fb3bf', 0, 'Отношение существа к персонажу (НИП): безразличен.', {}],
    ['unfriendly', 'Отношение: недружелюбен', 'Он', '#7f9fd0', 0, 'Отношение существа к персонажу (НИП): недружелюбен.', {}],
    ['hostile', 'Отношение: враждебен', 'Ов', '#5f7fc8', 0, 'Отношение существа к персонажу (НИП): враждебен, стремится навредить.', {}],
    [
      'confused',
      'Сбит с толку',
      'Ст',
      '#ff7ab6',
      0,
      'Застигнут врасплох, действует случайно, атакует ближайших.',
      { pen: [['circumstance', ['ac'], -2]] },
    ],
    ['immobilized', 'Обездвижен', 'Обз', '#7c8cff', 0, 'Не может двигаться действиями перемещения.', {}],
    ['hidden', 'Спрятан', 'Сп', '#7ad1ff', 0, 'Противники знают, где он, но не видят; атака по нему — чистая проверка КС 11.', {}],
    ['concealed', 'Размыт', 'Рз', '#7ad1ff', 0, 'Атака по нему — чистая проверка КС 5.', {}],
    ['invisible', 'Невидим', 'Нв', '#7ad1ff', 0, 'Необнаружим для тех, кто его не видит.', {}],
    ['persistent', 'Продолжительный урон', 'ПУ', '#ef4a5f', 0, 'Урон в конце хода, затем чистая проверка КС 15, чтобы прекратить.', {}],
    ['encumbered', 'Перегружен', 'Пг', '#9fb3bf', 0, 'Неуклюж 1 и скорость −10 фт.', { pen: [['status', ['dex'], -1]] }],
  ];
  const GEN = [
    ['wounded', 'Ранен', 'Р', '#ef4a5f', 0, '', {}],
    ['down', 'Без сознания', 'БС', '#ef4a5f', 0, '', {}],
    ['dead', 'Мертв', '✕', '#c9d4dc', 0, '', {}],
    ['poisoned', 'Отравлен', 'Отр', '#4cc98a', 0, '', {}],
    ['burning', 'Горит', 'Гр', '#8fb8ff', 0, '', {}],
    ['bleeding', 'Кровотечение', 'Кр', '#ef4a5f', 0, '', {}],
    // лечение в начале хода на N (значение состояния); стол лечит сам (turn.js)
    ['regen', 'Регенерация', 'Рг', '#4cc98a', 99, 'В начале своего хода восстанавливает N хитов (значение — сколько).', {}],
    ['fheal', 'Быстрое лечение', 'БЛ', '#4cc98a', 99, 'В начале своего хода восстанавливает N хитов (значение — сколько).', {}],
    ['stunned', 'Оглушен', 'Ог', '#8fb8ff', 0, '', {}],
    ['blinded', 'Ослеплен', 'Сл', '#9fb3bf', 0, '', {}],
    ['prone', 'Лежит', 'Лж', '#c9a0ff', 0, '', {}],
    ['hidden', 'Скрыт', 'Ск', '#7ad1ff', 0, '', {}],
    ['invisible', 'Невидим', 'Нв', '#7ad1ff', 0, '', {}],
    ['concentration', 'Концентрация', 'К', '#34d6c8', 0, '', {}],
    ['blessed', 'Благословлен', 'Бл', '#e6edf2', 0, '', {}],
    ['cursed', 'Проклят', 'Пк', '#9b8cff', 0, '', {}],
    ['m-red', 'Метка: красная', '●', '#ef4a5f', 9, '', {}],
    ['m-blue', 'Метка: синяя', '●', '#4a8fe7', 9, '', {}],
    ['m-green', 'Метка: зеленая', '●', '#4cc98a', 9, '', {}],
    ['m-turq', 'Метка: бирюзовая', '●', '#34d6c8', 9, '', {}],
  ].map(x => x.slice());
  const mk = a => a.map(([id, name, sym, color, max, desc, fx]) => ({ id, name, sym, color, max, desc, fx }));
  const BY = { dnd2024: mk(DND), gurps4: mk(GURPS), pf2e: mk(PF) };
  // список и словарь состояний считаются один раз на систему: def() зовется для каждого значка каждого токена в каждом кадре
  const LC = new Map();
  const cache = eng => {
    let c = LC.get(eng);
    if (!c) {
      const own = BY[eng] || [],
        L = [...own, ...mk(GEN).filter(g => !own.some(x => x.id === g.id))];
      LC.set(eng, (c = { L, by: new Map(L.map(x => [x.id, x])) }));
    }
    return c;
  };
  const list = eng => cache(eng).L;
  const def = (eng, id) => cache(eng).by.get(id) || { id, name: id, sym: '?', color: '#9fb3bf', max: 0, desc: '', fx: {} };
  const get = h => (h && (h.conds = h.conds || [])) || [];
  // приостановленное состояние (off) не действует, но остается со своим сроком и ступенью
  const has = (h, id) => get(h).find(x => x.id === id && !x.off);
  // состояния с уроном каждый ход: формула (c.dmg) и вид урона (c.dtype) вводятся в окне срока; бросает turn.js через ongoing.js
  const ONGOING = new Set(['burning', 'burning2', 'bleeding', 'persistent', 'poisoned', 'suffocating']);
  const ongoing = id => ONGOING.has(id);
  function add(eng, h, id) {
    const d = def(eng, id),
      L = get(h),
      x = L.find(y => y.id === id);
    if (x) {
      if (d.max) x.n = Math.min(d.max, (x.n || 1) + 1);
      return x;
    }
    const n = { id, n: d.max ? 1 : 0, rounds: 0 };
    // у состояния из книги есть своя формула урона в ход (горение: 1d−4 и 1d−1, то есть 1d6−4 и 1d6−1, Basic Set, с. 434)
    if (eng === 'gurps4' && d.fx && d.fx.dmg) ((n.dmg = d.fx.dmg), (n.dtype = d.fx.dtype || ''));
    L.push(n);
    bus.emit('condAdd', { h, id, name: d.name, eng });
    return n;
  }
  function remove(h, id) {
    const had = get(h).some(x => x.id === id);
    h.conds = get(h).filter(x => x.id !== id);
    if (had) bus.emit('condRemove', { h, id });
  }
  // сводка автоматики
  function fx(eng, h) {
    const o = {
      atk: 0,
      chk: 0,
      init: 0,
      d20: 0,
      speed: 0,
      speed0: false,
      fail: new Set(),
      sdis: new Set(),
      def: 0,
      dx: 0,
      dxiq: 0,
      gatk: 0,
      ghit: 0,
      iq: 0,
      mind: 0,
      all: 0,
      // знаки источников преимущества (+1) и помехи (−1) по виду броска: есть оба — они гасят друг друга
      sg: { atk: new Set(), chk: new Set(), init: new Set() },
    };
    let post = 0;
    for (const c of get(h)) {
      if (c.off) continue;
      const f = def(eng, c.id).fx || {},
        n = c.n || 1;
      if (eng === 'dnd2024') {
        if (f.atk) ((o.atk += f.atk), o.sg.atk.add(Math.sign(f.atk)));
        if (f.chk) ((o.chk += f.chk), o.sg.chk.add(Math.sign(f.chk)));
        if (f.init) ((o.init += f.init), o.sg.init.add(Math.sign(f.init)));
        if (f.d20) o.d20 += f.d20 * n;
        if (f.speed) o.speed += f.speed * n;
        if (f.speed0) o.speed0 = true;
        (f.fail || []).forEach(a => o.fail.add(a));
        (f.sdis || []).forEach(a => o.sdis.add(a));
      }
      if (eng === 'gurps4') {
        // позы не складываются между собой (берется худшая), остальные штрафы к защитам суммируются
        if (f.def) {
          if (['prone', 'kneel', 'crouch', 'sit', 'crawl'].includes(c.id)) post = Math.min(post, f.def);
          else o.def += f.def;
        }
        if (f.dx) o.dx += f.dx;
        if (f.dxiq) o.dxiq += f.dxiq * n;
        if (f.atk) o.gatk = Math.min(o.gatk, f.atk);
        if (f.hit) o.ghit += f.hit;
        if (f.iq) o.iq += f.iq;
        if (f.mind) o.mind += f.mind * n;
        if (f.all) o.all += f.all * (c.n || 1);
      }
    }
    o.dxiq = Math.max(-4, o.dxiq);
    o.def += post;
    return o;
  }
  // D&D: преимущество (+1), помеха (−1) или оба (0) и автопровал для броска вида kind
  function dnd(h, kind, abil) {
    const o = fx('dnd2024', h);
    // любое число источников преимущества и помехи вместе — обычный бросок (как в комментарии выше: «или оба (0)»)
    const S0 =
      kind === 'atk'
        ? o.sg.atk
        : kind === 'chk' || kind === 'skill'
          ? o.sg.chk
          : kind === 'init'
            ? new Set([...o.sg.init, ...o.sg.chk])
            : new Set();
    let a = S0.has(1) && S0.has(-1) ? 0 : S0.has(1) ? 1 : S0.has(-1) ? -1 : 0;
    if (kind === 'save' && o.sdis.has(abil)) a = -1;
    const why = get(h)
      .filter(c => {
        const f = def('dnd2024', c.id).fx || {};
        return (
          f.d20 ||
          (kind === 'atk' && f.atk) ||
          ((kind === 'chk' || kind === 'skill') && f.chk) ||
          (kind === 'init' && (f.chk || f.init)) ||
          (kind === 'save' && ((f.sdis || []).includes(abil) || (f.fail || []).includes(abil)))
        );
      })
      .map(c => def('dnd2024', c.id).name + (c.n ? ' ' + c.n : ''));
    return { adv: Math.sign(a), mod: o.d20, fail: kind === 'save' && o.fail.has(abil), why };
  }
  // GURPS: поправка к цели броска
  function gurps(h, kind, attr) {
    const o = fx('gurps4', h);
    let m = 0;
    // защиты: худшая из поз и состояний, плюс отдельные штрафы (тошнота)
    if (kind === 'def') return m + o.def;
    if (kind === 'atk') m += o.gatk;
    if (kind === 'atk' || kind === 'ratk') m += o.ghit;
    if (['dx', 'iq'].includes(attr)) m += o.dxiq + o.mind;
    if (attr === 'per') m += Math.min(0, o.mind <= -5 ? o.mind : 0);
    if (attr === 'dx') m += o.dx;
    if (attr === 'iq') m += o.iq;
    m += o.all;
    return m;
  }
  // GURPS: что именно дает поправку — «Лежа −4, Шок −2» (для строки «Состояния» в окне броска)
  function gurpsWhy(h, kind, attr) {
    return get(h)
      .filter(c => !c.off)
      .map(c => [def('gurps4', c.id).name, gurps({ conds: [c] }, kind, attr)])
      .filter(x => x[1])
      .map(x => `${x[0]} ${x[1] > 0 ? '+' : '−'}${Math.abs(x[1])}`)
      .join(', ');
  }
  // PF2e: типизированные модификаторы от состояний
  function pf2(h) {
    const o = [];
    for (const c of get(h)) {
      const d = def('pf2e', c.id),
        f = d.fx || {};
      (f.pen || []).forEach(([type, sel, v]) =>
        o.push({ label: d.name + (d.max ? ' ' + (c.n || 1) : ''), type, sel, v: d.max ? v * (c.n || 1) : v })
      );
    }
    return o;
  }
  // ---------- рисунки состояний: белые маски assets/cond/<имя>.png, красятся цветом состояния ----------
  // одно и то же состояние в разных системах зовется по-разному — общий рисунок
  const ICO_AS = {
    blind: 'blinded',
    blindness: 'blinded',
    deaf: 'deafened',
    stun: 'stunned',
    down: 'unconscious',
    grabbed: 'grappled',
    fatigued: 'exhaustion',
    nauseated: 'sickened',
    'm-red': 'mark',
    'm-blue': 'mark',
    'm-green': 'mark',
    'm-turq': 'mark',
  };
  let ICO_HAVE = null;
  if (typeof fetch === 'function')
    fetch('assets/cond/list.json')
      .then(r => (r.ok ? r.json() : []))
      .then(j => (ICO_HAVE = new Set(j)))
      .catch(() => {});
  const icoOf = id => {
    const n = ICO_AS[id] || id;
    return ICO_HAVE && ICO_HAVE.has(n) ? n : '';
  };
  // значок состояния для разметки: рисунок-маска или, если рисунка нет, буквы
  const symHtml = d => {
    const n = icoOf(d.id);
    return n ? `<b class="cnd-ic" style="--i:url('assets/cond/${n}.png')" aria-hidden="true"></b>` : `<b>${esc(d.sym)}</b>`;
  };
  // для холста: маска, залитая цветом состояния (готовится один раз на пару «рисунок + цвет»)
  const TINT = {};
  const tinted = (n, color) => {
    const k = n + '|' + color;
    if (TINT[k] !== undefined) return TINT[k];
    TINT[k] = null;
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0, 96, 96);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, 96, 96);
      TINT[k] = c;
      document.dispatchEvent(new CustomEvent('vtt-cond-ico'));
    };
    im.src = `assets/cond/${n}.png`;
    return null;
  };
  // значки состояний поверх чего угодно (лист, быстрый лист, панель стола)
  function chips(eng, h, opt = {}) {
    const L = get(h);
    return HTM`<div class="cnd">${L.map(c => {
      const d = def(eng, c.id);
      return HTM`<span class="cnd-c" style="--cc:${d.color}" title="${esc(d.desc || d.name)}">${symHtml(d)}${esc(d.name)}${
        d.max
          ? HTM`<span class="cnd-n"><button type="button" data-cnd="${c.id}|n|-1">−</button>${c.n || 1}<button type="button" data-cnd="${c.id}|n|1">+</button>\
            </span>`
          : ''
      }\
        ${
          opt.rounds
            ? `<button type="button" class="cnd-r" data-cnd="${c.id}|dur" title="Срок: до начала или конца хода (своего или источника), раунды, минуты, часы, до конца боя">${esc(durText(c) || '∞')}</button><button type="button" class="cnd-off${c.off ? ' on' : ''}" data-cnd="${c.id}|off" title="${c.off ? 'Включить снова' : 'Приостановить: не действует, срок и ступень сохраняются'}">${c.off ? '▶' : '⏸'}</button>`
            : ''
        }\
        <button \
        type="button" class="cnd-x" data-cnd="${c.id}|x" title="Снять">×</button>\
        </span>`;
    }).join('')}\
      <button \
      type="button" class="btn ghost sm" data-cndadd="1">${icon('plus')}Состояние</button>\
      </div>`;
  }
  // обработка кнопок из chips; возвращает true, если клик был наш
  function click(b, eng, h, done) {
    const ds = b.dataset;
    if (ds.cndadd !== undefined) {
      pick(eng, id => {
        add(eng, h, id);
        done();
      });
      return true;
    }
    if (ds.cnd) {
      const [id, k, v] = ds.cnd.split('|'),
        c = get(h).find(x => x.id === id);
      if (!c) return true;
      const d = def(eng, id);
      if (k === 'x') remove(h, id);
      if (k === 'n') {
        c.n = Math.max(0, Math.min(d.max || 99, (c.n || 1) + Number(v)));
        if (!c.n) remove(h, id);
      }
      if (k === 'r') c.rounds = Math.max(0, (c.rounds || 0) + Number(v));
      if (k === 'off') {
        c.off = !c.off;
        if (!c.off) delete c.off;
      }
      if (k === 'dur') {
        durPick(h, c, done);
        return true;
      }
      done();
      return true;
    }
    return false;
  }
  // окно срока состояния: что и сколько; источник — тот, чей сейчас ход
  function durPick(h, c, done) {
    const D = G$.Table && G$.Table._dbg ? G$.Table._dbg() : null,
      sc = D && D.sc,
      now = (sc && Number(sc.wmin)) || 0,
      src = sc && sc.combat && sc.combat.on ? sc.combat.active : '',
      d = c.dur || {},
      cur =
        d.unit === 'combat'
          ? 'combat'
          : d.unit === 'min' || d.unit === 'hour'
            ? d.unit
            : d.unit
              ? `${d.until}-${d.who}`
              : c.rounds
                ? 'rounds'
                : '',
      O = [
        ['', 'Без срока'],
        ['end-self', 'До конца своего хода'],
        ['start-self', 'До начала своего хода'],
        ['end-src', 'До конца хода источника (кто сейчас ходит)'],
        ['start-src', 'До начала хода источника'],
        ['rounds', 'Раундов (уменьшается в начале раунда)'],
        ['min', 'Минут'],
        ['hour', 'Часов'],
        ['combat', 'До конца боя'],
      ];
    const box = G$.Rules.pop(
      `<h2>Срок состояния</h2><label class="f">Когда кончается<select data-durk>${O.map(
        ([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${n}</option>`
      ).join(
        ''
      )}</select></label><label class="f">Сколько<input type="number" min="1" data-durn value="${Number(d.n || c.rounds) || 1}"></label>${
        ongoing(c.id)
          ? `<label class="f" title="Бросается сам в начале хода носителя (PF2 — в конце хода) и проходит как урон; пусто — только напоминание">Урон каждый ход<input data-durd value="${esc(c.dmg || '')}" placeholder="например, 1d6"></label><label class="f">Вид урона<input data-durt value="${esc(c.dtype || '')}" placeholder="огонь, яд…"></label>`
          : ''
      }<div class="row gap"><button type="button" class="btn" data-durok>Готово</button></div>`,
      'pop-w'
    );
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-durok]')) return;
      const k = $('[data-durk]', box).value,
        n = Math.max(1, Number($('[data-durn]', box).value) || 1);
      delete c.dur;
      c.rounds = 0;
      if (ongoing(c.id)) {
        const dd = $('[data-durd]', box),
          dt = $('[data-durt]', box);
        if (dd && dd.value.trim()) c.dmg = dd.value.trim();
        else delete c.dmg;
        if (dt && dt.value.trim()) c.dtype = dt.value.trim();
        else delete c.dtype;
      }
      if (k === 'rounds') c.rounds = n;
      else if (k === 'min' || k === 'hour') c.dur = { n, unit: k, exp: now + n * (k === 'hour' ? 60 : 1), now };
      else if (k === 'combat') c.dur = { n: 1, unit: 'combat' };
      else if (k) {
        const [until, who] = k.split('-');
        c.dur = { n, unit: 'turn', until, who, ...(who === 'src' ? { src } : {}) };
      }
      const m = box.closest('#mdl, .pop, [role="dialog"]');
      if (m) m.remove();
      done();
    });
  }
  function pick(eng, onPick) {
    const st = { q: '' };
    // малое окно у кнопки: названия в два столбца, описание — в подсказке; «Подробнее» показывает описания в списке
    const box = G$.Rules.pop(
      '<h2>Состояние</h2><input class="cnd-q" type="search" placeholder="Поиск: начни печатать, Enter — первое из списка" aria-label="Поиск состояния"><div class="cnd-p cnd-pc"></div><label class="chk pop-more-t"><input type="checkbox" data-cndfull><span>Подробнее: показать описания</span></label>',
      'pop-w'
    );
    const draw = () => {
      const q = st.q.toLowerCase();
      $('.cnd-p', box).innerHTML = list(eng)
        .filter(d => !q || smartHit(d.name, q) || (d.name + ' ' + d.desc).toLowerCase().includes(q))
        .map(
          d =>
            HTM`<button type="button" class="cnd-pi" data-cpk="${d.id}" style="--cc:${d.color}" title="${esc(d.desc || '')}">${symHtml(d)}<span><strong>${esc(d.name)}</strong>${d.desc ? `<small>${esc(d.desc)}</small>` : ''}\
              </span>\
              </button>`
        )
        .join('');
    };
    box.oninput = e => {
      if (e.target.classList.contains('cnd-q')) {
        st.q = e.target.value;
        draw();
      }
    };
    box.onchange = e => {
      if (e.target.matches('[data-cndfull]')) $('.cnd-p', box).classList.toggle('cnd-pc', !e.target.checked);
    };
    box.onkeydown = e => {
      if (e.key !== 'Enter' || !e.target.classList.contains('cnd-q')) return;
      const b = $('[data-cpk]', box);
      if (b) b.click();
    };
    box.onclick = e => {
      const b = e.target.closest('[data-cpk]');
      if (!b) return;
      $('#mdl').remove();
      onPick(b.dataset.cpk);
    };
    draw();
    setTimeout(() => {
      const q = $('.cnd-q', box);
      if (q) q.focus();
    }, 30);
  }
  // новый раунд: уменьшаем счетчики, возвращаем снятые
  function tick(h, eng) {
    const out = [];
    get(h).forEach(c => {
      const f = def(eng, c.id).fx || {};
      if (f.dec && c.n > 0) {
        c.n--;
        if (!c.n) {
          c._end = 1;
          out.push(def(eng, c.id).name);
        }
      }
      if (c.rounds > 0) {
        c.rounds--;
        if (!c.rounds) {
          c._end = 1;
          out.push(def(eng, c.id).name);
        }
      }
    });
    h.conds = get(h).filter(c => !c._end);
    return out;
  }
  // ---------- сроки (как у эффектов Foundry) ----------
  // c.dur = { n, unit: 'turn' | 'round' | 'min' | 'hour' | 'combat', until: 'start' | 'end', who: 'self' | 'src', src, exp }
  // turn и round — по событиям хода: «до начала или конца своего хода» (who: self) или хода источника (who: src);
  // min и hour — по часам сцены (sc.wmin, минуты): exp — когда истекает; combat — до конца боя
  const DUR_NAME = { turn: 'ход.', round: 'р.', min: 'мин', hour: 'ч', combat: 'до конца боя' };
  function durText(c) {
    const d = c.dur;
    if (!d) return c.rounds ? c.rounds + ' р.' : '';
    if (d.unit === 'combat') return 'до конца боя';
    const left =
      d.unit === 'min' || d.unit === 'hour' ? Math.max(0, Math.ceil(((d.exp || 0) - (d.now || 0)) / (d.unit === 'hour' ? 60 : 1))) : d.n;
    return `${left} ${DUR_NAME[d.unit] || ''}${d.unit === 'turn' || d.unit === 'round' ? (d.until === 'end' ? ', до конца' : ', до начала') + (d.who === 'src' ? ' хода источника' : ' хода') : ''}`;
  }
  function setDur(h, id, dur) {
    const c = get(h).find(x => x.id === id);
    if (!c) return null;
    if (!dur || !dur.n) delete c.dur;
    else c.dur = { until: 'end', who: 'self', unit: 'turn', ...dur };
    c.rounds = 0;
    return c;
  }
  // событие хода: kind — 'start' | 'end', tid — чей ход, mine — holder принадлежит токену tid
  function turnEvent(h, kind, tid, mine) {
    const out = [];
    for (const c of [...get(h)]) {
      const d = c.dur;
      if (!d || (d.unit !== 'turn' && d.unit !== 'round') || d.until !== kind) continue;
      if (!((d.who === 'self' && mine) || (d.who === 'src' && d.src === tid))) continue;
      d.n = (Number(d.n) || 1) - 1;
      if (d.n <= 0) {
        remove(h, c.id);
        out.push(c.id);
      }
    }
    return out;
  }
  // часы сцены сдвинулись: истекшее по минутам и часам снимается
  function timePass(h, nowMin) {
    const out = [];
    for (const c of [...get(h)]) {
      const d = c.dur;
      if (!d || (d.unit !== 'min' && d.unit !== 'hour')) continue;
      d.now = nowMin;
      if (d.exp != null && nowMin >= d.exp) {
        remove(h, c.id);
        out.push(c.id);
      }
    }
    return out;
  }
  // конец боя: «до конца боя» снимается; остаток ходов и раундов переходит в минуты по часам сцены (раунд — secRound секунд)
  function combatEnd(h, nowMin, secRound) {
    const out = [];
    for (const c of [...get(h)]) {
      const d = c.dur;
      if (!d) continue;
      if (d.unit === 'combat') {
        remove(h, c.id);
        out.push(c.id);
      } else if (d.unit === 'turn' || d.unit === 'round') {
        const min = ((Number(d.n) || 1) * (secRound || 6)) / 60;
        c.dur = { n: Math.max(1, Math.ceil(min)), unit: 'min', exp: nowMin + min, now: nowMin };
      }
    }
    return out;
  }
  // значки на токене
  // vs — масштаб стола: значки состояний держат размер на экране (не растут вместе с картой при приближении)
  function drawOn(ctx, eng, h, cx, top, s, vs = 1) {
    const L0 = get(h);
    if (!L0.length) return;
    // смерть — крупный полупрозрачный череп поверх токена, а не отдельный значок: токен под ним слегка обесцвечен
    const dead = L0.find(c => c.id === 'dead' && !c.off),
      L = L0.filter(c => c !== dead);
    if (dead) {
      const n = icoOf('dead'),
        pic = n && tinted(n, '#eef3f6'),
        k = s * 0.7;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, top + s / 2, s / 2, 0, 7);
      ctx.fillStyle = 'rgba(46,50,54,.42)';
      ctx.fill();
      ctx.globalAlpha = 0.55;
      if (pic) ctx.drawImage(pic, cx - k / 2, top + s / 2 - k / 2, k, k);
      else {
        ctx.fillStyle = '#eef3f6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${k * 0.8}px ${cvFont()}`;
        ctx.fillText('☠', cx, top + s / 2);
      }
      ctx.restore();
    }
    if (!L.length) return;
    // «Крупные значки состояний» (настройки, раздел «Удобства») — в полтора раза больше
    const big = G$.Qol && G$.Qol.get('bigConds') ? 1.5 : 1,
      px = 1 / Math.max(0.05, vs),
      r = Math.min(Math.max(7, s * 0.12), Math.max(7 * px, Math.min(s * 0.2, 11 * px))) * big,
      per = Math.max(1, Math.floor(s / (r * 2.1)));
    L.slice(0, per * 2).forEach((c, i) => {
      const d = def(eng, c.id),
        x = cx + s / 2 - r - (i % per) * r * 2.1,
        y = top + r + Math.floor(i / per) * r * 2.1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = 'rgba(5,10,14,.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = d.color;
      ctx.stroke();
      ctx.fillStyle = d.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icn = icoOf(c.id),
        pic = icn && tinted(icn, d.color);
      if (pic) {
        // рисунок состояния; число уровней — мелко в углу кружка
        const q = r * 1.35;
        ctx.drawImage(pic, x - q / 2, y - q / 2, q, q);
        if (c.n && d.max) {
          ctx.font = `700 ${r * 0.8}px ${cvFont()}`;
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(5,10,14,.9)';
          ctx.strokeText(String(c.n), x + r * 0.7, y + r * 0.65);
          ctx.fillStyle = '#fff';
          ctx.fillText(String(c.n), x + r * 0.7, y + r * 0.65);
        }
      } else {
        ctx.font = `700 ${r * (d.sym.length > 2 ? 0.75 : 0.95)}px ${cvFont()}`;
        ctx.fillText(c.n && d.max ? (d.sym === '●' ? String(c.n) : d.sym + c.n) : d.sym, x, y + 0.5);
      }
    });
  }
  // ключ списка состояний по id системы: сеттинг (например, АвПП поверх GURPS) берет состояния своего движка
  const eng = sysId => (!sysId ? '' : BY[sysId] ? sysId : ((G$.Sys && G$.Sys.now(sysId)) || {}).engine || sysId);
  return {
    list,
    def,
    get,
    has,
    ongoing,
    add,
    remove,
    fx,
    dnd,
    gurps,
    pf2,
    chips,
    click,
    pick,
    tick,
    drawOn,
    gurpsWhy,
    eng,
    symHtml,
    icoOf,
    setDur,
    durText,
    turnEvent,
    timePass,
    combatEnd,
  };
})();

export { Conds };
