import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { toast } from './util.js';
import { LOC_SHORT, gurpsHurt } from './u-dice.js';
import { Facing } from './table-facing.js';
// Урон из записи чата по цели на столе (как кнопки «Применить урон» в Foundry).
// Цели: отмеченные клавишей T, иначе выбранные токены. GURPS: СП цели на выбранной части тела, тип урона и делитель брони
// пересчитываются в травму тем же расчетом, что у атаки со стола (GURPS4.injury). Остальные системы — число как есть.
// VTT Workshop © Sardor Isakhodjaev

const LOC_OK = new Set(LOC_SHORT.map(x => x[0]));
// запись из сети: только известные значения
function safeHurt(h) {
  if (!h || typeof h !== 'object') return null;
  const t = String(h.type || '').toLowerCase();
  return {
    g: h.g ? 1 : 0,
    type: /^(pi\+\+|pi\+|pi-|pi|cut|imp|burn|cor|tox|fat|cr)$/.test(t) ? t : '',
    div: Math.max(0.1, Math.min(100, Number(h.div) || 1)),
    loc: LOC_OK.has(h.loc) ? h.loc : 'torso',
    // школа урона АвПП
    ...(/^(phys|fire|frost|nature|arcane|shadow|holy)$/.test(h.sch || '') ? { sch: h.sch, av: 1 } : {}),
  };
}
// у сетевого игрока свой стол тоже годится: без разрешения «Урон по целям» ведущий получает просьбу, а не правку
const tableOn = () =>
  !!((!TS.player || TS.netp) && TS.sc && TS.root && TS.root.isConnected && G$.Table && G$.Table.kit && G$.Table.kit.hpTok);
// на кого пойдет урон: цели (T), иначе выделенные токены
function targets() {
  if (!tableOn()) return [];
  const all = TS.sc.tokens || [],
    tg = (TS.tgts || []).map(id => all.find(t => t.id === id)).filter(Boolean);
  if (tg.length) return tg;
  const mul = (TS.multi || []).filter(t => all.includes(t));
  return mul.length ? mul : TS.sel && all.includes(TS.sel) ? [TS.sel] : [];
}
const gurpsChar = ch => {
  const S = ch && G$.Sys && G$.Sys.now(ch.system);
  return !!(S && S.engine === 'gurps4') && S;
};
// одна цель: сколько хитов снять и пояснение
function injuryOf(t, v, h) {
  const ch = t.charId && TS.chars[t.charId],
    S = gurpsChar(ch);
  if (!h || !h.g || !h.type || (ch && !S)) {
    // D&D: сопротивление ½ (вниз), уязвимость ×2, иммунитет 0; PF2: + слабость, − сопротивление — поля цели, как у атаки со стола
    let x = v,
      why = '';
    if (t.dmul === 'half' || t.dmul === 'double' || t.dmul === 'immune') {
      x = t.dmul === 'half' ? Math.floor(v / 2) : t.dmul === 'double' ? v * 2 : 0;
      why = { half: 'сопротивление', double: 'уязвимость', immune: 'иммунитет' }[t.dmul];
    } else if (Number(t.pfweak) || Number(t.pfres)) {
      const wk = Number(t.pfweak) || 0,
        rs = Number(t.pfres) || 0;
      x = Math.max(0, v + wk - rs);
      why = [wk ? 'слабость +' + wk : '', rs ? 'сопротивление −' + rs : ''].filter(Boolean).join(', ');
    }
    return { inj: x, txt: why ? `${why}: ${v} → ${x}` : `${v}` };
  }
  const loc = h.loc || 'torso',
    dr = S ? GURPS4.drAt(ch.data, loc, h.type) : Number(t.dr) || 0,
    P = S && GURPS4.targetProps ? GURPS4.targetProps(ch.data, loc) : { flex: !!t.flex, tol: t.tol || '' },
    hp = S ? (GURPS4.defOf(S, ch.data) || {}).hpMax : (t.hp || {}).max,
    // школа урона АвПП: сопротивление, слабость и неуязвимость цели
    SC = h.sch && h.sch !== 'phys' && G$.AvSchools && (h.av || (ch && ch.system === 'avpp')) ? G$.AvSchools.targetVs(t, ch, h.sch) : null,
    w = GURPS4.injury({
      dmg: v,
      type: h.type,
      dr,
      div: h.div,
      hardened: t.hard,
      loc,
      hp,
      flex: P.flex,
      tol: t.tol || P.tol,
      vuln: t.vuln,
      ...(SC ? { sres: SC.res, svuln: SC.x, simm: SC.immune, sname: SC.sname } : {}),
    });
  const L = [
    `${GURPS4.LOC[w.loc || loc][0].toLowerCase()}, СП ${w.dr}`,
    w.blunt ? `тупая травма ${w.inj}` : w.pen ? `пробило ${w.pen} ×${w.m} → ${w.inj}` : 'не пробило',
  ];
  if (SC) L.push(...w.note.filter(n => /школ/.test(n)));
  if (w.crip) L.push('конечность искалечена');
  if (w.major) L.push('тяжелая рана: бросок ЗД');
  if (w.shock) L.push(`шок −${w.shock}`);
  return { inj: w.inj, txt: L.join('; '), g: true, major: !!w.major, kd: w.kd || 0, hp };
}
// mode: 'dmg' — урон, 'half' — половина, 'heal' — лечение. ids — свои цели (урон после проваленной защиты идет по цели атаки),
// иначе отмеченные клавишей T или выбранные. done (необязательно) получает [{ tid, inj }] — сколько хитов снято (для «Вернуть»)
function applyHurt(total, hurt, mode = 'dmg', ids, done) {
  const v0 = Math.abs(Math.round(Number(total) || 0));
  if (!tableOn()) return toast('Открой стол со сценой, чтобы нанести урон', 'bad');
  const G = ids ? ids.map(id => TS.sc.tokens.find(t => t.id === id)).filter(Boolean) : targets();
  if (!G.length) return toast('Отметь цель клавишей T или выбери токен', 'bad');
  if (!v0) return toast('В записи нет числа урона', 'bad');
  const v = mode === 'half' ? Math.floor(v0 / 2) : v0,
    T = G$.Table.kit,
    out = [];
  for (const t of G) {
    if (mode === 'heal') {
      T.hpTok(t, v, true);
      out.push(`${t.name || 'Токен'}: лечение ${v}`);
      continue;
    }
    const r = injuryOf(t, v, hurt);
    if (r.inj > 0) T.hpTok(t, -r.inj, true);
    if (r.inj > 0 && done) done.push({ tid: t.id, inj: r.inj });
    // GURPS: шок и тяжелая рана — как у атаки со стола (Basic Set, с. 419–420); под яростью берсерка их нет
    if (r.g && r.inj > 0 && mode !== 'heal') {
      const ch = t.charId && TS.chars[t.charId],
        h = ch ? ch.data : t,
        C = TS.sc.combat || {},
        acted = !!((C.list || []).find(x => x.tid === t.id) || {}).acted;
      void acted; // шок ставит общий путь урона (table-panels.js, injure)
      if (r.major && !Conds0().has(h, 'berserk')) {
        const mw = ch
          ? GURPS4.majorWound(ch.data, r.kd)
          : (x => ({ roll: x, tg: (Number(t.ht) || 10) + r.kd, ok: x <= 4 || (x <= (Number(t.ht) || 10) + r.kd && x < 17) }))(
              3 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6)
            );
        out.push(
          `${t.name || 'Токен'}: тяжелая рана, бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${mw.ok ? 'устоял' : 'оглушен и падает'}`
        );
        if (!mw.ok) {
          Conds0().has(h, 'stun') || Conds0().add('gurps4', h, 'stun');
          Conds0().has(h, 'prone') || Conds0().add('gurps4', h, 'prone');
        }
      }
      if (ch) api.charSave(ch);
    }
    out.push(`${t.name || 'Токен'}: ${r.inj > 0 ? '−' + r.inj : 'без урона'}${r.txt !== String(v) ? ' (' + r.txt + ')' : ''}`);
  }
  // игрок без разрешения «Урон по целям»: урон — только просьба, решает ведущий; в чате так и написано
  const ask = TS.netp && !(TS.netPerms || {}).dmg;
  const text = (ask ? 'Просьба ведущему: ' : '') + (mode === 'half' ? `Половина урона ${v}. ` : '') + out.join('\n');
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: mode === 'heal' ? 'Лечение' : 'Урон', text, vis: TS.netp ? 'open' : 'gm' });
  toast(out.join('; '));
  return out;
}
// Активные защиты цели против атаки (GURPS, Basic Set, с. 374–376, 390–391): уклонение, парирование, блок.
// Недоступная — с причиной: тотальная атака цели, стрелу и пулю не парируют, нет щита или оружия, атака сзади.
// Направление: сбоку −2 ко всем защитам, сзади защит нет (Peripheral Vision и 360° Vision смягчают — table-facing.js).
// ranged: 1 — дальняя атака, 't' — метательная (мелкая — 'ts'); natural — естественное оружие или укол
// имя цели для записи чата (скрытый токен — без имени)
function tgtName(id) {
  const g = id && TS.sc && TS.sc.tokens.find(t => t.id === id);
  return g ? (g.hidden && TS.player ? 'кто-то' : g.name || 'цель') : '';
}
function defOptions(tgtId, atkId, ranged, natural, dec) {
  if (!TS.sc) return null;
  const g = TS.sc.tokens.find(t => t.id === tgtId),
    a = atkId && TS.sc.tokens.find(t => t.id === atkId);
  if (!g) return null;
  const ch = g.charId && TS.chars[g.charId],
    S = gurpsChar(ch),
    num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  let D;
  if (S) {
    const d = GURPS4.defOf(S, ch.data) || {};
    // без оружия в руках — парирование рукой: против оружия −3, против естественного оружия и укола — без штрафа (с. 376)
    D = {
      dodge: num(d.dodge),
      parry: num(d.parry != null ? d.parry : natural ? d.parryU : d.parryUW != null ? d.parryUW : d.parryU),
      block: num(d.block),
    };
  } else {
    // статист: защиты с поправками его состояний (лежит, оглушен…)
    const cm = (G$.Conds && G$.Conds.gurps(g, 'def', '')) || 0,
      add = v => (num(v) == null ? null : num(v) + cm);
    D = { dodge: add(g.def), parry: add(g.par), block: add(g.blk) };
    // «Шатается» (меньше 1/3 ЕЖ): уклонение вдвое, округление вверх (Basic Set, с. 419)
    if (D.dodge != null && (g.conds || []).some(c => c && c.id === 'reeling')) D.dodge = Math.ceil(D.dodge / 2);
  }
  const why = { dodge: '', parry: '', block: '' },
    man = g.man || '';
  if (D.parry == null) why.parry = 'нечем парировать';
  if (D.block == null) why.block = 'нет щита';
  if (D.dodge == null) why.dodge = 'нет уклонения';
  if (ranged === 't' || ranged === 'ts') {
    if (D.parry != null) D.parry -= ranged === 'ts' ? 2 : 1;
  } else if (ranged) why.parry = why.parry || 'стрелу и пулю не парируют';
  if (man === 'move_attack') why.parry = why.parry || 'после движения и атаки не парирует';
  if (/^aoa/.test(man)) for (const k of Object.keys(why)) why[k] = why[k] || 'тотальная атака: защит нет';
  // без сознания, мертв или оглушен по GURPS без защит нельзя только при сознании: недееспособный не защищается
  const hh = ch ? ch.data : g;
  if (['unconscious', 'dead', 'down'].some(id => (hh.conds || []).some(c => c && c.id === id)))
    for (const k of Object.keys(why)) why[k] = why[k] || 'без сознания: защит нет';
  let note = '';
  if (a && Facing.on() && G$.Table && G$.Table.kit) {
    const [gx, gy] = T0().tc(g),
      [ax, ay] = T0().tc(a),
      fd = Facing.defense(g, gx, gy, ax, ay);
    if (fd && fd.arc && fd.arc !== 'front') {
      note = fd.note;
      for (const k of Object.keys(D)) if (D[k] != null) D[k] += fd.all + (k === 'parry' ? fd.parry : 0);
      if (fd.noBlock) why.block = why.block || 'удар сзади: блок невозможен';
      if (fd.none) for (const k of Object.keys(why)) why[k] = why[k] || 'удар сзади: защиты нет';
    }
  }
  // тотальная защита: +2 к выбранной
  for (const k of Object.keys(D)) if (man === 'aod_' + k && D[k] != null) D[k] += 2;
  // учет за ход (turn-act.js): блок — раз за ход, повторное парирование — со штрафом (Basic Set, с. 375–376)
  const TA = G$.TurnAct;
  if (TA) {
    if (!TA.canBlock(g)) why.block = why.block || 'блок уже был в этом ходу';
    const pp = TA.parryPen(g, ch);
    if (pp && D.parry != null) {
      D.parry += pp;
      note = [note, `повторное парирование ${pp}`].filter(Boolean).join(' ');
    }
  }
  // обманная атака (Basic Set, с. 369): −1 к защитам за каждые −2 атакующего
  if (Number(dec) > 0) {
    for (const k of Object.keys(D)) if (D[k] != null) D[k] -= Number(dec);
    note = [note, `обманная атака: защита −${dec}`].filter(Boolean).join(' ');
  }
  // финт этого атакующего (маневр на столе): защита цели ниже на запас финта, действует на одну атаку
  const feint = !!(a && g.feint && g.feint.by === a.id && Number(g.feint.n));
  if (feint) {
    for (const k of Object.keys(D)) if (D[k] != null) D[k] -= Number(g.feint.n);
    note = [note, `Финт: защита −${g.feint.n}.`].filter(Boolean).join(' ');
  }
  return { name: g.name || 'Цель', D, why, note, ch, g, feint };
}
// «Вернуть» урон, снятый сам после проваленной защиты: хиты возвращаются тем же токенам (состояния — шок, оглушение — снимаются вручную)
function revertHurt(done) {
  if (!tableOn() || !Array.isArray(done) || !done.length) return false;
  const T = G$.Table.kit,
    out = [];
  for (const d of done) {
    const t = TS.sc.tokens.find(q => q.id === d.tid);
    if (!t || !(Number(d.inj) > 0)) continue;
    T.hpTok(t, Number(d.inj), true);
    out.push(`${t.name || 'Токен'}: +${d.inj}`);
  }
  if (!out.length) return false;
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Урон', text: 'Урон возвращен: ' + out.join(', '), vis: TS.netp ? 'open' : 'gm' });
  toast('Урон возвращен: ' + out.join('; '));
  return true;
}
const T0 = () => G$.Table.kit;
const Conds0 = () => G$.Conds;
export { defOptions, LOC_SHORT, gurpsHurt, safeHurt, applyHurt, revertHurt, targets as hurtTargets, tgtName };
