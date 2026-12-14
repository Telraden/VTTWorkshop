import { HTM, esc, icoTag, sign, uid } from './util.js';
import { icoSrc } from './icons.js';
import { FOM2 } from './engine-fom2.js';
import { Tpl } from './sheet-layout.js';

import { S, CATS, P, B, C, D } from './sheet-widgets.js';
// FoM2: карточки атак и предметов, раскладка листа cardsTemplate (вынесено из sheet.js)
// VTT Workshop © Sardor Isakhodjaev
const sys = 'fom2';
const blockDefs = [
  ['hero', 'Шапка с портретом', 12, 6, 190, 70],
  ['texts', 'Все тексты', 12, 6, 190, 120],
  ['aspects', 'Аспекты', 12, 7, 190, 70],
  ['skills', 'Навыки (лестница)', 12, 10, 190, 120],
  ['stunts', 'Трюки', 12, 6, 190, 80],
  ['combat', 'Бой', 12, 6, 190, 60],
  ['magic', 'Магия', 12, 8, 190, 120],
  ['inv', 'Инвентарь', 12, 8, 190, 100],
  ['res', 'Ресурсы целиком', 12, 8, 190, 90],
  ['journal', 'Журнал', 12, 6, 190, 120],
];
blockDefs.forEach(([id, name, w, h, cw, ch]) =>
  Tpl.reg('fom2.' + id, {
    system: sys,
    group: 'Блоки',
    name,
    size: { w, h },
    csize: { w: cw, h: ch },
    frame: false,
    render: () => B[id](),
  })
);
const part = (id, name, size, csize, render, props = []) =>
  Tpl.reg('fom2.' + id, { system: sys, group: 'Части', name, size, csize, render, props });
part('name', 'Имя', { w: 8, h: 2 }, { w: 120, h: 14 }, () => P.name());
part('portrait', 'Портрет', { w: 3, h: 6 }, { w: 55, h: 70 }, () => P.portrait());
part('facts', 'Поля шапки', { w: 9, h: 3 }, { w: 130, h: 30 }, () => P.facts());
part('aspect', 'Один аспект', { w: 6, h: 2 }, { w: 190, h: 16 }, it => P.aspect(Number(it.p.i) || 0), [
  {
    k: 'i',
    l: 'Какой',
    t: 'select',
    o: [0, 1, 2, 3, 4].map(i => [i, ['Мое занятие', 'Маленький секрет', 'Связь', 'Прочее 1', 'Прочее 2'][i]]),
    d: 0,
  },
]);
part('skill', 'Один навык крупно', { w: 3, h: 2 }, { w: 60, h: 14 }, it => P.skill(it.p.name), [
  { k: 'name', l: 'Навык', t: 'text', d: 'Драка', hint: 'Название навыка как в системе' },
]);
part('skillsCompact', 'Навыки списком', { w: 4, h: 10 }, { w: 60, h: 105 }, () => `<h3>Навыки</h3>${P.skillsCompact()}`);
['phys', 'ment', 'mana'].forEach(k =>
  part('pool_' + k, { phys: 'Физический стресс', ment: 'Ментальный стресс', mana: 'Мана' }[k], { w: 4, h: 2 }, { w: 60, h: 20 }, () =>
    P.poolRes(k)
  )
);
part('armor', 'Броня', { w: 6, h: 3 }, { w: 90, h: 26 }, () => P.armor());
part('fate', 'Жетоны судьбы', { w: 4, h: 2 }, { w: 60, h: 20 }, () => P.fate());
part('cons', 'Последствия', { w: 6, h: 4 }, { w: 120, h: 32 }, () => P.cons());
part('wealth', 'Богатство', { w: 6, h: 2 }, { w: 120, h: 18 }, () => P.wealth());
part('rest', 'Кнопки отдыха', { w: 6, h: 1 }, { w: 90, h: 10 }, () => P.rest());
part('rolls', 'Последние броски', { w: 6, h: 4 }, { w: 90, h: 40 }, () => P.rolls());
part('story', 'Один текст', { w: 12, h: 6 }, { w: 190, h: 277 }, it => P.story(it.p.text), [
  { k: 'text', l: 'Раздел', t: 'text', d: 'Биография', hint: 'Название раздела из вкладки «Backstory»' },
]);
part(
  'attacks',
  'Оружие или заклинания',
  { w: 6, h: 5 },
  { w: 190, h: 60 },
  it => `<h3>${esc(it.p.label || 'Атаки')}</h3>${P.attacks(it.p.filter || 'weapons', Number(it.p.rows) || 6)}`,
  [
    { k: 'label', l: 'Подпись', t: 'text', d: 'Оружие' },
    {
      k: 'filter',
      l: 'Что показывать',
      t: 'select',
      o: [
        ['weapons', 'Оружие'],
        ['spells', 'Все заклинания'],
        ['all', 'Все'],
        ['Разрушение', 'Разрушение'],
        ['Восстановление', 'Восстановление'],
        ['Изменения', 'Изменения'],
        ['Мистицизм', 'Мистицизм'],
        ['Иллюзии', 'Иллюзии'],
        ['Призывание', 'Призывание'],
      ],
      d: 'weapons',
    },
    { k: 'rows', l: 'Строк в пустом бланке', t: 'number', d: 6 },
  ]
);
part(
  'items',
  'Предметы',
  { w: 6, h: 5 },
  { w: 190, h: 60 },
  it => `<h3>${esc(it.p.label || 'Предметы')}</h3>${P.items(it.p.cat || 'all', Number(it.p.rows) || 8)}`,
  [
    { k: 'label', l: 'Подпись', t: 'text', d: 'Предметы' },
    { k: 'cat', l: 'Раздел', t: 'select', o: [['all', 'Все'], ...CATS.map(c => [c, c])], d: 'all' },
    { k: 'rows', l: 'Строк в пустом бланке', t: 'number', d: 8 },
  ]
);

// карточка для печати (оружие, заклинание, предмет, трюк)
part(
  'card',
  'Карточка',
  { w: 3, h: 6 },
  { w: 63, h: 88 },
  it => {
    const p = it.p,
      src = p.src || 'attack';
    if (src === 'stunt') {
      const s = FOM2.allStunts(S, D).find(x => x.name === p.ref);
      if (!s) return '<p class="muted">Трюк не найден</p>';
      return HTM`<div class="pcard"><div class="pc-kind">Трюк${s.source === 'race' ? ' народа' : ''}</div><h3>${esc(s.name)}</h3>\
        <p>${esc(s.text)}</p><div class="pc-foot">${esc(C.name || '')}</div></div>`;
    }
    const a = (src === 'item' ? C.items : C.attacks || []).find(x => x.id === p.ref);
    if (!a) return '<p class="muted">Не найдено</p>';
    if (src === 'item')
      return HTM`<div class="pcard">${a.icon ? icoTag(icoSrc(a.icon), 'pc-ico') : ''}<div class="pc-kind">${esc(a.cat || 'Предмет')}</div>\
        <h3>${esc(a.name)}</h3><div class="tags">${a.kind ? `<span class="badge">${esc(a.kind)}</span>` : ''}${a.mat ? `<span class="badge">${esc(a.mat)}</span>` : ''}\
        ${a.rating ? `<span class="badge">рейтинг ${esc(a.rating)}</span>` : ''}${
          (a.qty || 1) !== 1 ? `<span class="badge">×${a.qty}</span>` : ''
        }\
        </div>${a.note ? `<p>${esc(a.note)}</p>` : ''}<div \
        class="pc-foot">${esc(C.name || '')}</div>\
        </div>`;
    const v = FOM2.skills(S, D),
      tot = (v[a.skill] || 0) + (Number(a.bonus) || 0),
      sp = S.magic.schools.includes(a.skill);
    return HTM`<div class="pcard">${
      a.icon ? icoTag(icoSrc(a.icon), 'pc-ico') : ''
    }<div class="pc-kind">${sp ? 'Заклинание · ' + esc(a.skill) : 'Оружие'}</div>\
      <h3>${esc(a.name)}</h3>
    <div class="pc-stats"><span><b>${sign(tot)}</b><small>${esc(a.skill)}</small></span>${
      sp ? `<span><b>${FOM2.manaCost(S, D, a)}</b><small>мана</small></span>` : ''
    }${a.rating ? `<span><b>${a.rating}</b><small>рейтинг</small></span>` : ''}</div>
    ${
      a.eff ? `<div class="tags"><span class="badge">${esc(a.eff)}</span></div>` : ''
    }${a.note ? `<p>${esc(a.note)}</p>` : ''}<div class="pc-foot">${esc(C.name || '')}</div>\
      </div>`;
  },
  [
    {
      k: 'src',
      l: 'Что',
      t: 'select',
      o: [
        ['attack', 'Оружие или заклинание'],
        ['item', 'Предмет'],
        ['stunt', 'Трюк'],
      ],
      d: 'attack',
    },
    { k: 'ref', l: 'Название или id', t: 'text', d: '' },
  ]
);
// набор карточек 3×3 на A4 для печати и нарезки
export function cardsTemplate(kinds) {
  const list = [];
  if (kinds.includes('spells')) (C.attacks || []).filter(a => S.magic.schools.includes(a.skill)).forEach(a => list.push(['attack', a.id]));
  if (kinds.includes('weapons'))
    (C.attacks || []).filter(a => !S.magic.schools.includes(a.skill)).forEach(a => list.push(['attack', a.id]));
  if (kinds.includes('items')) (C.items || []).filter(i => i.cat !== 'Оружие').forEach(a => list.push(['item', a.id]));
  if (kinds.includes('stunts')) FOM2.allStunts(S, D).forEach(s => list.push(['stunt', s.name]));
  const W = 63,
    H = 88,
    g = 3,
    x0 = (210 - 3 * W - 2 * g) / 2,
    y0 = (297 - 3 * H - 2 * g) / 2,
    pages = [];
  list.forEach(([src, ref], i) => {
    const n = i % 9;
    if (!n) pages.push({ id: uid(), title: 'Карточки ' + (pages.length + 1), items: [] });
    pages[pages.length - 1].items.push({
      id: uid(),
      type: 'fom2.card',
      x: x0 + (n % 3) * (W + g),
      y: y0 + Math.floor(n / 3) * (H + g),
      w: W,
      h: H,
      p: { src, ref, frame: true },
    });
  });
  return {
    id: 'cards',
    name: 'Карточки',
    kind: 'print',
    mode: 'canvas',
    pz: 72,
    page: { w: 210, h: 297, m: 5 },
    pages,
    count: list.length,
  };
}
