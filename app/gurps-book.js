import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { COL_RU, resRu, sclRu, spRu } from './spell-cols.js';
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

// урон и навык оружия в карточке по-русски: «sw cut» → «замах реж.», навык — по словарю (английское имя в подсказке листа)
const dmgShow = d =>
  GURPS4.dmgRu(
    String(d || '')
      .replace(/\bsw\b/g, 'замах')
      .replace(/\bthr\b/g, 'укол')
  );
const usShow = (u, S) => {
  const t = GURPS4.usageRu(u, S);
  return t ? t[0].toUpperCase() + t.slice(1) : '';
};
const skShow = (S, w) => {
  const n = GURPS4.wSkill(w);
  return (n && GURPS4.ruName && GURPS4.ruName(S, 's', n)) || n;
};
// карточка предмета: свойства и таблицы оружия и СП; для вещи с качеством считается по готовой записи (цена, вес, урон, СП — с качеством)
// категории GCS по-русски (аудит 4, п. 18): «Advantage | Physical» → «Преимущества, Физические»; без перевода — как есть
const catsRu = L => (L || []).map(x => (G$.Rules && G$.Rules.catRu ? G$.Rules.catRu(x) : x)).join(', ');
const itemView = (S, t) => ({
  props: [
    ['Категория', catsRu((t.tags || []).filter(x => !/AmmoType:|^Money/.test(x)))],
    // зелье Алхимии и его рецепт-техника (GURPS Magic, gurps-lib.js)
    ['Рецепт', t.recipe ? `техника Алхимии «${(GURPS4.ruName && GURPS4.ruName(S, 's', t.recipe)) || t.recipe}»` : ''],
    ['Цена', GURPS4.pf(S, t)],
    ['Вес', t.weight && t.weight !== '0' ? GURPS4.wf(S, null, t.weight) : ''],
    ['Технологический уровень', t.tl || ''],
    ['Бонус защиты щита', t.db ? '+' + t.db : ''],
    ['Примечание', GURPS4.codesRu(t.notes)],
    ['Примечание по-английски', GURPS4.noteEn ? GURPS4.noteEn(t.notes) : ''],
    ['Книга', GURPS4.refText(t.reference)],
  ],
  tables: [
    {
      title: 'Ближний бой',
      head: ['Режим', 'Урон', 'Досягаемость', 'Парирование', 'Блок', 'СЛ', 'Навык'],
      rows: (t.weapons || [])
        .filter(w => !(w.ranged || w.range))
        .map(w => [usShow(w.usage, S) || 'Атака', dmgShow(w.damage), w.reach, w.parry, w.block, w.strength, skShow(S, w)]),
    },
    {
      title: 'Дальний бой',
      head: ['Режим', 'Урон', 'Точность', 'Дальность', 'Скорострельность', 'Выстрелы', 'Отдача', 'Громоздкость', 'СЛ', 'Навык'],
      rows: (t.weapons || [])
        .filter(w => w.ranged || w.range)
        .map(w => [
          usShow(w.usage, S) || 'Выстрел',
          dmgShow(w.damage),
          w.accuracy,
          w.range,
          w.rate_of_fire,
          w.shots,
          w.recoil,
          w.bulk,
          w.strength,
          skShow(S, w),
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

// Книга GURPS собирается заново долго (тысячи записей): готовый список хранится до смены библиотеки, словарей
// и значков (пакеты, лор, сеттинг). Наружу — копия массива: rules.js elements() дописывает в него записи лора и пакетов.
const BOOKC = new WeakMap();
// рисунки предметов подгружаются списком файлов после запуска: значок пробной записи меняется, когда список пришел
const artProbe = S => {
  try {
    return GURPS4.iconOf ? GURPS4.iconOf(S, 'e', { name: 'Broadsword', icon: 'x' }) : '';
  } catch {
    return '';
  }
};
GURPS4.bookReset = () => (GURPS4.bookGen = (GURPS4.bookGen || 0) + 1);
GURPS4.book = S => {
  const K = S && S.lib && typeof S.lib === 'object' ? S.lib : null,
    stamp = [
      GURPS4.bookGen || 0,
      S && S.id,
      S && S.name,
      K && K.names,
      K && K.desc,
      K && K.icons,
      K && K.setting,
      ...['traits', 'skills', 'spells', 'equipment'].flatMap(k => [K && K[k], K && K[k] && K[k].length]),
      artProbe(S),
    ];
  if (K) {
    const c = BOOKC.get(K);
    if (c && c.stamp.length === stamp.length && c.stamp.every((v, i) => v === stamp[i])) return c.o.slice();
  }
  const o = bookMake(S);
  if (K) BOOKC.set(K, { stamp, o });
  return o.slice();
};
function bookMake(S) {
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
        ['Категория', catsRu(t.tags)],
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
      // уточнение без подстановки (@…@) — вместе с названием по names.json: «Артиллерия (пушки)», «Щит (баклер)»
      name:
        (t.specialization && !/@/.test(t.specialization) && GURPS4.ruName(S, 's', GURPS4.sName(t))) ||
        (GURPS4.ruName(S, 's', t) || t.name) + (t.specialization ? ` (${t.specialization.replace(/@[^@]*@/g, '…')})` : ''),
      alt: GURPS4.ruName(S, 's', t) ? t.name : '',
      cats: t.tags || [],
      sub: t.tech ? 'техника' : GURPS4.diffText(t.difficulty),
      props: [
        ['Сложность', t.tech ? '' : GURPS4.diffText(t.difficulty)],
        ['Техника от', t.tech ? ((t.default || {}).name || '') + ' ' + ((t.default || {}).modifier || '') : ''],
        ['Изготавливает', t.makes ? `«${(GURPS4.ruName && GURPS4.ruName(S, 'e', t.makes)) || t.makes}» (снаряжение)` : ''],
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
        ['Категория', catsRu(t.tags)],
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
      // школы, класс, время и длительность — по-русски (spell-cols.js); английские значения остаются в данных
      sub: [(t.college || []).map(c => COL_RU[c] || c).join(', '), t.casting_cost ? 'цена ' + spRu(t.casting_cost) : '']
        .filter(Boolean)
        .join(' · '),
      props: [
        ['Школа', (t.college || []).map(c => COL_RU[c] || c).join(', ')],
        ['Класс', sclRu(t.spell_class)],
        ['Сложность', GURPS4.diffText(t.difficulty)],
        ['Цена', spRu(t.casting_cost)],
        ['Поддержание', spRu(t.maintenance_cost)],
        ['Время', spRu(t.casting_time)],
        ['Длительность', spRu(t.duration)],
        ['Сопротивление', resRu(t.resist)],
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
      // короткая строка в списке: чем отличаются одноименные предметы; заметка GCS без перевода (names.json → n)
      // не показывается — тогда только ТУ и цена
      sub: [(n => (/[а-я]/i.test(n) ? n : ''))(GURPS4.codesRu(t.notes)), t.tl ? 'ТУ' + t.tl : '', GURPS4.pf(S, t)]
        .filter(Boolean)
        .join(' · '),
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
}
