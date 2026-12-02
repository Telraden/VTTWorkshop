// Окно персонажа на столе (мини-лист) для GURPS и АвПП: больше, чем атаки и состояния — броски атрибутов и защит,
// все навыки с поиском, свои ресурсы со счетчиками, снаряжение с количеством и зарядами. Те же правила и броски,
// что в листе (кнопки data-wroll). Заклинания и техники — spell-cast.js.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc } from './util.js';

const roll = (c, title, target, tags = ['skill'], extra = {}) =>
  `<button type="button" class="roll" data-wroll='${esc(JSON.stringify({ kind: 'gurps', title: `${title}`, target, tags, cid: c.id, who: c.name, ...extra }))}' title="3d6 под ${target}">${target}</button>`;
const cell = (n, b) => `<span class="qm-c"><small>${esc(n)}</small>${b}</span>`;
function html(S, c) {
  const G = G$.GURPS4,
    D = c && c.data;
  if (!G || !D || !['gurps4', 'avpp'].includes(c.system)) return '';
  const K = G.calc(D),
    cm = (k, a) => (G$.Conds ? G$.Conds.gurps(D, k, a) : 0);
  let def = {};
  try {
    def = G.defOf(S, D) || {};
  } catch (e) {
    def = {};
  }
  // то, чего нет в верхнем блоке окна (атрибуты и уклонение уже там): чувства, парирование и блок
  const bn = k => Number((K.B.attr || {})[k]) || 0,
    A = [
      ['Зрение', K.per + bn('vision'), 'per'],
      ['Слух', K.per + bn('hearing'), 'per'],
      ['Вкус и запах', K.per + bn('taste_smell'), 'per'],
      ['Осязание', K.per + bn('touch'), 'per'],
    ]
      .map(([n, v, k]) => cell(n, roll(c, n, v + cm('attr', k), ['attr', k])))
      .join(''),
    Df = [
      ['Парирование', def.parry],
      ['Блок', def.block],
    ]
      .filter(x => x[1] != null && x[1] !== '')
      .map(([n, v]) => cell(n, roll(c, n, Number(v) + cm('def', ''), ['def'])))
      .join('');
  const sk = (D.skills || [])
      .filter(s => !s.tech)
      .map(s => {
        let r = null;
        try {
          r = G.skillLevel(D, s, K);
        } catch (e) {
          r = null;
        }
        return r && r.lvl != null ? { s, lvl: r.lvl, attr: String(r.attr || 'dx').toLowerCase() } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.lvl - a.lvl),
    skRows = sk
      .map(
        ({ s, lvl, attr }) =>
          `<div class="qm-sk" data-qmn="${esc((G.ruName && S ? G.ruName(S, 's', s) : s.name).toLowerCase())}"><span>${esc(G.ruName && S ? G.ruName(S, 's', s) : s.name)}</span>${roll(c, G.ruName && S ? G.ruName(S, 's', s) : s.name, lvl + cm('skill', attr), ['skill', attr])}</div>`
      )
      .join(''),
    res = (D.res || [])
      .map(
        (r, i) =>
          `<div class="qm-res"><b>${esc(r.name)}</b><span class="stepper"><button type="button" data-qres="${esc(c.id)}|${i}|-1">−</button><b>${Number(r.v) || 0}</b>${r.max != null && r.max !== '' ? `<small>/ ${esc(String(r.max))}</small>` : ''}<button type="button" data-qres="${esc(c.id)}|${i}|1">+</button></span></div>`
      )
      .join(''),
    eq = (D.equip || [])
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => it.uses != null || it.qty != null || it.quantity != null)
      .slice(0, 40)
      .map(({ it, i }) => {
        const k = it.uses != null ? 'uses' : it.qty != null ? 'qty' : 'quantity';
        return `<div class="qm-eq"><span>${esc(G.ruName && S ? G.ruName(S, 'e', it) : it.name)}</span><span class="stepper"><button type="button" data-qeq="${esc(c.id)}|${i}|${k}|-1">−</button><b>${Number(it[k]) || 0}</b><button type="button" data-qeq="${esc(c.id)}|${i}|${k}|1">+</button></span></div>`;
      })
      .join('');
  return `<details class="qw-more" open><summary><b>Чувства и защиты</b></summary><div class="qm-grid">${A}${Df}</div></details>${
    sk.length
      ? `<details class="qw-more"><summary><b>Навыки</b><small class="muted"> · ${sk.length}</small></summary><input type="search" class="qm-find" data-qmfind placeholder="Найти навык" aria-label="Найти навык"><div class="qm-skl">${skRows}</div></details>`
      : ''
  }${res ? `<details class="qw-more" open><summary><b>Ресурсы</b></summary>${res}</details>` : ''}${eq ? `<details class="qw-more"><summary><b>Заряды и количество</b></summary>${eq}</details>` : ''}`;
}
const find = async cid => (G$.Basket && G$.Basket.charFor(cid)) || (G$.Quick && G$.Quick.charOf(cid)) || api.charLoad(cid);
document.addEventListener(
  'click',
  async e => {
    const r = e.target.closest('[data-qres]'),
      q = e.target.closest('[data-qeq]');
    if (!r && !q) return;
    e.preventDefault();
    e.stopPropagation();
    const [cid, i, k, d] = (r || q).dataset[r ? 'qres' : 'qeq'].split('|'),
      ch = await find(cid);
    if (!ch) return;
    if (r) {
      const x = (ch.data.res || [])[Number(i)];
      if (!x) return;
      x.v = Math.max(0, (Number(x.v) || 0) + Number(k));
      if (x.max !== '' && x.max != null) x.v = Math.min(Number(x.max), x.v);
    } else {
      const it = (ch.data.equip || [])[Number(i)];
      if (!it) return;
      it[k] = Math.max(0, (Number(it[k]) || 0) + Number(d));
    }
    if (G$.SpellCast) G$.SpellCast.persist(ch);
  },
  true
);
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('[data-qmfind]');
  if (!f) return;
  const q = f.value.trim().toLowerCase();
  f.parentElement.querySelectorAll('.qm-sk').forEach(r => (r.hidden = !!q && !r.dataset.qmn.includes(q)));
});
const QuickMore = { html };
reg({ QuickMore: () => QuickMore });
export { QuickMore };
