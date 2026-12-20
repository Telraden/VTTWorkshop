import { TS } from './table-state.js';
import { toast } from './util.js';
import { Net } from './data-io.js';
// Стол: метка зажатием левой кнопки на месте (как в Foundry) — у ведущего и у игрока сетевой игры.
// Решение автора 20.12.2026: отдельная кнопка «Метка для игроков» на полосе инструментов не нужна. Клавиша G (инструмент
// «Метка», щелчок — метка) осталась. Зажатие с Shift — у ведущего еще и переводит экраны игроков к метке, у игрока —
// если ведущий разрешил. Работает при инструментах «Токены», «Цель» и «Метка»: у остальных зажатие значит свое
// (кисть тумана, рельеф, горение эффекта). T — доступ к столу. VTT Workshop © Sardor Isakhodjaev
const HOLD = 600, // мс без движения
  SLIP = 6; // px: сдвинул мышь дальше — это уже перетаскивание, не метка
const TOOLS = new Set(['select', 'target', 'ping']);
const gmColor = () => {
  try {
    const c = JSON.parse(localStorage.getItem('vtt:net') || '{}').gmColor;
    return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
  } catch (e) {
    return '';
  }
};
function makeHoldPing(T) {
  let H = null; // { x, y, timer } — зажатие в экранных точках
  const stop = () => {
    if (H) clearTimeout(H.timer);
    H = null;
  };
  function fire(e0) {
    const sc = TS.sc;
    if (!sc) return;
    const [x, y] = T.toWorld(e0);
    // начатое зажатием (рамка выбора, перенос токена без движения) отменяется: это была метка
    TS.drag = null;
    if (TS.netp) {
      const pull = e0.shiftKey && !!(TS.netPerms || {}).pull;
      if (e0.shiftKey && !pull) toast('Сдвигать экраны других ведущий не разрешил: метка поставлена без сдвига');
      TS.marks.push({ x, y, sid: sc.id, name: TS.netName || '', color: TS.netColor || '', t: Date.now() });
      if (Net.has('mark')) Net.send('mark', { x, y, sid: sc.id, pull });
      return T.draw();
    }
    TS.pingAt = { x, y, t: Date.now(), focus: e0.shiftKey, color: gmColor() };
    sc._ping = { ...TS.pingAt };
    T.draw();
    T.push();
    if (e0.shiftKey) toast('Экраны игроков перемещены к метке');
  }
  document.addEventListener(
    'pointerdown',
    e => {
      stop();
      if (e.button !== 0 || !TS.cv || e.target !== TS.cv || TS.spaceDown || e.altKey) return;
      // окно игроков у телевизора ведущего (без сети) меток не ставит
      if (TS.player && !TS.netp) return;
      if (!TOOLS.has(TS.tool || 'select')) return;
      const e0 = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
      H = { x: e.clientX, y: e.clientY, timer: setTimeout(() => (stop(), fire(e0)), HOLD) };
    },
    true
  );
  document.addEventListener(
    'pointermove',
    e => {
      if (H && Math.hypot(e.clientX - H.x, e.clientY - H.y) > SLIP) stop();
    },
    true
  );
  for (const k of ['pointerup', 'pointercancel', 'blur']) (k === 'blur' ? window : document).addEventListener(k, stop, true);
}
export { makeHoldPing };
