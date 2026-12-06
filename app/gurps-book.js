import { GURPS4 } from './engine-gurps.js';
// Компендиум GURPS: записи библиотеки (черты, навыки, заклинания, предметы, расы и классы сеттинга) для поиска и карточек
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-attach.py): методы дописываются объекту движка.
// «B279» → «Basic Set, с. 279»
GURPS4.refText = ref =>
  String(ref || '')
    .split(',')
    .map(x => x.trim())
    .filter(Boolean)
    .map(x => {
      const m = x.match(/^([A-Z]+)(\d+)/),
        bk =
          m &&
          {
            B: 'Basic Set',
            MA: 'Martial Arts',
            M: 'Magic',
            P: 'Powers',
            PSI: 'Psionic Powers',
            LT: 'Low-Tech',
            HT: 'High-Tech',
            UT: 'Ultra-Tech',
          }[m[1]];
      return m ? `${bk || m[1]}, с. ${m[2]}` : x;
    })
    .join('; ');

// навык оружия: первое умолчание без штрафа
GURPS4.wSkill = w => {
  const d = (w.defaults || []).find(x => x.type === 'skill' && !x.modifier) || (w.defaults || []).find(x => x.type === 'skill');
  return d ? d.name + (d.specialization ? ' (' + d.specialization + ')' : '') : '';
};

// «iq/a» → «ИН / средняя»
GURPS4.diffText = df => {
  const [a, k] = String(df || '')
    .toLowerCase()
    .split('/');
  return a
    ? `${GURPS4.ANAME[a] || a.toUpperCase()} / ${
        { e: 'легкая', a: 'средняя', h: 'трудная', vh: 'очень трудная', w: 'особая' }[k] || k || ''
      }`
    : '';
};

GURPS4.GLOC = {
  torso: 'торс',
  vitals: 'органы',
  groin: 'пах',
  skull: 'череп',
  face: 'лицо',
  eye: 'глаза',
  neck: 'шея',
  arm: 'руки',
  leg: 'ноги',
  hand: 'кисти',
  foot: 'стопы',
};

// карточка предмета: свойства и таблицы оружия и СП; для вещи с качеством считается по готовой записи (цена, вес, урон, СП — с качеством)
const itemView = (S, t) => ({
  props: [
    ['Категория', (t.tags || []).filter(x => !/AmmoType:|^Money/.test(x)).join(' | ')],
    ['Цена', GURPS4.pf(S, t)],
    ['Вес', t.weight && t.weight !== '0' ? GURPS4.wf(S, null, t.weight) : ''],
    ['Технологический уровень', t.tl || ''],
    ['Бонус защиты щита', t.db ? '+' + t.db : ''],
    ['Примечание', t.notes || ''],
    ['Книга', GURPS4.refText(t.reference)],
  ],
  tables: [
    {
      title: 'Ближний бой',
      head: ['Режим', 'Урон', 'Досягаемость', 'Парирование', 'Блок', 'СЛ', 'Навык'],
      rows: (t.weapons || [])
        .filter(w => !(w.ranged || w.range))
        .map(w => [w.usage || 'атака', w.damage, w.reach, w.parry, w.block, w.strength, GURPS4.wSkill(w)]),
    },
    {
      title: 'Дальний бой',
      head: ['Режим', 'Урон', 'Точность', 'Дальность', 'Скорострельность', 'Выстрелы', 'Отдача', 'Громоздкость', 'СЛ', 'Навык'],
      rows: (t.weapons || [])
        .filter(w => w.ranged || w.range)
        .map(w => [
          w.usage || 'выстрел',
          w.damage,
          w.accuracy,
          w.range,
          w.rate_of_fire,
          w.shots,
          w.recoil,
          w.bulk,
          w.strength,
          GURPS4.wSkill(w),
        ]),
    },
    {
      title: 'Сопротивление повреждениям',
      head: ['Части тела', 'СП', 'Против'],
      rows: (t.dr || []).map(q => [
        (q.loc || []).map(l => GURPS4.GLOC[l] || l).join(', '),
        (q.n > 0 && q.spec ? '+' : '') + q.n,
        q.spec ? { crushing: 'дробящего (поправка)', 'burning or corrosion': 'огня и кислоты' }[q.spec] || q.spec : 'любого урона',
      ]),
    },
  ],
});
GURPS4.itemView = itemView;

GURPS4.book = S => {
  const L = S.lib || {},
    src = { B: 'Basic Set', MA: 'Martial Arts', M: 'Magic', S: (L.setting || {}).name || 'Сеттинг' },
    o = [];
  (L.traits || []).forEach(t =>
    o.push({
      id: t.id,
      ref: 'gurps/' + t.id,
      type: 'trait',
      name: GURPS4.ruName(S, 't', t) || GURPS4.nice(t.name),
      alt: GURPS4.ruName(S, 't', t) ? GURPS4.nice(t.name) : '',
      cats: t.tags || [],
      sub: GURPS4.kindName(t) + ' · ' + GURPS4.traitCost(t) + ' оч.' + (t.points_per_level ? ' за уровень' : ''),
      props: [
        ['Вид', GURPS4.kindName(t)],
        ['Цена', GURPS4.traitCost(t) + ' оч.' + (t.points_per_level ? ' за уровень' : '')],
        ['Самоконтроль', t.cr ? String(t.cr) : ''],
        ['Категория', (t.tags || []).join(' | ')],
        ['Книга', GURPS4.refText(t.reference)],
      ],
      tables: [
        {
          title: 'Модификаторы',
          head: ['Название', 'Цена', 'Примечание'],
          rows: (t.mods || []).map(m => [GURPS4.nice(m.name), m.adj, m.note || '']),
        },
        {
          title: 'Что дает (по данным библиотеки)',
          head: ['Эффект'],
          rows: (t.features || []).map(f => [GURPS4.featTxt(f)]).filter(r => r[0]),
        },
      ],
      text: [GURPS4.descOf(S, t), t.local_notes || ''].filter(Boolean).join('\n'),
      ic: GURPS4.iconOf(S, 't', t),
      nodesc:
        t.local_notes || GURPS4.descOf(S, t)
          ? ''
          : 'В библиотеке GCS нет описания — смотри книгу на указанной странице. Свое описание можно вписать ниже.',
      packId: 'book',
      packName: src[t.src] || 'GURPS',
      book: true,
      raw: t,
      tags: t.tags,
    })
  );
  (L.skills || []).forEach(t =>
    o.push({
      id: t.id,
      ref: 'gurps/' + t.id,
      type: t.tech ? 'technique' : 'skill',
      name: (GURPS4.ruName(S, 's', t) || t.name) + (t.specialization ? ` (${t.specialization.replace(/@[^@]*@/g, '…')})` : ''),
      alt: GURPS4.ruName(S, 's', t) ? t.name : '',
      cats: t.tags || [],
      sub: t.tech ? 'техника' : GURPS4.diffText(t.difficulty),
      props: [
        ['Сложность', t.tech ? '' : GURPS4.diffText(t.difficulty)],
        ['Техника от', t.tech ? ((t.default || {}).name || '') + ' ' + ((t.default || {}).modifier || '') : ''],
        [
          'Умолчания',
          (t.defaults || [])
            .map(
              x =>
                (x.name ? x.name + (x.specialization ? ' (' + x.specialization + ')' : '') : GURPS4.ANAME[x.type] || x.type.toUpperCase()) +
                (x.modifier ? (x.modifier > 0 ? '+' : '') + x.modifier : '')
            )
            .join(', '),
        ],
        ['Категория', (t.tags || []).join(' | ')],
        ['Книга', GURPS4.refText(t.reference)],
      ],
      text: GURPS4.descOf(S, t),
      ic: GURPS4.iconOf(S, 's', t),
      nodesc: GURPS4.descOf(S, t)
        ? ''
        : 'В библиотеке GCS нет описания — смотри книгу на указанной странице. Свое описание можно вписать ниже.',
      packId: 'book',
      packName: src[t.src] || 'GURPS',
      book: true,
      raw: t,
      tags: t.tags,
    })
  );
  (L.spells || []).forEach(t =>
    o.push({
      id: t.id,
      ref: 'gurps/' + t.id,
      type: 'spell',
      name: GURPS4.ruName(S, 'p', t) || t.name,
      alt: GURPS4.ruName(S, 'p', t) ? t.name : '',
      cats: t.college || [],
      sub: [(t.college || []).join(', '), t.casting_cost ? 'цена ' + t.casting_cost : ''].filter(Boolean).join(' · '),
      props: [
        ['Школа', (t.college || []).join(', ')],
        ['Класс', t.spell_class || ''],
        ['Сложность', GURPS4.diffText(t.difficulty)],
        ['Цена', t.casting_cost || ''],
        ['Поддержание', t.maintenance_cost || ''],
        ['Время', t.casting_time || ''],
        ['Длительность', t.duration || ''],
        ['Сопротивление', t.resist || ''],
        ['Книга', GURPS4.refText(t.reference)],
      ],
      text: [GURPS4.descOf(S, t), t.local_notes || ''].filter(Boolean).join('\n'),
      ic: GURPS4.iconOf(S, 'p', t),
      nodesc:
        t.local_notes || GURPS4.descOf(S, t)
          ? ''
          : 'В библиотеке GCS нет описания — смотри книгу на указанной странице. Свое описание можно вписать ниже.',
      packId: 'book',
      packName: src[t.src] || 'GURPS',
      book: true,
      raw: t,
      tags: t.tags,
    })
  );
  (L.equipment || []).forEach(t =>
    o.push({
      id: t.id,
      ref: 'gurps/' + t.id,
      type: 'item',
      ic: GURPS4.iconOf(S, 'e', t),
      cats: t.tags || [],
      name: GURPS4.ruName(S, 'e', t) || t.name,
      alt: GURPS4.ruName(S, 'e', t) ? t.name : '',
      // короткая строка в списке: чем отличаются одноименные предметы
      sub: [t.notes, t.tl ? 'ТУ' + t.tl : '', GURPS4.pf(S, t)].filter(Boolean).join(' · '),
      ...itemView(S, t),
      text: '',
      nodesc: 'В библиотеке GCS есть только характеристики, без описания. Правила смотри в книге на указанной странице.',
      packId: 'book',
      packName: src[t.src] || 'GURPS',
      book: true,
      raw: t,
      tags: t.tags,
    })
  );
  {
    const X = L.setting;
    if (X) {
      const P = { packId: 'book', packName: S.name, book: true };
      X.races.forEach(r =>
        o.push({
          ...P,
          id: 'r-' + r.id,
          ref: 'setting/r-' + r.id,
          type: 'race',
          name: r.name,
          // связный текст: вводный абзац, разделы («## заголовок»), черты шаблона списком («- строка»)
          text: [
            `${r.faction} · шаблон ${r.costNote || r.cost + ' оч.'} · классы: ${r.classes.join(', ').toLowerCase() || 'без класса'}`,
            ...(r.about ? [r.about.intro, ...(r.about.sections || []).flatMap(([t, x]) => ['## ' + t, x])] : r.blurb ? [r.blurb] : []),
            ...(r.traits.length ? ['## Черты шаблона', ...r.traits.map(t => `- ${t.name} [${t.pts}] — ${t.text}`)] : []),
          ].join('\n'),
        })
      );
      X.classes.forEach(k =>
        o.push({
          ...P,
          id: 'c-' + k.id,
          ref: 'setting/c-' + k.id,
          type: 'rule',
          name: k.name + ' (класс)',
          text: [
            `${k.epi} · шаблон ${k.cost} оч. Расы: ${k.races.join(', ')}`,
            ...Object.entries(k.info || {}).map(([a, b]) => a + ': ' + b),
            ...k.traits.map(t => `${t.name} [${t.pts}] — ${t.text}`),
            'Навыки: ' + k.skills.map(x => `${x.name} [${x.pts}]`).join(', '),
            ...(k.spells || []).map(x => 'Заклинания: ' + x.text + ` [${x.pts}]`),
          ].join('\n'),
        })
      );
    }
  }
  return o;
};
