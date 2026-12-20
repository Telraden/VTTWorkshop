import { G$, reg } from './reg.js';
import { HTM, esc, toast } from './util.js';
import { Chars } from './data-io.js';
// GURPS и АвПП: кандидаты на повышение. Basic Set, с. 292 («Adding and Improving Skills and Techniques»): очки за приключение можно тратить
// только на навыки и техники, которые, по мнению ГМ, заметно использовались в этом приключении; цена повышения — разница между стоимостью нового
// и текущего уровня (с. 170). Навык можно добавить, только если бросали его по умолчанию (быстрое обучение под давлением: бросок ИН в начале следующей
// сессии, с. 291) или если большую часть приключения рядом им пользовались; технику — если заметно использовался навык, от которого она считается.
// Окно «+ очки» показывает навыки, заклинания и техники персонажа, по которым в чате были броски (по записям чата), с кнопкой «Повысить»; ничего не запрещает:
// повысить можно любой навык в листе, это только подсказка по правилу.
// VTT Workshop © Sardor Isakhodjaev

const low = s => String(s || '').toLowerCase();
// броски персонажа в чате: { название навыка → число бросков }
function usage(D, who) {
  const G = G$.GURPS4,
    S = G$.state && G$.state.sys,
    msgs = (G$.Chat && G$.Chat.msgs) || [],
    mine = msgs.filter(
      m => m && m.kind === 'roll' && m.title && (!who || !m.who || low(m.who) === low(who) || low(m.title).startsWith(low(who) + ':'))
    ),
    out = [];
  const ru = (kind, x) => {
    try {
      return (G.ruName && S ? G.ruName(S, kind, x) : '') || '';
    } catch (e) {
      return '';
    }
  };
  const rows = [
    ...(D.skills || []).filter(s => !s.tech).map((s, i) => ({ s, i, k: 'skills', kind: 's' })),
    ...(D.spells || []).map((s, i) => ({ s, i, k: 'spells', kind: 'p' })),
  ];
  const tech = (D.skills || []).filter(s => s.tech);
  for (const r of rows) {
    const names = [r.s.name, r.s.en, ru(r.kind, r.s)].filter(Boolean).map(low);
    let n = 0;
    for (const m of mine) {
      const t = low(m.title);
      if (names.some(x => x.length > 2 && t.includes(x))) n++;
    }
    if (n) out.push({ name: r.s.name, ru: ru(r.kind, r.s) || r.s.name, n, k: r.k, i: r.i, tech: false });
  }
  // техники: использовался навык-основа
  for (const t of tech) {
    const base = low((t.default && t.default.name) || '');
    const used = out.find(o => base && (low(o.name) === base || low(o.ru) === base));
    if (used)
      out.push({ name: t.name, ru: t.ru || t.name, n: used.n, k: 'skills', i: (D.skills || []).indexOf(t), tech: true, via: used.ru });
  }
  return out.sort((a, b) => b.n - a.n);
}
// кусок окна «+ очки»
function html(D, who) {
  let L = [];
  try {
    L = usage(D, who);
  } catch (e) {
    return '';
  }
  if (!L.length)
    return HTM`<p class="small muted imp-none">Кандидаты на повышение: в чате нет бросков этого персонажа. Правило (Basic Set, с. 292): очки тратятся на навыки, которые заметно использовались в приключении, решает ведущий.</p>`;
  return HTM`<div class="imp-box"><b>Кандидаты на повышение</b> <small class="muted">по броскам в чате; Basic Set, с. 292: очки — на то, что заметно использовалось в приключении, цена — разница между уровнями</small><ul class="imp-l">${L.slice(
    0,
    12
  )
    .map(
      o =>
        `<li><span>${esc(o.ru)}${o.tech ? ` <small class="muted">(техника; навык «${esc(o.via)}»)</small>` : ''} <small class="muted">× ${o.n}</small></span><button type="button" class="btn ghost sm" data-imp="${o.k}|${o.i}">+ уровень</button></li>`
    )
    .join('')}</ul></div>`;
}
// кнопка «+ уровень»: тот же шаг, что «+» у навыка в листе
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-imp]');
  if (!b) return;
  const st = G$.state,
    ch = st && st.char,
    G = G$.GURPS4;
  if (!ch || !ch.data || !G) return;
  const [k, i] = b.dataset.imp.split('|'),
    sk = (ch.data[k] || [])[Number(i)];
  if (!sk) return;
  // шаг по таблице очков (тот же, что кнопка «+» у навыка): skillStep возвращает новое число очков; у техник +1
  sk.points = sk.tech || !G.skillStep ? (Number(sk.points) || 0) + 1 : G.skillStep(sk, true);
  toast(`Повышено: ${sk.ru || sk.name}`);
  b.disabled = true;
  Chars.save(ch);
  if (G$.render) G$.render();
});

const Improve = { usage, html };
reg({ Improve: () => Improve });
export { Improve };
