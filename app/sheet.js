import { reg } from './reg.js';
import { HTM, $, $$, Dice, esc, icoTag, icon, roll, rollLog, setTheme, sign, toast, uid } from './util.js';
import { Icons, icoSrc } from './icons.js';
import { FOM2 } from './engine-fom2.js';
import { Tpl } from './tpl.js';
import { Campaign } from './campaign.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Sheet: () => Sheet });
// FoM2: виджеты листа (целые блоки и части), игровые действия, пустой бланк
// VTT Workshop © Sardor Isakhodjaev
const Sheet = (() => {
  let S,
    C,
    D,
    save,
    rerender,
    blank = false;
  const openSet = new Set();
  const ICON = x => {
    const v = x && ((C && C.iconMap && C.iconMap['skill:' + x.name]) || x.icon);
    const img = v ? icoTag(icoSrc(v)) : '';
    return editing && !blank && x && x.name
      ? `<button type="button" class="ico-pick" data-icop="skill|${esc(x.name)}" title="Сменить иконку">${img || '+'}</button>`
      : img;
  };
  // значок по умолчанию: если своего нет, подбирается по словам в названии, виде и эффекте (подсказки — в пакете системы, iconHints);
  // у трюка — значок его навыка. Свой значок, поставленный игроком, всегда важнее.
  const hintIcon = x => {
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
  const IMG = (v, kind, id, cls = 'ico') => {
    const img = v ? `<img class="${cls}" src="${icoSrc(v)}" alt="">` : '';
    return editing && !blank && kind
      ? `<button type="button" class="ico-pick" data-icop="${kind}|${id}" title="Сменить иконку">${img || '+'}</button>`
      : img;
  };
  const CATS = ['Оружие', 'Доспехи', 'Одежда', 'Инструменты', 'Зелья и свитки', 'Прочее'];
  // поле PDF: t — строка, m — многострочное, c — галочка
  const ff = (kind, name, value = '') => ` data-ff="${kind}" data-fn="${esc(name)}" data-fv="${esc(value)}"`;
  const line = (name, cls = '') => `<span class="ffl ${cls}"${ff('t', name)}></span>`;
  const box = (name, h = 3) => `<div class="ffb" style="height:${h}em"${ff('m', name)}></div>`;

  let editing = false;
  const ED = () => editing && !blank;
  function bind(sys, c, saveFn, rer, isBlank) {
    S = sys;
    C = c;
    D = c.data;
    save = saveFn || (() => {});
    rerender = rer || (() => {});
    blank = !!isBlank;
    Campaign.bind(sys, c, save, blank);
  }
  function vals() {
    return FOM2.values(S, C);
  }
  function pool(k, max) {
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
  function setPool(k, max, t) {
    const mana = k === 'mana';
    t = Math.max(0, Math.min(max, t));
    const used = mana ? max - t : t;
    D.tracks[k] = Array.from({ length: max }, (_, i) => (i < used ? 1 : 0));
  }
  const ctx = () => ({ sys: S, c: C, blank, vals, pool });

  // ---------- части ----------
  const P = {
    name: () =>
      blank
        ? `<div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>`
        : ED()
          ? `<input class="ed-in ed-h1" data-ed="name" value="${esc(C.name || '')}" placeholder="Имя">`
          : `<h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>`,
    portrait: () =>
      blank
        ? `<div class="portrait empty"><span>Портрет</span></div>`
        : HTM`<div class="portrait" data-act="portrait">${
            C.portrait ? `<img src="${C.portrait}" alt="Портрет">` : '<span>Портрет<br><small>нажми, чтобы выбрать</small></span>'
          }\
          </div>`,
    facts: () =>
      blank
        ? `<div class="facts">${(C.facts || [])
            .map(f => `<div class="fact"><b>${esc(f.k)}</b>${line('fact_' + f.k)}</div>`)
            .join('')}</div>`
        : ED()
          ? HTM`<div class="facts ed">${(C.facts || [])
              .map(
                (f, i) =>
                  HTM`<div class="fact"><input class="ed-in ed-k" data-edfk="${i}" value="${esc(f.k)}"><input class="ed-in" data-edfv="${i}" value="${esc(f.v || '')}">\
                    <button type="button" class="x" data-edfdel="${i}" title="Убрать поле">×</button></div>`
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
                ? HTM`<div class="asp-act"><button type="button" class="btn ghost sm" data-ainv="${i}" title="Потратить жетон: +2 к последнему броску или переброс">Призвать</button>\
                  <button type="button" class="btn ghost sm" data-acomp="${i}" title="Аспект создал осложнение: получить жетон">Навязать +1</button>\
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
      return HTM`<h3>Броня</h3><div class="row"><span>Физическая (доспех)</span>${pool('armorP', armorPts)}</div>${Object.entries(ef.armor)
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
              return HTM`<div class="cons-row${v ? ' busy' : ''}"><label class="row"><span>${q.name} (${q.value})</span><input data-cons="${q.id}" value="${esc(v)}" placeholder="пусто"${ff('t', 'cons_' + q.id, v)}\
                >\
                </label>
        ${
          v
            ? HTM`<div class="cons-act"><label class="chk"><input type="checkbox" data-heal="${q.id}"${heal ? ' checked' : ''}>\
              <span>Лечится</span></label>
          <select data-healsk="${q.id}" title="Чем лечить">${S.skills
            .map(s => `<option${s.name === ((D.consSkill || {})[q.id] || 'Восстановление') ? ' selected' : ''}>${esc(s.name)}</option>`)
            .join('')}\
              </select>
          \
              <label class="chk">\
              <input type="checkbox" data-healself="${q.id}"${(D.consSelf || {})[q.id] ? ' checked' : ''}><span>на себя</span>\
              </label>
          <button type="button" class="btn ghost sm" data-healroll="${q.id}">Бросок лечения</button>\
              <button type="button" class="x" data-consclear="${q.id}" title="Снять последствие">×</button>\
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
        : HTM`<div class="row gap"><button type="button" class="btn" data-act="rest">Передышка</button><button type="button" class="btn ghost" data-act="session">Новая \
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
        ? `<h3>${esc(t.title)}</h3><div class="story-body">${t.html || '<p class="muted">Пусто. Напиши во вкладке «Тексты».</p>'}</div>`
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
      const l = (C.items || []).filter(i => cat === 'all' || (i.cat || 'Прочее') === cat);
      return `<div class="list">${l.map(itemCard).join('') || '<p class="muted">Предметов пока нет. Добавь их во вкладке «Создание».</p>'}</div>`;
    },
  };

  // ---------- целые блоки ----------
  const B = {
    hero: () => `<section class="blk hero">${P.portrait()}<div>${P.name()}${P.facts()}</div></section>`,
    texts: () =>
      blank
        ? (C.texts || []).map(t => `<section class="blk">${P.story(t.id)}</section>`).join('')
        : ED()
          ? (C.texts || [])
              .map(
                t =>
                  HTM`<section class="blk story"><input class="ed-in ed-tt" data-edtt="${t.id}" value="${esc(t.title)}"><div class="story-body ed-rich" contenteditable="true" \
                    spellcheck="true" lang="ru" data-edtx="${t.id}">${t.html || '<p></p>'}</div>\
                    </section>`
              )
              .join('')
          : (C.texts || [])
              .map(
                t =>
                  HTM`<details class="blk story"><summary>${esc(t.title)}</summary><div class="story-body">${
                    t.html || '<p class="muted">Пусто. Напиши во вкладке «Тексты».</p>'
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
        blank ? '' : '<button type="button" class="btn" data-add="weapon">Добавить оружие</button>'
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
        <button type="button" class="btn" data-add="spell">Добавить заклинание</button>\
        </section>`;
    },
    inv: () =>
      blank
        ? `<section class="blk"><h2>Инвентарь</h2>${P.items('all', 12)}</section>`
        : `<section class="blk"><h2>Инвентарь</h2>${CATS.map(cat => {
            const l = (C.items || []).filter(i => (i.cat || 'Прочее') === cat);
            if (!l.length) return '';
            return `<h3 class="lvl">${cat}</h3><div class="list">${l.map(itemCard).join('')}</div>`;
          }).join('')}<button type="button" class="btn" data-add="item">Добавить предмет</button></section>`,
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
                    <input class="jd" data-j="date" value="${esc(n.date)}" placeholder="Дата"><button type="button" class="x" data-jdel="${n.id}" title="Вырвать страницу">×</button>\
                    </header><textarea data-j="text" rows="5"${ff('m', 'journal_' + n.id, n.text)}>${esc(n.text)}</textarea></article>`
              )
              .join('') || '<p class="muted">Чистые страницы.</p>'
          }\
          </div>\
          <button type="button" class="btn" data-add="journal">Новая запись</button></section>`,
  };

  // значок трюка: свой, иначе значок навыка, который назван в тексте трюка
  const stuntIcon = x => {
    if (x.icon) return x.icon;
    const low = ((x.skill || '') + ' ' + (x.text || '')).toLowerCase(),
      sk = S.skills.find(k => low.includes(k.name.toLowerCase().slice(0, Math.max(4, k.name.length - 1))));
    return (sk && sk.icon) || '';
  };
  function atkCard(a) {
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
  function itemCard(i) {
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
    { k: 'text', l: 'Раздел', t: 'text', d: 'Биография', hint: 'Название раздела из вкладки «Тексты»' },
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
        return HTM`<div class="pcard">${
          a.icon ? icoTag(icoSrc(a.icon), 'pc-ico') : ''
        }<div class="pc-kind">${esc(a.cat || 'Предмет')}</div>\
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
  function cardsTemplate(kinds) {
    const list = [];
    if (kinds.includes('spells'))
      (C.attacks || []).filter(a => S.magic.schools.includes(a.skill)).forEach(a => list.push(['attack', a.id]));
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
  // ---------- игровой вид ----------
  let curTab = null;
  function render(root, sys, c, saveFn, rer) {
    bind(sys, c, saveFn, rer, false);
    Dice.ladder = sys.ladder ? Object.fromEntries(Object.entries(sys.ladder).map(([k, v]) => [Number(k), v])) : null;
    Dice.aspects = [...D.aspects.filter(a => a.name).map(a => a.name), ...S.consequences.map(q => (D.cons || {})[q.id]).filter(Boolean)];
    Dice.fate = {
      get: () => D.fate ?? FOM2.refresh(S, D),
      spend: () => {
        const f = D.fate ?? FOM2.refresh(S, D);
        if (f < 1) return false;
        D.fate = f - 1;
        save(false);
        const o = $('.fate output');
        if (o) o.textContent = D.fate;
        return true;
      },
    };
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    $$('details.card', root).forEach(d => {
      if (openSet.has(d.dataset.aid || d.dataset.iid)) d.open = true;
      d.addEventListener('toggle', () => {
        const k = d.dataset.aid || d.dataset.iid;
        if (k) d.open ? openSet.add(k) : openSet.delete(k);
      });
    });
    // перетаскивание порядка оружия, заклинаний и предметов
    $$('details.card[data-aid] > summary, details.card[data-iid] > summary', root).forEach(sm => {
      const d = sm.parentElement,
        key = d.dataset.aid ? 'a:' + d.dataset.aid : 'i:' + d.dataset.iid;
      sm.draggable = true;
      sm.title = 'Перетащи, чтобы поменять порядок';
      sm.ondragstart = e => {
        e.dataTransfer.setData('text/plain', key);
        d.classList.add('dragging');
      };
      sm.ondragend = () => d.classList.remove('dragging');
      d.ondragover = e => {
        e.preventDefault();
        d.classList.add('dropto');
      };
      d.ondragleave = () => d.classList.remove('dropto');
      d.ondrop = e => {
        e.preventDefault();
        d.classList.remove('dropto');
        const src = e.dataTransfer.getData('text/plain');
        if (!src || src[0] !== key[0] || src === key) return;
        const arr = key[0] === 'a' ? C.attacks : C.items,
          from = arr.findIndex(x => x.id === src.slice(2)),
          to = arr.findIndex(x => x.id === key.slice(2));
        if (from < 0 || to < 0) return;
        const [x] = arr.splice(from, 1);
        arr.splice(to, 0, x);
        save(true);
      };
    });
    root.onclick = onClick;
    root.oninput = onInput;
    root.onchange = onInput;
  }
  async function onClick(e) {
    const b = e.target.closest('button,[data-act]');
    if (!b) return;
    if (ED()) {
      const ds = b.dataset;
      if (ds.edfadd) {
        (C.facts = C.facts || []).push({ k: 'Поле', v: '' });
        return rerender();
      }
      if (ds.edfdel) {
        C.facts.splice(Number(ds.edfdel), 1);
        return rerender();
      }
      if (ds.edstadd) {
        (D.stunts = D.stunts || []).push({ name: 'Новый трюк', text: '', source: 'custom' });
        return rerender();
      }
      if (ds.edstdel) {
        D.stunts.splice(Number(ds.edstdel), 1);
        return rerender();
      }
      if (ds.icop) {
        e.preventDefault();
        const [k, id] = ds.icop.split('|');
        return Icons.pick(v => {
          if (k === 'skill') {
            C.iconMap = C.iconMap || {};
            if (v) C.iconMap['skill:' + id] = v;
            else delete C.iconMap['skill:' + id];
          }
          if (k === 'atk') {
            const a = C.attacks.find(x => x.id === id);
            a.icon = v;
          }
          if (k === 'item') {
            const it = C.items.find(x => x.id === id);
            it.icon = v;
          }
          if (k === 'stunt') D.stunts[Number(id)].icon = v;
          rerender();
        });
      }
      if (ds.edadj) {
        const [k, n] = ds.edadj.split('|');
        D.manual = D.manual || {};
        D.manual[k] = (Number(D.manual[k]) || 0) + Number(n);
        if (!D.manual[k]) delete D.manual[k];
        return rerender();
      }
    }
    if (Campaign.onClick(b, rerender)) return;
    if (b.dataset.ptab) {
      curTab = b.dataset.ptab;
      return rerender();
    }
    if (b.dataset.roll) {
      e.preventDefault();
      const v = FOM2.skills(S, D);
      return roll(b.dataset.roll, v[b.dataset.roll] || 0);
    }
    if (b.dataset.aroll) {
      e.preventDefault();
      const a = C.attacks.find(x => x.id === b.dataset.aroll),
        v = FOM2.skills(S, D),
        cost = FOM2.manaCost(S, D, a);
      if (cost > 0) {
        const R = FOM2.resources(S, D),
          used = (D.tracks.mana || []).filter(Boolean).length,
          free = R.mana.max - used;
        if (free < cost) {
          roll(a.name, 0, `Не хватает маны: нужно ${cost}, есть ${free}`);
          return;
        }
        setPool('mana', R.mana.max, free - cost);
        save(true);
      }
      return roll(
        a.name,
        (v[a.skill] || 0) + (Number(a.bonus) || 0),
        [cost ? 'Потрачено маны: ' + cost : '', a.rating ? 'Урон: сдвиги + ' + a.rating : ''].filter(Boolean).join('. ')
      );
    }
    const pl = b.closest('[data-pool]');
    if (pl) {
      const k = pl.dataset.pool,
        max = Number(pl.dataset.max),
        mana = k === 'mana';
      const used = (D.tracks[k] || []).filter(Boolean).length,
        lit = mana ? max - used : used;
      const t = b.dataset.pn ? (Number(b.dataset.pn) === lit ? lit - 1 : Number(b.dataset.pn)) : lit + Number(b.dataset.pd);
      setPool(k, max, t);
      return save(true);
    }
    if (b.dataset.fate) {
      D.fate = Math.max(0, (D.fate || 0) + Number(b.dataset.fate));
      return save(true);
    }
    if (b.dataset.acomp) {
      const a = D.aspects[b.dataset.acomp];
      D.fate = (D.fate ?? FOM2.refresh(S, D)) + 1;
      rollLog &&
        rollLog.unshift &&
        rollLog.unshift({
          t: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
          title: 'Навязывание',
          total: '+1 жетон',
          v: a.name,
        });
      toast(`Навязывание «${a.name}»: +1 жетон, теперь ${D.fate}`);
      return save(true);
    }
    if (b.dataset.ainv) {
      const a = D.aspects[b.dataset.ainv];
      if (!Dice.cur || $('#dice').hidden) return toast('Сначала сделай бросок, потом призывай аспект', 'bad');
      Dice.pickAspect = a.name;
      const x = document.querySelector('#dAct [data-dice="invoke"]');
      if (x) x.click();
      return;
    }
    if (b.dataset.healroll) {
      const q = S.consequences.find(x => x.id === b.dataset.healroll),
        sk = (D.consSkill || {})[q.id] || 'Восстановление',
        self = (D.consSelf || {})[q.id],
        dc = q.value + (self ? 2 : 0),
        v = FOM2.skills(S, D)[sk] || 0;
      const tot = roll(`Лечение: ${D.cons[q.id]}`, v, `${sk} ${sign(v)} против ${sign(dc)}${self ? ' (на себя)' : ''}`);
      if (tot >= dc) toast('Успех: последствие можно снять');
      return;
    }
    if (b.dataset.consclear) {
      D.cons[b.dataset.consclear] = '';
      (D.consHeal || {})[b.dataset.consclear] = false;
      return save(true);
    }
    if (b.dataset.fcnt) {
      C.fields = C.fields || {};
      C.fields[b.dataset.fcnt] = (Number(C.fields[b.dataset.fcnt]) || 0) + Number(b.dataset.d);
      return save(true);
    }
    if (b.dataset.act === 'rest') {
      for (const k of Object.keys(D.tracks)) D.tracks[k] = [];
      return save(true);
    }
    if (b.dataset.act === 'session') {
      D.fate = Math.max(D.fate || 0, FOM2.refresh(S, D));
      return save(true);
    }
    if (b.dataset.act === 'portrait') {
      const img = await api.imgPick();
      if (img) {
        C.portrait = img;
        save(true);
      }
      return;
    }
    if (b.dataset.add === 'item') {
      const id = uid();
      (C.items = C.items || []).push({ id, name: 'Новый предмет', cat: 'Прочее', rating: '', qty: 1 });
      openSet.add(id);
      return save(true);
    }
    if (b.dataset.add === 'weapon' || b.dataset.add === 'spell') {
      const id = uid();
      (C.attacks = C.attacks || []).push(
        b.dataset.add === 'spell'
          ? { id, name: 'Новое заклинание', skill: 'Разрушение', mana: 1, bonus: 0, rating: 0 }
          : { id, name: 'Новое оружие', skill: 'Драка', rating: 1, bonus: 0, mana: 0 }
      );
      openSet.add(id);
      return save(true);
    }
    if (b.dataset.add === 'journal') {
      (C.journal = C.journal || []).unshift({ id: uid(), title: '', date: '', text: '' });
      return save(true);
    }
    if (b.dataset.jdel) {
      C.journal = C.journal.filter(n => n.id !== b.dataset.jdel);
      return save(true);
    }
    if (b.dataset.adel) {
      C.attacks = C.attacks.filter(a => a.id !== b.dataset.adel);
      return save(true);
    }
    if (b.dataset.idel) {
      C.items = C.items.filter(a => a.id !== b.dataset.idel);
      return save(true);
    }
    if (b.dataset.iicon) {
      const img = await api.imgPick();
      if (img) {
        C.items.find(i => i.id === b.dataset.iicon).icon = img;
        save(true);
      }
    }
  }
  function onInput(e) {
    const t = e.target,
      live = e.type === 'change';
    if (ED()) {
      const ds = t.dataset;
      if (ds.ed === 'name') {
        C.name = t.value;
        return;
      }
      if (ds.edfk !== undefined) {
        C.facts[ds.edfk].k = t.value;
        return;
      }
      if (ds.edfv !== undefined) {
        C.facts[ds.edfv].v = t.value;
        return;
      }
      if (ds.edasp !== undefined) {
        D.aspects[ds.edasp].name = t.value;
        return;
      }
      if (ds.edaspn !== undefined) {
        D.aspects[ds.edaspn].note = t.value;
        return;
      }
      if (ds.edst !== undefined) {
        D.stunts[ds.edst].name = t.value;
        return;
      }
      if (ds.edstt !== undefined) {
        D.stunts[ds.edstt].text = t.value;
        return;
      }
      if (ds.edtt) {
        C.texts.find(x => x.id === ds.edtt).title = t.value;
        return;
      }
      if (ds.edtx) {
        C.texts.find(x => x.id === ds.edtx).html = t.innerHTML;
        return;
      }
    }
    if (Campaign.onInput(t, live)) return;
    if (t.dataset.armorw !== undefined && live) {
      D.armorWeight = Number(t.value);
      return save(true);
    }
    if (t.dataset.cons) {
      D.cons[t.dataset.cons] = t.value;
      return save(live);
    }
    if (t.dataset.heal && live) {
      (D.consHeal = D.consHeal || {})[t.dataset.heal] = t.checked;
      return save(false);
    }
    if (t.dataset.healsk && live) {
      (D.consSkill = D.consSkill || {})[t.dataset.healsk] = t.value;
      return save(false);
    }
    if (t.dataset.healself && live) {
      (D.consSelf = D.consSelf || {})[t.dataset.healself] = t.checked;
      return save(false);
    }
    if (t.dataset.fchk && live) {
      C.fields = C.fields || {};
      const a = C.fields[t.dataset.fchk] || [];
      a[Number(t.dataset.i)] = t.checked;
      C.fields[t.dataset.fchk] = a;
      return save(false);
    }
    if (t.dataset.fnote) {
      C.fields = C.fields || {};
      C.fields[t.dataset.fnote] = t.value;
      return save(false);
    }
    if (t.dataset.a) {
      const a = C.attacks.find(x => x.id === t.closest('[data-aid]').dataset.aid);
      a[t.dataset.a] = ['bonus', 'rating', 'mana'].includes(t.dataset.a) ? Number(t.value) || 0 : t.value;
      return save(live && t.tagName === 'SELECT');
    }
    if (t.dataset.i) {
      const i = C.items.find(x => x.id === t.closest('[data-iid]').dataset.iid);
      i[t.dataset.i] = t.dataset.i === 'qty' ? Number(t.value) || 0 : t.value;
      return save(live && t.tagName === 'SELECT');
    }
    if (t.dataset.j) {
      const n = C.journal.find(x => x.id === t.closest('[data-jid]').dataset.jid);
      n[t.dataset.j] = t.value;
      return save(false);
    }
  }
  return {
    render,
    bind,
    ctx,
    B,
    P,
    cardsTemplate,
    edit: v => {
      editing = !!v;
    },
    editing: () => editing,
  };
})();

export { Sheet };
