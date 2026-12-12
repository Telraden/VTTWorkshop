import { esc, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { SysUi } from './sys-ui.js';
// Расширенная правка записи GURPS и АвПП (окно recEdit в gurps-edit.js): все поля записи, как в gmentor, без запретов.
// Черта: название, ссылка, группа, базовые очки, очки за уровень, категории; навык: очки, сложность, привязка техники;
// заклинание: очки, сложность, школа, класс, цена, содержание, время, длительность; предмет: ТУ, КЗ, СП по частям тела
// (щит — ЗБ), оружие по режимам (урон, досягаемость, парирование, СЛ, точность, дальность, скорострельность, магазин, масса, отдача).
// Правила предупреждают, но ничего не запрещают: любое значение вносится как введено.
// VTT Workshop © Sardor Isakhodjaev
const G = GURPS4;
const PARTS = [
  ['skull', 'Череп'],
  ['face', 'Лицо'],
  ['eye', 'Глаза'],
  ['neck', 'Шея'],
  ['torso', 'Торс'],
  ['vitals', 'Органы'],
  ['groin', 'Пах'],
  ['arm', 'Руки'],
  ['hand', 'Кисти'],
  ['leg', 'Ноги'],
  ['foot', 'Ступни'],
];
const WFIELDS = [
  ['usage', 'Режим'],
  ['damage', 'Урон'],
  ['strength', 'СЛ'],
  ['reach', 'Досягаемость'],
  ['parry', 'Парирование'],
  ['accuracy', 'Точность'],
  ['range', 'Дальность'],
  ['rate_of_fire', 'Скорострельность'],
  ['shots', 'Магазин'],
  ['bulk', 'Масса'],
  ['recoil', 'Отдача'],
];
const tagsOf = v =>
  String(v || '')
    .split(/[,;]/)
    .map(x => x.trim())
    .filter(Boolean);
const field = (path, label, val, type = 'text', hint = '') =>
  `<label class="f"${hint ? ` title="${esc(hint)}"` : ''}>${esc(label)}<input data-gxx="${esc(path)}" data-gxt="${type}" ${type === 'num' ? 'type="number" step="any"' : ''} value="${esc(val == null ? '' : val)}"></label>`;
const get = (w, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), w);
function set(w, path, v) {
  const P = path.split('.'),
    last = P.pop();
  let o = w;
  for (const k of P) o = o[k] = o[k] || {};
  if (v === undefined || v === '') delete o[last];
  else o[last] = v;
  // сравнение у названия и уровня (GCS), как в Y.set: поля требований и бонусов идут сюда, а без compare требование
  // «Уровень не ниже 14» проверялось как «не ниже 1»
  if (last === 'qualifier' && P.length && o.qualifier !== undefined && !o.compare)
    o.compare = P[P.length - 1] === 'name' || P[P.length - 1] === 'specialization' ? 'is' : 'at_least';
}
const drRows = w =>
  (w.dr || [])
    .map(
      (r, i) =>
        `<div class="gx-dr"><span class="gx-drp">${PARTS.map(
          ([c, n]) =>
            `<button type="button" class="gx-chip${(r.loc || []).includes(c) ? ' on' : ''}" data-gxdrloc="${i}|${c}" title="${n}">${n}</button>`
        ).join(
          ''
        )}</span><label class="f">СП<input type="number" data-gxdrn="${i}" value="${esc(r.n ?? 0)}"></label><label class="f">Вид<input data-gxdrs="${i}" value="${esc(r.spec || '')}" placeholder="любой"></label><button type="button" class="x" data-gxdrdel="${i}" title="Убрать строку">×</button></div>`
    )
    .join('');
const weaponRows = w =>
  (w.weapons || [])
    .map(
      (r, i) =>
        `<fieldset class="gx-wp"><legend>${esc(r.usage || 'Режим ' + (i + 1))} ${r.ranged ? '(дальний)' : '(ближний)'}<button type="button" class="x" data-gxwdel="${i}" title="Убрать режим">×</button></legend><div class="gx-row">${WFIELDS.filter(
          ([k]) => r.ranged || !['accuracy', 'range', 'rate_of_fire', 'shots', 'bulk', 'recoil'].includes(k)
        )
          .map(([k, n]) => field(`weapons.${i}.${k}`, n, r[k]))
          .join('')}</div></fieldset>`
    )
    .join('');
// k: t | s | p | e. Поля, общие для всех, + свои по виду; все необязательные
function html(k, w) {
  const out = [];
  const basics = [
    field(
      'name',
      'Название (английское, ключ записи)',
      w.name,
      'text',
      'По нему запись ищется в библиотеке и требованиях; русское имя — в «Подробнее»'
    ),
    field('reference', 'Ссылка на книгу', w.reference),
    field('tags', 'Категории (через запятую)', (w.tags || []).join(', '), 'tags'),
  ];
  if (k === 't') {
    basics.push(field('group', 'Группа', w.group));
    basics.push(field('base_points', 'Базовые очки', w.base_points, 'num', 'Цена без уровней и модификаторов'));
    if (w.can_level || w.points_per_level) basics.push(field('points_per_level', 'Очки за уровень', w.points_per_level, 'num'));
    else basics.push(`<label class="chk"><input type="checkbox" data-gxcl="1"><span>Сделать уровневой</span></label>`);
  }
  if (k === 's') {
    basics.push(field('points', 'Очки', w.points, 'num', 'Вложенные очки; уровень считается по таблице очков'));
    if (!w.tech) basics.push(field('difficulty', 'Сложность (атрибут/уровень)', w.difficulty, 'text', 'Например: dx/a, iq/h, ht/e'));
    else {
      basics.push(field('default.name', 'Техника от навыка', get(w, 'default.name')));
      basics.push(field('default.modifier', 'Поправка к навыку', get(w, 'default.modifier'), 'num'));
      basics.push(field('limit', 'Потолок над навыком', w.limit, 'num', 'На сколько выше навыка можно подняться'));
    }
  }
  if (k === 'p') {
    basics.push(field('points', 'Очки', w.points, 'num'));
    basics.push(field('difficulty', 'Сложность (h / vh)', w.difficulty));
    basics.push(field('college', 'Школы (через запятую)', (w.college || []).join(', '), 'tags'));
    basics.push(field('spell_class', 'Класс', w.spell_class));
    basics.push(field('casting_cost', 'Цена сотворения', w.casting_cost));
    basics.push(field('maintenance_cost', 'Содержание', w.maintenance_cost));
    basics.push(field('casting_time', 'Время сотворения', w.casting_time));
    basics.push(field('duration', 'Длительность', w.duration));
  }
  if (k === 'e') {
    basics.push(field('tl', 'ТУ', w.tl));
    basics.push(field('legality_class', 'КЗ (класс законности)', w.legality_class));
  }
  out.push(`<h4>Поля записи</h4><div class="gx-row gx-wrap">${basics.join('')}</div>`);
  if (k === 'e') {
    out.push(
      `<h4>СП и ЗБ</h4><div class="gx-drl">${drRows(w) || '<p class="muted small">Защиты нет. Добавь строку: выбери части тела, СП и (если нужно) вид урона.</p>'}</div><div class="row gap"><button type="button" class="btn ghost sm" data-gxdradd="1">+ СП на части тела</button>${field('db', 'ЗБ щита', w.db, 'num', 'Защитный бонус щита')}</div>`
    );
    out.push(
      `<h4>Оружие</h4><div class="gx-wl">${weaponRows(w) || '<p class="muted small">Оружия нет. Добавь режим атаки.</p>'}</div><div class="row gap"><button type="button" class="btn ghost sm" data-gxwadd="m">+ ближний режим</button><button type="button" class="btn ghost sm" data-gxwadd="r">+ дальний режим</button></div>`
    );
  }
  return out.join('');
}
// слушатели на корне окна правки (переживают перерисовку); redraw — перерисовать окно, cost — обновить цену
function attach(root, w, k, { redraw, cost }) {
  root.addEventListener('input', e => {
    const t = e.target,
      p = t.dataset && t.dataset.gxx;
    if (p) {
      const ty = t.dataset.gxt;
      let v = t.value;
      if (ty === 'num') v = v === '' ? undefined : Number(v);
      else if (ty === 'tags') v = tagsOf(v);
      if (ty === 'tags' && !v.length) v = undefined;
      set(w, p, v);
      if (/^weapons\.\d+\.damage$/.test(p) || p === 'base_points' || p === 'points_per_level' || p === 'points') cost();
      return;
    }
    if (t.dataset && t.dataset.gxdrn !== undefined) w.dr[Number(t.dataset.gxdrn)].n = Number(t.value) || 0;
    if (t.dataset && t.dataset.gxdrs !== undefined) {
      const r = w.dr[Number(t.dataset.gxdrs)];
      if (t.value.trim()) r.spec = t.value.trim();
      else delete r.spec;
    }
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.gxcl) {
      w.can_level = true;
      w.points_per_level = Number(w.base_points) || 0;
      w.base_points = 0;
      w.levels = 1;
      redraw();
    }
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.gxdradd) {
      (w.dr = w.dr || []).push({ loc: ['torso'], n: 1 });
      return redraw();
    }
    if (ds.gxdrdel !== undefined) {
      w.dr.splice(Number(ds.gxdrdel), 1);
      if (!w.dr.length) delete w.dr;
      return redraw();
    }
    if (ds.gxdrloc) {
      const [i, c] = ds.gxdrloc.split('|'),
        r = w.dr[Number(i)];
      r.loc = (r.loc || []).includes(c) ? r.loc.filter(x => x !== c) : [...(r.loc || []), c];
      return redraw();
    }
    if (ds.gxwadd) {
      (w.weapons = w.weapons || []).push(
        ds.gxwadd === 'r'
          ? {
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
            }
          : { usage: 'Удар', damage: 'sw cut', strength: '10', reach: '1', parry: '0', ranged: false }
      );
      return redraw();
    }
    if (ds.gxwdel !== undefined) {
      w.weapons.splice(Number(ds.gxwdel), 1);
      if (!w.weapons.length) delete w.weapons;
      return redraw();
    }
  });
}
// своя запись: пустая заготовка нужного вида, сразу окно правки (отмена убирает)
const BLANK = {
  t: () => ({ id: uid(), name: 'Своя черта', base_points: 0, tags: [], reference: '' }),
  s: () => ({ id: uid(), name: 'Свой навык', difficulty: 'iq/a', points: 1, tags: [], reference: '' }),
  p: () => ({ id: uid(), name: 'Свое заклинание', difficulty: 'h', points: 1, college: [], tags: [], reference: '' }),
  e: () => ({ id: uid(), name: 'Свой предмет', qty: 1, value: '0', weight: '0 lb', tags: [], reference: '' }),
};
const KIND = { t: 'traits', s: 'skills', p: 'spells', e: 'equip' };
function addCustom(S, c, k, save) {
  const d = c.data,
    rec = BLANK[k]();
  (d[KIND[k]] = d[KIND[k]] || []).push(rec);
  SysUi.get('gurps4').recEdit(S, c, k, rec, {
    isNew: true,
    big: true,
    onSave: () => save(),
    onCancel: () => {
      const L = d[KIND[k]],
        j = L.indexOf(rec);
      if (j >= 0) L.splice(j, 1);
      save();
    },
  });
}
const customBtn = k =>
  `<button type="button" class="btn ghost sm" data-gnew="${k}" title="Создать свою запись с нуля: все поля правятся, как в GMentor">Своя запись</button>`;
Object.assign(G, { addCustom, customBtn });
export { html, attach, addCustom, customBtn, drRows, set as setPath };
