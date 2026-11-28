import { G$, reg } from './reg.js';
import { HTM, $, $$, Ammo, Dice, Inv, esc, icon, rollAny, rollLog, setTheme, sign, toast } from './util.js';
import { icoSrc } from './icons.js';
import { Tpl } from './tpl.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { GURPS4 } from './engine-gurps.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GSheet: () => GSheet });
// Лист GURPS 4e: виджеты для шаблонов (gurps.*), броски 3d6 под уровень, ЕЖ и ЕУ, защиты, оружие, нагрузка.
// VTT Workshop © Sardor Isakhodjaev
const GSheet = (() => {
  let S,
    C,
    D,
    save = () => {},
    rerender = () => {},
    blank = false,
    curTab = null;
  const G = GURPS4,
    calc = () => G.calc(D);
  // боезапас: оружие дальнего боя из снаряжения и магазины к нему
  const ammoBox = () => {
    if (blank) return '';
    const eq = D.equip || [],
      W = eq.filter(x => !x.mag && (x.weapons || []).some(w => w.ranged || w.range || w.accuracy || w.shots));
    if (!W.length && !Ammo.mags(eq).length) return '';
    Ammo.ctx = {
      eq,
      save: () => {
        save();
        rerender();
      },
    };
    return Ammo.panel(eq, W, { gurps: true });
  };
  // бросок 3d6 под уровень с поправками от состояний (шок, позы, оглушение, захват)
  const R = (title, target, kind = '', attr = '', dmg = '') => {
    if (blank) return '';
    const m = G$.Conds.gurps(D, kind, attr),
      t2 = target + m;
    return `<button type="button" class="roll${m ? ' cnd-dis' : ''}" data-wroll='${esc(
      JSON.stringify({
        kind: 'gurps',
        title,
        target: t2,
        detail: m ? 'Состояния: ' + m : '',
        tags: [kind, attr].filter(Boolean),
        ...(dmg ? { dmg } : {}),
      })
    )}' title="3d6 под ${t2}${m ? ` (было ${target}, состояния ${m})` : ''}">${t2}</button>`;
  };
  // полный текст для карточки записи: свои заметки (текст сеттинга, пояснения), примечание из библиотеки и краткое описание
  const tipOf = x => [...new Set([x.local_notes, x.notes, x.text, G.descOf(S, x)].filter(Boolean).map(String))].join('\n\n');
  const line = (id, cls = '') => `<span class="ffl ${cls}" data-ff="t" data-fn="${id}" data-fv=""></span>`;
  function bind(sys, c, saveFn, rer, isBlank) {
    S = sys;
    C = c;
    D = c.data;
    G.unitsData = isBlank ? null : D;
    save = saveFn || (() => {});
    rerender = rer || (() => {});
    blank = !!isBlank;
    Campaign.bind(sys, c, save, blank);
  }
  const ED = () => !blank && Sheet.editing();
  // вид инвентаря (хранится у персонажа): вкладка, размер надписей s|m|l, число столбцов 1–3
  // убрать предмет: обвесы уходят с ним, содержимое контейнера перекладывается туда, где лежал контейнер
  const dropItem = x => {
    const L = D.equip;
    Inv.atts(L, x).forEach(a => L.splice(L.indexOf(a), 1));
    Inv.kids(L, x).forEach(k => (k.inside = x.inside || ''));
    L.splice(L.indexOf(x), 1);
  };
  const invView = () => {
    const v = (D.invView = D.invView || {});
    if (!['s', 'm', 'l'].includes(v.fs)) v.fs = 'm';
    v.cols = Math.min(3, Math.max(1, Number(v.cols) || 1));
    if (v.tab && !(D.invTabs || []).includes(v.tab)) v.tab = '';
    v.tab = v.tab || '';
    return v;
  };
  // навык-универсал («Наука!», «Оружие!»): какие навыки он заполняет — по ним засчитываются требования других записей
  const isWild = s => /!\s*$/.test(String(s.name || ''));
  function wildHtml(s) {
    if (!isWild(s)) return '';
    const L = (s.covers || []).filter(Boolean);
    return HTM`<div class="g-wild small muted">заполняет: ${L.length ? esc(L.join(', ')) : 'не указано'}${
      ED() ? ` <button type="button" class="btn ghost sm" data-gcov="${D.skills.indexOf(s)}">Указать</button>` : ''
    }</div>`;
  }
  // очки как в GURPS Game Aid: стартовые, заработанные, осталось и на что потрачено (раса — своей строкой);
  // «+ очки» записывает выдачу в журнал (d.ptsLog), он уходит в .gcs как points_record
  function ptsFacts() {
    if (blank) return '<div class="fact"><b>Очки</b>—</div>';
    const P = calc().pts,
      V = P.view,
      part = (n, v) => `<span>${n}: <b>${v}</b></span>`;
    return HTM`<div class="fact g-pts"><b>Очки</b><span class="g-pts-m">Стартовых: <b>${P.start}</b> · Заработано: <b>${P.earned}</b> ·       Осталось: <b class="${P.left < 0 ? 'bad' : ''}">${P.left}</b>${
      ED() ? '' : ` <button type="button" class="btn ghost sm" data-gpts="1" title="Выдать заработанные очки">+ очки</button>`
    }</span><small class="g-pts-d">${[
      part('Атрибуты', V.attrs),
      part('Преимущества', V.adv),
      part('Недостатки', V.dis),
      part('Причуды', V.quirk),
      part('Умения', V.skills),
      part('Заклинания', V.spells),
      part('Раса', V.race),
    ].join(' ')}</small></div>`;
  }
  const ctx = () => ({ sys: S, c: C, blank, vals: () => G.values(S, C) });
  const B = {
    hero: () =>
      HTM`<section class="blk hero"><div class="portrait"${blank ? '' : ' data-act="portrait"'}>${
        !blank && C.portrait ? `<img src="${C.portrait}" alt="">` : '<span>Портрет</span>'
      }</div>\
        <div>${
          blank
            ? `<div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>`
            : ED()
              ? `<input class="ed-name" data-gen="name" value="${esc(C.name || '')}" placeholder="Имя">`
              : `<h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>`
        }
      \
        <div class="facts">${
          blank
            ? ['Игрок', 'Рост', 'Вес', 'Возраст', 'ТУ', 'Очки'].map(k => `<div class="fact"><b>${k}</b>${line('f_' + k)}</div>`).join('')
            : [
                ...(ED()
                  ? (C.facts || [])
                      .map(
                        (f, i) =>
                          HTM`<div class="fact"><input data-gfk="${i}" value="${esc(f.k)}" placeholder="Поле"><input data-gfv="${i}" value="${esc(f.v)}" placeholder="Значение">\
                            <button type="button" class="x" data-gfdel="${i}" title="Убрать поле">×</button></div>`
                      )
                      .concat('<button type="button" class="btn ghost sm" data-gfadd="1">+ поле</button>')
                  : (C.facts || []).filter(f => f.v).map(f => `<div class="fact"><b>${esc(f.k)}</b>${esc(f.v)}</div>`)),
                `<div class="fact"><b>ТУ</b>${D.tl}</div>`,
                ptsFacts(),
              ].join('')
        }\
        </div>\
        </div></section>`,
    attrs: () => {
      const c = blank ? {} : calc();
      return HTM`<section class="blk"><h3>Атрибуты</h3><div class="g-attrs">${[
        ['st', 'СЛ'],
        ['dx', 'ЛВ'],
        ['iq', 'ИН'],
        ['ht', 'ЗД'],
      ]
        .map(
          ([k, n]) =>
            HTM`<div class="g-at"><small>${n}</small>${
              blank
                ? line('a_' + k, 'num')
                : ED()
                  ? HTM`<span class="stepper"><button type="button" data-gea="${k}|-1">−</button><b>${c[k]}</b><button type="button" data-gea="${k}|1">+</button>\
                    </span>`
                  : R(n, c[k], 'attr', k)
            }\
              </div>`
        )
        .join('')}\
        </div>\
        </section>`;
    },
    derived: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Вторичные</h3><div class="g-der">${[
          'ЕЖ',
          'Воля',
          'Восприятие',
          'ЕУ',
          'Базовая скорость',
          'Базовый ход',
          'Базовый груз',
          'Укол',
          'Замах',
        ]
          .map(k => `<div><small>${k}</small>${line('d_' + k, 'num')}</div>`)
          .join('')}</div>\
          <div class="row gap"><span>ЕЖ сейчас</span>${line('hp_now', 'num')}<span>ЕУ сейчас</span>${line('fp_now', 'num')}</div>\
          </section>`;
      const c = calc();
      const track = (k, n, max) => {
        const lost = Number(D[k]) || 0;
        return HTM`<div class="g-trk"><small>${n}</small><span class="stepper"><button type="button" data-glost="${k}|1">−</button>\
          <b class="${max - lost <= 0 ? 'bad' : ''}" data-ff="t" data-fn="${k}_now" data-fv="${max - lost}">${max - lost}</b>\
          <small>/ ${max}</small><button type="button" data-glost="${k}|-1">+</button></span></div>`;
      };
      return HTM`<section class="blk"><h3>Вторичные</h3><div class="g-trks">${track('hpLost', 'ЕЖ', c.hp)}${track('fpLost', 'ЕУ', c.fp)}</div>
        <div class="row \
        gap">\
        <button type="button" class="btn ghost sm" data-ginj="1" title="Посчитать травму: урон, СП, тип урона, часть тела">Получить урон…</button>\
        </div>
        <h4>Состояния</h4>${G$.Conds.chips('gurps4', D)}${[
          ['stun', 'ЗД', c.ht, 'Оглушение'],
          ['mstun', 'ИН', c.iq, 'Ошеломление'],
        ]
          .filter(x => G$.Conds.has(D, x[0]))
          .map(
            ([id, a, v, n]) =>
              HTM`<button type="button" class="btn ghost sm" data-gend="${id}|${v}|${n}" title="Бросок в конце хода: успех снимает состояние">${n}: бросок ${a} (${v}), \
                чтобы прийти в себя</button>`
          )
          .join('')}\
        
        \
        <div class="g-der">\
        <div><small>Воля</small>${R('Воля', c.will)}</div><div><small>Восприятие</small>${R('Восприятие', c.per)}</div>\
        <div><small>Базовая скорость</small><b>${c.bs}</b></div><div><small>Базовый ход</small><b>${G.lf(S, D, c.bm)}</b></div><div>\
        <small>Базовый груз</small><b>${G.wf(S, D, c.bl)}</b></div><div><small>Урон</small><b>укол <button type="button" class="roll" data-gdmg="${esc(c.thr)}" data-gdt="Укол" title="Бросить урон укола">${c.thr}</button> · замах \
        <button type="button" class="roll" data-gdmg="${esc(c.sw)}" data-gdt="Замах" title="Бросить урон замаха">${c.sw}</button></b></div>\
        </div></section>`;
    },
    points: () => {
      if (blank)
        return `<section class="blk"><h3>Очки</h3>${[
          'Атрибуты',
          'Преимущества',
          'Недостатки',
          'Причуды',
          'Навыки',
          'Заклинания',
          'Всего',
          'Не потрачено',
        ]
          .map(k => `<div class="row between"><span>${k}</span>${line('p_' + k, 'num')}</div>`)
          .join('')}</section>`;
      const p = calc().pts;
      return HTM`<section class="blk"><h3>Очки</h3><table class="g-pts">${[
        ['Атрибуты', p.attrs],
        ['Преимущества и перки', p.adv + p.perk],
        ['Недостатки', p.dis],
        ['Причуды', p.quirk],
        ['Навыки и техники', p.skills + p.tech],
        ['Заклинания', p.spells],
        ['Потрачено', p.spent],
        ['Не потрачено', p.left],
      ]
        .map(([k, v]) => `<tr><td>${k}</td><td class="${v < 0 && k === 'Не потрачено' ? 'bad' : ''}">${v}</td></tr>`)
        .join('')}\
        </table>\
        </section>`;
    },
    adv: () => traitBlock('Преимущества и перки', t => ['adv', 'perk'].includes(G.kind(t))),
    dis: () => traitBlock('Недостатки и причуды', t => ['dis', 'quirk'].includes(G.kind(t))) + (blank ? '' : cmods()),
    cmods: () =>
      cmods() ||
      '<section class="blk"><h3>Условные модификаторы</h3><p class="muted">У черт персонажа нет условных модификаторов.</p></section>',
    skills: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk"><tr><th>Навык</th><th>Ур.</th><th>Отн.</th><th>Оч.</th>\
          </tr>${Array.from(
            { length: 22 },
            (_, i) =>
              HTM`<tr><td>${line('sk_' + i)}</td><td>${line('skl_' + i, 'num')}</td><td>${line('skr_' + i, 'num')}</td><td>${line('skp_' + i, 'num')}</td>\
                </tr>`
          ).join('')}\
          </table>\
          </section>`;
      const c = calc(),
        L = (D.skills || [])
          .filter(s => !s.tech)
          .map(s => ({ s, r: G.skillLevel(D, s, c) }))
          .sort((a, b) => a.s.name.localeCompare(b.s.name));
      return HTM`<section class="blk"><h3>Навыки</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-gadd="skill">${icon('plus')}Добавить \
        навык</button>\
        </div>${
          L.length
            ? HTM`<table class="g-sk"><tr><th>Навык</th><th>Отн.</th><th>Оч.</th><th>Ур.</th></tr>${L.map(
                ({ s, r }) =>
                  HTM`<tr><td data-tip="${esc(tipOf(s))}">${G.iconOf(S, 's', s)}${G.nameHtml(S, 's', s, G.sName(s))}${wildHtml(s)}</td><td class="muted">${
                    r.rel == null ? '' : (G.ANAME[r.attr] || r.attr) + (r.rel >= 0 ? '+' : '') + r.rel
                  }</td>\
                    <td class="muted">${
                      ED()
                        ? HTM`<span class="stepper"><button type="button" data-ges="${D.skills.indexOf(s)}|-1">−</button><b>${s.points || 0}</b>\
                          <button type="button" data-ges="${D.skills.indexOf(s)}|1">+</button></span>`
                        : s.points || 0
                    }\
                    </td>\
                    <td>${r.lvl == null ? '—' : R(G.sName(s), r.lvl, 'skill', String(r.attr || '').toLowerCase())}${
                      ED()
                        ? ` <button type="button" class="x" data-gedel="skills|${D.skills.indexOf(s)}" title="Убрать навык">×</button>`
                        : ''
                    }\
                    </td>\
                    </tr>`
              ).join('')}\
              </table>`
            : '<p class="muted">Нет навыков. Добавь во вкладке «Создание».</p>'
        }\
        </section>`;
    },
    techniques: () => {
      const c = blank ? null : calc(),
        L = blank ? [] : (D.skills || []).filter(s => s.tech);
      return HTM`<section class="blk"><h3>Техники</h3>${
        blank
          ? Array.from({ length: 6 }, (_, i) => `<div class="row between">${line('te_' + i)}${line('tel_' + i, 'num')}</div>`).join('')
          : L.length
            ? HTM`<table class="g-sk">${L.map(s => {
                const r = G.skillLevel(D, s, c);
                return HTM`<tr><td>${esc(s.name)}</td><td class="muted">${esc((s.default || {}).name || '')}</td><td>${
                  r.lvl == null ? '—' : R(s.name, r.lvl, 'skill', String(r.attr || 'iq').toLowerCase())
                }</td>\
                  </tr>`;
              }).join('')}\
              </table>`
            : '<p class="muted">Нет.</p>'
      }\
        </section>`;
    },
    spells: () => {
      const c = blank ? null : calc(),
        L = blank ? [] : D.spells || [];
      return HTM`<section class="blk"><h3>Заклинания</h3>${
        blank
          ? ''
          : HTM`<div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-gadd="spell">${icon('plus')}Добавить заклинание</button>\
            </div>`
      }\
        ${
          blank
            ? Array.from({ length: 10 }, (_, i) => `<div class="row between">${line('sp_' + i)}${line('spl_' + i, 'num')}</div>`).join('')
            : L.length
              ? HTM`<table class="g-sk"><tr><th>Заклинание</th><th>Школа</th><th>Цена</th><th>Время</th><th>Длит.</th><th>Ур.</th>\
                </tr>${L.map(s => {
                  const r = G.skillLevel(D, { ...s, _spell: true }, c);
                  return HTM`<tr><td data-tip="${esc(tipOf(s))}">${G.iconOf(S, 'p', s)}${G.nameHtml(S, 'p', s)}</td><td class="muted">${esc((s.college || []).join(', '))}</td><td class="muted">${esc(s.casting_cost || '')}</td>\
                    <td class="muted">${esc(s.casting_time || '')}</td><td class="muted">${esc(s.duration || '')}</td><td>${
                      r.lvl == null ? '—' : R(s.name, r.lvl, 'skill', String(r.attr || 'iq').toLowerCase())
                    }</td>\
                    </tr>`;
                }).join('')}\
                </table>`
              : '<p class="muted">Нет заклинаний.</p>'
        }\
        </section>`;
    },
    defense: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Защита и атаки</h3><div class="row gap"><span>Уклонение</span>${line('dodge', 'num')}<span>Парирование</span>${line('parry', 'num')}\
          <span>Блок</span>${line('block', 'num')}</div>${Array.from(
            { length: 5 },
            (_, i) => `<div class="row gap">${line('w_' + i)}${line('wd_' + i, 'num')}${line('ws_' + i, 'num')}</div>`
          ).join('')}\
          </section>`;
      const c = calc(),
        W = G.weapons(D, c);
      const best = k => W.filter(w => w[k] != null).reduce((m, w) => Math.max(m, w[k]), -Infinity);
      return HTM`<section class="blk"><h3>Защита и атаки</h3><div class="g-def"><div><small>Уклонение</small>${R('Уклонение', c.dodge, 'def')}</div>${
        isFinite(best('parry'))
          ? `<div><small>Парирование</small>${R('Парирование', best('parry'), 'def')}</div>`
          : `<div title="Без оружия: против оружия −3, кроме колющих атак и парирования Дзюдо или Карате (Basic Set, с. 376)"><small>Парирование без оружия</small>${R('Парирование без оружия', G.defOf(S, D).parryU, 'def')}</div>`
      }\
        ${isFinite(best('block')) ? `<div><small>Блок</small>${R('Блок', best('block'), 'def')}</div>` : ''}</div>
        \
        ${
          W.length
            ? HTM`<table class="g-sk g-wp"><tr><th>Оружие</th><th>Режим</th><th>Урон</th><th>${''}Досяг./дальн., ${G.lName(S, D)}</th><th>Парир.</th>\
              <th>Навык</th></tr>${W.map(
                w =>
                  HTM`<tr><td>${G.nameHtml(S, 'e', w.item)}${
                    w.bow
                      ? w.bow.own && ED()
                        ? ` <label class="small" title="СЛ лука или арбалета задается при покупке; по ней считаются урон и дальность (Basic Set, с. 270)">СЛ ${
                            w.bow.kind === 'bow' ? 'лука' : 'арбалета'
                          } <input type="number" class="g-bst" min="1" max="40" data-gbst="${w.bow.eq}" value="${w.bow.st}" style="width:4em"></label>`
                        : ` <small class="muted" title="Урон и дальность — по СЛ оружия (Basic Set, с. 270)">СЛ ${w.bow.st}</small>`
                      : ''
                  }${w.note ? `<br><small class="muted">${esc(w.note)}</small>` : ''}</td><td class="muted">${esc(w.usage)}</td><td>${
                    blank
                      ? ''
                      : `<button type="button" class="roll" data-gdmg="${esc(w.damage)}" data-gdt="${esc(w.item)}" title="Бросить урон">${esc(w.damage)}</button>`
                  }\
                    </td>\
                    <td class="muted">${esc(G.rangeF(S, D, w.ranged ? w.range : w.reach, w.ranged))}</td><td>${w.parry ?? ''}${esc(w.parryTag || '')}</td><td>${
                      w.skill == null
                        ? '—'
                        : R(w.item + ': ' + (w.skillName || 'атака'), w.skill, w.ranged ? 'ratk' : 'atk', 'dx', w.damage)
                    }\
                    </td>\
                    </tr>`
              ).join('')}\
              </table>`
            : ''
        }\
        ${
          Object.values(c.dr || {}).some(Boolean)
            ? `<p class="small"><b>СП:</b> ${Object.entries(c.dr)
                .filter(([, v]) => v)
                .map(([k, v]) => {
                  // против отдельных видов урона, если отличается от обычной (пулезащитный костюм: от pi и cut больше)
                  const TY = [
                      ['cr', 'дроб.'],
                      ['cut', 'реж.'],
                      ['imp', 'прон.'],
                      ['pi', 'пробив.'],
                      ['burn', 'обжиг.'],
                    ],
                    sp = TY.map(([t, n]) => [n, G.drAt(D, k, t)]).filter(([, x]) => x !== v),
                    grp = {};
                  sp.forEach(([n, x]) => (grp[x] = [...(grp[x] || []), n]));
                  const tail = Object.entries(grp)
                    .map(([x, L]) => `${L.join(', ')} ${x}`)
                    .join('; ');
                  return `${G.LOC[k][0].toLowerCase()} ${v}${tail ? ` (${tail})` : ''}`;
                })
                .join(', ')} <span class="muted">— с надетых доспехов; череп сам дает еще +2</span></p>`
            : ''
        }\
        ${ammoBox()}</section>`;
    },
    enc: () => {
      const names = ['Нет', 'Легкая', 'Средняя', 'Тяжелая', 'Оч. тяжелая'];
      if (blank)
        return HTM`<section class="blk"><h3>Нагрузка</h3><table class="g-sk"><tr><th>Уровень</th><th>Вес</th><th>Ход</th><th>Уклон.</th>\
          </tr>${names
            .map(
              (n, i) =>
                HTM`<tr><td>${n}</td><td>${line('encw_' + i, 'num')}</td><td>${line('encm_' + i, 'num')}</td><td>${line('encd_' + i, 'num')}</td>\
                  </tr>`
            )
            .join('')}\
          </table>\
          </section>`;
      const c = calc();
      return HTM`<section class="blk"><h3>Нагрузка</h3><p>Несет ${G.wf(S, D, c.wt)} · базовый груз ${G.wf(S, D, c.bl)}</p>\
        <table class="g-sk"><tr><th>Уровень</th><th>До веса, ${G.wName(S, D)}</th><th>Ход, ${G.lName(S, D)}</th><th>Уклон.</th></tr>${names
          .map(
            (n, i) =>
              HTM`<tr class="${i === c.enc ? 'cur' : ''}"><td>${n}</td><td>${Math.round(G.wVal(S, D, c.bl * [1, 2, 3, 6, 10][i]) * 10) / 10}</td>\
                <td>${Math.max(1, Math.floor(c.bm * [1, 0.8, 0.6, 0.4, 0.2][i])) * (G.unitsOf(S, D).l === 'ft' ? 3 : 1)}</td><td>${Math.floor(c.bs) + 3 + (Number(c.B.attr.dodge) || 0) - i}</td>\
                </tr>`
          )
          .join('')}\
        </table>\
        </section>`;
    },
    equip: () => {
      if (blank)
        return `<section class="blk"><h3>Снаряжение</h3>${Array.from(
          { length: 16 },
          (_, i) => `<div class="row gap">${line('eq_' + i)}${line('eqw_' + i, 'num')}</div>`
        ).join('')}</section>`;
      const L = D.equip || [],
        c = calc(),
        wOf = e => G.lbs(e.weight) * (Number(e.qty) || 1),
        wIn = b => Inv.kids(L, b).reduce((n, k) => n + wOf(k) + wIn(k), 0);
      // вид инвентаря персонажа: вкладка, размер надписей, число столбцов
      const V = invView(),
        tabs = D.invTabs || [],
        top = e => {
          let x = e;
          for (let n = 0; n < 8 && Inv.parent(L, x); n++) x = Inv.parent(L, x);
          return x;
        },
        inTab = e => !V.tab || (top(e).tab || '') === V.tab;
      const ruE = x => G.ruName(S, 'e', x) || x.name,
        money = v => (G.mrule(S) ? G.coins(v) : '$' + Math.round(v * 100) / 100);
      // действия строки видны всегда: продать за полцены и убрать
      const acts = (e, i) =>
        HTM`<td class="inv-act"><button type="button" class="ib" data-gesell="${i}" title="Продать одну штуку за полцены: ${esc(money(G.priceOf(S, e) * 0.5))}">½</button><button type="button" class="ib x" data-gedel="equip|${i}" title="Убрать предмет">×</button></td>`;
      const att = (e, dep = 0) => {
        const i = L.indexOf(e);
        return HTM`<tr class="inv-att" style="--dep:${dep}" draggable="true" data-gedrag="${i}" title="Обвес: прикреплен к предмету выше"><td><span class="muted">↳</span> <span data-tip="${esc(e.notes || '')}">${G.nameHtml(S, 'e', e)}</span></td>\
          <td>${e.qty || 1}</td><td class="muted">${G.wf(S, D, e.weight)}</td><td class="muted">${G.pf(S, e)}</td><td></td><td></td>${acts(e, i)}</tr>`;
      };
      // вложенный контейнер (обойма в разгрузке) — строкой в разделе родителя, его содержимое — строками с отступом
      const nested = e => Inv.inBox(L, e) && Inv.isBox(L, e);
      const row = (e, dep = 0) => {
        const i = L.indexOf(e),
          hasW =
            (e.weapons || []).length ||
            /armor|shield|доспех|щит|броня/i.test((e.tags || []).join(' ') + ' ' + (e.grp || '') + ' ' + (e.kind || ''));
        return (
          HTM`<tr draggable="true" data-gedrag="${i}"${nested(e) ? ' class="inv-nest"' : ''} style="--dep:${dep}" title="Перетащи: на другой предмет — поставить перед ним, на контейнер — положить внутрь, на вкладку — перенести туда"><td>${e.icon ? `<img class="ico" src="${icoSrc(e.icon)}" alt="">` : ''}<span data-tip="${esc(e.notes || '')}">${G.nameHtml(S, 'e', e)}</span>${G.Grade.tag(S, e)}${
            nested(e) ? ` <small class="muted">внутри ${G.wf(S, D, wIn(e))}</small>` : ''
          }${
            ED()
              ? HTM` ${Inv.select(L, e, `data-gein="${i}"`, ruE)} <label class="chk small" title="Показывать этот предмет отдельным разделом-контейнером">\
                <input type="checkbox" data-gebox="${i}"${Inv.isBox(L, e) ? ' checked' : ''}><span>контейнер</span></label>`
              : ''
          }\
            </td>
        \
            <td>${
              ED()
                ? HTM`<span class="stepper"><button type="button" data-geq="${i}|-1">−</button><b>${e.qty || 1}</b><button type="button" data-geq="${i}|1">+</button>\
                  </span>`
                : e.qty || 1
            }\
            </td>\
            <td class="muted">${G.wf(S, D, e.weight)}</td><td class="muted">${G.pf(S, e)}</td>
        <td>${
          hasW
            ? `<input type="checkbox" data-gworn="${i}"${Inv.worn(L, e) ? ' checked' : ''} title="Надето или в руках: только такое оружие идет в атаки">`
            : ''
        }\
            </td>\
            <td>${
              Inv.inBox(L, e)
                ? ''
                : `<input type="checkbox" data-geon="${i}"${e.equipped !== false ? ' checked' : ''} title="С собой: идет в нагрузку">`
            }\
            </td>${acts(e, i)}\
            </tr>` +
          Inv.atts(L, e)
            .map(a => att(a, dep))
            .join('') +
          (nested(e) && dep < 6
            ? Inv.kids(L, e)
                .filter(k => !k.att)
                .map(k => row(k, dep + 1))
                .join('')
            : '')
        );
      };
      const head =
        '<tr><th>Предмет</th><th>Кол.</th><th>Вес</th><th>Цена</th><th title="Надето или в руках">Над.</th><th title="С собой">С соб.</th><th></th></tr>';
      const tbl = items => `<table class="g-sk g-inv-t">${head}${items.map(e => row(e)).join('')}</table>`;
      const tabBar = HTM`<div class="inv-tabs" role="tablist" aria-label="Вкладки инвентаря">${['', ...tabs]
        .map(
          t =>
            `<button type="button" role="tab" class="inv-tab${V.tab === t ? ' on' : ''}" aria-selected="${V.tab === t}" data-getab="${esc(t)}" data-getabdrop="${esc(t)}">${esc(t || 'Все')}${
              t && V.tab === t
                ? `<span class="x" data-getabdel="${esc(t)}" title="Убрать вкладку (предметы останутся во «Всех»)">×</span>`
                : ''
            }</button>`
        )
        .join('')}<button type="button" class="inv-tab add" data-getabadd="1" title="Новая вкладка">+</button></div>`;
      const view = HTM`<div class="inv-view"><span class="seg" title="Размер надписей">${[
        ['s', 'А', 'Мелко'],
        ['m', 'А', 'Обычно'],
        ['l', 'А', 'Крупно'],
      ]
        .map(([k, n, t]) => `<button type="button" class="fs-${k}${V.fs === k ? ' on' : ''}" data-gefs="${k}" title="${t}">${n}</button>`)
        .join('')}</span><span class="seg" title="Столбцы">${[1, 2, 3]
        .map(
          n =>
            `<button type="button" class="${V.cols === n ? 'on' : ''}" data-gecols="${n}" title="${n} ${n === 1 ? 'столбец' : 'столбца'}">${'▮'.repeat(n)}</button>`
        )
        .join('')}</span></div>`;
      const secs = Inv.sections(L)
        .filter(sec => !sec.box || !Inv.inBox(L, sec.box))
        .map(sec => (sec.box ? { ...sec, items: Inv.kids(L, sec.box).filter(k => !k.att) } : sec))
        .filter(sec => (sec.box ? inTab(sec.box) : true))
        .map(sec => ({ ...sec, items: sec.items.filter(inTab) }))
        .filter(sec => sec.box || sec.items.length || !V.tab);
      return HTM`<section class="blk g-inv fs-${V.fs}"><h3>Снаряжение</h3>${G.moneyHtml(S, D, 'Деньги')}
        \
        <p class="small muted">В нагрузке: ${G.wf(S, D, c.wt ?? 0)}. Базовый груз ${G.wf(S, D, c.bl)}. Сброшенные контейнеры и все, что в них, не считаются.</p>
        <div \
        class="row gap g-addrow">\
        <button type="button" class="btn ghost sm" data-gadd="item">${icon('plus')}Добавить или купить предмет</button>${
          L.length > 1
            ? `<span class="g-sort"><small class="muted">Порядок:</small>${[
                ['name', 'А–Я'],
                ['cat', 'Категория'],
                ['price', 'Цена'],
                ['weight', 'Вес'],
              ]
                .map(([k, n]) => `<button type="button" class="btn ghost sm" data-gesort="${k}">${n}</button>`)
                .join('')}</span>`
            : ''
        }${view}\
        </div>${tabBar}
        ${
          L.length
            ? `<div class="inv-cols" style="--cols:${V.cols}">${secs
                .map(sec => {
                  const b = sec.box,
                    bi = b ? L.indexOf(b) : -1,
                    on = b ? Inv.carried(L, b, 'equipped') : true;
                  return b
                    ? HTM`<details class="inv-box${on ? '' : ' off'}" open data-gebin="${Inv.id(b)}"><summary><b>${esc(ruE(b))}</b> <small class="muted">внутри ${G.wf(S, D, wIn(b))}, сам ${G.wf(S, D, b.weight || '0')}\
                      ${Inv.inBox(L, b) ? ' · в: ' + esc(ruE(Inv.parent(L, b) || {})) : ''}</small>\
                      <span class="sp"></span><label class="chk small"><input type="checkbox" data-geon="${bi}"${b.equipped !== false ? ' checked' : ''}>\
                      <span>ношу</span></label><button type="button" class="btn ghost sm" data-gdrop="${bi}">${b.equipped !== false ? 'Сбросить' : 'Поднять'}</button>${
                        ED() ? ` ${Inv.select(L, b, `data-gein="${bi}"`, ruE)}` : ''
                      }<button type="button" class="ib" data-gesell="${bi}" title="Продать контейнер за полцены (содержимое останется у вас)">½</button><button type="button" class="ib x" data-gedel="equip|${bi}" title="Убрать контейнер (содержимое останется у вас)">×</button>\
                      </summary>${sec.items.length ? tbl(sec.items) : '<p class="muted small">Пусто. Перетащи сюда предмет.</p>'}\
                      </details>`
                    : `<div class="inv-self" data-gebin=""><h4>На себе и с собой</h4>${
                        sec.items.length
                          ? tbl(sec.items)
                          : '<p class="muted small">Ничего. Перетащи сюда предмет, чтобы вынуть его из контейнера.</p>'
                      }</div>`;
                })
                .join('')}</div>`
            : '<p class="muted">Пусто.</p>'
        }\
        </section>`;
    },
    texts: () =>
      blank
        ? ''
        : (C.texts || [])
            .map(
              t =>
                HTM`<details class="blk story"><summary>${esc(t.title)}</summary><div class="story-body">${
                  t.html || '<p class="muted">Пусто. Напиши во вкладке «Тексты».</p>'
                }</div>\
                  </details>`
            )
            .join(''),
  };
  // условные модификаторы и реакции из черт (данные GCS): клик кладет поправку в корзину к следующему броску
  function cmods() {
    const L = [];
    (D.traits || []).forEach(t =>
      (t.features || []).forEach(f => {
        if (f.type !== 'conditional_modifier' && f.type !== 'reaction_bonus') return;
        const n = (Number(f.amount) || 0) * (f.per_level ? Number(t.levels) || 1 : 1);
        if (n) L.push({ n, text: f.situation || '', from: t.name, re: f.type === 'reaction_bonus' });
      })
    );
    if (!L.length) return '';
    return HTM`<section class="blk"><h3>Условные модификаторы и реакции</h3><ul class="cmods">${L.map(
      x =>
        HTM`<li><button type="button" class="btn ghost sm" data-bskadd="${esc(x.from)}|${x.n}" title="Добавить к следующему броску">${sign(x.n)}</button>\
          <span>${x.re ? '<small class="muted">реакция · </small>' : ''}${esc(x.text)} <small class="muted">(${esc(x.from)})</small>\
          </span></li>`
    ).join('')}\
      </ul>\
      </section>`;
  }
  function traitBlock(title, pred) {
    if (blank)
      return HTM`<section class="blk"><h3>${title}</h3>${Array.from(
        { length: 10 },
        (_, i) => `<div class="row between">${line(title[0] + '_' + i)}${line(title[0] + 'c_' + i, 'num')}</div>`
      ).join('')}\
        </section>`;
    const L = (D.traits || []).filter(pred),
      groups = [...new Set(L.map(t => t.group || ''))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'ru'));
    const li = t => {
      const i = D.traits.indexOf(t),
        lvd = t.can_level || t.points_per_level;
      return HTM`<li>${
        ED()
          ? HTM`<span class="row"><button type="button" class="x" data-gtmv="${i}|-1" title="Выше">▲</button><button type="button" class="x" data-gtmv="${i}|1" title="Ниже">▼</button>\
            <button type="button" class="x" data-gedel="traits|${i}" title="Убрать черту">×</button></span>`
          : ''
      }\
        <span data-tip="${esc(tipOf(t))}">${G.iconOf(S, 't', t)}${G.nameHtml(S, 't', t)}${
          lvd
            ? HTM` <span class="stepper sm"><button type="button" data-gtl="${i}|-1" title="Уровень ниже">−</button><b>${G.lv(t)}</b>\
              <button type="button" data-gtl="${i}|1" title="Уровень выше">+</button></span>`
            : ''
        }\
        ${t.cr ? ` ${R('Самоконтроль: ' + G.nice(t.name), Number(t.cr), '', '')}` : ''}${
          (t.mods || []).filter(m => m.on).length
            ? `<small class="muted"> · ${t.mods
                .filter(m => m.on)
                .map(m => esc(m.name))
                .join(', ')}</small>`
            : ''
        }\
        ${t.notes ? `<small class="muted"> · ${esc(t.notes)}</small>` : ''}${
          t.local_notes
            ? `<small class="muted g-tn" title="${esc(t.local_notes)}"> · ${esc(String(t.local_notes).slice(0, 90))}${String(t.local_notes).length > 90 ? '…' : ''}</small>`
            : ''
        }\
        ${ED() ? ` <input class="small g-tg" data-gtg="${i}" value="${esc(t.group || '')}" placeholder="группа" list="gtgl">` : ''}${
          G.descOf(S, t) ? `<details class="g-td"><summary>описание</summary><p>${esc(G.descOf(S, t))}</p></details>` : ''
        }</span>\
        <b class="${G.traitCost(t) < 0 ? 'bad' : ''}">${G.traitCost(t)}</b></li>`;
    };
    return HTM`<section class="blk"><h3>${title}</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-gadd="trait">${icon('plus')}Добавить \
      черту</button>\
      </div><datalist id="gtgl">${[...new Set((D.traits || []).map(t => t.group).filter(Boolean))]
        .map(g => `<option value="${esc(g)}">`)
        .join('')}\
      </datalist>${
        L.length
          ? groups
              .map(
                g =>
                  `${g ? `<h4 class="g-grp">${esc(g)}</h4>` : ''}<ul class="g-tr">${L.filter(t => (t.group || '') === g)
                    .map(li)
                    .join('')}</ul>`
              )
              .join('')
          : '<p class="muted">Нет.</p>'
      }\
      </section>`;
  }
  const sys = 'gurps4';
  [
    ['hero', 'Шапка с портретом', 12, 6, 190, 40],
    ['attrs', 'Атрибуты', 12, 3, 100, 24],
    ['derived', 'Вторичные, ЕЖ и ЕУ', 12, 5, 190, 40],
    ['points', 'Очки', 6, 6, 86, 44],
    ['adv', 'Преимущества', 6, 5, 94, 40],
    ['dis', 'Недостатки', 6, 5, 94, 40],
    ['cmods', 'Условные модификаторы', 6, 4, 94, 30],
    ['skills', 'Навыки', 12, 8, 124, 100],
    ['techniques', 'Техники', 12, 4, 124, 40],
    ['spells', 'Заклинания', 12, 6, 190, 80],
    ['defense', 'Защита и атаки', 12, 6, 190, 50],
    ['enc', 'Нагрузка', 6, 5, 90, 44],
    ['equip', 'Снаряжение', 12, 7, 190, 90],
    ['texts', 'Все тексты', 12, 6, 190, 120],
  ].forEach(([id, name, w, h, cw, ch]) =>
    Tpl.reg('gurps.' + id, {
      system: sys,
      group: 'Блоки',
      name,
      size: { w, h },
      csize: { w: cw, h: ch },
      frame: false,
      render: () => B[id](),
    })
  );
  // Калькулятор урона (GURPS Basic Set: множители типа урона — с. B379; части тела — B398–399; шок и тяжелая рана — B419–420)
  const DT = {
    cr: ['дробящий (cr)', 1],
    cut: ['режущий (cut)', 1.5],
    imp: ['колющий (imp)', 2],
    'pi-': ['пробивающий малый (pi−)', 0.5],
    pi: ['пробивающий (pi)', 1],
    'pi+': ['пробивающий крупный (pi+)', 1.5],
    'pi++': ['пробивающий огромный (pi++)', 2],
    burn: ['ожог (burn)', 1],
    cor: ['кислота (cor)', 1],
    tox: ['яд (tox)', 1],
    fat: ['усталость (fat)', 1],
  };
  const LOC = {
    torso: 'Торс',
    vitals: 'Жизненно важные органы',
    skull: 'Череп',
    eye: 'Глаз',
    face: 'Лицо',
    neck: 'Шея',
    limb: 'Рука или нога',
    ext: 'Кисть или стопа',
    groin: 'Пах',
  };
  // расчет травмы — общий с атакой по цели на столе (GURPS4.injury)
  const injury = (o, hp) => G.injury({ ...o, hp, flex: o.flex === '1', half: o.half === '1' });
  function injuryDialog() {
    const c = calc(),
      last = (typeof rollLog !== 'undefined' && rollLog[0] && /^Урон/.test(rollLog[0].title) && Number(rollLog[0].total)) || '';
    const box = G$.Rules.modal(
      HTM`<h2>Получить урон</h2><div class="grid2"><label class="f">Базовый урон (результат броска)<input type="number" min="0" data-ij="dmg" value="${last}">\
        </label><label class="f">Тип урона<select data-ij="type">${Object.entries(DT)
          .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">СП цели в этом месте<input type="number" min="0" data-ij="dr" value="0"></label>\
        <label class="f">Делитель брони<select data-ij="div">${[1, 2, 3, 5, 10, 100]
          .map(n => `<option value="${n}">${n === 1 ? 'нет' : '(' + n + ')'}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">Куда попали<select data-ij="loc">${Object.entries(LOC)
        .map(([k, n]) => `<option value="${k}">${n}</option>`)
        .join('')}</select>\
        </label>
      <label class="f">Усиленное СП, уровень<input type="number" min="0" max="5" data-ij="hardened" value="0">\
        </label>
      <label class="f">Броня в этом месте<select data-ij="flex"><option value="0">жесткая или нет</option>\
        <option value="1">гибкая (тупая травма)</option></select></label>
      <label class="f">Уязвимость к этому урону<select data-ij="vuln">\
        <option value="1">нет</option><option value="2">×2</option><option value="3">×3</option><option value="4">×4</option>\
        </select></label>
      <label class="f">Устойчивость к травмам<select data-ij="tol"><option value="">нет</option>\
        <option value="unliving">неживой</option><option value="homog">однородный</option><option value="diffuse">рассеянный</option>\
        </select></label>
      <label class="f">Дальше половинной дистанции<select data-ij="half"><option value="0">нет</option>\
        <option value="1">да, урон вдвое меньше</option></select></label>
      <label class="f">Взрыв: ярдов от центра (0 — не взрыв)<input type="number" min="0" \
        data-ij="expl" value="0"></label></div><div class="ij-r"></div>
      <div class="row gap"><button type="button" class="btn" data-ijok="1">${icon('check')}\
        Применить</button>\
        <label class="chk"><input type="checkbox" data-ijshock checked><span>добавить шок</span></label></div>
      <p class="small muted">По GURPS Basic Set: \
        множители типа урона (с. B379), части тела (B398–399), шок и тяжелая рана (B419–420). Гибкая броня, взрывы и уязвимости не учитываются.</p>`
    );
    const get = () => {
      const o = {};
      box.querySelectorAll('[data-ij]').forEach(i => (o[i.dataset.ij] = i.value));
      return o;
    };
    // СП подставляется с листа: надетые доспехи на выбранной части тела против этого типа урона; число можно поправить
    const fillDr = () => {
      const o = get(),
        el = box.querySelector('[data-ij="dr"]');
      if (el && G.DRLOC[o.loc]) el.value = G.drAt(D, o.loc, o.type);
      // гибкая броня и устойчивость к травмам тоже берутся с листа
      const P = G.targetProps(D, o.loc),
        fx = box.querySelector('[data-ij="flex"]'),
        tl = box.querySelector('[data-ij="tol"]');
      if (fx) fx.value = P.flex ? '1' : '0';
      if (tl && !tl.dataset.touched) tl.value = P.tol;
    };
    box.querySelectorAll('[data-ij="loc"], [data-ij="type"]').forEach(x => x.addEventListener('change', fillDr));
    fillDr();
    const draw = () => {
      const o = get(),
        r = injury(o, c.hp);
      $('.ij-r', box).innerHTML =
        HTM`<p>Пробило броню: <b>${r.pen}</b>${r.blunt ? ' · тупая травма' : ` · множитель ×${r.m}`} · травма: <b class="${r.inj ? 'bad' : ''}">${r.inj}</b> ${r.fat ? 'ЕУ' : 'ЕЖ'} \
          (останется ${r.fat ? c.fp - (D.fpLost || 0) - r.inj : c.hp - (D.hpLost || 0) - r.inj})</p>
      ${r.shock ? `<p>Шок: −${r.shock} к ЛВ и ИН на следующий ход.</p>` : ''}\
          ${
            r.major
              ? `<p class="bad">${r.crip ? 'Конечность искалечена. ' : ''}Тяжелая рана: бросок ЗД${r.kd ? ' ' + r.kd : ''}, при провале — оглушение и падение.</p>`
              : ''
          }\
          ${r.note.map(n => `<p class="small muted">${n}</p>`).join('')}`;
    };
    box.oninput = box.onchange = draw;
    draw();
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-ijok]')) return;
      const o = get(),
        r = injury(o, c.hp);
      if (!r.inj) {
        $('#mdl').remove();
        return toast('Урон не прошел броню');
      }
      if (r.fat) D.fpLost = (Number(D.fpLost) || 0) + r.inj;
      else D.hpLost = (Number(D.hpLost) || 0) + r.inj;
      if (r.shock && $('[data-ijshock]', box).checked) {
        G$.Conds.remove(D, 'shock');
        const x = G$.Conds.add('gurps4', D, 'shock');
        x.n = r.shock;
        x.rounds = 1;
      }
      $('#mdl').remove();
      toast(
        `Травма ${r.inj} ${r.fat ? 'ЕУ' : 'ЕЖ'}${r.shock ? ', шок −' + r.shock : ''}${r.major ? '. Тяжелая рана: бросок ЗД' + (r.kd || '') : ''}`
      );
      save(true);
    });
  }
  // урон: "2d+1 cut" → бросок
  function rollDmg(str, title) {
    const m = String(str).match(/(\d+)d([+-]\d+)?(?:x(\d+))?/);
    if (!m) return toast('Не понял урон: ' + str, 'bad');
    rollAny({ kind: 'expr', title: 'Урон: ' + title, expr: `${m[1]}d6${m[2] || ''}` });
  }
  function render(root, sys, c, saveFn, rer) {
    bind(sys, c, saveFn, rer, false);
    Dice.fate = null;
    Dice.aspects = null;
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme, c.colors);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    root.onclick = e => {
      const b = e.target.closest('button,[data-act]');
      if (!b) return;
      if (Campaign.onClick(b, rerender)) return;
      if (G$.Conds.click(b, 'gurps4', D, () => save(true))) return;
      if (b.dataset.ptab) {
        curTab = b.dataset.ptab;
        return rerender();
      }
      if (b.dataset.act === 'portrait') {
        api.imgPick().then(img => {
          if (img) {
            C.portrait = img;
            save(true);
          }
        });
        return;
      }
      if (b.dataset.glost) {
        const [k, n] = b.dataset.glost.split('|');
        D[k] = Math.max(0, (Number(D[k]) || 0) + Number(n));
        return save(true);
      }
      if (b.dataset.gdmg) return rollDmg(b.dataset.gdmg, b.dataset.gdt);
      if (b.dataset.ginj) return injuryDialog();
      if (b.dataset.gdrop !== undefined) {
        const it = D.equip[b.dataset.gdrop];
        it.equipped = it.equipped === false;
        toast(it.equipped ? `Поднят: ${it.name}` : `Сброшен: ${it.name} — вес не идет в нагрузку`);
        return save(true);
      }
      if (b.dataset.gtl) {
        const [i, n] = b.dataset.gtl.split('|'),
          t = D.traits[i];
        t.levels = Math.max(1, (Number(t.levels) || 1) + Number(n));
        return save(true);
      }
      if (b.dataset.gtmv) {
        const [i, n] = b.dataset.gtmv.split('|').map(Number),
          k = i + n;
        if (k < 0 || k >= D.traits.length) return;
        [D.traits[i], D.traits[k]] = [D.traits[k], D.traits[i]];
        return save(true);
      }
      if (b.dataset.gadd) return G$.Rules.compendium('', b.dataset.gadd, { side: true });
      if (b.dataset.gesort) {
        // порядок предметов: по названию (как показано), категории, цене или весу; повторное нажатие ничего не ломает
        const k = b.dataset.gesort,
          nm = x => G.ruName(S, 'e', x) || x.name || '',
          num = t => Number(String(t ?? '').replace(/[^\d.]/g, '')) || 0,
          key = {
            name: nm,
            cat: x => ((x.tags || [])[0] || x.grp || '') + ' ' + nm(x),
            price: x => -num(x.value),
            weight: x => -G.lbs(x.weight),
          }[k];
        D.equip.sort((x, y) => (typeof key(x) === 'number' ? key(x) - key(y) : String(key(x)).localeCompare(String(key(y)), 'ru')));
        return save(true);
      }
      if (b.dataset.gend) {
        const [id, v, n] = b.dataset.gend.split('|'),
          r = String(rollAny({ kind: 'gurps', target: Number(v), title: n + ': прийти в себя', noBasket: true })),
          raw = Number(r.split('/')[0]);
        if (raw <= Number(v) && raw < 17) {
          G$.Conds.remove(D, id);
          toast(n + ' снято');
          return save(true);
        }
        return toast('Не удалось: состояние остается');
      }
      // правка на месте (режим «Редактировать»)
      if (b.dataset.gea) {
        const [k, n] = b.dataset.gea.split('|');
        D.attrs[k] = (Number(D.attrs[k]) || 0) + Number(n);
        return save(true);
      }
      if (b.dataset.ges) {
        const [i, n] = b.dataset.ges.split('|'),
          sk = D.skills[i],
          p = Number(sk.points) || 0;
        sk.points = sk.tech ? Math.max(0, p + Number(n)) : G.skillStep(sk, Number(n) > 0);
        return save(true);
      }
      if (b.dataset.geq) {
        const [i, n] = b.dataset.geq.split('|');
        D.equip[i].qty = Math.max(1, (Number(D.equip[i].qty) || 1) + Number(n));
        return save(true);
      }
      if (b.dataset.gedel) {
        const [k, i] = b.dataset.gedel.split('|');
        const x = D[k][i];
        if (!x || !confirm(`Убрать «${(k === 'equip' && G.ruName(S, 'e', x)) || x.name}»?`)) return;
        if (k === 'equip') dropItem(x);
        else D[k].splice(Number(i), 1);
        return save(true);
      }
      // продажа за полцены: одна штука; последняя — вместе с обвесами, содержимое контейнера остается у персонажа
      if (b.dataset.gesell !== undefined) {
        const x = D.equip[Number(b.dataset.gesell)];
        if (!x) return;
        const last = (Number(x.qty) || 1) <= 1,
          A = last ? Inv.atts(D.equip, x) : [],
          sum = [x, ...A].reduce((n, y) => n + G.priceOf(S, { ...y, qty: 1 }) * (y === x ? 1 : Number(y.qty) || 1), 0) * 0.5,
          nm = G.ruName(S, 'e', x) || x.name,
          fmt = v => (G.mrule(S) ? G.coins(v) : '$' + Math.round(v * 100) / 100);
        if (!confirm(`Продать «${nm}»${A.length ? ' с обвесами' : ''} за ${fmt(sum)}?`)) return;
        D.money = Math.round(((Number(D.money) || 0) + sum) * 100) / 100;
        if (last) dropItem(x);
        else x.qty = (Number(x.qty) || 1) - 1;
        toast(`Продано: ${nm}, +${fmt(sum)}`);
        return save(true);
      }
      // вкладки инвентаря, размер надписей, столбцы
      if (b.dataset.getabadd) {
        return (async () => {
          const n = String((await G$.askText('Название вкладки', 'Оружие')) || '').trim();
          if (!n) return;
          D.invTabs = [...new Set([...(D.invTabs || []), n])];
          invView().tab = n;
          save(true);
        })();
      }
      if (b.dataset.getabdel !== undefined || (e.target.dataset && e.target.dataset.getabdel !== undefined)) {
        const n = (e.target.dataset.getabdel ?? b.dataset.getabdel) || '';
        if (!confirm(`Убрать вкладку «${n}»? Предметы останутся во вкладке «Все».`)) return;
        D.invTabs = (D.invTabs || []).filter(t => t !== n);
        (D.equip || []).forEach(x => x.tab === n && delete x.tab);
        invView().tab = '';
        return save(true);
      }
      if (b.dataset.getab !== undefined) {
        invView().tab = b.dataset.getab;
        return save(true);
      }
      if (b.dataset.gefs) {
        invView().fs = b.dataset.gefs;
        return save(true);
      }
      if (b.dataset.gecols) {
        invView().cols = Number(b.dataset.gecols);
        return save(true);
      }
      if (b.dataset.gcov !== undefined) {
        const s = D.skills[Number(b.dataset.gcov)];
        if (!s) return;
        return (async () => {
          const v = await G$.askText(
            'Какие навыки заполняет (через запятую, английские названия как в требованиях: Naturalist, Biology…)',
            (s.covers || []).join(', ')
          );
          if (v == null) return;
          s.covers = v
            .split(/[,;]/)
            .map(x => x.trim())
            .filter(Boolean);
          save(true);
        })();
      }
      if (b.dataset.gpts) {
        return (async () => {
          const n = Number(String((await G$.askText('Сколько очков выдать (можно со знаком минус)', '5')) || '').replace(',', '.'));
          if (!Number.isFinite(n) || !n) return;
          const why = (await G$.askText('За что (необязательно)', 'Заработано')) || 'Заработано';
          (D.ptsLog = Array.isArray(D.ptsLog) ? D.ptsLog : []).push({ when: new Date().toISOString().replace(/\.\d+Z/, 'Z'), pts: n, why });
          D.total = (Number(D.total) || 0) + n;
          toast(`Очки: ${n > 0 ? '+' : ''}${n} — ${why}`);
          save(true);
        })();
      }
      if (b.dataset.gfadd) {
        (C.facts = C.facts || []).push({ k: '', v: '' });
        return save(true);
      }
      if (b.dataset.gfdel !== undefined) {
        C.facts.splice(Number(b.dataset.gfdel), 1);
        return save(true);
      }
    };
    // снаряжение: перетаскивание предмета на другой предмет (встать перед ним, в тот же контейнер) или на контейнер (лечь внутрь)
    root.ondragstart = e => {
      const tr = e.target.closest && e.target.closest('[data-gedrag]');
      if (!tr) return;
      e.dataTransfer.setData('text/plain', 'ge:' + tr.dataset.gedrag);
      e.dataTransfer.effectAllowed = 'move';
      root._ge = Number(tr.dataset.gedrag);
    };
    root.ondragend = () => {
      root._ge = null;
      $$('.dropto', root).forEach(x => x.classList.remove('dropto'));
    };
    root.ondragover = e => {
      if (root._ge == null) return;
      const t = e.target.closest('[data-getabdrop], [data-gedrag], [data-gebin]');
      if (!t) return;
      e.preventDefault();
      $$('.dropto', root).forEach(x => x !== t && x.classList.remove('dropto'));
      t.classList.add('dropto');
    };
    root.ondrop = e => {
      if (root._ge == null) return;
      const L = D.equip,
        it = L[root._ge],
        row = e.target.closest('[data-gedrag]'),
        bin = e.target.closest('[data-gebin]');
      const tabT = e.target.closest('[data-getabdrop]');
      root._ge = null;
      // на вкладку: предмет (или контейнер со всем содержимым) переходит туда; из чужого контейнера он вынимается
      if (it && tabT) {
        e.preventDefault();
        const n = tabT.dataset.getabdrop || '';
        if (Inv.parent(L, it)) {
          it.inside = '';
          delete it.att;
        }
        if (n) it.tab = n;
        else delete it.tab;
        toast(n ? `Во вкладке «${n}»` : 'Без вкладки');
        return save(true);
      }
      if (!it || (!row && !bin)) return;
      e.preventDefault();
      delete it.att;
      const inside = x => {
        for (let y = x, n = 0; y && n < 8; y = Inv.parent(L, y), n++) if (y === it) return true;
        return false;
      };
      if (row) {
        const tg = L[Number(row.dataset.gedrag)];
        if (!tg || tg === it) return;
        const par = Inv.parent(L, tg);
        if (par && inside(par)) return toast('Нельзя положить контейнер в самого себя', 'bad');
        it.inside = tg.inside || '';
        L.splice(L.indexOf(it), 1);
        L.splice(L.indexOf(tg), 0, it);
      } else {
        const id = bin.dataset.gebin,
          bx = id && L.find(x => Inv.id(x) === id);
        if (bx && inside(bx)) return toast('Нельзя положить контейнер в самого себя', 'bad');
        it.inside = id || '';
        if (bx) bx.box = true;
      }
      return save(true);
    };
    root.oninput = root.onchange = e => {
      const t = e.target,
        live = e.type === 'change';
      if (Campaign.onInput(t, live)) return;
      if (t.dataset.gen) {
        C.name = t.value;
        return save(false);
      }
      if (t.dataset.gein !== undefined && live) {
        const it = D.equip[t.dataset.gein];
        it.inside = t.value;
        if (t.value) {
          const bx = D.equip.find(x => Inv.id(x) === t.value);
          if (bx) bx.box = true;
        }
        return save(true);
      }
      // СЛ лука или арбалета у предмета (Basic Set, с. 270); пусто — СЛ стрелка
      if (t.dataset.gbst !== undefined && live) {
        const it = D.equip[t.dataset.gbst],
          n = Math.round(Number(t.value));
        if (!it) return;
        if (n > 0) it.bowST = n;
        else delete it.bowST;
        return save(true);
      }
      if (t.dataset.gebox !== undefined && live) {
        D.equip[t.dataset.gebox].box = t.checked;
        return save(true);
      }
      if (t.dataset.gworn !== undefined && live) {
        D.equip[t.dataset.gworn].worn = t.checked;
        return save(true);
      }
      if (t.dataset.gtg !== undefined) {
        D.traits[t.dataset.gtg].group = t.value;
        return save(false);
      }
      if (t.dataset.gfk !== undefined) {
        C.facts[t.dataset.gfk].k = t.value;
        return save(false);
      }
      if (t.dataset.gfv !== undefined) {
        C.facts[t.dataset.gfv].v = t.value;
        return save(false);
      }
      if (t.dataset.gcoin !== undefined && live) {
        D.money = G.coinsRead(t);
        return save(true);
      }
      if (t.dataset.gmoney !== undefined && live) {
        D.money = Math.max(0, Number(t.value) || 0);
        return save(false);
      }
      if (t.dataset.geon !== undefined && live) {
        D.equip[t.dataset.geon].equipped = t.checked;
        return save(true);
      }
    };
  }
  return { render, bind, ctx, B, edit: v => Sheet.edit(v), editing: () => Sheet.editing() };
})();

export { GSheet };
