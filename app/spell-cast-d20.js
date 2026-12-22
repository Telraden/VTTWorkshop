// Заклинания D&D 5.5e (SRD) и PF2e (ORC) в окне персонажа на столе: строка на заклинание с кнопкой «Сотворить». Ячейка (D&D) или
// очко фокуса и ячейка ранга (PF2) списываются сами, при пустых ячейках — отказ с пояснением; сразу бросается атака заклинанием,
// а в записи чата стоят СЛ или КС заклинателя и спасбросок. Урон — отдельной кнопкой (зависит от попадания). Числа берутся с листа:
// движок считает атаку, СЛ и ячейки (engine-dnd.js, engine-pf2.js), здесь только учет расхода. Лист и мини-лист пишут в те же
// поля персонажа (D.slotsUsed, D.pactUsed, D.focus), поэтому расход виден везде сразу.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, esc, icon, rollAny, toast } from './util.js';
import { TS } from './table-state.js';
import { trTip } from './tr-view.js';

const kindOf = c => {
  const e = G$.Conds && c ? G$.Conds.eng(c.system) : '';
  return e === 'dnd2024' ? 'dnd' : e === 'pf2e' ? 'pf2' : '';
};
const sg = n => (n >= 0 ? '+' : '−') + Math.abs(n);
const RAN = { fortitude: 'Стойкость', reflex: 'Реакция', will: 'Воля' };
// заклинания персонажа из библиотеки сеттинга; K — расчет движка
function ctx(S, c) {
  const E = G$.Sys && G$.Sys.eng(S),
    D = c && c.data,
    kind = kindOf(c);
  if (!kind || !E || !E.calc || !D || !(S.lib || {}).spells) return null;
  let K;
  try {
    K = E.calc(S, D);
  } catch (e) {
    return null;
  }
  const L = S.lib.spells,
    SP = (D.spells || []).map(id => L.find(s => s.id === id)).filter(Boolean);
  return { E, D, K, kind, SP };
}
// свободные ячейки для заклинания: [{ key, lvl, left, max, pact }]
function slotsFor(x, s) {
  const { D, K, kind } = x,
    out = [];
  if (kind === 'dnd') {
    const used = D.slotsUsed || [];
    for (let l = Math.max(1, s.level || 1); l <= 9; l++) {
      const max = Number((K.slots || [])[l - 1]) || 0,
        left = max - (Number(used[l - 1]) || 0);
      if (max && left > 0) out.push({ key: 's|' + l, lvl: l, left, max });
    }
    const pl = K.pact ? K.pact.findIndex(n => n) : -1;
    if (pl >= 0 && pl + 1 >= (s.level || 1)) {
      const max = Number(K.pact[pl]) || 0,
        left = max - (Number(D.pactUsed) || 0);
      if (left > 0) out.push({ key: 'p|' + (pl + 1), lvl: pl + 1, left, max, pact: true });
    }
  } else {
    const used = D.slots ? D.slotsUsed || {} : {};
    for (let r = Math.max(1, s.rank || 1); r <= 10; r++) {
      const max = Number((D.slots || {})[r]) || 0,
        left = max - (Number(used[r]) || 0);
      if (max && left > 0) out.push({ key: 's|' + r, lvl: r, left, max });
    }
  }
  return out;
}
const isFree = (kind, s) => (kind === 'dnd' ? !s.level : !!s.cantrip);
const focusLeft = D => (D.focus ? (Number(D.focus.max) || 0) - (Number(D.focus.used) || 0) : 0);
function cls(x, s) {
  return (x.K.cast || []).find(cl => (s.classes || []).includes(cl.id)) || (x.K.cast || [])[0] || null;
}
// выбор ячейки и кнопка «Сотворить» (строка окна персонажа и карточка книги заклинаний spellbook-d20.js)
function ctl(S, c, x, s) {
  const { kind, D, E } = x,
    nm = esc(E.nm ? E.nm(S, 'spells', s) : s.name),
    lvl = kind === 'dnd' ? s.level : s.cantrip ? 0 : s.rank,
    free = isFree(kind, s),
    foc = kind === 'pf2' && s.focus && !s.cantrip,
    opts = free || foc ? [] : slotsFor(x, s),
    can = free || (foc ? focusLeft(D) > 0 : opts.length > 0),
    sel =
      opts.length > 1 || (opts.length === 1 && opts[0].lvl !== (lvl || 1))
        ? `<select class="sc5-l" data-sc5l="1" aria-label="Ячейка для ${nm}">${opts
            .map(o => `<option value="${o.key}">${o.pact ? 'договор ' : ''}${o.lvl} ${kind === 'dnd' ? 'кр.' : 'р.'} (${o.left})</option>`)
            .join('')}</select>`
        : '',
    why = can ? '' : foc ? 'нет очков фокуса' : 'нет свободных ячеек';
  return `${sel}<button type="button" class="btn sm" data-sc5="cast" data-sid="${esc(s.id)}" data-cid="${esc(c.id)}"${can ? '' : ' disabled'} data-tip="${
    can ? 'Сотворить: ячейка спишется сама, атака заклинанием бросится' : esc(why)
  }">Сотворить</button>`;
}
function row(S, c, x, s) {
  const { kind, E } = x,
    nm = esc(E.nm ? E.nm(S, 'spells', s) : s.name),
    lvl = kind === 'dnd' ? s.level : s.cantrip ? 0 : s.rank,
    foc = kind === 'pf2' && s.focus && !s.cantrip,
    // подсказка: начало описания — перевод книги (lib/tr) или английский текст, как выбрано кнопкой «Оригинал»
    tip = trTip(s).slice(0, 220),
    // русское имя подписью, если в названии его нет
    ruN = s.ruName && !nm.includes(esc(s.ruName)) ? ` <small class="muted" lang="ru">${esc(s.ruName)}</small>` : '';
  return `<div class="sp-row" data-sc5row="${esc(s.id)}"><span class="sp-n" data-tip="${esc(tip)}">${nm}${ruN}<small class="muted"> ${
    lvl ? lvl + (kind === 'dnd' ? ' кр.' : ' р.') : 'заговор'
  }${foc ? ' · фокус' : ''}${s.conc ? ' · К' : ''}</small></span><span class="sp-ctl">${ctl(S, c, x, s)}</span></div>`;
}
function head(x) {
  const { kind, D, K } = x;
  if (kind === 'dnd') {
    const used = D.slotsUsed || [],
      sl = (K.slots || []).map((n, i) => (n ? `${i + 1}: ${n - (Number(used[i]) || 0)}/${n}` : '')).filter(Boolean),
      pl = K.pact ? K.pact.findIndex(n => n) : -1,
      pc = pl >= 0 ? `договор ${pl + 1} кр.: ${K.pact[pl] - (Number(D.pactUsed) || 0)}/${K.pact[pl]}` : '',
      cs = (K.cast || []).map(cl => `СЛ ${cl.dc}, атака ${sg(cl.atk)}`).join('; ');
    return [cs, ...sl, pc].filter(Boolean).join(' · ');
  }
  const f = D.focus || {},
    sl = Object.keys(D.slots || {})
      .filter(r => Number(D.slots[r]))
      .map(r => `${r}: ${D.slots[r] - ((D.slotsUsed || {})[r] || 0)}/${D.slots[r]}`);
  return [K.spDC ? `КС ${K.spDC.v}, атака ${sg(K.spAtk.v)}` : '', ...sl, Number(f.max) ? `фокус ${focusLeft(D)}/${f.max}` : '']
    .filter(Boolean)
    .join(' · ');
}
// блок окна персонажа
function winHtml(S, c) {
  const x = ctx(S, c);
  if (!x || !x.SP.length) return '';
  const un = new Set(x.D.unprep || []),
    L = x.SP.filter(s => x.kind !== 'dnd' || !s.level || !un.has(s.id)).sort(
      (a, b) => (a.level ?? a.rank ?? 0) - (b.level ?? b.rank ?? 0) || a.name.localeCompare(b.name)
    );
  return HTM`<details class="qw-sp" open><summary><b>Заклинания</b><small class="muted"> · ${L.length}</small></summary><div class="row gap"><button type="button" class="btn ghost sm" data-sbook="${esc(
    c.id
  )}">${icon('u-spellbook')}Книга заклинаний</button></div><p class="small muted">${esc(
    head(x)
  )}</p>${L.map(s => row(S, c, x, s)).join('')}</details>`;
}
const note = (c, text) => G$.Chat && G$.Chat.add({ kind: 'sys', who: c.name || 'Персонаж', text, vis: 'open' });
// нажатие «Сотворить»; true — данные персонажа изменились (сохранить и перерисовать)
// PF2e, бой по ходам (turn-act.js): заклинание тратит действия своего времени сотворения (time: 1, 2, 3; «1 or 2», «1 to 3» —
// меньшее, остальное кнопкой «−1 действие»), «reaction» — реакцию; free и долгие (минуты, часы) действий хода не тратят.
// Токен — тот, чей сейчас ход (персонаж c); реакцию тратит и не в свой ход. Возвращает строку отказа или { msg } для записи
function pfActions(c, s) {
  const C = TS.sc && TS.sc.combat,
    TA = G$.TurnAct;
  if (!C || !C.on || !TA) return null;
  const tm = String(s.time || '').trim(),
    react = tm === 'reaction',
    m = tm.match(/^(\d)(?:\s+(?:or|to)\s+(\d))?$/),
    n = m ? Number(m[1]) : 0;
  if (!react && !n) return null;
  const toks = TS.sc.tokens.filter(t => t.charId === c.id),
    t = toks.find(q => q.id === C.active) || (react ? toks[0] : null);
  if (!t) return null;
  const A = TA.ta(t);
  if (react) {
    if (A.react === false) return { refuse: 'реакция в этом раунде уже потрачена' };
    return { go: () => TA.useReact(t), msg: 'реакция' };
  }
  if (A.acts !== undefined && A.acts < n) return { refuse: `нужно действий: ${n}, осталось ${A.acts}` };
  return {
    go: () => TA.spend(t, n),
    msg: `${n} ${n === 1 ? 'действие' : 'действия'}${m[2] ? ` (можно до ${m[2]}: лишние — кнопкой «−1 действие»)` : ''}`,
  };
}
function click(S, c, b) {
  if (!b.dataset.sc5) return false;
  const x = ctx(S, c),
    s = x && x.SP.find(q => q.id === b.dataset.sid);
  if (!s) return false;
  const { kind, D, K, E } = x,
    free = isFree(kind, s),
    foc = kind === 'pf2' && s.focus && !s.cantrip,
    name = E.nm ? E.nm(S, 'spells', s) : s.name;
  let lvl = kind === 'dnd' ? s.level : s.cantrip ? 0 : s.rank,
    pay = '';
  const pa = kind === 'pf2' ? pfActions(c, s) : null;
  if (pa && pa.refuse) return (toast(`«${name}»: ${pa.refuse}`, 'bad'), false);
  if (foc) {
    if (focusLeft(D) <= 0) return (toast(`«${name}»: нет очков фокуса`, 'bad'), false);
    D.focus.used = (Number(D.focus.used) || 0) + 1;
    pay = `очко фокуса (осталось ${focusLeft(D)})`;
  } else if (!free) {
    const opts = slotsFor(x, s);
    if (!opts.length) return (toast(`«${name}»: нет свободных ячеек ${lvl} ${kind === 'dnd' ? 'круга' : 'ранга'} и выше`, 'bad'), false);
    const box = b.closest('.sp-row, .sb-ctl'),
      sel = box && box.querySelector('[data-sc5l]'),
      o = (sel && opts.find(q => q.key === sel.value)) || opts[0];
    if (o.pact) D.pactUsed = (Number(D.pactUsed) || 0) + 1;
    else if (kind === 'dnd') {
      const u = (D.slotsUsed = D.slotsUsed || Array(9).fill(0));
      u[o.lvl - 1] = (Number(u[o.lvl - 1]) || 0) + 1;
    } else {
      const u = (D.slotsUsed = D.slotsUsed || {});
      u[o.lvl] = (Number(u[o.lvl]) || 0) + 1;
    }
    lvl = o.lvl;
    pay = `${o.pact ? 'ячейка договора' : 'ячейка'} ${o.lvl} ${kind === 'dnd' ? 'круга' : 'ранга'} (осталось ${o.left - 1} из ${o.max})`;
  } else pay = 'без ячейки';
  if (pa) pa.go();
  const L = [`${name}: ${pay}${pa ? '; ' + pa.msg : ''}`];
  let atk = null;
  if (kind === 'dnd') {
    const cs = cls(x, s);
    if (cs && s.save) L.push(`СЛ ${cs.dc}`);
    else if (cs && !s.atk) L.push(`СЛ спасброска ${cs.dc}`);
    if (s.atk && cs) atk = { t: `${name}: атака заклинанием`, mod: cs.atk };
    if (s.conc && G$.Conds) {
      try {
        if (G$.Conds.list('dnd2024').some(q => q.id === 'concentration') && !G$.Conds.has(D, 'concentration')) {
          G$.Conds.add('dnd2024', D, 'concentration');
          L.push('концентрация');
        }
      } catch (e) {
        /* без состояния концентрации — просто запись */
      }
    }
    // урон: заговор растет с уровнем персонажа, как на листе (E.spellDmg); заклинание — по кругу потраченной ячейки
    const dx = s.dmg && ((!s.level || s.dmg.char) && E.spellDmg ? E.spellDmg(s, K.total) : s.dmg.slot && s.dmg.slot[String(lvl)]);
    if (dx) L.push(`урон ${dx}${s.dmg.type ? ' ' + s.dmg.type : ''}`);
  } else {
    if (K.spDC) {
      if (s.save) L.push(`КС ${K.spDC.v}, ${RAN[s.save] || s.save}${s.basic ? ' (простой)' : ''}`);
      else if ((s.traits || []).includes('attack')) atk = { t: `${name}: атака заклинанием`, st: K.spAtk };
    }
  }
  note(c, L.join('; '));
  if (atk) {
    if (kind === 'pf2') G$.SysUi.get('pf2e').rollDialog(atk.t, atk.st.mods, { tags: ['atk'] });
    else if (kind === 'dnd') {
      const f = G$.Conds ? G$.Conds.dnd(D, 'atk', '') : { mod: 0, adv: 0, why: [], fail: false };
      if (f.fail) toast('Автоматический провал: ' + f.why.join(', '), 'bad');
      else
        rollAny({
          kind: 'd20',
          title: `${c.name}: ${atk.t}`,
          who: c.name || '',
          mod: Number(atk.mod) + f.mod,
          adv: f.adv,
          detail: f.why.length ? 'Состояния: ' + f.why.join(', ') : '',
          tags: ['atk'],
          sys: 'dnd2024',
        });
    }
  }
  return true;
}
const SpellCast5 = { winHtml, click, slotsFor, pfActions, ctx, head, ctl };
reg({ SpellCast5: () => SpellCast5 });
export { SpellCast5 };
