import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { toast, ok3, roll3d6 } from './util.js';
import { LOC_SHORT, gurpsHurt } from './util-dice.js';
import { gurpsDefenses } from './gurps-def.js';
import { spellDmg } from './spell-dmg.js';
import { Chars } from './data-io.js';
import { chCap } from './sys-ui.js';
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
    // боевое заклинание (spell-dmg.js): только известное по таблице
    ...(h.sd && spellOf(h.sd) ? { sd: String(h.sd).slice(0, 60) } : {}),
    // взрыв, конус или атака по площади
    ...(h.ex ? { ex: 1 } : {}),
  };
}
// данные боевого заклинания по имени (spell-dmg.js): arm — какая СП защищает, dodgeOnly, stun
const spellOf = sd => (sd ? spellDmg({ en: String(sd), name: String(sd) }) : null);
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
  // боевое заклинание: броня не защищает (arm 'none'), защищает только природная СП (arm 'nat'); место удара не важно,
  // если в описании так сказано (Shocking Touch, M26). Свойства цели — общая сборка с атакой со стола (GURPS4.injOpts)
  const sp = spellOf(h.sd),
    O = GURPS4.injOpts(t, S ? ch.data : null, h.loc, h.type, sp),
    { loc, dr, hp } = O,
    // школа урона АвПП: сопротивление, слабость и неуязвимость цели
    SC = h.sch && h.sch !== 'phys' && G$.AvSchools && (h.av || chCap(ch, 'schools')) ? G$.AvSchools.targetVs(t, ch, h.sch) : null,
    w = GURPS4.injury({
      ...O,
      dmg: v,
      div: h.div,
      area: !!h.ex,
      ...(SC ? { sres: SC.res, svuln: SC.x, simm: SC.immune, sname: SC.sname } : {}),
    });
  const L = [
    `${GURPS4.LOC[w.loc || loc][0].toLowerCase()}, СП ${w.dr}`,
    w.blunt ? `тупая травма ${w.inj}` : w.pen ? `пробило ${w.pen} ×${w.m} → ${w.inj}` : 'не пробило',
  ];
  if (SC) L.push(...w.note.filter(n => /школ/.test(n)));
  if (sp && sp.arm === 'none') L.push('броня не защищает');
  else if (sp && sp.arm === 'nat') L.push(S ? 'защищает только природная СП' : 'СП статиста считается природной');
  // молния (M26): металлическая броня — СП 1; металл по листу надежно не узнать — поправить вручную
  if (sp && sp.stun && sp.arm !== 'none' && dr > 1) L.push('молния: если броня металлическая, ее СП 1 — поправь урон вручную');
  L.push(...w.note.filter(n => /^(пах|рассеянный|однородный или)/.test(n)));
  if (w.crip) L.push('конечность искалечена');
  if (w.major) L.push('тяжелая рана: бросок ЗД');
  else if (w.kdRoll) L.push('удар с шоком в голову или жизненно важные органы: бросок ЗД');
  if (w.shock) L.push(`шок −${w.shock}`);
  return {
    inj: w.inj,
    txt: L.join('; '),
    g: true,
    major: !!w.major,
    kdRoll: !!w.kdRoll,
    w,
    kd: w.kd || 0,
    hp,
    groinX: !!w.groinX,
    stun: !!(sp && sp.stun),
  };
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
    // шок по общему пути урона (table-panels.js, injure) — вдвое при дробящем в пах мужчине (Basic Set, с. 399)
    // GURPS: правила (отрицательные ЕЖ, шок) — и на сцене без набора системы, как у атаки со стола
    if (r.inj > 0) T.hpTok(t, -r.inj, true, r.g ? { gurps: true, ...(r.groinX ? { shockX: 2 } : {}) } : undefined);
    if (r.inj > 0 && done) done.push({ tid: t.id, inj: r.inj });
    // GURPS: бросок от падения и оглушения — как у атаки со стола (Basic Set, с. 420): тяжелая рана или удар с шоком в голову
    // и жизненно важные органы; провал — оглушен и падает, на 5+ или критический — без сознания. Под яростью берсерка его нет
    // у чужого токена без данных (игрок по сети) последствия раны решает ведущий
    if (r.g && r.inj > 0 && mode !== 'heal' && !(TS.netp && t._pv)) {
      const ch = t.charId && TS.chars[t.charId],
        h = ch ? ch.data : t,
        nmT = t.name || 'Токен',
        berserk = Conds0().has(h, 'berserk');
      if (r.kdRoll && !berserk) {
        const mw = ch ? GURPS4.majorWound(ch.data, r.kd) : GURPS4.kdExtra(t, r.kd);
        out.push(`${nmT}: ${GURPS4.kdWhy(r.w).toLowerCase()}, бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${GURPS4.kdWord(mw)}`);
        GURPS4.kdApply(h, mw);
      }
      // молния (M26, Lightning): раненая цель — бросок ЗД с −1 за каждые 2 ЕЖ раны, иначе оглушена
      if (r.stun && !Conds0().has(h, 'unconscious')) {
        const pen = Math.floor(r.inj / 2),
          base = ch ? (GURPS4.calc(ch.data) || {}).ht || 10 : Number(t.ht) || 10,
          roll = roll3d6(),
          tg = base - pen,
          okS = ok3(roll, tg);
        out.push(
          `${nmT}: молния, бросок ЗД 3d6 = ${roll} против ${tg}${pen ? ` (−${pen} за ${r.inj} ЕЖ)` : ''} — ${okS ? 'устоял' : 'оглушен'}`
        );
        if (!okS) Conds0().has(h, 'stun') || Conds0().add('gurps4', h, 'stun');
      }
      if (ch) Chars.save(ch);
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
// x (необязательно): { gun — огнестрел или луч, sd — боевое заклинание (spell-dmg.js) }
function defOptions(tgtId, atkId, ranged, natural, dec, x) {
  if (!TS.sc) return null;
  const g = TS.sc.tokens.find(t => t.id === tgtId),
    a = atkId && TS.sc.tokens.find(t => t.id === atkId);
  if (!g) return null;
  // расчет общий с атакой со стола (gurps-def.js)
  const ch = g.charId && TS.chars[g.charId],
    R = gurpsDefenses({
      g,
      at: a || null,
      ch,
      ranged,
      natural,
      gun: !!(x && x.gun),
      sp: x && x.sd ? spellOf(x.sd) : null,
      dec,
    });
  return { name: g.name || 'Цель', D: R.D, why: R.why, note: R.note, ch, g, feint: !!R.fe };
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
const Conds0 = () => G$.Conds;
export { defOptions, LOC_SHORT, gurpsHurt, safeHurt, applyHurt, revertHurt, targets as hurtTargets, tgtName };
