// Поправки к библиотеке черт GCS по Basic Set (сверка 29.11.2026): недостающие варианты цены, частота появления, «часть силы»,
// модификаторы с количеством, группы выбора. Исходные файлы GCS не меняются — поправки накладываются при загрузке библиотеки.
// Поля модификатора сверх GCS: grp — группа выбора одного варианта ('' — отдельный флажок, складывается с остальными),
// per — цена за единицу (n — сколько единиц, max — предел), affects: 'levels_only' — процент только к части «за уровень».
// VTT Workshop © Sardor Isakhodjaev.

const M = (name, adj, x = {}) => ({ name, adj: String(adj), note: '', on: false, ...x });
// частота появления (B36): постоянно ×4, 15- ×3, 12- ×2, 9- ×1, 6- ×½; округление вверх — в цене черты
const FREQ = (all = true) =>
  [
    all ? M('Появляется постоянно', 'x4') : null,
    M('Появляется почти всегда (15-)', 'x3'),
    M('Появляется часто (12-)', 'x2'),
    M('Появляется иногда (9-)', 'x1'),
    M('Появляется редко (6-)', 'x0.5'),
  ]
    .filter(Boolean)
    .map(m => ({ ...m, grp: 'Частота появления' }));
const POWER = (n, adj = '-10%') => M(n, adj, { grp: '' });
const SIZE = M('Size (за каждый +1 к SM)', '-10%', { per: true, max: 8 });

// name — точное имя черты в traits.json; set — правка своих модификаторов по имени (и примечанию, если указано);
// add — новые модификаторы; del — убрать модификатор; trait — поля самой черты
const FIX = [
  // B27: People Affected и Recognized — по одному выбору в каждой группе (множители-дроби разбирает multOf)
  // дроби после множителей отбрасываются (B27), а не округляются вверх
  ...['Good Reputation', 'Bad Reputation'].map(name => ({
    name,
    trait: { roundDown: true },
    set: [
      [/^People Affected/, { grp: 'Кто знает' }],
      [/^Recognized/, { grp: 'Как часто узнают' }],
    ],
  })),
  // B24: язык — уровень речи и уровень письма выбираются отдельно (по одному в каждой группе); Native (−6) — скидка за родной язык
  {
    name: 'Language: @Language@',
    set: [
      [/^Spoken$/, { grp: 'Речь' }],
      [/^Written$/, { grp: 'Письмо' }],
      [/^Native$/, { grp: '' }],
    ],
  },
  // B29: Rank вместо Status — 10 за уровень (×2); Courtesy Rank — 1 за уровень (×0,2)
  {
    name: '@Type@ Rank',
    set: [
      [/^Replaces Status$/, { adj: 'x2', grp: 'Вид звания' }],
      [/^Courtesy$/, { adj: 'x0.2', grp: 'Вид звания' }],
    ],
  },
  // B40: Arm DX — 12 за +1 у одной руки (×0,75 от 16); Arm ST — 3, 5 или 8 за +1 (одна рука ×0,6, три ×1,6)
  { name: 'Arm DX', set: [[/^Only one arm/, { adj: 'x0.75' }]] },
  {
    name: 'Arm ST',
    set: [
      [/^Only one arm/, { adj: 'x0.6', grp: 'Число рук' }],
      [/^Three arms/, { adj: 'x1.6', grp: 'Число рук' }],
      [/^Size$/, { ...SIZE }],
    ],
  },
  // B15, B16: Size −10% за каждый +1 к SM, не больше −80%
  ...['Increased Strength', 'Lifting ST', 'Striking ST', 'Extra Hit Points'].map(name => ({ name, set: [[/^Size$/, { ...SIZE }]] })),
  // B65: у Lifting ST нет скидки No Fine Manipulators
  { name: 'Lifting ST', del: [/^No Fine Manipulators$/] },
  // B36–37: Ally — частота появления; неразумный союзник (IQ 0) сверх 150% — по +5 за каждые +50%
  {
    name: 'Ally (@Who@)',
    set: [
      [/^Group of/, { grp: 'Группа' }],
      [/^Harder Summoning/, { grp: 'Сложнее призвать' }],
    ],
    add: [
      M('200% of your starting points (только IQ 0)', '15'),
      M('250% of your starting points (только IQ 0)', '20'),
      M('300% of your starting points (только IQ 0)', '25'),
      ...FREQ(true),
    ],
  },
  // B44: Contact — частота появления, надежность одним выбором; сверхъестественный источник складывается с навыком
  {
    name: 'Contact (@Who@)',
    set: [
      [/reliable$/i, { grp: 'Надежность' }],
      [/^Can obtain information/, { grp: '' }],
    ],
    add: FREQ(true),
  },
  // B72: Patron — частота появления (без «постоянно»)
  { name: 'Patron', add: FREQ(false) },
  // B131: Dependent — частота и важность одним выбором
  { name: 'Dependent (@Who@)', set: [[/^(Acquaintance|Friend|Loved one)$/, { grp: 'Кто он тебе' }]], add: FREQ(false) },
  // B135: Enemy — частота; Злой двойник −10 (−15, −20 сильнее); «неизвестный» −5 складывается с силой врага; намерение одним выбором
  {
    name: 'Enemy (@Who@)',
    set: [
      [/^Evil Twin$/, { adj: '-10', match: n => !n }],
      [/^Evil Twin$/, { adj: '-15', match: n => /or extra/.test(n) }],
      [/^Evil Twin$/, { adj: '-20', match: n => /and extra/.test(n) }],
      [/^Unknown$/, { grp: '' }],
      [/^(Watcher|Rival|Hunter)$/, { grp: 'Намерение' }],
    ],
    add: FREQ(false),
  },
  // B133: Duty — опасность и принуждение складываются с частотой
  {
    name: 'Duty (@Duty@)',
    set: [
      [/^(Extremely Hazardous|Nonhazardous)$/, { grp: 'Опасность' }],
      [/^Involuntary$/, { grp: '' }],
    ],
  },
  // B122: Addiction — цена, действие, привыкание и законность складываются (героин: −40)
  {
    name: 'Addiction (@Substance@)',
    set: [
      [/^(Cheap|Expensive|Very Expensive)$/, { grp: 'Цена в день' }],
      [/^(Highly|Totally) Addictive/, { grp: 'Привыкание' }],
      [/^(Hallucinogenic|Incapacitating)$/, { grp: 'Действие' }],
      [/^(Illegal|Legal)$/, { grp: 'Законность' }],
    ],
  },
  // B130: Dependency — «незаконно» сверх редкости; частота одним выбором
  {
    name: 'Dependency (@Substance@)',
    set: [
      [/^Illegal$/, { grp: '' }],
      [/^Frequency:/, { grp: 'Частота' }],
      [/^Aging$/, { grp: '' }],
    ],
  },
  { name: 'Draining', set: [[/^Illegal$/, { grp: '' }]] },
  // B126: Chronic Pain — промежуток и частота приступов
  {
    name: 'Chronic Pain',
    set: [
      [/hour interval$/, { grp: 'Длительность приступа' }],
      [/^(Quite rarely|Fairly often|Quite often|Almost all the time)$/, { grp: 'Частота' }],
    ],
  },
  // B143: Maintenance — +10 за каждое полное удвоение числа людей сверх 100 (10 000 почитателей — 130); частота одним выбором
  {
    name: 'Maintenance',
    set: [
      [/^People Required: 51-100$/, { name: 'People Required: 51-199' }],
      [/^People Required: 101-200$/, { name: 'People Required: 200-399' }],
      [/^People Required: 201-400$/, { name: 'People Required: 400-799' }],
      [/^People Required: 401-800$/, { name: 'People Required: 800-1599' }],
      [/^People Required: 801-1600$/, { name: 'People Required: 1600-3199' }],
      [/^People Required: 1601-3200$/, { name: 'People Required: 3200-6399' }],
      [/^People Required: 3201-6400$/, { name: 'People Required: 6400-12799' }],
      [/^People Required: 6401-12800$/, { name: 'People Required: 12800-25599' }],
      [/^People Required: 12801-25600$/, { name: 'People Required: 25600-51199' }],
      [/^Frequency:/, { grp: 'Частота' }],
    ],
  },
  // B132: Divine Curse — вдвое дешевле, если снять проклятие нетрудно
  { name: 'Divine Curse', add: [M('Снять проклятие нетрудно', 'x0.5', { grp: '' })] },
  // B35: Affliction — дает преимущество +10% за очко, недостаток или снятие преимущества +1% за очко
  { name: 'Affliction', set: [[/Gives @Advantage@|Gives @Disadvantage@|Negates @Advantage@/, { per: true, max: 100 }]] },
  // B40: Binding — Environmental от −20% до −40%
  {
    name: 'Binding',
    add: [
      M('Environmental (жертва касается земли)', '-20%', { grp: 'Environmental' }),
      M('Environmental (средне)', '-30%', { grp: 'Environmental' }),
      M('Environmental (густая растительность)', '-40%', { grp: 'Environmental' }),
    ],
  },
  // B41, B63, B71: Extended — +20% за каждое чувство или вид зрения сверх первого
  ...['Chameleon', 'Invisibility', 'Obscure (@Sense@)'].map(name => ({ name, set: [[/^Extended$/, { per: true, max: 10 }]] })),
  // часть силы (ESP B42, Телепатия B91, Психокинез B92, Телепортация B97): −10%
  ...['Clairsentience', 'Danger Sense', 'Precognition', 'Psychometry'].map(name => ({ name, add: [POWER('ESP')] })),
  ...['Mind Control', 'Mind Reading', 'Mind Probe', 'Mind Shield', 'Possession', 'Telecommunication'].map(name => ({
    name,
    add: [POWER('Telepathic')],
  })),
  ...['Telekinesis', 'Temperature Control'].map(name => ({ name, add: [POWER('Psychokinetic')] })),
  { name: 'Warp', add: [POWER('Psionic Teleportation')], set: [[/^Reliable$/, { per: true, max: 10 }]] },
  // B43: Compartmentalized Mind — Controls 25 за уровень (×0,5), Dedicated Controls 10 за уровень (×0,2)
  {
    name: 'Compartmentalized Mind',
    set: [
      [/^Controls$/, { adj: 'x0.5', grp: 'Управление' }],
      [/^Dedicated Controls$/, { adj: 'x0.2', grp: 'Управление' }],
    ],
  },
  // B47: DR — Hardened +20% за уровень, Partial −10% за каждый −1 к попаданию
  {
    name: 'Damage Resistance',
    set: [
      [/^Hardened$/, { per: true, max: 6 }],
      [/^Partial/, { per: true, max: 8 }],
    ],
  },
  // B52: Enhanced Move — половина уровня 10 очков; управляемость ±5% за каждый ±1, до 5
  {
    name: 'Enhanced Move (@type@)',
    set: [
      [/^Handling Bonus$/, { per: true, max: 5, grp: 'Управляемость' }],
      [/^Handling Penalty$/, { per: true, max: 5, grp: 'Управляемость' }],
    ],
    add: [M('Половина уровня (×1,5 к Перемещению)', '10', { grp: '' })],
  },
  // B53–54: Long — за каждый +1 к SM; Modified Arm — цена за каждую руку (уровень — число рук)
  ...['Extra Arm', 'Extra Legs', 'Modified Legs'].map(name => ({ name, set: [[/^Long$/, { per: true, max: 10 }]] })),
  { name: 'Modified Arm', trait: { flatLvl: true }, set: [[/./, { grp: '' }]] },
  // B88: Striker — Clumsy −20% за каждый −1 к попаданию; Long за каждый +1 к SM
  ...['Crushing', 'Cutting', 'Impaling', 'Large Piercing', 'Piercing'].map(k => ({
    name: k + ' Striker (@Body Part@)',
    set: [
      [/^Clumsy$/, { per: true, max: 10 }],
      [/^Long/, { per: true, max: 10, grp: 'Long' }],
    ],
  })),
  // B67, B68, B78: Area Effect +50% за уровень (каждый удваивает радиус)
  ...['Mana Damper', 'Mana Enhancer', 'Static (Psi)'].map(name => ({ name, set: [[/^Area Effect$/, { per: true, max: 10 }]] })),
  // B65: дипломатическая почта +5
  { name: 'Legal Immunity', add: [M('Diplomatic pouch (дипломатическая почта)', '5', { grp: '' })] },
  // B66: ограничения Magery режут только 10 очков за уровень, не 5 очков Magery 0
  { name: 'Magery', set: [[/./, { affects: 'levels_only' }]] },
  // B71: Modular Abilities, Physical Only — +50%
  ...['Chip Slots', 'Computer Brain', 'Super-Memorization', 'Cosmic Power'].map(k => ({
    name: `Modular Abilities (${k})`,
    set: [[/^Physical Only$/, { adj: '50%' }]],
  })),
  // B83–84: Alternate Form — 15 очков плюс 90% разницы цены шаблонов (уровень — разница в очках)
  { name: 'Alternate Form (@Form@)', trait: { points_per_level: 0.9 } },
  // B124, B128, B153: надбавки к недостаткам
  { name: 'Bestial', add: [M('Отвратительное поведение (как Odious Personal Habit на 15)', '-5', { grp: '' })] },
  { name: 'Compulsive Carousing', add: [M('Пуританская среда', '-5', { grp: '' })] },
  {
    name: 'Compulsive Behaviour (@Activity@)',
    add: [M('Сильное (−10 всего)', '-5', { grp: 'Сила привычки' }), M('Очень сильное (−15 всего)', '-10', { grp: 'Сила привычки' })],
  },
  { name: 'Secret Identity (@Secret ID@)', add: [M('Status 3 и выше', '-10', { grp: '' })] },
  // B141, B112: Mitigator для хромоты
  ...['Crippled Legs', 'Legless', 'Missing Legs', 'Paraplegic'].map(k => ({
    name: `Lame (${k})`,
    add: [
      M('Mitigator (уязвимый: протез, костыль)', '-60%', { grp: 'Mitigator' }),
      M('Mitigator (лечение каждый день)', '-60%', { grp: 'Mitigator' }),
      M('Mitigator (лечение раз в неделю)', '-65%', { grp: 'Mitigator' }),
      M('Mitigator (лечение раз в месяц)', '-70%', { grp: 'Mitigator' }),
    ],
  })),
  // B139: Increased Consumption — −10 за уровень, без верхней границы (уровень n — пищи и воды в 2^n раз больше)
  { name: 'Increased Consumption', trait: { can_level: true, points_per_level: -10, mods: [] } },
  // B61: альтернативные атаки — 1/5 цены
  ...[
    'Affliction',
    'Binding',
    ...['Burn', 'Corrosion', 'Crush', 'Cut', 'Fatigue', 'Huge Pierce', 'Impaling', 'Large Pierce', 'Piercing', 'Small Pierce', 'Toxic'].map(
      k => `Innate Attack (${k})`
    ),
  ].map(name => ({ name, add: [M('Alternative Attack (вторая и следующие атаки)', 'x0.2', { grp: '' })] })),
];
// лишняя запись: «Crippling» повторяет Overwhelming (B144: Mild, Severe, Overwhelming)
const DROP = new Set(['Neurological Disorder (Crippling)']);

export function bsFix(L) {
  if (!Array.isArray(L)) return L;
  const by = new Map();
  for (const t of L) {
    const k = String(t.name || '').trim();
    (by.get(k) || by.set(k, []).get(k)).push(t);
  }
  // примечания GCS со скриптом (<script>…</script>) — служебный текст, в окне не показывается
  for (const t of L)
    for (const m of t.mods || [])
      if (/<script>/.test(m.note || '')) m.note = m.note.replace(/<script>[\s\S]*?<\/script>/g, 'N').replace(/\s+/g, ' ');
  for (const f of FIX)
    for (const t of by.get(f.name) || []) {
      if (f.trait) Object.assign(t, JSON.parse(JSON.stringify(f.trait)));
      t.mods = t.mods || [];
      for (const re of f.del || []) t.mods = t.mods.filter(m => !re.test(m.name));
      for (const [re, x] of f.set || [])
        t.mods.forEach(m => {
          if (!re.test(m.name)) return;
          const { match, ...rest } = x;
          if (match && !match(m.note || '')) return;
          Object.assign(m, rest);
        });
      const have = new Set(t.mods.map(m => m.name + '|' + (m.note || '')));
      for (const m of f.add || []) if (!have.has(m.name + '|')) t.mods.push({ ...m });
    }
  return L.filter(t => !DROP.has(String(t.name || '').trim()));
}

// у черты персонажа (взятой раньше или перенесенной из файла): поля группы и количества из библиотеки и недостающие варианты
export function bsEnrich(lib, t) {
  const src = (lib || []).find(x => String(x.name || '').trim() === String(t.en || t.name || '').trim());
  if (!src) return t;
  if (src.flatLvl) t.flatLvl = true;
  if (src.roundDown) t.roundDown = true;
  t.mods = t.mods || [];
  for (const m of t.mods) {
    const s = (src.mods || []).find(x => x.name === m.name && (x.note || '') === (m.note || m.notes || ''));
    if (!s) continue;
    for (const k of ['grp', 'per', 'max', 'affects']) if (s[k] !== undefined && m[k] === undefined) m[k] = s[k];
  }
  const have = new Set(t.mods.map(m => m.name + '|' + (m.note || m.notes || '')));
  for (const s of src.mods || []) if (!have.has(s.name + '|' + (s.note || ''))) t.mods.push({ ...s, on: false });
  return t;
}

// Требования заклинаний по GURPS Magic (сверка 08.12.2026: текст заклинания и сводная таблица в конце книги
// совпадают между собой, а GCS расходится). mag — уровень Magery, ren — [было, стало] в имени заклинания-требования.
// Где сама книга расходится (Effigy: Scryguard в тексте и Scryfool в таблице; Plane Shift Other: M3 только в таблице;
// Essential Acid: M3 только в тексте), запись GCS оставлена как есть.
const SPELL_FIX = [
  { name: 'Bless', mag: 2 }, // M129: Magery 2; Magery 3 нужна только для благословения в 3 очка
  { name: 'Curse', mag: 2 }, // M129: как у Bless
  { name: 'Wither Limb', mag: 2 }, // M40
  { name: 'Drain Mana', ren: ['suspend magic', 'suspend mana'] }, // M127
  { name: 'Duplicate', ren: ['create earth', 'create object'] }, // M98
  { name: 'Retrogression', ren: ['mind-reading', 'mind-search'] }, // M47
  // сложность «очень трудное» (VH): звездочка в таблице и заголовок в тексте
  ...[
    ['Alter Terrain', 'M55'],
    ['Blink Other', 'M148'],
    ['Body of Metal', 'M183'],
    ['Body of Stone', 'M54'],
    ['Breathe Radiation', 'M182'],
    ['Breathe Steam', 'M192'],
    ['Essential Acid', 'M192'],
    ['Extinguish Radiation', 'M181'],
    ['Gauntness', 'M43'],
    ['Geyser', 'M190'],
    ['Icy Breath', 'M192'],
    ['Move Terrain', 'M55'],
    ['Partial Petrification', 'M52'],
    ['Spectrum Vision', 'M181'],
    ['Spit Acid', 'M192'],
    ['Weapon Self', 'M119'],
  ].map(([name]) => ({ name, set: { difficulty: 'iq/vh' } })),
  // вторая школа
  { name: 'Atmosphere Dome', col: 'Air' }, // M169
  { name: 'Dream Projection', col: 'Mind Control' }, // M46
  { name: 'Dream Sending', col: 'Mind Control' }, // M45
  { name: 'Far-Hearing', col: 'Knowledge' }, // M173
  { name: 'Freedom', col: 'Protection & Warning' }, // M148
  { name: 'Hinder', col: 'Movement' }, // M36
  { name: 'Protect Animal', col: 'Protection & Warning' }, // M32
  { name: 'Seek Magic', col: 'Meta' }, // M102
  { name: 'Small Vision', col: 'Knowledge' }, // M111
  { name: 'Wraith', col: 'Necromancy', set: { casting_time: 'Varies' } }, // M160
  // сопротивление, время, поддержание, длительность, класс, цена
  { name: 'Bravery', set: { resist: 'Will-1' } }, // M134
  { name: 'Choke', set: { resist: 'HT' } }, // M40
  { name: 'Decapitation', set: { resist: 'HT+2' } }, // M42
  { name: 'Partial Petrification', set: { casting_time: '3 sec' } }, // M52
  { name: 'Youth', set: { casting_time: '1 sec' } }, // M94
  { name: 'Tangle Growth', set: { casting_time: '2 sec' } }, // M162
  ...['Water Jet', 'Mud Jet', 'Snow Jet', 'Steam Jet', 'Fireproof'].map(name => ({ name, set: { maintenance_cost: '-' } })), // M187, M52, M189, M191, M73
  ...[
    'Awaken',
    'Banish',
    'Cook',
    'Cure Disease',
    'Instant Neutralize Poison',
    'Purify Fuel',
    'Remove Contagion',
    'Remove Curse',
    'Stop Spasm',
    'Terror',
    'Body-Reading',
    'Detect Poison',
  ].map(name => ({ name, set: { duration: 'Instant' } })), // таблица заклинаний GURPS Magic
  { name: 'Lockmaster', set: { duration: 'Permanent' } }, // M144: замок открыт, пока его не закроют
  { name: 'Control Air Elemental', set: { spell_class: 'Special' } }, // M28, как три других
  { name: 'Shape Earth', set: { casting_cost: '1 per cubic yard' } }, // M50
  // сколько заклинаний школы нужно (вместе с названным в требованиях)
  { name: 'Burning Touch', cnt: 6 }, // M76
  { name: 'Control Limb', cnt: 5 }, // M40
  { name: 'Corpulence', cnt: 4 }, // M43
  { name: 'Earthquake', cnt: 6 }, // M54
  { name: 'Gauntness', cnt: 4 }, // M43
  { name: 'Lightning Armor', cnt: 6 }, // M198
  { name: 'Pull', cnt: 4 }, // M146
  { name: 'Repel', cnt: 4 }, // M147
  { name: 'Rain of Nuts', cnt: 6 }, // M165
  { name: 'Soul Jar', cnt: 6 }, // M154
  { name: 'Weapon Self', cnt: 6 }, // M119
  // требования целиком
  { name: 'Forest Warning', pre: () => any([sp('sense danger'), col('Plant', 4)]) }, // M162: заклинание, а не преимущество
  { name: 'Neutralize Poison', drop: 'skill_prereq' }, // M92: Cure Disease или Magery 3 и Test Food
  {
    name: 'Restoration', // M93: Major Healing или любые два из Relieve Paralysis и заклинаний Restore
    pre: () => any([sp('major healing'), sp('restore', 2, 'contains'), all([sp('relieve paralysis'), sp('restore', 1, 'contains')])]),
  },
  { name: 'See Plant Health', pre: () => all([]) }, // Plant Spells: базовое заклинание без требований
  // M46: Borrow Language и три языка — устная речь (Gift of Tongues) или письменность (Gift of Letters) на уровне
  // «с акцентом» или лучше; в GCS — только один такой язык
  { name: 'Gift of Tongues', pre: () => all([sp('borrow language'), lang('Spoken', 3)]) },
  { name: 'Gift of Letters', pre: () => all([sp('borrow language'), lang('Written', 3)]) },
];
// счетное требование языков: черты «Language: …» с модификатором Spoken/Written уровня Accented или Native (проверка — gurps-rules.js)
const lang = (mode, n) => ({ type: 'lang_prereq', mode, levels: ['Accented', 'Native'], quantity: { compare: 'at_least', qualifier: n } });
const sp = (q, n = 1, c = 'is') => ({
  type: 'spell_prereq',
  sub_type: 'name',
  has: true,
  qualifier: { compare: c, qualifier: q },
  quantity: { compare: 'at_least', qualifier: n },
});
const col = (q, n) => ({ ...sp(q, n, 'contains'), sub_type: 'college' });
const any = prereqs => ({ type: 'prereq_list', all: false, prereqs });
const all = prereqs => ({ type: 'prereq_list', all: true, prereqs });
const spWalk = (p, f) => {
  if (!p || typeof p !== 'object') return;
  f(p);
  for (const x of p.prereqs || []) spWalk(x, f);
};
// имена заклинаний с поправками — для проверки, что все они есть в библиотеке (spr1)
export const spFixNames = () => [...new Set(SPELL_FIX.map(f => f.name))];
export function spFix(L) {
  if (!Array.isArray(L)) return L;
  for (const f of SPELL_FIX)
    for (const s of L) {
      if (String(s.name || '').trim() !== f.name) continue;
      if (f.set) Object.assign(s, f.set);
      if (f.col && Array.isArray(s.college) && !s.college.includes(f.col)) s.college = [...s.college, f.col];
      if (f.pre) s.prereqs = f.pre();
      if (f.drop && s.prereqs) s.prereqs.prereqs = (s.prereqs.prereqs || []).filter(x => x.type !== f.drop);
      if (f.cnt && s.prereqs)
        spWalk(s.prereqs, p => {
          const q = (p.qualifier || {}).compare,
            n = (p.quantity || {}).qualifier;
          // счетное требование: «N заклинаний школы» или «N заклинаний со словом в названии»
          if (p.type === 'spell_prereq' && p.quantity && (p.sub_type === 'college' || q === 'contains') && n > 0)
            p.quantity.qualifier = f.cnt;
        });
      if (s.prereqs && (f.mag || f.ren))
        spWalk(s.prereqs, p => {
          const q = p.qualifier || {},
            n = (p.name || {}).qualifier;
          if (f.mag && p.type === 'trait_prereq' && /^magery$/i.test(n || '') && p.level) p.level.qualifier = f.mag;
          if (f.ren && p.type === 'spell_prereq' && p.sub_type === 'name' && String(q.qualifier || '').toLowerCase() === f.ren[0])
            q.qualifier = f.ren[1];
        });
    }
  return L;
}
