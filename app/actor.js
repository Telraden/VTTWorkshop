// Одна модель для персонажа и статиста на столе (по образцу ActorDelta в Foundry): у персонажа данные в листе,
// у статиста — в самом токене. actorOf(t) отдает: ch (лист или null), h (где лежат состояния), систему и движок
// состояний, имя, хиты { cur, max } и save() — записать лист. Ветки «есть charId или нет» — только здесь.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { Chars } from './data-io.js';

function actorOf(t) {
  const ch = (t && t.charId && TS.chars && TS.chars[t.charId]) || null,
    sys = ch ? ch.system : (TS.sc && TS.sc.csys) || '',
    C = G$.Conds,
    eng = C ? C.eng(sys) : sys;
  return {
    t,
    ch,
    h: ch ? ch.data : t,
    sys,
    eng,
    gurps: eng === 'gurps4',
    name: (ch && ch.name) || (t && t.name) || 'Токен',
    // хиты сейчас и максимум (у персонажа — по листу; ЕЖ GURPS могут быть ниже нуля)
    hp() {
      if (!ch) return t && t.hp && t.hp.max ? { cur: Number(t.hp.v) || 0, max: Number(t.hp.max) || 0 } : null;
      try {
        const S = G$.Sys.now(ch.system),
          E = S && G$.Sys.eng(S);
        if (!E || !E.defOf || E.fate) return null;
        const d = E.defOf(S, ch.data);
        return d && d.hpMax ? { cur: d.hp, max: d.hpMax } : null;
      } catch (e) {
        return null;
      }
    },
    has: id => !!(C && C.has(ch ? ch.data : t, id)),
    save() {
      if (ch) Chars.save(ch);
    },
  };
}
// Данные модуля на токене — в своем пространстве t.mod.<имя> (как flags.<модуль> в Foundry), а не в корне токена.
// legacy — прежнее имя поля в корне: при первом обращении оно переносится и удаляется.
function tokNs(t, name, init = {}, legacy = '') {
  if (!t) return Array.isArray(init) ? [...init] : { ...init };
  const M = (t.mod = t.mod && typeof t.mod === 'object' ? t.mod : {});
  // новое пишется только в пространство, поэтому поле в корне — из старой записи или чужого кода: оно и берется
  if (legacy && t[legacy] !== undefined) {
    M[name] = t[legacy];
    delete t[legacy];
  }
  if (M[name] === undefined || M[name] === null)
    M[name] = Array.isArray(init) ? [...init] : init && typeof init === 'object' ? { ...init } : init;
  return M[name];
}
function tokNsSet(t, name, v) {
  if (!t) return v;
  t.mod = t.mod && typeof t.mod === 'object' ? t.mod : {};
  if (v === undefined) delete t.mod[name];
  else t.mod[name] = v;
  return v;
}
const Actor = { actorOf, tokNs, tokNsSet };
reg({ Actor: () => Actor });
export { Actor, actorOf, tokNs, tokNsSet };
