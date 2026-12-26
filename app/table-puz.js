import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, icon, toast } from './util.js';
import { need } from './lazy.js';
// Стол: где стоят головоломки (решение автора 26.12.2026 по Puzzle Locks). Поле puz — у запертой двери (w), у открываемого
// предмета или контейнера (t) и у заметки на карте (n). Пока puz.done нет, дверь не отпереть, содержимое и текст не видны:
// ответ (ans), настройки (o) и закрытое содержимое к игрокам не уходят (net-view.js). Окна — puzzle.js (ленивый), виды —
// puzzle-kinds.js. Ответ игрока — просьба puz:<место>:<id> с полем ans (net-zone.js). VTT Workshop © Sardor Isakhodjaev
const LIST = { d: 'walls', t: 'tokens', n: 'notes' };
function makePuz(T) {
  const win = () => need('puzzle').then(m => m.Puzzle);
  const find = (ref, sc = TS.sc) => {
    const m = String(ref).match(/^([dtn]):([A-Za-z0-9_-]+)$/);
    return (m && sc && (sc[LIST[m[1]]] || []).find(q => q.id === m[2])) || null;
  };
  const refOf = o => (TS.sc.walls.includes(o) ? 'd:' : TS.sc.tokens.includes(o) ? 't:' : 'n:') + o.id;
  const shut = o => !!(o && o.puz && !o.puz.done);
  const M = {
    find,
    refOf,
    shut,
    play: o => (win().then(W => W.play(refOf(o))), true),
    // щелчок по значку запертой двери
    door(w) {
      if (shut(w)) return M.play(w);
      return toast(TS.player ? 'Дверь заперта' : 'Дверь заперта. Правый щелчок по значку — отпереть');
    },
    // строка в панели двери, контейнера и заметки (только ведущий)
    row: o =>
      TS.player || !o
        ? ''
        : HTM`<div class="row gap wrap"><button type="button" class="btn ghost sm" data-tpuz="${refOf(o)}">${icon('u-lock')}${
            o.puz ? (o.puz.done ? 'Головоломка решена…' : 'Головоломка…') : 'Поставить головоломку…'
          }</button>${shut(o) ? `<button type="button" class="btn ghost sm" data-tpuz="${refOf(o)}" data-tpuzgo="1">Посмотреть</button>` : ''}</div>`,
    // решено: дверь отпирается (и открывается, если так настроено), содержимое и текст становятся видны
    solved(o, who) {
      const z = o.puz;
      if (!z || z.done) return;
      z.done = true;
      if (TS.sc.walls.includes(o)) {
        delete o.locked;
        if (z.open) {
          o.open = true;
          delete o.secret;
        }
        TS.dirtyVis = true;
      }
      M.save();
      if (G$.Chat)
        G$.Chat.add({ kind: 'sys', who: 'Головоломка', text: `${z.title || 'Замок'}: решено${who ? ` (${who})` : ''}`, vis: 'open' });
    },
    save() {
      T.save();
      T.push();
      T.panel();
      T.draw();
    },
    // ответ игрока: e.id = puz:<место>:<id головоломки>, e.ans; near(w) — токен игрока у двери
    async netGo(e, S, near) {
      const m = String(e.id).match(/^puz:([dtn]:[^:]+):([^:]+)$/),
        o = m && S === TS.sc && find(m[1]),
        z = o && o.puz;
      if (!z || z.id !== m[2] || z.done || o.gm || o.hidden || o.layer === 'gm' || TS.sc.paused) return;
      if (m[1][0] === 'd' && !near(o)) return toast(`${e.name || 'Игрок'} тянется к двери издалека: нужно подойти к ней вплотную`);
      return (await win()).answer(o, e.ans, e.name || 'Игрок');
    },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-tpuz]');
    if (!b || TS.player) return;
    win().then(W => W[b.dataset.tpuzgo ? 'play' : 'edit'](b.dataset.tpuz));
  });
  return M;
}
export { makePuz };
