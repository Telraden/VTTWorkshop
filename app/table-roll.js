// Бросок и стол: перед каждым броском (util-dice.js, rollAny → событие шины preRoll) стол подставляет в заявку цель и атакующего,
// какие они сейчас на сцене, модификаторы по цели (дальность, размер, поза, свет) и школу урона АвПП.
// Вынесено из util-dice.js (11.12.2026), чтобы базовый слой не зависел от стола.
import { G$, bus } from './reg.js';
import { toast } from './util.js';
import { chCap } from './sys-ui.js';

// атака GURPS: цель и атакующий — те, что на столе сейчас (а не при отрисовке окна или сохранении ячейки панели)
function atkNow(spec) {
  if ((spec.kind || 'expr') !== 'gurps' || !(spec.tags || []).some(t => t === 'atk' || t === 'ratk')) return spec;
  const T = G$.Table && G$.Table.now ? G$.Table.now() : null,
    sc = T && T.sc,
    ts = (T && T.ts) || {};
  if (!sc) return spec;
  const has = id => id && sc.tokens.some(t => t.id === id),
    out = { ...spec },
    now = (ts.tgts || []).find(has);
  if (now) out.tgt = now;
  else if (!has(out.tgt)) delete out.tgt;
  // дальняя атака из листа без пометки: стрелу не парируют
  if (out.tgt && out.rng === undefined && spec.tags.includes('ratk')) out.rng = 1;
  // атакующий: выбранный токен этого персонажа, иначе любой его токен, кроме цели
  const cid = spec.cid || (sc.tokens.find(t => t.id === spec.atk) || {}).charId,
    mine = sc.tokens.filter(t => (cid ? t.charId === cid : t.id === spec.atk) && t.id !== out.tgt),
    sel = ts.sel && mine.includes(ts.sel) ? ts.sel : mine[0];
  if (sel) out.atk = sel.id;
  else if (out.atk === out.tgt) delete out.atk;
  // маневр атакующего не предполагает атаки (как «Warn» в GURPS Game Aid): предупреждение в записи, бросок не запрещается
  const me = sel || sc.tokens.find(t => t.id === out.atk);
  if (me && me.man && (G$.NO_ATK || []).includes(me.man) && G$.MAN && G$.MAN[me.man]) {
    out.detail = [spec.detail || '', `Внимание: маневр «${G$.MAN[me.man][0]}» не предполагает атаки`].filter(Boolean).join('. ');
    toast(`${me.name || 'Токен'}: маневр «${G$.MAN[me.man][0]}» не предполагает атаки`, 'bad');
  }
  // учет за ход: атака
  if (me && G$.TurnAct) G$.TurnAct.count(me, 'atk');
  // модификаторы от цели (как target-модификаторы GGA): дальность, размер и поза цели — так же, как у атаки со стола
  const K = G$.Table && G$.Table.kit;
  if (me && out.tgt && K && K.targetCalc && !(spec.mods || []).some(x => x.tgtm)) {
    const prev = me.tgt;
    me.tgt = out.tgt;
    let r = null;
    try {
      r = K.targetCalc(me);
    } catch (e) {
      r = null;
    }
    me.tgt = prev;
    const rng = spec.ranged || (spec.tags || []).includes('ratk');
    const auto = r ? (rng ? (r.range || 0) + (r.sm || 0) + (r.post ? r.post[1] : 0) : r.smM || 0) : 0;
    if (auto) out.mods = [...(out.mods || []), { n: rng ? 'по цели: дальность, размер, поза' : 'по цели: размер', v: auto, tgtm: 1 }];
    // темнота и свет у цели (light-fx.js; Basic Set, с. 394): штраф атаке GURPS
    if (
      r &&
      r.g &&
      spec.kind === 'gurps' &&
      ((spec.tags || []).includes('atk') || (spec.tags || []).includes('ratk')) &&
      G$.LightFx &&
      K.lookAt
    ) {
      let lg = { mod: 0 };
      try {
        lg = G$.LightFx.gurps(K.lookAt(me, r.g));
      } catch (e) {
        lg = { mod: 0 };
      }
      if (lg.mod) out.mods = [...(out.mods || []), { n: 'по цели: ' + lg.note, v: lg.mod, tgtm: 1 }];
    }
  }
  return out;
}
// урон АвПП: школа атакующего (выбор у его токена, описание заклинания или предмета) — для «Нанести» из чата
function hurtSchool(spec) {
  const h = spec.hurt;
  if (!h || h.sch || !spec.cid || !G$.AvSchools || !G$.Table || !G$.Table.now) return spec;
  const D = G$.Table.now(),
    ch = (D.chars || {})[spec.cid];
  if (!chCap(ch, 'schools')) return spec;
  const at = D.sc && D.sc.tokens.find(t => t.charId === spec.cid),
    name = String(spec.title || '')
      .replace(/^Урон:\s*/, '')
      .replace(/\s*\([^)]*\)$/, '');
  return { ...spec, hurt: { ...h, sch: G$.AvSchools.schoolOf(at || {}, { name }, ch), av: 1 } };
}

bus.on('preRoll', c => {
  if (c && c.spec) c.spec = hurtSchool(atkNow(c.spec));
});
