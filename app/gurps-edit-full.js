import { esc, icon } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Books } from './books.js';
// Полное окно правки записи GURPS и АвПП, как в GMentor (просьба автора 12.12.2026): черта, навык, заклинание, предмет («навык» — решение автора 12.12.2026, аудит 4).
// Поля подписаны и идут в порядке GMentor: название (англ. и рус.), специализация, сложность двумя списками, очки;
// зависимости (навыки по умолчанию), модификаторы, бонусы, требования, атаки (режимы оружия у предметов и черт), СП,
// категории, книга, описание, заметка. Режим «Текст» — вся запись как JSON. Правка живет только у персонажа
// (решение автора 12.12.2026): общая библиотека не меняется.
// Само окно и сохранение — recEdit в gurps-edit.js (вызов с { big: true }); простые поля — data-gxx из gurps-edit-fields.js.
// Здесь — разметка разделов, их кнопки и карандаш в строках листа.
// VTT Workshop © Sardor Isakhodjaev
const G = GURPS4;
const KNAME = { t: 'Черта', s: 'Навык', p: 'Заклинание', e: 'Предмет' };
const AT = [
  ['st', 'СЛ'],
  ['dx', 'ЛВ'],
  ['iq', 'ИН'],
  ['ht', 'ЗД'],
  ['will', 'Воля'],
  ['per', 'Восприятие'],
];
// атрибуты бонусов GCS (attribute_bonus.attribute)
const FA = [
  ...AT,
  ['vision', 'Зрение'],
  ['hearing', 'Слух'],
  ['taste_smell', 'Вкус и обоняние'],
  ['touch', 'Осязание'],
  ['dodge', 'Уклонение'],
  ['parry', 'Парирование'],
  ['block', 'Блок'],
  ['hp', 'ЕЖ'],
  ['fp', 'ЕУ'],
  ['basic_speed', 'Базовая скорость'],
  ['basic_move', 'Базовый ход'],
  ['fright_check', 'Проверка страха'],
];
const LV = [
  ['e', 'Л (легко)'],
  ['a', 'С (средне)'],
  ['h', 'Т (трудно)'],
  ['vh', 'ОТ (очень трудно)'],
  ['w', 'Дж (джокер)'],
];
const FT = [
  ['skill_bonus', 'К навыку'],
  ['attribute_bonus', 'К атрибуту'],
  ['reaction_bonus', 'Реакция'],
  ['conditional_modifier', 'По условию'],
];
const SEL_T = [
  ['skills_with_name', 'навык по названию'],
  ['weapons_with_name', 'оружие по названию'],
  ['this_weapon', 'это оружие'],
];
const CMP = [
  ['is', 'точно'],
  ['starts_with', 'начинается с'],
  ['contains', 'содержит'],
];
const WF = [
  ['usage', 'Режим'],
  ['damage', 'Урон'],
  ['strength', 'СЛ'],
  ['reach', 'Досягаемость'],
  ['parry', 'Парирование'],
  ['block', 'Блок'],
  ['accuracy', 'Точность'],
  ['range', 'Дальность'],
  ['rate_of_fire', 'Скорострельность'],
  ['shots', 'Магазин'],
  ['bulk', 'Масса'],
  ['recoil', 'Отдача'],
];
const RANGED_ONLY = ['accuracy', 'range', 'rate_of_fire', 'shots', 'bulk', 'recoil'],
  MELEE_ONLY = ['reach', 'parry', 'block'];

const get = (w, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), w);
function set(w, path, v) {
  const P = path.split('.'),
    last = P.pop();
  let o = w;
  for (const k of P) o = o[k] = o[k] || {};
  if (v === undefined || v === '') delete o[last];
  else o[last] = v;
  // сравнение у названия и уровня (GCS): без него требование и бонус не читаются
  if (last === 'qualifier' && P.length && o.qualifier !== undefined && !o.compare)
    o.compare = P[P.length - 1] === 'name' || P[P.length - 1] === 'specialization' ? 'is' : 'at_least';
}
// поле: подпись слева, значение справа, как в GMentor; ty — text | num | tags
const fld = (path, label, val, ty = 'text', o = {}) =>
  `<label class="gy-f${o.wide ? ' wide' : ''}"${o.hint ? ` data-tip="${esc(o.hint)}"` : ''}><span>${esc(label)}</span><input data-gxx="${esc(path)}" data-gxt="${ty}"${
    ty === 'num' ? ' type="number" step="any"' : ''
  }${o.list ? ` list="${o.list}"` : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''} value="${esc(val == null ? '' : val)}"></label>`;
// список: data-gys — путь; ty bool — «1»/«»
const sel = (path, label, val, opts, ty = 'text') =>
  `<label class="gy-f"><span>${esc(label)}</span><select data-gys="${esc(path)}" data-gyt="${ty}">${(opts.some(
    ([v]) => String(v) === String(val ?? '')
  )
    ? opts
    : [[val ?? '', String(val ?? '')], ...opts]
  )
    .map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(val ?? '') ? ' selected' : ''}>${esc(n)}</option>`)
    .join('')}</select></label>`;
const chk = (path, label, on) =>
  `<label class="chk gy-c"><input type="checkbox" data-gyb="${esc(path)}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
const del = (path, i, what) =>
  `<button type="button" class="x gy-x" data-gydel="${esc(path)}|${i}" data-tip="Убрать ${esc(what)}" aria-label="Убрать ${esc(what)}">×</button>`;
const add = (path, kind, label) => `<button type="button" class="btn ghost sm" data-gyadd="${esc(path)}|${kind}">+ ${esc(label)}</button>`;
const sec = (id, title, body, foot = '') =>
  `<section class="gy-s" data-gysec="${id}"><h4>${esc(title)}</h4>${body}${foot ? `<div class="row gap gy-add">${foot}</div>` : ''}</section>`;
const note = t => `<p class="muted small">${esc(t)}</p>`;
const raw = x => {
  const s = JSON.stringify(x);
  return s.length > 140 ? s.slice(0, 140) + '…' : s;
};

// ---------- зависимости (defaults): атрибут или навык + модификатор ----------
function defsHtml(base, L) {
  return (L || [])
    .map((d, i) => {
      const p = `${base}.${i}`,
        sk = d.type === 'skill';
      return `<div class="gy-r">${sel(`${p}.type`, 'Зависимость', d.type, [...AT, ['skill', 'Навык']], 'deftype')}${
        sk ? fld(`${p}.name`, 'Навык', d.name, 'text', { list: 'gy-sk' }) + fld(`${p}.specialization`, 'Спец.', d.specialization) : ''
      }${fld(`${p}.modifier`, 'Мод.', d.modifier, 'num')}${del(base, i, 'зависимость')}</div>`;
    })
    .join('');
}
// ---------- бонусы (features) ----------
function featHtml(L) {
  return (L || [])
    .map((f, i) => {
      const p = `features.${i}`;
      const known = FT.some(([t]) => t === f.type);
      if (!known)
        return `<div class="gy-r"><span class="gy-raw" data-tip="${esc(JSON.stringify(f))}">${esc(raw(f))}</span>${note('Этот бонус правится в режиме «Текст».')}${del('features', i, 'бонус')}</div>`;
      let mid = '';
      if (f.type === 'skill_bonus') {
        mid = sel(`${p}.selection_type`, 'Кому', f.selection_type || 'skills_with_name', SEL_T);
        if (f.selection_type !== 'this_weapon')
          mid +=
            fld(`${p}.name.qualifier`, f.selection_type === 'weapons_with_name' ? 'Оружие' : 'Навык', get(f, 'name.qualifier'), 'text', {
              list: f.selection_type === 'weapons_with_name' ? '' : 'gy-sk',
            }) + fld(`${p}.specialization.qualifier`, 'Спец.', get(f, 'specialization.qualifier'));
        if (f.tags) mid += fld(`${p}.tags.qualifier`, 'Категория', get(f, 'tags.qualifier'));
      }
      if (f.type === 'attribute_bonus') mid = sel(`${p}.attribute`, 'Атрибут', f.attribute, FA);
      if (f.type === 'reaction_bonus' || f.type === 'conditional_modifier')
        mid = fld(`${p}.situation`, f.type === 'reaction_bonus' ? 'От кого' : 'Когда', f.situation, 'text', { wide: true });
      return `<div class="gy-r">${sel(`${p}.type`, 'Бонус', f.type, FT, 'feattype')}${mid}${fld(`${p}.amount`, 'Величина', f.amount, 'num')}${chk(
        `${p}.per_level`,
        'за уровень',
        f.per_level
      )}${del('features', i, 'бонус')}</div>`;
    })
    .join('');
}
// ---------- требования (prereqs): корень — список «все» или «любое»; вложенные списки — в режиме «Текст» ----------
function preHtml(w) {
  const R = w.prereqs;
  if (!R) return '';
  const L = R.prereqs || [];
  const rows = L.map((r, i) => {
    const p = `prereqs.prereqs.${i}`,
      has = sel(
        `${p}.has`,
        'Условие',
        r.has === false ? '' : '1',
        [
          ['1', 'есть'],
          ['', 'нет'],
        ],
        'bool'
      );
    if (r.type === 'trait_prereq')
      return `<div class="gy-r"><b class="gy-k">Черта</b>${has}${sel(`${p}.name.compare`, 'Название', get(r, 'name.compare') || 'is', CMP)}${fld(
        `${p}.name.qualifier`,
        '',
        get(r, 'name.qualifier'),
        'text',
        { list: 'gy-tr' }
      )}${fld(`${p}.level.qualifier`, 'Уровень не ниже', get(r, 'level.qualifier'), 'num')}${del('prereqs.prereqs', i, 'требование')}</div>`;
    if (r.type === 'skill_prereq')
      return `<div class="gy-r"><b class="gy-k">Навык</b>${has}${fld(`${p}.name.qualifier`, 'Название', get(r, 'name.qualifier'), 'text', {
        list: 'gy-sk',
      })}${fld(`${p}.specialization.qualifier`, 'Спец.', get(r, 'specialization.qualifier'))}${fld(
        `${p}.level.qualifier`,
        'Уровень не ниже',
        get(r, 'level.qualifier'),
        'num'
      )}${del('prereqs.prereqs', i, 'требование')}</div>`;
    if (r.type === 'attribute_prereq')
      return `<div class="gy-r"><b class="gy-k">Атрибут</b>${has}${sel(`${p}.which`, 'Какой', r.which, FA)}${fld(
        `${p}.qualifier.qualifier`,
        'Не ниже',
        get(r, 'qualifier.qualifier'),
        'num'
      )}${del('prereqs.prereqs', i, 'требование')}</div>`;
    return `<div class="gy-r"><span class="gy-raw" data-tip="${esc(JSON.stringify(r))}">${esc(r.type === 'prereq_list' ? 'Вложенный список требований' : raw(r))}</span>${note(
      'Правится в режиме «Текст».'
    )}${del('prereqs.prereqs', i, 'требование')}</div>`;
  }).join('');
  return `<div class="gy-r">${sel(
    'prereqs.all',
    'Нужно',
    R.all === false ? '' : '1',
    [
      ['1', 'все условия'],
      ['', 'хотя бы одно'],
    ],
    'bool'
  )}</div>${rows}`;
}
// ---------- атаки (weapons): режимы ближнего и дальнего боя, навык атаки — зависимости режима ----------
function wpHtml(w) {
  return (w.weapons || [])
    .map((r, i) => {
      const p = `weapons.${i}`;
      return `<fieldset class="gy-wp" data-gywp="${i}"><legend>${esc(r.usage || 'Режим ' + (i + 1))}${del('weapons', i, 'режим атаки')}</legend><div class="gy-r">${sel(
        `${p}.ranged`,
        'Вид',
        r.ranged ? '1' : '',
        [
          ['', 'ближний бой'],
          ['1', 'дальний бой'],
        ],
        'bool'
      )}${WF.filter(
        ([k]) => !(r.ranged ? MELEE_ONLY : RANGED_ONLY).includes(k) || (k === 'block' && r.block) || (k === 'parry' && r.parry && r.ranged)
      )
        .map(([k, n]) =>
          fld(
            `${p}.${k}`,
            n,
            r[k],
            'text',
            k === 'damage'
              ? { hint: 'Код как в GCS: sw+2 cut — замах+2 реж., thr imp — укол прон., 2d+1 cr — 2d+1 дроб.', ph: 'sw cut' }
              : {}
          )
        )
        .join(
          ''
        )}</div><div class="gy-sub"><small class="muted">Навык атаки: лучший из списка</small>${defsHtml(`${p}.defaults`, r.defaults)}<div class="row gap">${add(
        `${p}.defaults`,
        'def',
        'навык атаки'
      )}</div></div></fieldset>`;
    })
    .join('');
}
// ---------- подсказки названий: навыки и черты библиотеки ----------
let DL = null;
function lists(S) {
  if (DL && DL.S === S) return DL.h;
  const L = (S.lib || {}).skills || [],
    T = (S.lib || {}).traits || [];
  const opt = A =>
    [...new Set(A.map(x => String(x.en || x.name || '').trim()).filter(Boolean))]
      .sort()
      .map(n => `<option value="${esc(n)}">`)
      .join('');
  const h = `<datalist id="gy-sk">${opt(L)}</datalist><datalist id="gy-tr">${opt(T)}</datalist>`;
  DL = { S, h };
  return h;
}

// Тело окна в простом режиме. p — куски из recEdit: ph (подстановки), lvl (уровень черты), cr, race, mods, dur, lib (описание
// из библиотеки), ru (имя из словаря), level (уровень навыка)
function body(S, k, w, p) {
  const out = [];
  // основное
  // запись сеттинга (черты шаблонов АвПП и др.): имя русское, английское по книге — в en. Поля как в GMentor: «Название» — английское,
  // «Название рус.» — русское. Хранение не меняется (name — русское, en — английское): шаблоны, школы и требования АвПП ищут
  // черту по русскому имени, а перенос в GMentor и GCS и так пишет en как имя и name как name-loc
  const enRec = !!w.en && w.en !== w.name && !w.ru && /[А-Яа-я]/.test(String(w.name || '')) && !/[А-Яа-я]/.test(String(w.en));
  const main = enRec
    ? [
        fld('en', 'Название', w.en, 'text', { wide: true, hint: 'Английское название по книге: под ним запись уходит в GMentor и GCS' }),
        fld('name', 'Название рус.', w.name, 'text', {
          wide: true,
          hint: 'Русское название: по нему черта узнается в данных сеттинга (шаблоны расы и класса, школы, требования)',
        }),
      ]
    : [
        fld('name', 'Название', w.name, 'text', {
          wide: true,
          hint: 'Английское название: по нему запись ищется в библиотеке, требованиях и при переносе в GCS и GMentor',
        }),
        `<label class="gy-f wide"><span>Название рус.</span><input data-gxf="ru" value="${esc(w.ru || '')}" placeholder="${esc(p.ru || 'как в словаре')}"></label>`,
      ];
  if ((k === 's' && !w.tech) || (k === 'p' && w.specialization !== undefined))
    main.push(fld('specialization', 'Специализация', w.specialization));
  if (k === 's' || k === 'p') {
    // сложность: атрибут / уровень; у техники только уровень (С или Т)
    const [a, d] = w.tech ? ['', String(w.difficulty || 'a')] : String(w.difficulty || (k === 'p' ? 'iq/h' : 'dx/a')).split('/');
    const opt = (L, v0) => L.map(([v, n]) => `<option value="${v}"${v === v0 ? ' selected' : ''}>${esc(n)}</option>`).join('');
    main.push(
      `<div class="gy-f gy-diff"><span>Сложность</span>${
        w.tech
          ? ''
          : `<select data-gyd="a" aria-label="Атрибут">${opt(
              AT.map(([v, n]) => [v, v.toUpperCase() + ' (' + n + ')']),
              a
            )}</select><i>/</i>`
      }<select data-gyd="d" aria-label="Уровень сложности">${opt(
        LV.filter(([v]) => !w.tech || v === 'a' || v === 'h').map(([v, n]) => [v, v.toUpperCase() + ' ' + n.replace(/^\S+ /, '')]),
        d
      )}</select></div>`
    );
    main.push(fld('points', 'Очков потрачено', w.points, 'num', { hint: 'Уровень считается по таблице очков' }));
  }
  if (k === 's' && w.tech) {
    main.push(fld('default.name', 'Техника от навыка', get(w, 'default.name'), 'text', { list: 'gy-sk' }));
    main.push(fld('default.specialization', 'Спец.', get(w, 'default.specialization')));
    main.push(fld('default.modifier', 'Поправка к навыку', get(w, 'default.modifier'), 'num'));
    main.push(fld('limit', 'Потолок над навыком', w.limit, 'num', { hint: 'На сколько выше навыка можно подняться' }));
  }
  if (k === 't') {
    main.push(fld('base_points', 'Базовые очки', w.base_points, 'num', { hint: 'Цена без уровней и модификаторов' }));
    if (w.can_level || w.points_per_level) main.push(fld('points_per_level', 'Очки за уровень', w.points_per_level, 'num'));
    else main.push(`<label class="chk gy-c"><input type="checkbox" data-gxcl="1"><span>Сделать уровневой</span></label>`);
    main.push(fld('group', 'Группа', w.group));
  }
  if (k === 'p') {
    main.push(fld('college', 'Школы (через запятую)', (w.college || []).join(', '), 'tags', { wide: true }));
    main.push(fld('spell_class', 'Класс', w.spell_class));
    main.push(fld('resist', 'Сопротивление', w.resist));
    main.push(fld('casting_cost', 'Цена сотворения', w.casting_cost));
    main.push(fld('maintenance_cost', 'Содержание', w.maintenance_cost));
    main.push(fld('casting_time', 'Время сотворения', w.casting_time));
    main.push(fld('duration', 'Длительность', w.duration));
  }
  if (k === 'e') {
    main.push(`<label class="gy-f"><span>Кол-во</span><input type="number" min="1" data-gxf="qty" value="${esc(w.qty || 1)}"></label>`);
    main.push(`<label class="gy-f"><span>Цена</span><input data-gxf="value" value="${esc(w.value ?? '0')}"></label>`);
    main.push(`<label class="gy-f"><span>Вес</span><input data-gxf="weight" value="${esc(w.weight || '0 lb')}"></label>`);
    main.push(fld('tl', 'ТУ', w.tl));
    main.push(fld('legality_class', 'КЗ', w.legality_class, 'text', { hint: 'Класс законности' }));
  }
  out.push(
    `<section class="gy-s gy-main" data-gysec="main">${p.ph || ''}<div class="gy-r">${main.join('')}</div>${p.lvl || ''}${p.cr || ''}${p.race || ''}</section>`
  );
  // зависимости навыка или заклинания (навыки по умолчанию): у техники — своя строка выше
  if ((k === 's' && !w.tech) || k === 'p')
    out.push(
      sec(
        'defs',
        'Зависимости',
        defsHtml('defaults', w.defaults) || note('Навык по умолчанию не берется. Добавь атрибут или другой навык с модификатором.'),
        add('defaults', 'def', 'зависимость')
      )
    );
  if (k === 't' && p.mods) out.push(`<section class="gy-s" data-gysec="mods">${p.mods}</section>`);
  if (k === 't' || k === 'e')
    out.push(
      sec(
        'feat',
        'Бонусы',
        featHtml(w.features) || note('Бонусов нет. Добавь бонус к навыку, атрибуту, реакции или по условию.'),
        FT.map(([t, n]) => add('features', t, n.toLowerCase())).join('')
      )
    );
  if (k !== 'e')
    out.push(
      sec(
        'pre',
        'Требования',
        preHtml(w) || note('Требований нет. Добавь черту, навык или атрибут, которые нужны для этой записи.'),
        add('prereqs.prereqs', 'trait_prereq', 'черта') +
          add('prereqs.prereqs', 'skill_prereq', 'навык') +
          add('prereqs.prereqs', 'attribute_prereq', 'атрибут')
      )
    );
  if (k === 't' || k === 'e')
    out.push(
      sec(
        'atk',
        'Атаки',
        wpHtml(w) ||
          note(
            k === 't'
              ? 'Атак нет. Добавь режим, если черта бьет сама (когти, укус, врожденная атака).'
              : 'Атак нет. Добавь режим, если предметом бьют или стреляют.'
          ),
        add('weapons', 'm', 'ближний режим') + add('weapons', 'r', 'дальний режим')
      )
    );
  if (k === 'e') {
    out.push(
      sec(
        'dr',
        'СП и ЗБ',
        `<div class="gx-drl">${p.dr || note('Защиты нет. Добавь строку: части тела, СП и, если нужно, вид урона.')}</div>`,
        `<button type="button" class="btn ghost sm" data-gxdradd="1">+ СП на части тела</button>${fld('db', 'ЗБ щита', w.db, 'num', { hint: 'Защитный бонус щита' })}`
      )
    );
    if (p.dur) out.push(`<section class="gy-s" data-gysec="dur">${p.dur}</section>`);
  }
  // категории, книга, описание, заметка
  out.push(
    `<section class="gy-s" data-gysec="info"><div class="gy-r">${fld('tags', 'Категории', (w.tags || []).join(', '), 'tags', {
      wide: true,
      hint: 'Через запятую',
    })}${fld('reference', 'Книга', w.reference, 'text', { hint: 'Например: B228 или B228,MA61' })}${
      w.reference ? `<span class="gy-ref">${Books.refHtml(w.reference)}</span>` : ''
    }</div>\
    <label class="gy-f wide gy-ta"><span>Описание рус.</span><textarea data-gxf="desc" rows="5" placeholder="${esc(
      p.lib
        ? 'Сейчас из библиотеки: ' + p.lib.slice(0, 200) + (p.lib.length > 200 ? '…' : '')
        : 'Описание появится в подсказке и карточке записи'
    )}">${esc(w.desc || '')}</textarea></label>\
    <label class="gy-f wide"><span>Заметка</span><input data-gxf="notes" value="${esc(w.notes || '')}"></label></section>`
  );
  return lists(S) + out.join('');
}
// заготовки новых строк
const NEW = {
  def: () => ({ type: 'dx', modifier: -4 }),
  skill_bonus: () => ({ type: 'skill_bonus', selection_type: 'skills_with_name', name: { compare: 'is', qualifier: '' }, amount: 1 }),
  attribute_bonus: () => ({ type: 'attribute_bonus', attribute: 'st', amount: 1 }),
  reaction_bonus: () => ({ type: 'reaction_bonus', situation: '', amount: 1 }),
  conditional_modifier: () => ({ type: 'conditional_modifier', situation: '', amount: 1 }),
  trait_prereq: () => ({ type: 'trait_prereq', has: true, name: { compare: 'is', qualifier: '' } }),
  skill_prereq: () => ({ type: 'skill_prereq', has: true, name: { compare: 'is', qualifier: '' } }),
  attribute_prereq: () => ({ type: 'attribute_prereq', has: true, which: 'iq', qualifier: { compare: 'at_least', qualifier: 10 } }),
  m: () => ({
    usage: 'Удар',
    damage: 'sw cut',
    strength: '',
    reach: '1',
    parry: '0',
    ranged: false,
    defaults: [{ type: 'dx', modifier: -4 }],
  }),
  r: () => ({
    usage: 'Выстрел',
    damage: '1d pi',
    accuracy: '1',
    range: '10/100',
    rate_of_fire: '1',
    shots: '1',
    strength: '',
    bulk: '-2',
    recoil: '1',
    ranged: true,
    defaults: [{ type: 'dx', modifier: -4 }],
  }),
};
// слушатели простого режима (на корне окна, переживают перерисовку). redraw — перерисовать, cost — обновить шапку
function attach(root, w, { redraw, cost, big }) {
  root.addEventListener('change', e => {
    if (!big()) return;
    const t = e.target,
      ds = t.dataset || {};
    if (ds.gys) {
      const ty = ds.gyt,
        v = t.value;
      if (ty === 'deftype') {
        const P = ds.gys.replace(/\.type$/, ''),
          o = get(w, P) || {};
        const n =
          v === 'skill' ? { type: 'skill', name: o.name || '', modifier: o.modifier ?? -4 } : { type: v, modifier: o.modifier ?? -4 };
        setRow(w, P, n);
        return redraw();
      }
      if (ty === 'feattype') {
        const P = ds.gys.replace(/\.type$/, ''),
          o = get(w, P) || {};
        setRow(w, P, { ...NEW[v](), amount: o.amount ?? 1, ...(o.per_level ? { per_level: true } : {}) });
        return redraw();
      }
      if (ty === 'bool') set(w, ds.gys, v === '1' ? true : false);
      else set(w, ds.gys, v);
      // смена вида режима атаки, выбора бонуса — другие поля
      if (/\.(ranged|selection_type)$/.test(ds.gys)) return redraw();
      return cost();
    }
    if (ds.gyb) {
      set(w, ds.gyb, t.checked ? true : undefined);
      return cost();
    }
    if (ds.gyd) {
      const box = t.closest('.gy-diff'),
        A = box.querySelector('[data-gyd="a"]'),
        a = A ? A.value : '',
        d = box.querySelector('[data-gyd="d"]').value;
      w.difficulty = a ? `${a}/${d}` : d;
      return cost();
    }
  });
  root.addEventListener('input', e => {
    if (big() && e.target.dataset && (e.target.dataset.gxx || e.target.dataset.gxf)) cost();
  });
  root.addEventListener('click', e => {
    if (!big()) return;
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.gyadd) {
      const [path, kind] = ds.gyadd.split('|');
      if (path === 'prereqs.prereqs' && !w.prereqs) w.prereqs = { type: 'prereq_list', all: true, prereqs: [] };
      if (path === 'prereqs.prereqs' && !w.prereqs.prereqs) w.prereqs.prereqs = [];
      let L = get(w, path);
      if (!Array.isArray(L)) {
        set(w, path, []);
        L = get(w, path);
      }
      L.push(NEW[kind]());
      redraw();
      // фокус — на первое поле новой строки
      const rows = root.querySelectorAll(`[data-gydel^="${CSS.escape(path)}|"]`),
        last = rows[rows.length - 1],
        f = last && last.closest('.gy-r, fieldset').querySelector('input:not([type=checkbox]), select');
      if (f) f.focus();
      return;
    }
    if (ds.gydel) {
      const [path, i] = ds.gydel.split('|'),
        L = get(w, path);
      if (Array.isArray(L)) L.splice(Number(i), 1);
      // пустые списки не хранятся: запись остается как в библиотеке
      if (Array.isArray(L) && !L.length) {
        if (path === 'prereqs.prereqs') delete w.prereqs;
        else set(w, path, undefined);
      }
      cost();
      return redraw();
    }
  });
}
function setRow(w, P, n) {
  const parts = P.split('.'),
    i = Number(parts.pop()),
    L = get(w, parts.join('.'));
  if (Array.isArray(L)) L[i] = n;
}
// Текстовый режим: вся запись как JSON
const textHtml = (w, err) =>
  `<p class="muted small">Вся запись целиком, как она хранится у персонажа. Правь осторожно: при переходе в простой режим или сохранении текст проверяется.</p>\
  <textarea class="gy-json" data-gyjson="1" spellcheck="false" aria-label="Запись в виде текста">${esc(JSON.stringify(w, null, 2))}</textarea>${
    err ? `<p class="gy-err" role="alert">${esc(err)}</p>` : ''
  }`;
const TXT_ARR = ['tags', 'college', 'mods', 'modifiers', 'weapons', 'features', 'defaults', 'dr', 'children'];
// число или строка-число (так бывает в записях из gmentor и GCS)
const numOk = v => Number.isFinite(v) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const TXT_NUM = ['base_points', 'points_per_level', 'levels', 'points', 'quantity', 'cr', 'lv0', 'hpLost'];
// разобрать текст: ошибка — строка, иначе запись подменяется в w (тот же объект: на него ссылаются слушатели)
function textApply(w, txt) {
  let o;
  try {
    o = JSON.parse(txt);
  } catch (e) {
    return 'В тексте ошибка: ' + e.message;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return 'Запись должна быть объектом в фигурных скобках { … }';
  if (!String(o.name || '').trim()) return 'У записи нет названия (поле "name")';
  // неверный тип ломал окно и лист (.join, .map, .some у не-списка): списки — списками, числа — числами
  for (const key of TXT_ARR) if (o[key] !== undefined && !Array.isArray(o[key])) return `Поле "${key}" должно быть списком [ … ]`;
  for (const key of TXT_NUM) if (o[key] !== undefined && o[key] !== null && !numOk(o[key])) return `Поле "${key}" должно быть числом`;
  if (o.prereqs !== undefined && (!o.prereqs || typeof o.prereqs !== 'object' || (o.prereqs.prereqs && !Array.isArray(o.prereqs.prereqs))))
    return 'Поле "prereqs" должно быть объектом { "prereqs": [ … ] }';
  for (const key of Object.keys(w)) delete w[key];
  Object.assign(w, o);
  return '';
}

// ---------- карандаш в строках листа ----------
// В каждую строку записи (data-grec) — кнопка «Изменить»; видна при наведении и фокусе, на сенсорном экране — всегда.
// open(el) — открыть полное окно для строки. Строки атак (data-gatk) открывают окно на разделе «Атаки».
function addPen(el) {
  if (!el || el.tagName === 'SPAN' || el.querySelector('.gy-pen')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'gy-pen';
  // с клавиатуры: Tab доходит до карандаша (виден при фокусе, .gy-pen:focus-visible)
  b.dataset.gypen = '1';
  b.title = 'Редактировать: все поля, как в GMentor';
  b.setAttribute('aria-label', 'Редактировать');
  b.innerHTML = icon('u-edit');
  // строка таблицы — у правого края ячейки с названием; черта — перед ценой; остальное — в конце
  if (el.tagName === 'TR') {
    const td = el.firstElementChild;
    if (!td) return;
    td.classList.add('gy-host');
    td.appendChild(b);
  } else if (el.tagName === 'LI' && el.querySelector(':scope > b')) el.insertBefore(b, el.querySelector(':scope > b'));
  else el.appendChild(b);
}
function penBind(root, open) {
  if (!root) return;
  root.querySelectorAll('[data-grec]').forEach(addPen);
  root._gyOpen = open;
  if (root._gyPen) return;
  root._gyPen = true;
  // блоки, перерисованные без bind (поиск, раскрытие), получают карандаш при наведении и фокусе
  const lazy = e => addPen(e.target.closest && e.target.closest('[data-grec]'));
  root.addEventListener('pointerover', lazy);
  root.addEventListener('focusin', lazy);
  root.addEventListener(
    'click',
    e => {
      const b = e.target.closest && e.target.closest('[data-gypen]');
      if (!b) return;
      const el = b.closest('[data-grec]');
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      root._gyOpen && root._gyOpen(el);
    },
    true
  );
}
Object.assign(G, { penBind });
export { KNAME, body, attach, textHtml, textApply, penBind };
