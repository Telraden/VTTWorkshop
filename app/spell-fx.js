// Эффект направленного заклинания на столе: снаряд, луч или струя от заклинателя к цели, цвет — по стихии.
// Срабатывает сам: бросок заклинания из листа или окна персонажа (успех) и атака заклинанием со стола.
// Вид и стихия — по классу заклинания (Missile), названию, школе и типу урона; не направленное — без эффекта.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';

// стихия по словам названия, школы и описания (рус. и англ.)
const ELW = [
  [/огн|пламен|пожар|fire|flame|burn|lava|лав/i, 'fire'],
  [/лед|льд|холод|стуж|мороз|иней|ice|frost|cold|snow|град/i, 'frost'],
  [/молни|гром|lightning|shock|thunder|storm|электр/i, 'lightning'],
  [/кислот|acid/i, 'acid'],
  [/яд|poison|tox|природ|nature/i, 'slime'],
  [/свет|свят|кара|правосуд|holy|light|smite|radian/i, 'holy'],
  [/тьм|тен|бездн|shadow|dark|necro|некро|смерт|death/i, 'shadow'],
  [/тайн|чародейск|аркан|arcane|магическ\S* стрел|magic missile|force/i, 'arcane'],
  [/вод|water|волн/i, 'water'],
];
// направленное: снаряд, луч, струя, дыхание; класс заклинания GURPS — Missile
const DIRECTED = /missile|bolt|ball|jet|beam|ray|spray|breath|stream|стрел|снаряд|шар|струя|луч|дыхани|поток|сфер|разряд/i;
const AV_EL = { fire: 'fire', frost: 'frost', nature: 'lightning', arcane: 'arcane', shadow: 'shadow', holy: 'holy' };

function spellFx(x, opt = {}) {
  if (!x) return null;
  const name = [x.name, x.ru, x.en, x.item].filter(Boolean).join(' '),
    cls = String(x.spell_class || x.class || ''),
    txt = [name, (x.college || []).join(' '), x.local_notes || '', x.notes || '', opt.school || ''].join(' ');
  if (!/missile/i.test(cls) && !DIRECTED.test(name) && !opt.force) return null;
  const k = /jet|breath|spray|stream|cone|струя|дыхани|поток|конус/i.test(name)
    ? 'cone'
    : /lightning|beam|ray|молни|луч|разряд/i.test(name)
      ? 'beam'
      : 'rocket';
  let el = (ELW.find(([re]) => re.test(txt)) || [])[1];
  if (!el && opt.school && AV_EL[opt.school]) el = AV_EL[opt.school];
  // тип урона, если по словам не понятно: ожог — огонь, коррозия — кислота, токсин — яд
  if (!el && opt.type) el = { burn: 'fire', cor: 'acid', tox: 'slime' }[opt.type];
  return { k, el: el || 'magic' };
}
// центр токена в мире
const ctr = (T, t) => (T.tc ? T.tc(t) : [t.x + ((t.size || 1) * 70) / 2, t.y + ((t.size || 1) * 70) / 2]);
// проиграть эффект от токена к токену (стол открыт у ведущего или игрока)
function play(fx, fromTok, toTok) {
  const T = G$.Table && G$.Table.kit;
  if (!fx || !T || !T.vfxFire || !fromTok || !toTok || fromTok === toTok) return false;
  const [x, y] = ctr(T, fromTok),
    [x2, y2] = ctr(T, toTok);
  try {
    T.vfxFire({ k: fx.k, el: fx.el, x, y, x2, y2 });
    return true;
  } catch (e) {
    return false;
  }
}
// бросок из листа: заклинатель — его токен (выбранный, если их несколько), цель — отмеченная T
function fromRoll(spec, ok) {
  if (!ok || !spec || !spec.fx || !G$.Table || !G$.Table.now) return false;
  const D = G$.Table.now(),
    sc = D.sc,
    ts = D.ts || {};
  if (!sc || !ts.root || !ts.root.isConnected) return false;
  const mine = sc.tokens.filter(t => t.charId && t.charId === spec.cid),
    from = ts.sel && mine.includes(ts.sel) ? ts.sel : mine[0],
    to = sc.tokens.find(t => t.id === (spec.tgt || (ts.tgts || [])[0]));
  return play(spec.fx, from, to);
}
const SpellFx = { spellFx, play, fromRoll };
// направленное заклинание: снаряд, луч или струя от заклинателя к цели на столе (успешный бросок; util-dice.js — событие roll)
bus.on('roll', ({ spec, v }) => {
  if (spec.fx) fromRoll(spec, !/провал/i.test(v));
});
reg({ SpellFx: () => SpellFx });
export { SpellFx };
