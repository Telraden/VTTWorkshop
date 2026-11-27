import { G$, reg } from './reg.js';
import { HTM, Ammo, Dice, Inv, esc, icon, setTheme, toast } from './util.js';
import { icoSrc } from './icons.js';
import { Tpl } from './tpl.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { Conds } from './conds.js';
import { DND } from './engine-dnd.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ DSheet: () => DSheet });
// Лист D&D 5.5e (SRD 5.2): виджеты dnd.* для шаблонов, броски d20 с модификатором, хиты, кости хитов,
// спасброски от смерти, ячейки заклинаний, атаки с уроном, снаряжение, особенности, предыстория.
// VTT Workshop © Sardor Isakhodjaev
const DSheet = (() => {
  let S,
    C,
    D,
    save = () => {},
    rerender = () => {},
    blank = false,
    curTab = null;
  const E = DND,
    K = () => E.calc(S, D),
    sg = E.sg;
  // боезапас: оружие из снаряжения и магазины к нему (общий блок для всех систем)
  const ammoBox = () => {
    if (blank) return '';
    const eq = D.equip || [],
      W = eq.filter(x => !x.mag && (x.type === 'weapon' || x.dmg) && x.range);
    if (!W.length && !Ammo.mags(eq).length) return '';
    Ammo.ctx = {
      eq,
      save: () => {
        save();
        rerender();
      },
    };
    return Ammo.panel(eq, W);
  };
  // бросок d20 с учетом состояний: помеха/преимущество, истощение, автопровал спасбросков
  const R = (title, mod, label = sg(mod), kind = 'chk', abil = '') => {
    if (blank) return '';
    const f = Conds.dnd(D, kind, abil),
      m = mod + f.mod,
      mark = f.fail ? ' ✕' : f.adv > 0 ? ' ▲' : f.adv < 0 ? ' ▼' : '';
    if (f.fail)
      return HTM`<button type="button" class="roll cnd-fail" title="Автоматический провал: ${esc(f.why.join(', '))}" data-toast="Автоматический провал: ${esc(f.why.join(', '))}\
        ">провал</button>`;
    return HTM`<button type="button" class="roll${f.adv ? (f.adv > 0 ? ' cnd-adv' : ' cnd-dis') : ''}" data-wroll='${esc(
      JSON.stringify({
        kind: 'd20',
        title,
        mod: m,
        adv: f.adv,
        detail: f.why.length ? 'Состояния: ' + f.why.join(', ') : '',
        tags: [kind, abil].filter(Boolean),
      })
    )}' \
      title="d20 ${sg(m)}${f.adv > 0 ? ', преимущество' : f.adv < 0 ? ', помеха' : ''}${f.why.length ? ' (' + f.why.join(', ') + ')' : ''}">${label === sg(mod) ? sg(m) : label}\
      ${mark}</button>`;
  };
  const line = (id, cls = '') => `<span class="ffl ${cls}" data-ff="t" data-fn="${id}" data-fv=""></span>`;
  function bind(sys, c, saveFn, rer, isBlank) {
    S = sys;
    C = c;
    D = c.data;
    save = saveFn || (() => {});
    rerender = rer || (() => {});
    blank = !!isBlank;
    Campaign.bind(sys, c, save, blank);
  }
  const ctx = () => ({ sys: S, c: C, blank, vals: () => (S.lib ? E.values(S, C) : {}) });
  const L = () => S.lib || {};
  const B = {
    hero: () => {
      if (blank)
        return HTM`<section class="blk hero"><div class="portrait"><span>Портрет</span></div><div><div class="w-name-blank"><small>Имя</small>${line('name', 'big')}</div>\
          <div class="facts">${['Класс и уровень', 'Вид', 'Предыстория', 'Игрок', 'Мировоззрение', 'Опыт']
            .map(k => `<div class="fact"><b>${k}</b>${line('f_' + k)}</div>`)
            .join('')}</div>\
          </div></section>`;
      const k = K(),
        lv = E.levels(D),
        cl = Object.entries(lv)
          .map(([id, l]) => {
            const c = (L().classes || []).find(x => x.id === id),
              sb = c && c.subs.find(s => s.id === (D.subs || {})[id]);
            return `${E.ru(id)} ${l}${sb ? ' (' + esc(sb.name) + ')' : ''}`;
          })
          .join(' / ');
      const sp = (L().species || []).find(x => x.id === D.species),
        bg = (L().backgrounds || []).find(x => x.id === D.bg);
      return HTM`<section class="blk hero"><div class="portrait" data-act="portrait">${
        C.portrait ? `<img src="${C.portrait}" alt="">` : '<span>Портрет</span>'
      }</div>\
        <div><h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>
        <div class="facts"><div class="fact"><b>Класс</b>${cl || '—'}</div>\
        <div class="fact"><b>Вид</b>${sp ? E.ru(sp.id, sp.name) : '—'}${
          D.sub && sp ? ' · ' + esc((sp.subs.find(s => s.id === D.sub) || {}).name || '') : ''
        }</div>\
        <div class="fact"><b>Предыстория</b>${bg ? E.ru(bg.id, bg.name) : '—'}</div><div class="fact"><b>Уровень</b>${k.total}</div>${(
          C.facts || []
        )
          .filter(f => f.v)
          .map(f => `<div class="fact"><b>${esc(f.k)}</b>${esc(f.v)}</div>`)
          .join('')}\
        
        \
        <div class="fact">\
        <b>Вдохновение</b><input type="checkbox" data-dinsp="1"${D.insp ? ' checked' : ''}></div></div></div></section>`;
    },
    abilities: () => {
      const k = blank ? null : K();
      return HTM`<section class="blk"><h3>Характеристики</h3><div class="d-ab">${E.AB.map(
        a =>
          `<div class="d-a"><small>${E.ABN[a]}</small>${
            blank
              ? `${line('ab_' + a, 'num big')}<span class="d-m">${line('abm_' + a, 'num')}</span>`
              : `${R(E.ABN[a], k.M[a])}<b class="d-s">${k.sc[a]}</b>`
          }</div>`
      ).join('')}</div>\
        </section>`;
    },
    combat: () => {
      if (blank)
        return HTM`<section class="blk"><div class="d-cb">${[
          'КД',
          'Инициатива',
          'Скорость',
          'Бонус мастерства',
          'Пассивная внимательность',
          'Размер',
        ]
          .map(n => `<div><small>${n}</small>${line('c_' + n, 'num')}</div>`)
          .join('')}</div>\
          </section>`;
      const k = K();
      return HTM`<section class="blk"><div class="d-cb"><div title="${esc(k.acSrc)}"><small>КД</small><b class="big">${k.ac}</b>\
        </div><div><small>Инициатива</small>${R('Инициатива', k.init, undefined, 'init')}</div><div><small>Скорость</small>\
        <b>${k.speed} фт.</b></div><div><small>Бонус мастерства</small><b>${sg(k.pb)}</b></div><div><small>Пассивная внимательность</small>\
        <b>${k.passive}</b></div><div><small>Размер</small><b>${esc((DND.SIZE_RU || {})[k.size] || k.size)}</b></div></div></section>`;
    },
    hp: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Хиты</h3><div class="d-cb"><div><small>Максимум</small>${line('hp_max', 'num')}</div>\
          <div><small>Сейчас</small>${line('hp_now', 'num')}</div><div><small>Временные</small>${line('hp_tmp', 'num')}</div>\
          <div><small>Кости хитов</small>${line('hd', 'num')}</div></div><p>Спасброски от смерти: успехи ○○○ · провалы ○○○</p>\
          </section>`;
      const k = K(),
        hp = D.hp || { lost: 0, temp: 0 },
        cur = Math.max(0, k.hp - (hp.lost || 0)),
        dice = Object.entries(k.lv)
          .map(([id, l]) => `${l}d${((L().classes || []).find(x => x.id === id) || {}).hd}`)
          .join(' + ');
      const pips = (key, n) =>
        Array.from(
          { length: 3 },
          (_, i) => `<button type="button" class="pip${i < n ? ' on' : ''}" data-ddeath="${key}|${i + 1}"></button>`
        ).join('');
      return HTM`<section class="blk"><h3>Хиты</h3><div class="d-hp"><span class="stepper"><button type="button" data-dhp="1">−</button>\
        <b class="big${cur === 0 ? ' bad' : ''}" data-ff="t" data-fn="hp_now" data-fv="${cur}">${cur}</b><small>/ ${k.hp}</small>\
        <button type="button" data-dhp="-1">+</button></span>
        <label class="f">Урон или лечение<input type="number" min="0" data-dhpn="1" placeholder="число" style="width:6rem">\
        </label><span class="hp-btns"><button type="button" class="btn sm" data-hpbtn="heal">Лечение</button><button type="button" class="btn sm danger" data-hpbtn="dmg">Урон</button></span><label class="f">Временные<input type="number" min="0" data-dtmp="1" value="${hp.temp || 0}" style="width:5rem">\
        </label></div>
        <h4>Состояния</h4>${Conds.chips('dnd2024', D)}
        <div class="row gap"><span>Кости хитов: ${dice || '—'}, потрачено ${D.hdUsed || 0}</span>\
        <span class="stepper"><button type="button" data-dhd="-1">−</button><button type="button" data-dhd="1">+</button>\
        </span>
        <button type="button" class="btn ghost sm" data-drest="short">Короткий отдых</button><button type="button" class="btn ghost sm" data-drest="long">Долгий \
        отдых</button>\
        </div>
        ${
          cur === 0
            ? HTM`<div class="row gap"><span>Спасброски от смерти:</span><span>успехи ${pips('s', (D.death || {}).s || 0)}</span>\
              <span>провалы ${pips('f', (D.death || {}).f || 0)}</span>${R('Спасбросок от смерти', 0, 'd20', 'save')}</div>`
            : ''
        }\
        </section>`;
    },
    saves: () => {
      const k = blank ? null : K();
      return HTM`<section class="blk"><h3>Спасброски</h3><table class="g-sk">${E.AB.map(
        a =>
          HTM`<tr><td>${blank ? '○' : k.saves.has(a) ? '●' : '○'}</td><td>${E.ABN[a]}</td><td>${
            blank ? line('sv_' + a, 'num') : R('Спасбросок: ' + E.ABN[a], k.M[a] + (k.saves.has(a) ? k.pb : 0), undefined, 'save', a)
          }\
            </td>\
            </tr>`
      ).join('')}\
        </table>\
        </section>`;
    },
    skills: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk">${(L().skills || [])
          .map(
            s =>
              HTM`<tr><td>○</td><td>${E.RU[s.id] || s.name} <small class="muted">${E.ABR[s.abil]}</small></td><td>${line('sk_' + s.id, 'num')}</td>\
                </tr>`
          )
          .join('')}\
          </table>\
          </section>`;
      const k = K();
      return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk">${k.skills
        .map(
          s =>
            HTM`<tr><td title="${s.exp ? 'Экспертиза' : s.prof ? 'Владение' : ''}">${s.exp ? '◆' : s.prof ? '●' : '○'}</td><td>${E.RU[s.id] || s.name} <small class="muted">${E.ABR[s.abil]}\
              </small>\
              </td><td>${R(E.RU[s.id] || s.name, s.v, undefined, 'skill')}</td></tr>`
        )
        .join('')}\
        </table>\
        <p class="muted small">Владения: ${esc(k.profs.join(', ') || '—')}</p></section>`;
    },
    attacks: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Атаки</h3><table class="g-sk"><tr><th>Оружие</th><th>Бонус</th><th>Урон и тип</th><th>Свойства</th>\
          </tr>${Array.from(
            { length: 6 },
            (_, i) =>
              HTM`<tr><td>${line('at_' + i)}</td><td>${line('atb_' + i, 'num')}</td><td>${line('atd_' + i)}</td><td>${line('atp_' + i)}</td>\
                </tr>`
          ).join('')}\
          </table>\
          </section>`;
      const A = E.attacks(S, D),
        M = L().mastery || [];
      return HTM`<section class="blk"><h3>Атаки</h3><table class="g-sk g-wp"><tr><th>Оружие</th><th>Бонус</th><th>Урон</th><th>Дальн.</th>\
        <th>Свойства</th><th>Прием</th></tr>${A.map(
          a =>
            HTM`<tr><td>${esc(a.name)}</td><td>${R('Атака: ' + a.name, a.hit, undefined, 'atk')}</td><td><button type="button" class="roll" data-wroll='${esc(
              JSON.stringify({ kind: 'expr', title: 'Урон: ' + a.name, expr: a.dmg })
            )}\
              '>${esc(a.dmg)}</button>${a.dmg2 ? ` <small class="muted">двумя: ${esc(a.dmg2)}</small>` : ''} \
              <small class="muted">${esc(a.type || '')}</small>\
              </td><td class="muted">${esc(a.range || '')}</td><td class="muted">${esc(a.props)}</td><td class="muted" title="${esc((M.find(m => m.name === a.mastery) || {}).desc || '')}\
              ">${esc(a.mastery || '')}</td>\
              </tr>`
        ).join('')}\
        </table>\
        ${ammoBox()}</section>`;
    },
    spells: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Заклинания</h3><div class="d-cb"><div><small>Характеристика</small>${line('sp_ab')}</div>\
          <div><small>СЛ спасброска</small>${line('sp_dc', 'num')}</div><div><small>Бонус атаки</small>${line('sp_atk', 'num')}</div>\
          </div><p>Ячейки: ${Array.from({ length: 9 }, (_, i) => `${i + 1}: ${line('sl_' + i, 'num')}`).join(' ')}</p>${Array.from(
            { length: 14 },
            (_, i) => `<div class="row gap">${line('spn_' + i)}${line('spl_' + i, 'num')}</div>`
          ).join('')}\
          </section>`;
      const k = K(),
        used = D.slotsUsed || [],
        SP = (D.spells || [])
          .map(id => (L().spells || []).find(s => s.id === id))
          .filter(Boolean)
          .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
      if (!k.cast.length && !SP.length)
        return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-dadd="spell">${icon('plus')}Добавить \
          заклинание</button></div><p class="muted">Нет заклинаний.</p></section>`;
      const slot = (n, i, key) =>
        `<span class="d-sl"><small>${i + 1}</small>${Array.from(
          { length: n },
          (_, j) =>
            HTM`<button type="button" class="pip${
              j < (key === 'p' ? D.pactUsed || 0 : used[i] || 0) ? ' on' : ''
            }" data-dslot="${key}|${i}|${j + 1}" title="Потрачено">\
              </button>`
        ).join('')}</span>`;
      return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-dadd="spell">${icon('plus')}Добавить \
        заклинание</button></div><div class="d-cb">${k.cast
          .map(
            x =>
              `<div><small>${E.ru(x.id)} · ${E.ABR[x.abil]}</small><b>СЛ ${x.dc}</b> ${R('Атака заклинанием', x.atk, undefined, 'atk')}</div>`
          )
          .join('')}\
        </div>
        \
        <div class="row gap">${k.slots.map((n, i) => (n ? slot(n, i, 's') : '')).join('')}${
          k.pact
            ? (() => {
                const lvl = k.pact.findIndex(n => n),
                  n = k.pact[lvl];
                return lvl >= 0 ? `<span class="muted">Магия договора:</span>${slot(n, lvl, 'p')}` : '';
              })()
            : ''
        }</div>
        \
        ${
          SP.length > 4
            ? HTM`<div class="fchips" data-fkey="dnd-sp"><button type="button" data-fchip="" class="on">Все</button><button type="button" data-fchip="act">Действие</button>\
              <button type="button" data-fchip="bonus">Бонусное</button><button type="button" data-fchip="react">Реакция</button><button type="button" data-fchip="long">Дольше</button></div>`
            : ''
        }\
        <table class="g-sk">\
        <tr><th>Заклинание</th><th>Круг</th><th>Время</th><th>Дистанция</th><th>Длит.</th><th></th></tr>${SP.map(
          s =>
            HTM`<tr data-fk="${/bonus/i.test(s.time) ? 'bonus' : /reaction/i.test(s.time) ? 'react' : /^1? ?action$/i.test(String(s.time).trim()) ? 'act' : 'long'}"><td><details><summary>${esc(E.nm(S, 'spells', s))}${s.conc ? ' <small class="muted">К</small>' : ''}${s.ritual ? ' <small class="muted">Р</small>' : ''}</summary>\
              <p class="small">${esc(s.desc)}</p>${s.higher ? `<p class="small muted">${esc(s.higher)}</p>` : ''}</details>\
              </td>\
              <td>${s.level || 'заг.'}</td><td class="muted">${esc(s.time)}</td><td class="muted">${esc(s.range)}</td><td class="muted">${esc(s.dur)}</td>\
              <td>${(x =>
                x
                  ? `<button type="button" class="roll" data-wroll='${esc(
                      JSON.stringify({ kind: 'expr', title: E.nm(S, 'spells', s), expr: x })
                    )}'>${esc(x)}</button> <small class="muted">${esc(s.dmg.type || '')}</small>`
                  : '')(E.spellDmg(s, k.total))}</td>\
              </tr>`
        ).join('')}\
        </table>\
        </section>`;
    },
    gear: () => {
      if (blank)
        return HTM`<section class="blk"><h3>Снаряжение</h3>${Array.from(
          { length: 16 },
          (_, i) => `<div class="row gap">${line('eq_' + i)}${line('eqw_' + i, 'num')}</div>`
        ).join('')}<p>Монеты: \
          ${['ЗМ', 'СМ', 'ММ'].map(m => `${m} ${line('m_' + m, 'num')}`).join(' ')}</p>\
          </section>`;
      const eq = D.equip || [],
        wOf = e => (Number(e.wt) || 0) * (e.qty || 1),
        wt = eq.filter(e => Inv.carried(eq, e)).reduce((s, e) => s + wOf(e), 0),
        wIn = b => Inv.kids(eq, b).reduce((n, x) => n + wOf(x) + wIn(x), 0),
        k = K(),
        m = D.coins || {};
      return HTM`<section class="blk"><h3>Снаряжение</h3>${Inv.render(eq, {
        p: 'd',
        head: '<tr><th>Предмет</th><th>Кол.</th><th>Вес</th><th>Надето</th><th>Где</th></tr>',
        info: b => `внутри ${Math.round(wIn(b) * 10) / 10} фнт.`,
        empty: '<p class="muted">Пусто. Добавь из компендиума или во вкладке «Создание».</p>',
        row: e => {
          const i = eq.indexOf(e);
          return HTM`<tr><td>${e.icon ? `<img class="ico" src="${icoSrc(e.icon)}" alt="">` : ''}${esc(E.nmItem(S, e))}${
            e.magic ? ` <small class="muted">${esc(e.rarity || '')}</small>` : ''
          }</td>\
            <td>${e.qty || 1}</td><td class="muted">${e.wt || ''}</td><td><input type="checkbox" data-geon="${i}"${e.equipped !== false && !Inv.inBox(eq, e) ? ' checked' : ''}\
            ${Inv.inBox(eq, e) ? ' disabled title="Лежит в контейнере"' : ''}>\
            </td><td>${Inv.select(eq, e, `data-din="${i}"`)} <label class="chk small" title="Сделать контейнером"><input type="checkbox" data-dbox="${i}"${e.box ? ' checked' : ''}\
            >\
            <span>конт.</span></label></td></tr>`;
        },
      })}\
        
        \
        <div class="row gap g-addrow">\
        <button type="button" class="btn ghost sm" data-dadd="item">${icon('plus')}Добавить или купить предмет</button>\
        </div>
        <p class="muted">Вес с собой ${Math.round(wt * 10) / 10} фнт. из ${k.sc.str * 15} (Сила × 15). Сброшенные контейнеры не считаются.</p>\
        <div class="row gap">${['gp', 'sp', 'cp', 'ep', 'pp']
          .map(
            x =>
              HTM`<label class="f">${{ gp: 'ЗМ', sp: 'СМ', cp: 'ММ', ep: 'ЭМ', pp: 'ПМ' }[x]}<input type="number" min="0" data-dcoin="${x}" value="${m[x] || 0}" style="width:5.5rem">\
                </label>`
          )
          .join('')}\
        </div>\
        </section>`;
    },
    features: () => {
      if (blank)
        return `<section class="blk"><h3>Особенности и черты</h3>${Array.from(
          { length: 12 },
          (_, i) => `<div>${line('ft_' + i)}</div>`
        ).join('')}</section>`;
      const F = E.features(S, D);
      return HTM`<section class="blk"><h3>Особенности и черты</h3>${
        F.length
          ? F.map(
              f =>
                HTM`<details class="d-ft"><summary><b>${esc(f.ru || f.name)}</b> <small class="muted">${esc(f.src)}</small></summary><p class="small">${esc(f.desc)}</p>\
                  </details>`
            ).join('')
          : '<p class="muted">Нет.</p>'
      }\
        </section>`;
    },
    background: () => {
      const T = [
        ['traits', 'Черты характера'],
        ['ideals', 'Идеалы'],
        ['bonds', 'Привязанности'],
        ['flaws', 'Слабости'],
      ];
      if (blank)
        return `<section class="blk"><h3>Личность</h3>${T.map(([k, n]) => `<p><b>${n}</b></p>${line('bg_' + k)}${line('bg2_' + k)}`).join(
          ''
        )}</section>`;
      const t = D.bgText || {};
      return HTM`<section class="blk"><h3>Личность</h3><div class="grid2">${T.map(
        ([k, n]) => `<label class="f">${n}<textarea rows="3" data-dbgt="${k}">${esc(t[k] || '')}</textarea></label>`
      ).join('')}\
        </div>${(C.texts || [])
          .filter(x => x.html)
          .map(x => `<details class="story"><summary>${esc(x.title)}</summary><div class="story-body">${x.html}</div></details>`)
          .join('')}\
        </section>`;
    },
  };
  const sys = 'dnd2024';
  [
    ['hero', 'Шапка с портретом', 12, 6, 190, 40],
    ['abilities', 'Характеристики', 12, 4, 190, 30],
    ['combat', 'КД, инициатива, скорость', 12, 4, 110, 24],
    ['hp', 'Хиты и отдых', 12, 6, 76, 42],
    ['saves', 'Спасброски', 5, 6, 62, 44],
    ['skills', 'Навыки', 7, 15, 124, 60],
    ['attacks', 'Атаки', 12, 4, 190, 28],
    ['spells', 'Заклинания', 12, 11, 190, 80],
    ['gear', 'Снаряжение и монеты', 12, 8, 124, 58],
    ['features', 'Особенности и черты', 12, 4, 62, 30],
    ['background', 'Личность и тексты', 12, 9, 190, 66],
  ].forEach(([id, name, w, h, cw, ch]) =>
    Tpl.reg('dnd.' + id, {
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
      root.innerHTML = '<p class="muted">Загрузка правил…</p>';
      await E.lib(sys);
    }
    bind(sys, c, saveFn, rer, false);
    Dice.fate = null;
    Dice.aspects = null;
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme, c.colors);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    Inv.bind(
      root,
      () => (D.equip = D.equip || []),
      () => save(true),
      { cat: e => e.cat || e.type || '', weight: e => Number(e.wt) || 0 }
    );
    root.onclick = e => {
      const b = e.target.closest('button,[data-act]');
      if (!b) return;
      const ds = b.dataset;
      if (ds.ddrop !== undefined) {
        const it = D.equip[ds.ddrop];
        it.dropped = !it.dropped;
        toast(it.dropped ? `Сброшен: ${E.nmItem(S, it)}` : `Поднят: ${E.nmItem(S, it)}`);
        return save(true);
      }
      if (ds.dadd) return G$.Rules.compendium('', ds.dadd, { side: true });
      if (Conds.click(b, 'dnd2024', D, () => save(true))) return;
      if (Campaign.onClick(b, rerender)) return;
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
      const hp = (D.hp = D.hp || { lost: 0, temp: 0 }),
        k = K();
      if (ds.dhp) {
        hp.lost = Math.max(0, Math.min(k.hp, (hp.lost || 0) + Number(ds.dhp)));
        return save(true);
      }
      if (ds.dhd) {
        D.hdUsed = Math.max(0, Math.min(k.total, (D.hdUsed || 0) + Number(ds.dhd)));
        return save(true);
      }
      if (ds.ddeath) {
        const [key, n] = ds.ddeath.split('|');
        D.death = D.death || { s: 0, f: 0 };
        D.death[key] = D.death[key] === Number(n) ? Number(n) - 1 : Number(n);
        return save(true);
      }
      if (ds.dslot) {
        const [key, i, n] = ds.dslot.split('|');
        if (key === 'p') D.pactUsed = (D.pactUsed || 0) === Number(n) ? Number(n) - 1 : Number(n);
        else {
          const u = (D.slotsUsed = D.slotsUsed || Array(9).fill(0));
          u[i] = u[i] === Number(n) ? Number(n) - 1 : Number(n);
        }
        return save(true);
      }
      if (ds.drest === 'short') {
        D.pactUsed = 0;
        toast('Короткий отдых: магия договора восстановлена. Кости хитов трать кнопками ±.');
        return save(true);
      }
      if (ds.drest === 'long') {
        hp.lost = 0;
        hp.temp = 0;
        D.slotsUsed = Array(9).fill(0);
        D.pactUsed = 0;
        D.death = { s: 0, f: 0 };
        D.hdUsed = Math.max(0, (D.hdUsed || 0) - Math.max(1, Math.floor(k.total / 2)));
        const ex = Conds.has(D, 'exhaustion');
        if (ex) {
          ex.n = (ex.n || 1) - 1;
          if (ex.n <= 0) Conds.remove(D, 'exhaustion');
        }
        toast('Долгий отдых: хиты и ячейки восстановлены, кости хитов — половина');
        return save(true);
      }
    };
    root.oninput = root.onchange = e => {
      const t = e.target,
        live = e.type === 'change',
        ds = t.dataset;
      if (Campaign.onInput(t, live)) return;
      if (ds.dbgt) {
        (D.bgText = D.bgText || {})[ds.dbgt] = t.value;
        return save(false);
      }
      if (!live) return;
      if (ds.geon !== undefined) {
        D.equip[ds.geon].equipped = t.checked;
        return save(true);
      }
      if (ds.din !== undefined) {
        Inv.put(D.equip, ds.din, t.value);
        return save(true);
      }
      if (ds.dbox !== undefined) {
        D.equip[ds.dbox].box = t.checked;
        return save(true);
      }
      if (ds.dinsp) {
        D.insp = t.checked;
        return save(true);
      }
      if (ds.dcoin) {
        (D.coins = D.coins || {})[ds.dcoin] = Math.max(0, Number(t.value) || 0);
        return save(false);
      }
      if (ds.dtmp) {
        (D.hp = D.hp || { lost: 0 }).temp = Math.max(0, Number(t.value) || 0);
        return save(true);
      }
      if (ds.dhpn) {
        // число без знака ждет кнопки «Урон» или «Лечение» (они ставят знак и пометку go); отрицательное — урон сразу
        const go = t.dataset.go;
        delete t.dataset.go;
        if (!go && !(Number(t.value) < 0)) return;
        const n = Number(t.value) || 0,
          hp = (D.hp = D.hp || { lost: 0, temp: 0 }),
          k = K();
        if (n < 0) {
          let dmg = -n;
          const tk = Math.min(hp.temp || 0, dmg);
          hp.temp = (hp.temp || 0) - tk;
          dmg -= tk;
          hp.lost = Math.min(k.hp, (hp.lost || 0) + dmg);
        } else hp.lost = Math.max(0, (hp.lost || 0) - n);
        return save(true);
      }
    };
  }
  return { render, bind, ctx, B, edit: v => Sheet.edit(v), editing: () => Sheet.editing() };
})();

export { DSheet };
