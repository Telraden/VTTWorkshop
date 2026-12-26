import { G$ } from './reg.js';
import { esc, icon, normQ, smartHit } from './util.js';
// Поиск по чату (решение автора 26.12.2026 по Dig Down: «9 да»): лупа в шапке чата, слова через пробел, опечатка в одной
// букве не мешает. Ищет по имени, тексту, названию броска, формуле и итогу. Скрытый бросок другого участника находится
// только как «Скрытый бросок»: ни названия, ни числа поиск не выдает. Находки идут и в палитру Ctrl+K (jump-find.js).
// VTT Workshop © Sardor Isakhodjaev
const S = { on: false, q: '' };
const strip = s => String(s || '').replace(/<[^>]*>/g, ' ');
const textOf = m =>
  m.kind === 'roll' && m.hidden
    ? `${m.who || ''} Скрытый бросок`
    : [m.who, m.title, m.text, m.detail, m.verdict, m.tgtN, m.expr, m.kind === 'roll' ? m.total : '']
        .filter(x => x != null && x !== '')
        .map(strip)
        .join(' ');
const hit = (m, q) => {
  const h = normQ(textOf(m)),
    W = normQ(q).split(/\s+/).filter(Boolean);
  return W.every(w => h.includes(w) || (w.length > 4 && smartHit(h, w) > 0));
};
const ChatFind = {
  get on() {
    return S.on && !!S.q.trim();
  },
  ok: m => !(S.on && S.q.trim()) || hit(m, S.q),
  hit,
  textOf,
  set(q, on = true) {
    S.on = on;
    S.q = String(q || '').slice(0, 100);
  },
  btn: () =>
    `<button type="button" class="x${S.on ? ' on' : ''}" data-chact="find" data-tip="Поиск по чату" aria-label="Поиск по чату" aria-pressed="${S.on}">${icon('u-search')}</button>`,
  row: () =>
    S.on
      ? `<label class="ch-find"><input type="search" data-chfind="1" value="${esc(S.q)}" placeholder="Слово, имя или число" aria-label="Найти в чате"></label>`
      : '',
  empty: () =>
    `<li class="muted small">${S.on && S.q.trim() ? 'В чате такого нет.' : 'Здесь будут броски и сообщения. Набери /помощь, чтобы увидеть команды.'}</li>`,
  // redraw — перерисовать ленту (chat.js)
  wire(redraw) {
    const focus = () => {
      const i = document.querySelector('#chat [data-chfind]');
      if (i) i.focus();
    };
    const close = () => {
      S.on = false;
      S.q = '';
      redraw();
    };
    document.addEventListener('click', e => {
      if (!e.target.closest || !e.target.closest('[data-chact="find"]')) return;
      if (S.on) return close();
      S.on = true;
      redraw();
      focus();
    });
    document.addEventListener('input', e => {
      if (!e.target.dataset || !e.target.dataset.chfind) return;
      S.q = e.target.value;
      redraw();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !e.target.dataset || !e.target.dataset.chfind) return;
      e.stopPropagation();
      close();
    });
    // открыть чат сразу с найденным (палитра Ctrl+K)
    ChatFind.open = async q => {
      ChatFind.set(q);
      const el = document.getElementById('chat');
      await G$.Chat.toggle(el && el.classList.contains('ch-dock') ? undefined : true);
      redraw();
    };
  },
};
export { ChatFind };
