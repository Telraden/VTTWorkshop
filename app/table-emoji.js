import { TS } from './table-state.js';
import { esc } from './util.js';
import { Vfx } from './table-vfx.js';
import { Net } from './data-io.js';
import { G$ } from './reg.js';
import { Pop } from './table-pop.js';
import { Act } from './actions.js';
// Стол: эмодзи над токеном, видно всем (решение автора 26.12.2026 по Emojify: «10 да»). Всплывает, держится три секунды и
// идет за токеном. Ведущий — у любого токена (меню токена, «Еще»), игрок — у своего. Уходит тем же путем, что эффекты атак
// (table-autofx.js): в сцене или меткой по сети; в сообщении — только номер из списка. Скрытый токен себя не выдает.
// VTT Workshop © Sardor Isakhodjaev
const LIST = [
  ['😀', 'радость'],
  ['😂', 'смех'],
  ['😉', 'подмигивает'],
  ['😍', 'влюблен'],
  ['😎', 'уверен в себе'],
  ['🤔', 'думает'],
  ['😐', 'без слов'],
  ['🙄', 'закатил глаза'],
  ['😢', 'грусть'],
  ['😭', 'плачет'],
  ['😡', 'злость'],
  ['🤬', 'ругается'],
  ['😱', 'ужас'],
  ['😨', 'страх'],
  ['🤢', 'тошнит'],
  ['😴', 'спит'],
  ['🥴', 'пьян'],
  ['🤫', 'тише'],
  ['👍', 'за'],
  ['👎', 'против'],
  ['👋', 'привет'],
  ['🙏', 'просит'],
  ['💪', 'сила'],
  ['👀', 'смотрит'],
  ['❤️', 'сердце'],
  ['💔', 'разбитое сердце'],
  ['💀', 'череп'],
  ['🔥', 'огонь'],
  ['⚔️', 'к бою'],
  ['🛡️', 'защита'],
  ['❗', 'внимание'],
  ['❓', 'вопрос'],
];
const LAST = 'vtt:emoji';
const last = () => {
  try {
    return JSON.parse(localStorage.getItem(LAST) || '[]').filter(i => LIST[i]);
  } catch (e) {
    return [];
  }
};
const kit = () => G$.Table && G$.Table.kit;
const cell = () => (TS.sc && TS.sc.grid && TS.sc.grid.size) || 70;
function show(t, n) {
  const T = kit();
  if (!t || !LIST[n] || !T || !TS.cv) return null;
  const [x, y] = T.tc(t),
    e = { k: 'emo', el: 'steel', x, y, x2: x, y2: y, n, h: 1 };
  try {
    localStorage.setItem(LAST, JSON.stringify([n, ...last().filter(i => i !== n)].slice(0, 8)));
  } catch (er) {
    /* без недавних */
  }
  if (t.hidden) return Vfx.local(e);
  T.vfxFire(e);
  if (TS.netp && Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc.id, fx: e });
  return e;
}
// чужой эмодзи меткой по сети
function recv(m) {
  const f = (m && m.fx) || {},
    n = Math.floor(Number(f.n)),
    x = Number(f.x),
    y = Number(f.y);
  if (!LIST[n] || !Number.isFinite(x) || !Number.isFinite(y) || !TS.sc || (m.sid && m.sid !== TS.sc.id)) return;
  Vfx.local({ k: 'emo', el: 'steel', x, y, x2: x, y2: y, n, h: 1 });
}
function pick(t, at) {
  if (!t) return;
  const R = last(),
    btn = i =>
      `<button type="button" class="emo-b" data-emo="${i}" aria-label="${esc(LIST[i][1])}" data-tip="${esc(LIST[i][1])}">${LIST[i][0]}</button>`;
  const el = Pop.open(
    at,
    `<div class="emo-p">${R.map(btn).join('')}${LIST.map((_, i) => i)
      .filter(i => !R.includes(i))
      .map(btn)
      .join('')}</div>`,
    { title: 'Эмодзи: ' + (t.name || 'токен'), id: 'emoji', cls: 'emo-pop' }
  );
  if (el)
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-emo]');
      if (!b) return;
      Pop.close();
      show(
        TS.sc.tokens.find(q => q.id === t.id),
        Number(b.dataset.emo)
      );
    });
}
Act.add('emoji', {
  name: 'Эмодзи над токеном',
  kind: 'Стол',
  when: () => !!(TS.root && TS.root.isConnected && TS.sel && !(TS.player && !TS.netp)),
  run: () => pick(TS.sel, kit().menus.tokRect(TS.sel)),
});
Vfx.extra(
  {
    emo(c, A, t) {
      const e = A.e,
        s = cell(),
        T = kit();
      // чей: токен, над которым появился; дальше — за ним
      if (A.tok === undefined)
        A.tok = (TS.sc.tokens.find(q => !q.prop && Math.hypot(T.tc(q)[0] - e.x, T.tc(q)[1] - e.y) < s * 0.3) || {}).id || '';
      const tk = A.tok && TS.sc.tokens.find(q => q.id === A.tok),
        [x, y] = tk ? T.tc(tk) : [e.x, e.y],
        r = ((tk ? Number(tk.size) || 1 : 1) * s) / 2,
        k = Math.min(1, t / 0.25),
        f = Math.max(0, Math.min(1, (3 - t) / 0.4)),
        size = s * 0.62 * (0.4 + 0.6 * k + 0.18 * Math.sin(k * Math.PI));
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = f;
      c.font = `${size}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#fff';
      c.fillText(LIST[e.n][0], x, y - r - s * 0.3 * k - Math.sin(t * 4) * s * 0.03);
    },
  },
  { emo: 3 }
);
const Emoji = { show, recv, pick, LIST };
export { Emoji };
