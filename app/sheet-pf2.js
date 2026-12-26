import { DollD20 } from './doll-d20.js';
import { G$, reg } from './reg.js';
import { HTM, Ammo, Dice, Inv, askForm, esc, icon, portraitHtml, setTheme, sign, toast } from './util.js';
import { Tpl } from './sheet-layout.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { Conds } from './conds.js';
import { PF2 } from './engine-pf2.js';
import { pfU, ruSub, trDesc, trHtml } from './tr-view.js';
import { SysUi } from './sys-ui.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ PSheet: () => PSheet });
// Лист Pathfinder 2e: виджеты pf2.* для шаблонов. Каждый бросок открывает окно с модификаторами (типы, переключатели,
// удача/неудача, КС). Удары — три кнопки атаки со штрафом за повторные, урон и критический урон. ОЗ, «при смерти», «ранен», очки героя.
// VTT Workshop © Sardor Isakhodjaev
const PSheet = (() => {
  let S,
    C,
    D,
    save = () => {},
    rerender = () => {},
    blank = false,
    curTab = null,
    last = null;
  const P = PF2,
    K = () => (last = P.calc(S, D)),
    sg = P.sg,
    L = () => S.lib || {};
  const line = (id, cls = '') => `<span class="ffl ${cls}" data-ff="t" data-fn="${id}" data-fv=""></span>`;
  // кнопка броска: ключ статистики, по клику открывается окно модификаторов
  const R = (key, v, label = sg(v)) =>
    blank
      ? ''
      : HTM`<button type="button" class="roll${last && hasCond(key) ? ' cnd-dis' : ''}" data-pr="${esc(key)}" data-tip="d20 ${sg(v)} — открыть модификаторы">${label}\
        </button>`;
  // отметка на кнопке броска — только если состояние (или свой бафф) дает этому броску штраф, а не при любом состоянии
  const hasCond = key => {
    try {
      return ((statOf(key) || {}).mods || []).some(m => m.cond && Number(m.v) < 0);
    } catch (e) {
      return false;
    }
  };
  const rk = r => `<span class="pr-rk r${r}" data-tip="${P.RANK[r]}">${P.RK1[r]}</span>`;
  function bind(sys, c, saveFn, rer, isBlank) {
    S = sys;
    C = c;
    D = c.data;
    save = saveFn || (() => {});
    rerender = rer || (() => {});
    blank = !!isBlank;
    Campaign.bind(sys, c, save, blank);
  }
  const ctx = () => ({ sys: S, c: C, blank, vals: () => (S.lib ? P.values(S, C) : {}) });
  function statOf(key) {
    const k = last || K();
    if (key === 'per' || key === 'init') return k.per;
    if (key === 'ac') return k.AC;
    if (key === 'cdc') return k.classDC;
    if (key === 'spatk') return k.spAtk;
    if (key === 'spdc') return k.spDC;
    if (key.startsWith('save:')) return k.saves[key.slice(5)];
    if (key.startsWith('sk:')) return k.skills.find(s => s.id === key.slice(3)) || k.lore.find(s => s.id === key.slice(3));
    return null;
  }
  // руны предмета: оружие — потенция (+N к атаке) и «Разящий удар» (кости урона), доспех — потенция (+N к КД) и «Устойчивость» (+N к спасброскам)
  const runeCtl = (e, i, t) => {
    const sel = (key, ttl, lab) =>
      HTM`<label class="small muted" data-tip="${esc(ttl)}">${lab} <select data-prune="${i}|${key}">${[0, 1, 2, 3]
        .map(n => `<option value="${n}"${(Number(e[key]) || 0) === n ? ' selected' : ''}>${n ? '+' + n : '—'}</option>`)
        .join('')}</select></label>`;
    if (t === 'weapon')
      return HTM` <span class="p2-rune">${sel('potency', 'Руна потенции оружия: бонус предмета к атаке', 'пот.')}${sel('striking', 'Руна «Разящий удар»: +1 кость урона (улучшенный +2, высший +3)', 'раз.')}</span>`;
    if (t === 'armor')
      return HTM` <span class="p2-rune">${sel('potency', 'Руна потенции доспеха: бонус предмета к КД', 'пот.')}${sel('resilient', 'Руна устойчивости: бонус предмета к спасброскам', 'уст.')}</span>`;
    return '';
  };
  const B = {
    hero: () => {
      if (blank)
        return HTM`<section class="blk hero"><div class="portrait"><span>Портрет</span></div><div><div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>\
          <div class="facts">${['Народ', 'Наследие', 'Предыстория', 'Класс', 'Уровень', 'Опыт']
            .map(k => `<div class="fact"><b>${k}</b>${line('f_' + k)}</div>`)
            .join('')}</div>\
          </div></section>`;
      const k = K(),
        an = k.an,
        her = (L().heritages || []).find(h => h.id === D.her),
        bg = (L().backgrounds || []).find(b => b.id === D.bg);
      return HTM`<section class="blk hero"><div class="portrait" data-act="portrait">${portraitHtml(C)}</div>\
        <div><h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>
        <div class="facts"><div class="fact"><b>Класс</b>${k.c ? `<span data-tip="${esc(k.c.name)}">${P.ru1(k.c.id, k.c.name)}</span>` : '—'} ${k.lv}</div>\
        <div class="fact"><b>Народ</b>${an ? `<span data-tip="${esc(an.name)}">${P.ru1(an.id, an.name)}</span>` : '—'}${her ? ' · ' + `<span data-tip="${esc(her.name)}">${esc(P.herRu(her))}</span>` : ''}</div><div class="fact">\
        <b>Предыстория</b>${bg ? `<span data-tip="${esc(bg.name)}">${esc(P.bgRu(bg))}</span>` : '—'}</div><div class="fact"><b>Ключевая</b>${P.ABN[k.key] || '—'}</div>${(
          C.facts || []
        )
          .filter(f => f.v)
          .map(f => `<div class="fact"><b>${esc(f.k)}</b>${esc(f.v)}</div>`)
          .join('')}\
        
        \
        <div class="fact">\
        <b>Очки героя</b><span class="stepper"><button type="button" data-phero="-1">−</button><b>${D.hero ?? 1}</b><button type="button" data-phero="1">+</button>\
        </span></div></div></div></section>`;
    },
    abilities: () => {
      const k = blank ? null : K();
      return HTM`<section class="blk"><h3>Характеристики</h3><div class="d-ab">${P.AB.map(
        a =>
          HTM`<div class="d-a"><small>${P.ABN[a]}</small>${
            blank
              ? line('ab_' + a, 'num big')
              : `<b class="pr-am" data-tip="${esc(k.A.log[a].join(', ') || 'без повышений')}">${sg(k.M[a])}</b>`
          }\
            </div>`
      ).join('')}\
        </div>\
        </section>`;
    },
    defense: () => {
      if (blank)
        return HTM`<section class="blk"><div class="d-cb">${[
          'КД',
          'ОЗ макс.',
          'ОЗ сейчас',
          'Временные',
          'Скорость',
          'КС класса',
          'Восприятие',
          'Щит',
        ]
          .map(n => `<div><small>${n}</small>${line('df_' + n, 'num')}</div>`)
          .join('')}</div>\
          <p>При смерти ○○○○ · Ранен ○○○ · Очки героя ○○○</p></section>`;
      const k = K(),
        hp = D.hp || { lost: 0, temp: 0 },
        cur = Math.max(0, k.hpMax - (hp.lost || 0)),
        pips = (key, n, max) =>
          Array.from(
            { length: max },
            (_, i) => `<button type="button" class="pip${i < n ? ' on' : ''}" data-ppip="${key}|${i + 1}"></button>`
          ).join('');
      // ночной отдых — в общей шапке листа (quick.js, data-fw передает нажатие сюда), в блоке его не повторяем
      return HTM`<section class="blk"><div class="d-cb"><div><small data-tip="Класс доспеха (AC)" aria-label="Класс доспеха (AC)">КД</small><button type="button" class="roll big" data-pr="ac" data-tip="Разбор КД">${k.AC.v}</button>${
        k.shield
          ? HTM`<label class="chk small"><input type="checkbox" data-pshield="1"${D.shieldUp ? ' checked' : ''}><span>щит поднят (+${k.shield.ac})</span>\
            </label>`
          : ''
      }\
        </div>
        \
        <div>\
        <small>Очки здоровья</small><span class="stepper"><button type="button" data-php="1">−</button><b class="big${cur === 0 ? ' bad' : ''}">${cur}</b>\
        <small>/ ${k.hpMax}</small><button type="button" data-php="-1">+</button></span></div>
        <div class="hp-io"><small>Урон или лечение</small>\
        <div class="hp-in"><input type="number" min="0" data-phpn="1" placeholder="число" aria-label="Урон или лечение"><span class="hp-btns"><button type="button" class="btn sm" data-hpbtn="heal">Лечение</button><button type="button" class="btn sm danger" data-hpbtn="dmg">Урон</button></span></div></div><div><small>Временные</small>\
        <input type="number" min="0" data-ptmp="1" value="${hp.temp || 0}" style="width:5rem" aria-label="Временные ОЗ"></div>
        <div><small>Восприятие ${rk(k.per.rank)}</small>${R('per', k.per.v)}</div>\
        <div><small>Инициатива</small>${R('init', k.per.v)}</div><div><small>КС класса ${rk(k.R.classdc)}</small><button type="button" class="roll" data-pr="cdc" \
        data-tip="Разбор">${k.classDC.v}</button>\
        </div><div><small>Скорость</small><b>${k.speed} фт.</b></div></div>
        <div class="row gap p-dw"><span class="p-pips"><span>При смерти</span>${pips('dying', D.dying || 0, 4)}</span>\
        <span class="p-pips"><span>Ранен</span>${pips('wounded', D.wounded || 0, 3)}</span></div>${
          D.dead ? '<p class="bad">Персонаж погиб («при смерти» дошло до предела).</p>' : ''
        }
        <h4>Состояния</h4>${Conds.chips('pf2e', D)}
        \
        <h4>Свои бонусы и штрафы</h4>${
          (D.buffs || []).length
            ? HTM`<ul class="pbf">${D.buffs
                .map(
                  (b, i) =>
                    HTM`<li><label class="chk small"><input type="checkbox" data-pbon="${i}"${b.on !== false ? ' checked' : ''}><span>${esc(b.name || 'Бонус')} <b>${sign(Number(b.v) || 0)}\
                      </b> \
                      <small class="muted">${BT[b.type || 'untyped']} · ${BS[b.sel || 'all']}</small>\
                      </span></label><button type="button" class="x" data-pbdel="${i}" data-tip="Убрать" aria-label="Убрать">×</button></li>`
                )
                .join('')}\
              </ul>`
            : ''
        }\
        
        \
        <div class="row gap pbf-n"><button type="button" class="btn ghost sm" data-pbadd="1">${icon('plus')}Добавить бонус или штраф</button></div></section>`;
    },
    saves: () => {
      const k = blank ? null : K();
      return HTM`<section class="blk"><h3>Спасброски</h3><table class="g-sk">${[
        ['fortitude', 'Стойкость', 'ТЕЛ'],
        ['reflex', 'Реакция', 'ЛОВ'],
        ['will', 'Воля', 'МДР'],
      ]
        .map(
          ([id, n, a]) =>
            HTM`<tr><td>${blank ? '○' : rk(k.saves[id].rank)}</td><td>${n} <small class="muted">${a}</small></td><td>${
              blank ? line('sv_' + id, 'num') : R('save:' + id, k.saves[id].v)
            }</td>\
              </tr>`
        )
        .join('')}\
        </table>\
        </section>`;
    },
    skills: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk">${Object.entries(P.SK)
          .map(
            ([id, [n, a]]) => `<tr><td>○</td><td>${n} <small class="muted">${P.ABR[a]}</small></td><td>${line('sk_' + id, 'num')}</td></tr>`
          )
          .join('')}\
          ${[0, 1].map(i => `<tr><td>○</td><td>Знания ${line('lo_' + i)}</td><td>${line('lov_' + i, 'num')}</td></tr>`).join('')}</table>\
          </section>`;
      const k = K(),
        src = P.skillSrc(L(), D);
      return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk">${[...k.skills, ...k.lore]
        .map(s => {
          const from = s.lore ? s.src : src[s.id] && s.rank ? src[s.id] : '';
          return HTM`<tr><td>${rk(s.rank)}</td><td><span data-tip="${esc(s.en || s.id)}">${esc(s.name)}</span> <small class="muted">${P.ABR[s.attr]}</small>${
            from && from !== 'свой выбор' ? ` <small class="p2-src">${esc(from)}</small>` : ''
          }</td><td>${R('sk:' + s.id, s.v)}</td>\
            </tr>`;
        })
        .join('')}\
        </table>${
          k.chkPen ? `<p class="muted small">Штраф доспеха ${k.chkPen} к навыкам на СИЛ и ЛОВ (не хватает Силы).</p>` : ''
        }</section>`;
    },
    strikes: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Удары</h3><table class="g-sk"><tr><th>Оружие</th><th>Атака</th><th>Урон</th><th>Признаки</th>\
          </tr>${Array.from(
            { length: 5 },
            (_, i) =>
              HTM`<tr><td>${line('st_' + i)}</td><td>${line('sta_' + i, 'num')}</td><td>${line('std_' + i)}</td><td>${line('stt_' + i)}</td>\
                </tr>`
          ).join('')}\
          </table>\
          </section>`;
      const k = K(),
        A = P.strikes(S, D, k);
      return HTM`<section class="blk"><h3>Удары</h3><div class="p2-scroll"><table class="g-sk g-wp p2-wp"><tr><th>Оружие</th><th>Атака (1-я / 2-я / 3-я)</th>\
        <th>Урон</th><th>Признаки</th></tr>${A.map(
          (a, i) =>
            HTM`<tr${a.thrown ? ' class="p2-throw"' : ''}><td>${esc(a.name)}${a.range ? ` <small class="muted">${a.thrown ? 'дальность' : 'шаг'} ${a.range} фт.</small>` : ''}</td>\
              <td><span class="row gap">${a.map
                .map(
                  (m, j) =>
                    `<button type="button" class="roll" data-pstr="${i}|${j}" data-tip="Атака ${j + 1}${m ? ', штраф ' + m : ''}">${sg(a.hit + m)}</button>`
                )
                .join('')}\
              </span>\
              </td><td><button type="button" class="roll" data-wroll='${esc(
                JSON.stringify({ kind: 'expr', title: 'Урон: ' + a.name, expr: a.dmg })
              )}' data-tip="Обычный урон">${esc(a.dmg)}</button> <button type="button" class="roll" data-pcrit="${i}" data-wroll='${esc(
                JSON.stringify({ kind: 'expr', title: 'Критический урон: ' + a.name, expr: a.crit })
              )}' data-tip="${esc(P.critNote(a) + ': ' + a.crit)}">Урон крита</button> <small class="muted">${esc(a.dtype)}</small>\
              </td><td class="muted small">${P.traitsHTML(a.traits)}</td></tr>`
        ).join('')}\
        </table></div>\
        ${ammoBox()}</section>`;
    },
    spells: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Заклинания</h3><div class="d-cb"><div><small>Традиция</small>${line('sp_tr')}</div><div>\
          <small>Атака</small>${line('sp_atk', 'num')}</div><div><small data-tip="Класс сложности заклинаний (DC)" aria-label="Класс сложности заклинаний (DC)">КС</small>${line('sp_dc', 'num')}</div><div><small>Фокус</small>${line('sp_f', 'num')}</div>\
          </div>${Array.from({ length: 12 }, (_, i) => `<div class="row gap">${line('spn_' + i)}${line('spr_' + i, 'num')}</div>`).join(
            ''
          )}\
          </section>`;
      const k = K(),
        sp = (D.spells || []).map(id => (L().spells || []).find(s => s.id === id)).filter(Boolean),
        byR = {};
      sp.forEach(s => {
        const r = s.cantrip ? 0 : s.rank;
        (byR[r] = byR[r] || []).push(s);
      });
      if (!sp.length && !(k.c && k.c.spellcasting))
        return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-padd="spell">${icon('plus')}Добавить \
          заклинание</button></div><p class="muted empty">Заклинаний пока нет. Нажми «Добавить заклинание».</p></section>`;
      const slots = D.slots || {},
        used = D.slotsUsed || {},
        maxR = Math.min(10, Math.ceil(k.lv / 2));
      return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-padd="spell">${icon('plus')}Добавить \
        заклинание</button>${(D.spells || []).length ? `<button type="button" class="btn ghost sm" data-sbook="${esc(C.id)}">${icon('u-spellbook')}Книга заклинаний</button>` : ''}</div><div class="d-cb"><div><small>Традиция</small><b>${P.TRN[D.trad || P.TRAD[D.cls]] || '—'}</b>\
        </div><div><small>Атака ${rk(k.R.spell)}</small>${R('spatk', k.spAtk.v)}</div><div><small data-tip="Класс сложности заклинаний (DC)" aria-label="Класс сложности заклинаний (DC)">КС</small><button type="button" class="roll" data-pr="spdc">${k.spDC.v}\
        </button>\
        </div><div><small>Очки фокуса</small><span class="stepper"><button type="button" data-pfoc="-1">−</button><b>${(D.focus || {}).max - ((D.focus || {}).used || 0) || 0}\
        </b>\
        <small>/ <input type="number" min="0" max="3" data-pfmax="1" value="${(D.focus || {}).max || 0}" style="width:3rem">\
        </small><button type="button" data-pfoc="1">+</button></span></div></div>
        <div class="pr-slots">${Array.from({ length: maxR }, (_, i) => i + 1)
          .map(
            r =>
              HTM`<span class="d-sl"><small>${r} ранг</small><input type="number" min="0" max="9" data-pslot="${r}" value="${slots[r] || 0}" data-tip="Ячеек всего" aria-label="Ячеек всего" style="width:3rem">${Array.from(
                { length: Number(slots[r]) || 0 },
                (_, j) =>
                  HTM`<button type="button" class="pip${j < (used[r] || 0) ? ' on' : ''}" data-pused="${r}|${j + 1}" data-tip="Потрачено" aria-label="Потрачено">\
                    </button>`
              ).join('')}\
                </span>`
          )
          .join('')}\
        </div>
        \
        ${Object.keys(byR)
          .sort((a, b) => a - b)
          .map(
            r =>
              HTM`<h4>${Number(r) ? r + ' ранг' : 'Чары'}</h4>${byR[r]
                .map(
                  s =>
                    HTM`<details class="d-ft"><summary><b>${esc(s.name)}</b> ${ruSub(s, 'muted')} <small class="muted">${esc(
                      s.time ? (/^\d$/.test(s.time) ? '◆'.repeat(Number(s.time)) : s.time) : ''
                    )}${s.range || s.target ? ' · ' + esc(pfU(s.range || s.target)) : ''}${
                      s.save
                        ? ' · спасбросок: ' +
                          ({ fortitude: 'Стойкость', reflex: 'Реакция', will: 'Воля' }[s.save] || s.save) +
                          (s.basic ? ' (простой)' : '')
                        : ''
                    }\
                      </small>${(s.dmg || [])
                        .filter(x => x[0])
                        .map(
                          x =>
                            HTM` <button type="button" class="roll" data-wroll='${esc(
                              JSON.stringify({ kind: 'expr', title: s.name, expr: x[0].replace(/@[^ +]*/g, '0') })
                            )}\
                              '>${esc(x[0])} \
                              ${esc(x[1] === 'untyped' ? '' : P.dtRu(x[1]) || x[1] || '')}</button>`
                        )
                        .join('')}\
                      </summary>\
                      ${trDesc(s, t => `<p class="small">${esc(t)}</p>`)}</details>`
                )
                .join('')}`
          )
          .join('')}\
        </section>`;
    },
    feats: () => {
      if (blank)
        return `<section class="blk"><h3>Черты и особенности</h3>${Array.from(
          { length: 16 },
          (_, i) => `<div class="row gap">${line('fe_' + i)}${line('fel_' + i, 'num')}</div>`
        ).join('')}</section>`;
      const k = K(),
        F = Object.entries(D.feats || {})
          .filter(([slot]) => slot.startsWith('bonus') || Number(slot.split('-')[1]) <= k.lv)
          .map(([slot, id]) => {
            const f = (L().feats || []).find(x => x.id === id);
            return f ? { slot, f } : null;
          })
          .filter(Boolean)
          .sort((a, b) => Number(a.slot.split('-')[1]) - Number(b.slot.split('-')[1]));
      const cf = k.c ? k.c.features.filter(f => f.level <= k.lv) : [],
        bf = P.bgFeats(L(), D),
        bgx = (L().backgrounds || []).find(b => b.id === D.bg),
        her = (L().heritages || []).find(h => h.id === D.her),
        an = k.an,
        VIS = { 'low-light-vision': 'сумеречное зрение', darkvision: 'темное зрение' };
      const origin =
        an || bgx
          ? HTM`<h3>Дано происхождением</h3><ul class="p2-orig">${
              an
                ? HTM`<li><b>От народа (${esc(P.ru1(an.id, an.name))}):</b> ОЗ ${an.hp}, размер ${esc(P.SIZE[an.size] || an.size)}, скорость ${an.speed} фт.${
                    an.vision && an.vision !== 'normal' ? ', ' + esc(VIS[an.vision] || an.vision) : ''
                  }${(an.feats || []).length ? '; особенности: ' + an.feats.map(n => `<span data-tip="${esc(n)}">${esc(P.featRu(n))}</span>`).join(', ') : ''}</li>`
                : ''
            }${
              her
                ? HTM`<li><details class="d-ft"><summary><b>От народа, наследие:</b> <span data-tip="${esc(her.name)}">${esc(P.herRu(her))}</span></summary>\
                  ${trHtml(her.ruDesc, P.herDesc(her), t => `<p class="small">${esc(t)}</p>`)}</details></li>`
                : ''
            }${
              bgx
                ? HTM`<li><b>От предыстории (${esc(P.bgRu(bgx))}):</b> навыки ${esc(bgx.skills.map(s => (P.SK[s] || [s])[0]).join(', ') || '—')}${
                    bgx.lore.length ? '; знания ' + esc(bgx.lore.map(P.loreRu).join(', ')) : ''
                  }${bf.length ? '; черта ' + esc(bf.map(x => x.name).join(', ')) : ''}</li>`
                : ''
            }</ul>`
          : '';
      return HTM`<section class="blk">${origin}<h3>Черты</h3>${bf
        .map(({ name, f }) =>
          f
            ? HTM`<details class="d-ft"><summary><b>${esc(f.name)}</b>${ruSub(f, 'muted')} <small class="p2-src">от предыстории</small> <small class="muted">${P.traitsHTML(f.traits)}</small>\
              </summary>${trDesc(f, t => `<p class="small">${esc(t)}</p>`)}</details>`
            : HTM`<p><b>${esc(name)}</b> <small class="p2-src">от предыстории</small> <small class="muted">без описания</small></p>`
        )
        .join('')}${
        F.map(
          ({ slot, f }) =>
            HTM`<details class="d-ft"><summary><b>${esc(f.name)}</b>${ruSub(f, 'muted')} <small class="muted">${P.SLN[slot.split('-')[0]]}${slot.startsWith('bonus') ? '' : ' ' + slot.split('-')[1]} \
              · ${P.traitsHTML(f.traits)}</small>\
              </summary>${trDesc(f, t => `<p class="small">${esc(t)}</p>`)}</details>`
        ).join('') || (bf.length ? '' : '<p class="muted">Нет. Выбери на шаге «Черты и развитие».</p>')
      }\
        
        \
        ${cf.length ? '<h3>Особенности класса</h3>' : ''}${cf
          .map(
            f =>
              HTM`<details class="d-ft"><summary><b data-tip="${esc(f.name)}">${esc(P.featRu(f.name))}</b> <small class="p2-src">от класса</small> <small class="muted">${f.level} ур.</small></summary>${trDesc(f, t => `<p class="small">${esc(t)}</p>`)}\
                </details>`
          )
          .join('')}\
        </section>`;
    },
    gear: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Снаряжение</h3>${Array.from(
          { length: 14 },
          (_, i) => `<div class="row gap">${line('eq_' + i)}${line('eqb_' + i, 'num')}</div>`
        ).join('')}<p>Монеты: \
          пм ${line('m_pp', 'num')} зм ${line('m_gp', 'num')} см ${line('m_sp', 'num')} мм ${line('m_cp', 'num')}</p>\
          </section>`;
      const k = K(),
        E = D.equip || [],
        m = D.coins || {},
        T = {
          weapon: 'Оружие',
          armor: 'Доспехи',
          shield: 'Щиты',
          equipment: 'Снаряжение',
          consumable: 'Расходники',
          ammo: 'Боеприпасы',
          backpack: 'Контейнеры',
          kit: 'Наборы',
          custom: 'Свое',
        };
      return HTM`<section class="blk"><h3>Снаряжение</h3><p class="muted">Массивность ${k.bulk} · перегруз с ${k.encAt}, предел ${k.maxBulk}${k.bulk > k.encAt ? ' · <b class="bad">перегружен</b>' : ''}\
        ${E.some(e => (e.traits || []).includes('invested')) ? ` · вложено ${E.filter(e => e.invested).length}/10` : ''}</p>${DollD20.html(C, E)}<div class="p2-scroll">${Inv.render(
          E,
          {
            p: 'p',
            head: '<tr><th>Предмет</th><th>Вид</th><th data-tip="Количество" aria-label="Количество">Кол.</th><th>Масс.</th><th>Надето</th><th>Где</th></tr>',
            info: b => {
              const bl = Inv.kids(E, b).reduce(
                (n, x) => n + (x.bulk === 'L' || x.bulk === 0.1 ? 0.1 : Number(x.bulk) || 0) * Inv.qty(x),
                0
              );
              return `внутри массивность ${Math.round(bl * 10) / 10}`;
            },
            empty: '<p class="muted">Здесь появятся вещи. Добавь их из компендиума или на шаге «Снаряжение».</p>',
            row: e => {
              const i = E.indexOf(e),
                t = e.type || 'custom';
              return HTM`<tr><td>${G$.GURPS4 ? G$.GURPS4.artOf(e) : ''}${esc(e.name)}${G$.ItemUse ? ' ' + G$.ItemUse.btn(S, e, i) : ''}${G$.ItemGive ? ' ' + G$.ItemGive.btn(i) : ''}${runeCtl(e, i, t)}</td><td class="muted small">${T[t] || t}</td><td>×${Inv.qty(e)}</td><td class="muted">${e.bulk === 0.1 ? 'L' : e.bulk || '—'}</td>\
                <td>${
                  ['armor', 'shield', 'weapon'].includes(t) && !Inv.inBox(E, e)
                    ? HTM`<label class="chk small"><input type="checkbox" data-pwear="${i}"${e.worn ? ' checked' : ''}><span>${t === 'weapon' ? 'в руках' : 'надето'}</span>\
                      </label>`
                    : ''
                }\
                ${
                  (e.traits || []).includes('invested')
                    ? HTM`<label class="chk small"><input type="checkbox" data-pinv="${i}"${e.invested ? ' checked' : ''}><span>вложено</span>\
                      </label>`
                    : ''
                }\
                </td>\
                <td>${Inv.select(E, e, `data-pin="${i}"`)} <label class="chk small"><input type="checkbox" data-pbox="${i}"${e.box || t === 'backpack' ? ' checked' : ''}\
                >\
                <span>конт.</span></label></td></tr>`;
            },
          }
        )}</div>\
        
        \
        <div class="row gap g-addrow">\
        <button type="button" class="btn ghost sm" data-padd="item">${icon('plus')}Добавить или купить предмет</button>\
        </div>
        <div class="row gap">${['pp', 'gp', 'sp', 'cp']
          .map(
            x =>
              HTM`<label class="f">${{ pp: 'ПМ', gp: 'ЗМ', sp: 'СМ', cp: 'ММ' }[x]}<input type="number" min="0" data-pcoin="${x}" value="${m[x] || 0}" style="width:5.5rem">\
                </label>`
          )
          .join('')}\
        </div>${
          G$.CraftPf2
            ? G$.CraftPf2.html(
                S,
                D,
                () => save(),
                () => rerender()
              )
            : ''
        }\
        </section>`;
    },
  };
  // боезапас: оружие из снаряжения и магазины к нему (общий блок для всех систем)
  const ammoBox = () =>
    blank
      ? ''
      : Ammo.box(D.equip, () => {
          save();
          rerender();
        });
  // урон (n > 0) или лечение (n < 0): «при смерти», «ранен» и «без сознания» ставит движок
  const hurt = n => {
    const msg = P.hpChange(S, D, n);
    if (msg.length) toast(msg.join('; '));
  };
  // ночной отдых: сначала показать, что восстановится, спросить про лечение ран, потом отдохнуть и показать итог
  function restDialog(k, hp) {
    const heal = Math.max(1, k.M.con) * k.lv;
    // малое окно у кнопки «Отдых»
    const box = G$.Modal.pop(
      HTM`<h2>Ночной отдых</h2><p>За ночь (8 часов сна) и ежедневную подготовку восстановится:</p><ul class="p2-rest">\
        <li>ОЗ: до +${heal} (ТЕЛ ${Math.max(1, k.M.con)} × уровень ${k.lv}), сейчас не хватает ${hp.lost || 0}</li>\
        <li>ячейки заклинаний и очки фокуса</li><li>«утомлен» снимается; «обескровлен» и «обречен» уменьшаются на 1</li>\
        <li>«ранен» снимается, если ОЗ станут полными</li></ul>${
          D.wounded
            ? HTM`<label class="chk"><input type="checkbox" data-p2treat="1"><span>Раны лечили навыком Медицина («Лечение ран») — снять «ранен» ${D.wounded}</span>\
              </label>`
            : ''
        }<div class="row gap"><span class="sp"></span><button type="button" class="btn" data-p2rest="1">Отдохнуть</button></div>`,
      'pop-w'
    );
    box.onclick = e => {
      const b = e.target.closest('[data-p2rest]');
      if (!b) return;
      const tr = box.querySelector('[data-p2treat]'),
        out = P.rest(S, D, { treated: !!(tr && tr.checked) });
      box.morphHTML = HTM`<h2>Ночной отдых: итог</h2><ul class="p2-rest">${out.map(x => `<li>${esc(x)}</li>`).join('')}</ul>\
        <div class="row gap"><span class="sp"></span><button type="button" class="btn" data-mclose="1">Закрыть</button></div>`;
      save(true);
    };
  }
  // свои бонусы: тип (одинаковые типы не складываются) и к чему относится
  const BT = { circumstance: 'обстоятельство', status: 'статус', item: 'предмет', untyped: 'без типа' };
  const BS = {
    all: 'все проверки и КС',
    check: 'все проверки',
    attack: 'атаки',
    ac: 'КД',
    save: 'спасброски',
    fortitude: 'Стойкость',
    reflex: 'Реакция',
    will: 'Воля',
    perception: 'Восприятие',
    skill: 'навыки',
    spell: 'заклинания (атака и КС)',
    classdc: 'КС класса',
  };
  const sys = 'pf2e';
  [
    ['hero', 'Шапка с портретом', 12, 6, 190, 40],
    ['abilities', 'Характеристики', 12, 4, 190, 24],
    ['defense', 'КД, ОЗ, восприятие', 12, 6, 190, 40],
    ['saves', 'Спасброски', 5, 5, 86, 38],
    ['skills', 'Навыки', 7, 15, 100, 110],
    ['strikes', 'Удары', 12, 4, 190, 28],
    ['spells', 'Заклинания', 12, 7, 190, 52],
    ['feats', 'Черты и особенности', 12, 9, 100, 66],
    ['gear', 'Снаряжение и монеты', 12, 7, 86, 50],
  ].forEach(([id, name, w, h, cw, ch]) =>
    Tpl.reg('pf2.' + id, {
      system: sys,
      group: 'Блоки',
      name,
      size: { w, h },
      csize: { w: cw, h: ch },
      frame: false,
      render: () => B[id](),
    })
  );
  async function render(root, sys, c, saveFn, rer) {
    if (!sys.lib) {
      root.morphHTML = '<p class="muted">Загрузка правил…</p>';
      await P.lib(sys);
    }
    bind(sys, c, saveFn, rer, false);
    Dice.fate = null;
    Dice.aspects = null;
    K();
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme, c.colors);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    // метка листа PF2e: по ней стили узкого экрана сворачивают общую шапку (css/ux-sheet-dnd-pf2.css, body:has(.p-mark))
    root.insertAdjacentHTML('beforeend', '<i class="p-mark" hidden></i>');
    Inv.bind(
      root,
      () => (D.equip = D.equip || []),
      () => save(true),
      {
        cat: e => e.type || '',
        weight: e => (e.bulk === 'L' || e.bulk === 0.1 ? 0.1 : Number(e.bulk) || 0),
      }
    );
    root.onclick = e => {
      const b = e.target.closest('button,[data-act]');
      if (!b) return;
      const ds = b.dataset;
      if (Campaign.onClick(b, rerender)) return;
      if (Conds.click(b, 'pf2e', D, () => save(true))) return;
      if (ds.ptab) {
        curTab = ds.ptab;
        return rerender();
      }
      if (ds.act === 'portrait') {
        api.imgPick().then(img => {
          if (img) {
            C.portrait = img;
            save(true);
          }
        });
        return;
      }
      if (ds.pr) {
        const st = statOf(ds.pr);
        if (!st) return;
        if (['ac', 'cdc', 'spdc'].includes(ds.pr))
          return SysUi.get('pf2e').rollDialog(st.name + ' (разбор, без броска: ' + st.v + ')', st.mods);
        // теги броска для постоянных эффектов: спасбросок, инициатива, атака заклинанием, навык или проверка
        const tags = ds.pr.startsWith('save:')
          ? ['save']
          : ds.pr === 'init'
            ? ['init', 'chk']
            : ds.pr === 'spatk'
              ? ['atk']
              : ds.pr.startsWith('sk:')
                ? ['skill', 'chk']
                : ['chk'];
        return SysUi.get('pf2e').rollDialog(st.name, st.mods, { tags });
      }
      if (ds.pstr) {
        const [i, j] = ds.pstr.split('|').map(Number),
          a = P.strikes(S, D, last || K())[i],
          m = a.map[j];
        return SysUi.get('pf2e').rollDialog(
          `Удар: ${a.name}${j ? ` (${j + 1}-я атака)` : ''}`,
          [...a.mods, ...(m ? [{ label: 'Штраф за повторную атаку', type: 'untyped', v: m }] : [])],
          { tags: [a.range ? 'ratk' : 'atk'], dmg: a.dmg, dmgTitle: a.name, crit: a.crit, critNote: P.critNote(a) }
        );
      }
      const hp = (D.hp = D.hp || { lost: 0, temp: 0 }),
        k = last || K();
      if (ds.pdrop !== undefined) {
        const it = D.equip[ds.pdrop];
        it.dropped = !it.dropped;
        toast(it.dropped ? `Сброшен: ${it.name}` : `Поднят: ${it.name}`);
        return save(true);
      }
      if (ds.padd === 'spell' && G$.SpellBrowse5)
        return G$.SpellBrowse5.open({ S, c, kind: 'pf2', after: () => save(false), close: () => save(true) });
      if (ds.padd) return G$.Rules.compendium('', ds.padd, { side: true });
      if (ds.pbdel !== undefined) {
        D.buffs.splice(Number(ds.pbdel), 1);
        return save(true);
      }
      if (ds.pbadd) {
        // поля — в окне, на листе только кнопка (решение автора 14.12.2026)
        askForm(
          'Свой бонус или штраф',
          [
            { k: 'name', label: 'Название', ph: 'Например, Благословение', maxlength: 40, hint: 'Пусто — будет «Бонус».' },
            {
              k: 'v',
              label: 'Величина',
              type: 'number',
              value: 1,
              int: true,
              req: true,
              reqMsg: 'Впиши число: плюс — бонус, минус — штраф.',
              hint: 'Плюс — бонус, минус — штраф.',
            },
            { k: 'type', label: 'Вид', type: 'select', value: 'circumstance', opts: Object.entries(BT) },
            { k: 'sel', label: 'К чему', type: 'select', value: 'all', opts: Object.entries(BS) },
          ],
          { check: v => (v.v === 0 ? { v: 'Ноль ничего не меняет: впиши бонус или штраф.' } : {}) }
        ).then(v => {
          if (!v) return;
          (D.buffs = D.buffs || []).push({ name: v.name || 'Бонус', v: v.v, type: v.type, sel: v.sel, on: true });
          save(true);
        });
        return;
      }
      if (ds.php) {
        hurt(Number(ds.php));
        return save(true);
      }
      if (ds.phero) {
        D.hero = Math.max(0, Math.min(3, (D.hero ?? 1) + Number(ds.phero)));
        return save(true);
      }
      if (ds.ppip) {
        const [key, n] = ds.ppip.split('|');
        D[key] = (D[key] || 0) === Number(n) ? Number(n) - 1 : Number(n);
        return save(true);
      }
      if (ds.pused) {
        const [r, n] = ds.pused.split('|');
        const u = (D.slotsUsed = D.slotsUsed || {});
        u[r] = (u[r] || 0) === Number(n) ? Number(n) - 1 : Number(n);
        return save(true);
      }
      if (ds.pfoc) {
        const f = (D.focus = D.focus || { max: 0, used: 0 });
        f.used = Math.max(0, Math.min(f.max || 0, (f.used || 0) - Number(ds.pfoc)));
        return save(true);
      }
      if (ds.prest) return restDialog(k, hp);
    };
    root.oninput = root.onchange = e => {
      const t = e.target,
        live = e.type === 'change',
        ds = t.dataset;
      if (Campaign.onInput(t, live)) return;
      if (!live) return;
      if (ds.pin !== undefined) {
        Inv.put(D.equip, ds.pin, t.value);
        return save(true);
      }
      if (ds.pbox !== undefined) {
        D.equip[ds.pbox].box = t.checked;
        return save(true);
      }
      if (ds.pinv !== undefined) {
        const it = D.equip[ds.pinv];
        if (t.checked && D.equip.filter(x => x.invested).length >= 10) G$.Soft.note(C, 'Вложить можно не больше 10 предметов в день.');
        it.invested = t.checked;
        return save(true);
      }
      if (ds.pbon !== undefined) {
        D.buffs[ds.pbon].on = t.checked;
        return save(true);
      }
      if (ds.prune !== undefined) {
        const [i, key] = ds.prune.split('|'),
          v = Math.max(0, Math.min(3, Number(t.value) || 0));
        if (v) D.equip[i][key] = v;
        else delete D.equip[i][key];
        return save(true);
      }
      if (ds.pwear !== undefined) {
        const it = D.equip[ds.pwear];
        if (it.type === 'armor' && t.checked)
          D.equip.forEach(x => {
            if (x.type === 'armor') x.worn = false;
          });
        it.worn = t.checked;
        return save(true);
      }
      if (ds.pshield) {
        D.shieldUp = t.checked;
        return save(true);
      }
      if (ds.pcoin) {
        (D.coins = D.coins || {})[ds.pcoin] = Math.max(0, Number(t.value) || 0);
        return save(false);
      }
      if (ds.ptmp) {
        (D.hp = D.hp || { lost: 0 }).temp = Math.max(0, Number(t.value) || 0);
        return save(true);
      }
      if (ds.pslot) {
        (D.slots = D.slots || {})[ds.pslot] = Math.max(0, Number(t.value) || 0);
        return save(true);
      }
      if (ds.pfmax) {
        (D.focus = D.focus || { max: 0, used: 0 }).max = Math.max(0, Math.min(3, Number(t.value) || 0));
        return save(true);
      }
      if (ds.phpn) {
        // число без знака ждет кнопки «Урон» или «Лечение» (они ставят знак и пометку go); отрицательное — урон сразу
        const go = t.dataset.go;
        delete t.dataset.go;
        if (!go && !(Number(t.value) < 0)) return;
        hurt(-(Number(t.value) || 0));
        return save(true);
      }
    };
  }
  return { render, bind, ctx, B, edit: v => Sheet.edit(v), editing: () => Sheet.editing() };
})();

SysUi.register('pf2e', { sheet: PSheet });
export { PSheet };
