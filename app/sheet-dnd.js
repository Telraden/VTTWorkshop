import { DollD20 } from './doll-d20.js';
import { G$, reg } from './reg.js';
import { HTM, Ammo, Dice, Inv, esc, icon, portraitHtml, rollAny, setTheme, toast } from './util.js';
import { icoSrc } from './icons.js';
import { Tpl } from './sheet-layout.js';
import { Campaign } from './campaign.js';
import { Sheet } from './sheet.js';
import { Conds } from './conds.js';
import { DND } from './engine-dnd.js';
import { trDesc, trHigher, trTip } from './tr-view.js';
import { SysUi } from './sys-ui.js';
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
    curTab = null,
    prepOnly = false;
  const E = DND,
    K = () => E.calc(S, D),
    sg = E.sg;
  // боезапас: оружие из снаряжения и магазины к нему (общий блок для всех систем)
  const ammoBox = () =>
    blank
      ? ''
      : Ammo.box(D.equip, () => {
          save();
          rerender();
        });
  // бросок d20 с учетом состояний: помеха/преимущество, истощение, автопровал спасбросков
  // extra: dis — своя причина помехи (доспех и Скрытность), остальное идет в описание броска (dmg, dmgx, crit, critx — урон атаки)
  const R = (title, mod, label = sg(mod), kind = 'chk', abil = '', extra = {}) => {
    if (blank) return '';
    const { dis, ...rest } = extra,
      f = Conds.dnd(D, kind, abil),
      why = [...f.why, ...(dis ? [dis] : [])],
      // преимущество и помеха гасят друг друга (SRD 5.2)
      adv = dis ? (f.adv > 0 ? 0 : -1) : f.adv,
      m = mod + f.mod,
      mark = f.fail ? ' ✕' : adv > 0 ? ' ▲' : adv < 0 ? ' ▼' : '';
    if (f.fail)
      return HTM`<button type="button" class="roll cnd-fail" data-tip="Автоматический провал: ${esc(f.why.join(', '))}" data-toast="Автоматический провал: ${esc(f.why.join(', '))}\
        ">провал</button>`;
    return HTM`<button type="button" class="roll${adv ? (adv > 0 ? ' cnd-adv' : ' cnd-dis') : ''}" data-wroll='${esc(
      JSON.stringify({
        kind: 'd20',
        title,
        mod: m,
        adv,
        detail: why.length ? 'Состояния: ' + why.join(', ') : '',
        tags: [kind, abil].filter(Boolean),
        sys: 'dnd2024',
        ...rest,
      })
    )}' \
      data-tip="d20 ${sg(m)}${adv > 0 ? ', преимущество' : adv < 0 ? ', помеха' : ''}${why.length ? ' (' + why.join(', ') + ')' : ''}. Alt+щелчок — с преимуществом, Ctrl+щелчок — с помехой">${
        label === sg(mod) ? sg(m) : label
      }\
      ${mark}</button>`;
  };
  // описание броска атаки с уроном: кнопка «Урон» в итоге броска, «Урон крита» при критическом попадании
  const atkSpec = (base, mod, type, crit = 20, min) => ({
    dmg: base ? `${base}${mod ? sg(mod) : ''}` : String(Math.max(min || 0, mod)),
    dmgx: { expr: base || '1', mod: base ? mod : mod - 1, type, min },
    crit,
    critx: { expr: E.critDice(base || '1'), mod: base ? mod : mod - 1, type, min },
  });
  // бросок урона: кубы отдельно, модификатор отдельно — в окне «5 + 3 = 8»
  const dmgRoll = (title, x) =>
    JSON.stringify({ kind: 'expr', title, expr: x.expr, mod: x.mod || 0, ...(x.min != null ? { min: x.min } : {}), sys: 'dnd2024' });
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
  // ресурсы класса (ветка таблиц `cs`): счетчики с отдыхом по тексту особенностей, Ярость, кость боевых искусств, Скрытая атака
  const restTxt = r =>
    r.short === 'all'
      ? 'Короткий и долгий отдых возвращают все.'
      : r.short === 'one'
        ? 'Короткий отдых возвращает одно, долгий — все.'
        : 'Долгий отдых возвращает все.';
  const resBlock = k => {
    const rs = k.res || [],
      cn = k.cn || {},
      info = [
        cn.rageDmg ? `Урон Ярости +${cn.rageDmg}` : '',
        cn.dieMA ? `Кость боевых искусств d${cn.dieMA}` : '',
        cn.sneak ? `Скрытая атака ${cn.sneak}` : '',
        cn.moveBonus ? `Бег без доспеха +${cn.moveBonus} фт.` : '',
      ].filter(Boolean);
    if (!rs.length && !info.length) return '';
    const rage = rs.find(r => r.id === 'rage');
    return HTM`<h4>Ресурсы класса</h4><div class="d-cres">${rs
      .map(
        r =>
          HTM`<div class="d-cr" data-tip="${esc(restTxt(r))}"><b>${esc(r.name)}</b>${r.die ? ` <small class="muted">к${r.die}</small>` : ''}\
            <span class="stepper"><button type="button" data-dres="${r.id}|1" data-tip="Потратить одно" aria-label="Потратить одно">−</button><b>${r.max - r.used}</b><small>/ ${r.max}</small>\
            <button type="button" data-dres="${r.id}|-1" data-tip="Вернуть одно" aria-label="Вернуть одно">+</button></span></div>`
      )
      .join('')}${
      rage
        ? HTM`<div class="d-cr"><b>Ярость</b> ${
            D.rage
              ? HTM`<span class="badge ok">идет</span> <button type="button" class="btn ghost sm" data-drage="0">Закончить</button>`
              : HTM`<button type="button" class="btn sm" data-drage="1" data-tip="Бонусное действие: тратит одно использование Ярости; урон Силой +${cn.rageDmg || 0}">Войти в Ярость</button>`
          }</div>`
        : ''
    }</div>${info.length ? HTM`<p class="muted small">${esc(info.join(' · '))}</p>` : ''}`;
  };
  // предупреждения под КД: владение доспехом (SRD «Armor Training»), эффекты вида и черт, магические предметы, настройка
  const warnBlock = k => {
    const out = [],
      X = G$.DndX;
    if (!X) return '';
    for (const e of (D.equip || []).filter(e => e.ac && e.equipped !== false && !Inv.inBox(D.equip, e) && Inv.carried(D.equip, e))) {
      const miss = X.untrained(e, k.profs);
      if (miss)
        out.push(
          HTM`<p class="bad d-warn" data-dwarn="train" data-tip="${esc(X.ARMOR_TRAIN_RULE)}">«${esc(e.name)}»: нет владения (${esc(X.ARMOR_RU[miss])}). ${esc(X.ARMOR_TRAIN_RULE)}</p>`
        );
    }
    const info = [...((k.fx && k.fx.notes) || []), ...((k.mg && k.mg.list) || []), ...((k.mg && k.mg.notes) || [])];
    if (info.length) out.push(HTM`<p class="muted small d-warn" data-dwarn="fx">${esc(info.join(' · '))}</p>`);
    if (k.mg && k.mg.need.length)
      out.push(HTM`<p class="muted small d-warn" data-dwarn="attune">Не настроены (бонус не действует): ${esc(k.mg.need.join(', '))}.</p>`);
    if (k.mg && k.mg.attuned)
      out.push(
        HTM`<p class="${k.mg.over ? 'bad' : 'muted'} small d-warn" data-dwarn="attn">Настроено ${k.mg.attuned} из ${X.MAX_ATTUNE}${k.mg.over ? ': слишком много, сними настройку с одного из предметов' : ''}.</p>`
      );
    return out.join('');
  };
  // у магического предмета: «Настроен» (если предмет требует настройки) и числовой бонус +N
  const magicCtl = (e, i) => {
    const X = G$.DndX;
    if (!X || !(e.magic || e.rarity)) return '';
    const m = X.magicEntry(L(), e),
      b = X.bonusOf(e, m.lib);
    return HTM` ${m.attune ? HTM`<label class="chk small" data-tip="Предмет требует настройки (не больше ${X.MAX_ATTUNE}); бонус действует только у настроенного"><input type="checkbox" data-dattune="${i}"${e.attuned ? ' checked' : ''}><span>настроен</span></label>` : ''}<label class="small muted" data-tip="Бонус +N: к КД, атаке и урону, если предмет это дает (правится вручную)"><input type="number" min="0" max="9" data-dmb="${i}" value="${b || ''}" style="width:3rem" placeholder="+N"></label>`;
  };
  // черта «Умелый» (Skilled): три навыка на выбор — владение засчитывается в проверках (инструменты в списке навыков не отмечаются)
  const skilledBox = () => {
    const X = G$.DndX;
    if (blank || !X || !X.featIds(L(), D).has('skilled')) return '';
    const sel = new Set(D.skilledSkills || []);
    return HTM`<details class="d-ft pickbox" open><summary><b>Умелый: владение тремя навыками</b> <small class="muted">выбрано ${sel.size} из 3</small></summary><div class="row gap wrap">${(
      L().skills || []
    )
      .map(
        sk =>
          HTM`<label class="chk small"><input type="checkbox" data-dskl="${sk.id}"${sel.has(sk.id) ? ' checked' : ''}${!sel.has(sk.id) && sel.size >= 3 ? ' disabled' : ''}><span>${esc(E.RU[sk.id] || sk.name)}</span></label>`
      )
      .join('')}</div></details>`;
  };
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
            return `${E.ru(id)} ${l}${sb ? ' (' + esc(sb.ruName || sb.name) + ')' : ''}`;
          })
          .join(' / ');
      const sp = (L().species || []).find(x => x.id === D.species),
        bg = (L().backgrounds || []).find(x => x.id === D.bg);
      return HTM`<section class="blk hero d-hero"><div class="portrait" data-act="portrait">${portraitHtml(C)}</div>\
        <div><h1 class="w-h1">${esc(C.name || 'Без имени')}</h1>
        <div class="facts"><div class="fact"><b>Класс</b>${cl || '—'}</div>\
        <div class="fact"><b>Вид</b>${sp ? E.ru(sp.id, sp.name) : '—'}${
          D.sub && sp ? ' · ' + esc((x => x.ruName || x.name)(sp.subs.find(s => s.id === D.sub) || {}) || '') : ''
        }</div>\
        <div class="fact"><b>Предыстория</b>${bg ? E.ru(bg.id, bg.name) : '—'}</div><div class="fact"><b>Уровень</b>${k.total}</div>${(
          C.facts || []
        )
          .filter(f => f.v)
          .map(f => `<div class="fact"><b>${esc(f.k)}</b>${esc(f.v)}</div>`)
          .join('')}\
        
        \
        <div class="fact">\
        <b>Вдохновение</b><input type="checkbox" data-dinsp="1" aria-label="Вдохновение"${D.insp ? ' checked' : ''}></div></div></div></section>`;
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
          .map(
            n => `<div><small>${n.replace('Пассивная внимательность', 'Пасс. внима&shy;тельность')}</small>${line('c_' + n, 'num')}</div>`
          )
          .join('')}</div>\
          </section>`;
      const k = K();
      return HTM`<section class="blk"><div class="d-cb"><div data-tip="Класс доспеха (AC): ${esc(k.acSrc)}"><small>КД</small><b class="big">${k.ac}</b>\
        </div><div><small>Инициатива</small>${R('Инициатива', k.init, undefined, 'init')}</div><div><small>Скорость</small>\
        <b>${k.speed} фт.</b></div><div><small>Бонус мастерства</small><b>${sg(k.pb)}</b></div><div><small>Пасс. внима&shy;тельность</small>\
        <b>${k.passive}</b></div><div><small>Размер</small><b>${esc((DND.SIZE_RU || {})[k.size] || k.size)}</b></div></div>${
          k.strShort
            ? HTM`<p class="bad d-warn" data-dwarn="str">Сила ${k.sc.str} ниже требования доспеха «${esc(k.armorName)}» (${k.strShort}): скорость −10 фт. (таблица доспехов SRD 5.2).</p>`
            : ''
        }${
          k.stealthDis
            ? HTM`<p class="muted d-warn" data-dwarn="stealth">«${esc(k.armorName)}»: помеха на проверки Ловкости (Скрытность).</p>`
            : ''
        }${warnBlock(k)}</section>`;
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
      // кнопка «Потратить кость хитов» на каждый вид кости (у мультикласса их несколько)
      const by = D.hdBy || {},
        left = k.total - (D.hdUsed || 0),
        hdBtns = Object.entries(k.lv)
          .map(([id, l]) => {
            const hd = ((L().classes || []).find(x => x.id === id) || {}).hd;
            return hd
              ? HTM`<button type="button" class="btn ghost sm" data-dhdroll="${id}"${left <= 0 || (by[id] || 0) >= l ? ' data-off="1"' : ''}>\
                Потратить кость хитов d${hd}</button>`
              : '';
          })
          .join('');
      // короткий и долгий отдых — в общей шапке листа (quick.js, data-fw передает нажатие сюда), в блоке их не повторяем
      return HTM`<section class="blk d-hpb"><h3>Хиты</h3><div class="d-hp"><span class="stepper"><button type="button" data-dhp="1" data-tip="Урон 1" aria-label="Урон 1">−</button>\
        <b class="big${cur === 0 ? ' bad' : ''}" data-ff="t" data-fn="hp_now" data-fv="${cur}">${cur}</b><small>/ ${k.hp}</small>\
        <button type="button" data-dhp="-1" data-tip="Лечение 1" aria-label="Лечение 1">+</button></span>
        <div class="hp-io" data-tip="Enter — урон, Shift+Enter — лечение"><small>Урон или лечение</small><div class="hp-in"><input type="number" min="0" data-dhpn="1" placeholder="число" aria-label="Урон или лечение">\
        <span class="hp-btns"><button type="button" class="btn sm" data-hpbtn="heal">Лечение</button><button type="button" class="btn sm danger" data-hpbtn="dmg">Урон</button></span></div></div>\
        <label class="hp-io hp-tmp"><small>Временные</small><input type="number" min="0" data-dtmp="1" value="${hp.temp || 0}"></label></div>
        <h4>Состояния</h4>${Conds.chips('dnd2024', D)}
        <div class="row gap d-hdrow"><span>Кости хитов: ${dice || '—'}, потрачено ${D.hdUsed || 0}</span>\
        <span class="stepper"><button type="button" data-dhd="-1" data-tip="Вернуть кость" aria-label="Вернуть кость">−</button><button type="button" data-dhd="1" data-tip="Отметить потраченной" aria-label="Отметить потраченной">+</button>\
        </span>${hdBtns}\
        </div>
        ${resBlock(k)}
        ${
          cur === 0
            ? HTM`<div class="row gap d-death"><span>Спасброски от смерти:</span><span class="d-dpair"><span>успехи ${pips('s', (D.death || {}).s || 0)}</span><span>провалы ${pips('f', (D.death || {}).f || 0)}</span></span><button type="button" class="btn sm" data-ddsave="1" data-tip="d20: 10 и выше — успех, ниже — провал; 1 — два провала; 20 — 1 хит">\
              Бросить спасбросок от смерти</button></div>`
            : ''
        }\
        </section>`;
    },
    saves: () => {
      const k = blank ? null : K();
      return HTM`<section class="blk"><h3>Спасброски</h3><table class="g-sk">${E.AB.map(
        a =>
          HTM`<tr><td>${blank ? '○' : k.saves.has(a) ? '●' : '○'}</td><td>${E.ABN[a]}</td><td>${
            blank
              ? line('sv_' + a, 'num')
              : R('Спасбросок: ' + E.ABN[a], k.M[a] + (k.saves.has(a) ? k.pb : 0) + (k.svb || 0), undefined, 'save', a)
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
            HTM`<tr><td data-tip="${s.exp ? 'Экспертиза' : s.prof ? 'Владение' : ''}">${s.exp ? '◆' : s.prof ? '●' : '○'}</td><td>${E.RU[s.id] || s.name} <small class="muted">${E.ABR[s.abil]}\
              </small>\
              </td><td>${R(E.RU[s.id] || s.name, s.v, undefined, 'skill', '', s.id === 'stealth' && k.stealthDis ? { dis: 'доспех: помеха Скрытности' } : {})}</td></tr>`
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
      // таблица в своей прокрутке: на узком экране столбцы не прячутся, а листаются вбок
      return HTM`<section class="blk"><h3>Атаки</h3><div class="d-scroll"><table class="g-sk g-wp d-atk"><tr><th>Оружие</th><th>Бонус</th><th>Урон</th><th>Дальн.</th>\
        <th>Свойства</th><th>Прием</th></tr>${A.map(a => {
          const um = !a.base,
            sp = atkSpec(a.base, a.mod, a.type, a.crit, um ? 1 : undefined),
            sp2 = a.base2 ? atkSpec(a.base2, a.mod, a.type, a.crit) : null;
          const sn = a.sneak ? atkSpec(a.sneak, 0, a.type, a.crit) : null;
          return HTM`<tr><td>${esc(a.name)}${a.plus ? HTM` <small class="ok" data-tip="Магический бонус оружия">+${a.plus}</small>` : ''}${a.rage ? ' <small class="ok" data-tip="Урон Ярости включен в урон">Ярость</small>' : ''}${a.savage ? ' <small class="muted" data-tip="Дикий атакующий: раз за ход кости урона бросаются дважды, берется лучший" aria-label="Дикий атакующий: раз за ход кости урона бросаются дважды, берется лучший">★</small>' : ''}</td><td>${R('Атака: ' + a.name, a.hit, undefined, 'atk', '', sp)}</td><td><button type="button" class="roll" data-wroll='${esc(
            dmgRoll('Урон: ' + a.name, sp.dmgx)
          )}\
            '>${esc(a.dmg)}</button>${
              sp2
                ? HTM` <button type="button" class="roll" data-wroll='${esc(dmgRoll('Урон двумя руками: ' + a.name, sp2.dmgx))}'>двумя: ${esc(a.dmg2)}</button>`
                : ''
            } \
            <small class="muted" data-tip="${esc(a.type || '')}">${esc(E.dmgRu(a.type))}</small>${
              sn
                ? HTM` <button type="button" class="roll" data-wroll='${esc(dmgRoll('Скрытая атака: ' + a.name, sn.dmgx))}' data-tip="Скрытая атака: раз за ход, оружие с Фехтованием или дальнее при преимуществе или союзнике рядом с целью">+ ${esc(a.sneak)} скрытая</button>`
                : ''
            }${a.crit < 20 ? ` <small class="muted" data-tip="Критическое попадание с ${a.crit} на d20">крит ${a.crit}–20</small>` : ''}\
            </td><td class="muted"${a.thrown ? ' data-tip="Метательное оружие: обычная и предельная дальность броска"' : ''}>${
              a.range ? esc(a.range) + ' фт.' : ''
            }${a.thrown ? ' ' + R('Атака (метание): ' + a.name, a.hit, 'метнуть', 'atk', '', sp) : ''}</td><td class="muted" data-tip="${esc(a.props)}">${esc(E.propsRu(a.propsList))}</td><td class="muted" data-tip="${esc(
              [a.mastery, trTip(M.find(m => m.name === a.mastery))].filter(Boolean).join(': ')
            )}\
            " aria-label="${esc([a.mastery, trTip(M.find(m => m.name === a.mastery))].filter(Boolean).join(': '))}\
            ">${esc(E.masteryRu(a.mastery || ''))}</td>\
            </tr>`;
        }).join('')}\
        </table></div>\
        ${ammoBox()}</section>`;
    },
    spells: (p = {}) => {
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
          .sort((a, b) => a.level - b.level || E.nm(S, 'spells', a).localeCompare(E.nm(S, 'spells', b), 'ru'));
      // галочка «Подготовлено» (параметр шаблона prepared): снятые записываются в D.unprep; заговоры всегда готовы
      // поиск и плашка круга над списком (состояние живет, пока открыт лист; строки прячутся на месте)
      const SPU = (E.spellUi = E.spellUi || { q: '', lv: '' }),
        spOk = s =>
          (SPU.lv === '' || String(s.level) === SPU.lv) &&
          (!SPU.q ||
            (E.nm(S, 'spells', s) + ' ' + s.name + ' ' + (E.schoolRu ? E.schoolRu(s.school) : ''))
              .toLowerCase()
              .includes(SPU.q.toLowerCase())),
        showPrep = p.prepared !== false && SP.some(s => s.level),
        un = new Set(D.unprep || []),
        cnt = E.spellCount(S, D, k);
      if (!k.cast.length && !SP.length)
        return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-dadd="spell">${icon('plus')}Добавить \
          заклинание</button></div><p class="muted empty">Заклинаний пока нет. Нажми «Добавить заклинание».</p></section>`;
      const slot = (n, i, key) =>
        `<span class="d-sl"><small>${i + 1}</small>${Array.from(
          { length: n },
          (_, j) =>
            HTM`<button type="button" class="pip${
              j < (key === 'p' ? D.pactUsed || 0 : used[i] || 0) ? ' on' : ''
            }" data-dslot="${key}|${i}|${j + 1}" data-tip="Потрачено" aria-label="Потрачено">\
              </button>`
        ).join('')}</span>`;
      return HTM`<section class="blk"><h3>Заклинания</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-dadd="spell">${icon('plus')}Добавить \
        заклинание</button>${(D.spells || []).length ? `<button type="button" class="btn ghost sm" data-sbook="${esc(C.id)}">${icon('u-spellbook')}Книга заклинаний</button>` : ''}</div><div class="d-cb">${k.cast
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
          SP.length > 5
            ? HTM`<div class="sp-bar"><input type="search" data-dspq value="${esc(SPU.q)}" placeholder="Найти заклинание у персонажа" aria-label="Поиск среди заклинаний персонажа"><div class="sp-chips"><button type="button" class="sb-t${SPU.lv === '' ? ' on' : ''}" data-dspl="">Все <small>${SP.length}</small></button>${[
                ...new Set(SP.map(s => s.level)),
              ]
                .map(
                  l =>
                    `<button type="button" class="sb-t${SPU.lv === String(l) ? ' on' : ''}" data-dspl="${l}">${l ? l + ' круг' : 'Заговоры'} <small>${SP.filter(s => s.level === l).length}</small></button>`
                )
                .join('')}</div></div>`
            : ''
        }\
        ${
          SP.length > 4
            ? HTM`<div class="fchips" data-fkey="dnd-sp"><button type="button" data-fchip="" class="on">Все</button><button type="button" data-fchip="act">Действие</button>\
              <button type="button" data-fchip="bonus">Бонусное</button><button type="button" data-fchip="react">Реакция</button><button type="button" data-fchip="long">Дольше</button></div>`
            : ''
        }\
        ${
          showPrep
            ? HTM`<div class="row gap d-spinfo"><label class="chk small"><input type="checkbox" data-dprepf="1"${prepOnly ? ' checked' : ''}><span>Только подготовленные</span></label>\
              <span class="muted small${cnt.cantr > cnt.maxC || cnt.prep > cnt.maxP ? ' bad' : ''}">Заговоров ${cnt.cantr}/${cnt.maxC} · подготовлено ${cnt.prep}/${cnt.maxP}</span></div>`
            : ''
        }\
        <div class="d-scroll"><table class="g-sk d-spt">\
        <tr>${showPrep ? '<th>Подг.</th>' : ''}<th>Заклинание</th><th>Круг</th><th>Время</th><th>Дистанция</th><th>Длит.</th><th></th></tr>${SP.filter(
          s => !prepOnly || !s.level || !un.has(s.id)
        )
          .map(s => {
            const x = E.spellDmg(s, k.total),
              beams = E.cantripBeams(s, k.total),
              cs = k.cast.find(c => s.classes.includes(c.id)) || k.cast[0],
              dx = x ? { expr: x, mod: 0, type: s.dmg.type } : null;
            return HTM`<tr data-lv="${s.level}"${!spOk(s) ? ' hidden' : ''} data-fk="${/bonus/i.test(s.time) ? 'bonus' : /reaction/i.test(s.time) ? 'react' : /^1? ?action$/i.test(String(s.time).trim()) ? 'act' : 'long'}">${
              showPrep
                ? `<td>${s.level ? `<input type="checkbox" data-dprep="${s.id}"${un.has(s.id) ? '' : ' checked'} data-tip="Подготовлено" aria-label="Подготовлено">` : '<small class="muted" data-tip="Заговоры всегда готовы" aria-label="Заговоры всегда готовы">—</small>'}</td>`
                : ''
            }<td><details><summary>${esc(E.nm(S, 'spells', s))}${s.conc ? ' <small class="muted" data-tip="Концентрация" aria-label="Концентрация">К</small>' : ''}${s.ritual ? ' <small class="muted" data-tip="Ритуал" aria-label="Ритуал">Р</small>' : ''}</summary>\
              ${trDesc(s, t => `<p class="small">${esc(t)}</p>`)}${trHigher(s, t => `<p class="small muted">${esc(t)}</p>`)}</details>\
              </td>\
              <td>${s.level || 'заг.'}</td><td class="muted" data-tip="${esc(s.time)}">${esc(E.timeRu(s.time))}</td><td class="muted" data-tip="${esc(s.range)}">${esc(E.rangeRu(s.range))}</td><td class="muted" data-tip="${esc(s.dur)}">${esc(E.durRu(s.dur))}</td>\
              <td>${
                s.atk && cs
                  ? R(
                      'Атака: ' + E.nm(S, 'spells', s),
                      cs.atk,
                      'атака ' + sg(cs.atk),
                      'atk',
                      '',
                      x ? { dmg: x, dmgx: dx, crit: 20, critx: { ...dx, expr: E.critDice(x) } } : {}
                    ) + ' '
                  : ''
              }${
                x
                  ? `<button type="button" class="roll" data-wroll='${esc(dmgRoll(E.nm(S, 'spells', s), dx))}'>${esc(x)}</button> <small class="muted" data-tip="${esc(s.dmg.type || '')}">${esc(E.dmgRu(s.dmg.type || ''))}</small>${
                      beams > 1 ? ` <small class="muted">лучей: ${beams}</small>` : ''
                    }`
                  : ''
              }</td>\
              </tr>`;
          })
          .join('')}\
        </table></div>\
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
        wOf = e => (Number(e.wt) || 0) * Inv.qty(e),
        wt = eq.filter(e => Inv.carried(eq, e)).reduce((s, e) => s + wOf(e), 0),
        wIn = b => Inv.kids(eq, b).reduce((n, x) => n + wOf(x) + wIn(x), 0),
        k = K(),
        m = D.coins || {};
      return HTM`<section class="blk"><h3>Снаряжение</h3>${DollD20.html(C, eq, e => E.nmItem(S, e))}${Inv.render(eq, {
        p: 'd',
        head: '<tr><th>Предмет</th><th data-tip="Количество" aria-label="Количество">Кол.</th><th>Вес</th><th>Надето</th><th>Где</th></tr>',
        info: b => `внутри ${Math.round(wIn(b) * 10) / 10} фнт.`,
        empty: '<p class="muted">Здесь появятся вещи. Добавь их из компендиума или во вкладке «Создание».</p>',
        row: e => {
          const i = eq.indexOf(e);
          return HTM`<tr><td>${e.icon ? `<img class="ico" src="${icoSrc(e.icon)}" alt="">` : G$.GURPS4 ? G$.GURPS4.artOf(e, E.nmItem(S, e)) : ''}${esc(E.nmItem(S, e))}${
            e.magic ? ` <small class="muted">${esc(e.rarity || '')}</small>` : ''
          }${G$.ItemUse ? ' ' + G$.ItemUse.btn(S, e, i) : ''}${G$.ItemGive ? G$.ItemGive.btn(i) : ''}${magicCtl(e, i)}</td>\
            <td>${Inv.qty(e)}</td><td class="muted">${e.wt || ''}</td><td><input type="checkbox" data-geon="${i}"${e.equipped !== false && !Inv.inBox(eq, e) ? ' checked' : ''}\
            ${Inv.inBox(eq, e) ? ' disabled data-tip="Лежит в контейнере" aria-label="Лежит в контейнере"' : ''}>\
            </td><td>${Inv.select(eq, e, `data-din="${i}"`)} <label class="chk small"><input type="checkbox" data-dbox="${i}"${e.box ? ' checked' : ''}\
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
        </div>${
          G$.CraftDnd
            ? G$.CraftDnd.html(
                S,
                D,
                () => save(),
                () => rerender()
              )
            : ''
        }\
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
                HTM`<details class="d-ft"><summary><b>${esc(f.ru || f.name)}</b> <small class="muted">${esc(f.src)}</small></summary>${trDesc(f, t => `<p class="small">${esc(t)}</p>`)}\
                  </details>`
            ).join('')
          : '<p class="muted empty">Здесь появятся особенности класса, вида и уровня. <button type="button" class="btn ghost sm" data-wzgo="class">Открыть «Создание»</button></p>'
      }${skilledBox()}\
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
      render: it => B[id]((it && it.p) || {}),
    })
  );
  // ---- броски D&D в окне кубов: урон кубами оружия (а не d6) и «Урон крита» при натуральной 20 (у Чемпиона — с 19 или 18) ----
  const dLabel = x =>
    x.min != null && /^\d+$/.test(x.expr) ? String(Math.max(x.min, Number(x.expr) + (x.mod || 0))) : x.expr + (x.mod ? sg(x.mod) : '');
  const natOf = r => {
    const p0 = r && r.res && r.res.parts && r.res.parts[0];
    return p0 && p0.keep ? p0.keep.map(i => p0.r[i])[0] : 0;
  };
  const critMark = () => {
    const r = Dice.cur,
      sp = r && r.spec,
      box = document.getElementById('dTotal');
    if (!sp || sp.sys !== 'dnd2024' || (sp.kind || 'expr') !== 'd20' || !sp.critx || !box) return;
    if (box.querySelector('[data-dcrit], .d-miss')) return;
    const nat = natOf(r);
    if (nat === 1) {
      // натуральная 1 — всегда промах (SRD 5.2): кнопки урона нет
      const dm = box.querySelector('[data-rolldmg]');
      if (dm) dm.remove();
      box.insertAdjacentHTML('beforeend', '<div class="verdict bad d-miss">Натуральная 1 — промах</div>');
      return;
    }
    if (nat >= (Number(sp.crit) || 20))
      box.insertAdjacentHTML(
        'beforeend',
        HTM`<button type="button" class="btn sm d-critbtn" data-dcrit="1" data-tip="Критическое попадание: кости урона бросаются дважды, модификатор один раз">${icon(
          'dice'
        )}Урон крита ${esc(dLabel(sp.critx))}</button>`
      );
  };
  let watching = null;
  const watchDice = () => {
    const box = document.getElementById('dTotal');
    if (!box || watching === box) return;
    watching = box;
    new MutationObserver(critMark).observe(box, { childList: true });
  };
  document.addEventListener(
    'click',
    e => {
      const b = e.target.closest && e.target.closest('[data-rolldmg], [data-dcrit]');
      if (!b) return;
      const sp = Dice.cur && Dice.cur.spec;
      if (!sp || sp.sys !== 'dnd2024' || !sp.dmgx) return;
      e.stopImmediatePropagation();
      const crit = !!b.dataset.dcrit,
        x = crit ? sp.critx : sp.dmgx,
        name = String(sp.title || '').replace(/^Атака(?: \(метание\))?:\s*/, '');
      rollAny({
        kind: 'expr',
        title: (crit ? 'Урон крита: ' : 'Урон: ') + name,
        expr: x.expr,
        mod: x.mod || 0,
        ...(x.min != null ? { min: x.min } : {}),
        detail: [crit ? 'Критическое попадание: кости урона дважды, модификатор один раз (SRD 5.2)' : '', x.type ? E.dmgRu(x.type) : '']
          .filter(Boolean)
          .join('. '),
        sys: 'dnd2024',
      });
    },
    true
  );
  async function render(root, sys, c, saveFn, rer) {
    if (!sys.lib) {
      root.morphHTML = '<p class="muted">Загрузка правил…</p>';
      await E.lib(sys);
    }
    bind(sys, c, saveFn, rer, false);
    Dice.fate = null;
    Dice.aspects = null;
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme, c.colors);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    watchDice();
    // метка листа D&D: по ней стили узкого экрана сворачивают общую шапку только у D&D (style.css, body:has(.d-mark))
    root.insertAdjacentHTML('beforeend', '<i class="d-mark" hidden></i>');
    // «Предыстория»: значок книги-биографии вместо звезды (звезда на листе — только у «Избранного»)
    root.querySelectorAll('.stabs [data-ptab], .srail [data-ptab]').forEach(b => {
      const u = /предыст/i.test(b.textContent) && b.querySelector('svg use');
      if (u) u.setAttribute('href', '#i-u-biography');
    });
    Inv.bind(
      root,
      () => (D.equip = D.equip || []),
      () => save(true),
      { cat: e => e.cat || e.type || '', weight: e => Number(e.wt) || 0 }
    );
    root.onclick = e => {
      // Alt+щелчок по броску d20 — с преимуществом, Ctrl+щелчок — с помехой (вместе с состояниями гасят друг друга)
      const wr = e.target.closest('[data-wroll]');
      if (wr && (e.altKey || e.ctrlKey) && !wr.closest('.editing')) {
        let sp;
        try {
          sp = JSON.parse(wr.dataset.wroll);
        } catch (er) {
          return;
        }
        if (sp.kind === 'd20') {
          e.preventDefault();
          e.stopPropagation();
          const add = e.altKey ? 1 : -1;
          sp.adv = Math.max(-1, Math.min(1, (Number(sp.adv) || 0) + add));
          sp.detail = [sp.detail, e.altKey ? 'Преимущество (Alt+щелчок)' : 'Помеха (Ctrl+щелчок)'].filter(Boolean).join('. ');
          rollAny(sp);
          return;
        }
      }
      const b = e.target.closest('button,[data-act]');
      if (!b) return;
      const ds = b.dataset;
      if (ds.ddrop !== undefined) {
        const it = D.equip[ds.ddrop];
        it.dropped = !it.dropped;
        toast(it.dropped ? `Сброшен: ${E.nmItem(S, it)}` : `Поднят: ${E.nmItem(S, it)}`);
        return save(true);
      }
      if (ds.dspl !== undefined) {
        (E.spellUi = E.spellUi || { q: '', lv: '' }).lv = ds.dspl;
        return rerender();
      }
      if (ds.dadd === 'spell' && G$.SpellBrowse5)
        return G$.SpellBrowse5.open({ S, c, kind: 'dnd', after: () => save(false), close: () => save(true) });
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
      D.hp = D.hp || { lost: 0, temp: 0 };
      const k = K();
      if (ds.dhp) {
        // «−» — урон 1 (сперва временные хиты), «+» — лечение 1 (выше 0 — сброс спасбросков от смерти)
        // число в счетчике можно ввести щелчком (util-base.js, stepEdit): шаг тогда больше 1
        const n = Math.abs(Number(ds.dhp)) || 1;
        if (Number(ds.dhp) > 0) E.damage(S, D, n);
        else E.heal(S, D, n);
        return save(true);
      }
      if (ds.dhd) {
        D.hdUsed = Math.max(0, Math.min(k.total, (D.hdUsed || 0) + Number(ds.dhd)));
        // потраченные по классам не больше общего числа
        const by = (D.hdBy = D.hdBy || {});
        let over = Object.values(by).reduce((n, x) => n + x, 0) - D.hdUsed;
        for (const id of Object.keys(by))
          while (over > 0 && by[id] > 0) {
            by[id]--;
            over--;
          }
        return save(true);
      }
      if (ds.dhdroll) {
        // кость хитов: бросок кости класса + модификатор Телосложения, столько хитов возвращается
        const c = (L().classes || []).find(x => x.id === ds.dhdroll),
          by = (D.hdBy = D.hdBy || {});
        if (!c) return toast('Нет такого класса', 'bad');
        if ((D.hdUsed || 0) >= k.total || (by[c.id] || 0) >= (k.lv[c.id] || 0)) G$.Soft.note(C, 'Кости хитов кончились.');
        const v = Math.max(
          0,
          Number(
            rollAny({
              kind: 'expr',
              title: `Кость хитов d${c.hd}`,
              expr: `1d${c.hd}`,
              mod: k.M.con,
              detail: 'Кость хитов класса + модификатор Телосложения',
              sys: 'dnd2024',
            })
          ) || 0
        );
        E.heal(S, D, v);
        D.hdUsed = (D.hdUsed || 0) + 1;
        by[c.id] = (by[c.id] || 0) + 1;
        toast(`Кость хитов d${c.hd}: +${v} хитов`);
        return save(true);
      }
      if (ds.ddsave) {
        // спасбросок от смерти (SRD 5.2): 10+ — успех, ниже — провал; 1 — два провала; 20 — 1 хит
        const f = Conds.dnd(D, 'save', ''),
          tot = Number(
            rollAny({
              kind: 'd20',
              title: 'Спасбросок от смерти',
              mod: f.mod,
              adv: f.adv,
              detail: '10 и выше — успех. ' + (f.why.length ? 'Состояния: ' + f.why.join(', ') : ''),
              tags: ['save'],
              sys: 'dnd2024',
            })
          ),
          p0 = Dice.cur.res.parts[0],
          nat = p0.keep.map(i => p0.r[i])[0],
          dd = (D.death = D.death || { s: 0, f: 0 });
        if (nat === 20) {
          E.heal(S, D, 1);
          toast('Натуральная 20: 1 хит, персонаж приходит в себя');
          return save(true);
        }
        if (nat === 1) dd.f = Math.min(3, (dd.f || 0) + 2);
        else if (tot >= 10) dd.s = Math.min(3, (dd.s || 0) + 1);
        else dd.f = Math.min(3, (dd.f || 0) + 1);
        if (dd.f >= 3) toast('Три провала: персонаж погибает', 'bad');
        else if (dd.s >= 3) toast('Три успеха: персонаж стабилен');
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
        const lines = E.shortRest(S, D);
        toast(
          'Короткий отдых: ' +
            (lines.length ? lines.join('; ') + '. ' : '') +
            'Магия договора восстановлена. Хиты — кнопкой «Потратить кость хитов».'
        );
        return save(true);
      }
      if (ds.dres) {
        const [id, n] = ds.dres.split('|'),
          r = ((S.lib && E.calc(S, D).res) || []).find(x => x.id === id);
        if (r) {
          D.cres = D.cres || {};
          D.cres[id] = Math.max(0, Math.min(r.max, r.used + Number(n)));
        }
        return save(true);
      }
      if (ds.drage !== undefined) {
        if (ds.drage === '1') {
          const r = (E.calc(S, D).res || []).find(x => x.id === 'rage');
          if (!r || r.used >= r.max) return toast('Нет использований Ярости: отдохни', 'bad');
          (D.cres = D.cres || {}).rage = r.used + 1;
          D.rage = true;
        } else D.rage = false;
        return save(true);
      }
      if (ds.drest === 'long') {
        // SRD 5.2 (2024): долгий отдых возвращает все потраченные кости хитов
        E.longRest(D);
        toast('Долгий отдых: хиты, ячейки и все кости хитов восстановлены');
        return save(true);
      }
    };
    root.oninput = root.onchange = e => {
      const t = e.target,
        live = e.type === 'change',
        ds = t.dataset;
      if (Campaign.onInput(t, live)) return;
      // поиск среди заклинаний листа: строки прячутся на месте, без перерисовки (ввод не теряет фокус)
      if (ds.dspq !== undefined) {
        (E.spellUi = E.spellUi || { q: '', lv: '' }).q = t.value;
        const q = t.value.trim().toLowerCase();
        root.querySelectorAll('.d-spt tr[data-lv]').forEach(r => {
          const lvOk = !E.spellUi.lv || r.dataset.lv === E.spellUi.lv;
          r.hidden = !(lvOk && (!q || r.textContent.toLowerCase().includes(q)));
        });
        return;
      }
      if (ds.dbgt) {
        (D.bgText = D.bgText || {})[ds.dbgt] = t.value;
        return save(false);
      }
      if (!live) return;
      if (ds.geon !== undefined) {
        const it = D.equip[ds.geon];
        it.equipped = t.checked;
        // надеваешь доспех или щит — прежний той же вещи снимается (SRD: один доспех и один щит)
        if (t.checked && it.ac) {
          const sh = (it.cats || []).includes('shields'),
            off = [];
          (D.equip || []).forEach(x => {
            if (x !== it && x.ac && x.equipped !== false && (x.cats || []).includes('shields') === sh) {
              x.equipped = false;
              off.push(x.name);
            }
          });
          if (off.length) toast(`Снято: ${off.join(', ')} (${sh ? 'щит' : 'доспех'} один)`);
        }
        return save(true);
      }
      if (ds.dattune !== undefined) {
        D.equip[ds.dattune].attuned = t.checked;
        return save(true);
      }
      if (ds.dmb !== undefined) {
        const v = t.value === '' ? null : Math.max(0, Math.min(9, Number(t.value) || 0));
        if (v == null) delete D.equip[ds.dmb].bonus;
        else D.equip[ds.dmb].bonus = v;
        return save(true);
      }
      if (ds.dskl !== undefined) {
        const set = new Set(D.skilledSkills || []);
        if (t.checked) set.add(ds.dskl);
        else set.delete(ds.dskl);
        D.skilledSkills = [...set].slice(0, 3);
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
      if (ds.dprep) {
        const un = new Set(D.unprep || []);
        if (t.checked) un.delete(ds.dprep);
        else un.add(ds.dprep);
        D.unprep = [...un];
        return save(true);
      }
      if (ds.dprepf) {
        prepOnly = t.checked;
        return rerender();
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
        const n = Number(t.value) || 0;
        if (n < 0) E.damage(S, D, -n);
        else E.heal(S, D, n);
        t.value = '';
        return save(true);
      }
    };
    // поле «Урон или лечение»: Enter — урон, Shift+Enter — лечение
    root.onkeydown = e => {
      const t = e.target;
      if (!t.dataset || !t.dataset.dhpn || e.key !== 'Enter') return;
      e.preventDefault();
      const v = Math.abs(Number(t.value) || 0);
      if (!v) return toast('Сначала введи число', 'bad');
      t.value = '';
      if (e.shiftKey) E.heal(S, D, v);
      else E.damage(S, D, v);
      toast(e.shiftKey ? `Лечение ${v}` : `Урон ${v}`);
      return save(true);
    };
  }
  return { render, bind, ctx, B, edit: v => Sheet.edit(v), editing: () => Sheet.editing() };
})();

SysUi.register('dnd2024', { sheet: DSheet });
export { DSheet };
