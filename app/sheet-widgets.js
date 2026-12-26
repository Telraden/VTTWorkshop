import { HTM, esc, icoTag, icon, portraitHtml, rollLog, sign } from './util.js';
import { icoSrc } from './icons.js';
import { FOM2 } from './engine-fom2.js';

import { Campaign } from './campaign.js';
import { RichEdit } from './rich-edit.js';
// FoM2: общее состояние листа и словарь виджетов (части P и целые блоки B), вынесено из sheet.js
// VTT Workshop © Sardor Isakhodjaev
export let S,
  C,
  D,
  save,
  rerender,
  blank = false;
export const openSet = new Set();
export const ICON = x => {
  const v = x && ((C && C.iconMap && C.iconMap['skill:' + x.name]) || x.icon);
  const img = v ? icoTag(icoSrc(v)) : '';
  return editing && !blank && x && x.name
    ? `<button type="button" class="ico-pick" data-icop="skill|${esc(x.name)}" data-tip="Сменить иконку">${img || '+'}</button>`
    : img;
};
// значок по умолчанию: если своего нет, подбирается по словам в названии, виде и эффекте (подсказки — в пакете системы, iconHints);
// у трюка — значок его навыка. Свой значок, поставленный игроком, всегда важнее.
export const hintIcon = x => {
  if (!x || x.icon) return (x && x.icon) || '';
  const t = [x.kind, x.name, x.eff, x.cat].filter(Boolean).join(' ').toLowerCase(),
    // ключ с точкой на конце — целое слово с коротким окончанием («лук.» подходит к «лук», «луки», но не к «луковый»)
    hit = k =>
      k.endsWith('.')
        ? new RegExp('(^|[^а-яa-z])' + k.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[а-я]{0,2}($|[^а-яa-z])').test(t)
        : t.includes(k),
    H = S.iconHints || [],
    // у предмета сначала ищется само слово-предмет («зелье исцеления» — зелье, а не заклинание исцеления)
    h = (x.cat && H.find(([keys]) => keys.some(k => k.endsWith('.') && hit(k)))) || H.find(([keys]) => keys.some(hit));
  if (h) return h[1];
  const sk = x.skill && S.skills.find(k => k.name === x.skill);
  return (sk && sk.icon) || '';
};
export const IMG = (v, kind, id, cls = 'ico') => {
  const img = v ? `<img class="${cls}" src="${icoSrc(v)}" alt="">` : '';
  return editing && !blank && kind
    ? `<button type="button" class="ico-pick" data-icop="${kind}|${id}" data-tip="Сменить иконку">${img || '+'}</button>`
    : img;
};
export const CATS = ['Оружие', 'Доспехи', 'Одежда', 'Инструменты', 'Зелья и свитки', 'Прочее'];
// поле PDF: t — строка, m — многострочное, c — галочка
export const ff = (kind, name, value = '') => ` data-ff="${kind}" data-fn="${esc(name)}" data-fv="${esc(value)}"`;
export const line = (name, cls = '') => `<span class="ffl ${cls}"${ff('t', name)}></span>`;
export const box = (name, h = 3) => `<div class="ffb" style="height:${h}em"${ff('m', name)}></div>`;

export let editing = false;
export const ED = () => editing && !blank;
export function bind(sys, c, saveFn, rer, isBlank) {
  S = sys;
  C = c;
  D = c.data;
  save = saveFn || (() => {});
  rerender = rer || (() => {});
  blank = !!isBlank;
  Campaign.bind(sys, c, save, blank);
}
export function vals() {
  return FOM2.values(S, C);
}
export function pool(k, max) {
  if (blank)
    return `<div class="pool">${Array.from({ length: max }, (_, i) => `<span class="pip box"${ff('c', k + '_' + (i + 1))}></span>`).join(
      ''
    )}</div>`;
  const used = Math.min(max, (D.tracks[k] || []).filter(Boolean).length),
    mana = k === 'mana',
    lit = mana ? max - used : used;
  return HTM`<div class="pool" data-pool="${k}" data-max="${max}"><button type="button" class="pb" data-pd="-1" ${lit ? '' : 'disabled'}>−</button>${Array.from(
    { length: max },
    (_, i) =>
      HTM`<button type="button" class="pip${mana ? ' mana' : ''}${i < lit ? ' on' : ''}" data-pn="${i + 1}"${ff('c', k + '_' + (i + 1), i < lit ? 1 : '')}>${i + 1}\
        </button>`
  ).join('')}\
    <button \
    type="button" class="pb" data-pd="1" ${lit < max ? '' : 'disabled'}>+</button>\
    </div>`;
}
export function setPool(k, max, t) {
  const mana = k === 'mana';
  t = Math.max(0, Math.min(max, t));
  const used = mana ? max - t : t;
  D.tracks[k] = Array.from({ length: max }, (_, i) => (i < used ? 1 : 0));
}
export const ctx = () => ({ sys: S, c: C, blank, vals, pool });

// ---------- части ----------
export const P = {
  name: () =>
    blank
      ? `<div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>`
      : ED()
        ? `<input class="ed-in ed-h1" data-ed="name" value="${esc(C.name || '')}" placeholder="Имя">`
        : `<h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>`,
  portrait: () =>
    blank
      ? `<div class="portrait empty"><span>Портрет</span></div>`
      : HTM`<div class="portrait" data-act="portrait">${portraitHtml(C, 'Портрет')}\
        </div>`,
  facts: () =>
    blank
      ? `<div class="facts">${(C.facts || []).map(f => `<div class="fact"><b>${esc(f.k)}</b>${line('fact_' + f.k)}</div>`).join('')}</div>`
      : ED()
        ? HTM`<div class="facts ed">${(C.facts || [])
            .map(
              (f, i) =>
                HTM`<div class="fact"><input class="ed-in ed-k" data-edfk="${i}" value="${esc(f.k)}"><input class="ed-in" data-edfv="${i}" value="${esc(f.v || '')}">\
                  <button type="button" class="x" data-edfdel="${i}" data-tip="Убрать поле" aria-label="Убрать поле">×</button></div>`
            )
            .join('')}\
          <button \
          type="button" class="btn ghost sm" data-edfadd="1">${icon('plus')}Поле</button>\
          </div>`
        : `<div class="facts">${(C.facts || [])
            .filter(f => f.v)
            .map(f => `<div class="fact"><b>${esc(f.k)}</b>${esc(f.v)}</div>`)
            .join('')}</div>`,
  aspect: i => {
    const a = D.aspects[i];
    if (!a) return '';
    return blank
      ? HTM`<div class="aspect"><div class="k">${esc(a.slot)}</div><div class="v">${line('aspect_' + i)}${box('aspect_note_' + i, 2)}</div>\
        </div>`
      : ED()
        ? HTM`<div class="aspect"><div class="k">${esc(a.slot)}</div><div class="v"><input class="ed-in" data-edasp="${i}" value="${esc(a.name || '')}" placeholder="Аспект">\
          <textarea class="ed-in" data-edaspn="${i}" rows="2" placeholder="Пояснение">${esc(a.note || '')}</textarea></div>\
          </div>`
        : HTM`<div class="aspect"><div class="k">${esc(a.slot)}</div><div class="v">${esc(a.name || '—')}${a.note ? `<span class="n">${esc(a.note)}</span>` : ''}</div>${
            a.name
              ? HTM`<div class="asp-act"><button type="button" class="btn ghost sm ico-lead" data-ainv="${i}" data-tip="Потратить жетон: +2 к последнему броску или переброс">${icon('u-aspect')}Призвать</button>\
                <button type="button" class="btn ghost sm ico-lead" data-acomp="${i}">${icon('u-fate-point')}Навязать +1</button>\
                </div>`
              : ''
          }\
          </div>`;
  },
  skill: name => {
    const s = S.skills.find(x => x.name === name);
    if (!s) return '<p class="muted">Навык не выбран</p>';
    const v = blank ? null : FOM2.skills(S, D)[name] || 0;
    return HTM`<div class="skill-big">${ICON(s)}<b>${esc(s.name)}</b>${
      blank ? line('skill_' + s.name, 'num') : `<button type="button" class="roll" data-roll="${esc(s.name)}">${sign(v)}</button>`
    }\
      </div>`;
  },
  skillsCompact: () => {
    if (blank)
      return HTM`<div class="sk-compact">${S.skills
        .map(s => `<div class="skc">${ICON(s)}<span>${esc(s.name)}</span>${line('skill_' + s.name, 'num')}</div>`)
        .join('')}\
        </div>`;
    const v = FOM2.skills(S, D);
    return HTM`<div class="sk-compact">${[...S.skills]
      .sort((a, b) => v[b.name] - v[a.name] || a.name.localeCompare(b.name))
      .map(
        s =>
          HTM`<div class="skc${v[s.name] ? '' : ' zero'}">${ICON(s)}<span>${esc(s.name)}</span><button type="button" class="roll sm" data-roll="${esc(s.name)}" data-tip="${esc(FOM2.tip(FOM2.explain(S, D, { skill: s.name })))}\
            ">${sign(v[s.name])}</button>\
            </div>`
      )
      .join('')}\
      </div>`;
  },
  poolRes: k => {
    const R = FOM2.resources(S, D);
    const r = R[k];
    if (!r) return '';
    return HTM`<h3>${r.name}${
      blank ? '' : ` <small class="muted tipd" data-tip="${esc(FOM2.tip(FOM2.explain(S, D, { res: k })))}">${r.max}</small>`
    }\
      </h3>${pool(k, blank ? 6 : r.max)}`;
  },
  armor: () => {
    if (blank)
      return `<h3>Броня</h3><div class="row"><span>Доспех</span>${pool('armorP', 4)}</div><div class="row"><span>Прочее</span>${pool('armorX', 4)}</div>`;
    const ef = FOM2.effects(S, D),
      armorPts = Math.max(0, ...(C.items || []).filter(i => i.cat === 'Доспехи').map(i => Number(i.rating) || 0), 0);
    return HTM`<h3>Броня</h3><div class="row gap"><span>Физическая (доспех)</span>${armorPts ? pool('armorP', armorPts) : '<span class="muted small">нет доспеха</span>'}</div>${Object.entries(
      ef.armor
    )
      .map(
        ([k, n]) =>
          HTM`<div class="row"><span>${
            { phys: 'Физическая (народ)', magic: 'Магическая (народ)', fire: 'От огня', cold: 'От холода', poison: 'От яда' }[k] || k
          }\
            </span>${pool('ar_' + k, n)}</div>`
      )
      .join('')}`;
  },
  fate: () => {
    if (blank)
      return `<h3>Жетоны судьбы</h3><div class="row gap"><span>Сейчас</span>${line('fate', 'num')}<span>Обновление</span>${line('refresh', 'num')}</div>`;
    if (D.fate == null) D.fate = FOM2.refresh(S, D);
    return HTM`<h3>Жетоны судьбы</h3><div class="fate"><button type="button" class="pb" data-fate="-1">−</button><output${ff('t', 'fate', D.fate)}>${D.fate}</output>\
      <button type="button" class="pb" data-fate="1">+</button><span class="muted tipd" data-tip="${esc(FOM2.tip(FOM2.explain(S, D, { refresh: 1 })))}">обновление \
      ${FOM2.refresh(S, D)}</span>\
      </div>`;
  },
  cons: () =>
    blank
      ? HTM`<h3>Последствия</h3>${S.consequences
          .map(q => `<label class="row"><span>${q.name} (${q.value})</span>${line('cons_' + q.id)}</label>`)
          .join('')}`
      : HTM`<h3>Последствия</h3>${S.consequences
          .map(q => {
            const v = D.cons[q.id] || '',
              heal = (D.consHeal || {})[q.id];
            return HTM`<div class="cons-row${v ? ' busy' : ''}"><label class="row"><span>${q.name} (${q.value})</span><input data-cons="${q.id}" value="${esc(v)}" placeholder="Впиши последствие"${ff('t', 'cons_' + q.id, v)}\
              >\
              </label>
      ${
        v
          ? HTM`<div class="cons-act"><label class="chk"><input type="checkbox" data-heal="${q.id}"${heal ? ' checked' : ''}>\
            <span>Лечится</span></label>
        <select data-healsk="${q.id}" data-tip="Чем лечить" aria-label="Чем лечить">${S.skills
          .map(s => `<option${s.name === ((D.consSkill || {})[q.id] || 'Восстановление') ? ' selected' : ''}>${esc(s.name)}</option>`)
          .join('')}\
            </select>
        \
            <label class="chk">\
            <input type="checkbox" data-healself="${q.id}"${(D.consSelf || {})[q.id] ? ' checked' : ''}><span>на себя</span>\
            </label>
        <button type="button" class="btn ghost sm ico-lead" data-healroll="${q.id}">${icon('u-heal')}Бросок лечения</button>\
            <button type="button" class="x" data-consclear="${q.id}" data-tip="Снять последствие" aria-label="Снять последствие">×</button>\
            </div>`
          : ''
      }\
              </div>`;
          })
          .join('')}\
        <p \
        class="muted small">Лечение — преодоление со сложностью, равной емкости последствия; на себя сложнее на +2.</p>`,
  rest: () =>
    blank
      ? ''
      : HTM`<div class="row gap"><button type="button" class="btn ico-lead" data-act="rest">${icon('u-refresh-points')}Передышка</button><button type="button" class="btn ghost" data-act="session">Новая \
        сессия</button>\
        </div>`,
  rolls: () =>
    blank
      ? ''
      : HTM`<h3>Последние броски</h3>${
          rollLog.length
            ? `<ul class="log">${rollLog.map(r => `<li>${r.t} · ${esc(r.title)}: <b>${sign(r.total)}</b></li>`).join('')}</ul>`
            : '<p class="muted">Бросков еще не было.</p>'
        }`,
  wealth: () => {
    if (blank)
      return `<h3>Богатство</h3><div class="row gap"><span>Оружие до</span>${line('w_weapon', 'num')}<span>Доспехи до</span>${line('w_armor', 'num')}</div>`;
    const w = FOM2.wealth(S, D);
    return HTM`<h3>Богатство</h3><p>${esc(w.skill)} ${sign(w.val)}: оружие до рейтинга <b>${w.weapon}</b>, доспехи до <b>${w.armor}</b>. Инструменты: ${esc(w.tools)}\
      .</p>`;
  },
  story: id => {
    const t = (C.texts || []).find(x => x.id === id || x.title === id) || (C.texts || [])[0];
    if (blank) return `<h3>${esc(t ? t.title : 'История')}</h3>${box('text_' + (t ? t.title : 'story'), 20)}`;
    return t
      ? `<h3>${esc(t.title)}</h3><div class="story-body">${t.html || '<p class="muted">Здесь появится текст из вкладки «Backstory».</p>'}</div>`
      : '<p class="muted">Нет текстов.</p>';
  },
  attacks: (filter, rows) => {
    const l = (C.attacks || []).filter(a =>
      filter === 'all'
        ? true
        : filter === 'weapons'
          ? !S.magic.schools.includes(a.skill)
          : filter === 'spells'
            ? S.magic.schools.includes(a.skill)
            : a.skill === filter
    );
    if (blank)
      return HTM`<table class="blank-t"><thead><tr><th>Название</th><th>Навык</th><th>${filter === 'weapons' ? 'Рейтинг' : 'Мана'}</th>\
        <th>Эффект</th></tr></thead><tbody>${Array.from(
          { length: rows || 6 },
          (_, i) =>
            HTM`<tr><td>${line('atk_' + filter + '_' + i + '_n')}</td><td>${line('atk_' + filter + '_' + i + '_s')}</td><td>${line('atk_' + filter + '_' + i + '_r', 'num')}\
              </td>\
              <td>${line('atk_' + filter + '_' + i + '_e')}</td></tr>`
        ).join('')}\
        </tbody>\
        </table>`;
    return `<div class="list">${l.map(atkCard).join('') || '<p class="muted">Атак пока нет. Добавь оружие во вкладке «Создание».</p>'}</div>`;
  },
  items: (cat, rows) => {
    if (blank)
      return HTM`<table class="blank-t"><thead><tr><th>Предмет</th><th>Рейтинг</th><th>Кол-во</th></tr></thead><tbody>${Array.from(
        { length: rows || 8 },
        (_, i) =>
          HTM`<tr><td>${line('item_' + cat + '_' + i)}</td><td>${line('item_' + cat + '_' + i + '_r', 'num')}</td><td>${line('item_' + cat + '_' + i + '_q', 'num')}\
            </td>\
            </tr>`
      ).join('')}\
        </tbody>\
        </table>`;
    const l = (C.items || []).filter(i => cat === 'all' || (CATS.includes(i.cat) ? i.cat : 'Прочее') === cat);
    return `<div class="list">${l.map(itemCard).join('') || '<p class="muted">Предметов пока нет. Добавь их во вкладке «Создание».</p>'}</div>`;
  },
};

// ---------- целые блоки ----------
export const B = {
  hero: () => `<section class="blk hero">${P.portrait()}<div>${P.name()}${P.facts()}</div></section>`,
  texts: () =>
    blank
      ? (C.texts || []).map(t => `<section class="blk">${P.story(t.id)}</section>`).join('')
      : ED()
        ? (C.texts || [])
            .map(
              t =>
                HTM`<section class="blk story"><input class="ed-in ed-tt" data-edtt="${t.id}" value="${esc(t.title)}">${RichEdit.bar({ h: 'h3', keys: ['ol', 'chk', 'table'] })}<div class="story-body ed-rich rx" data-rx="" contenteditable="true" \
                  spellcheck="true" lang="ru" data-edtx="${t.id}">${t.html || '<p></p>'}</div>\
                  </section>`
            )
            .join('')
        : (C.texts || [])
            .map(
              t =>
                HTM`<details class="blk story"><summary>${esc(t.title)}</summary><div class="story-body">${
                  t.html || '<p class="muted">Здесь появится текст из вкладки «Backstory».</p>'
                }</div>\
                  </details>`
            )
            .join(''),
  aspects: () => `<section class="blk"><h2>Аспекты</h2>${D.aspects.map((a, i) => P.aspect(i)).join('')}</section>`,
  skills: () => {
    if (blank) return `<section class="blk"><h2>Навыки</h2>${P.skillsCompact()}</section>`;
    const v = FOM2.skills(S, D),
      rows = [6, 5, 4, 3, 2, 1, 0];
    if (ED())
      return HTM`<section class="blk"><h2>Навыки</h2><p class="muted">Ручная правка поверх правил. Основное распределение — во вкладке «Создание».</p>\
        <div class="ed-sk">${S.skills
          .map(s => {
            const m = Number((D.manual || {})[s.name]) || 0;
            return HTM`<div class="ed-skr">${ICON(s)}<span>${esc(s.name)}</span><b>${sign(v[s.name] || 0)}</b><span class="stepper">\
              <button type="button" data-edadj="${esc(s.name)}|-1">−</button><small>${m ? sign(m) : '·'}</small><button type="button" data-edadj="${esc(s.name)}|1">+</button>\
              </span></div>`;
          })
          .join('')}\
        </div>\
        </section>`;
    return HTM`<section class="blk"><h2>Навыки</h2>${rows
      .map(n => {
        const l = S.skills.filter(s => v[s.name] === n);
        if (!l.length) return '';
        return HTM`<h3 class="lvl">${sign(n)} ${S.ladder[n] || ''}</h3><div class="list">${l
          .map(
            s =>
              HTM`<details class="card${n === 0 ? ' zero' : ''}"><summary><span class="nm">${ICON(s)}${esc(s.name)}</span><button type="button" class="roll" data-roll="${esc(s.name)}\
                " \
                data-tip="${esc(FOM2.tip(FOM2.explain(S, D, { skill: s.name })))}">${sign(n)}</button>\
                </summary>
        <div class="cbody">${
          s.info
            ? `<p>${esc(s.info.intro)}</p>${(s.info.acts || [])
                .map(([a, t]) => `<p><b>${esc(a)}.</b> ${esc(t)}</p>`)
                .join('')}${s.info.extra ? `<p>${esc(s.info.extra)}</p>` : ''}`
            : ''
        }</div>\
                </details>`
          )
          .join('')}\
          </div>`;
      })
      .join('')}\
      </section>`;
  },
  stunts: () => {
    if (blank)
      return `<section class="blk"><h2>Трюки</h2>${Array.from(
        { length: 5 },
        (_, i) => `<div class="stunt">${line('stunt_' + i)}${box('stunt_text_' + i, 2.5)}</div>`
      ).join('')}</section>`;
    if (ED()) {
      const own = D.stunts || [],
        other = FOM2.allStunts(S, D).filter(x => !own.includes(x));
      return HTM`<section class="blk"><h2>Трюки</h2>${own
        .map(
          (x, i) =>
            HTM`<div class="stunt ed"><div class="row gap">${IMG(x.icon, 'stunt', i)}<input class="ed-in" data-edst="${i}" value="${esc(x.name)}" placeholder="Название">\
              </div><textarea class="ed-in" data-edstt="${i}" rows="3" placeholder="Что дает">${esc(x.text || '')}</textarea>\
              <button type="button" class="btn ghost sm" data-edstdel="${i}">${icon('delete')}Убрать</button></div>`
        )
        .join('')}\
        <button \
        type="button" class="btn ghost sm" data-edstadd="1">${icon('plus')}Свой трюк</button>${
          other.length
            ? `<p class="muted">Трюки народа и из пакетов меняются во вкладке «Создание» и в «Выборах»: ${other.map(x => esc(x.name)).join(', ')}.</p>`
            : ''
        }\
        </section>`;
    }
    const l = FOM2.allStunts(S, D);
    return HTM`<section class="blk"><h2>Трюки</h2>${
      l
        .map(
          s =>
            HTM`<div class="stunt"><h3>${stuntIcon(s) ? icoTag(icoSrc(stuntIcon(s))) : ''}${esc(s.name)}${
              s.source === 'race' ? ' <span class="badge">народ</span>' : ''
            }</h3>\
              <p>${esc(s.text)}</p></div>`
        )
        .join('') ||
      '<p class="muted empty">Трюков пока нет. <button type="button" class="btn ghost sm" data-wzgo="stunts">Выбрать в «Создании»</button></p>'
    }\
      <p \
      class="muted">Обновление: ${FOM2.refresh(S, D)}</p>\
      </section>`;
  },
  combat: () =>
    `<section class="blk"><h2>Бой</h2>${P.attacks('weapons')}${
      blank ? '' : '<button type="button" class="btn ico-lead" data-add="weapon">' + icon('u-weapon') + 'Добавить оружие</button>'
    }</section>`,
  magic: () => {
    if (blank) return `<section class="blk"><h2>Магия</h2>${P.attacks('spells', 10)}</section>`;
    return HTM`<section class="blk"><h2>Магия</h2><label class="inline">Доспех на мне <select data-armorw>${S.magic.armorWeights
      .map(w => `<option value="${w.id}"${Number(D.armorWeight) === w.id ? ' selected' : ''}>${w.name}</option>`)
      .join('')}\
      </select>\
      </label>
      ${S.magic.schools
        .map(sc => {
          const l = (C.attacks || []).filter(a => a.skill === sc);
          if (!l.length) return '';
          return HTM`<h3 class="lvl">${S.schoolIcons && S.schoolIcons[sc] ? icoTag(S.schoolIcons[sc], 'sci') : ''}${esc(sc)}\
            </h3>\
            <div class="list">${l.map(atkCard).join('')}</div>`;
        })
        .join('')}\
      
      \
      <button type="button" class="btn ico-lead" data-add="spell">${icon('u-spellbook')}Добавить заклинание</button>\
      </section>`;
  },
  inv: () =>
    blank
      ? `<section class="blk"><h2>Инвентарь</h2>${P.items('all', 12)}</section>`
      : `<section class="blk"><h2>Инвентарь</h2>${CATS.map(cat => {
          const l = (C.items || []).filter(i => (CATS.includes(i.cat) ? i.cat : 'Прочее') === cat);
          if (!l.length) return '';
          return `<h3 class="lvl">${cat}</h3><div class="list">${l.map(itemCard).join('')}</div>`;
        }).join('')}<button type="button" class="btn ico-lead" data-add="item">${icon('u-inventory')}Добавить предмет</button></section>`,
  res: () =>
    HTM`<section class="blk"><h2>Ресурсы</h2><div class="grid2">${['phys', 'ment', 'mana']
      .map(k => `<div class="card pad">${P.poolRes(k)}</div>`)
      .join('')}<div class="card pad">${P.armor()}</div>\
      <div class="card pad">${P.fate()}</div><div class="card pad">${P.cons()}</div></div>${P.rest()}</section>`,
  journal: () =>
    blank
      ? `<section class="blk"><h2>Журнал</h2>${box('journal', 25)}</section>`
      : HTM`<section class="blk"><h2>Журнал</h2><div class="jbook">${
          (C.journal || [])
            .map(
              n =>
                HTM`<article class="jentry" data-jid="${n.id}"><header><input class="jt" data-j="title" value="${esc(n.title)}" placeholder="Заголовок">\
                  <input class="jd" data-j="date" value="${esc(n.date)}" placeholder="Дата"><button type="button" class="x" data-jdel="${n.id}" data-tip="Вырвать страницу" aria-label="Вырвать страницу">×</button>\
                  </header>${Campaign.jEd(n, 'data-j="text"', 'Что случилось…', 'journal_' + n.id)}</article>`
            )
            .join('') || '<p class="muted">Чистые страницы.</p>'
        }\
        </div>\
        <button type="button" class="btn ico-lead" data-add="journal">${icon('u-notes')}Новая запись</button></section>`,
};

// значок трюка: свой, иначе значок навыка, который назван в тексте трюка
export const stuntIcon = x => {
  if (x.icon) return x.icon;
  const low = ((x.skill || '') + ' ' + (x.text || '')).toLowerCase(),
    sk = S.skills.find(k => low.includes(k.name.toLowerCase().slice(0, Math.max(4, k.name.length - 1))));
  return (sk && sk.icon) || '';
};
export function atkCard(a) {
  const v = FOM2.skills(S, D),
    tot = (v[a.skill] || 0) + (Number(a.bonus) || 0),
    sp = S.magic.schools.includes(a.skill),
    cost = FOM2.manaCost(S, D, a);
  return HTM`<details class="card" data-aid="${a.id}"><summary><span class="nm">${IMG(hintIcon(a), 'atk', a.id)}${esc(a.name)}</span>${
    sp
      ? `<span class="chip mana tipd" data-tip="${esc(FOM2.tip(FOM2.explain(S, D, { mana: a })))}">мана ${cost}</span>`
      : a.rating
        ? `<span class="chip">рейтинг ${a.rating}</span>`
        : ''
  }\
    <button \
    type="button" class="roll" data-aroll="${a.id}">${sign(tot)}</button>\
    </summary>
    <div class="cbody"><div class="tags"><span class="badge">${esc(a.skill)} ${sign(tot)}</span>${a.eff ? `<span class="badge m">${esc(a.eff)}</span>` : ''}\
    ${a.kind ? `<span class="badge">${esc(a.kind)}</span>` : ''}${a.mat ? `<span class="badge m">${esc(a.mat)}</span>` : ''}</div>${a.note ? `<p>${esc(a.note)}</p>` : ''}\
    
    \
    <div class="edit">\
    <label>Название<input data-a="name" value="${esc(a.name)}"></label><label>${sp ? 'Школа магии' : 'Навык'}<select data-a="skill">${S.skills
      // заклинание — только школы магии; атака — только обычные навыки
      .filter(s => s.name === a.skill || S.magic.schools.includes(s.name) === sp)
      .map(s => `<option${s.name === a.skill ? ' selected' : ''}>${esc(s.name)}</option>`)
      .join('')}\
    </select>\
    </label>
    <div class="grid3"><label>Бонус<input type="number" data-a="bonus" value="${a.bonus || 0}"></label>\
    <label>Рейтинг<input type="number" data-a="rating" value="${a.rating || 0}"></label><label>Мана<input type="number" data-a="mana" value="${a.mana || 0}\
    ">\
    </label></div>
    <label>Эффект<input data-a="eff" value="${esc(a.eff || '')}"></label><label>Вид<input data-a="kind" value="${esc(a.kind || '')}">\
    </label><label>Материал<input data-a="mat" value="${esc(a.mat || '')}"></label><label>Описание<textarea data-a="note" rows="2">${esc(a.note || '')}</textarea>\
    </label>
    <button type="button" class="btn ghost" data-adel="${a.id}">Удалить</button></div></div></details>`;
}
export function itemCard(i) {
  return HTM`<details class="card" data-iid="${i.id}"><summary><span class="nm">${IMG(hintIcon(i), 'item', i.id)}${esc(i.name)}</span>${
    (i.qty || 1) !== 1 ? `<span class="chip">×${i.qty}</span>` : i.rating ? `<span class="chip">рейтинг ${i.rating}</span>` : ''
  }\
    </summary>
    \
    <div class="cbody">\
    <div class="tags">${i.kind ? `<span class="badge">${esc(i.kind)}</span>` : ''}${i.mat ? `<span class="badge m">${esc(i.mat)}</span>` : ''}</div>${i.note ? `<p>${esc(i.note)}</p>` : ''}\
    
    \
    <div class="edit">\
    <label>Название<input data-i="name" value="${esc(i.name)}"></label><div class="grid3"><label>Раздел<select data-i="cat">${CATS.map(
      x => `<option${x === i.cat ? ' selected' : ''}>${x}</option>`
    ).join('')}\
    </select>\
    </label><label>Рейтинг<input data-i="rating" value="${esc(i.rating ?? '')}"></label><label>Кол-во<input type="number" min="0" data-i="qty" value="${i.qty ?? 1}\
    ">\
    </label></div>
    <label>Вид<input data-i="kind" value="${esc(i.kind || '')}"></label><label>Материал<input data-i="mat" value="${esc(i.mat || '')}\
    ">\
    </label><label>Описание<textarea data-i="note" rows="2">${esc(i.note || '')}</textarea></label>
    <div class="row gap">\
    <button type="button" class="btn ghost" data-iicon="${i.id}">Иконка…</button><button type="button" class="btn ghost" data-idel="${i.id}">Удалить</button>\
    </div></div></div></details>`;
}

// ---------- регистрация виджетов FoM2 ----------

export const setEditing = v => {
  editing = v;
};
